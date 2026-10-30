# AGENTS.md — rules for any AI coding agent working on EduFlow

EduFlow is a **distributed teaching platform** (student ↔ teacher) built as a school project (ISLAIB Béja, module
"Applications réparties"). The grade depends on the **distributed architecture and the fault-tolerance demo**, not on feature count.
The written report (chapters 1–3) is the specification: when code and report disagree, **ask or flag it**, never silently drift.

## Architecture invariants (never break these)
1. **One PostgreSQL database per service.** No cross-database queries, no shared tables, no foreign keys between services.
2. **No direct HTTP calls between business services.** They communicate through RabbitMQ events (exchange `edu.events`, topic) and keep
   **local read models** (`rosters`, `resources_local`, `submissions_local`, `tps`, ...) fed by events.
3. **Transactional outbox**: an event is written to `events_outbox` *in the same transaction* as the data (`addEvent(client, type, data)`),
   then published by the background publisher. Never publish to RabbitMQ directly from a request handler.
4. **Idempotent consumers**: every consumer goes through `processOnce` (`processed_events`, same transaction as the effect).
5. **HTTP writes never depend on RabbitMQ.** If the broker is down, writes still succeed and events wait in the outbox.
6. **Notification and Risk are optional**: stopping them must not break attendance, submissions or grades.
7. **QR attendance**: shared token in Redis (TTL 30 s, *not* consumed on read) + `UNIQUE (session_id, student_id)` in PostgreSQL for the double scan.
8. **Files go to MinIO** via presigned URLs (upload-url → PUT → confirm). Services never stream large files.
9. **JWT (HS256)** verified by the gateway AND by each service. Roles: `student`, `teacher`, `admin`.

## Contracts
- Event catalog: `docs/events.md`. HTTP API: `docs/api.md`. A change to a payload/route = update the doc **in the same change**.
- Event naming: `<aggregate>.<past-tense-verb>` (e.g. `grade.published`). Envelope: `{ id, type, occurredAt, version, data }`.
- Grades are 0–20.

## Code conventions
- Node 20, CommonJS, Express 5 (async handlers may throw; errors go through the shared error handler). Validate input with `zod`.
- Shared code lives in `shared/node-common` (`@eduflow/common`). Python service: FastAPI + asyncpg + aio-pika, scoring logic in `risk-service/app/scoring.py` (pure, unit-tested).
- Logs: pino (JSON). No `console.log`. No secrets in code; config via env (`.env.example` lists everything).
- Product language: **French** UI text and error messages shown to users; code, identifiers, commits and docs in English.
- Every new endpoint: role check, input validation, test. Every new event: producer, consumers, doc entry, test.

## Design (frontend work only)
- The **Impeccable** skill is installed in this project (`npx impeccable install`). `PRODUCT.md` (users, purpose, anti-references, principles) and, once it exists,
  `DESIGN.md` (visual system) are the design source of truth: read them before touching `frontend/`.
- Steer and review with its commands (`/impeccable shape|critique|audit|polish|harden|adapt|typeset|layout ...`), one screen or component at a time.
- Before finishing any frontend task run `make design-check` (or `npx impeccable detect frontend/src`); fix findings or add a documented ignore with a reason.
- Never change an API route, event payload or backend file as part of a design task.

## Commands
`make env && make up` · `make smoke` · `make test` · `make fault` · `make design-check` · `make logs` · `make clean` (destroys volumes).
Definition of done: `make up` healthy (`/health/all` all ok), `make smoke` passes, `make test` passes, docs updated.

## Do not
- Add a shared database, a service-to-service REST call, or a direct `broker.publish` in a handler.
- Remove the outbox/idempotence for "simplicity".
- Claim a test result you did not run (fault-injection results must be real observations).
