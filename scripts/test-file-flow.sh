#!/usr/bin/env bash
# End-to-end test of the complete file upload, TP submission, grading and notification flow.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] && set -a && . ./.env && set +a
GW=${GATEWAY_URL:-http://localhost:8080}
J() { python3 -c "import sys,json;d=json.load(sys.stdin);print($1)"; }
call() {
  curl -sS -o /tmp/eduflow_file.out -w '%{http_code}' -X "$1" "$GW$2" \
    -H 'Content-Type: application/json' ${3:+-H "Authorization: Bearer $3"} ${4:+-d "$4"}
}
ok() { echo "  PASS $1"; }
fail() { echo "  FAIL $1 (got $2: $(cat /tmp/eduflow_file.out))"; exit 1; }
expect() { [ "$2" = "$3" ] && ok "$1" || fail "$1" "$2"; }

echo "=== 1. Setup users, group, and subject ==="
SUF=$RANDOM
c=$(call POST /api/auth/login "" "{\"email\":\"${ADMIN_EMAIL:-admin@eduflow.local}\",\"password\":\"${ADMIN_PASSWORD:-ChangeMe123!}\"}")
expect "admin login" "$c" 200
ADMIN=$(J "d['token']" < /tmp/eduflow_file.out)

c=$(call POST /api/auth/users "$ADMIN" "{\"email\":\"teacher$SUF@test.tn\",\"password\":\"Teacher123!\",\"fullName\":\"Prof $SUF\",\"role\":\"teacher\"}")
expect "create teacher" "$c" 201
TID=$(J "d['id']" < /tmp/eduflow_file.out)

c=$(call POST /api/auth/users "$ADMIN" "{\"email\":\"student$SUF@test.tn\",\"password\":\"Student123!\",\"fullName\":\"Student $SUF\",\"role\":\"student\"}")
expect "create student" "$c" 201
SID=$(J "d['id']" < /tmp/eduflow_file.out)

c=$(call POST /api/groups "$ADMIN" "{\"name\":\"Group $SUF\"}")
expect "create group" "$c" 201
GID=$(J "d['id']" < /tmp/eduflow_file.out)

c=$(call POST /api/groups/$GID/members "$ADMIN" "{\"studentIds\":[\"$SID\"]}")
expect "add member to group" "$c" 204

c=$(call POST /api/subjects "$ADMIN" "{\"name\":\"Subject $SUF\",\"teacherId\":\"$TID\"}")
expect "create subject" "$c" 201
SUBJ=$(J "d['id']" < /tmp/eduflow_file.out)

c=$(call POST /api/subjects/$SUBJ/groups "$ADMIN" "{\"groupId\":\"$GID\"}")
expect "link group to subject" "$c" 204

echo "Waiting for roster.updated event propagation..."
sleep 3

c=$(call POST /api/auth/login "" "{\"email\":\"teacher$SUF@test.tn\",\"password\":\"Teacher123!\"}")
expect "teacher login" "$c" 200
TEACHER_TOKEN=$(J "d['token']" < /tmp/eduflow_file.out)

c=$(call POST /api/auth/login "" "{\"email\":\"student$SUF@test.tn\",\"password\":\"Student123!\"}")
expect "student login" "$c" 200
STUDENT_TOKEN=$(J "d['token']" < /tmp/eduflow_file.out)

echo "=== 2. Teacher publishes TP with MinIO ==="
# Request presigned upload URL
c=$(call POST /api/resources/upload-url "$TEACHER_TOKEN" '{"fileName":"tp1_instructions.pdf","size":1024}')
expect "teacher get upload URL" "$c" 200
UPLOAD_URL=$(J "d['uploadUrl']" < /tmp/eduflow_file.out)
FILE_KEY=$(J "d['fileKey']" < /tmp/eduflow_file.out)

# PUT to MinIO
PUT_CODE=$(curl -s -o /dev/null -w '%{http_code}' -X PUT -H 'Content-Type: application/octet-stream' --data-binary 'Mock TP Instructions Content' "$UPLOAD_URL")
expect "PUT file to MinIO" "$PUT_CODE" 200

# Teacher confirms resource publication
DEADLINE=$(python3 -c "from datetime import datetime, timezone, timedelta; print((datetime.now(timezone.utc) + timedelta(days=2)).strftime('%Y-%m-%dT%H:%M:%SZ'))")
c=$(call POST /api/resources "$TEACHER_TOKEN" "{\"subjectId\":\"$SUBJ\",\"kind\":\"tp\",\"title\":\"TP 1 Distributed\",\"fileKey\":\"$FILE_KEY\",\"fileName\":\"tp1_instructions.pdf\",\"deadline\":\"$DEADLINE\"}")
expect "confirm resource publication" "$c" 201
RESOURCE_ID=$(J "d['id']" < /tmp/eduflow_file.out)

echo "Waiting for resource.published event propagation..."
sleep 3

echo "=== 3. Student views resource and downloads ==="
c=$(call GET "/api/resources?subjectId=$SUBJ" "$STUDENT_TOKEN")
expect "student lists resources" "$c" 200
COUNT=$(J "len([r for r in d if r['id'] == '$RESOURCE_ID'])" < /tmp/eduflow_file.out)
[ "$COUNT" -eq 1 ] && ok "student sees the published TP" || fail "TP visible to student" "$COUNT"

c=$(call GET "/api/resources/$RESOURCE_ID/download" "$STUDENT_TOKEN")
expect "student gets presigned download URL" "$c" 200
DOWNLOAD_URL=$(J "d['url']" < /tmp/eduflow_file.out)
DOWNLOAD_CODE=$(curl -s -o /dev/null -w '%{http_code}' "$DOWNLOAD_URL")
expect "download content from MinIO" "$DOWNLOAD_CODE" 200

echo "=== 4. Student submits TP ==="
c=$(call POST /api/submissions/upload-url "$STUDENT_TOKEN" "{\"resourceId\":\"$RESOURCE_ID\",\"fileName\":\"tp1_solution.zip\",\"size\":2048}")
expect "student get submission upload URL" "$c" 200
SUB_UPLOAD_URL=$(J "d['uploadUrl']" < /tmp/eduflow_file.out)
SUB_FILE_KEY=$(J "d['fileKey']" < /tmp/eduflow_file.out)

SUB_PUT_CODE=$(curl -s -o /dev/null -w '%{http_code}' -X PUT -H 'Content-Type: application/octet-stream' --data-binary 'Mock Solution Content' "$SUB_UPLOAD_URL")
expect "PUT submission to MinIO" "$SUB_PUT_CODE" 200

c=$(call POST /api/submissions "$STUDENT_TOKEN" "{\"resourceId\":\"$RESOURCE_ID\",\"fileKey\":\"$SUB_FILE_KEY\",\"fileName\":\"tp1_solution.zip\"}")
expect "confirm submission" "$c" 201
SUBMISSION_ID=$(J "d['submissionId']" < /tmp/eduflow_file.out)
VERSION=$(J "d['version']" < /tmp/eduflow_file.out)
[ "$VERSION" -eq 1 ] && ok "submission version is 1" || fail "submission version" "$VERSION"

echo "Waiting for submission.created event propagation..."
sleep 3

echo "=== 5. Teacher lists submissions and grades ==="
c=$(call GET "/api/submissions?resourceId=$RESOURCE_ID" "$TEACHER_TOKEN")
expect "teacher lists submissions" "$c" 200
SUB_FOUND=$(J "len([s for s in d.get('submitted', []) if s['id'] == '$SUBMISSION_ID'])" < /tmp/eduflow_file.out)
[ "$SUB_FOUND" -eq 1 ] && ok "teacher sees student submission" || fail "submission in list" "$SUB_FOUND"

c=$(call PUT "/api/grades/$SUBMISSION_ID" "$TEACHER_TOKEN" '{"value":17.5,"comment":"Excellent travail"}')
expect "teacher grades submission" "$c" 200
GRADE_VALUE=$(J "d['value']" < /tmp/eduflow_file.out)
[ "$GRADE_VALUE" = "17.5" ] && ok "grade value is 17.5" || fail "grade value" "$GRADE_VALUE"

echo "Waiting for grade.published event propagation..."
sleep 3

echo "=== 6. Student views grade and notification ==="
c=$(call GET "/api/grades/me" "$STUDENT_TOKEN")
expect "student gets grades" "$c" 200

c=$(call GET "/api/notifications" "$STUDENT_TOKEN")
expect "student gets notifications" "$c" 200
NOTIF_COUNT=$(J "len([n for n in d if n['type'] in ('resource.published', 'grade.published')])" < /tmp/eduflow_file.out)
[ "$NOTIF_COUNT" -ge 2 ] && ok "student received resource and grade notifications ($NOTIF_COUNT found)" || fail "student notifications" "$NOTIF_COUNT"

echo "=== ALL FILE FLOW CHECKS PASSED SUCCESSFULLY ==="
