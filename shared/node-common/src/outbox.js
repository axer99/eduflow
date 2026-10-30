const { randomUUID } = require('crypto');
const { sleep } = require('./config');
const makeEnvelope = (type, data) => ({ id: randomUUID(), type, occurredAt: new Date().toISOString(), version: 1, data });

// Call INSIDE the business transaction: the event commits (or rolls back) together with the data.
async function addEvent(client, type, data) {
  const env = makeEnvelope(type, data);
  await client.query('INSERT INTO events_outbox (event_id, event_type, payload) VALUES ($1, $2, $3)', [env.id, type, env]);
  return env;
}

// Background publisher: PENDING -> broker -> SENT. At-least-once; consumers are idempotent.
function startOutboxPublisher({ db, broker, log, intervalMs = 1000 }) {
  let stopped = false;
  (async () => {
    while (!stopped) {
      try {
        if (broker.ready) {
          await db.tx(async (c) => {
            const { rows } = await c.query(
              "SELECT event_id, event_type, payload FROM events_outbox WHERE status = 'PENDING' ORDER BY created_at LIMIT 50 FOR UPDATE SKIP LOCKED");
            for (const r of rows) {
              await broker.publish(r.event_type, r.payload);
              await c.query("UPDATE events_outbox SET status = 'SENT', sent_at = now() WHERE event_id = $1", [r.event_id]);
            }
          });
        }
      } catch (e) { log.warn({ err: e.message }, 'outbox publish failed, will retry'); }
      await sleep(intervalMs);
    }
  })();
  return () => { stopped = true; };
}
module.exports = { makeEnvelope, addEvent, startOutboxPublisher };
