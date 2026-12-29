/*
# Demo data seeder: populate the signed-in user's account with realistic sample records

1. New Function
- `seed_demo_data()` (SECURITY DEFINER, runs with table-owner rights but scoped
  strictly to the caller: every insert sets user_id = auth.uid()).
- Inserts sample rows only where the user has none, so it never duplicates or
  overwrites anything: tasks, habits + 30 days of habit logs, documents with
  pre-chunked text for RAG search, transactions (2 months), budgets, bills,
  reminders, one goal with milestones, and an emergency contact.

2. Security
- EXECUTE granted to `authenticated` only (revoked from PUBLIC/anon).
- Row-level security stays authoritative: the function filters everything by
  auth.uid(), so one user can never seed or read another user's data.

3. Notes
- Document text is inserted into document_chunks (same chunks the app creates
  on save), so the assistant's document search works immediately after seeding.
*/

CREATE OR REPLACE FUNCTION public.seed_demo_data()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  uid uuid := auth.uid();
  today date := CURRENT_DATE;
  inserted jsonb;
BEGIN
  IF uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Sign in first.');
  END IF;

  -- Only seed when the account is still empty, to protect real user data.
  IF EXISTS (SELECT 1 FROM public.tasks WHERE user_id = uid)
  OR EXISTS (SELECT 1 FROM public.transactions WHERE user_id = uid)
  OR EXISTS (SELECT 1 FROM public.habits WHERE user_id = uid) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'You already have data. Demo data is only added to empty accounts to protect your records.');
  END IF;

  -- user_preferences
  INSERT INTO public.user_preferences (user_id, full_name)
  VALUES (uid, split_part((SELECT email FROM auth.users WHERE id = uid), '@', 1))
  ON CONFLICT (user_id) DO NOTHING;

  -- Tasks: mix of today, overdue, upcoming, completed
  INSERT INTO public.tasks (user_id, title, description, status, priority, category, due_date, start_time, estimated_minutes, completed_at) VALUES
    (uid, 'Morning workout session', '45 min strength training', 'completed', 'high', 'health', today, '07:00', 45, now()),
    (uid, 'Review Q1 budget spreadsheet', 'Cross-check expenses vs plan', 'completed', 'medium', 'finance', today, '09:30', 30, now()),
    (uid, 'Deep work: build LifeOS feature', 'No meetings block', 'pending', 'urgent', 'work', today, '10:00', 120, NULL),
    (uid, 'Grocery run', 'Vegetables, fruits, protein', 'pending', 'medium', 'personal', today, '18:30', 45, NULL),
    (uid, 'Read 20 pages', 'Currently reading: Deep Work', 'pending', 'low', 'learning', today, '21:00', 30, NULL),
    (uid, 'Submit expense report', 'Attach all receipts', 'pending', 'high', 'finance', today - 2, '11:00', 20, NULL),
    (uid, 'Call dentist for appointment', 'Annual cleaning', 'pending', 'medium', 'health', today - 1, '15:00', 10, NULL),
    (uid, 'Team sync meeting', 'Weekly alignment', 'pending', 'high', 'work', today + 1, '11:00', 60, NULL),
    (uid, 'Pay electricity bill', 'Before the due date', 'pending', 'high', 'finance', today + 2, NULL, 10, NULL),
    (uid, 'Plan weekend hike', 'Check weather and trail', 'pending', 'low', 'personal', today + 3, NULL, 30, NULL),
    (uid, 'Finish online course module 4', 'AI engineering specialization', 'pending', 'medium', 'learning', today + 5, NULL, 90, NULL),
    (uid, 'Water the plants', '', 'completed', 'low', 'personal', today - 1, NULL, 10, now() - interval '1 day');

  -- Habits
  INSERT INTO public.habits (user_id, name, description, category, target_frequency, color) VALUES
    (uid, 'Morning workout', 'Gym or home session', 'health', 'daily', '#34d399'),
    (uid, 'Read 20 pages', 'Non-fiction or fiction', 'learning', 'daily', '#3b82f6'),
    (uid, 'Meditate 10 min', 'Guided or silent', 'mindfulness', 'daily', '#a78bfa'),
    (uid, 'No-spend day', 'Zero discretionary spending', 'finance', 'daily', '#fbbf24');

  -- Habit logs: 30 days, varied consistency per habit
  INSERT INTO public.habit_logs (user_id, habit_id, log_date, completed)
  SELECT uid, h.id, d::date, true
  FROM (SELECT ROW_NUMBER() OVER (ORDER BY name) rn, id FROM public.habits WHERE user_id = uid) h
  CROSS JOIN generate_series(today - 29, today, interval '1 day') d
  WHERE CASE
    WHEN h.rn = 1 THEN (extract(day from d)::int + h.rn) % 20 <> 0
    WHEN h.rn = 2 THEN (extract(day from d)::int + h.rn) % 3 <> 0
    WHEN h.rn = 3 THEN (extract(day from d)::int + h.rn) % 5 <> 0
    ELSE (extract(day from d)::int + h.rn) % 7 <> 0
  END;

  -- Documents (with text for RAG)
  INSERT INTO public.documents (user_id, name, category, tags, mime_type, size_bytes, extracted_text, expires_date) VALUES
    (uid, 'Health Insurance Policy 2026', 'insurance', ARRAY['insurance','health'], 'text/plain',
      420, 'Comprehensive health insurance policy number HI-84921 with ACME Insurance. Coverage: hospitalization up to 500000, outpatient 50000. Annual premium 24000 paid via bank transfer. Policy period January 1 2026 to December 31 2026. Cashless network includes Apollo, Fortis, and Manipal hospitals. Claim hotline 1800-425-4033. Pre-authorization required for planned hospitalization at least 48 hours in advance.', '2026-12-31'),
    (uid, 'Bachelor of Technology Certificate', 'education', ARRAY['degree','certificate'], 'text/plain',
      380, 'Official degree certificate: Bachelor of Technology in Computer Science and Engineering awarded to the degree holder by National Institute of Technology with First Class with Distinction, CGPA 8.7 out of 10. Convocation held on August 15 2023. Certificate serial number NITCSE-2023-04571. Verified through the university online verification portal.', NULL),
    (uid, 'Rental Agreement - Flat 4B', 'employment', ARRAY['agreement','housing'], 'text/plain',
      350, 'Residential rental agreement for Flat 4B, Green Meadows Apartments. Monthly rent 22000 due by the 5th of each month. Security deposit 66000 refundable at lease end. Lease term 11 months from March 1 2026. Notice period 2 months. Landlord contact for maintenance requests. Agreement renewal due February 28 2026.', '2026-02-28'),
    (uid, 'Resume - Software Engineer 2026', 'employment', ARRAY['resume','career'], 'text/plain',
      290, 'Curriculum vitae: Software engineer with 4 years of experience in full-stack development, React, TypeScript, Python, FastAPI, and AI agent architectures. Led migration of legacy monolith to microservices reducing deploy time by 60 percent. Open source contributor. Seeking senior AI engineering roles. References available on request.', NULL),
    (uid, 'Vehicle Insurance Card', 'insurance', ARRAY['insurance','vehicle'], 'text/plain',
      210, 'Motor insurance policy for hatchback vehicle, policy number MI-33812, third party plus comprehensive cover. Valid through June 30 2026. Insured declared value 480000. No claim bonus 25 percent. Roadside assistance included. Renewal notice will be sent 30 days before expiry.', '2026-06-30');

  -- Chunk each document's text so RAG search works immediately
  INSERT INTO public.document_chunks (user_id, document_id, chunk_index, content)
  SELECT uid, d.id, 0, d.extracted_text
  FROM public.documents d
  WHERE d.user_id = uid AND length(d.extracted_text) > 0;

  -- Transactions: 2 months of realistic income and expenses
  INSERT INTO public.transactions (user_id, type, amount, description, category_name, payment_method, transaction_date) VALUES
    (uid, 'income', 95000, 'Monthly salary', 'Salary', 'bank_transfer', date_trunc('month', today)::date + 1),
    (uid, 'income', 12000, 'Freelance project payment', 'Freelance', 'upi', date_trunc('month', today)::date + 12),
    (uid, 'expense', 22000, 'Monthly rent', 'Housing', 'bank_transfer', date_trunc('month', today)::date + 3),
    (uid, 'expense', 6400, 'Groceries - weekly shopping', 'Groceries', 'upi', date_trunc('month', today)::date + 5),
    (uid, 'expense', 3100, 'Electricity bill', 'Utilities', 'upi', date_trunc('month', today)::date + 7),
    (uid, 'expense', 4600, 'Dining out weekend', 'Food', 'card', date_trunc('month', today)::date + 9),
    (uid, 'expense', 1800, 'Mobile and internet', 'Utilities', 'upi', date_trunc('month', today)::date + 4),
    (uid, 'expense', 5500, 'New running shoes', 'Shopping', 'card', date_trunc('month', today)::date + 14),
    (uid, 'expense', 2900, 'Fuel', 'Transport', 'card', date_trunc('month', today)::date + 11),
    (uid, 'expense', 7200, 'Weekend trip', 'Travel', 'card', date_trunc('month', today)::date + 18),
    (uid, 'income', 95000, 'Monthly salary', 'Salary', 'bank_transfer', (date_trunc('month', today) - interval '1 month')::date + 1),
    (uid, 'income', 8000, 'Freelance project payment', 'Freelance', 'upi', (date_trunc('month', today) - interval '1 month')::date + 15),
    (uid, 'expense', 22000, 'Monthly rent', 'Housing', 'bank_transfer', (date_trunc('month', today) - interval '1 month')::date + 3),
    (uid, 'expense', 8100, 'Groceries', 'Groceries', 'upi', (date_trunc('month', today) - interval '1 month')::date + 6),
    (uid, 'expense', 2900, 'Electricity bill', 'Utilities', 'upi', (date_trunc('month', today) - interval '1 month')::date + 7),
    (uid, 'expense', 3800, 'Dining out', 'Food', 'card', (date_trunc('month', today) - interval '1 month')::date + 10),
    (uid, 'expense', 12000, 'Electronics purchase', 'Shopping', 'card', (date_trunc('month', today) - interval '1 month')::date + 14),
    (uid, 'expense', 2600, 'Fuel', 'Transport', 'card', (date_trunc('month', today) - interval '1 month')::date + 12);

  -- Budgets for current month
  INSERT INTO public.budgets (user_id, category_name, amount, month) VALUES
    (uid, 'Groceries', 8000, date_trunc('month', today)::date),
    (uid, 'Food', 5000, date_trunc('month', today)::date),
    (uid, 'Shopping', 4000, date_trunc('month', today)::date),
    (uid, 'Transport', 3500, date_trunc('month', today)::date)
  ON CONFLICT (user_id, category_name, month) DO NOTHING;

  -- Bills and subscriptions
  INSERT INTO public.recurring_payments (user_id, name, type, amount, frequency, due_day, next_due_date) VALUES
    (uid, 'Electricity bill', 'bill', 3100, 'monthly', 10, today + 3),
    (uid, 'Internet (Fiber 300)', 'bill', 1200, 'monthly', 15, today + 8),
    (uid, 'House rent', 'bill', 22000, 'monthly', 5, today + 1),
    (uid, 'Netflix', 'subscription', 649, 'monthly', 20, today + 6),
    (uid, 'Spotify', 'subscription', 119, 'monthly', 25, today + 11),
    (uid, 'Gym membership', 'subscription', 1800, 'monthly', 1, today + 12);

  -- Reminders
  INSERT INTO public.reminders (user_id, title, due_date, due_time, status) VALUES
    (uid, 'Pay electricity bill', today + 3, '10:00', 'pending'),
    (uid, 'Call parents', today + 1, '19:00', 'pending'),
    (uid, 'Renew vehicle insurance', today + 20, NULL, 'pending'),
    (uid, 'Book dentist appointment', today - 1, NULL, 'pending');

  -- Goal with milestones
  INSERT INTO public.goals (user_id, title, description, goal_type, target_date, priority, status) VALUES
    (uid, 'Become an AI Engineer', 'Transition into AI engineering with production agent systems', 'career', today + 180, 'high', 'active');
  INSERT INTO public.goal_milestones (user_id, goal_id, title, target_date, sort_order)
  SELECT uid, g.id, m.title, m.td, m.so
  FROM public.goals g,
  (VALUES ('Complete Python advanced patterns', today + 20, 1),
          ('Build and ship an AI agent project', today + 60, 2),
          ('Learn RAG and vector databases', today + 100, 3),
          ('Apply to 20 AI engineering roles', today + 160, 4)) AS m(title, td, so)
  WHERE g.user_id = uid AND g.title = 'Become an AI Engineer';

  -- Emergency contact
  INSERT INTO public.emergency_contacts (user_id, name, relation, phone, is_primary) VALUES
    (uid, 'Emergency sample contact', 'Family', '+91-00000-00000', true);

  SELECT jsonb_build_object(
    'ok', true,
    'tasks', (SELECT count(*) FROM public.tasks WHERE user_id = uid),
    'habits', (SELECT count(*) FROM public.habits WHERE user_id = uid),
    'documents', (SELECT count(*) FROM public.documents WHERE user_id = uid),
    'transactions', (SELECT count(*) FROM public.transactions WHERE user_id = uid),
    'bills', (SELECT count(*) FROM public.recurring_payments WHERE user_id = uid)
  ) INTO inserted;

  RETURN inserted;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.seed_demo_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seed_demo_data() TO authenticated;