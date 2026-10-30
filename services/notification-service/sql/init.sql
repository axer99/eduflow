CREATE TABLE IF NOT EXISTS contacts (user_id uuid PRIMARY KEY, email text NOT NULL, full_name text NOT NULL);
CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, type text NOT NULL,
  title text NOT NULL, body text NOT NULL, payload jsonb, read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications (user_id, created_at DESC);
