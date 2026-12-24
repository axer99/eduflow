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
| POST | /api/resources | teacher | confirm: `{ subjectId, kind ('course'|'td'|'tp'), title, fileKey, fileName, deadline? }` |
| GET | /api/resources[?subjectId=] | any (filtered) | |
| GET | /api/resources/:id/download[?inline=1] | enrolled student, owner teacher, admin | presigned GET (`inline=1` sets inline disposition for PDF preview) |
| POST | /api/attendance/sessions | teacher | `{ subjectId }`; 409 if one is open, 503 if Redis down |
| GET | /api/attendance/sessions/active | teacher | `?subjectId=` returns open session for teacher |
| GET | /api/attendance/sessions/:id/qr | teacher | `{ token, expiresIn }` (shared token, TTL 15 s) |
| POST | /api/attendance/scan | student | `{ sessionId, token }`; 410 expired, 409 duplicate, 403 not enrolled |
| POST | /api/attendance/sessions/:id/close | teacher | marks absent + `attendance.absent` events |
| GET | /api/attendance/me | student | `{ records[], summary[{ subjectId, subjectName, totalSessions, presentCount, absentCount }], totalAbsences, totalSessions }` |
| POST | /api/submissions/upload-url | student | `{ resourceId, fileName, size }` |
| POST | /api/submissions | student | confirm: `{ resourceId, fileKey, fileName }` -> receipt `{ submissionId, version, status, submittedAt }` |
| GET | /api/submissions?resourceId= | teacher, admin | `{ submitted[], missing[] }` |
| GET | /api/submissions/mine | student | |
| GET | /api/submissions/:id/download[?version=] | owner, teacher, admin | |
| PUT | /api/attendance/sessions/:id/override | teacher, admin | Manual attendance override `{ studentId, status: 'present'|'absent'|'excused' }` |
| POST | /api/attendance/justifications | student | Submit absence justification `{ sessionId, reason, certificateUrl }` |
| GET | /api/attendance/justifications[?subjectId=] | any | List submitted justifications |
| PUT | /api/attendance/justifications/:id | teacher, admin | Review justification `{ status: 'APPROVED'|'REJECTED' }` -> `attendance.excused` |
| GET | /api/attendance/sessions/:id/roster | teacher, admin | Live session roster with attendance status |
| POST | /api/submissions | student | Confirm: `{ resourceId, fileKey, fileName, coStudentIds? }` -> receipt with SHA-256 hash |
| GET | /api/submissions/:id/receipt | student, teacher, admin | Cryptographic proof receipt (SHA-256, version, timestamp) |
| GET | /api/submissions/similarity?resourceId= | teacher, admin | Plagiarism / Jaccard similarity detector matrix |
| GET | /api/submissions/batch?resourceId= | teacher, admin | Batch download all submissions for a TP |
| GET/POST | /api/submissions/:id/comments | student, teacher, admin | Feedback thread on submission |
| PUT | /api/grades/:submissionId | teacher | Supports rubrics, sessionType ('PRINCIPALE'|'RATTRAPAGE'), propagates to binôme |
| POST | /api/grades/bulk | teacher | Bulk grading `{ grades: [...] }` |
| POST | /api/grades/import | teacher, admin | CSV grades import `{ subjectId, records: [...] }` |
| GET | /api/grades/export?subjectId= | teacher, admin | CSV export of subject grades |
| POST | /api/grades/appeals | student | Grade review appeal `{ submissionId, reason }` |
| GET | /api/grades/appeals[?subjectId=] | any | List grade appeals |
| PUT | /api/grades/appeals/:id | teacher, admin | Resolve appeal `{ status: 'ACCEPTED'|'REJECTED', reviewerNote?, newGrade? }` |
| GET/PUT | /api/grades/rules/:subjectId | teacher, admin | Course LMD evaluation weights, coefficient, credits |
| POST | /api/grades/evaluations | teacher, admin | Enter DS, Exam marks `{ subjectId, studentId, evaluationType, score }` |
| GET | /api/grades/pv?subjectId= | teacher, admin | Official PV de Délibération sheet with MAX(principale, rattrapage) |
| GET | /api/grades/transcripts/:studentId | student, teacher, admin | Official student grade transcript |
| GET/POST | /api/academic-years | admin | Academic years hierarchy |
| PUT | /api/academic-years/:id/rollover | admin | Archive & rollover academic year |
| GET/POST | /api/semesters | admin | Semesters (S1/S2) |
| GET/POST | /api/tracks | admin | Tracks / Filières (L3-DSI, etc.) |
| GET/POST | /api/courses/timetable | any | Weekly room/lab schedule |
| GET | /api/courses/timetable.ics | public | RFC 5545 iCalendar file export |
| GET/POST | /api/courses/:subjectId/announcements | teacher, admin (POST); any (GET) | Course announcements (emits `course.announcement_created`) |
| GET/POST | /api/courses/:subjectId/forum | any | Course Q&A (`visibility?: 'public'|'private'`; private visible only to author & teacher) |
| POST | /api/courses/:subjectId/forum/:questionId/answers | any | Post answer to forum question (emits `course.comment_replied`) |
| PUT | /api/auth/password | any authenticated | Local password change |
| GET/DELETE | /api/auth/sessions | any authenticated | View/revoke active login sessions |
| POST | /api/auth/users/bulk-import | admin | Bulk CSV account provisioning |
| GET | /api/admin/audit-logs | admin | Immutable audit log inspector |
| GET/PUT | /api/risk/config | admin | Dynamic risk engine thresholds |
| POST | /api/risk/intervene | teacher, admin | 1-click warning / convocation to student |
| GET | /api/risk/students/:id | staff or student | `{ score, level, reasons, actionable_insights }` |
| GET | /api/risk/groups/:id | teacher, admin | ranked list |

