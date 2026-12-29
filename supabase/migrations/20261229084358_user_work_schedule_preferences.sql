/*
# Add working hours and break preferences to user preferences

1. Modified Tables
- `user_preferences`: three new optional columns:
  - `work_start` (time): when the user's working day starts, e.g. 09:00. Null = no preference.
  - `work_end` (time): when the working day ends, e.g. 18:00. Null = no preference.
  - `break_minutes` (integer, 0-240): total break time per day (lunch, coffee). Null = no preference.

2. Security
- No change to RLS, policies, or grants: the existing owner-scoped policies and
  the existing GRANT on user_preferences cover the new columns automatically.
  Only the `authenticated` role can read/write these columns, same as before.

3. Notes
- Columns are nullable so nothing breaks for existing rows; the app falls back
  to its previous defaults (8 h/day, schedule from the next free half-hour)
  when the fields are empty.
- Used by the workload prediction (Insights) and the interview/exam preparation
  scheduler (Assistant) to fit plans inside the user's real working window,
  pausing for breaks.
*/

ALTER TABLE user_preferences
  ADD COLUMN IF NOT EXISTS work_start time,
  ADD COLUMN IF NOT EXISTS work_end time,
  ADD COLUMN IF NOT EXISTS break_minutes integer CHECK (break_minutes IS NULL OR break_minutes BETWEEN 0 AND 240);
