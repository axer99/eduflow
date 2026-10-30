const test = require('node:test');
const assert = require('node:assert');
const { makeEnvelope } = require('../src/outbox');
test('envelope has the documented shape', () => {
  const e = makeEnvelope('grade.published', { a: 1 });
  assert.match(e.id, /^[0-9a-f-]{36}$/);
  assert.strictEqual(e.type, 'grade.published');
  assert.strictEqual(e.version, 1);
  assert.deepStrictEqual(e.data, { a: 1 });
  assert.ok(!Number.isNaN(Date.parse(e.occurredAt)));
});
