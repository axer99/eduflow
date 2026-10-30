# EduFlow — plateforme pédagogique répartie

Student ↔ teacher platform: courses/TP publication, QR-code attendance, TP submissions with versioning and late detection, grades,
notifications and at-risk detection. Event-driven services, one database per service, transactional outbox, idempotent consumers.

## Ubuntu setup (once)
```bash
bash scripts/setup-ubuntu.sh   # installs make, git, curl, Node 20, Docker Engine + Compose; warns about busy ports
# log out and in again if it added you to the docker group, then:
make env && make up && make smoke
```

## Quick start
```bash
make env        # creates .env from .env.example (change the secrets!)
make up         # docker compose up --build -d
make smoke      # end-to-end check through the gateway
```
| What | URL |
|---|---|
| Frontend | http://localhost:5173 |
| API gateway (+ `/health/all`) | http://localhost:8080 |
| RabbitMQ management | http://localhost:15672 (user/password from `.env`) |
| MinIO console | http://localhost:9001 |
| Mailpit (test e-mails) | http://localhost:8025 |

First login: `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `.env` (default `admin@eduflow.local` / `ChangeMe123!`) — the admin then creates teachers, students, a group, a subject, and links the group to the subject.

## Let Antigravity work alone (autopilot)
1. Unzip, open the `eduflow/` folder in Antigravity. 2. Paste the one-line prompt from `AUTOPILOT_PROMPT.md`. 3. Wait.
The agent prepares the machine (Docker, Node, `.env`, the Impeccable design skill), then builds all phases, committing as it goes and logging real evidence in `PROGRESS.md`.
It stops only when it needs you (for example a sudo password); the exact action is written under "Needs human" in `PROGRESS.md`. To resume, paste the same line in a new conversation.
Tip: in Antigravity's settings allow the agent to run terminal commands without asking each time, otherwise it will pause for approvals.

## Design with Impeccable
The UI is designed with [Impeccable](https://github.com/pbakaus/impeccable) (a design skill for coding agents). It is **not vendored** in this repo: install it with its own installer so hooks and updates work.
```bash
make design-install          # (autopilot does this for you) = npx impeccable install  -> choose "Google Antigravity" (project scope), accept the design hook, reload the IDE
# in the agent chat:
/impeccable init             # reads the drafted PRODUCT.md and confirms it
/impeccable document         # after the first UI exists: writes DESIGN.md
make design-check            # deterministic slop scan, also usable in CI
```
Privacy note: at the start of a new design Impeccable fetches visual directions from impeccable.style; `npx impeccable telemetry off` stops the anonymous usage record. Review the installed hook before unattended runs.

## Layout
```
api-gateway/            JWT check, routing, rate limit, /health/all
services/               auth · course · resource · attendance · submission · grade · notification (Node.js)
risk-service/           FastAPI: event-fed risk score (rules, unit-tested)
shared/node-common/     outbox, idempotent consumer, resilient broker, storage, bootstrap
frontend/               React + Vite (skeleton, to be designed)
infra/postgres/         creates one database per service
scripts/  tests/        smoke + fault injection · k6
docs/                   events, API, architecture, report diagrams
AGENTS.md  PRODUCT.md  ANTIGRAVITY_PROMPT.md  .agent/
```

## Status (honest)
**Verified without Docker** (real PostgreSQL, real code paths): shared-library unit test; risk scoring unit tests (7/7); every SQL migration applied twice
(idempotent) on all 8 databases; auth + course services over HTTP (login 200/401/422, role 403, duplicate 409, roster propagation events written to the outbox
while RabbitMQ was **down**, health = `degraded`); risk-service event handlers end to end (score 85 HIGH, `risk.high` in the outbox, rescore after a submission);
the key SQL of submission (upsert + versioning), attendance (double scan = 0 rows, close marks only non-scanners absent) and grade (average, 0–20 CHECK);
gateway (401 without token, proxy 502 when the upstream is down); frontend production build; `docker-compose.yml` parses.

**Not verified yet (Phase 0 of `ANTIGRAVITY_PROMPT.md`)**: `docker compose up --build` itself, event flow through a real RabbitMQ, Redis QR flow,
MinIO presigned upload/download, Socket.IO notifications and e-mail, the browser UI against the real stack.

| Area | State |
|---|---|
| Shared lib, outbox, idempotence, broker reconnect | implemented, partially verified (above) |
| 8 services, core endpoints | implemented, partially verified (above) |
| Frontend | working skeleton, no design |
| Ownership checks (teacher owns subject), TTL retry queues, circuit breaker, metrics, CI, OpenAPI | TODO, see phases 1, 2, 5 |

## Troubleshooting
- `make clean` removes volumes (databases are re-created from `infra/postgres/init-databases.sh` on a fresh volume only).
- Uploads fail from the browser: `MINIO_PUBLIC_URL` must be the address the **browser** uses (default `http://localhost:9000`).
- A service shows `degraded` in `/health/all`: its database is fine but RabbitMQ is unreachable; writes still work (outbox).
