import { useEffect, useMemo, useState } from 'react';
import { Plus, CalendarClock, CheckCircle2, Circle, AlertTriangle, Wand2, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Task, TaskPriority, TaskCategory } from '@/lib/types';
import { todayISO, addDaysISO, relativeDue, formatTime } from '@/lib/format';
import { Modal, Spinner, EmptyState, ErrorBanner, useToggle } from '@/components/ui';

const PRIORITIES: TaskPriority[] = ['low', 'medium', 'high', 'urgent'];
const CATEGORIES: TaskCategory[] = ['work', 'learning', 'health', 'personal', 'finance', 'other'];
const PRIORITY_STYLES: Record<string, string> = {
  urgent: 'bg-red-500/15 text-red-500 dark:text-red-300',
  high: 'bg-amber-500/15 text-amber-600 dark:text-amber-300',
  medium: 'bg-sky-500/15 text-sky-600 dark:text-sky-300',
  low: 'bg-slate-500/15 text-slate-500 dark:text-slate-300',
};

interface AiSuggestion {
  title: string;
  reason: string;
}

export default function PlannerPage() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'today' | 'pending' | 'completed'>('all');
  const [suggestions, setSuggestions] = useState<AiSuggestion[]>([]);
  const [aiBusy, setAiBusy] = useState(false);
  const modal = useToggle();

  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [category, setCategory] = useState<TaskCategory>('personal');
  const [dueDate, setDueDate] = useState(todayISO());
  const [startTime, setStartTime] = useState('');
  const [estimate, setEstimate] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    const { data, error: err } = await supabase
      .from('tasks')
      .select('*')
      .neq('status', 'archived')
      .order('due_date', { ascending: true, nullsFirst: false })
      .order('priority', { ascending: false });
    if (err) setError(err.message);
    else { setTasks((data ?? []) as Task[]); setError(null); }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const addTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const { data: created, error: err } = await supabase
      .from('tasks')
      .insert({
        title,
        priority,
        category,
        due_date: dueDate || null,
        start_time: startTime || null,
        estimated_minutes: estimate ? Number(estimate) : null,
      })
      .select();
    setSaving(false);
    if (err) { setError(err.message); return; }
    if (created) setTasks((prev) => [...prev, ...(created as Task[])]);
    modal.set(false);
    setTitle(''); setStartTime(''); setEstimate('');
  };

  const toggle = async (t: Task) => {
    const completed = t.status !== 'completed';
    const { data: updated, error: err } = await supabase
      .from('tasks')
      .update({ status: completed ? 'completed' : 'pending', completed_at: completed ? new Date().toISOString() : null })
      .eq('id', t.id)
      .select();
    if (err) { setError(err.message); return; }
    if (updated) setTasks((prev) => prev.map((x) => (x.id === t.id ? (updated[0] as Task) : x)));
  };

  const remove = async (id: string) => {
    const { error: err } = await supabase.from('tasks').delete().eq('id', id);
    if (err) { setError(err.message); return; }
    setTasks((prev) => prev.filter((t) => t.id !== id));
  };

  // Deterministic schedule analysis: conflicts + overload + realistic recovery.
  const analyzeSchedule = async () => {
    setAiBusy(true);
    const today = todayISO();
    const pending = tasks.filter((t) => t.status === 'pending');
    const byDay = new Map<string, number>();
    pending.forEach((t) => {
      if (t.due_date) byDay.set(t.due_date, (byDay.get(t.due_date) ?? 0) + (t.estimated_minutes ?? 60));
    });
    const found: AiSuggestion[] = [];

    for (const [day, minutes] of byDay) {
      if (minutes > 480) {
        const dayTasks = pending.filter((t) => t.due_date === day).sort((a, b) => (b.estimated_minutes ?? 60) - (a.estimated_minutes ?? 60));
        const move = dayTasks[0];
        if (move) {
          found.push({
            title: `Move "${move.title}" from ${day} to ${addDaysISO(day, 1)}`,
            reason: `${day} is overloaded at ${(minutes / 60).toFixed(1)}h of planned work. Moving the largest item keeps the day achievable.`,
          });
        }
      }
    }

    // Conflict: same-day tasks with overlapping times
    for (const day of [...byDay.keys()]) {
      const timed = pending.filter((t) => t.due_date === day && t.start_time).sort((a, b) => (a.start_time ?? '').localeCompare(b.start_time ?? ''));
      for (let i = 1; i < timed.length; i++) {
        const prevEnd = (timed[i - 1].start_time ?? '00:00').slice(0, 5);
        if (timed[i].start_time && (timed[i].start_time ?? '').slice(0, 5) < prevEnd) {
          found.push({ title: `Overlap on ${day}: "${timed[i - 1].title}" and "${timed[i].title}"`, reason: 'Two tasks are scheduled at overlapping times. Adjust one of the start times.' });
          break;
        }
      }
    }

    // Overdue backlog recovery
    const overdue = pending.filter((t) => t.due_date && t.due_date < today);
    if (overdue.length >= 3) {
      found.push({
        title: `Recover ${overdue.length} overdue tasks gradually`,
        reason: `You have ${overdue.length} overdue tasks. Reschedule 2-3 per day rather than all at once - completion rates stay higher with smaller daily loads.`,
      });
    }

    if (!found.length) found.push({ title: 'Schedule looks healthy', reason: 'No overloaded days or overlaps detected in your pending tasks.' });
    setSuggestions(found);
    setAiBusy(false);
  };

  const applySuggestion = async (s: AiSuggestion) => {
    const match = s.title.match(/Move "(.+)" from (\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2})/);
    if (!match) return;
    const task = tasks.find((t) => t.title === match[1] && t.due_date === match[2]);
    if (!task) return;
    const { data: updated, error: err } = await supabase.from('tasks').update({ due_date: match[3] }).eq('id', task.id).select();
    if (err) { setError(err.message); return; }
    if (updated) setTasks((prev) => prev.map((t) => (t.id === task.id ? (updated[0] as Task) : t)));
    setSuggestions((prev) => prev.filter((x) => x !== s));
  };

  const visible = useMemo(() => {
    const today = todayISO();
    if (filter === 'today') return tasks.filter((t) => t.due_date === today);
    if (filter === 'pending') return tasks.filter((t) => t.status === 'pending');
    if (filter === 'completed') return tasks.filter((t) => t.status === 'completed');
    return tasks;
  }, [tasks, filter]);

  if (loading) return <Spinner label="Loading planner..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">My Planner</h1>
          <p className="text-sm text-slate-500 dark:text-ink-muted">Tasks, priorities and schedule health.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={analyzeSchedule} disabled={aiBusy} className="btn-ghost border border-light-border dark:border-white/10">
            <Wand2 size={16} /> {aiBusy ? 'Analyzing...' : 'Analyze schedule'}
          </button>
          <button onClick={modal.toggle} className="btn-primary"><Plus size={16} /> Add task</button>
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      {suggestions.length > 0 && (
        <div className="card border-accent-blue/30 p-5">
          <h2 className="mb-3 flex items-center gap-2 font-bold"><Wand2 size={16} className="text-accent-blue" /> Schedule analysis</h2>
          <ul className="space-y-3">
            {suggestions.map((s, i) => (
              <li key={i} className="flex flex-wrap items-start justify-between gap-3 rounded-xl bg-accent-blue/5 p-3 dark:bg-accent-blue/10">
                <div>
                  <p className="text-sm font-semibold">{s.title}</p>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-ink-muted">{s.reason}</p>
                </div>
                {s.title.startsWith('Move ') && (
                  <button onClick={() => applySuggestion(s)} className="btn-primary px-3 py-1.5 text-xs">Apply</button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex gap-2">
        {(['all', 'today', 'pending', 'completed'] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`chip px-3 py-1.5 capitalize ${filter === f ? 'bg-accent-blue text-white' : 'bg-slate-100 text-slate-600 dark:bg-navy-800 dark:text-ink-muted'}`}
          >
            {f}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <EmptyState icon={<CalendarClock size={36} />} title="No tasks here" hint="Add your first task to get started." />
      ) : (
        <ul className="space-y-2">
          {visible.map((t) => {
            const overdue = t.status === 'pending' && t.due_date && t.due_date < todayISO();
            return (
              <li key={t.id} className="card flex items-center gap-3 p-4">
                <button onClick={() => toggle(t)} aria-label="Toggle task">
                  {t.status === 'completed' ? <CheckCircle2 size={20} className="text-emerald-500" /> : <Circle size={20} className="text-slate-400 dark:text-ink-faint" />}
                </button>
                <div className="min-w-0 flex-1">
                  <p className={`truncate font-semibold ${t.status === 'completed' ? 'line-through opacity-50' : ''}`}>{t.title}</p>
                  <p className="text-xs text-slate-500 dark:text-ink-faint">
                    {t.due_date ? relativeDue(t.due_date) : 'No date'}
                    {t.start_time ? ` · ${formatTime(t.start_time)}` : ''}
                    {t.estimated_minutes ? ` · ${t.estimated_minutes} min` : ''}
                    {` · ${t.category}`}
                  </p>
                </div>
                {overdue && <AlertTriangle size={16} className="shrink-0 text-red-400" />}
                <span className={`chip capitalize ${PRIORITY_STYLES[t.priority]}`}>{t.priority}</span>
                <button onClick={() => remove(t.id)} className="btn-ghost p-2 text-slate-400 hover:text-red-500" aria-label="Delete task">
                  <Trash2 size={16} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <Modal open={modal.on} onClose={modal.toggle} title="Add task">
        <form onSubmit={addTask} className="space-y-4">
          <div>
            <label className="label" htmlFor="t-title">Title</label>
            <input id="t-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What needs doing?" required maxLength={200} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="t-priority">Priority</label>
              <select id="t-priority" className="input capitalize" value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)}>
                {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="t-cat">Category</label>
              <select id="t-cat" className="input capitalize" value={category} onChange={(e) => setCategory(e.target.value as TaskCategory)}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="t-date">Due date</label>
              <input id="t-date" type="date" className="input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="t-time">Start time (optional)</label>
              <input id="t-time" type="time" className="input" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="t-est">Estimate (minutes)</label>
              <input id="t-est" type="number" min={5} max={600} className="input" value={estimate} onChange={(e) => setEstimate(e.target.value)} placeholder="60" />
            </div>
          </div>
          <button type="submit" className="btn-primary w-full" disabled={saving}>{saving ? 'Saving...' : 'Add task'}</button>
        </form>
      </Modal>
    </div>
  );
}
