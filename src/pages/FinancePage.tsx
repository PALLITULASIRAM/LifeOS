import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Download, TrendingUp, TrendingDown, Wallet, PieChart as PieIcon } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { supabase } from '@/lib/supabase';
import type { Transaction, TxType } from '@/lib/types';
import { formatMoney, todayISO } from '@/lib/format';
import { Modal, Spinner, EmptyState, ErrorBanner, StatCard, useToggle } from '@/components/ui';

const COLORS = ['#3b82f6', '#22d3ee', '#2dd4bf', '#34d399', '#fbbf24', '#f87171', '#a78bfa', '#f472b6'];

export default function FinancePage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currency, setCurrency] = useState('INR');
  const [filter, setFilter] = useState<'all' | TxType>('all');
  const modal = useToggle();

  const [type, setType] = useState<TxType>('expense');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [categoryName, setCategoryName] = useState('Food');
  const [method, setMethod] = useState<Transaction['payment_method']>('upi');
  const [date, setDate] = useState(todayISO());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const [txRes, prefRes] = await Promise.all([
        supabase.from('transactions').select('*').order('transaction_date', { ascending: false }).limit(200),
        supabase.from('user_preferences').select('currency').maybeSingle(),
      ]);
      if (txRes.error) setError(txRes.error.message);
      else setTransactions((txRes.data ?? []) as Transaction[]);
      if (prefRes.data) setCurrency((prefRes.data as { currency: string }).currency);
      setLoading(false);
    })();
  }, []);

  const monthStart = `${todayISO().slice(0, 7)}-01`;

  const stats = useMemo(() => {
    const month = transactions.filter((t) => t.transaction_date >= monthStart);
    const income = month.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
    const expense = month.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);
    const byCat = new Map<string, number>();
    month.filter((t) => t.type === 'expense').forEach((t) => byCat.set(t.category_name, (byCat.get(t.category_name) ?? 0) + Number(t.amount)));
    const trend = new Map<string, { income: number; expense: number }>();
    transactions.forEach((t) => {
      const m = t.transaction_date.slice(0, 7);
      const cur = trend.get(m) ?? { income: 0, expense: 0 };
      if (t.type === 'income') cur.income += Number(t.amount); else cur.expense += Number(t.amount);
      trend.set(m, cur);
    });
    const trendArr = [...trend.entries()].sort().slice(-6).map(([month, v]) => ({ month, ...v }));
    return { income, expense, byCategory: [...byCat.entries()].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total), trend: trendArr };
  }, [transactions, monthStart]);

  const addTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const { data: created, error: err } = await supabase
      .from('transactions')
      .insert({ type, amount: Number(amount), description, category_name: categoryName, payment_method: method, transaction_date: date })
      .select();
    setSaving(false);
    if (err) { setError(err.message); return; }
    if (created) setTransactions((prev) => [ ...(created as Transaction[]), ...prev]);
    modal.set(false);
    setAmount(''); setDescription('');
  };

  const remove = async (id: string) => {
    const { error: err } = await supabase.from('transactions').delete().eq('id', id);
    if (err) { setError(err.message); return; }
    setTransactions((prev) => prev.filter((t) => t.id !== id));
  };

  const exportCsv = () => {
    const header = 'date,type,description,category,amount,payment_method\n';
    const rows = transactions.map((t) => `${t.transaction_date},${t.type},"${t.description.replace(/"/g, '""')}",${t.category_name},${t.amount},${t.payment_method}`).join('\n');
    const url = URL.createObjectURL(new Blob([header + rows], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lifeos-transactions.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <Spinner label="Loading finance..." />;

  const visible = filter === 'all' ? transactions : transactions.filter((t) => t.type === filter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Finance</h1>
          <p className="text-sm text-slate-500 dark:text-ink-muted">Every figure comes from your recorded transactions.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={exportCsv} className="btn-ghost border border-light-border dark:border-white/10"><Download size={16} /> Export CSV</button>
          <button onClick={modal.toggle} className="btn-primary"><Plus size={16} /> Add transaction</button>
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Income this month" value={formatMoney(stats.income, currency)} accent="text-emerald-500" />
        <StatCard label="Expenses this month" value={formatMoney(stats.expense, currency)} accent="text-red-400" />
        <StatCard label="Net" value={formatMoney(stats.income - stats.expense, currency)} accent={stats.income - stats.expense >= 0 ? 'text-emerald-500' : 'text-red-400'} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-bold"><TrendingUp size={18} className="text-accent-blue" /> Monthly trend</h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.trend}>
                <XAxis dataKey="month" tick={{ fontSize: 11 }} stroke="currentColor" className="text-slate-400" />
                <YAxis tick={{ fontSize: 11 }} stroke="currentColor" className="text-slate-400" width={55} />
                <Tooltip formatter={(v: unknown) => formatMoney(Number(v ?? 0), currency)} contentStyle={{ background: 'rgba(15,23,42,0.95)', border: 'none', borderRadius: 12, color: '#e6ecf7' }} />
                <Bar dataKey="income" fill="#34d399" radius={[6, 6, 0, 0]} />
                <Bar dataKey="expense" fill="#f87171" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-bold"><PieIcon size={18} className="text-accent-blue" /> This month by category</h2>
          {stats.byCategory.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-500 dark:text-ink-muted">No expenses this month yet.</p>
          ) : (
            <div className="flex items-center gap-4">
              <div className="h-44 w-44 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={stats.byCategory.slice(0, 8)} dataKey="total" nameKey="name" innerRadius={45} outerRadius={70} paddingAngle={2}>
                      {stats.byCategory.slice(0, 8).map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip formatter={(v: unknown) => formatMoney(Number(v ?? 0), currency)} contentStyle={{ background: 'rgba(15,23,42,0.95)', border: 'none', borderRadius: 12, color: '#e6ecf7' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="min-w-0 flex-1 space-y-1.5 text-sm">
                {stats.byCategory.slice(0, 6).map((c, i) => (
                  <li key={c.name} className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
                    <span className="truncate">{c.name}</span>
                    <span className="ml-auto font-semibold">{formatMoney(c.total, currency)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      <section>
        <div className="mb-3 flex gap-2">
          {(['all', 'expense', 'income'] as const).map((f) => (
            <button key={f} onClick={() => setFilter(f)} className={`chip px-3 py-1.5 capitalize ${filter === f ? 'bg-accent-blue text-white' : 'bg-slate-100 text-slate-600 dark:bg-navy-800 dark:text-ink-muted'}`}>{f}</button>
          ))}
        </div>
        {visible.length === 0 ? (
          <EmptyState icon={<Wallet size={36} />} title="No transactions" hint="Add your first income or expense." />
        ) : (
          <ul className="space-y-2">
            {visible.map((t) => (
              <li key={t.id} className="card flex items-center gap-3 p-4">
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${t.type === 'income' ? 'bg-emerald-500/10 text-emerald-500' : 'bg-red-500/10 text-red-400'}`}>
                  {t.type === 'income' ? <TrendingUp size={17} /> : <TrendingDown size={17} />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{t.description}</p>
                  <p className="text-xs text-slate-500 dark:text-ink-faint">{t.transaction_date} · {t.category_name} · {t.payment_method}</p>
                </div>
                <span className={`font-bold ${t.type === 'income' ? 'text-emerald-500' : 'text-red-400'}`}>
                  {t.type === 'income' ? '+' : '-'}{formatMoney(Number(t.amount), currency)}
                </span>
                <button onClick={() => remove(t.id)} className="btn-ghost p-2 text-slate-400 hover:text-red-500" aria-label="Delete transaction"><Trash2 size={16} /></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Modal open={modal.on} onClose={modal.toggle} title="Add transaction">
        <form onSubmit={addTransaction} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="tx-type">Type</label>
              <select id="tx-type" className="input" value={type} onChange={(e) => setType(e.target.value as TxType)}>
                <option value="expense">Expense</option>
                <option value="income">Income</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="tx-amount">Amount</label>
              <input id="tx-amount" type="number" min="0.01" step="0.01" className="input" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            </div>
            <div>
              <label className="label" htmlFor="tx-cat">Category</label>
              <input id="tx-cat" className="input" value={categoryName} onChange={(e) => setCategoryName(e.target.value)} required maxLength={50} />
            </div>
            <div>
              <label className="label" htmlFor="tx-method">Payment method</label>
              <select id="tx-method" className="input" value={method} onChange={(e) => setMethod(e.target.value as Transaction['payment_method'])}>
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
                <option value="card">Card</option>
                <option value="bank_transfer">Bank transfer</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="tx-desc">Description</label>
            <input id="tx-desc" className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What was it for?" required maxLength={300} />
          </div>
          <div>
            <label className="label" htmlFor="tx-date">Date</label>
            <input id="tx-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
          <button type="submit" className="btn-primary w-full" disabled={saving}>{saving ? 'Saving...' : 'Save transaction'}</button>
        </form>
      </Modal>
    </div>
  );
}
