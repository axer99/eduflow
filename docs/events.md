# Event catalog (RabbitMQ exchange `edu.events`, type topic, durable)

Envelope: `{ "id": uuid, "type": "<routing key>", "occurredAt": ISO-8601, "version": 1, "data": { ... }, "trace"?: { "traceparent"?: string, "correlationId"?: string } }`
Delivery is **at-least-once**; every consumer is **idempotent** (`processed_events`, same transaction as the effect).
Producers write events to their local `events_outbox` table inside the business transaction.
Failed messages: 3 attempts, then dead-lettered to `edu.dlx` -> queue `edu.dead`.

| Routing key | Producer | Consumers | `data` |
|---|---|---|---|
| user.created | auth | notification | userId, email, fullName, role |
| subject.created | course | resource, attendance | subjectId, teacherId, name |
| roster.updated | course | resource, attendance, submission, notification, risk | subjectId, groupId, studentIds[] (full snapshot of that pair; empty array = unlinked) |
| resource.published | resource | notification, submission, risk | resourceId, subjectId, teacherId, kind (`course`/`td`/`tp`), title, deadline |
| course.announcement_created | course | notification | announcementId, subjectId, subjectName, teacherId, title, body |
| course.comment_created | course | notification | questionId, subjectId, subjectName, teacherId, authorId, authorName, authorRole, visibility (`public`/`private`), title |
| course.comment_replied | course | notification | questionId, subjectId, subjectName, teacherId, questionAuthorId, authorId, authorName, authorRole, visibility |
| deadline.reminder | resource (cron) | notification | resourceId, subjectId, title, deadline |
| attendance.recorded | attendance | risk | sessionId, subjectId, studentId, scannedAt |
| attendance.absent | attendance | notification, risk | sessionId, subjectId, studentId |
| attendance.excused | attendance | risk, notification | sessionId, subjectId, studentId, excusedAt |
| submission.created | submission | notification, grade, risk | submissionId, resourceId, subjectId, teacherId, studentId, version, isLate, coStudentIds[], receiptHash |
| grade.published | grade | notification, risk | submissionId, resourceId, studentId, value (0-20), average, rubric, sessionType |
| grade.appealed | grade | notification | appealId, submissionId, studentId, teacherId, reason |
| grade.appeal_resolved | grade | notification | appealId, submissionId, studentId, status, newGrade, reviewerNote |
| risk.high | risk | notification | studentId, score, level, reasons[], teacherIds[] |
| risk.intervention | risk | notification | interventionId, studentId, teacherId, subjectId, type, message |

Changing a payload = changing the contract: bump `version`, keep consumers backward compatible, update this file.

