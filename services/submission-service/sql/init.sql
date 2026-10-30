CREATE TABLE IF NOT EXISTS resources_local (
  resource_id uuid PRIMARY KEY, subject_id uuid NOT NULL, teacher_id uuid NOT NULL,
  kind text NOT NULL, title text NOT NULL, deadline timestamptz);
CREATE TABLE IF NOT EXISTS submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), resource_id uuid NOT NULL, student_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('ON_TIME','LATE')), created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (resource_id, student_id));
CREATE TABLE IF NOT EXISTS submission_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), submission_id uuid NOT NULL REFERENCES submissions(id),
  version int NOT NULL, file_key text NOT NULL, file_name text NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT now(), is_late boolean NOT NULL,
  UNIQUE (submission_id, version));
