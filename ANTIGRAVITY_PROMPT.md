# Starting EduFlow in Google Antigravity

> **Shortcut:** to let the agent run every phase by itself, skip this file and use the one-line prompt in `AUTOPILOT_PROMPT.md`. This file keeps the phase definitions it executes.

## Setup (2 minutes)
1. Unzip the project, then **File → Open Folder** on `eduflow/`. Antigravity should pick up `AGENTS.md` and `.agent/rules/` automatically
   (if your version stores rules elsewhere, open *Customizations → Rules* and paste the contents of `AGENTS.md` as a workspace rule).
2. **Design skill (once, before Phase 3):** autopilot installs it for you; manually: `make design-install` (= `npx impeccable install`), choose **Google Antigravity**,
   project scope, accept the design hook, then reload Antigravity. See the README section "Design with Impeccable". Nothing else in the phases depends on it.
3. Use **Planning mode** (the agent writes a plan/Artifact first, you approve it). Docker Desktop must be running.
4. Open the **Agent Manager**, start a new conversation, paste the **MASTER PROMPT**, then paste **one phase at a time** (one conversation per phase).
   Review each plan Artifact before approving; read the walkthrough Artifact at the end.

---

## MASTER PROMPT (paste first, once per conversation)

```
You are a senior distributed-systems engineer joining the EduFlow project. Before doing anything:
1. Read AGENTS.md, README.md, docs/architecture.md, docs/events.md, docs/api.md and skim shared/node-common/src.
2. Summarise back, in 10 lines max, the architecture invariants you must respect.

Context: EduFlow is a distributed teaching platform (students and teachers) for a school project (ISLAIB Béja, module "Applications réparties").
It is graded on the quality of the DISTRIBUTED ARCHITECTURE and a live FAULT-TOLERANCE DEMO. Stack: 8 services (Node.js/Express + 1 Python/FastAPI
risk service), API gateway, RabbitMQ (events), PostgreSQL (one DB per service), Redis (QR tokens, TTL 30 s), MinIO (files), React frontend, Docker Compose.
The repository already contains a working skeleton: shared library (outbox, idempotent consumers, resilient broker), all services with core endpoints,
gateway, minimal frontend, smoke and fault scripts. It has NOT been run end-to-end yet.

Working rules:
- Planning mode: produce an implementation plan Artifact first and wait for my approval before large changes.
- Respect every invariant in AGENTS.md. If a task seems to require breaking one, stop and ask.
- Run `make test` and `make smoke` (Docker is available) before saying a task is done; paste the real output in your walkthrough.
- Never invent test results. If you could not run something, say so.
- Keep changes small and reviewable; update docs/events.md and docs/api.md in the same change as code.
- User-facing text in French; code and docs in English.
Acknowledge, then wait for the phase prompt.
```

---

## PHASE 0 — Boot and verify (do this first)

```
Phase 0: make the skeleton run end-to-end. Do not add features.
1. `make env && make up`. Fix every build or runtime error you find (Dockerfiles, dependency versions, SQL, wiring), at the root cause.
2. Get GET http://localhost:8080/health/all to show every service "ok".
3. Make `make smoke` pass fully (login, users, group, subject, roster propagation, QR scan, 410 expired, 409 double scan, close).
4. Manually verify the file flow with curl or a script: teacher upload-url -> PUT to MinIO -> confirm -> student sees the resource -> student submits a TP -> teacher lists submissions and grades -> student receives a notification.
5. Verify the browser flow at http://localhost:5173 (admin creates users/group/subject; teacher publishes; student downloads/submits). Fix blocking bugs only.
Deliverable: walkthrough Artifact listing each bug found, the fix, and the final green outputs. Commit as "phase 0: boots end to end".
```

## PHASE 1 — Backend completeness and tests

```
Phase 1: harden the backend without breaking invariants.
- Ownership checks: course-service must emit `subject.created` {subjectId, teacherId, name}; resource-service and attendance-service keep a local `subjects` table
  (fed by that event) and refuse actions from a teacher who does not own the subject. Document the event in docs/events.md.
- Add integration tests (Jest + Supertest, or node:test) per service against real PostgreSQL/RabbitMQ using a `docker-compose.test.yml` or Testcontainers.
  Must cover: login, roster propagation, QR scan (200/410/409/403), late vs on-time submission, versioning, grade -> grade.published, outbox row becomes SENT,
  duplicate event delivery is ignored (idempotence).
- Add pagination to list endpoints, consistent error shape {error, details?}, request ids propagated via x-request-id.
- Per-service OpenAPI (docs/openapi/*.yaml) and Swagger UI at the gateway (/docs).
Deliverable: tests green in `make test`, updated docs, walkthrough with coverage of the scenarios above.
```

## PHASE 2 — Resilience (the part that is graded)

```
Phase 2: implement and PROVE fault tolerance.
- Replace the in-process retry in shared/node-common/src/rabbit.js (and risk-service/app/broker.py) with TTL retry queues (delay 5s/30s/2min) then the dead-letter queue.
- Admin endpoints (via gateway, role admin): list dead-lettered messages (edu.dead), replay one message, show queue depths and outbox PENDING/SENT counts per service.
- Outbox hygiene: periodic cleanup of SENT rows older than 7 days; a metric/endpoint for PENDING age.
- Gateway: per-route timeouts and a circuit breaker (opossum) returning 503 {error:"service_unavailable"} fast; graceful shutdown (SIGTERM) in all services.
- Automate scripts/fault-tests.sh into `make fault-auto`: for each scenario FT1–FT9 of the report (docs in README), run it, assert the expected result,
  and write the REAL observations to docs/fault-injection-results.md (command, expected, observed, PASS/FAIL, timestamp).
Deliverable: docs/fault-injection-results.md produced by an actual run + walkthrough. Do not edit results by hand.
```

## PHASE 3 — Frontend with Impeccable

Prerequisite: `make design-install` done and the IDE reloaded. Impeccable works best on an interface that already exists (it does: `frontend/` is a working skeleton),
so the loop below is "build the screen, then critique and refine it", one screen at a time.

```
Phase 3: build the real UI with the Impeccable design skill. Backend files are out of scope.
0. Read PRODUCT.md and AGENTS.md. Run `/impeccable init`: it must confirm PRODUCT.md (register = product); correct it if a fact is wrong, never silently replace it.
1. Propose a short design plan Artifact (palette with named values, type choices, layout per role, how state is shown: received / on time / late / absent / graded) and wait for my approval.
2. Stack: React + Vite (existing). Tailwind is optional; if you add it, say why. Keep every API call in src/api.js; do not change routes or payloads.
3. Work screen by screen, in this order: Login, Student home (courses/TP, receipt on submit), Student scan (camera QR with html5-qrcode, clear 410/409/403 messages),
   Teacher attendance (full-screen rotating QR with visible 30 s countdown + live list of who scanned), Teacher submissions + grading, At-risk panel (reasons shown, not color alone),
   Admin (users, groups, subjects, service health from /health/all, dead-letter queue), Notifications (Socket.IO, unread badge).
   For EACH screen run this loop and report the outcome in the walkthrough:
     /impeccable shape <screen>     -> short UX plan before code
     build the screen
     /impeccable critique <screen>  -> fix every P0/P1 finding
     /impeccable typeset | layout | colorize   -> only where critique asks for it
     /impeccable harden <screen>    -> errors, empty/loading states, overflow, long names, i18n
     /impeccable adapt <screen>     -> 360 px phone first, then tablet/desktop
     /impeccable polish <screen>
4. After the first two screens exist, run `/impeccable document` to write DESIGN.md, then keep every later screen consistent with it.
5. Finish with `/impeccable audit` on the whole app and `make design-check` (source scan + rendered-page scan at http://localhost:5173, which includes contrast).
   Zero unexplained findings: fix them or add an ignore with a written reason.
6. Arabic RTL is a stretch goal: only after everything above is green, via `/impeccable harden` focused on RTL mirroring.
Deliverable: screenshots of each role at 360 px and 1280 px in docs/screenshots/, the critique/audit summaries (they are saved under .impeccable/critique/), DESIGN.md, and a walkthrough.
Do not claim a score or finding you did not get from the tool.
```

Tip: `/impeccable live` (with `npm run dev` in `frontend/`) lets you click an element in the browser and cycle through variants. Use it for the hero/QR screen once the basics work.

---

## PHASE 4 — Risk service

```
Phase 4: harden risk-service. Keep the rule-based score as the default and explainable baseline (app/scoring.py).
Add RISK_MODE=rules|ml: an optional logistic-regression model (scikit-learn) trained on a synthetic dataset generator (scripts/generate_risk_data.py), same output shape
{score, level, reasons}. Write a short evaluation (precision/recall on synthetic data, limits) in docs/risk-evaluation.md. Add pytest coverage for both modes
and for event handlers (using a test database). Be explicit that the synthetic data is NOT real students.
```

## PHASE 5 — Observability and CI

```
Phase 5: add a docker compose profile `observability` with Prometheus + Grafana; each service exposes /metrics (request count/latency, outbox PENDING gauge,
consumer lag/handler errors). Provide a Grafana dashboard JSON (infra/grafana/). Add .github/workflows/ci.yml: lint, unit tests, integration tests, build images,
compose up + make smoke. Keep `make up` unchanged for the default profile. Also add a CI job running `npx impeccable detect --github frontend/src` (exit code 2 = findings).
```

## PHASE 6 — Report evidence

```
Phase 6: prepare evidence for the written report. Produce docs/report-evidence/ with: final architecture diagram check against the code, the fault-injection results (real),
a k6 load-test result (tests/k6/deadline-burst.js, with p95 numbers), screenshots, and a list of every place where the implementation differs from the report chapters 1–3
(so I can correct the report or the code). Do not embellish results.
```

---

## After each phase
`make down && make up && make smoke && make test` must be green. Commit. Then start the next phase in a fresh conversation.
