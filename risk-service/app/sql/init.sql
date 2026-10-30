CREATE TABLE IF NOT EXISTS events_outbox (
  event_id uuid PRIMARY KEY, event_type text NOT NULL, payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'PENDING', created_at timestamptz NOT NULL DEFAULT now(), sent_at timestamptz);
CREATE TABLE IF NOT EXISTS processed_events (event_id uuid PRIMARY KEY, processed_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS roster (
  subject_id uuid NOT NULL, group_id uuid NOT NULL, student_id uuid NOT NULL, PRIMARY KEY (subject_id, group_id, student_id));
CREATE TABLE IF NOT EXISTS tps (
  resource_id uuid PRIMARY KEY, subject_id uuid NOT NULL, teacher_id uuid NOT NULL, deadline timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS submitted (resource_id uuid NOT NULL, student_id uuid NOT NULL, PRIMARY KEY (resource_id, student_id));
CREATE TABLE IF NOT EXISTS indicators (
  student_id uuid PRIMARY KEY, sessions_total int NOT NULL DEFAULT 0, sessions_absent int NOT NULL DEFAULT 0,
  submissions_total int NOT NULL DEFAULT 0, submissions_late int NOT NULL DEFAULT 0, grades double precision[] NOT NULL DEFAULT '{}');
CREATE TABLE IF NOT EXISTS risk_scores (
  student_id uuid PRIMARY KEY, score int NOT NULL, level text NOT NULL, reasons jsonb NOT NULL DEFAULT '[]',
  updated_at timestamptz NOT NULL DEFAULT now());
