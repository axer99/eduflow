#!/bin/bash
# One database per service (no shared schema, no cross-database queries).
set -e
for db in auth_db course_db resource_db attendance_db submission_db grade_db notification_db risk_db; do
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres -c "CREATE DATABASE $db;"
done
