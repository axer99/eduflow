const express = require('express');
const http = require('http');
const path = require('path');
const { randomUUID } = require('crypto');
const { required } = require('./config');
const { createLogger } = require('./logger');
const { createDb } = require('./db');
const { Broker } = require('./rabbit');
const { startOutboxPublisher } = require('./outbox');
const { errorHandler } = require('./errors');

const SQL = path.join(__dirname, '..', 'sql');

// Standard service startup: DB -> migrations -> broker (background) -> routes -> outbox publisher -> listen.
async function runService({ name, port, sqlFiles = [], setup }) {
  const log = createLogger(name);
  const db = createDb(required('DATABASE_URL'), log);
  await db.waitReady();
  await db.migrate(path.join(SQL, 'common.sql'));
  for (const f of sqlFiles) await db.migrate(f);

  const broker = new Broker(required('RABBITMQ_URL'), log);
  broker.start();

  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use((req, res, next) => { req.id = req.headers['x-request-id'] || randomUUID(); res.setHeader('x-request-id', req.id); next(); });
  app.get('/health', async (req, res) => {
    const checks = {};
    try { await db.query('SELECT 1'); checks.db = 'up'; } catch { checks.db = 'down'; }
    checks.broker = broker.ready ? 'up' : 'down';
    const status = checks.db === 'down' ? 'down' : checks.broker === 'down' ? 'degraded' : 'ok';
    res.status(status === 'down' ? 503 : 200).json({ service: name, status, checks });
  });

  const server = http.createServer(app);
  const ctx = { name, log, db, broker, app, server, jwtSecret: required('JWT_SECRET') };
  await setup(ctx);

  app.use((req, res) => res.status(404).json({ error: 'not_found' }));
  app.use(errorHandler(log));
  startOutboxPublisher({ db, broker, log });
  server.listen(port, () => log.info(`${name} listening on ${port}`));
  return ctx;
}
module.exports = { runService, SQL_DIR: SQL };
