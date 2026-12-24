const { randomUUID } = require('crypto');
const { sleep } = require('./config');
const { getTraceContext } = require('./trace-context');
const makeEnvelope = (type, data) => {
  const trace = getTraceContext(); // set when emitted inside a traced request / consumed event
  return { id: randomUUID(), type, occurredAt: new Date().toISOString(), version: 1, data, ...(trace ? { trace } : {}) };
};

// Call INSIDE the business transaction: the event commits (or rolls back) together with the data.
async function addEvent(client, type, data) {
  const env = makeEnvelope(type, data);
  await client.query('INSERT INTO events_outbox (event_id, event_type, payload) VALUES ($1, $2, $3)', [env.id, type, env]);
  return env;
}

// Background publisher: PENDING -> broker -> SENT. At-least-once; consumers are idempotent.
function startOutboxPublisher({ db, broker, log, intervalMs = 1000 }) {
  let stopped = false;
  let lastPurge = 0;
  (async () => {
    while (!stopped) {
      try {
        if (Date.now() - lastPurge > 3600_000) {
          try {
            await db.query("DELETE FROM events_outbox WHERE status = 'SENT' AND sent_at < now() - INTERVAL '7 days'");
            lastPurge = Date.now();
          } catch (pe) { log.warn({ err: pe.message }, 'outbox purge failed'); }
        }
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

async function getOutboxStats(db) {
  const { rows } = await db.query(`
    SELECT 
      status, 
      COUNT(*)::int AS count,
      CASE 
        WHEN status = 'PENDING' THEN ROUND(EXTRACT(EPOCH FROM (now() - MIN(created_at))))::int
        ELSE NULL 
      END AS oldest_pending_sec
    FROM events_outbox
    GROUP BY status
  `);
  return rows;
}

module.exports = { makeEnvelope, addEvent, startOutboxPublisher, getOutboxStats };

