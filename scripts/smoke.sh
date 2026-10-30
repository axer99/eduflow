#!/usr/bin/env bash
# End-to-end smoke test through the API gateway (no file upload needed).
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] && set -a && . ./.env && set +a
GW=${GATEWAY_URL:-http://localhost:8080}
J() { python3 -c "import sys,json;d=json.load(sys.stdin);print($1)"; }
call() { # method path token body
  curl -sS -o /tmp/eduflow.out -w '%{http_code}' -X "$1" "$GW$2" -H 'Content-Type: application/json' ${3:+-H "Authorization: Bearer $3"} ${4:+-d "$4"}; }
ok() { echo "  PASS $1"; }
fail() { echo "  FAIL $1 (got $2: $(cat /tmp/eduflow.out))"; exit 1; }
expect() { [ "$2" = "$3" ] && ok "$1" || fail "$1" "$2"; }

echo "== services"; curl -fsS "$GW/health/all" | python3 -m json.tool
SUF=$RANDOM
echo "== admin"
c=$(call POST /api/auth/login "" "{\"email\":\"${ADMIN_EMAIL:-admin@eduflow.local}\",\"password\":\"${ADMIN_PASSWORD:-ChangeMe123!}\"}"); expect "admin login" "$c" 200
ADMIN=$(J "d['token']" < /tmp/eduflow.out)
c=$(call POST /api/auth/users "$ADMIN" "{\"email\":\"t$SUF@x.tn\",\"password\":\"Passw0rd!\",\"fullName\":\"Prof $SUF\",\"role\":\"teacher\"}"); expect "create teacher" "$c" 201; TID=$(J "d['id']" < /tmp/eduflow.out)
c=$(call POST /api/auth/users "$ADMIN" "{\"email\":\"s$SUF@x.tn\",\"password\":\"Passw0rd!\",\"fullName\":\"Etudiant $SUF\",\"role\":\"student\"}"); expect "create student" "$c" 201; SID=$(J "d['id']" < /tmp/eduflow.out)
c=$(call POST /api/groups "$ADMIN" "{\"name\":\"G$SUF\"}"); expect "create group" "$c" 201; GID=$(J "d['id']" < /tmp/eduflow.out)
c=$(call POST /api/groups/$GID/members "$ADMIN" "{\"studentIds\":[\"$SID\"]}"); expect "add member" "$c" 204
c=$(call POST /api/subjects "$ADMIN" "{\"name\":\"Applications reparties $SUF\",\"teacherId\":\"$TID\"}"); expect "create subject" "$c" 201; SUBJ=$(J "d['id']" < /tmp/eduflow.out)
c=$(call POST /api/subjects/$SUBJ/groups "$ADMIN" "{\"groupId\":\"$GID\"}"); expect "link group" "$c" 204
echo "== waiting for roster.updated to propagate through RabbitMQ"; sleep 4
c=$(call POST /api/auth/login "" "{\"email\":\"t$SUF@x.tn\",\"password\":\"Passw0rd!\"}"); TEACH=$(J "d['token']" < /tmp/eduflow.out)
c=$(call POST /api/auth/login "" "{\"email\":\"s$SUF@x.tn\",\"password\":\"Passw0rd!\"}"); STUD=$(J "d['token']" < /tmp/eduflow.out)
echo "== attendance (QR + double scan)"
c=$(call POST /api/attendance/sessions "$TEACH" "{\"subjectId\":\"$SUBJ\"}"); expect "open session" "$c" 201; SESS=$(J "d['id']" < /tmp/eduflow.out)
c=$(call GET /api/attendance/sessions/$SESS/qr "$TEACH"); expect "get QR" "$c" 200; TOKEN=$(J "d['token']" < /tmp/eduflow.out)
c=$(call POST /api/attendance/scan "$STUD" "{\"sessionId\":\"$SESS\",\"token\":\"deadbeefdeadbeef\"}"); expect "wrong token -> 410" "$c" 410
c=$(call POST /api/attendance/scan "$STUD" "{\"sessionId\":\"$SESS\",\"token\":\"$TOKEN\"}"); expect "scan -> 200" "$c" 200
c=$(call POST /api/attendance/scan "$STUD" "{\"sessionId\":\"$SESS\",\"token\":\"$TOKEN\"}"); expect "double scan -> 409" "$c" 409
c=$(call POST /api/attendance/sessions/$SESS/close "$TEACH"); expect "close session" "$c" 200
echo "All smoke checks passed."
