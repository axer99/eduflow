# Event catalog (RabbitMQ exchange `edu.events`, type topic, durable)

Envelope: `{ "id": uuid, "type": "<routing key>", "occurredAt": ISO-8601, "version": 1, "data": { ... } }`
Delivery is **at-least-once**; every consumer is **idempotent** (`processed_events`, same transaction as the effect).
Producers write events to their local `events_outbox` table inside the business transaction.
Failed messages: 3 attempts, then dead-lettered to `edu.dlx` -> queue `edu.dead`.

| Routing key | Producer | Consumers | `data` |
|---|---|---|---|
| user.created | auth | notification | userId, email, fullName, role |
| subject.created | course | resource, attendance | subjectId, teacherId, name |
| roster.updated | course | resource, attendance, submission, notification, risk | subjectId, groupId, studentIds[] (full snapshot of that pair; empty array = unlinked) |
| resource.published | resource | notification, submission, risk | resourceId, subjectId, teacherId, kind (`course`/`tp`), title, deadline |
| deadline.reminder | resource (cron) | notification | resourceId, subjectId, title, deadline |
| attendance.recorded | attendance | risk | sessionId, subjectId, studentId, scannedAt |
| attendance.absent | attendance | notification, risk | sessionId, subjectId, studentId |
| submission.created | submission | notification, grade, risk | submissionId, resourceId, subjectId, teacherId, studentId, version, isLate |
| grade.published | grade | notification, risk | submissionId, resourceId, studentId, value (0-20), average |
| risk.high | risk | notification | studentId, score, level, reasons[], teacherIds[] |

Changing a payload = changing the contract: bump `version`, keep consumers backward compatible, update this file.
