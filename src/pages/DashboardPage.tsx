import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  CheckCircle2, Circle, AlertTriangle, TrendingUp, TrendingDown,
  Wallet, CalendarClock, Repeat, Target, Sparkles, ArrowRight, ReceiptText,
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { supabase } from '@/lib/supabase';
import type { DashboardData } from '@/lib/types';
import { formatMoney, greeting, relativeDue, formatDateShort } from '@/lib/format';
import { useAuth } from '@/context/AuthContext';
import { Spinner, ErrorBanner, StatCard } from '@/components/ui';

const PRIORITY_STYLES: Record<string, string> = {
  urgent: 'bg-red-500/15 text-red-500 dark:text-red-300',
  high: 'bg-amber-500/15 text-amber-600 dark:text-amber-300',
  medium: 'bg-sky-500/15 text-sky-600 dark:text-sky-300',
  low: 'bg-slate-500/15 text-slate-500 dark:text-slate-300',
};

const PIE_COLORS = ['#3b82f6', '#22d3ee', '#2dd4bf', '#34d399', '#fbbf24', '#f87171', '#a78bfa', '#f472b6'];

export default function DashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [currency, setCurrency] = useState('INR');
  const [name, setName] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setError(null);
      const [dashRes, prefRes] = await Promise.all([
        supabase.rpc('get_dashboard_data'),
        supabase.from('user_preferences').select('currency, full_name').maybeSingle(),
      ]);
      if (!alive) return;
      if (dashRes.error) setError(dashRes.error.message);
      else setData(dashRes.data as DashboardData);
      if (prefRes.data) {
        setCurrency((prefRes.data as { currency: string }).currency);
        setName((prefRes.data as { full_name: string }).full_name);
      }
      setLoading(false);
    })();
    return () => { alive = false; };
  }, []);

  const toggleTask = async (id: string, status: string) => {
    const completed = status !== 'completed';
    await supabase.from('tasks').update({ status: completed ? 'completed' : 'pending', completed_at: completed ? new Date().toISOString() : null }).eq('id', id);
    if (data) {
      setData({
        ...data,
        tasks_today: data.tasks_today.map((t) => (t.id === id ? { ...t, status: completed ? 'completed' : 'pending' } : t)),
        completed_today: data.completed_today + (completed ? 1 : -1),
      });
    }
  };

  if (loading) return <Spinner label="Loading your command center..." />;
  if (error) return <ErrorBanner message={error} />;
  if (!data) return null;

  const firstName = name || user?.email?.split('@')[0] || 'there';
  const net = data.income_month - data.expense_month;
  const savingsRate = data.income_month > 0 ? Math.round((net / data.income_month) * 100) : 0;
  const spendChange = data.expense_prev > 0 ? Math.round(((data.expense_month - data.expense_prev) / data.expense_prev) * 100) : 0;
  const productivity = data.tasks_today.length > 0
    ? Math.round(((data.completed_today) / Math.max(1, data.completed_today + data.tasks_today.filter((t) => t.status !== 'completed').length)) * 100)
    : data.completed_today > 0 ? 100 : 0;

  const insights: string[] = [];
  if (spendChange > 15) insights.push(`Spending is up ${spendChange}% versus the same point last month. Review your top categories before month-end.`);
  if (spendChange < -10) insights.push(`Nice - spending is down ${Math.abs(spendChange)}% versus last month. Consider moving the difference into savings.`);
  if (data.overdue_count > 0) insights.push(`You have ${data.overdue_count} overdue task(s). Clearing them first will lift your daily score fastest.`);
  if (data.budgets.some((b) => b.spent > b.amount)) insights.push(`One or more budgets are exceeded this month: ${data.budgets.filter((b) => b.spent > b.amount).map((b) => b.category_name).join(', ')}.`);
  if (!insights.length) insights.push('Everything looks balanced. Keep your streaks going and check the Insights page for deeper patterns.');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">{greeting()}, {firstName}</h1>
          <p className="text-sm text-slate-500 dark:text-ink-muted">
            {new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
        </div>
        <Link to="/app/assistant" className="btn-primary">
          <Sparkles size={16} /> Ask LifeOS AI
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Income this month" value={formatMoney(data.income_month, currency)} accent="text-emerald-500" />
        <StatCard label="Expenses this month" value={formatMoney(data.expense_month, currency)} accent="text-red-400" />
        <StatCard label="Net / savings" value={formatMoney(net, currency)} sub={`${savingsRate}% of income`} accent={net >= 0 ? 'text-emerald-500' : 'text-red-400'} />
        <StatCard
          label="Daily productivity"
          value={`${productivity}%`}
          sub={`${data.completed_today} done today · ${data.pending_count} pending`}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="card p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-lg font-bold"><CalendarClock size={18} className="text-accent-blue" /> Today's schedule</h2>
            <Link to="/app/planner" className="text-sm font-semibold text-accent-blue hover:underline">Open planner <ArrowRight size={14} className="inline" /></Link>
          </div>
          {data.tasks_today.length === 0 && (
            <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 dark:border-white/10 dark:text-ink-muted">
              No tasks scheduled for today. Plan your day in the planner.
            </p>
          )}
          <ul className="space-y-2">
            {data.tasks_today.map((t) => (
              <li key={t.id} className="flex items-center gap-3 rounded-xl border border-light-border p-3 dark:border-white/5">
                <button onClick={() => toggleTask(t.id, t.status)} aria-label="Toggle task">
                  {t.status === 'completed'
                    ? <CheckCircle2 size={20} className="text-emerald-500" />
                    : <Circle size={20} className="text-slate-400 dark:text-ink-faint" />}
                </button>
                <div className="min-w-0 flex-1">
                  <p className={`truncate text-sm font-semibold ${t.status === 'completed' ? 'line-through opacity-50' : ''}`}>{t.title}</p>
                  <p className="text-xs text-slate-500 dark:text-ink-faint">
                    {t.start_time ?? 'Anytime'}{t.estimated_minutes ? ` · ${t.estimated_minutes} min` : ''}
                  </p>
                </div>
                <span className={`chip capitalize ${PRIORITY_STYLES[t.priority] ?? PRIORITY_STYLES.low}`}>{t.priority}</span>
              </li>
            ))}
          </ul>
        </motion.section>

        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="card p-5">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-bold"><Sparkles size={18} className="text-accent-blue" /> AI insights</h2>
          <ul className="space-y-3">
            {insights.map((ins, i) => (
              <li key={i} className="flex gap-2 rounded-xl bg-accent-blue/5 p-3 text-sm dark:bg-accent-blue/10">
                <Sparkles size={15} className="mt-0.5 shrink-0 text-accent-blue" />
                <span className="text-slate-700 dark:text-ink-muted">{ins}</span>
              </li>
            ))}
          </ul>
          <Link to="/app/insights" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-accent-blue hover:underline">
            Full insights <ArrowRight size={14} />
          </Link>
        </motion.section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-bold">
            {spendChange >= 0 ? <TrendingUp size={18} className="text-red-400" /> : <TrendingDown size={18} className="text-emerald-500" />}
            Spending trend (6 months)
          </h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.expense_trend.map((t) => ({ ...t, label: t.month.slice(5) }))}>
                <XAxis dataKey="label" tick={{ fontSize: 12 }} stroke="currentColor" className="text-slate-400" />
                <YAxis tick={{ fontSize: 12 }} stroke="currentColor" className="text-slate-400" width={60} />
                <Tooltip
                  formatter={(v: unknown) => formatMoney(Number(v ?? 0), currency)}
                  contentStyle={{ background: 'rgba(15,23,42,0.95)', border: 'none', borderRadius: 12, color: '#e6ecf7' }}
                />
                <Bar dataKey="expense" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                <Bar dataKey="income" fill="#34d399" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-bold"><Wallet size={18} className="text-accent-blue" /> Where money went this month</h2>
          {data.spending_by_category.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-500 dark:text-ink-muted">No expenses recorded yet this month.</p>
          ) : (
            <div className="flex items-center gap-4">
              <div className="h-44 w-44 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={data.spending_by_category.slice(0, 8)} dataKey="total" nameKey="category_name" innerRadius={45} outerRadius={70} paddingAngle={2}>
                      {data.spending_by_category.slice(0, 8).map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                    </Pie>
                    <Tooltip formatter={(v: unknown) => formatMoney(Number(v ?? 0), currency)} contentStyle={{ background: 'rgba(15,23,42,0.95)', border: 'none', borderRadius: 12, color: '#e6ecf7' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="min-w-0 flex-1 space-y-1.5 text-sm">
                {data.spending_by_category.slice(0, 6).map((c, i) => (
                  <li key={c.category_name} className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                    <span className="truncate">{c.category_name}</span>
                    <span className="ml-auto font-semibold">{formatMoney(c.total, currency)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        <section className="card p-5">
          <h2 className="mb-3 flex items-center gap-2 text-base font-bold"><Repeat size={16} className="text-emerald-500" /> Habits this week</h2>
          {data.habits_week.length === 0 ? <p className="text-sm text-slate-500 dark:text-ink-muted">No active habits yet.</p> : (
            <ul className="space-y-2">
              {data.habits_week.map((h) => (
                <li key={h.habit_id} className="text-sm">
                  <div className="mb-1 flex justify-between"><span className="truncate">{h.name}</span><span className="text-slate-500">{h.completed_days}/7</span></div>
                  <div className="h-1.5 rounded-full bg-slate-200 dark:bg-navy-700">
                    <div className="h-full rounded-full" style={{ width: `${(h.completed_days / 7) * 100}%`, background: h.color }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card p-5">
          <h2 className="mb-3 flex items-center gap-2 text-base font-bold"><Target size={16} className="text-accent-blue" /> Active goals</h2>
          {data.goals_active.length === 0 ? <p className="text-sm text-slate-500 dark:text-ink-muted">No active goals yet.</p> : (
            <ul className="space-y-2">
              {data.goals_active.slice(0, 4).map((g) => (
                <li key={g.id} className="text-sm">
                  <div className="mb-1 flex justify-between"><span className="truncate">{g.title}</span><span>{g.progress}%</span></div>
                  <div className="h-1.5 rounded-full bg-slate-200 dark:bg-navy-700">
                    <div className="h-full rounded-full bg-accent-blue" style={{ width: `${g.progress}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card p-5">
          <h2 className="mb-3 flex items-center gap-2 text-base font-bold"><ReceiptText size={16} className="text-amber-500" /> Due soon</h2>
          {data.bills_upcoming.length === 0 && data.reminders_upcoming.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-ink-muted">Nothing due in the next 7 days.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {data.bills_upcoming.slice(0, 3).map((b) => (
                <li key={b.id} className="flex justify-between gap-2">
                  <span className="truncate">{b.name}</span>
                  <span className="shrink-0 text-slate-500">{formatDateShort(b.next_due_date)} · {formatMoney(b.amount, currency)}</span>
                </li>
              ))}
              {data.reminders_upcoming.slice(0, 3).map((r) => (
                <li key={r.id} className="flex justify-between gap-2">
                  <span className="truncate">{r.title}</span>
                  <span className="shrink-0 text-slate-500">{relativeDue(r.due_date)}</span>
                </li>
              ))}
            </ul>
          )}
          {data.overdue_count > 0 && (
            <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-500 dark:text-red-300">
              <AlertTriangle size={14} /> {data.overdue_count} overdue task(s)
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
