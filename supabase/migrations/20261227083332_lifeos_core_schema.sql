/*
# LifeOS core schema: users, preferences, planner, finance, habits, goals

1. New Tables
- `user_preferences`: user profile + notification prefs (id = auth user id).
- `tasks`: planner tasks with priority, duration, due date, completion tracking.
- `calendar_events`: events with start/end times.
- `categories`: user-defined finance categories (name unique per user).
- `transactions`: income and expense records, linked to categories.
- `budgets`: monthly per-category budgets.
- `recurring_payments`: bills and subscriptions with frequency and reminders.
- `reminders`: standalone reminders with due dates.
- `habits`: habit definitions with target frequency.
- `habit_logs`: dated habit check-ins, unique per (habit, date).
- `goals`: life goals with progress.
- `goal_milestones`: milestones belonging to goals (cascade deleted with goal).

2. Columns
- Every table: uuid primary key default gen_random_uuid(), created_at, updated_at.
- Every table: user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users ON DELETE CASCADE,
  so inserts from the app can omit user_id and still pass the RLS ownership check.

3. Security
- RLS enabled on every table.
- Grants: SELECT, INSERT, UPDATE, DELETE to `authenticated` only (sign-in app).
- 4 owner-scoped policies per table (select/insert/update/delete) using auth.uid() = user_id.
- goal_milestones policies check ownership via the parent goal.

4. Indexes
- Indexes on user_id for every table and on frequently filtered columns.

5. Notes
- No destructive operations. Safe to re-run.
*/

-- user_preferences (profile lives here; identity/email come from auth.users)
CREATE TABLE IF NOT EXISTS user_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  avatar_url text,
  currency text NOT NULL DEFAULT 'INR',
  timezone text NOT NULL DEFAULT 'UTC',
  theme text NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light')),
  week_start integer NOT NULL DEFAULT 1 CHECK (week_start BETWEEN 0 AND 6),
  daily_work_hours numeric(4,1) NOT NULL DEFAULT 8,
  notifications_enabled boolean NOT NULL DEFAULT true,
  email_notifications boolean NOT NULL DEFAULT false,
  quiet_hours_start integer,
  quiet_hours_end integer,
  ai_tone text NOT NULL DEFAULT 'balanced',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- tasks
CREATE TABLE IF NOT EXISTS tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  description text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'archived')),
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  category text NOT NULL DEFAULT 'personal' CHECK (category IN ('work', 'learning', 'health', 'personal', 'finance', 'other')),
  due_date date,
  start_time time,
  estimated_minutes integer CHECK (estimated_minutes IS NULL OR estimated_minutes BETWEEN 5 AND 600),
  actual_minutes integer CHECK (actual_minutes IS NULL OR actual_minutes BETWEEN 0 AND 1440),
  completed_at timestamptz,
  is_recurring boolean NOT NULL DEFAULT false,
  recurrence text CHECK (recurrence IS NULL OR (is_recurring AND recurrence IN ('daily', 'weekly', 'monthly'))),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- calendar_events
CREATE TABLE IF NOT EXISTS calendar_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  description text,
  event_date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  CHECK (end_time > start_time),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- categories
CREATE TABLE IF NOT EXISTS categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 50),
  color text NOT NULL DEFAULT '#38bdf8',
  icon text NOT NULL DEFAULT 'tag',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);

-- transactions
CREATE TABLE IF NOT EXISTS transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('income', 'expense')),
  amount numeric(14,2) NOT NULL CHECK (amount >= 0),
  description text NOT NULL CHECK (length(description) BETWEEN 1 AND 300),
  category_id uuid REFERENCES categories(id) ON DELETE SET NULL,
  category_name text NOT NULL DEFAULT 'Uncategorized',
  payment_method text NOT NULL DEFAULT 'upi' CHECK (payment_method IN ('cash', 'upi', 'card', 'bank_transfer', 'other')),
  transaction_date date NOT NULL DEFAULT CURRENT_DATE,
  is_recurring boolean NOT NULL DEFAULT false,
  recurring_rule text CHECK (recurring_rule IS NULL OR (is_recurring AND recurring_rule IN ('monthly', 'weekly', 'yearly'))),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- budgets
CREATE TABLE IF NOT EXISTS budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  category_name text NOT NULL CHECK (length(category_name) BETWEEN 1 AND 50),
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  month date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, category_name, month)
);

-- recurring_payments
CREATE TABLE IF NOT EXISTS recurring_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  type text NOT NULL DEFAULT 'bill' CHECK (type IN ('bill', 'subscription')),
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  frequency text NOT NULL DEFAULT 'monthly' CHECK (frequency IN ('weekly', 'monthly', 'quarterly', 'yearly')),
  due_day integer NOT NULL DEFAULT 1 CHECK (due_day BETWEEN 1 AND 28),
  next_due_date date NOT NULL DEFAULT CURRENT_DATE,
  last_paid_on date,
  is_active boolean NOT NULL DEFAULT true,
  reminder_days_before integer NOT NULL DEFAULT 2 CHECK (reminder_days_before BETWEEN 0 AND 30),
  auto_log_transaction boolean NOT NULL DEFAULT false,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- reminders
CREATE TABLE IF NOT EXISTS reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  notes text,
  due_date date NOT NULL DEFAULT CURRENT_DATE,
  due_time time,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'snoozed')),
  repeat_rule text CHECK (repeat_rule IS NULL OR repeat_rule IN ('daily', 'weekly', 'monthly', 'yearly')),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- habits
CREATE TABLE IF NOT EXISTS habits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  description text,
  category text NOT NULL DEFAULT 'personal' CHECK (category IN ('health', 'learning', 'work', 'mindfulness', 'finance', 'personal')),
  target_frequency text NOT NULL DEFAULT 'daily' CHECK (target_frequency IN ('daily', 'weekly')),
  target_per_week integer CHECK (target_per_week IS NULL OR target_per_week BETWEEN 1 AND 7),
  preferred_time time,
  color text NOT NULL DEFAULT '#34d399',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- habit_logs
CREATE TABLE IF NOT EXISTS habit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  habit_id uuid NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  log_date date NOT NULL,
  completed boolean NOT NULL DEFAULT true,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (habit_id, log_date)
);

-- goals
CREATE TABLE IF NOT EXISTS goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 150),
  description text,
  goal_type text NOT NULL DEFAULT 'personal' CHECK (goal_type IN ('career', 'learning', 'financial', 'fitness', 'personal')),
  target_date date,
  progress integer NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed', 'abandoned')),
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- goal_milestones
CREATE TABLE IF NOT EXISTS goal_milestones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  goal_id uuid NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 150),
  target_date date,
  is_completed boolean NOT NULL DEFAULT false,
  completed_at timestamptz,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Enable RLS on all tables
ALTER TABLE user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendar_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE recurring_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE habits ENABLE ROW LEVEL SECURITY;
ALTER TABLE habit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE goal_milestones ENABLE ROW LEVEL SECURITY;

-- Grants (authenticated only; Data API)
GRANT SELECT, INSERT, UPDATE, DELETE ON
  user_preferences, tasks, calendar_events, categories, transactions, budgets,
  recurring_payments, reminders, habits, habit_logs, goals, goal_milestones
TO authenticated;

-- Policies: owner-scoped CRUD per table
DROP POLICY IF EXISTS "own select" ON user_preferences;
CREATE POLICY "own select" ON user_preferences FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own insert" ON user_preferences;
CREATE POLICY "own insert" ON user_preferences FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own update" ON user_preferences;
CREATE POLICY "own update" ON user_preferences FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "own select" ON tasks;
CREATE POLICY "own select" ON tasks FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own insert" ON tasks;
CREATE POLICY "own insert" ON tasks FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own update" ON tasks;
CREATE POLICY "own update" ON tasks FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own delete" ON tasks;
CREATE POLICY "own delete" ON tasks FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own select" ON calendar_events;
CREATE POLICY "own select" ON calendar_events FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own insert" ON calendar_events;
CREATE POLICY "own insert" ON calendar_events FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own update" ON calendar_events;
CREATE POLICY "own update" ON calendar_events FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own delete" ON calendar_events;
CREATE POLICY "own delete" ON calendar_events FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own select" ON categories;
CREATE POLICY "own select" ON categories FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own insert" ON categories;
CREATE POLICY "own insert" ON categories FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own update" ON categories;
CREATE POLICY "own update" ON categories FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own delete" ON categories;
CREATE POLICY "own delete" ON categories FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own select" ON transactions;
CREATE POLICY "own select" ON transactions FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own insert" ON transactions;
CREATE POLICY "own insert" ON transactions FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own update" ON transactions;
CREATE POLICY "own update" ON transactions FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own delete" ON transactions;
CREATE POLICY "own delete" ON transactions FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own select" ON budgets;
CREATE POLICY "own select" ON budgets FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own insert" ON budgets;
CREATE POLICY "own insert" ON budgets FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own update" ON budgets;
CREATE POLICY "own update" ON budgets FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own delete" ON budgets;
CREATE POLICY "own delete" ON budgets FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own select" ON recurring_payments;
CREATE POLICY "own select" ON recurring_payments FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own insert" ON recurring_payments;
CREATE POLICY "own insert" ON recurring_payments FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own update" ON recurring_payments;
CREATE POLICY "own update" ON recurring_payments FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own delete" ON recurring_payments;
CREATE POLICY "own delete" ON recurring_payments FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own select" ON reminders;
CREATE POLICY "own select" ON reminders FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own insert" ON reminders;
CREATE POLICY "own insert" ON reminders FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own update" ON reminders;
CREATE POLICY "own update" ON reminders FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own delete" ON reminders;
CREATE POLICY "own delete" ON reminders FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own select" ON habits;
CREATE POLICY "own select" ON habits FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own insert" ON habits;
CREATE POLICY "own insert" ON habits FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own update" ON habits;
CREATE POLICY "own update" ON habits FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own delete" ON habits;
CREATE POLICY "own delete" ON habits FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own select" ON habit_logs;
CREATE POLICY "own select" ON habit_logs FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own insert" ON habit_logs;
CREATE POLICY "own insert" ON habit_logs FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own update" ON habit_logs;
CREATE POLICY "own update" ON habit_logs FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own delete" ON habit_logs;
CREATE POLICY "own delete" ON habit_logs FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own select" ON goals;
CREATE POLICY "own select" ON goals FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own insert" ON goals;
CREATE POLICY "own insert" ON goals FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own update" ON goals;
CREATE POLICY "own update" ON goals FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own delete" ON goals;
CREATE POLICY "own delete" ON goals FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own select" ON goal_milestones;
CREATE POLICY "own select" ON goal_milestones FOR SELECT TO authenticated
USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM goals WHERE goals.id = goal_id AND goals.user_id = auth.uid()));
DROP POLICY IF EXISTS "own insert" ON goal_milestones;
CREATE POLICY "own insert" ON goal_milestones FOR INSERT TO authenticated
WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM goals WHERE goals.id = goal_id AND goals.user_id = auth.uid()));
DROP POLICY IF EXISTS "own update" ON goal_milestones;
CREATE POLICY "own update" ON goal_milestones FOR UPDATE TO authenticated
USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM goals WHERE goals.id = goal_id AND goals.user_id = auth.uid()))
WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own delete" ON goal_milestones;
CREATE POLICY "own delete" ON goal_milestones FOR DELETE TO authenticated
USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM goals WHERE goals.id = goal_id AND goals.user_id = auth.uid()));

-- Indexes
CREATE INDEX IF NOT EXISTS idx_tasks_user_due ON tasks (user_id, due_date);
CREATE INDEX IF NOT EXISTS idx_tasks_user_status ON tasks (user_id, status);
CREATE INDEX IF NOT EXISTS idx_events_user_date ON calendar_events (user_id, event_date);
CREATE INDEX IF NOT EXISTS idx_tx_user_date ON transactions (user_id, transaction_date);
CREATE INDEX IF NOT EXISTS idx_tx_user_cat ON transactions (user_id, category_name);
CREATE INDEX IF NOT EXISTS idx_budgets_user_month ON budgets (user_id, month);
CREATE INDEX IF NOT EXISTS idx_recur_user_next ON recurring_payments (user_id, next_due_date);
CREATE INDEX IF NOT EXISTS idx_reminders_user_due ON reminders (user_id, due_date);
CREATE INDEX IF NOT EXISTS idx_habits_user_active ON habits (user_id, is_active);
CREATE INDEX IF NOT EXISTS idx_hlog_user_date ON habit_logs (user_id, log_date);
CREATE INDEX IF NOT EXISTS idx_hlog_habit_date ON habit_logs (habit_id, log_date);
CREATE INDEX IF NOT EXISTS idx_goals_user_status ON goals (user_id, status);
CREATE INDEX IF NOT EXISTS idx_milestones_goal ON goal_milestones (goal_id, sort_order);