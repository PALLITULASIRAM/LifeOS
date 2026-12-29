export type TaskStatus = 'pending' | 'completed' | 'archived';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskCategory = 'work' | 'learning' | 'health' | 'personal' | 'finance' | 'other';

export interface Task {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  category: TaskCategory;
  due_date: string | null;
  start_time: string | null;
  estimated_minutes: number | null;
  actual_minutes: number | null;
  completed_at: string | null;
  is_recurring: boolean;
  recurrence: 'daily' | 'weekly' | 'monthly' | null;
  created_at: string;
  updated_at: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  description: string | null;
  event_date: string;
  start_time: string;
  end_time: string;
}

export type TxType = 'income' | 'expense';

export interface Transaction {
  id: string;
  type: TxType;
  amount: number;
  description: string;
  category_id: string | null;
  category_name: string;
  payment_method: 'cash' | 'upi' | 'card' | 'bank_transfer' | 'other';
  transaction_date: string;
  is_recurring: boolean;
  recurring_rule: 'monthly' | 'weekly' | 'yearly' | null;
}

export interface Category {
  id: string;
  name: string;
  color: string;
  icon: string;
}

export interface Budget {
  id: string;
  category_name: string;
  amount: number;
  month: string;
}

export interface RecurringPayment {
  id: string;
  name: string;
  type: 'bill' | 'subscription';
  amount: number;
  frequency: 'weekly' | 'monthly' | 'quarterly' | 'yearly';
  due_day: number;
  next_due_date: string;
  last_paid_on: string | null;
  is_active: boolean;
  reminder_days_before: number;
  auto_log_transaction: boolean;
  notes: string | null;
}

export interface Reminder {
  id: string;
  title: string;
  notes: string | null;
  due_date: string;
  due_time: string | null;
  status: 'pending' | 'done' | 'snoozed';
  repeat_rule: 'daily' | 'weekly' | 'monthly' | 'yearly' | null;
  completed_at: string | null;
}

export interface Habit {
  id: string;
  name: string;
  description: string | null;
  category: 'health' | 'learning' | 'work' | 'mindfulness' | 'finance' | 'personal';
  target_frequency: 'daily' | 'weekly';
  target_per_week: number | null;
  preferred_time: string | null;
  color: string;
  is_active: boolean;
}

export interface HabitLog {
  id: string;
  habit_id: string;
  log_date: string;
  completed: boolean;
}

export interface Goal {
  id: string;
  title: string;
  description: string | null;
  goal_type: 'career' | 'learning' | 'financial' | 'fitness' | 'personal';
  target_date: string | null;
  progress: number;
  status: 'active' | 'paused' | 'completed' | 'abandoned';
  priority: 'low' | 'medium' | 'high';
}

export interface GoalMilestone {
  id: string;
  goal_id: string;
  title: string;
  target_date: string | null;
  is_completed: boolean;
  sort_order: number;
}

export interface DocumentItem {
  id: string;
  name: string;
  category: 'identity' | 'education' | 'employment' | 'financial' | 'insurance' | 'medical' | 'personal' | 'other';
  tags: string[];
  mime_type: string;
  size_bytes: number;
  storage_path: string | null;
  extracted_text: string | null;
  expires_date: string | null;
  notes: string | null;
  created_at: string;
}

export interface Conversation {
  id: string;
  title: string;
  created_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  tools_used: AgentToolLog[];
  created_at: string;
}

export interface AgentToolLog {
  agent: string;
  tool: string;
  args: Record<string, unknown>;
  summary: string;
}

export interface Notification {
  id: string;
  type: 'bill' | 'task' | 'habit' | 'goal' | 'document' | 'weekly_report' | 'general';
  title: string;
  body: string;
  read: boolean;
  due_at: string | null;
  created_at: string;
}

export interface EmergencyContact {
  id: string;
  name: string;
  relation: string;
  phone: string;
  email: string | null;
  address: string | null;
  notes: string | null;
  is_primary: boolean;
}

export interface VaultItem {
  id: string;
  item_type: 'insurance' | 'document_ref' | 'instruction' | 'contact_ref';
  title: string;
  info: Record<string, unknown>;
  expires_date: string | null;
}

export interface AuditLog {
  id: string;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface UserPreferences {
  id: string;
  user_id: string;
  full_name: string;
  currency: string;
  timezone: string;
  theme: 'dark' | 'light';
  week_start: number;
  daily_work_hours: number;
  work_start: string | null;
  work_end: string | null;
  break_minutes: number | null;
  notifications_enabled: boolean;
  email_notifications: boolean;
  ai_tone: string;
}

export interface DashboardData {
  authenticated: boolean;
  date: string;
  tasks_today: Array<Pick<Task, 'id' | 'title' | 'status' | 'priority' | 'category'> & { due_date: string | null; start_time: string | null; estimated_minutes: number | null }>;
  pending_count: number;
  completed_today: number;
  overdue_count: number;
  income_month: number;
  expense_month: number;
  income_prev: number;
  expense_prev: number;
  budgets: Array<{ category_name: string; amount: number; spent: number }>;
  spending_by_category: Array<{ category_name: string; total: number }>;
  expense_trend: Array<{ month: string; expense: number; income: number }>;
  habits_week: Array<{ habit_id: string; name: string; color: string; completed_days: number }>;
  reminders_upcoming: Array<{ id: string; title: string; due_date: string; due_time: string | null }>;
  bills_upcoming: Array<{ id: string; name: string; type: string; amount: number; next_due_date: string }>;
  goals_active: Array<{ id: string; title: string; progress: number; target_date: string | null; priority: string; goal_type: string }>;
}

export interface WeeklyReportPayload {
  week_start: string;
  tasks_completed: number;
  tasks_missed: number;
  expense_total: number;
  income_total: number;
  top_categories: Array<{ name: string; total: number }>;
  habit_rate: number;
  goals_progress: Array<{ title: string; progress: number }>;
  upcoming_bills_total: number;
  recommendations: string[];
}

export interface AgentExecution {
  id: string;
  agent: string;
  input: string;
  output: Record<string, unknown> | null;
  tools_called: AgentToolLog[];
  success: boolean;
  error: string | null;
  created_at: string;
}
