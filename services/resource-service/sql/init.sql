CREATE TABLE IF NOT EXISTS subjects (
  id uuid PRIMARY KEY,
  teacher_id uuid NOT NULL,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), subject_id uuid NOT NULL, teacher_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('course','td','tp')), title text NOT NULL,
  file_key text NOT NULL, file_name text NOT NULL, deadline timestamptz,
  reminded boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE resources DROP CONSTRAINT IF EXISTS resources_kind_check;
ALTER TABLE resources ADD CONSTRAINT resources_kind_check CHECK (kind IN ('course','td','tp'));
CREATE INDEX IF NOT EXISTS idx_resources_subject ON resources (subject_id);

