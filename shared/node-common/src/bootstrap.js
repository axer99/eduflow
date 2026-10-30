const express = require('express');
const http = require('http');
const path = require('path');
const { randomUUID } = require('crypto');
const { required } = require('./config');
const { createLogger } = require('./logger');
const { createDb } = require('./db');
const { Broker } = require('./rabbit');
const { startOutboxPublisher, getOutboxStats } = require('./outbox');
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

  app.get('/outbox/stats', async (req, res) => {
    try {
      const stats = await getOutboxStats(db);
      res.json({ service: name, stats });
    } catch (e) {
      res.status(500).json({ error: 'db_error', details: e.message });
    }
  });

  const server = http.createServer(app);
  const ctx = { name, log, db, broker, app, server, jwtSecret: required('JWT_SECRET') };
  await setup(ctx);

  app.use((req, res) => res.status(404).json({ error: 'not_found' }));
  app.use(errorHandler(log));
  const stopPublisher = startOutboxPublisher({ db, broker, log });

  let shuttingDown = false;
  const gracefulShutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info({ signal }, 'graceful shutdown initiated');
    stopPublisher();
    server.close(() => log.info('http server closed'));
    try {
      if (broker.close) await broker.close();
      if (db.close) await db.close();
    } catch (e) {
      log.error({ err: e.message }, 'error during shutdown');
    }
    setTimeout(() => process.exit(0), 1000).unref();
  };
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));

  server.listen(port, () => log.info(`${name} listening on ${port}`));
  return ctx;
}
module.exports = { runService, SQL_DIR: SQL };
