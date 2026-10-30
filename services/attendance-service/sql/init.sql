CREATE TABLE IF NOT EXISTS subjects (
  id uuid PRIMARY KEY,
  teacher_id uuid NOT NULL,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), subject_id uuid NOT NULL, teacher_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  opened_at timestamptz NOT NULL DEFAULT now(), closed_at timestamptz);
CREATE TABLE IF NOT EXISTS attendance (
  session_id uuid NOT NULL REFERENCES sessions(id), student_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('present','absent')), scanned_at timestamptz NOT NULL DEFAULT now());
-- One record per (session, student): this is what rejects a double scan (409).
DO $$ BEGIN
  ALTER TABLE attendance ADD CONSTRAINT uq_attendance UNIQUE (session_id, student_id);
EXCEPTION WHEN duplicate_table OR duplicate_object THEN NULL; END $$;
