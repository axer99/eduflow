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

describe('EduFlow Phase 2 Resilience & Admin Tests', () => {
  let adminToken;
  let teacherToken;
  let studentToken;

  before(async () => {
    // 1. Admin login
    const adminLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@eduflow.local', password: 'ChangeMe123!' },
    });
    assert.equal(adminLogin.status, 200, 'Admin login must succeed');
    adminToken = adminLogin.data.token;

    // 2. Create teacher & student for permission tests
    const suf = Date.now().toString().slice(-5);
    await api('/api/auth/users', {
      method: 'POST',
      token: adminToken,
      body: { email: `t_res_${suf}@eduflow.local`, password: 'Password123!', fullName: `T Res ${suf}`, role: 'teacher' },
    });
    teacherToken = (await api('/api/auth/login', {
      method: 'POST',
      body: { email: `t_res_${suf}@eduflow.local`, password: 'Password123!' },
    })).data.token;

    await api('/api/auth/users', {
      method: 'POST',
      token: adminToken,
      body: { email: `s_res_${suf}@eduflow.local`, password: 'Password123!', fullName: `S Res ${suf}`, role: 'student' },
    });
    studentToken = (await api('/api/auth/login', {
      method: 'POST',
      body: { email: `s_res_${suf}@eduflow.local`, password: 'Password123!' },
    })).data.token;
  });

  test('Admin endpoints require admin role (401 unauthenticated, 403 student/teacher)', async () => {
    // Unauthenticated
    const noAuth = await api('/api/admin/queues');
    assert.equal(noAuth.status, 401, 'Unauthenticated request must return 401');

    // Student
    const studentRes = await api('/api/admin/queues', { token: studentToken });
    assert.equal(studentRes.status, 403, 'Student request must return 403');
    assert.equal(studentRes.data.error, 'forbidden');

    // Teacher
    const teacherRes = await api('/api/admin/dlq', { token: teacherToken });
    assert.equal(teacherRes.status, 403, 'Teacher request must return 403');
    assert.equal(teacherRes.data.error, 'forbidden');
  });

  test('GET /api/admin/queues returns queue topology including retry queues & DLQ', async () => {
    const res = await api('/api/admin/queues', { token: adminToken });
    assert.equal(res.status, 200);
    assert(Array.isArray(res.data.queues), 'queues must be an array');
    assert(res.data.queues.length >= 7, 'must have at least base queues');

    const queueNames = res.data.queues.map((q) => q.name);
    assert(queueNames.includes('edu.dead'), 'must include edu.dead DLQ');
    assert(queueNames.some((q) => q.includes('retry.5s')), 'must include retry.5s queues');
    assert(queueNames.some((q) => q.includes('retry.30s')), 'must include retry.30s queues');
    assert(queueNames.some((q) => q.includes('retry.2m')), 'must include retry.2m queues');
  });

  test('GET /api/admin/outbox aggregates outbox stats from all 8 services', async () => {
    const res = await api('/api/admin/outbox', { token: adminToken });
    assert.equal(res.status, 200);
    assert(Array.isArray(res.data.services), 'services must be an array');
    assert.equal(res.data.services.length, 8, 'must aggregate across all 8 services');

    for (const s of res.data.services) {
      assert.equal(s.status, 'ok', `service ${s.service} outbox status must be ok`);
      assert(Array.isArray(s.stats), `service ${s.service} stats must be an array`);
    }
  });

  test('GET /api/admin/dlq returns dead-letter queue contents', async () => {
    const res = await api('/api/admin/dlq', { token: adminToken });
    assert.equal(res.status, 200);
    assert.equal(res.data.queue, 'edu.dead');
    assert.equal(typeof res.data.count, 'number');
    assert(Array.isArray(res.data.messages));
  });

  test('POST /api/admin/dlq/:id/replay returns 404 for nonexistent message', async () => {
    const fakeId = '00000000-0000-0000-0000-000000000000';
    const res = await api(`/api/admin/dlq/${fakeId}/replay`, { method: 'POST', token: adminToken });
    assert.equal(res.status, 404);
    assert.equal(res.data.error, 'message_not_found');
  });
});
