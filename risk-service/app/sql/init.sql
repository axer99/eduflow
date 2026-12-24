CREATE TABLE IF NOT EXISTS events_outbox (
  event_id uuid PRIMARY KEY,
  event_type text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'PENDING',
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);

CREATE TABLE IF NOT EXISTS processed_events (
  event_id uuid PRIMARY KEY,
  processed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS roster (
  subject_id uuid NOT NULL,
  group_id uuid NOT NULL,
  student_id uuid NOT NULL,
  PRIMARY KEY (subject_id, group_id, student_id)
);

CREATE TABLE IF NOT EXISTS tps (
  resource_id uuid PRIMARY KEY,
  subject_id uuid NOT NULL,
  teacher_id uuid NOT NULL,
  deadline timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS submitted (
  resource_id uuid NOT NULL,
  student_id uuid NOT NULL,
  PRIMARY KEY (resource_id, student_id)
);

CREATE TABLE IF NOT EXISTS indicators (
  student_id uuid PRIMARY KEY,
  sessions_total int NOT NULL DEFAULT 0,
  sessions_absent int NOT NULL DEFAULT 0,
  sessions_excused int NOT NULL DEFAULT 0,
  submissions_total int NOT NULL DEFAULT 0,
  submissions_late int NOT NULL DEFAULT 0,
  grades double precision[] NOT NULL DEFAULT '{}'
);

DO $$ BEGIN
  ALTER TABLE indicators ADD COLUMN IF NOT EXISTS sessions_excused int NOT NULL DEFAULT 0;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS risk_scores (
  student_id uuid PRIMARY KEY,
  score int NOT NULL,
  level text NOT NULL,
  reasons jsonb NOT NULL DEFAULT '[]',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS risk_config (
  key text PRIMARY KEY,
  value numeric NOT NULL,
  description text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO risk_config (key, value, description)
VALUES 
  ('max_unexcused_absences', 3, 'Nombre maximal d absences non justifiees avant elimination'),
  ('warning_absences', 2, 'Seuil d alerte pour le nombre d absences'),
  ('min_passing_grade', 10.0, 'Moyenne minimale pour valider le module'),
  ('tp_weight', 0.4, 'Poids des TPs dans l estimation du risque'),
  ('attendance_weight', 0.6, 'Poids des absences dans l estimation du risque')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS risk_interventions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL,
  teacher_id uuid NOT NULL,
  subject_id uuid,
  intervention_type text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
