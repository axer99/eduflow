CREATE TABLE IF NOT EXISTS submissions_local (
  submission_id uuid PRIMARY KEY,
  resource_id uuid NOT NULL,
  subject_id uuid NOT NULL,
  teacher_id uuid NOT NULL,
  student_id uuid NOT NULL,
  co_student_ids uuid[] DEFAULT '{}'
);

DO $$ BEGIN
  ALTER TABLE submissions_local ADD COLUMN IF NOT EXISTS co_student_ids uuid[] DEFAULT '{}';
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS grades (
  submission_id uuid PRIMARY KEY,
  resource_id uuid NOT NULL,
  student_id uuid NOT NULL,
  teacher_id uuid NOT NULL,
  value numeric(5,2) NOT NULL CHECK (value >= 0 AND value <= 20),
  comment text,
  rubric jsonb,
  session_type text NOT NULL DEFAULT 'PRINCIPALE' CHECK (session_type IN ('PRINCIPALE', 'RATTRAPAGE')),
  published_at timestamptz NOT NULL DEFAULT now()
);

DO $$ BEGIN
  ALTER TABLE grades ADD COLUMN IF NOT EXISTS rubric jsonb;
  ALTER TABLE grades ADD COLUMN IF NOT EXISTS session_type text NOT NULL DEFAULT 'PRINCIPALE' CHECK (session_type IN ('PRINCIPALE', 'RATTRAPAGE'));
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS idx_grades_student ON grades (student_id);
CREATE INDEX IF NOT EXISTS idx_grades_resource ON grades (resource_id);

CREATE TABLE IF NOT EXISTS grade_appeals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL,
  resource_id uuid NOT NULL,
  student_id uuid NOT NULL,
  teacher_id uuid NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'REJECTED')),
  teacher_comment text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_appeals_student ON grade_appeals (student_id);
CREATE INDEX IF NOT EXISTS idx_appeals_teacher ON grade_appeals (teacher_id);

CREATE TABLE IF NOT EXISTS subject_evaluation_rules (
  subject_id uuid PRIMARY KEY,
  tp_weight numeric(3,2) NOT NULL DEFAULT 0.20,
  ds_weight numeric(3,2) NOT NULL DEFAULT 0.20,
  exam_weight numeric(3,2) NOT NULL DEFAULT 0.60,
  coefficient numeric(3,1) NOT NULL DEFAULT 3.0,
  credits int NOT NULL DEFAULT 5,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS evaluations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id uuid NOT NULL,
  student_id uuid NOT NULL,
  eval_type text NOT NULL CHECK (eval_type IN ('DS', 'EXAM_PRINCIPALE', 'EXAM_RATTRAPAGE')),
  value numeric(5,2) NOT NULL CHECK (value >= 0 AND value <= 20),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (subject_id, student_id, eval_type)
);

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
