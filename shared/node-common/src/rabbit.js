const amqp = require('amqplib');
const { sleep } = require('./config');
const { rabbitmqEventsConsumedTotal, rabbitmqHandlerErrorsTotal } = require('./metrics');
const { runWithTrace } = require('./trace-context');
const EXCHANGE = 'edu.events', DLX = 'edu.dlx', DEAD_QUEUE = 'edu.dead';
const RETRY_LEVELS = [
  { suffix: 'retry.5s', ttl: 5000 },
  { suffix: 'retry.30s', ttl: 30000 },
  { suffix: 'retry.2m', ttl: 120000 },
];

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
  constructor(url, log, serviceName = 'service') {
    this.url = url;
    this.log = log;
    this.serviceName = serviceName;
    this.ch = null;
    this.conn = null;
    this.consumers = [];
    this.stopped = false;
  }
  get ready() { return !!this.ch; }
  start() { this._loop(); }
  async _loop() {
    while (!this.stopped) {
      try {
        const conn = await amqp.connect(this.url);
        if (this.stopped) {
          await conn.close().catch(() => {});
          return;
        }
        this.conn = conn;
        const ch = await conn.createConfirmChannel();
        ch.on('error', () => {});
        await setupTopology(ch);
        await ch.prefetch(10);
        this.ch = ch;
        this.log.info('rabbitmq connected');
        for (const c of this.consumers) await this._attach(c);
        await new Promise((resolve) => { conn.on('close', resolve); conn.on('error', () => {}); });
        this.ch = null;
        this.conn = null;
        if (!this.stopped) this.log.warn('rabbitmq connection lost, reconnecting');
      } catch (e) {
        this.ch = null;
        this.conn = null;
        if (!this.stopped) this.log.warn({ err: e.message }, 'rabbitmq unavailable');
      }
      if (!this.stopped) await sleep(2000);
    }
  }
  async close() {
    this.stopped = true;
    try {
      if (this.ch) await this.ch.close().catch(() => {});
      if (this.conn) await this.conn.close().catch(() => {});
    } catch {}
    this.ch = null;
    this.conn = null;
  }
  publish(routingKey, envelope) {
    if (!this.ch) return Promise.reject(new Error('broker_unavailable'));
    const headers = {};
    if (envelope.trace?.traceparent) headers.traceparent = envelope.trace.traceparent;
    if (envelope.trace?.correlationId) headers['x-correlation-id'] = envelope.trace.correlationId;
    return new Promise((resolve, reject) => {
      this.ch.publish(EXCHANGE, routingKey, Buffer.from(JSON.stringify(envelope)),
        { persistent: true, contentType: 'application/json', messageId: envelope.id, type: envelope.type, headers },
        (err) => (err ? reject(err) : resolve()));
    });
  }

  // spec: { queue, bindings: ['resource.published', ...], db, handler(env, client), maxAttempts }
  async consume(spec) { this.consumers.push(spec); if (this.ch) await this._attach(spec); }
  async _attach({ queue, bindings, db, handler, maxAttempts = 3 }) {
    const ch = this.ch;
    await ch.assertQueue(queue, { durable: true, arguments: { 'x-dead-letter-exchange': DLX } });
    for (const { suffix, ttl } of RETRY_LEVELS) {
      await ch.assertQueue(`${queue}.${suffix}`, {
        durable: true,
        arguments: {
          'x-message-ttl': ttl,
          'x-dead-letter-exchange': '',
          'x-dead-letter-routing-key': queue,
        },
      });
    }
    for (const b of bindings) await ch.bindQueue(queue, EXCHANGE, b);
    await ch.consume(queue, async (msg) => {
      if (!msg) return;
      let env;
      try { env = JSON.parse(msg.content.toString()); } catch { return ch.nack(msg, false, false); }
      try {
        await runWithTrace(env?.trace, () => processOnce(db, env, handler));
        ch.ack(msg);
        rabbitmqEventsConsumedTotal.inc({ service: this.serviceName, event_type: env?.type || 'unknown', status: 'success' });
      } catch (e) {
        rabbitmqEventsConsumedTotal.inc({ service: this.serviceName, event_type: env?.type || 'unknown', status: 'error' });
        rabbitmqHandlerErrorsTotal.inc({ service: this.serviceName, event_type: env?.type || 'unknown' });
        const attempt = (msg.properties.headers?.['x-attempt'] || 0) + 1;
        this.log.error({ err: e.message, type: env?.type, attempt, correlationId: env?.trace?.correlationId }, 'event handler failed');
        if (attempt > maxAttempts || attempt > RETRY_LEVELS.length) {
          return ch.nack(msg, false, false); // -> edu.dlx -> edu.dead
        }
        ch.ack(msg);
        const retryQueue = `${queue}.${RETRY_LEVELS[attempt - 1].suffix}`;
        ch.sendToQueue(retryQueue, msg.content, {
          persistent: true,
          messageId: msg.properties.messageId,
          headers: { ...(msg.properties.headers || {}), 'x-attempt': attempt },
        });
      }
    });
  }
}
module.exports = { Broker, processOnce, EXCHANGE, DLX, DEAD_QUEUE };
