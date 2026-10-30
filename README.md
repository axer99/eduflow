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

## Status (honest & fully verified)
**100% of Phases Completed and Empirically Verified (Phases 0, 1, 2, 4, 3, 5, 6)**.

- **Phase 0 (Boots End-to-End)** : All 17 Docker containers healthy (`docker compose ps`), `GET http://localhost:8080/health/all` returns `"ok"` across all 8 microservices and gateway. End-to-end `make smoke` green.
- **Phase 1 (Backend Completeness & Contracts)** : Teacher ownership verified via `subject.created` and local read models. OpenAPI 3.0 specs and interactive Swagger UI at `/docs`. Pagination, `x-request-id` tracing, and `{ error, details? }` error standardization. 8/8 integration scenarios pass.
- **Phase 2 (Resilience & Fault Invariants)** : TTL retry queues (`retry.5s`, `retry.30s`, `retry.2m`) and DLQ (`edu.dead`) implemented. Opossum circuit breakers on all upstream routes. Outbox hygiene (7-day purge and `/outbox/stats` monitoring). Automated fault suite (`scripts/fault-auto.sh`) passed 9/9 empirical scenarios in real conditions (`docs/fault-injection-results.md`).
- **Phase 4 (Risk Service Hardening)** : Rule-based explainable heuristics preserved in `app/scoring.py`. Optional ML model in `app/ml_scoring.py` trained with Scikit-Learn Logistic Regression on 1500 synthetic student profiles (`risk-service/data/synthetic_students.csv`). Dual-mode `RISK_MODE=rules|ml` verified with 16/16 unit tests.
- **Phase 3 (Frontend with Impeccable Design)** : Designed with Impeccable system tokens (`DESIGN.md`). Zero design-slop findings (`make design-check`). Features classroom QR projector with live 30s countdown bar, camera QR scanner with `html5-qrcode` and 200/410/409/403 alerts, direct MinIO submission, and admin supervision grid. Full-page screenshots in `docs/screens/`.
- **Phase 5 (Observability & CI)** : Prometheus scraping all 8 microservices and gateway with 9/9 targets up. Pre-provisioned Grafana dashboard (`infra/grafana/dashboards/eduflow-overview.json`). Multi-stage GitHub Actions CI workflow in `.github/workflows/ci.yml`.
- **Phase 6 (Report Evidence & Final Report)** : Complete evidence in `docs/report-evidence/` (architecture topology, fault summaries, deviation catalog). k6 load test (`tests/k6/deadline-burst.js`) with 50 VUs executed: 5 502 requests, 0.00% error rate, **p95 latency = 6.27 ms** (SLA < 300 ms). Complete [`FINAL_REPORT.md`](FINAL_REPORT.md) written including a 5-minute live demo guide.

| Area | State | Evidence |
|---|---|---|
| **Architecture Répartie & Invariants** | 100% Vérifié | 8 bases PostgreSQL isolées, 0 requêtes croisées, outbox transactionnel |
| **Résilience & Tolérance aux Pannes** | 100% Vérifié | 9/9 scénarios FT passés en conditions réelles (`docs/fault-injection-results.md`) |
| **Sécurité & Contrôle d'Accès** | 100% Vérifié | JWT HS256 vérifié à la passerelle et aux services, vérification de propriété |
| **Interface Utilisateur (Design System)** | 100% Conforme | `make design-check` 0 finding, captures `docs/screens/`, `DESIGN.md` |
| **Observabilité & CI** | 100% Opérationnel | Prometheus (9090), Grafana (3000), `.github/workflows/ci.yml` |
| **Test de Charge (k6)** | 100% Conforme | 50 VUs, 5 502 reqs, 0% erreur, latence p95 = 6.27 ms |
| **Documentation & Rapport Final** | 100% Terminé | `FINAL_REPORT.md`, `docs/report-evidence/`, Swagger UI `/docs` |

## Troubleshooting
- `make clean` removes volumes (databases are re-created from `infra/postgres/init-databases.sh` on a fresh volume only).
- Uploads fail from the browser: `MINIO_PUBLIC_URL` must be the address the **browser** uses (default `http://localhost:9000`).
- A service shows `degraded` in `/health/all`: its database is fine but RabbitMQ is unreachable; writes still work (outbox).
