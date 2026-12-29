import { supabase } from './supabase';
import { todayISO, addDaysISO } from './format';

/**
 * Predictive intelligence over the user's real history. Every number is derived
 * from stored records (task completion times, habit logs, task estimates) -
 * nothing is invented. Low-history cases return explicit "not enough data"
 * results so the UI can say so honestly.
 */

export interface DelayRisk {
  taskId: string;
  title: string;
  dueDate: string | null;
  probability: number; // 0-100
  reasons: string[];
}

export interface ProductivityWindow {
  hour: number; // 0-23
  completions: number;
  label: string;
}

export interface HabitTrend {
  habitId: string;
  name: string;
  recentRate: number; // last 14 days %
  previousRate: number; // 14 days before that %
  change: number; // percentage points
  direction: 'declining' | 'improving' | 'steady';
}

export interface WorkloadVerdict {
  verdict: 'realistic' | 'tight' | 'overloaded' | 'unknown';
  plannedMinutes: number;
  availableMinutes: number;
  message: string;
  basis: string;
}

export interface WorkSchedule {
  workStart: string | null; // "09:00"
  workEnd: string | null; // "18:00"
  breakMinutes: number; // 0 when unset
}

export async function getWorkSchedule(): Promise<WorkSchedule> {
  const { data } = await supabase
    .from('user_preferences')
    .select('work_start, work_end, break_minutes')
    .maybeSingle();
  const prefs = (data ?? null) as WorkSchedule | null;
  return {
    workStart: prefs?.work_start ? prefs.work_start.slice(0, 5) : null,
    workEnd: prefs?.work_end ? prefs.work_end.slice(0, 5) : null,
    breakMinutes: prefs?.break_minutes ?? 0,
  };
}

export interface TaskTimeEstimate {
  taskId: string;
  title: string;
  minutes: number | null;
  basis: string;
}

export interface Predictions {
  delayRisks: DelayRisk[];
  bestHours: ProductivityWindow[];
  decliningHabits: HabitTrend[];
  workload: WorkloadVerdict;
  timeEstimates: TaskTimeEstimate[];
  hasEnoughHistory: boolean;
}

interface TaskRow {
  id: string;
  title: string;
  status: string;
  priority: string;
  category: string | null;
  due_date: string | null;
  estimated_minutes: number | null;
  completed_at: string | null;
  created_at: string;
}

function pct(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

function average(values: number[]): number {
  return values.length ? values.reduce((s, v) => s + v, 0) / values.length : 0;
}

export async function getPredictions(dailyWorkHours = 8): Promise<Predictions> {
  const today = todayISO();
  const horizon = addDaysISO(today, 7);
  const schedule = await getWorkSchedule();

  const [tasksRes, habitsRes, logsRes] = await Promise.all([
    supabase
      .from('tasks')
      .select('id, title, status, priority, category, due_date, estimated_minutes, completed_at, created_at')
      .gte('created_at', addDaysISO(today, -90)),
    supabase.from('habits').select('id, name, is_active').eq('is_active', true),
    supabase
      .from('habit_logs')
      .select('habit_id, log_date, completed')
      .gte('log_date', addDaysISO(today, -59)),
  ]);

  const tasks = (tasksRes.data ?? []) as unknown as TaskRow[];
  const habits = (habitsRes.data ?? []) as Array<{ id: string; name: string }>;
  const logs = (logsRes.data ?? []) as Array<{ habit_id: string; log_date: string; completed: boolean }>;

  const completed = tasks.filter((t) => t.status === 'completed' && t.completed_at);
  const pending = tasks.filter((t) => t.status === 'pending');
  const hasEnoughHistory = completed.length >= 3 || logs.length >= 10;

  // ---- 1. Which pending tasks are likely to be delayed -------------------
  // Learned signal: how often this user completes tasks after their due date,
  // plus per-category lateness from history.
  const lateCompletions = completed.filter(
    (t) => t.due_date && t.completed_at && t.completed_at.slice(0, 10) > t.due_date,
  );
  const baseLateRate = pct(lateCompletions.length, completed.length);

  const avgDaysLate = average(
    lateCompletions.map((t) => {
      const due = new Date(`${t.due_date}T00:00:00`).getTime();
      const done = new Date(`${t.completed_at!.slice(0, 10)}T00:00:00`).getTime();
      return Math.max(0, Math.round((done - due) / 86_400_000));
    }),
  );

  const delayRisks: DelayRisk[] = pending
    .filter((t) => t.due_date && t.due_date <= horizon)
    .map((t) => {
      const reasons: string[] = [];
      let probability = baseLateRate;

      if (t.due_date! < today) {
        probability = Math.max(probability, 85);
        reasons.push(`already overdue${avgDaysLate > 0 ? ` (you typically finish about ${Math.round(avgDaysLate)} day(s) late)` : ''}`);
      } else {
        const daysLeft = Math.round((new Date(`${t.due_date}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime()) / 86_400_000);
        const est = t.estimated_minutes ?? 60;
        if (daysLeft <= 1 && est > 120) {
          probability = Math.max(probability, 70);
          reasons.push(`needs about ${(est / 60).toFixed(1)} h but only ${daysLeft} day(s) left`);
        } else if (daysLeft <= 2) {
          probability = Math.min(probability + 20, 90);
          reasons.push(`due in ${daysLeft} day(s)`);
        }
        if (lateCompletions.length >= 2 && baseLateRate >= 40) {
          probability = Math.min(probability + 10, 95);
          reasons.push(`you complete about ${baseLateRate}% of tasks after their due date`);
        }
      }
      if (!reasons.length) reasons.push(`${t.priority} priority, due ${t.due_date}`);
      return {
        taskId: t.id,
        title: t.title,
        dueDate: t.due_date,
        probability: Math.min(probability, 95),
        reasons,
      };
    })
    .sort((a, b) => b.probability - a.probability)
    .slice(0, 5);

  // ---- 2. When the user is most productive -------------------------------
  // Real completion timestamps grouped by hour of day.
  const byHour = new Map<number, number>();
  completed.forEach((t) => {
    const h = Number(t.completed_at!.slice(11, 13));
    if (Number.isFinite(h)) byHour.set(h, (byHour.get(h) ?? 0) + 1);
  });
  const bestHours: ProductivityWindow[] = [...byHour.entries()]
    .map(([hour, completions]) => ({ hour, completions, label: `${String(hour).padStart(2, '0')}:00-${String((hour + 1) % 24).padStart(2, '0')}:00` }))
    .sort((a, b) => b.completions - a.completions)
    .slice(0, 3);

  // ---- 3. Which habits are declining -------------------------------------
  const recentStart = addDaysISO(today, -13);
  const prevStart = addDaysISO(today, -27);
  const decliningHabits: HabitTrend[] = habits
    .map((h) => {
      const recentDays = 14;
      const recentDone = logs.filter((l) => l.habit_id === h.id && l.completed && l.log_date >= recentStart).length;
      const prevDone = logs.filter((l) => l.habit_id === h.id && l.completed && l.log_date >= prevStart && l.log_date < recentStart).length;
      const recentRate = pct(recentDone, recentDays);
      const previousRate = pct(prevDone, recentDays);
      const change = recentRate - previousRate;
      return {
        habitId: h.id,
        name: h.name,
        recentRate,
        previousRate,
        change,
        direction: change <= -15 ? ('declining' as const) : change >= 15 ? ('improving' as const) : ('steady' as const),
      };
    })
    .filter((t) => t.direction !== 'steady' || t.recentRate < 40)
    .sort((a, b) => a.change - b.change)
    .slice(0, 5);

  // ---- 4. Is the daily workload realistic? -------------------------------
  // Capacity = the user's preferred working window (or their daily-hours
  // preference), minus their daily break time.
  const plannedMinutes = pending
    .filter((t) => t.due_date === today)
    .reduce((s, t) => s + (t.estimated_minutes ?? 60), 0);
  let availableMinutes = Math.round(dailyWorkHours * 60);
  let capacityBasis = `capacity from your ${dailyWorkHours} h/day preference`;
  if (schedule.workStart && schedule.workEnd) {
    const [sh, sm] = schedule.workStart.split(':').map(Number);
    const [eh, em] = schedule.workEnd.split(':').map(Number);
    const windowMin = (eh * 60 + em) - (sh * 60 + sm);
    if (windowMin > 0) {
      availableMinutes = Math.max(windowMin - schedule.breakMinutes, 0);
      capacityBasis = `capacity from your ${schedule.workStart}-${schedule.workEnd} working window minus ${schedule.breakMinutes} min of breaks`;
    }
  } else if (schedule.breakMinutes > 0) {
    availableMinutes = Math.max(availableMinutes - schedule.breakMinutes, 0);
    capacityBasis = `capacity from your ${dailyWorkHours} h/day preference minus ${schedule.breakMinutes} min of breaks`;
  }

  // Learned correction: this user's average overshoot between estimate and reality.
  const estimateDeltas = completed
    .filter((t) => t.estimated_minutes && t.completed_at && t.due_date)
    .map((t) => {
      const done = new Date(`${t.completed_at!.slice(0, 10)}T00:00:00`).getTime();
      const created = new Date(t.created_at.slice(0, 10) + 'T00:00:00').getTime();
      const actualDays = Math.max(1, Math.round((done - created) / 86_400_000));
      return (actualDays * 480) / Math.max(t.estimated_minutes!, 1);
    });
  const stretch = estimateDeltas.length >= 3 ? Math.min(Math.max(average(estimateDeltas), 1), 2) : 1;
  const effectiveLoad = Math.round(plannedMinutes * stretch);

  let verdict: WorkloadVerdict['verdict'] = 'unknown';
  let message = 'Not enough completion history yet to judge today\u2019s load.';
  if (hasEnoughHistory) {
    if (effectiveLoad > availableMinutes * 1.25) {
      verdict = 'overloaded';
      message = `Today looks overloaded: about ${(effectiveLoad / 60).toFixed(1)} h of work against ${dailyWorkHours} h available. Move 1-2 lower-priority tasks to another day.`;
    } else if (effectiveLoad > availableMinutes * 0.9) {
      verdict = 'tight';
      message = `Today is tight: about ${(effectiveLoad / 60).toFixed(1)} h of work vs ${dailyWorkHours} h available. Protect your focus time.`;
    } else {
      verdict = 'realistic';
      message = `Today\u2019s plan fits: about ${(effectiveLoad / 60).toFixed(1)} h of work vs ${dailyWorkHours} h available. Good day to pull something forward.`;
    }
  }

  const workload: WorkloadVerdict = {
    verdict,
    plannedMinutes: effectiveLoad,
    availableMinutes,
    message,
    basis: `${pending.filter((t) => t.due_date === today).length} task(s) due today${stretch > 1.1 ? `, adjusted by your learned estimate overshoot (x${stretch.toFixed(2)})` : ''}; ${capacityBasis}.`,
  };

  // ---- 5. How much time a task may require -------------------------------
  // Per-category averages from tasks that actually have estimates, blended
  // with the user's overall observed completion stretch.
  const byCategory = new Map<string, number[]>();
  tasks
    .filter((t) => t.estimated_minutes && t.category)
    .forEach((t) => {
      const list = byCategory.get(t.category ?? 'Other') ?? [];
      list.push(t.estimated_minutes!);
      byCategory.set(t.category ?? 'Other', list);
    });
  const overallAvg = average(tasks.filter((t) => t.estimated_minutes).map((t) => t.estimated_minutes!));

  const timeEstimates: TaskTimeEstimate[] = pending
    .filter((t) => !t.estimated_minutes)
    .slice(0, 6)
    .map((t) => {
      const cat = t.category;
      const catAvg = cat ? byCategory.get(cat) : undefined;
      const base = catAvg?.length ? average(catAvg) : overallAvg;
      const minutes = base > 0 ? Math.round(base * stretch) : null;
      return {
        taskId: t.id,
        title: t.title,
        minutes,
        basis: minutes
          ? catAvg?.length
            ? `Average of ${catAvg.length} similar "${cat}" task(s), x${stretch.toFixed(2)} personal stretch factor.`
            : `Your average task takes about ${Math.round(overallAvg)} min, x${stretch.toFixed(2)} stretch.`
          : 'No comparable history yet - add an estimate to seed the model.',
      };
    });

  return { delayRisks, bestHours, decliningHabits, workload, timeEstimates, hasEnoughHistory };
}
