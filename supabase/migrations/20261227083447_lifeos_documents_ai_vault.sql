/*
# LifeOS documents, AI assistant, notifications, vault, and audit schema

1. New Tables
- `documents`: user document vault metadata (name, category, tags, storage path,
  extracted text for search, expiration date).
- `document_chunks`: text chunks per document with a generated full-text-search
  (tsvector) column + GIN index for semantic keyword retrieval.
- `conversations`: AI assistant conversations.
- `messages`: messages in a conversation, with a tools_used JSON column for
  tool-execution logs.
- `agent_executions`: log of every agent run (agent name, input, output, tools).
- `notifications`: in-app notifications with a per-user dedupe_key so scheduled
  jobs never create duplicates.
- `emergency_contacts`: emergency contact records.
- `vault_items`: emergency vault entries (insurance info, instructions, references).
- `audit_logs`: append-only security/audit trail (no UPDATE/DELETE granted).
- `weekly_reports`: generated weekly life review payload, one per user per week.
- `user_confirmations`: pending human-in-the-loop approvals for sensitive AI actions.

2. Security
- RLS enabled on every table; owner-scoped policies (auth.uid() = user_id).
- CRUD grants to `authenticated`; audit_logs only gets SELECT + INSERT (append-only).
- get_dashboard_data(): STABLE function aggregating the caller's own data,
  EXECUTE revoked from PUBLIC/anon and granted to authenticated.

3. Notes
- Full-text search uses a generated tsvector column (no external extension needed).
- Safe to re-run (IF NOT EXISTS / DROP POLICY IF EXISTS).
*/

CREATE TABLE IF NOT EXISTS documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
  category text NOT NULL DEFAULT 'personal' CHECK (category IN ('identity','education','employment','financial','insurance','medical','personal','other')),
  tags text[] NOT NULL DEFAULT '{}',
  mime_type text NOT NULL DEFAULT 'text/plain',
  size_bytes bigint NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
  storage_path text,
  extracted_text text,
  expires_date date,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS document_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  chunk_index integer NOT NULL DEFAULT 0 CHECK (chunk_index >= 0),
  content text NOT NULL CHECK (length(content) BETWEEN 1 AND 4000),
  content_tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'New conversation',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content text NOT NULL,
  tools_used jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS agent_executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  agent text NOT NULL,
  input text NOT NULL DEFAULT '',
  output jsonb,
  tools_called jsonb NOT NULL DEFAULT '[]',
  success boolean NOT NULL DEFAULT true,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL DEFAULT 'general' CHECK (type IN ('bill','task','habit','goal','document','weekly_report','general')),
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  source_module text,
  source_id uuid,
  due_at timestamptz,
  read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  dedupe_key text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS emergency_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  relation text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  email text,
  address text,
  notes text,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vault_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  item_type text NOT NULL CHECK (item_type IN ('insurance','document_ref','instruction','contact_ref')),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 150),
  info jsonb NOT NULL DEFAULT '{}'::jsonb,
  expires_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  action text NOT NULL,
  entity_type text,
  entity_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS weekly_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  week_start_date date NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, week_start_date)
);

CREATE TABLE IF NOT EXISTS user_confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  action_type text NOT NULL,
  summary text NOT NULL DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- RLS
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE vault_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE weekly_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_confirmations ENABLE ROW LEVEL SECURITY;

-- Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON documents, document_chunks, conversations, messages,
  agent_executions, notifications, emergency_contacts, vault_items, weekly_reports, user_confirmations
TO authenticated;
GRANT SELECT, INSERT ON audit_logs TO authenticated;

-- Policies: owner-scoped
DROP POLICY IF EXISTS "own select" ON documents;
CREATE POLICY "own select" ON documents FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own insert" ON documents;
CREATE POLICY "own insert" ON documents FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own update" ON documents;
CREATE POLICY "own update" ON documents FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own delete" ON documents;
CREATE POLICY "own delete" ON documents FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own select" ON document_chunks;
CREATE POLICY "own select" ON document_chunks FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own insert" ON document_chunks;
CREATE POLICY "own insert" ON document_chunks FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own delete" ON document_chunks;
CREATE POLICY "own delete" ON document_chunks FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own select" ON conversations;
CREATE POLICY "own select" ON conversations FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own insert" ON conversations;
CREATE POLICY "own insert" ON conversations FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own update" ON conversations;
CREATE POLICY "own update" ON conversations FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own delete" ON conversations;
CREATE POLICY "own delete" ON conversations FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own select" ON messages;
CREATE POLICY "own select" ON messages FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own insert" ON messages;
CREATE POLICY "own insert" ON messages FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own delete" ON messages;
CREATE POLICY "own delete" ON messages FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own select" ON agent_executions;
CREATE POLICY "own select" ON agent_executions FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own insert" ON agent_executions;
CREATE POLICY "own insert" ON agent_executions FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "own select" ON notifications;
CREATE POLICY "own select" ON notifications FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own insert" ON notifications;
CREATE POLICY "own insert" ON notifications FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own update" ON notifications;
CREATE POLICY "own update" ON notifications FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own delete" ON notifications;
CREATE POLICY "own delete" ON notifications FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own select" ON emergency_contacts;
CREATE POLICY "own select" ON emergency_contacts FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own insert" ON emergency_contacts;
CREATE POLICY "own insert" ON emergency_contacts FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own update" ON emergency_contacts;
CREATE POLICY "own update" ON emergency_contacts FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own delete" ON emergency_contacts;
CREATE POLICY "own delete" ON emergency_contacts FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own select" ON vault_items;
CREATE POLICY "own select" ON vault_items FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own insert" ON vault_items;
CREATE POLICY "own insert" ON vault_items FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own update" ON vault_items;
CREATE POLICY "own update" ON vault_items FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own delete" ON vault_items;
CREATE POLICY "own delete" ON vault_items FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own select" ON audit_logs;
CREATE POLICY "own select" ON audit_logs FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own insert" ON audit_logs;
CREATE POLICY "own insert" ON audit_logs FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "own select" ON weekly_reports;
CREATE POLICY "own select" ON weekly_reports FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own insert" ON weekly_reports;
CREATE POLICY "own insert" ON weekly_reports FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own update" ON weekly_reports;
CREATE POLICY "own update" ON weekly_reports FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own delete" ON weekly_reports;
CREATE POLICY "own delete" ON weekly_reports FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own select" ON user_confirmations;
CREATE POLICY "own select" ON user_confirmations FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "own insert" ON user_confirmations;
CREATE POLICY "own insert" ON user_confirmations FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own update" ON user_confirmations;
CREATE POLICY "own update" ON user_confirmations FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "own delete" ON user_confirmations;
CREATE POLICY "own delete" ON user_confirmations FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_documents_user_cat ON documents (user_id, category);
CREATE INDEX IF NOT EXISTS idx_documents_user_expires ON documents (user_id, expires_date);
CREATE INDEX IF NOT EXISTS idx_chunks_doc ON document_chunks (document_id, chunk_index);
CREATE INDEX IF NOT EXISTS idx_chunks_tsv ON document_chunks USING gin (content_tsv);
CREATE INDEX IF NOT EXISTS idx_msgs_conv ON messages (conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_agentexec_user ON agent_executions (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notif_user_read ON notifications (user_id, read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notif_dedupe ON notifications (user_id, dedupe_key);
CREATE INDEX IF NOT EXISTS idx_weekly_user_week ON weekly_reports (user_id, week_start_date);

-- Dashboard aggregation function (caller-scoped via auth.uid())
CREATE OR REPLACE FUNCTION get_dashboard_data()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  uid uuid := auth.uid();
  today date := CURRENT_DATE;
  m_start date := date_trunc('month', today)::date;
  m_prev date := (date_trunc('month', today) - interval '1 month')::date;
  r jsonb;
BEGIN
  IF uid IS NULL THEN
    RETURN jsonb_build_object('authenticated', false);
  END IF;

  SELECT jsonb_build_object(
    'authenticated', true,
    'date', today,
    'tasks_today', COALESCE((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.priority_rank DESC, x.start_time NULLS LAST)
      FROM (SELECT t.id, t.title, t.status, t.priority, t.category, t.due_date, t.start_time, t.estimated_minutes,
        CASE t.priority WHEN 'urgent' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END AS priority_rank
        FROM tasks t WHERE t.user_id = uid AND t.due_date = today AND t.status <> 'archived') x), '[]'::jsonb),
    'pending_count', (SELECT count(*) FROM tasks WHERE user_id = uid AND status = 'pending'),
    'completed_today', (SELECT count(*) FROM tasks WHERE user_id = uid AND status = 'completed' AND completed_at::date = today),
    'overdue_count', (SELECT count(*) FROM tasks WHERE user_id = uid AND status = 'pending' AND due_date < today),
    'income_month', (SELECT COALESCE(sum(amount), 0) FROM transactions WHERE user_id = uid AND type = 'income' AND transaction_date >= m_start),
    'expense_month', (SELECT COALESCE(sum(amount), 0) FROM transactions WHERE user_id = uid AND type = 'expense' AND transaction_date >= m_start),
    'income_prev', (SELECT COALESCE(sum(amount), 0) FROM transactions WHERE user_id = uid AND type = 'income' AND transaction_date >= m_prev AND transaction_date < m_start),
    'expense_prev', (SELECT COALESCE(sum(amount), 0) FROM transactions WHERE user_id = uid AND type = 'expense' AND transaction_date >= m_prev AND transaction_date < m_start),
    'budgets', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'category_name', b.category_name, 'amount', b.amount,
        'spent', (SELECT COALESCE(sum(tx.amount), 0) FROM transactions tx
          WHERE tx.user_id = uid AND tx.type = 'expense' AND tx.category_name = b.category_name AND tx.transaction_date >= m_start))
      ORDER BY b.category_name)
      FROM budgets b WHERE b.user_id = uid AND b.month = m_start), '[]'::jsonb),
    'spending_by_category', COALESCE((SELECT jsonb_agg(jsonb_build_object('category_name', s.category_name, 'total', s.total) ORDER BY s.total DESC)
      FROM (SELECT category_name, sum(amount) AS total FROM transactions
        WHERE user_id = uid AND type = 'expense' AND transaction_date >= m_start GROUP BY category_name) s), '[]'::jsonb),
    'expense_trend', COALESCE((SELECT jsonb_agg(jsonb_build_object('month', to_char(d.m, 'YYYY-MM'), 'expense', COALESCE(t.exp, 0), 'income', COALESCE(t.inc, 0)) ORDER BY d.m)
      FROM generate_series((m_start - interval '5 months'), m_start, interval '1 month') AS d(m)
      LEFT JOIN (
        SELECT date_trunc('month', transaction_date)::date AS mm,
          sum(amount) FILTER (WHERE type = 'expense') AS exp,
          sum(amount) FILTER (WHERE type = 'income') AS inc
        FROM transactions
        WHERE user_id = uid AND transaction_date >= (m_start - interval '5 months')::date
        GROUP BY 1
      ) t ON t.mm = d.m::date), '[]'::jsonb),
    'habits_week', COALESCE((SELECT jsonb_agg(jsonb_build_object('habit_id', s.id, 'name', s.name, 'color', s.color, 'completed_days', s.cnt) ORDER BY s.created_at)
      FROM (SELECT h.id, h.name, h.color, h.created_at, count(l.id) AS cnt
        FROM habits h LEFT JOIN habit_logs l ON l.habit_id = h.id AND l.completed AND l.log_date >= (today - 6)
        WHERE h.user_id = uid AND h.is_active GROUP BY h.id, h.name, h.color, h.created_at) s), '[]'::jsonb),
    'reminders_upcoming', COALESCE((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.due_date)
      FROM (SELECT id, title, due_date, due_time FROM reminders
        WHERE user_id = uid AND status = 'pending' AND due_date <= (today + 7) ORDER BY due_date LIMIT 5) x), '[]'::jsonb),
    'bills_upcoming', COALESCE((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.next_due_date)
      FROM (SELECT id, name, type, amount, next_due_date FROM recurring_payments
        WHERE user_id = uid AND is_active AND next_due_date <= (today + 7) ORDER BY next_due_date LIMIT 5) x), '[]'::jsonb),
    'goals_active', COALESCE((SELECT jsonb_agg(to_jsonb(g) ORDER BY g.target_date NULLS LAST)
      FROM (SELECT id, title, progress, target_date, priority, goal_type FROM goals
        WHERE user_id = uid AND status = 'active') g), '[]'::jsonb)
  ) INTO r;

  RETURN r;
END;
$$;

REVOKE EXECUTE ON FUNCTION get_dashboard_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION get_dashboard_data() TO authenticated;