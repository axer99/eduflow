# AUTOPILOT — instructions for the agent (the user only pasted a one-line prompt pointing here)

You are running in AUTOPILOT on the EduFlow project, on Ubuntu. The user will NOT do any setup: you prepare the machine, then build everything.
Work without asking for approval unless a STOP condition below applies.

## 1. BOOTSTRAP (environment, before any phase)
1. Read AGENTS.md, PRODUCT.md, README.md, PROGRESS.md, ANTIGRAVITY_PROMPT.md and docs/*.md.
2. If PROGRESS.md already shows work done, RESUME from the first unchecked item (you may be a new conversation after a context reset) and only re-check the environment quickly.
3. Check tools: `docker --version`, `docker compose version`, `docker info` (must work WITHOUT sudo), `node -v` (>= 20), `make --version`, `git --version`, `python3 --version`, `curl --version`.
4. If something is missing, or Docker needs sudo / the docker group: run `bash scripts/setup-ubuntu.sh`.
   If it asks for a sudo password you cannot provide, or says to log out and in: STOP and tell me the ONE command to run in my own terminal (usually `bash scripts/setup-ubuntu.sh`) and what to do after (log out/in if told, then open a new conversation and paste the same one-line prompt).
5. Ports: the setup script reports busy ports (5432, 6379, 5672, 9000, 8080, 5173 ...). Do not kill processes or stop system services yourself. If a port is busy, STOP and tell me the exact command (for example `sudo systemctl stop postgresql redis-server`).
6. `make env`, then replace JWT_SECRET in .env with `openssl rand -hex 32`. Never commit .env.
7. If this folder is not a git repository: `git init` and commit the current state as "baseline".
8. Design skill: run `npx impeccable install --help` to find the non-interactive flags and the provider name for Google Antigravity, then install it for THIS PROJECT only (project scope) with the design hook if the flags allow it. Verify that `.agent/skills/impeccable` exists. Then run `npx impeccable telemetry off`. If the install fails, continue with the other phases and retry before Phase 3.
9. Tick "Bootstrap" in PROGRESS.md with the real versions you found.

## 2. LOOP: phases in this order: 0, 1, 2, 4, 3, 5, 6
Phase definitions = the fenced prompt under each "PHASE n" heading in ANTIGRAVITY_PROMPT.md. Execute them exactly, including their deliverables.
For each phase:
1. Write a plan of at most 10 lines under that phase in PROGRESS.md. You approve it yourself; it must respect the invariants in AGENTS.md.
2. Implement in small steps. Commit after each coherent step ("phase N: ...").
3. Run the phase gate (below). If it fails, fix the ROOT CAUSE and rerun. After 3 failed fix cycles on the same failure, STOP.
4. Record evidence in PROGRESS.md: commands run, real output excerpts, files changed. Tick the phase box. Commit "phase N done".

## 3. GATES
- Phase 0: `make up` -> every service "ok" in http://localhost:8080/health/all, and `make smoke` passes.
- Phases 1, 2, 4: `make test` and `make smoke` pass, plus that phase's own tests. Phase 2 also requires docs/fault-injection-results.md produced by a REAL run.
- Phase 3: `make design-check` clean (or documented ignores), screenshots saved, `make smoke` still passes.
- Phase 5: CI workflow file exists and the observability profile starts locally.
- Phase 6: docs/report-evidence/ complete.

## 4. STOP CONDITIONS (write the reason under "Needs human" in PROGRESS.md, then end your turn with the exact action I must take)
a) a command needs a sudo password or a log out/in (see Bootstrap);
b) the same failure survives 3 fix cycles;
c) a decision is needed that AGENTS.md, PRODUCT.md and the phase text do not cover (changing an invariant, dropping a feature, changing a contract that the report fixes);
d) you need a credential, an account or a paid service;
e) a command would act outside this folder, push to a remote, or install global software other than via scripts/setup-ubuntu.sh;
f) the Impeccable skill is still missing when you reach Phase 3.

## 5. NEVER
Fake or hand-edit test results; disable or weaken a failing test; break an AGENTS.md invariant; remove the outbox or idempotence "for simplicity"; commit .env or secrets.

## 6. WHEN ALL PHASES ARE DONE
Write FINAL_REPORT.md: what works (with evidence), what does not, every deviation between the implementation and chapters 1-3 of the report, and a 5-minute demo script (including the fault-injection steps). Update the README status section. Then stop.

## START NOW
First action: read the files listed in Bootstrap step 1, then print the checklist from PROGRESS.md with its current state, then begin Bootstrap.
