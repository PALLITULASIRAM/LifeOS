import { useEffect, useMemo, useState } from 'react';
import { Sparkles, CalendarClock, Wallet, Repeat, Target, TrendingUp, BrainCircuit, AlertTriangle, Clock, Activity, Gauge, Timer } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { DashboardData, WeeklyReportPayload } from '@/lib/types';
import { getPredictions, type Predictions } from '@/lib/predictions';
import { formatMoney, todayISO, addDaysISO } from '@/lib/format';
import { Spinner, ErrorBanner, StatCard } from '@/components/ui';

interface Pattern {
  title: string;
  detail: string;
  basis: string;
}

export default function InsightsPage() {
  const [dash, setDash] = useState<DashboardData | null>(null);
  const [report, setReport] = useState<WeeklyReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currency, setCurrency] = useState('INR');
  const [pred, setPred] = useState<Predictions | null>(null);
  const [simSavings, setSimSavings] = useState('3000');
  const [simMonths, setSimMonths] = useState('12');

  useEffect(() => {
    (async () => {
      setLoading(true);
      const [dashRes, prefRes] = await Promise.all([
        supabase.rpc('get_dashboard_data'),
        supabase.from('user_preferences').select('currency').maybeSingle(),
      ]);
      if (dashRes.error) setError(dashRes.error.message);
      else setDash(dashRes.data as DashboardData);
      if (prefRes.data) setCurrency((prefRes.data as { currency: string }).currency);
      const prefs = (prefRes.data ?? null) as { currency: string; daily_work_hours?: number } | null;
      getPredictions(prefs?.daily_work_hours ?? 8)
        .then(setPred)
        .catch(() => setPred(null));
      setLoading(false);
    })();
  }, []);

  const patterns = useMemo((): Pattern[] => {
    if (!dash) return [];
    const out: Pattern[] = [];
    const { expense_month, expense_prev, income_month, overdue_count, pending_count, habits_week, spending_by_category, budgets } = dash;

    if (expense_prev > 0) {
      const pct = Math.round(((expense_month - expense_prev) / expense_prev) * 100);
      out.push({
        title: `Spending is ${pct >= 0 ? 'up' : 'down'} ${Math.abs(pct)}% versus last month`,
        detail: pct > 15
          ? 'Consider setting a budget for your top category before month-end.'
          : pct < -10
            ? 'Great trend. Consider moving part of the difference into savings.'
            : 'Spending is holding steady compared to last month.',
        basis: `This month ${formatMoney(expense_month, currency)} vs last month ${formatMoney(expense_prev, currency)} (recorded transactions).`,
      });
    }

    const overBudget = budgets.filter((b) => b.spent > b.amount);
    if (overBudget.length) {
      out.push({
        title: `${overBudget.length} budget(s) exceeded`,
        detail: `${overBudget.map((b) => b.category_name).join(', ')} went over the monthly limit you set.`,
        basis: overBudget.map((b) => `${b.category_name}: ${formatMoney(b.spent, currency)} of ${formatMoney(b.amount, currency)}`).join('; '),
      });
    }

    const inconsistent = habits_week.filter((h) => h.completed_days <= 2);
    if (habits_week.length > 0 && inconsistent.length > 0) {
      out.push({
        title: `${inconsistent.length} habit(s) need attention`,
        detail: `${inconsistent.map((h) => h.name).join(', ')} were completed on 2 or fewer of the last 7 days. Try shrinking the habit to a 5-minute version rather than skipping it.`,
        basis: 'Completion counts from your habit logs over the last 7 days.',
      });
    }

    if (overdue_count >= 3) {
      out.push({
        title: 'Schedule overload pattern detected',
        detail: `${overdue_count} tasks are overdue. Your planned daily workload is likely too ambitious - reschedule 2-3 per day.`,
        basis: `${overdue_count} overdue of ${pending_count} pending tasks.`,
      });
    }

    if (income_month > 0) {
      const rate = Math.round(((income_month - expense_month) / income_month) * 100);
      out.push({
        title: `Savings rate: ${rate}%`,
        detail: rate >= 20 ? 'Strong month. Keep automating the surplus into savings.' : 'Aim for 20% - review your top spending category for a quick win.',
        basis: `Income ${formatMoney(income_month, currency)} minus expenses ${formatMoney(expense_month, currency)} this month.`,
      });
    }

    if (!out.length) {
      out.push({ title: 'Not enough history yet', detail: 'Add tasks, transactions and habits - patterns appear after a couple of weeks of data.', basis: 'Current record counts are too low for analysis.' });
    }
    return out;
  }, [dash, currency]);

  const whatIf = useMemo(() => {
    if (!dash) return null;
    const extra = Number(simSavings) || 0;
    const months = Number(simMonths) || 12;
    const surplus = dash.income_month - dash.expense_month;
    const feasible = surplus >= extra;
    return {
      total: extra * months,
      feasible,
      surplus,
      note: feasible
        ? `Your current monthly surplus (${formatMoney(surplus, currency)}) can absorb an extra ${formatMoney(extra, currency)}/month.`
        : `Your current surplus is only ${formatMoney(surplus, currency)}/month, so an extra ${formatMoney(extra, currency)} would need a spending cut first.`,
    };
  }, [dash, simSavings, simMonths]);

  const generateWeeklyReport = async () => {
    if (!dash) return;
    setError(null);
    const weekStart = addDaysISO(todayISO(), -6);
    const { data: txs, error: txErr } = await supabase
      .from('transactions')
      .select('type, amount, category_name')
      .gte('transaction_date', weekStart)
      .lte('transaction_date', todayISO());
    if (txErr) { setError(txErr.message); return; }
    const rows = (txs ?? []) as Array<{ type: string; amount: number; category_name: string }>;
    const catMap = new Map<string, number>();
    rows.filter((r) => r.type === 'expense').forEach((r) => catMap.set(r.category_name, (catMap.get(r.category_name) ?? 0) + Number(r.amount)));
    const payload: WeeklyReportPayload = {
      week_start: weekStart,
      tasks_completed: dash.completed_today,
      tasks_missed: dash.overdue_count,
      expense_total: rows.filter((r) => r.type === 'expense').reduce((s, r) => s + Number(r.amount), 0),
      income_total: rows.filter((r) => r.type === 'income').reduce((s, r) => s + Number(r.amount), 0),
      top_categories: [...catMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, total]) => ({ name, total })),
      habit_rate: dash.habits_week.length
        ? Math.round((dash.habits_week.reduce((s, h) => s + h.completed_days, 0) / (dash.habits_week.length * 7)) * 100)
        : 0,
      goals_progress: dash.goals_active.map((g) => ({ title: g.title, progress: g.progress })),
      upcoming_bills_total: dash.bills_upcoming.reduce((s, b) => s + Number(b.amount), 0),
      recommendations: patterns.map((p) => `${p.title}: ${p.detail}`),
    };
    setReport(payload);
    await supabase.from('weekly_reports').upsert({
      week_start_date: weekStart,
      payload,
    }, { onConflict: 'user_id,week_start_date' });
  };

  if (loading || !dash) return <Spinner label="Crunching your patterns..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Insights</h1>
          <p className="text-sm text-slate-500 dark:text-ink-muted">Every insight shows the data behind it. Predictions are labeled as estimates.</p>
        </div>
        <button onClick={generateWeeklyReport} className="btn-primary"><Sparkles size={16} /> Generate weekly review</button>
      </div>

      {error && <ErrorBanner message={error} />}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="This month expenses" value={formatMoney(dash.expense_month, currency)} sub={`Last month ${formatMoney(dash.expense_prev, currency)}`} />
        <StatCard label="Habit completion (week)" value={`${dash.habits_week.length ? Math.round((dash.habits_week.reduce((s, h) => s + h.completed_days, 0) / (dash.habits_week.length * 7)) * 100) : 0}%`} sub={`${dash.habits_week.length} active habits`} />
        <StatCard label="Upcoming bills (7d)" value={formatMoney(dash.bills_upcoming.reduce((s, b) => s + Number(b.amount), 0), currency)} sub={`${dash.bills_upcoming.length} payments`} />
      </div>

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-lg font-bold"><BrainCircuit size={18} className="text-accent-blue" /> Predictive intelligence</h2>
        <p className="text-sm text-slate-500 dark:text-ink-muted">Learned from your own history - completion times, habit logs and estimates. All figures are estimates.</p>
        {!pred ? (
          <div className="card p-5 text-sm text-slate-500 dark:text-ink-muted">Predictions are being computed from your records...</div>
        ) : !pred.hasEnoughHistory ? (
          <div className="card p-5">
            <p className="font-bold">Not enough history yet</p>
            <p className="mt-1 text-sm text-slate-600 dark:text-ink-muted">Complete a few tasks and log some habit check-ins - predictions appear after a couple of weeks of real activity.</p>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card p-5">
              <p className="flex items-center gap-2 font-bold"><AlertTriangle size={16} className="text-amber-500" /> Likely to be delayed</p>
              {pred.delayRisks.length === 0 ? (
                <p className="mt-2 text-sm text-slate-600 dark:text-ink-muted">No risky deadlines this week - your schedule looks clear.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {pred.delayRisks.map((r) => (
                    <li key={r.taskId} className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-navy-850">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">{r.title}</span>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${r.probability >= 70 ? 'bg-red-500/15 text-red-600 dark:text-red-300' : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'}`}>{r.probability}%</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-ink-faint">{r.reasons.join(' - ')}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="card p-5">
              <p className="flex items-center gap-2 font-bold"><Clock size={16} className="text-accent-blue" /> Your most productive hours</p>
              {pred.bestHours.length === 0 ? (
                <p className="mt-2 text-sm text-slate-600 dark:text-ink-muted">Complete a few tasks and your peak hours will show up here.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {pred.bestHours.map((h) => {
                    const max = pred.bestHours[0].completions || 1;
                    return (
                      <li key={h.hour} className="text-sm">
                        <div className="flex items-center justify-between"><span className="font-semibold">{h.label}</span><span className="text-xs text-slate-500">{h.completions} task(s) completed</span></div>
                        <div className="mt-1 h-2 rounded-full bg-slate-100 dark:bg-navy-800">
                          <div className="h-2 rounded-full bg-accent-blue" style={{ width: `${Math.max((h.completions / max) * 100, 12)}%` }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="mt-3 text-xs text-slate-500 dark:text-ink-faint">Based on when you actually completed tasks (timestamps on completed records).</p>
            </div>

            <div className="card p-5">
              <p className="flex items-center gap-2 font-bold"><Activity size={16} className="text-red-400" /> Habits that are declining</p>
              {pred.decliningHabits.length === 0 ? (
                <p className="mt-2 text-sm text-slate-600 dark:text-ink-muted">No declining habits - all trends look healthy or flat.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {pred.decliningHabits.map((h) => (
                    <li key={h.habitId} className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-navy-850">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">{h.name}</span>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${h.direction === 'declining' ? 'bg-red-500/15 text-red-600 dark:text-red-300' : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'}`}>
                          {h.change >= 0 ? '+' : ''}{h.change} pts
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-ink-faint">Last 14 days {h.recentRate}% vs {h.previousRate}% the two weeks before.</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="card p-5">
              <p className="flex items-center gap-2 font-bold"><Gauge size={16} className="text-accent-blue" /> Is today’s workload realistic?</p>
              <p className={`mt-2 inline-block rounded-full px-2 py-0.5 text-xs font-bold ${pred.workload.verdict === 'overloaded' ? 'bg-red-500/15 text-red-600 dark:text-red-300' : pred.workload.verdict === 'tight' ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300' : pred.workload.verdict === 'realistic' ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300' : 'bg-slate-500/15 text-slate-500'}`}>
                {pred.workload.verdict}
              </p>
              <p className="mt-2 text-sm text-slate-600 dark:text-ink-muted">{pred.workload.message}</p>
              <p className="mt-2 text-xs text-slate-500 dark:text-ink-faint">Basis: {pred.workload.basis}</p>
            </div>

            <div className="card p-5 lg:col-span-2">
              <p className="flex items-center gap-2 font-bold"><Timer size={16} className="text-accent-blue" /> Predicted time for your unestimated tasks</p>
              {pred.timeEstimates.length === 0 ? (
                <p className="mt-2 text-sm text-slate-600 dark:text-ink-muted">Every pending task already has a time estimate - nothing to predict.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {pred.timeEstimates.map((e) => (
                    <li key={e.taskId} className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-navy-850">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">{e.title}</span>
                        <span className="shrink-0 text-xs font-bold text-accent-blue">{e.minutes ? `${(e.minutes / 60).toFixed(1)} h (about ${e.minutes} min)` : 'unknown'}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-ink-faint">{e.basis}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-lg font-bold"><TrendingUp size={18} className="text-accent-blue" /> Life pattern intelligence</h2>
        {patterns.map((p, i) => (
          <div key={i} className="card p-5">
            <p className="font-bold">{p.title}</p>
            <p className="mt-1 text-sm text-slate-600 dark:text-ink-muted">{p.detail}</p>
            <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500 dark:bg-navy-850 dark:text-ink-faint">Basis: {p.basis}</p>
          </div>
        ))}
      </section>

      <section className="card p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold"><Wallet size={18} className="text-accent-blue" /> What-if simulator</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-ink-muted">Deterministic arithmetic on your real monthly surplus - clearly an estimate.</p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div>
            <label className="label" htmlFor="w-sav">Extra monthly savings</label>
            <input id="w-sav" type="number" min="0" className="input w-40" value={simSavings} onChange={(e) => setSimSavings(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="w-months">Months</label>
            <input id="w-months" type="number" min="1" max="60" className="input w-28" value={simMonths} onChange={(e) => setSimMonths(e.target.value)} />
          </div>
        </div>
        {whatIf && (
          <div className="mt-4 rounded-xl bg-accent-blue/5 p-4 dark:bg-accent-blue/10">
            <p className="text-2xl font-extrabold text-accent-blue">{formatMoney(whatIf.total, currency)}</p>
            <p className="mt-1 text-sm text-slate-600 dark:text-ink-muted">saved after {simMonths} months. {whatIf.note}</p>
          </div>
        )}
      </section>

      {report && (
        <section className="card p-5">
          <h2 className="flex items-center gap-2 text-lg font-bold"><CalendarClock size={18} className="text-accent-blue" /> Weekly life review</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <ul className="space-y-1.5 text-sm">
              <li className="flex items-center gap-2"><Repeat size={14} className="text-emerald-500" /> Habit rate: {report.habit_rate}%</li>
              <li className="flex items-center gap-2"><Wallet size={14} className="text-red-400" /> Spent: {formatMoney(report.expense_total, currency)}</li>
              <li className="flex items-center gap-2"><Target size={14} className="text-accent-blue" /> Goals tracked: {report.goals_progress.length}</li>
            </ul>
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Recommendations</p>
              <ul className="space-y-1 text-sm text-slate-600 dark:text-ink-muted">
                {report.recommendations.slice(0, 3).map((r, i) => <li key={i}>- {r}</li>)}
              </ul>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
