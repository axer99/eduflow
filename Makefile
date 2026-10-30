.PHONY: env up down logs ps smoke test fault design-install design-check clean
env:      ## create .env from the template (once)
	@test -f .env || cp .env.example .env && echo ".env ready"
up: env    ## build and start everything
	docker compose up --build -d
	@echo "Frontend http://localhost:5173 | Gateway http://localhost:8080/health/all | RabbitMQ http://localhost:15672 | MinIO http://localhost:9001 | Mail http://localhost:8025"
down:
	docker compose down
logs:
	docker compose logs -f --tail=100
ps:
	docker compose ps
smoke:     ## end-to-end smoke test through the gateway
	bash scripts/smoke.sh
test:      ## unit and integration tests
	cd shared/node-common && npm install --silent && npm test
	cd risk-service && python3 -m pytest -q tests
	@curl -fsS http://localhost:8080/health >/dev/null 2>&1 && NODE_PATH=shared/node-common/node_modules node --test tests/integration/*.test.js || echo "(stack not running: integration tests skipped)"
fault:     ## guided fault-injection scenarios (FT3, FT5, FT7, FT8)
	bash scripts/fault-tests.sh
fault-auto: ## automated fault injection suite across FT1-FT9, writing real observations
	bash scripts/fault-auto.sh
design-install: ## install the Impeccable design skill for your coding tool (pick Google Antigravity, accept the hook)
	npx impeccable install
design-check:   ## deterministic design-slop scan (no LLM): source files, then the rendered page if the stack is up
	npx impeccable detect frontend/src
	@curl -fsS http://localhost:5173 >/dev/null 2>&1 && npx impeccable detect http://localhost:5173 || echo "(stack not running: rendered-page rules such as contrast were skipped)"
clean:     ## remove containers AND volumes (data is lost)
	docker compose down -v
