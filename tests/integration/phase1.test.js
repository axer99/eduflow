const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');

const GW = process.env.GATEWAY_URL || 'http://localhost:8080';
const PG_PORT = process.env.POSTGRES_PORT || '5433';
const PG_USER = process.env.POSTGRES_USER || 'eduflow';
const PG_PASS = process.env.POSTGRES_PASSWORD || 'eduflow_dev_pwd';

const pgClient = (dbName) => new Client(`postgres://${PG_USER}:${PG_PASS}@localhost:${PG_PORT}/${dbName}`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function api(path, { method = 'GET', token, body, headers = {} } = {}) {
  const reqHeaders = {
    'Content-Type': 'application/json',
    ...headers,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
  const res = await fetch(`${GW}${path}`, {
    method,
    headers: reqHeaders,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  return { status: res.status, data, headers: res.headers };
}

describe('EduFlow Phase 1 Integration Tests', () => {
  const suf = Date.now().toString().slice(-6);
  let adminToken;
  let teacherA, teacherB, student1, student2;
  let subjectId, groupId;

  before(async () => {
    // 1. Admin login
    const loginRes = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@eduflow.local', password: 'ChangeMe123!' },
    });
    assert.equal(loginRes.status, 200, 'Admin login must succeed');
    adminToken = loginRes.data.token;

    // Create Teacher A & Teacher B
    const tA = await api('/api/auth/users', {
      method: 'POST',
      token: adminToken,
      body: { email: `prof_a_${suf}@eduflow.local`, password: 'Password123!', fullName: `Prof A ${suf}`, role: 'teacher' },
    });
    teacherA = { id: tA.data.id, email: `prof_a_${suf}@eduflow.local`, token: (await api('/api/auth/login', { method: 'POST', body: { email: `prof_a_${suf}@eduflow.local`, password: 'Password123!' } })).data.token };

    const tB = await api('/api/auth/users', {
      method: 'POST',
      token: adminToken,
      body: { email: `prof_b_${suf}@eduflow.local`, password: 'Password123!', fullName: `Prof B ${suf}`, role: 'teacher' },
    });
    teacherB = { id: tB.data.id, email: `prof_b_${suf}@eduflow.local`, token: (await api('/api/auth/login', { method: 'POST', body: { email: `prof_b_${suf}@eduflow.local`, password: 'Password123!' } })).data.token };

    // Create Student 1 (enrolled) & Student 2 (not enrolled)
    const s1 = await api('/api/auth/users', {
      method: 'POST',
      token: adminToken,
      body: { email: `stud_1_${suf}@eduflow.local`, password: 'Password123!', fullName: `Student 1 ${suf}`, role: 'student' },
    });
    student1 = { id: s1.data.id, token: (await api('/api/auth/login', { method: 'POST', body: { email: `stud_1_${suf}@eduflow.local`, password: 'Password123!' } })).data.token };

    const s2 = await api('/api/auth/users', {
      method: 'POST',
      token: adminToken,
      body: { email: `stud_2_${suf}@eduflow.local`, password: 'Password123!', fullName: `Student 2 ${suf}`, role: 'student' },
    });
    student2 = { id: s2.data.id, token: (await api('/api/auth/login', { method: 'POST', body: { email: `stud_2_${suf}@eduflow.local`, password: 'Password123!' } })).data.token };

    // Group with only Student 1
    const g = await api('/api/groups', { method: 'POST', token: adminToken, body: { name: `Group_${suf}` } });
    groupId = g.data.id;
    await api(`/api/groups/${groupId}/members`, { method: 'POST', token: adminToken, body: { studentIds: [student1.id] } });

    // Create Subject owned by Teacher A
    const subRes = await api('/api/subjects', {
      method: 'POST',
      token: adminToken,
      body: { name: `Distributed Systems ${suf}`, teacherId: teacherA.id },
    });
    subjectId = subRes.data.id;
    await api(`/api/subjects/${subjectId}/groups`, { method: 'POST', token: adminToken, body: { groupId } });

    // Wait for subject.created and roster.updated event propagation
    await sleep(3000);
  });

  test('Scenario 1: Login & x-request-id propagation', async () => {
    const customReqId = `test-req-${Date.now()}`;
    const res = await api('/api/auth/login', {
      method: 'POST',
      headers: { 'x-request-id': customReqId },
      body: { email: teacherA.email, password: 'Password123!' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-request-id'), customReqId, 'x-request-id header must be echoed');
    assert.ok(res.data.token, 'Token must be returned');

    // Bad password -> 401 with standard error shape
    const failRes = await api('/api/auth/login', {
      method: 'POST',
      body: { email: teacherA.email, password: 'WrongPassword!' },
    });
    assert.equal(failRes.status, 401);
    assert.equal(failRes.data.error, 'invalid_credentials');
  });

  test('Scenario 2: Teacher ownership checks on resources and attendance', async () => {
    // Teacher B tries to open an attendance session for Teacher A's subject -> 403
    const badSession = await api('/api/attendance/sessions', {
      method: 'POST',
      token: teacherB.token,
      body: { subjectId },
    });
    assert.equal(badSession.status, 403, 'Teacher B must be rejected from opening session for Subject A');
    assert.equal(badSession.data.error, 'not_subject_owner');

    // Teacher A opens attendance session -> 201
    const goodSession = await api('/api/attendance/sessions', {
      method: 'POST',
      token: teacherA.token,
      body: { subjectId },
    });
    assert.equal(goodSession.status, 201, 'Owner Teacher A can open attendance session');
    const sessionId = goodSession.data.id;

    // Teacher B tries to publish a resource for Subject S -> 403
    const badResource = await api('/api/resources', {
      method: 'POST',
      token: teacherB.token,
      body: {
        subjectId,
        kind: 'course',
        title: 'Unauthorized Course Notes',
        fileKey: `resources/${teacherB.id}/notes.pdf`,
        fileName: 'notes.pdf',
      },
    });
    assert.equal(badResource.status, 403, 'Teacher B must be rejected from publishing on Subject A');
    assert.equal(badResource.data.error, 'not_subject_owner');
  });

  test('Scenario 3: QR scan states (200, 410, 409, 403)', async () => {
    // Open session with Teacher A
    const sessRes = await api('/api/attendance/sessions', {
      method: 'POST',
      token: teacherA.token,
      body: { subjectId },
    });
    // If already open from previous test, fetch active session
    let sessionId;
    if (sessRes.status === 201) sessionId = sessRes.data.id;
    else {
      // close previous if any or use existing
      const db = pgClient('attendance_db');
      await db.connect();
      const r = await db.query("SELECT id FROM sessions WHERE subject_id = $1 AND status = 'open'", [subjectId]);
      sessionId = r.rows[0].id;
      await db.end();
    }

    // Get QR token
    const qrRes = await api(`/api/attendance/sessions/${sessionId}/qr`, { token: teacherA.token });
    assert.equal(qrRes.status, 200);
    const validToken = qrRes.data.token;

    // 403: Student 2 (not enrolled in Subject S) scans with valid token
    const notEnrolledRes = await api('/api/attendance/scan', {
      method: 'POST',
      token: student2.token,
      body: { sessionId, token: validToken },
    });
    assert.equal(notEnrolledRes.status, 403, 'Unenrolled student scan must return 403');
    assert.equal(notEnrolledRes.data.error, 'not_enrolled');

    // 410: Student 1 scans with expired / invalid token
    const expiredRes = await api('/api/attendance/scan', {
      method: 'POST',
      token: student1.token,
      body: { sessionId, token: '00000000000000000000000000000000' },
    });
    assert.equal(expiredRes.status, 410, 'Invalid QR token must return 410');
    assert.equal(expiredRes.data.error, 'qr_expired');

    // 200: Student 1 scans with valid token
    const scanOk = await api('/api/attendance/scan', {
      method: 'POST',
      token: student1.token,
      body: { sessionId, token: validToken },
    });
    assert.equal(scanOk.status, 200, 'Valid scan must return 200');
    assert.equal(scanOk.data.status, 'present');

    // 409: Student 1 scans again (double scan)
    const scanDup = await api('/api/attendance/scan', {
      method: 'POST',
      token: student1.token,
      body: { sessionId, token: validToken },
    });
    assert.equal(scanDup.status, 409, 'Double scan must return 409');
    assert.equal(scanDup.data.error, 'already_scanned');

    // Close session
    const closeRes = await api(`/api/attendance/sessions/${sessionId}/close`, { method: 'POST', token: teacherA.token });
    assert.equal(closeRes.status, 200);
  });

  test('Scenario 4: Submission late vs on-time & versioning', async () => {
    // Upload file to MinIO as teacher A
    const up = await api('/api/resources/upload-url', {
      method: 'POST',
      token: teacherA.token,
      body: { fileName: 'tp_phase1.pdf', size: 1024 },
    });
    assert.equal(up.status, 200);
    await fetch(up.data.uploadUrl, { method: 'PUT', body: 'mock tp content' });

    // TP1: On-time (deadline in 2 days)
    const deadlineFuture = new Date(Date.now() + 2 * 86400 * 1000).toISOString();
    const tpOnTime = await api('/api/resources', {
      method: 'POST',
      token: teacherA.token,
      body: {
        subjectId,
        kind: 'tp',
        title: `TP OnTime ${suf}`,
        fileKey: up.data.fileKey,
        fileName: 'tp_phase1.pdf',
        deadline: deadlineFuture,
      },
    });
    assert.equal(tpOnTime.status, 201);
    const tp1Id = tpOnTime.data.id;

    // TP2: Late (deadline in the past)
    const deadlinePast = new Date(Date.now() - 86400 * 1000).toISOString();
    const tpLate = await api('/api/resources', {
      method: 'POST',
      token: teacherA.token,
      body: {
        subjectId,
        kind: 'tp',
        title: `TP Late ${suf}`,
        fileKey: up.data.fileKey,
        fileName: 'tp_phase1.pdf',
        deadline: deadlinePast,
      },
    });
    assert.equal(tpLate.status, 201);
    const tp2Id = tpLate.data.id;

    await sleep(2500); // propagate resource.published

    // Student 1 submits TP1 (v1)
    const subUp1 = await api('/api/submissions/upload-url', {
      method: 'POST',
      token: student1.token,
      body: { resourceId: tp1Id, fileName: 'sol_v1.zip', size: 512 },
    });
    assert.equal(subUp1.status, 200);
    await fetch(subUp1.data.uploadUrl, { method: 'PUT', body: 'solution v1' });

    const submit1 = await api('/api/submissions', {
      method: 'POST',
      token: student1.token,
      body: { resourceId: tp1Id, fileKey: subUp1.data.fileKey, fileName: 'sol_v1.zip' },
    });
    assert.equal(submit1.status, 201);
    assert.equal(submit1.data.version, 1);
    assert.equal(submit1.data.status, 'ON_TIME');

    // Student 1 submits TP1 again (v2 increment)
    const subUp2 = await api('/api/submissions/upload-url', {
      method: 'POST',
      token: student1.token,
      body: { resourceId: tp1Id, fileName: 'sol_v2.zip', size: 512 },
    });
    await fetch(subUp2.data.uploadUrl, { method: 'PUT', body: 'solution v2' });

    const submit2 = await api('/api/submissions', {
      method: 'POST',
      token: student1.token,
      body: { resourceId: tp1Id, fileKey: subUp2.data.fileKey, fileName: 'sol_v2.zip' },
    });
    assert.equal(submit2.status, 201);
    assert.equal(submit2.data.version, 2, 'Version must be incremented to 2');
    assert.equal(submit2.data.status, 'ON_TIME');

    // Student 1 submits TP2 (late)
    const subUpLate = await api('/api/submissions/upload-url', {
      method: 'POST',
      token: student1.token,
      body: { resourceId: tp2Id, fileName: 'sol_late.zip', size: 512 },
    });
    await fetch(subUpLate.data.uploadUrl, { method: 'PUT', body: 'solution late' });

    const submitLate = await api('/api/submissions', {
      method: 'POST',
      token: student1.token,
      body: { resourceId: tp2Id, fileKey: subUpLate.data.fileKey, fileName: 'sol_late.zip' },
    });
    assert.equal(submitLate.status, 201);
    assert.equal(submitLate.data.status, 'LATE', 'Submission past deadline must be marked LATE');
  });

  test('Scenario 5: Grade publication and grade.published event', async () => {
    // Get submissions for TP1
    const db = pgClient('submission_db');
    await db.connect();
    const subRow = (await db.query('SELECT id FROM submissions WHERE student_id = $1 LIMIT 1', [student1.id])).rows[0];
    await db.end();
    assert.ok(subRow, 'Submission row must exist in submission_db');

    await sleep(2000); // propagate submission.created to grade-service

    // Teacher grades submission
    const gradeRes = await api(`/api/grades/${subRow.id}`, {
      method: 'PUT',
      token: teacherA.token,
      body: { value: 16.5, comment: 'Well structured and tested' },
    });
    assert.equal(gradeRes.status, 200);
    assert.equal(gradeRes.data.value, 16.5);

    // Student checks grades
    const myGrades = await api('/api/grades/me', { token: student1.token });
    assert.equal(myGrades.status, 200);
    const g = myGrades.data.grades.find((x) => x.submission_id === subRow.id);
    assert.ok(g, 'Grade must appear in student grades');
    assert.equal(Number(g.value), 16.5);
    assert.ok(g.tp_average !== undefined, 'Grade must include tp_average');
    assert.ok(myGrades.data.tpAverages, 'Must return tpAverages map');

    // Student checks attendance breakdown
    const myAtt = await api('/api/attendance/me', { token: student1.token });
    assert.equal(myAtt.status, 200);
    assert.ok(Array.isArray(myAtt.data.records), 'Attendance records must be an array');
    assert.ok(Array.isArray(myAtt.data.summary), 'Attendance summary by course must be an array');
    assert.ok(typeof myAtt.data.totalAbsences === 'number', 'totalAbsences must be a number');
    assert.ok(typeof myAtt.data.totalSessions === 'number', 'totalSessions must be a number');
  });

  test('Scenario 6: Outbox row becomes SENT & Idempotent consumer', async () => {
    // Verify outbox row status in course_db
    const cDb = pgClient('course_db');
    await cDb.connect();
    const outboxRows = await cDb.query("SELECT status, count(*) FROM events_outbox GROUP BY status");
    assert.ok(outboxRows.rowCount > 0, 'Outbox rows must exist');
    const sentRow = outboxRows.rows.find((r) => r.status === 'SENT');
    assert.ok(sentRow && Number(sentRow.count) > 0, 'Outbox must contain SENT rows');
    await cDb.end();

    // Idempotence test on processed_events in resource_db
    const rDb = pgClient('resource_db');
    await rDb.connect();
    const testEventId = '00000000-0000-0000-0000-' + Date.now().toString().slice(-12);
    // Insert once
    const firstInsert = await rDb.query('INSERT INTO processed_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING', [testEventId]);
    assert.equal(firstInsert.rowCount, 1, 'First insert must succeed');
    // Insert duplicate
    const secondInsert = await rDb.query('INSERT INTO processed_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING', [testEventId]);
    assert.equal(secondInsert.rowCount, 0, 'Duplicate insert must produce rowCount 0 (idempotent ignore)');
    await rDb.end();
  });

  test('Scenario 7: List endpoints pagination and headers', async () => {
    const res = await api('/api/subjects?limit=2&page=1', { token: adminToken });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-limit'), '2', 'X-Limit header must be 2');
    assert.equal(res.headers.get('x-page'), '1', 'X-Page header must be 1');
    assert.ok(Array.isArray(res.data), 'Result must be an array');
    assert.ok(res.data.length <= 2, 'Result length must respect limit');
  });

  test('Scenario 8: Swagger UI & OpenAPI specs at gateway', async () => {
    const docsRes = await fetch(`${GW}/docs`);
    assert.equal(docsRes.status, 200);
    const html = await docsRes.text();
    assert.ok(html.includes('SwaggerUIBundle'), 'Swagger UI bundle must be present in /docs');

    const openapiRes = await fetch(`${GW}/docs/openapi.yaml`);
    assert.equal(openapiRes.status, 200);
    const yaml = await openapiRes.text();
    assert.ok(yaml.includes('openapi: 3.0.3'), 'OpenAPI YAML must be served');
  });
});
