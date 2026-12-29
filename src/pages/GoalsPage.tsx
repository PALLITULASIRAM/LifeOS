import { useEffect, useState } from 'react';
import { Plus, Trash2, Target, CheckCircle2, Circle, Milestone } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Goal, GoalMilestone } from '@/lib/types';
import { Spinner, EmptyState, ErrorBanner, Modal, useToggle } from '@/components/ui';

export default function GoalsPage() {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [milestones, setMilestones] = useState<GoalMilestone[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const modal = useToggle();

  const [title, setTitle] = useState('');
  const [goalType, setGoalType] = useState<Goal['goal_type']>('personal');
  const [targetDate, setTargetDate] = useState('');
  const [priority, setPriority] = useState<Goal['priority']>('medium');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    const [gRes, mRes] = await Promise.all([
      supabase.from('goals').select('*').order('created_at', { ascending: false }),
      supabase.from('goal_milestones').select('*').order('sort_order'),
    ]);
    if (gRes.error) setError(gRes.error.message);
    else setGoals((gRes.data ?? []) as Goal[]);
    if (mRes.error) setError(mRes.error.message);
    else setMilestones((mRes.data ?? []) as GoalMilestone[]);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const addGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const { data, error: err } = await supabase
      .from('goals')
      .insert({ title, goal_type: goalType, target_date: targetDate || null, priority })
      .select();
    setSaving(false);
    if (err) { setError(err.message); return; }
    if (data) setGoals((prev) => [...(data as Goal[]), ...prev]);
    modal.set(false);
    setTitle(''); setTargetDate('');
  };

  const remove = async (id: string) => {
    const { error: err } = await supabase.from('goals').delete().eq('id', id);
    if (err) { setError(err.message); return; }
    setGoals((prev) => prev.filter((g) => g.id !== id));
    setMilestones((prev) => prev.filter((m) => m.goal_id !== id));
  };

  const toggleMilestone = async (m: GoalMilestone) => {
    const done = !m.is_completed;
    const { data, error: err } = await supabase
      .from('goal_milestones')
      .update({ is_completed: done, completed_at: done ? new Date().toISOString() : null })
      .eq('id', m.id)
      .select();
    if (err) { setError(err.message); return; }
    if (data) setMilestones((prev) => prev.map((x) => (x.id === m.id ? (data[0] as GoalMilestone) : x)));

    // Recompute goal progress from its milestones - real data, no invented numbers.
    const related = milestones.filter((x) => x.goal_id === m.goal_id);
    const total = related.length || 1;
    const doneCount = related.filter((x) => (x.id === m.id ? done : x.is_completed)).length;
    const progress = Math.round((doneCount / total) * 100);
    const { data: gUpd } = await supabase.from('goals').update({ progress, status: progress === 100 ? 'completed' : 'active' }).eq('id', m.goal_id).select();
    if (gUpd) setGoals((prev) => prev.map((g) => (g.id === m.goal_id ? (gUpd[0] as Goal) : g)));
  };

  if (loading) return <Spinner label="Loading goals..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Goals</h1>
          <p className="text-sm text-slate-500 dark:text-ink-muted">Progress comes from completed milestones.</p>
        </div>
        <button onClick={modal.toggle} className="btn-primary"><Plus size={16} /> Add goal</button>
      </div>

      {error && <ErrorBanner message={error} />}

      {goals.length === 0 ? (
        <EmptyState icon={<Target size={36} />} title="No goals yet" hint="Define one meaningful goal and break it into milestones." />
      ) : (
        <div className="space-y-4">
          {goals.map((g) => {
            const ms = milestones.filter((m) => m.goal_id === g.id);
            return (
              <div key={g.id} className="card p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate font-bold">{g.title}</h3>
                    <p className="text-xs capitalize text-slate-500 dark:text-ink-faint">
                      {g.goal_type} · {g.priority} priority{g.target_date ? ` · target ${g.target_date}` : ''} · {g.status}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-bold text-accent-blue">{g.progress}%</span>
                    <button onClick={() => remove(g.id)} className="btn-ghost p-1.5 text-slate-400 hover:text-red-500" aria-label="Delete goal"><Trash2 size={15} /></button>
                  </div>
                </div>
                <div className="mb-4 h-2 rounded-full bg-slate-200 dark:bg-navy-700">
                  <div className="h-full rounded-full bg-accent-blue transition-all" style={{ width: `${g.progress}%` }} />
                </div>
                {ms.length > 0 ? (
                  <ul className="space-y-1.5">
                    {ms.map((m) => (
                      <li key={m.id}>
                        <button onClick={() => toggleMilestone(m)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-white/5">
                          {m.is_completed ? <CheckCircle2 size={16} className="shrink-0 text-emerald-500" /> : <Circle size={16} className="shrink-0 text-slate-400" />}
                          <span className={m.is_completed ? 'line-through opacity-50' : ''}>{m.title}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="flex items-center gap-1.5 text-xs text-slate-400 dark:text-ink-faint"><Milestone size={13} /> No milestones yet - add them from the assistant or planner.</p>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal open={modal.on} onClose={modal.toggle} title="Add goal">
        <form onSubmit={addGoal} className="space-y-4">
          <div>
            <label className="label" htmlFor="g-title">Title</label>
            <input id="g-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Become an AI engineer" required maxLength={150} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="g-type">Type</label>
              <select id="g-type" className="input capitalize" value={goalType} onChange={(e) => setGoalType(e.target.value as Goal['goal_type'])}>
                {['career', 'learning', 'financial', 'fitness', 'personal'].map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="g-priority">Priority</label>
              <select id="g-priority" className="input capitalize" value={priority} onChange={(e) => setPriority(e.target.value as Goal['priority'])}>
                {['low', 'medium', 'high'].map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="g-date">Target date</label>
            <input id="g-date" type="date" className="input" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
          </div>
          <button type="submit" className="btn-primary w-full" disabled={saving}>{saving ? 'Saving...' : 'Add goal'}</button>
        </form>
      </Modal>
    </div>
  );
}
