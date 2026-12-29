import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Repeat, Flame, CheckCircle2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Habit, HabitLog } from '@/lib/types';
import { todayISO, addDaysISO } from '@/lib/format';
import { Modal, Spinner, EmptyState, ErrorBanner, useToggle } from '@/components/ui';

const LAST_7 = Array.from({ length: 7 }, (_, i) => addDaysISO(todayISO(), i - 6));

export default function HabitsPage() {
  const [habits, setHabits] = useState<Habit[]>([]);
  const [logs, setLogs] = useState<HabitLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const modal = useToggle();

  const [name, setName] = useState('');
  const [category, setCategory] = useState<Habit['category']>('health');
  const [frequency, setFrequency] = useState<'daily' | 'weekly'>('daily');
  const [color, setColor] = useState('#34d399');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    const [hRes, lRes] = await Promise.all([
      supabase.from('habits').select('*').eq('is_active', true).order('created_at'),
      supabase.from('habit_logs').select('*').gte('log_date', LAST_7[0]),
    ]);
    if (hRes.error) setError(hRes.error.message);
    else setHabits((hRes.data ?? []) as Habit[]);
    if (lRes.error) setError(lRes.error.message);
    else setLogs((lRes.data ?? []) as HabitLog[]);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const toggleLog = async (habitId: string, day: string) => {
    const existing = logs.find((l) => l.habit_id === habitId && l.log_date === day);
    if (existing) {
      const { error: err } = await supabase.from('habit_logs').delete().eq('id', existing.id);
      if (err) { setError(err.message); return; }
      setLogs((prev) => prev.filter((l) => l.id !== existing.id));
    } else {
      const { data, error: err } = await supabase.from('habit_logs').insert({ habit_id: habitId, log_date: day, completed: true }).select();
      if (err) { setError(err.message); return; }
      if (data) setLogs((prev) => [...prev, ...(data as HabitLog[])]);
    }
  };

  const addHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const { data, error: err } = await supabase
      .from('habits')
      .insert({ name, category, target_frequency: frequency, target_per_week: frequency === 'weekly' ? 3 : null, color })
      .select();
    setSaving(false);
    if (err) { setError(err.message); return; }
    if (data) setHabits((prev) => [...prev, ...(data as Habit[])]);
    modal.set(false);
    setName('');
  };

  const remove = async (id: string) => {
    const { error: err } = await supabase.from('habits').update({ is_active: false }).eq('id', id);
    if (err) { setError(err.message); return; }
    setHabits((prev) => prev.filter((h) => h.id !== id));
  };

  const streakOf = useMemo(() => {
    return (habitId: string) => {
      let streak = 0;
      for (let i = 0; i < 60; i++) {
        const day = addDaysISO(todayISO(), -i);
        const has = logs.some((l) => l.habit_id === habitId && l.log_date === day && l.completed);
        if (has) streak++;
        else if (i > 0) break;
        else continue;
      }
      return streak;
    };
  }, [logs]);

  if (loading) return <Spinner label="Loading habits..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Habits</h1>
          <p className="text-sm text-slate-500 dark:text-ink-muted">Small consistent actions, tracked honestly.</p>
        </div>
        <button onClick={modal.toggle} className="btn-primary"><Plus size={16} /> Add habit</button>
      </div>

      {error && <ErrorBanner message={error} />}

      {habits.length === 0 ? (
        <EmptyState icon={<Repeat size={36} />} title="No active habits" hint="Start with one small daily habit." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {habits.map((h) => {
            const weekCount = LAST_7.filter((d) => logs.some((l) => l.habit_id === h.id && l.log_date === d && l.completed)).length;
            const streak = streakOf(h.id);
            return (
              <div key={h.id} className="card p-5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: h.color }} />
                    <h3 className="truncate font-bold">{h.name}</h3>
                  </div>
                  <button onClick={() => remove(h.id)} className="btn-ghost p-1.5 text-slate-400 hover:text-red-500" aria-label="Remove habit"><Trash2 size={15} /></button>
                </div>
                <p className="mb-3 flex items-center gap-1.5 text-xs text-slate-500 dark:text-ink-muted">
                  <Flame size={13} className="text-amber-500" /> {streak} day streak · {weekCount}/7 this week
                </p>
                <div className="flex justify-between gap-1.5">
                  {LAST_7.map((d) => {
                    const done = logs.some((l) => l.habit_id === h.id && l.log_date === d && l.completed);
                    return (
                      <button
                        key={d}
                        onClick={() => toggleLog(h.id, d)}
                        className={`flex h-9 flex-1 flex-col items-center justify-center rounded-lg text-[10px] transition-colors ${
                          done ? 'text-white' : 'bg-slate-100 text-slate-400 hover:bg-slate-200 dark:bg-navy-800 dark:text-ink-faint'
                        }`}
                        style={done ? { background: h.color } : undefined}
                        aria-label={`Toggle ${h.name} on ${d}`}
                      >
                        {done ? <CheckCircle2 size={14} /> : <span>{new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { weekday: 'narrow' })}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={modal.on} onClose={modal.toggle} title="Add habit">
        <form onSubmit={addHabit} className="space-y-4">
          <div>
            <label className="label" htmlFor="h-name">Name</label>
            <input id="h-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Morning walk" required maxLength={100} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="h-cat">Category</label>
              <select id="h-cat" className="input capitalize" value={category} onChange={(e) => setCategory(e.target.value as Habit['category'])}>
                {['health', 'learning', 'work', 'mindfulness', 'finance', 'personal'].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="h-freq">Frequency</label>
              <select id="h-freq" className="input" value={frequency} onChange={(e) => setFrequency(e.target.value as 'daily' | 'weekly')}>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="h-color">Color</label>
              <input id="h-color" type="color" className="input h-11" value={color} onChange={(e) => setColor(e.target.value)} />
            </div>
          </div>
          <button type="submit" className="btn-primary w-full" disabled={saving}>{saving ? 'Saving...' : 'Add habit'}</button>
        </form>
      </Modal>
    </div>
  );
}
