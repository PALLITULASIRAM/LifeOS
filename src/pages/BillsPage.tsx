import { useEffect, useState } from 'react';
import { Plus, Trash2, ReceiptText, Sparkles, CheckCircle2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { RecurringPayment } from '@/lib/types';
import { formatMoney, todayISO, relativeDue } from '@/lib/format';
import { Modal, Spinner, EmptyState, ErrorBanner, StatCard, useToggle } from '@/components/ui';

export default function BillsPage() {
  const [payments, setPayments] = useState<RecurringPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currency, setCurrency] = useState('INR');
  const [aiNote, setAiNote] = useState<string | null>(null);
  const modal = useToggle();

  const [name, setName] = useState('');
  const [type, setType] = useState<'bill' | 'subscription'>('bill');
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<RecurringPayment['frequency']>('monthly');
  const [dueDay, setDueDay] = useState('1');
  const [nextDue, setNextDue] = useState(todayISO());
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    const [payRes, prefRes] = await Promise.all([
      supabase.from('recurring_payments').select('*').order('next_due_date'),
      supabase.from('user_preferences').select('currency').maybeSingle(),
    ]);
    if (payRes.error) setError(payRes.error.message);
    else setPayments((payRes.data ?? []) as RecurringPayment[]);
    if (prefRes.data) setCurrency((prefRes.data as { currency: string }).currency);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const monthlyTotal = payments
    .filter((p) => p.is_active)
    .reduce((s, p) => s + Number(p.amount) / (p.frequency === 'weekly' ? 4.33 : p.frequency === 'quarterly' ? 3 : p.frequency === 'yearly' ? 12 : 1), 0);

  const addPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const { data: created, error: err } = await supabase
      .from('recurring_payments')
      .insert({ name, type, amount: Number(amount), frequency, due_day: Number(dueDay), next_due_date: nextDue })
      .select();
    setSaving(false);
    if (err) { setError(err.message); return; }
    if (created) setPayments((prev) => [...prev, ...(created as RecurringPayment[])]);
    modal.set(false);
    setName(''); setAmount('');
  };

  const markPaid = async (p: RecurringPayment) => {
    const today = todayISO();
    const advance = (d: string) => {
      const dt = new Date(`${d}T00:00:00`);
      if (p.frequency === 'weekly') dt.setDate(dt.getDate() + 7);
      else if (p.frequency === 'monthly') dt.setMonth(dt.getMonth() + 1);
      else if (p.frequency === 'quarterly') dt.setMonth(dt.getMonth() + 3);
      else dt.setFullYear(dt.getFullYear() + 1);
      return dt.toISOString().slice(0, 10);
    };
    const next = advance(p.next_due_date);
    const { data: updated, error: err } = await supabase
      .from('recurring_payments')
      .update({ last_paid_on: today, next_due_date: next })
      .eq('id', p.id)
      .select();
    if (err) { setError(err.message); return; }
    // Log the payment as a real transaction so analytics stay truthful.
    await supabase.from('transactions').insert({
      type: 'expense',
      amount: p.amount,
      description: `${p.name} (${p.type})`,
      category_name: p.type === 'subscription' ? 'Subscriptions' : 'Bills',
      transaction_date: today,
    });
    if (updated) setPayments((prev) => prev.map((x) => (x.id === p.id ? (updated[0] as RecurringPayment) : x)));
  };

  const remove = async (id: string) => {
    const { error: err } = await supabase.from('recurring_payments').delete().eq('id', id);
    if (err) { setError(err.message); return; }
    setPayments((prev) => prev.filter((p) => p.id !== id));
  };

  const detectSubscriptions = () => {
    const subs = payments.filter((p) => p.type === 'subscription' && p.is_active);
    const monthlySubs = subs.filter((s) => s.frequency === 'monthly');
    const notes: string[] = [];
    if (monthlySubs.length >= 3) {
      notes.push(`You have ${monthlySubs.length} active monthly subscriptions. Combined they cost about ${formatMoney(monthlySubs.reduce((s, x) => s + Number(x.amount), 0), currency)}/month - review whether each one is still used.`);
    } else if (subs.length === 0) {
      notes.push('No subscriptions recorded yet. Add streaming or software subscriptions to track their cost here.');
    } else {
      notes.push(`${subs.length} subscription(s) tracked. Renewal dates and costs come from your records.`);
    }
    const soon = payments.filter((p) => p.is_active && p.next_due_date <= addDays(3));
    if (soon.length) notes.push(`Due within 3 days: ${soon.map((s) => s.name).join(', ')}.`);
    setAiNote(notes.join(' '));
  };

  if (loading) return <Spinner label="Loading bills..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Bills & Subscriptions</h1>
          <p className="text-sm text-slate-500 dark:text-ink-muted">Recurring obligations and their due dates.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={detectSubscriptions} className="btn-ghost border border-light-border dark:border-white/10"><Sparkles size={16} /> Analyze</button>
          <button onClick={modal.toggle} className="btn-primary"><Plus size={16} /> Add</button>
        </div>
      </div>

      {error && <ErrorBanner message={error} />}
      {aiNote && (
        <div className="card border-accent-blue/30 p-4 text-sm">
          <p className="flex gap-2"><Sparkles size={16} className="mt-0.5 shrink-0 text-accent-blue" /><span className="text-slate-700 dark:text-ink-muted">{aiNote}</span></p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Monthly obligation" value={formatMoney(monthlyTotal, currency)} sub="Normalized to monthly cost" />
        <StatCard label="Active items" value={String(payments.filter((p) => p.is_active).length)} />
        <StatCard label="Bills" value={String(payments.filter((p) => p.type === 'bill' && p.is_active).length)} sub={`${payments.filter((p) => p.type === 'subscription' && p.is_active).length} subscriptions`} />
      </div>

      {payments.length === 0 ? (
        <EmptyState icon={<ReceiptText size={36} />} title="No bills or subscriptions" hint="Add electricity, rent, insurance or streaming services." />
      ) : (
        <ul className="space-y-2">
          {payments.map((p) => (
            <li key={p.id} className={`card flex flex-wrap items-center gap-3 p-4 ${!p.is_active ? 'opacity-50' : ''}`}>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{p.name} <span className="chip ml-1 bg-slate-500/15 text-slate-500 dark:text-slate-300">{p.type}</span></p>
                <p className="text-xs text-slate-500 dark:text-ink-faint">{p.frequency} · due {relativeDue(p.next_due_date)}{p.last_paid_on ? ` · last paid ${p.last_paid_on}` : ''}</p>
              </div>
              <span className="font-bold">{formatMoney(Number(p.amount), currency)}</span>
              {p.is_active && (
                <button onClick={() => markPaid(p)} className="btn-ghost p-2 text-emerald-500" title="Mark paid (logs an expense)"><CheckCircle2 size={18} /></button>
              )}
              <button onClick={() => remove(p.id)} className="btn-ghost p-2 text-slate-400 hover:text-red-500" aria-label="Delete"><Trash2 size={16} /></button>
            </li>
          ))}
        </ul>
      )}

      <Modal open={modal.on} onClose={modal.toggle} title="Add bill or subscription">
        <form onSubmit={addPayment} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="bp-name">Name</label>
              <input id="bp-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Electricity bill" required maxLength={120} />
            </div>
            <div>
              <label className="label" htmlFor="bp-type">Type</label>
              <select id="bp-type" className="input" value={type} onChange={(e) => setType(e.target.value as 'bill' | 'subscription')}>
                <option value="bill">Bill</option>
                <option value="subscription">Subscription</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="bp-amount">Amount</label>
              <input id="bp-amount" type="number" min="0.01" step="0.01" className="input" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            </div>
            <div>
              <label className="label" htmlFor="bp-freq">Frequency</label>
              <select id="bp-freq" className="input" value={frequency} onChange={(e) => setFrequency(e.target.value as RecurringPayment['frequency'])}>
                <option value="monthly">Monthly</option>
                <option value="weekly">Weekly</option>
                <option value="quarterly">Quarterly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="bp-day">Due day (1-28)</label>
              <input id="bp-day" type="number" min="1" max="28" className="input" value={dueDay} onChange={(e) => setDueDay(e.target.value)} required />
            </div>
            <div>
              <label className="label" htmlFor="bp-next">Next due date</label>
              <input id="bp-next" type="date" className="input" value={nextDue} onChange={(e) => setNextDue(e.target.value)} required />
            </div>
          </div>
          <button type="submit" className="btn-primary w-full" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
        </form>
      </Modal>
    </div>
  );
}

function addDays(days: number): string {
  const d = new Date(`${todayISO()}T00:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}
