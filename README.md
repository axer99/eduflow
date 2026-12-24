# EduFlow — Distributed Academic Platform

> A fault-tolerant, event-driven teaching and academic management platform (**Student ↔ Teacher ↔ Admin**), built for the *Applications réparties* module at **ISLAIB Béja**.

EduFlow replaces fragmented academic workflows with a unified web application backed by **8 isolated microservices**, **1 PostgreSQL database per service**, **RabbitMQ event choreography**, **transactional outbox**, **idempotent consumers**, **Redis-backed rotating QR attendance**, **MinIO presigned object storage**, and an **explainable at-risk student detection engine**.

---

## Key Features

### Student Space
- **Dashboard & Timetable**: View active courses, upcoming deadlines, recent grades, and attendance summary.
- **Dynamic QR Attendance**: Scan classroom QR codes (rotated every 15s in Redis) with instant validation and anti-proxy checks.
- **Assignments & Versioning**: Submit TP/TD files directly to MinIO via presigned URLs with automatic versioning, late detection, and timestamped receipts.
- **Grades & Appeals**: Track grades (0–20), class averages, rubrics, and submit grade appeal requests.
- **Course Forum & Real-Time Notifications**: Ask public/private questions and receive live WebSocket + email notifications.

### Teacher Space
- **Course & Resource Publishing**: Upload course materials, TDs, and TPs with deadlines.
- **Live QR Projector Mode**: Fullscreen classroom attendance projector with automatic 15s token rotation and manual attendance overrides.
- **Grading & Feedback**: Grade student submissions with rubrics, comments, and appeal resolution.
- **At-Risk Alerts**: Monitor students flagged by the Risk Service with explainable indicators and record interventions.

### Administration Space
- **User & Academic Structure Management**: Manage students, teachers, groups, subjects, and enrollments.
- **System Supervision**: Monitor service health (`/health/all`), outbox status, and platform metrics via Prometheus & Grafana.

---

## Distributed Architecture & Resilience

![EduFlow Architecture](docs/diagrams/fig3_1_arch.png)

EduFlow is built around strict distributed-systems invariants:
- **Database per Service**: 8 isolated PostgreSQL databases (`auth_db`, `course_db`, `resource_db`, `attendance_db`, `submission_db`, `grade_db`, `notification_db`, `risk_db`) — zero cross-database queries.
- **Asynchronous Choreography**: Services never make direct business REST calls to each other. They communicate exclusively via **RabbitMQ** (`edu.events` topic exchange) and maintain **local read models**.
- **Transactional Outbox**: Business writes and outgoing events (`events_outbox`) commit in the same PostgreSQL transaction; a background publisher delivers them when the broker is available.
- **Idempotent Consumers**: Every consumer deduplicates messages via `processed_events` inside the same database transaction as its side effect.
- **Retry & Dead-Letter Queues**: Exponential TTL retry queues (`retry.5s`, `retry.30s`, `retry.2m`) and DLQ (`edu.dead`).
- **Circuit Breakers & Graceful Degradation**: Opossum circuit breakers at the API Gateway; optional services (`notification-service`, `risk-service`) can go down without affecting core academic operations.
- **Zero-Proxy File Transfers**: Clients upload/download directly to/from **MinIO** using short-lived presigned URLs.

---

## Microservices & Tech Stack

| Service | Port | Stack | Database | Responsibility |
|---|---|---|---|---|
| `frontend` | `5173` | React 18, Vite, Nginx | — | Single-page web app (Student, Teacher, Admin) |
| `api-gateway` | `8080` | Node 20, Express, Opossum | — | JWT verification, routing, rate limiting, `/health/all`, `/docs` |
| `auth-service` | `3001` | Node 20, Express, JWT, bcrypt | `auth_db` | Authentication, user accounts, RBAC (`student`, `teacher`, `admin`) |
| `course-service` | `3002` | Node 20, Express | `course_db` | Subjects, groups, rosters, announcements, Q&A forum |
| `resource-service` | `3003` | Node 20, Express, MinIO, cron | `resource_db` | Course/TD/TP materials and deadline reminders |
| `attendance-service` | `3004` | Node 20, Express, Redis | `attendance_db` | Attendance sessions, rotating QR tokens, double-scan guard |
| `submission-service` | `3005` | Node 20, Express, MinIO | `submission_db` | Versioned TP submissions, late detection, receipts |
| `grade-service` | `3006` | Node 20, Express | `grade_db` | Grading (0–20), averages, grade appeals |
| `notification-service` | `3007` | Node 20, Socket.IO, Nodemailer | `notification_db` | Real-time WebSocket notifications & email dispatch |
| `risk-service` | `8000` | Python, FastAPI, asyncpg, aio-pika | `risk_db` | Event-driven dropout risk scoring (`rules` / `ml`) & alerts |

**Infrastructure**: PostgreSQL 16 · RabbitMQ 3 · Redis 7 · MinIO · Mailpit · Prometheus · Grafana

---

## Screenshots

| Login | Student Dashboard |
|---|---|
| ![Login](docs/screens/01_login.png) | ![Student Dashboard](docs/screens/02_student.png) |

| Teacher Space | Admin Space |
|---|---|
| ![Teacher Space](docs/screens/03_teacher.png) | ![Admin Space](docs/screens/04_admin.png) |

---

## Quick Start

### Prerequisites
- Docker & Docker Compose
- `make`, `curl`, `git` (on Ubuntu, you can run `bash scripts/setup-ubuntu.sh` once)

### Run the Platform
```bash
# 1. Create .env from template (edit secrets if needed)
make env

# 2. Build and start all containers
make up

# 3. Run end-to-end smoke check through the API Gateway
make smoke
```

### Service URLs
| Service | URL |
|---|---|
| **Frontend** | http://localhost:5173 |
| **API Gateway & Health** | http://localhost:8080/health/all |
| **Swagger / OpenAPI Docs** | http://localhost:8080/docs |
| **RabbitMQ Management** | http://localhost:15672 |
| **MinIO Console** | http://localhost:9001 |
| **Mailpit (Test Emails)** | http://localhost:8025 |
| **Prometheus / Grafana** | http://localhost:9090 · http://localhost:3000 |

Default admin credentials (from `.env`): `admin@eduflow.local` / `ChangeMe123!`

---

## Testing & Fault-Tolerance Verification

```bash
# Unit & integration tests (Node + Python + end-to-end)
make test

# Automated fault-injection suite (broker down, service crash, DB/Redis failure, outbox recovery)
make fault-auto

# Design & accessibility check on frontend
make design-check
```

- **Fault-Injection Results**: [docs/fault-injection-results.md](docs/fault-injection-results.md) (9/9 scenarios verified)
- **Load Test (k6)**: 50 VUs, 5,502 requests, 0.00% errors, **6.27 ms p95 latency** (`tests/k6/deadline-burst.js`)

---

## Repository Structure

```
eduflow/
├── api-gateway/           # Express gateway, JWT check, rate limiting, circuit breakers
├── services/              # 7 Node.js business microservices
├── risk-service/          # Python FastAPI risk scoring service
├── shared/node-common/    # Shared outbox, idempotency, RabbitMQ, MinIO, bootstrap
├── frontend/              # React + Vite SPA
├── infra/                 # Postgres init, Prometheus, Grafana dashboards & alerts
├── scripts/               # Smoke tests, fault-injection scripts, demo seeding
├── tests/                 # Integration tests and k6 load tests
└── docs/                  # API docs, OpenAPI specs, event catalog, diagrams, screenshots
```

## Documentation
- [Architecture Overview](docs/architecture.md)
- [Event Catalog (`edu.events`)](docs/events.md)
- [HTTP API Reference](docs/api.md)
- [Final Technical Report](FINAL_REPORT.md)
