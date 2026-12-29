import { jsPDF } from 'jspdf';

export interface PdfReportData {
  rangeStart: string;
  rangeEnd: string;
  currency: string;
  userName: string;
  tasks: Array<{ title: string; status: string; priority: string; category: string; due_date: string | null }>;
  transactions: Array<{ transaction_date: string; type: string; description: string; category_name: string; amount: number }>;
  habits: Array<{ name: string; completedDays: number; totalDays: number }>;
}

export function generatePdfReport(d: PdfReportData): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 48;
  let y = margin;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - margin) {
      doc.addPage();
      y = margin;
    }
  };

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text('LifeOS Summary Report', margin, y);
  y += 22;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(`${d.userName} - ${d.rangeStart} to ${d.rangeEnd} - generated ${new Date().toLocaleDateString()}`, margin, y);
  y += 30;
  doc.setDrawColor(59, 130, 246);
  doc.setLineWidth(2);
  doc.line(margin, y, pageWidth - margin, y);
  y += 28;
  doc.setTextColor(0);

  // Tasks section
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('Tasks', margin, y);
  y += 18;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const done = d.tasks.filter((t) => t.status === 'completed').length;
  doc.text(`${d.tasks.length} task(s) in range - ${done} completed, ${d.tasks.length - done} pending`, margin, y);
  y += 14;
  d.tasks.slice(0, 12).forEach((t) => {
    ensureSpace(14);
    doc.text(`- [${t.status}] ${t.title} (${t.priority}, ${t.category}${t.due_date ? `, due ${t.due_date}` : ''})`.slice(0, 110), margin, y);
    y += 14;
  });
  y += 10;

  // Finance section
  ensureSpace(80);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('Finance', margin, y);
  y += 18;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const income = d.transactions.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
  const expense = d.transactions.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);
  doc.text(`Income: ${income.toFixed(2)} ${d.currency}   Expenses: ${expense.toFixed(2)} ${d.currency}   Net: ${(income - expense).toFixed(2)} ${d.currency}`, margin, y);
  y += 14;
  const byCat = new Map<string, number>();
  d.transactions.filter((t) => t.type === 'expense').forEach((t) => byCat.set(t.category_name, (byCat.get(t.category_name) ?? 0) + Number(t.amount)));
  [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).forEach(([cat, total]) => {
    ensureSpace(14);
    doc.text(`- ${cat}: ${total.toFixed(2)} ${d.currency}`, margin, y);
    y += 14;
  });
  y += 10;

  // Habits section
  ensureSpace(60);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('Habits', margin, y);
  y += 18;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  if (d.habits.length === 0) {
    doc.text('No habit check-ins in this range.', margin, y);
    y += 14;
  } else {
    d.habits.forEach((h) => {
      ensureSpace(14);
      const pct = h.totalDays > 0 ? Math.round((h.completedDays / h.totalDays) * 100) : 0;
      doc.text(`- ${h.name}: ${h.completedDays}/${h.totalDays} days (${pct}%)`, margin, y);
      y += 14;
    });
  }

  // Footer on every page
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(150);
    doc.text(`Page ${i} of ${pages} - LifeOS personal summary`, pageWidth / 2, pageHeight - 24, { align: 'center' });
  }

  doc.save(`lifeos-summary-${d.rangeStart}-to-${d.rangeEnd}.pdf`);
}
