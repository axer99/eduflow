CREATE TABLE IF NOT EXISTS resources_local (
  resource_id uuid PRIMARY KEY,
  subject_id uuid NOT NULL,
  teacher_id uuid NOT NULL,
  kind text NOT NULL,
  title text NOT NULL,
  deadline timestamptz
);

CREATE TABLE IF NOT EXISTS submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id uuid NOT NULL,
  student_id uuid NOT NULL,
  co_student_ids uuid[] DEFAULT '{}',
  status text NOT NULL CHECK (status IN ('ON_TIME','LATE')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (resource_id, student_id)
);

DO $$ BEGIN
  ALTER TABLE submissions ADD COLUMN IF NOT EXISTS co_student_ids uuid[] DEFAULT '{}';
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS submission_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  version int NOT NULL,
  file_key text NOT NULL,
  file_name text NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  is_late boolean NOT NULL,
  receipt_hash text,
  UNIQUE (submission_id, version)
);

DO $$ BEGIN
  ALTER TABLE submission_versions ADD COLUMN IF NOT EXISTS receipt_hash text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS submission_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  author_id uuid NOT NULL,
  author_name text NOT NULL,
  author_role text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_comments_sub ON submission_comments (submission_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL,
  actor_role text NOT NULL,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id text,
  old_value jsonb,
  new_value jsonb,
  ip text,
  created_at timestamptz NOT NULL DEFAULT now()
);
