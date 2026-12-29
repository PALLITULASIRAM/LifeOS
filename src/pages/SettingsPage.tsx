import { useEffect, useState } from 'react';
import { Settings as SettingsIcon, Download, Trash2, Loader2, CheckCircle2, Sparkles, FileSpreadsheet } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import type { UserPreferences } from '@/lib/types';
import { toCsv, downloadCsv } from '@/lib/csv';
import { generatePdfReport, type PdfReportData } from '@/lib/pdfReport';
import { Spinner, ErrorBanner } from '@/components/ui';

export default function SettingsPage() {
  const { user, signOut } = useAuth();
  const [prefs, setPrefs] = useState<UserPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [csvExporting, setCsvExporting] = useState(false);
  const [rangeStart, setRangeStart] = useState(() => localStorage.getItem('lifeos-export-from') ?? `${new Date().toISOString().slice(0, 7)}-01`);
  const [rangeEnd, setRangeEnd] = useState(() => localStorage.getItem('lifeos-export-to') ?? new Date().toISOString().slice(0, 10));

  useEffect(() => {
    localStorage.setItem('lifeos-export-from', rangeStart);
    localStorage.setItem('lifeos-export-to', rangeEnd);
  }, [rangeStart, rangeEnd]);

  const [seeding, setSeeding] = useState(false);
  const [seedResult, setSeedResult] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data, error: err } = await supabase
        .from('user_preferences')
        .select('*')
        .maybeSingle();
      if (err) setError(err.message);
      else if (!data) {
        // First visit: create the profile row for this user.
        const { data: created, error: insErr } = await supabase
          .from('user_preferences')
          .insert({ full_name: user?.email?.split('@')[0] ?? '' })
          .select();
        if (insErr) setError(insErr.message);
        else if (created) setPrefs(created[0] as UserPreferences);
      } else setPrefs(data as UserPreferences);
      setLoading(false);
    })();
  }, [user]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prefs) return;
    setSaving(true);
    setSaved(false);
    const { data, error: err } = await supabase
      .from('user_preferences')
      .update({
        full_name: prefs.full_name,
        currency: prefs.currency,
        daily_work_hours: prefs.daily_work_hours,
        work_start: prefs.work_start || null,
        work_end: prefs.work_end || null,
        break_minutes: prefs.break_minutes ?? null,
        notifications_enabled: prefs.notifications_enabled,
        email_notifications: prefs.email_notifications,
        theme: prefs.theme,
      })
      .eq('id', prefs.id)
      .select();
    setSaving(false);
    if (err) setError(err.message);
    else {
      if (data) setPrefs(data[0] as UserPreferences);
      setSaved(true);
      if (prefs.theme === 'dark') document.documentElement.classList.add('dark');
      else document.documentElement.classList.remove('dark');
    }
  };

  const exportCsvReport = async () => {
    if (!rangeStart || !rangeEnd || rangeStart > rangeEnd) {
      setError('Pick a valid date range: the start date must be on or before the end date.');
      return;
    }
    setCsvExporting(true);
    setError(null);
    const [tasksRes, txRes, habitsRes, logsRes] = await Promise.all([
      supabase.from('tasks').select('*').gte('due_date', rangeStart).lte('due_date', rangeEnd).order('due_date', { ascending: true, nullsFirst: false }),
      supabase.from('transactions').select('*').gte('transaction_date', rangeStart).lte('transaction_date', rangeEnd).order('transaction_date', { ascending: false }),
      supabase.from('habits').select('*').order('created_at'),
      supabase.from('habit_logs').select('habit_id, log_date, completed').gte('log_date', rangeStart).lte('log_date', rangeEnd).order('log_date'),
    ]);
    const errors = [tasksRes.error, txRes.error, habitsRes.error, logsRes.error].filter(Boolean);
    if (errors.length) {
      setError('Export failed: ' + (errors[0] as { message: string }).message);
      setCsvExporting(false);
      return;
    }
    const tasks = (tasksRes.data ?? []) as Array<Record<string, unknown>>;
    downloadCsv(`lifeos-tasks-${rangeStart}-to-${rangeEnd}.csv`, toCsv(
      ['title', 'status', 'priority', 'category', 'due_date', 'start_time', 'estimated_minutes'],
      tasks.map((t) => [t.title, t.status, t.priority, t.category, t.due_date ?? '', t.start_time ?? '', t.estimated_minutes ?? '']),
    ));
    const txs = (txRes.data ?? []) as Array<Record<string, unknown>>;
    downloadCsv(`lifeos-transactions-${rangeStart}-to-${rangeEnd}.csv`, toCsv(
      ['date', 'type', 'description', 'category', 'payment_method', 'amount'],
      txs.map((t) => [t.transaction_date, t.type, t.description, t.category_name, t.payment_method, t.amount]),
    ));
    const habits = (habitsRes.data ?? []) as Array<Record<string, unknown>>;
    const logs = (logsRes.data ?? []) as Array<Record<string, unknown>>;
    downloadCsv(`lifeos-habits-${rangeStart}-to-${rangeEnd}.csv`, toCsv(
      ['habit', 'category', 'date', 'completed'],
      logs.map((l) => {
        const h = habits.find((x) => x.id === l.habit_id);
        return [h?.name ?? 'Unknown habit', h?.category ?? '', l.log_date, l.completed ? 'yes' : 'no'];
      }),
    ));
    setCsvExporting(false);
  };

  const exportAllData = async () => {
    setExporting(true);
    setError(null);
    const tables = ['tasks', 'transactions', 'recurring_payments', 'reminders', 'habits', 'goals', 'documents', 'emergency_contacts', 'vault_items'] as const;
    const dump: Record<string, unknown> = { exported_at: new Date().toISOString() };
    for (const t of tables) {
      const { data, error: err } = await supabase.from(t).select('*');
      if (!err) dump[t] = data ?? [];
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lifeos-data-export.json';
    a.click();
    URL.revokeObjectURL(url);
    setExporting(false);
  };

  if (loading) return <Spinner label="Loading settings..." />;
  if (!prefs) return <ErrorBanner message="Could not load your profile." />;

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight"><SettingsIcon size={22} /> Settings</h1>
        <p className="text-sm text-slate-500 dark:text-ink-muted">Signed in as {user?.email}</p>
      </div>

      {error && <ErrorBanner message={error} />}

      <form onSubmit={save} className="card space-y-5 p-6">
        <h2 className="font-bold">Profile & preferences</h2>
        <div>
          <label className="label" htmlFor="s-name">Full name</label>
          <input id="s-name" className="input" value={prefs.full_name} onChange={(e) => setPrefs({ ...prefs, full_name: e.target.value })} maxLength={80} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="s-currency">Currency</label>
            <select id="s-currency" className="input" value={prefs.currency} onChange={(e) => setPrefs({ ...prefs, currency: e.target.value })}>
              {['INR', 'USD', 'EUR', 'GBP'].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="s-hours">Daily work hours</label>
            <input id="s-hours" type="number" min="1" max="16" step="0.5" className="input" value={prefs.daily_work_hours} onChange={(e) => setPrefs({ ...prefs, daily_work_hours: Number(e.target.value) })} />
          </div>
          <div>
            <label className="label" htmlFor="s-wstart">Work day starts</label>
            <input id="s-wstart" type="time" className="input" value={prefs.work_start ?? ''} onChange={(e) => setPrefs({ ...prefs, work_start: e.target.value || null })} />
          </div>
          <div>
            <label className="label" htmlFor="s-wend">Work day ends</label>
            <input id="s-wend" type="time" className="input" value={prefs.work_end ?? ''} onChange={(e) => setPrefs({ ...prefs, work_end: e.target.value || null })} />
          </div>
          <div>
            <label className="label" htmlFor="s-break">Daily break minutes</label>
            <input id="s-break" type="number" min="0" max="240" step="5" className="input" value={prefs.break_minutes ?? ''} placeholder="e.g. 45" onChange={(e) => setPrefs({ ...prefs, break_minutes: e.target.value === '' ? null : Number(e.target.value) })} />
          </div>
          <div>
            <label className="label" htmlFor="s-theme">Theme</label>
            <select id="s-theme" className="input" value={prefs.theme} onChange={(e) => setPrefs({ ...prefs, theme: e.target.value as 'dark' | 'light' })}>
              <option value="dark">Dark</option>
              <option value="light">Light</option>
            </select>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={prefs.notifications_enabled} onChange={(e) => setPrefs({ ...prefs, notifications_enabled: e.target.checked })} className="h-4 w-4" />
          In-app notifications
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={prefs.email_notifications} onChange={(e) => setPrefs({ ...prefs, email_notifications: e.target.checked })} className="h-4 w-4" />
          Email notifications
        </label>
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving && <Loader2 size={16} className="animate-spin" />}
          {saved && <CheckCircle2 size={16} className="text-emerald-400" />}
          Save changes
        </button>
      </form>

      <section className="card space-y-4 p-6">
        <h2 className="font-bold">Sample data</h2>
        <p className="text-sm text-slate-500 dark:text-ink-muted">
          Fill this account with realistic sample tasks, habits, documents, transactions and bills so you can try the dashboard, insights and AI search right away.
        </p>
        {seedResult && (
          <p className={`rounded-lg px-3 py-2 text-sm ${seedResult.startsWith('Added') ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300' : 'bg-amber-500/10 text-amber-600 dark:text-amber-300'}`}>
            {seedResult}
          </p>
        )}
        <button
          onClick={async () => {
            setSeeding(true);
            setSeedResult(null);
            const { data, error: err } = await supabase.rpc('seed_demo_data');
            setSeeding(false);
            const res = (data ?? {}) as { ok?: boolean; error?: string; tasks?: number; habits?: number; documents?: number; transactions?: number; bills?: number };
            if (err || res.ok === false) {
              setSeedResult(res.error ?? err?.message ?? 'Could not load sample data.');
            } else {
              setSeedResult(`Added ${res.tasks ?? 0} tasks, ${res.habits ?? 0} habits, ${res.documents ?? 0} documents, ${res.transactions ?? 0} transactions and ${res.bills ?? 0} bills. Explore the dashboard and try the AI assistant!`);
            }
          }}
          disabled={seeding}
          className="btn-primary"
        >
          {seeding ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
          {seeding ? 'Loading sample data...' : 'Load sample data'}
        </button>
      </section>

      <section className="card space-y-4 p-6">
        <h2 className="font-bold">Your data</h2>
        <p className="text-sm text-slate-500 dark:text-ink-muted">
          Pick a date range for the CSV report, then download. Tasks are matched by due date, transactions by transaction date, habit check-ins by log date.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="label" htmlFor="exp-start">From</label>
            <input id="exp-start" type="date" className="input" value={rangeStart} max={rangeEnd} onChange={(e) => setRangeStart(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="exp-end">To</label>
            <input id="exp-end" type="date" className="input" value={rangeEnd} min={rangeStart} onChange={(e) => setRangeEnd(e.target.value)} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={exportCsvReport} disabled={csvExporting} className="btn-primary">
            <FileSpreadsheet size={16} /> {csvExporting ? 'Preparing...' : 'Export CSV report (tasks, transactions, habits)'}
          </button>
          <button onClick={exportAllData} disabled={exporting} className="btn-ghost border border-light-border dark:border-white/10">
            <Download size={16} /> {exporting ? 'Preparing...' : 'Export all data (JSON)'}
          </button>
          <button
            onClick={async () => {
              if (!window.confirm('Delete your account and every record permanently? This cannot be undone.')) return;
              await supabase.from('user_preferences').delete().eq('user_id', user?.id ?? '');
              await supabase.auth.signOut();
              window.location.href = '/';
            }}
            className="btn-danger"
          >
            <Trash2 size={16} /> Delete account
          </button>
          <button onClick={() => signOut()} className="btn-ghost">Sign out</button>
        </div>
      </section>
    </div>
  );
}
