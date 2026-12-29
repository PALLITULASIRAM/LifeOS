/*
# Enforce one preferences row per user

1. Modified Tables
- `user_preferences`: adds UNIQUE (user_id) so repeated profile upserts from the
  app can never create duplicate profile rows.

2. Security
- No policy changes; existing owner-scoped RLS policies remain in force.
*/
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'user_preferences_user_id_key' AND conrelid = 'user_preferences'::regclass
  ) THEN
    ALTER TABLE user_preferences ADD CONSTRAINT user_preferences_user_id_key UNIQUE (user_id);
  END IF;
END $$;