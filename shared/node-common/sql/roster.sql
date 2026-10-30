-- Local read model of "who is enrolled in which subject" (fed by roster.updated events).
CREATE TABLE IF NOT EXISTS rosters (
  subject_id uuid NOT NULL,
  group_id   uuid NOT NULL,
  student_id uuid NOT NULL,
  PRIMARY KEY (subject_id, group_id, student_id)
);
CREATE INDEX IF NOT EXISTS idx_rosters_student ON rosters (student_id);
