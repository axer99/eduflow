const amqp = require('amqplib');
const { sleep } = require('./config');
const EXCHANGE = 'edu.events', DLX = 'edu.dlx', DEAD_QUEUE = 'edu.dead';

async function setupTopology(ch) {
  await ch.assertExchange(EXCHANGE, 'topic', { durable: true });
  await ch.assertExchange(DLX, 'fanout', { durable: true });
  await ch.assertQueue(DEAD_QUEUE, { durable: true });
  await ch.bindQueue(DEAD_QUEUE, DLX, '');
}

// Idempotent processing: the event id is recorded in the SAME transaction as the business effect.
async function processOnce(db, env, handler) {
  await db.tx(async (c) => {
    const r = await c.query('INSERT INTO processed_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING', [env.id]);
    if (r.rowCount === 0) return; // already processed -> ack without effect
    await handler(env, c);
  });
}

// Resilient broker client: never crashes the service when RabbitMQ is down, reconnects forever,
// re-attaches consumers. Writes go through the DB outbox, so HTTP requests never depend on the broker.
class Broker {
  constructor(url, log) { this.url = url; this.log = log; this.ch = null; this.consumers = []; }
  get ready() { return !!this.ch; }
  start() { this._loop(); }
  async _loop() {
    for (;;) {
      try {
        const conn = await amqp.connect(this.url);
        const ch = await conn.createConfirmChannel();
        ch.on('error', () => {});
        await setupTopology(ch);
        await ch.prefetch(10);
        this.ch = ch;
        this.log.info('rabbitmq connected');
        for (const c of this.consumers) await this._attach(c);
        await new Promise((resolve) => { conn.on('close', resolve); conn.on('error', () => {}); });
        this.ch = null;
        this.log.warn('rabbitmq connection lost, reconnecting');
      } catch (e) { this.ch = null; this.log.warn({ err: e.message }, 'rabbitmq unavailable'); }
      await sleep(2000);
    }
  }
  publish(routingKey, envelope) {
    if (!this.ch) return Promise.reject(new Error('broker_unavailable'));
    return new Promise((resolve, reject) => {
      this.ch.publish(EXCHANGE, routingKey, Buffer.from(JSON.stringify(envelope)),
        { persistent: true, contentType: 'application/json', messageId: envelope.id, type: envelope.type },
        (err) => (err ? reject(err) : resolve()));
    });
  }
  // spec: { queue, bindings: ['resource.published', ...], db, handler(env, client), maxAttempts }
  async consume(spec) { this.consumers.push(spec); if (this.ch) await this._attach(spec); }
  async _attach({ queue, bindings, db, handler, maxAttempts = 3 }) {
    const ch = this.ch;
    await ch.assertQueue(queue, { durable: true, arguments: { 'x-dead-letter-exchange': DLX } });
    for (const b of bindings) await ch.bindQueue(queue, EXCHANGE, b);
    await ch.consume(queue, async (msg) => {
      if (!msg) return;
      let env;
      try { env = JSON.parse(msg.content.toString()); } catch { return ch.nack(msg, false, false); }
      try { await processOnce(db, env, handler); ch.ack(msg); }
      catch (e) {
        const attempt = (msg.properties.headers?.['x-attempt'] || 0) + 1;
        this.log.error({ err: e.message, type: env.type, attempt }, 'event handler failed');
        if (attempt >= maxAttempts) return ch.nack(msg, false, false); // -> edu.dlx -> edu.dead
        ch.ack(msg);
        // TODO(antigravity): replace by TTL retry queues so retries survive a restart
        setTimeout(() => { try { ch.sendToQueue(queue, msg.content, { persistent: true, messageId: msg.properties.messageId, headers: { 'x-attempt': attempt } }); } catch { /* channel closed */ } }, 1000 * attempt * attempt);
      }
    });
  }
}
module.exports = { Broker, processOnce, EXCHANGE, DLX, DEAD_QUEUE };
