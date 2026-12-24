const { test, describe, before } = require('node:test');
const assert = require('node:assert/strict');

const GW = process.env.GATEWAY_URL || 'http://localhost:8080';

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

describe('EduFlow Phase 3, 4 & 5 LMD Integration Tests', () => {
  const suf = Date.now().toString().slice(-6);
  let adminToken;
  let teacherToken, teacherId;
  let studentToken, studentId;
  let subjectId;

  before(async () => {
    // 1. Login as Admin
    const adminLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@eduflow.local', password: 'ChangeMe123!' },
    });
    assert.equal(adminLogin.status, 200, 'Admin login failed');
    adminToken = adminLogin.data.token;

    // 2. Create fresh test teacher & student
    const tCreate = await api('/api/auth/users', {
      method: 'POST',
      token: adminToken,
      body: { email: `prof_lmd_${suf}@test.tn`, password: 'Passw0rd!', fullName: `Prof LMD ${suf}`, role: 'teacher' },
    });
    assert.equal(tCreate.status, 201);
    teacherId = tCreate.data.id;

    const sCreate = await api('/api/auth/users', {
      method: 'POST',
      token: adminToken,
      body: { email: `etud_lmd_${suf}@test.tn`, password: 'Passw0rd!', fullName: `Etud LMD ${suf}`, role: 'student' },
    });
    assert.equal(sCreate.status, 201);
    studentId = sCreate.data.id;

    // Login as teacher & student
    const tLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: `prof_lmd_${suf}@test.tn`, password: 'Passw0rd!' },
    });
    assert.equal(tLogin.status, 200);
    teacherToken = tLogin.data.token;

    const sLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: `etud_lmd_${suf}@test.tn`, password: 'Passw0rd!' },
    });
    assert.equal(sLogin.status, 200);
    studentToken = sLogin.data.token;

    // Create subject and link student group
    const grp = await api('/api/groups', {
      method: 'POST',
      token: adminToken,
      body: { name: `Groupe LMD ${suf}` },
    });
    await api(`/api/groups/${grp.data.id}/members`, {
      method: 'POST',
      token: adminToken,
      body: { studentIds: [studentId] },
    });

    const subj = await api('/api/subjects', {
      method: 'POST',
      token: adminToken,
      body: { name: `Systèmes LMD ${suf}`, teacherId },
    });
    subjectId = subj.data.id;

    await api(`/api/subjects/${subjectId}/groups`, {
      method: 'POST',
      token: adminToken,
      body: { groupId: grp.data.id },
    });

    // Wait for roster propagation
    await new Promise((r) => setTimeout(r, 2000));
  });

  test('1. Dynamic Risk Engine Config CRUD', async () => {
    const getRes = await api('/api/risk/config', { token: adminToken });
    assert.equal(getRes.status, 200);

    const updateRes = await api('/api/risk/config', {
      method: 'PUT',
      token: adminToken,
      body: {
        max_unexcused_absences: 4,
        min_passing_grade: 10.0,
      },
    });
    assert.equal(updateRes.status, 200);
    assert.ok(updateRes.data.message === 'config_updated' || updateRes.data.status === 'ok');

    const verifyRes = await api('/api/risk/config', { token: adminToken });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.data.max_unexcused_absences?.value, 4);
  });

  test('2. Actionable Risk Insights endpoint', async () => {
    const riskRes = await api(`/api/risk/students/${studentId}`, { token: studentToken });
    assert.equal(riskRes.status, 200);
    assert.ok(riskRes.data.actionable_insights, 'actionable_insights must be present');
    assert.ok(riskRes.data.actionable_insights.remaining_absences_before_elimination !== undefined);
    assert.ok(riskRes.data.actionable_insights.recommendation_fr, 'recommendation_fr must be present');
  });

  test('3. Course Timetable & RFC 5545 iCalendar Export', async () => {
    const ttRes = await api('/api/courses/timetable', { token: studentToken });
    assert.equal(ttRes.status, 200);
    assert.ok(Array.isArray(ttRes.data));

    // iCal export endpoint
    const icsRes = await fetch(`${GW}/api/courses/timetable.ics`);
    assert.equal(icsRes.status, 200);
    const icsText = await icsRes.text();
    assert.ok(icsText.includes('BEGIN:VCALENDAR'), 'iCal must contain BEGIN:VCALENDAR');
    assert.ok(icsText.includes('END:VCALENDAR'), 'iCal must contain END:VCALENDAR');
  });

  test('4. Course Q&A Forum Workflow', async () => {
    // Post question
    const qRes = await api(`/api/courses/${subjectId}/forum`, {
      method: 'POST',
      token: studentToken,
      body: {
        title: 'Question de test intégration LMD',
        content: 'Comment fonctionne la sérialisation des événements RabbitMQ ?',
      },
    });
    assert.equal(qRes.status, 201);
    assert.ok(qRes.data.id);
    const questionId = qRes.data.id;

    // Post answer
    const ansRes = await api(`/api/courses/${subjectId}/forum/${questionId}/answers`, {
      method: 'POST',
      token: teacherToken,
      body: {
        content: 'Les événements sont persistés dans events_outbox en JSON et diffusés de manière transactionnelle.',
      },
    });
    assert.equal(ansRes.status, 201);

    // List questions and verify answers are populated
    const listRes = await api(`/api/courses/${subjectId}/forum`, { token: studentToken });
    assert.equal(listRes.status, 200);
    const found = listRes.data.find((q) => q.id === questionId);
    assert.ok(found, 'Created question must appear in forum list');
    assert.ok(found.answers && found.answers.length > 0, 'Question must have answer attached');
  });

  test('5. 1-Click Pedagogical Intervention', async () => {
    const intRes = await api('/api/risk/intervene', {
      method: 'POST',
      token: teacherToken,
      body: {
        studentId,
        subjectId,
        type: 'WARNING',
        message: 'Avertissement officiel pour retard aux travaux pratiques.',
      },
    });
    assert.equal(intRes.status, 201);
    assert.ok(intRes.data.id);
  });

  test('6. Official PV de Délibération Generation', async () => {
    const pvRes = await api(`/api/grades/pv?subjectId=${subjectId}`, { token: teacherToken });
    assert.equal(pvRes.status, 200);
    assert.ok(pvRes.data.students && Array.isArray(pvRes.data.students));
    assert.ok(pvRes.data.subjectId || pvRes.data.subject);
  });

  test('7. Immutable Audit Trail Inspection', async () => {
    const auditRes = await api('/api/admin/audit-logs', { token: adminToken });
    assert.equal(auditRes.status, 200);
    assert.ok(Array.isArray(auditRes.data));
    assert.ok(auditRes.data.length > 0, 'Audit logs must record system mutations');
  });

  test('8. Idempotency-Key Header Support', async () => {
    const idempotencyKey = `test-key-${Date.now()}`;
    const firstCall = await api('/api/grades/rules/' + subjectId, {
      method: 'PUT',
      token: teacherToken,
      headers: { 'Idempotency-Key': idempotencyKey },
      body: {
        tp_weight: 0.2,
        ds_weight: 0.2,
        exam_weight: 0.6,
        coefficient: 2.0,
        credits: 4,
      },
    });
    assert.equal(firstCall.status, 200);

    // Second call with same idempotency key must return same cached status
    const secondCall = await api('/api/grades/rules/' + subjectId, {
      method: 'PUT',
      token: teacherToken,
      headers: { 'Idempotency-Key': idempotencyKey },
      body: {
        tp_weight: 0.2,
        ds_weight: 0.2,
        exam_weight: 0.6,
        coefficient: 2.0,
        credits: 4,
      },
    });
    assert.equal(secondCall.status, 200);
    assert.equal(secondCall.headers.get('x-cache'), 'IDEMPOTENT');
  });
});
