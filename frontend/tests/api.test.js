import test from 'node:test';
import assert from 'node:assert';

// api.js only needs localStorage / fetch: stub them so it can run under plain Node.
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
const { getSession, setSession, getOfflineScans, saveOfflineScans, flushOfflineScans, QR_TTL_MS } = await import('../src/api.js');

const okResponse = { ok: true, status: 200, json: async () => ({ status: 'present' }) };
const scanAt = (ageMs) => ({ sessionId: 's1', token: 't1', queuedAt: new Date(Date.now() - ageMs).toISOString() });

test('session round-trip and clear', () => {
  setSession({ token: 'abc', user: { id: 'u1' } });
  assert.strictEqual(getSession().token, 'abc');
  setSession(null);
  assert.strictEqual(getSession(), null);
});

test('expired offline scans are dropped without calling the server', async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return okResponse; };
  saveOfflineScans([scanAt(QR_TTL_MS + 5000)]);
  const sent = await flushOfflineScans();
  assert.strictEqual(sent, 0);
  assert.strictEqual(calls, 0);
  assert.deepStrictEqual(getOfflineScans(), []);
});

test('a fresh offline scan is sent and removed from the queue', async () => {
  const urls = [];
  globalThis.fetch = async (url) => { urls.push(url); return okResponse; };
  saveOfflineScans([scanAt(1000)]);
  const sent = await flushOfflineScans();
  assert.strictEqual(sent, 1);
  assert.deepStrictEqual(urls, ['/api/attendance/scan']);
  assert.deepStrictEqual(getOfflineScans(), []);
});

test('a network failure keeps the fresh scan for the next try', async () => {
  globalThis.fetch = async () => { throw new TypeError('network down'); };
  saveOfflineScans([scanAt(1000)]);
  const sent = await flushOfflineScans();
  assert.strictEqual(sent, 0);
  assert.strictEqual(getOfflineScans().length, 1);
});
