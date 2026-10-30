#!/usr/bin/env bash
# Guided fault injection (see docs/ report, table 3.5). Run the stack first: make up
set -uo pipefail
cd "$(dirname "$0")/.."
pause() { read -r -p ">> $1 (Enter to continue) " _; }
outbox() { docker compose exec -T "$1" sh -c "true" >/dev/null 2>&1; docker compose exec -T postgres psql -U "${POSTGRES_USER:-eduflow}" -d "$2" -c "SELECT status, count(*) FROM events_outbox GROUP BY status;"; }

echo "FT3/FT4 - risk-service down, then back"
docker compose stop risk-service
pause "Do scans / submissions now: they must still succeed. Check the queue grows below."
docker compose exec -T rabbitmq rabbitmqctl list_queues name messages
docker compose start risk-service
pause "Wait ~10 s, then verify the queue is empty (backlog consumed)."
docker compose exec -T rabbitmq rabbitmqctl list_queues name messages

echo "FT5 - RabbitMQ down during a write"
docker compose stop rabbitmq
pause "Create a group member / submit a TP now: the HTTP call must succeed (2xx)."
outbox postgres submission_db || true
docker compose start rabbitmq
pause "Wait ~15 s: PENDING rows must become SENT."
outbox postgres submission_db || true

echo "FT7 - Redis down"
docker compose stop redis
pause "Opening an attendance session must return 503; submissions and grades must keep working."
docker compose start redis

echo "FT8 - MinIO down"
docker compose stop minio
pause "Upload-url / submission confirm must return 503 (clean error); grades keep working."
docker compose start minio
echo "Record every observed result in the report table (column 'Résultat observé')."
