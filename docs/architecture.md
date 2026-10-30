# Architecture

Event-driven services. One database per service; no cross-database access; no direct service-to-service calls.
Local read models (`rosters`, `resources_local`, `submissions_local`, ...) are fed by events.

![architecture](diagrams/fig3_1_arch.png)
![deployment](diagrams/fig3_2_deploy.png)

| Service | Port | Stack | Database |
|---|---|---|---|
| api-gateway | 8080 | Express, http-proxy-middleware | - |
| auth-service | 3001 | Express, bcryptjs, JWT | auth_db |
| course-service | 3002 | Express | course_db |
| resource-service | 3003 | Express, MinIO, node-cron | resource_db |
| attendance-service | 3004 | Express, Redis | attendance_db |
| submission-service | 3005 | Express, MinIO | submission_db |
| grade-service | 3006 | Express | grade_db |
| notification-service | 3007 | Express, Socket.IO, Nodemailer | notification_db |
| risk-service | 8000 | FastAPI, aio-pika, asyncpg | risk_db |

Invariants (do not break): see `AGENTS.md`. Diagrams of the report are in `docs/diagrams/`.
