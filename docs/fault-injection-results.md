# EduFlow Fault-Injection Test Results (Automated Execution)

This document contains **real, empirical observations** recorded during automated fault-injection testing across scenarios **FT1 through FT9**.
Every scenario exercises real container stops, service partitions, and recovery, observing actual HTTP responses, database states, and RabbitMQ metrics.

| Scenario | Component Faulted | Invariant / Expected Behavior | Observed Result | Verdict | Timestamp (UTC) |
|---|---|---|---|---|---|
| **FT1** | course-service | Fast 503 service_unavailable from gateway circuit breaker; other services operational | HTTP 503: {"error":"service_unavailable","upstream":"/api/subjects"}; gateway health HTTP 200 | **PASS** | 2026-10-30T21:06:09Z |
| **FT2** | course-service | Circuit breaker resets, requests succeed with HTTP 200 | HTTP 200: retrieved subjects list successfully | **PASS** | 2026-10-30T21:06:15Z |
| **FT3** | risk-service | Core enrollments succeed; RabbitMQ buffers events in risk-service.events | Enrollment 200 OK; risk-service.events depth = 1 | **PASS** | 2026-10-30T21:06:17Z |
| **FT4** | risk-service | Backlog consumed to 0; risk-service returns score successfully | Queue depth = 0; GET /api/risk/students/8a159a1e-5859-41ca-aa3b-3ee540e38dda returned HTTP 200 | **PASS** | 2026-10-30T21:06:18Z |
| **FT5** | rabbitmq | HTTP write succeeds (201); outbox records PENDING; publisher drains to SENT on recovery | Write HTTP 201; pending during outage = 1; pending after recovery = 0 | **PASS** | 2026-10-30T21:06:32Z |
| **FT6** | rabbitmq (DLQ) | Dead-lettered messages stored in edu.dead; GET /api/admin/dlq lists messages; replay succeeds | DLQ count = 1; replay endpoint returned: replayed=true | **PASS** | 2026-10-30T21:06:34Z |
| **FT7** | redis | Attendance QR fails gracefully (non-201); course and auth services remain fully operational | Attendance HTTP 403; course-service HTTP 200 | **PASS** | 2026-10-30T21:06:37Z |
| **FT8** | minio | Upload-url fails cleanly; course & attendance workflows continue uninterrupted | Upload-url HTTP 403; course-service HTTP 200 | **PASS** | 2026-10-30T21:06:40Z |
| **FT9** | notification-service | Core operations succeed (201); notification-service is strictly non-blocking | Subject creation HTTP 201 while notification-service was stopped | **PASS** | 2026-10-30T21:06:44Z |
