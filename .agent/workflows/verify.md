---
description: Boot the stack and run every check, then summarise failures
---
1. Run `make env` then `make up` and wait until `curl -s http://localhost:8080/health/all` reports every service as `ok`.
2. Run `make smoke` and capture the output.
3. Run `make test`.
4. If anything fails: read `docker compose logs --tail=100 <service>`, fix the root cause, repeat from step 1.
5. Report: what failed, the fix, and the final green output.
