# HTTP API (all calls go through the gateway, `http://localhost:8080`)

Auth: `Authorization: Bearer <jwt>` (HS256, 2 h). Only `POST /api/auth/login` is public. `GET /health`, `GET /health/all`, `GET /docs` need no token.
Headers: All requests accept and return `x-request-id` for distributed tracing. List endpoints support pagination via `?limit=50&page=1` and return pagination metadata in `X-Page`, `X-Limit` headers.
Errors: Consistent error response shape: `{ "error": "<error_code>", "details": [...] }`.
Documentation: Interactive Swagger UI available at `/docs` (OpenAPI 3.0 specifications in `docs/openapi/*.yaml`).

| Method | Path | Role | Notes |
|---|---|---|---|
| GET | /docs | public | Swagger UI interactive documentation |
| GET | /docs/openapi.yaml | public | OpenAPI 3.0 specification |
| POST | /api/auth/login | public | -> `{ token, user }` |
| GET | /api/auth/me | any | |
| POST / GET | /api/auth/users | admin (GET: admin, teacher) | create user / list (`?role=student`) |
| POST / GET | /api/subjects | admin, teacher / any (filtered by role) | |
| POST | /api/subjects/:id/groups | admin | link a group -> `roster.updated` |
| POST / GET | /api/groups | admin / admin, teacher | |
| POST | /api/groups/:id/members | admin | `{ studentIds[] }` |
| DELETE | /api/groups/:id/members/:studentId | admin | |
| POST | /api/resources/upload-url | teacher | `{ fileName, size }` -> `{ uploadUrl, fileKey }` (PUT the file to MinIO) |
| POST | /api/resources | teacher | confirm: `{ subjectId, kind, title, fileKey, fileName, deadline? }` |
| GET | /api/resources[?subjectId=] | any (filtered) | |
| GET | /api/resources/:id/download | enrolled student, owner teacher, admin | presigned GET |
| POST | /api/attendance/sessions | teacher | `{ subjectId }`; 409 if one is open, 503 if Redis down |
| GET | /api/attendance/sessions/active | teacher | `?subjectId=` returns open session for teacher |
| GET | /api/attendance/sessions/:id/qr | teacher | `{ token, expiresIn }` (shared token, TTL 30 s) |
| POST | /api/attendance/scan | student | `{ sessionId, token }`; 410 expired, 409 duplicate, 403 not enrolled |
| POST | /api/attendance/sessions/:id/close | teacher | marks absent + `attendance.absent` events |
| GET | /api/attendance/me | student | `{ records[], summary[{ subjectId, subjectName, totalSessions, presentCount, absentCount }], totalAbsences, totalSessions }` |
| POST | /api/submissions/upload-url | student | `{ resourceId, fileName, size }` |
| POST | /api/submissions | student | confirm: `{ resourceId, fileKey, fileName }` -> receipt `{ submissionId, version, status, submittedAt }` |
| GET | /api/submissions?resourceId= | teacher, admin | `{ submitted[], missing[] }` |
| GET | /api/submissions/mine | student | |
| GET | /api/submissions/:id/download[?version=] | owner, teacher, admin | |
| PUT | /api/grades/:submissionId | teacher (owner of the TP) | `{ value 0..20, comment? }` |
| GET | /api/grades/me | student | `{ grades[{ submission_id, resource_id, value, comment, tp_average, tp_count }], average, tpAverages }` |
| GET | /api/grades?resourceId= | teacher, admin | paginated list of grades for a TP |
| GET | /api/notifications, POST /api/notifications/:id/read | any | + Socket.IO `notification` event (`auth: { token }`) |
| GET | /api/risk/students/:id | staff or the student | `{ score, level, reasons }` |
| GET | /api/risk/groups/:id | teacher, admin | ranked list |
