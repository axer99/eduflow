CREATE TABLE IF NOT EXISTS subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL,
  teacher_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS student_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS group_members (
  group_id uuid NOT NULL REFERENCES student_groups(id) ON DELETE CASCADE,
  student_id uuid NOT NULL, PRIMARY KEY (group_id, student_id));
CREATE TABLE IF NOT EXISTS subject_groups (
  subject_id uuid NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES student_groups(id) ON DELETE CASCADE,
  PRIMARY KEY (subject_id, group_id));
