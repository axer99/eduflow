CREATE TABLE IF NOT EXISTS submissions_local (
  submission_id uuid PRIMARY KEY, resource_id uuid NOT NULL, subject_id uuid NOT NULL,
  teacher_id uuid NOT NULL, student_id uuid NOT NULL);
CREATE TABLE IF NOT EXISTS grades (
  submission_id uuid PRIMARY KEY, resource_id uuid NOT NULL, student_id uuid NOT NULL, teacher_id uuid NOT NULL,
  value numeric(5,2) NOT NULL CHECK (value >= 0 AND value <= 20), comment text,
  published_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS idx_grades_student ON grades (student_id);
