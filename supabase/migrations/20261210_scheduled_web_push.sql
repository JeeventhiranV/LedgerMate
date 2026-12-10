-- Scheduled Web Push queue for Desktop & iOS PWAs (complements native Android ExactAlarmReceiver)
CREATE TABLE IF NOT EXISTS user_scheduled_alerts (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  route_url TEXT NOT NULL DEFAULT './?route=notifications',
  trigger_at TIMESTAMPTZ NOT NULL,
  sent BOOLEAN NOT NULL DEFAULT false,
  sent_at TIMESTAMPTZ DEFAULT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_user_scheduled_alerts_due
  ON user_scheduled_alerts (trigger_at)
  WHERE sent = false;

ALTER TABLE user_scheduled_alerts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own scheduled alerts" ON user_scheduled_alerts;
CREATE POLICY "Users manage own scheduled alerts"
  ON user_scheduled_alerts
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Optional pg_cron schedule (uncomment after enabling pg_cron & pg_net in Supabase Dashboard -> Database -> Extensions):
-- SELECT cron.schedule(
--   'ledgermate-scheduled-web-push',
--   '*/5 * * * *',
--   $$
--   SELECT net.http_post(
--     url := 'https://<YOUR_PROJECT_REF>.supabase.co/functions/v1/dispatch-scheduled-push',
--     headers := jsonb_build_object(
--       'Content-Type', 'application/json',
--       'x-cron-secret', '<YOUR_CRON_SECRET>'
--     ),
--     body := '{}'::jsonb
--   );
--   $$
-- );
