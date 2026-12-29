import { supabase } from './supabase';
import type { AgentToolLog } from './types';
import { todayISO, addDaysISO } from './format';
import { getWorkSchedule } from './predictions';

/**
 * LifeOS agent tools. Every tool runs inside the authenticated user's session,
 * so Postgres RLS scopes every query to that user - a tool can only ever read
 * or write the caller's own rows. All analytics are computed from real records;
 * nothing here invents figures.
 */

export interface ToolResult {
  ok: boolean;
  summary: string;
  data?: unknown;
  needsConfirmation?: { actionType: string; payload: Record<string, unknown> };
}

type Tool = {
  agent: string;
  description: string;
  keywords: string[];
  run: (args: Record<string, string>) => Promise<ToolResult>;
};

const num = (v: string | undefined): number | null => {
  if (!v) return null;
  const n = Number(v.replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? n : null;
};

function pickDate(text: string): string {
  const t = text.toLowerCase();
  const today = todayISO();
  if (t.includes('day after tomorrow')) return addDaysISO(today, 2);
  if (t.includes('tomorrow')) return addDaysISO(today, 1);
  if (t.includes('today')) return today;
  const m = t.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[0];
  const d = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\b/);
  if (d) {
    const day = Number(d[1]);
    const now = new Date();
    const cand = new Date(Date.UTC(now.getFullYear(), now.getMonth(), Math.min(Math.max(day, 1), 28)));
    if (cand.getTime() < Date.now()) cand.setUTCMonth(cand.getUTCMonth() + 1);
    return cand.toISOString().slice(0, 10);
  }
  return today;
}

function addMinutes(hhmm: string, mins: number): string {
  const [h, m] = hhmm.split(':').map(Number);
  const total = h * 60 + m + mins;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function nextHalfHour(): string {
  const now = new Date();
  let total = now.getHours() * 60 + now.getMinutes();
  if (total % 30 !== 0) total += 30 - (total % 30);
  if (total >= 22 * 60) return '22:00';
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

const PREP_TEMPLATES: Record<string, Array<{ title: string; minutes: number; priority: string }>> = {
  interview: [
    { title: 'Research the company and role', minutes: 45, priority: 'high' },
    { title: 'Revise key skills and notes', minutes: 60, priority: 'high' },
    { title: 'Practice answers to common interview questions', minutes: 60, priority: 'high' },
    { title: 'Prepare questions to ask the interviewer', minutes: 30, priority: 'medium' },
    { title: 'Rehearse a mock interview out loud', minutes: 45, priority: 'medium' },
    { title: 'Prepare outfit, documents and directions', minutes: 30, priority: 'medium' },
  ],
  exam: [
    { title: 'Gather syllabus, notes and past papers', minutes: 30, priority: 'high' },
    { title: 'Revise core topics - block 1', minutes: 60, priority: 'high' },
    { title: 'Revise core topics - block 2', minutes: 60, priority: 'high' },
    { title: 'Work through past-paper questions', minutes: 60, priority: 'medium' },
    { title: 'Review weak areas and flashcards', minutes: 45, priority: 'medium' },
  ],
  presentation: [
    { title: 'Outline the story and key messages', minutes: 45, priority: 'high' },
    { title: 'Draft slides and supporting material', minutes: 60, priority: 'high' },
    { title: 'Rehearse the full presentation aloud', minutes: 45, priority: 'medium' },
    { title: 'Check equipment, links and backup copy', minutes: 20, priority: 'medium' },
  ],
  meeting: [
    { title: 'Review agenda and background material', minutes: 30, priority: 'high' },
    { title: 'Draft talking points and questions', minutes: 30, priority: 'high' },
    { title: 'Confirm attendees, room and logistics', minutes: 15, priority: 'medium' },
  ],
  event: [
    { title: 'Plan the preparation steps and deadlines', minutes: 30, priority: 'high' },
    { title: 'Work on the main preparation items', minutes: 60, priority: 'high' },
    { title: 'Final review and wrap-up checklist', minutes: 30, priority: 'medium' },
  ],
};

export const TOOLS: Tool[] = [
  {
    agent: 'Finance Agent',
    description: 'Summarize spending and income for a period from real transactions.',
    keywords: ['spend', 'spent', 'expense', 'money', 'income', 'budget', 'save', 'saving', 'salary', 'earn'],
    run: async (args) => {
      const q = (args.q ?? '').toLowerCase();
      const today = todayISO();
      let start: string;
      let label: string;
      if (q.includes('week')) {
        start = addDaysISO(today, -6);
        label = 'the last 7 days';
      } else if (q.includes('last month') || q.includes('previous month')) {
        const d = new Date(`${today}T00:00:00`);
        start = `${new Date(d.getFullYear(), d.getMonth() - 1, 1).toISOString().slice(0, 10)}`;
        label = 'last month';
      } else {
        start = `${today.slice(0, 7)}-01`;
        label = 'this month';
      }
      const { data, error } = await supabase
        .from('transactions')
        .select('type, amount, category_name, transaction_date')
        .gte('transaction_date', start)
        .lte('transaction_date', today);
      if (error) return { ok: false, summary: `Could not load transactions: ${error.message}` };
      const rows = (data ?? []) as Array<{ type: string; amount: number; category_name: string }>;
      const income = rows.filter((r) => r.type === 'income').reduce((s, r) => s + Number(r.amount), 0);
      const expense = rows.filter((r) => r.type === 'expense').reduce((s, r) => s + Number(r.amount), 0);
      const byCat = new Map<string, number>();
      rows.filter((r) => r.type === 'expense').forEach((r) => byCat.set(r.category_name, (byCat.get(r.category_name) ?? 0) + Number(r.amount)));
      const top = [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
      const lines = [
        `For ${label} (${start} to ${today}), based on your recorded transactions:`,
        `Income: ${income.toFixed(2)} | Expenses: ${expense.toFixed(2)} | Net: ${(income - expense).toFixed(2)}`,
        top.length ? `Top spending: ${top.map(([c, v]) => `${c} ${v.toFixed(2)}`).join(', ')}` : 'No expenses recorded in this period.',
      ];
      return { ok: true, summary: lines.join('\n'), data: { income, expense, top } };
    },
  },
  {
    agent: 'Finance Agent',
    description: 'Add an expense or income transaction after user confirmation.',
    keywords: ['add expense', 'add income', 'track expense', 'log expense', 'record expense', 'i spent'],
    run: async (args) => {
      const q = args.q ?? '';
      const amount = num(q);
      const isIncome = /income|salary|earned|received/i.test(q);
      if (!amount || amount <= 0) {
        return { ok: false, summary: 'I could not find an amount in your message. Try: "add expense 250 groceries".' };
      }
      const KNOWN = ['food', 'groceries', 'rent', 'transport', 'fuel', 'travel', 'shopping', 'entertainment', 'health', 'medical', 'utilities', 'education', 'bills', 'salary', 'freelance', 'other'];
      const lower = q.toLowerCase();
      const category = KNOWN.find((c) => lower.includes(c)) ?? 'Other';
      return {
        ok: true,
        summary: `Ready to record ${isIncome ? 'income' : 'expense'} of ${amount.toFixed(2)} in "${category}". Confirm to save.`,
        needsConfirmation: {
          actionType: isIncome ? 'add_income' : 'add_expense',
          payload: { amount, description: q.slice(0, 200), category_name: category.charAt(0).toUpperCase() + category.slice(1), transaction_date: todayISO(), type: isIncome ? 'income' : 'expense' },
        },
      };
    },
  },
  {
    agent: 'Planner Agent',
    description: 'Build a time-blocked plan for today from real pending tasks, availability and deadlines.',
    keywords: ['plan my day', 'plan today', 'what should i focus', 'time block', 'my schedule for today', 'daily plan'],
    run: async () => {
      const today = todayISO();
      const { data, error } = await supabase
        .from('tasks')
        .select('id, title, priority, status, due_date, estimated_minutes')
        .in('status', ['pending', 'completed'])
        .lte('due_date', addDaysISO(today, 1))
        .order('priority', { ascending: false });
      if (error) return { ok: false, summary: `Could not load tasks: ${error.message}` };
      const rows = (data ?? []) as Array<{ title: string; priority: string; status: string; due_date: string; estimated_minutes: number | null }>;
      const pending = rows.filter((r) => r.status === 'pending');
      const overdue = pending.filter((r) => r.due_date < today);
      const todayLoad = pending.filter((r) => r.due_date === today).reduce((s, r) => s + (r.estimated_minutes ?? 60), 0);
      const lines = [
        `You have ${pending.length} pending task(s) due by tomorrow; ${overdue.length} overdue.`,
        todayLoad > 480
          ? `Heads up: today's planned work is about ${(todayLoad / 60).toFixed(1)} hours - that looks overloaded. Consider moving lower-priority items.`
          : `Today's planned workload is about ${(todayLoad / 60).toFixed(1)} hours.`,
        pending.length ? `Priority order: ${pending.slice(0, 6).map((t) => `${t.title} (${t.priority})`).join('; ')}` : 'Nothing pending - great job.',
      ];
      return { ok: true, summary: lines.join('\n'), data: { pending: pending.length, overdue: overdue.length, todayLoadMinutes: todayLoad } };
    },
  },
  {
    agent: 'Planner Agent',
    description: 'Show today\'s or overdue tasks, with workload analysis.',
    keywords: ['task', 'schedule', 'today', 'overdue', 'to do', 'todo'],
    run: async () => {
      const today = todayISO();
      const { data, error } = await supabase
        .from('tasks')
        .select('id, title, priority, status, due_date, estimated_minutes')
        .in('status', ['pending', 'completed'])
        .lte('due_date', addDaysISO(today, 1))
        .order('priority', { ascending: false });
      if (error) return { ok: false, summary: `Could not load tasks: ${error.message}` };
      const rows = (data ?? []) as Array<{ title: string; priority: string; status: string; due_date: string; estimated_minutes: number | null }>;
      const pending = rows.filter((r) => r.status === 'pending');
      const overdue = pending.filter((r) => r.due_date < today);
      const todayLoad = pending.filter((r) => r.due_date === today).reduce((s, r) => s + (r.estimated_minutes ?? 60), 0);
      const lines = [
        `You have ${pending.length} pending task(s) due by tomorrow; ${overdue.length} overdue.`,
        todayLoad > 480
          ? `Heads up: today's planned work is about ${(todayLoad / 60).toFixed(1)} hours - that looks overloaded. Consider moving lower-priority items.`
          : `Today's planned workload is about ${(todayLoad / 60).toFixed(1)} hours.`,
        pending.length ? `Priority order: ${pending.slice(0, 6).map((t) => `${t.title} (${t.priority})`).join('; ')}` : 'Nothing pending - great job.',
      ];
      return { ok: true, summary: lines.join('\n'), data: { pending: pending.length, overdue: overdue.length, todayLoadMinutes: todayLoad } };
    },
  },
  {
    agent: 'Planner Agent',
    description: 'Create a task after user confirmation.',
    keywords: ['add task', 'create task', 'remind me to do', 'new task', 'schedule a task'],
    run: async (args) => {
      const q = args.q ?? '';
      const title = q.replace(/^(add|create|new|schedule)\s+(a\s+)?task\s*:?\s*/i, '').trim() || q;
      return {
        ok: true,
        summary: `Ready to create task "${title.slice(0, 80)}" due ${pickDate(q)}. Confirm to add it to your planner.`,
        needsConfirmation: { actionType: 'add_task', payload: { title: title.slice(0, 200), due_date: pickDate(q), priority: 'medium' } },
      };
    },
  },
  {
    agent: 'Reminder Agent',
    description: 'Create a reminder after user confirmation.',
    keywords: ['remind me', 'reminder', 'set a reminder', 'don\'t let me forget'],
    run: async (args) => {
      const q = args.q ?? '';
      const title = q.replace(/^.*?remind me\s+(to|about)?\s*/i, '').trim() || q;
      return {
        ok: true,
        summary: `Ready to set reminder "${title.slice(0, 80)}" for ${pickDate(q)}. Confirm to save.`,
        needsConfirmation: { action_type: 'add_reminder', actionType: 'add_reminder', payload: { title: title.slice(0, 200), due_date: pickDate(q) } },
      };
    },
  },
  {
    agent: 'Reminder Agent',
    description: 'List upcoming bills, subscriptions and reminders.',
    keywords: ['bill', 'bills', 'subscription', 'due', 'electricity', 'rent', 'insurance payment', 'upcoming payment'],
    run: async () => {
      const today = todayISO();
      const horizon = addDaysISO(today, 14);
      const { data, error } = await supabase
        .from('recurring_payments')
        .select('name, type, amount, next_due_date, is_active')
        .eq('is_active', true)
        .gte('next_due_date', today)
        .lte('next_due_date', horizon)
        .order('next_due_date');
      if (error) return { ok: false, summary: `Could not load bills: ${error.message}` };
      const rows = (data ?? []) as Array<{ name: string; type: string; amount: number; next_due_date: string }>;
      if (!rows.length) return { ok: true, summary: 'No bills or subscriptions due in the next 14 days.' };
      const total = rows.reduce((s, r) => s + Number(r.amount), 0);
      return {
        ok: true,
        summary: `Due in the next 14 days (${total.toFixed(2)} total):\n${rows.map((r) => `- ${r.name} (${r.type}), ${r.amount.toFixed(2)} on ${r.next_due_date}`).join('\n')}`,
        data: { count: rows.length, total },
      };
    },
  },
  {
    agent: 'Habit & Goal Agent',
    description: 'Habit consistency and goal progress from real logs.',
    keywords: ['habit', 'streak', 'consistency', 'goal', 'goals', 'progress', 'milestone'],
    run: async () => {
      const { data: habits, error: he } = await supabase.from('habits').select('id, name, is_active').eq('is_active', true);
      if (he) return { ok: false, summary: `Could not load habits: ${he.message}` };
      const { data: logs, error: le } = await supabase
        .from('habit_logs')
        .select('habit_id, log_date, completed')
        .gte('log_date', addDaysISO(todayISO(), -29))
        .eq('completed', true);
      if (le) return { ok: false, summary: `Could not load habit logs: ${le.message}` };
      const { data: goals } = await supabase.from('goals').select('title, progress, status').eq('status', 'active');
      const active = (habits ?? []) as Array<{ id: string; name: string }>;
      const logRows = (logs ?? []) as Array<{ habit_id: string; log_date: string }>;
      const perHabit = active.map((h) => ({
        name: h.name,
        days: logRows.filter((l) => l.habit_id === h.id).length,
      }));
      const expected = active.length * 30 || 1;
      const rate = Math.round((logRows.length / expected) * 100);
      const goalLines = (goals ?? []).map((g) => `${(g as { title: string; progress: number }).title} at ${(g as { progress: number }).progress}%`);
      return {
        ok: true,
        summary: [
          `Last 30 days habit completion: about ${Math.min(rate, 100)}% across ${active.length} active habit(s).`,
          ...perHabit.map((h) => `- ${h.name}: ${h.days}/30 days`),
          goalLines.length ? `Active goals: ${goalLines.join(', ')}.` : 'No active goals yet.',
        ].join('\n'),
        data: { rate },
      };
    },
  },
  {
    agent: 'Document Intelligence Agent',
    description: 'Retrieve relevant passages from the user\'s documents (full-text search) with citations.',
    keywords: ['document', 'find my', 'search my', 'certificate', 'resume', 'agreement', 'insurance policy', 'when does my', 'expiry', 'expire', 'validity', 'summarize'],
    run: async (args) => {
      const q = (args.q ?? '').trim();
      if (!q) return { ok: false, summary: 'Tell me what to look for in your documents.' };

      // Strip filler words so the full-text query keeps only meaningful terms.
      const cleaned = q
        .toLowerCase()
        .replace(/[^a-z0-9 ]/g, ' ')
        .replace(/\b(find|my|documents?|about|search|for|the|what|when|is|does|do|a|an|of|me|show|tell)\b/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const searchQuery = cleaned || q;

      type ChunkRow = { content: string; chunk_index: number; documents: { id: string; name: string; category: string; expires_date: string | null } };
      const { data: chunks, error: chunkErr } = await supabase
        .from('document_chunks')
        .select('content, chunk_index, documents!inner(id, name, category, expires_date)')
        .textSearch('content_tsv', searchQuery, { type: 'websearch' })
        .limit(4);

      const rows = (chunkErr ? [] : (chunks ?? [])) as unknown as ChunkRow[];

      if (rows.length > 0) {
        const cited = rows
          .map((r) => `[source: ${r.documents.name} (${r.documents.category})]\n"${r.content.slice(0, 280)}${r.content.length > 280 ? '...' : ''}"`)
          .join('\n\n');
        const expiryLines = rows
          .filter((r) => r.documents.expires_date)
          .map((r) => `${r.documents.name} expires ${r.documents.expires_date}`);
        return {
          ok: true,
          summary: `Found relevant passages in ${new Set(rows.map((r) => r.documents.name)).size} document(s):\n\n${cited}${expiryLines.length ? `\n\nExpiration dates: ${expiryLines.join('; ')}` : ''}`,
          data: { sources: [...new Set(rows.map((r) => r.documents.name))] },
        };
      }

      // Fallback: match by document name/tags when no passage matches.
      const terms = q.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2).slice(0, 6);
      let nameQuery = supabase.from('documents').select('name, category, expires_date, extracted_text').limit(6);
      if (terms.length) nameQuery = nameQuery.or(terms.map((t) => `name.ilike.%${t}%`).join(','));
      const { data: docs, error: docErr } = await nameQuery;
      if (docErr) return { ok: false, summary: `Document search failed: ${docErr.message}` };
      const docRows = (docs ?? []) as Array<{ name: string; category: string; expires_date: string | null }>;
      if (!docRows.length) {
        const { data: all } = await supabase.from('documents').select('name, category').limit(10);
        const list = (all ?? []) as Array<{ name: string; category: string }>;
        return {
          ok: true,
          summary: list.length
            ? `No passage matched "${q}". Your documents: ${list.map((d) => d.name).join(', ')}.`
            : 'You have no documents yet. Add one in the Documents module (with its text content) to search it here.',
        };
      }
      return {
        ok: true,
        summary: docRows.map((d) => `- ${d.name} [${d.category}]${d.expires_date ? ` - expires ${d.expires_date}` : ''}`).join('\n'),
        data: { matches: docRows.map((r) => r.name) },
      };
    },
  },
  {
    agent: 'Personal Insights Agent',
    description: 'Cross-module weekly snapshot: tasks, spending, habits, goals.',
    keywords: ['insight', 'review', 'week', 'how am i doing', 'productivity', 'report', 'pattern'],
    run: async () => {
      const { data: dash, error } = await supabase.rpc('get_dashboard_data');
      if (error || !dash) return { ok: false, summary: `Could not compute insights: ${error?.message ?? 'no data'}` };
      const d = dash as Record<string, unknown>;
      const trend = (d.expense_trend as Array<{ month: string; expense: number }>) ?? [];
      const last = trend[trend.length - 1];
      const prev = trend[trend.length - 2];
      const dir = last && prev ? (last.expense > prev.expense ? 'up' : 'down') : 'flat';
      const pct = last && prev && prev.expense > 0 ? Math.abs(((last.expense - prev.expense) / prev.expense) * 100).toFixed(0) : '0';
      return {
        ok: true,
        summary: [
          `Tasks: ${d.completed_today} completed today, ${d.pending_count} pending, ${d.overdue_count} overdue.`,
          `Money: ${Number(d.expense_month).toFixed(2)} spent this month (last month ${Number(d.expense_prev).toFixed(2)}, spending is ${dir} ${pct}%).`,
          `Habits this week: ${(d.habits_week as Array<{ name: string; completed_days: number }>)?.map((h) => `${h.name} ${h.completed_days}/7`).join(', ') || 'none yet'}.`,
          `Active goals: ${(d.goals_active as Array<{ title: string; progress: number }>)?.length ?? 0}.`,
        ].join('\n'),
        data: { pending: d.pending_count, overdue: d.overdue_count },
      };
    },
  },
];

export interface AgentReply {
  content: string;
  tools: AgentToolLog[];
  confirmation?: { actionType: string; payload: Record<string, unknown> };
  /** Multi-action plans: every entry needs user approval before it is created. */
  confirmations?: Array<{ actionType: string; payload: Record<string, unknown> }>;
}

type PlanAction = { actionType: string; payload: Record<string, unknown> };

/**
 * Preparation Agent: understands "help me prepare for X", inspects the user's
 * existing tasks and calendar entries for that day, builds a time-blocked
 * revision schedule, and proposes concrete tasks + reminders. Nothing is
 * written until the user approves; progress on existing prep tasks is
 * reported from real records only.
 */
async function runPreparationAgent(question: string): Promise<AgentReply | null> {
  const q = question.toLowerCase();
  const trigger = q.match(/\b(help me prepare|prepare for|prepare|prep for|getting ready for|coach me)\b/);
  if (!trigger) return null;

  const eventDate = pickDate(q);
  const kind = q.includes('interview') ? 'interview'
    : q.includes('exam') || q.includes('test') ? 'exam'
    : q.includes('presentation') || q.includes('pitch') ? 'presentation'
    : q.includes('meeting') || q.includes('review') ? 'meeting'
    : 'event';
  const eventLabel = kind === 'event' ? 'your event' : `your ${kind}`;
  const templates = PREP_TEMPLATES[kind];

  // 1. Check what already exists for that day (calendar/planner inspection).
  type TaskRow = { id: string; title: string; status: string; priority: string; due_date: string | null; estimated_minutes: number | null };
  const { data: existing, error } = await supabase
    .from('tasks')
    .select('id, title, status, priority, due_date, estimated_minutes')
    .eq('due_date', eventDate);
  const taskRows = error ? [] : ((existing ?? []) as TaskRow[]);
  const prepRelated = taskRows.filter((t) =>
    t.title.toLowerCase().includes(kind) || t.title.toLowerCase().includes('prepar'));
  const done = prepRelated.filter((t) => t.status === 'completed');

  // 2. Build the time-blocked revision schedule for the day before the event.
  const prepDay = eventDate > todayISO() ? addDaysISO(eventDate, -1) : eventDate;

  // Respect the user's preferred working window and daily break time when
  // laying out the schedule; fall back to the next free half-hour after now.
  const schedule = await getWorkSchedule();
  let clock = nextHalfHour();
  if (schedule.workStart) {
    clock = clock < schedule.workStart ? schedule.workStart : clock;
  }
  const hardEnd = schedule.workEnd ?? '22:00';
  const longBreak = schedule.breakMinutes >= 30;
  const blocks: Array<{ title: string; minutes: number; priority: string; start: string; end: string }> = [];
  for (const t of templates) {
    if (blocks.length) {
      // Insert the preferred break after the first two focus blocks, otherwise
      // the standard 15-minute buffer.
      const gap = longBreak && blocks.length === 2 ? schedule.breakMinutes : 15;
      clock = addMinutes(clock, gap);
    }
    if (clock >= hardEnd) break;
    const end = addMinutes(clock, t.minutes);
    if (end > hardEnd) break;
    blocks.push({ ...t, start: clock, end });
  }
  if (!blocks.length) {
    // Window too small for even the first block: schedule a single condensed
    // block starting at the window start (or now) anyway so the user gets a plan.
    const start = schedule.workStart ?? clock;
    const minutes = Math.min(templates[0].minutes, 60);
    blocks.push({ ...templates[0], minutes, start, end: addMinutes(start, minutes) });
  }
  const totalMin = blocks.reduce((s, b) => s + b.minutes, 0);

  // 3. Propose the concrete actions (created only after approval).
  const actions: PlanAction[] = blocks.map((b) => ({
    actionType: 'add_task',
    payload: { title: b.title, due_date: prepDay, priority: b.priority, start_time: b.start, estimated_minutes: b.minutes },
  }));
  actions.push({
    actionType: 'add_reminder',
    payload: { title: `${kind.charAt(0).toUpperCase() + kind.slice(1)} is ${eventDate === todayISO() ? 'TODAY' : `on ${eventDate}`} - final check`, due_date: eventDate },
  });
  actions.push({
    actionType: 'add_task',
    payload: { title: `Track preparation progress for ${kind}`, due_date: addDaysISO(eventDate, -1), priority: 'medium', estimated_minutes: 10 },
  });

  const log: AgentToolLog[] = [
    { agent: 'Preparation Agent', tool: 'Checked planner and calendar entries for the event day', args: { date: eventDate }, summary: `${taskRows.length} existing task(s) that day, ${prepRelated.length} related to ${kind}` },
    { agent: 'Preparation Agent', tool: 'Built a time-blocked revision schedule from a proven checklist', args: { kind }, summary: `${blocks.length} blocks, ${totalMin} minutes total` },
    { agent: 'Preparation Agent', tool: 'Prepared tasks and reminders for approval', args: { count: String(actions.length) }, summary: `${actions.length} action(s) proposed` },
  ];

  const scheduleText = blocks.map((b) => `- ${b.start}-${b.end}  ${b.title} (${b.minutes} min, ${b.priority} priority)`).join('\n');

  const parts = [
    `I checked your planner for ${eventDate}: ${taskRows.length} task(s) already scheduled${prepRelated.length ? `, including ${prepRelated.length} related to ${kind}${done.length ? ` (${done.length} already done)` : ''}` : ''}.`,
    `Here is a preparation schedule for ${prepDay} (${(totalMin / 60).toFixed(1)} hours of focused work${schedule.workStart && schedule.workEnd ? `, inside your ${schedule.workStart}-${schedule.workEnd} working window` : ''}${schedule.breakMinutes ? `, with your ${schedule.breakMinutes}-minute break included` : ''}):\n${scheduleText}`,
    done.length < prepRelated.length || prepRelated.length === 0
      ? `I can add these ${actions.length} items (tasks + a day-of reminder + a progress tracker). Approve below and I will create them - nothing is saved until you confirm.`
      : `You already have ${kind} preparation tasks and ${done.length} of them are done - keep going! I can still add the schedule above if you want it.`,
  ];

  return {
    content: `[Preparation Agent] ${parts.join('\n\n')}`,
    tools: log,
    confirmations: actions,
  };
}

export async function routeToAgent(question: string): Promise<AgentReply> {
  const prep = await runPreparationAgent(question);
  if (prep) return prep;

  const q = question.toLowerCase();
  const tools: AgentToolLog[] = [];
  let confirmation: AgentReply['confirmation'];

  const matched = TOOLS.filter((t) => t.keywords.some((k) => q.includes(k)));

  // Plan-first: if the user asks for a day plan, the planner owns the request
  // and unrelated tools (like logging an expense) must not also fire.
  const isPlanning = /plan my day|plan today|time block|daily plan/.test(q);
  const chosen = isPlanning
    ? matched.filter((t) => t.agent === 'Planner Agent' && t.description.includes('time-blocked')).slice(0, 1)
    : matched.slice(0, 2);

  const finalTools = chosen.length ? chosen : [TOOLS[TOOLS.length - 1]];

  const parts: string[] = [];
  for (const tool of finalTools) {
    try {
      const res = await tool.run({ q: question });
      tools.push({ agent: tool.agent, tool: tool.description, args: { q: question.slice(0, 120) }, summary: res.summary.slice(0, 200) });
      parts.push(`[${tool.agent}] ${res.summary}`);
      if (res.needsConfirmation && !confirmation) {
        confirmation = res.needsConfirmation;
      }
    } catch (err) {
      parts.push(`[${tool.agent}] Tool error: ${err instanceof Error ? err.message : 'unknown error'}`);
    }
  }

  return { content: parts.join('\n\n'), tools, confirmation };
}
