const fs = require('fs');
const path = require('path');
const express = require('express');
const http = require('http');
const helmet = require('helmet');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const pino = require('pino');
const { rateLimit } = require('express-rate-limit');
const { createProxyMiddleware } = require('http-proxy-middleware');
const CircuitBreaker = require('opossum');
const client = require('prom-client');

const { tracingMiddleware } = require('./tracing');

const log = pino({ name: 'api-gateway' });
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error('JWT_SECRET is required');
const u = (k, d) => process.env[k] || d;

client.collectDefaultMetrics({ prefix: 'eduflow_gateway_' });
const gatewayRequestsTotal = new client.Counter({
  name: 'eduflow_gateway_http_requests_total',
  help: 'Total HTTP requests entering the API gateway',
  labelNames: ['method', 'route', 'status_code'],
});
const gatewayRequestDuration = new client.Histogram({
  name: 'eduflow_gateway_http_request_duration_seconds',
  help: 'HTTP request duration through the API gateway',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
});

// prefix -> upstream. Services re-verify the JWT themselves (defence in depth).
const ROUTES = [
  ['/api/auth', u('AUTH_URL', 'http://auth-service:3001')],
  ['/api/subjects', u('COURSE_URL', 'http://course-service:3002')],
  ['/api/groups', u('COURSE_URL', 'http://course-service:3002')],
  ['/api/courses', u('COURSE_URL', 'http://course-service:3002')],
  ['/api/academic-years', u('COURSE_URL', 'http://course-service:3002')],
  ['/api/semesters', u('COURSE_URL', 'http://course-service:3002')],
  ['/api/tracks', u('COURSE_URL', 'http://course-service:3002')],
  ['/api/resources', u('RESOURCE_URL', 'http://resource-service:3003')],
  ['/api/attendance', u('ATTENDANCE_URL', 'http://attendance-service:3004')],
  ['/api/submissions', u('SUBMISSION_URL', 'http://submission-service:3005')],
  ['/api/grades', u('GRADE_URL', 'http://grade-service:3006')],
  ['/api/notifications', u('NOTIFICATION_URL', 'http://notification-service:3007')],
  ['/api/risk', u('RISK_URL', 'http://risk-service:8000')],
];
const PUBLIC = [
  ['POST', '/api/auth/login'],
  ['GET', '/api/courses/timetable.ics'],
];

const app = express();
app.set('trust proxy', 1);
app.use((req, res, next) => {
  if (req.path === '/metrics') return next();
  const start = process.hrtime();
  res.on('finish', () => {
    const diff = process.hrtime(start);
    const duration = diff[0] + diff[1] / 1e9;
    const route = req.baseUrl || req.path?.split('/')[2] ? `/${req.path.split('/')[1]}/${req.path.split('/')[2]}` : req.path;
    gatewayRequestsTotal.inc({ method: req.method, route, status_code: String(res.statusCode) });
    gatewayRequestDuration.observe({ method: req.method, route, status_code: String(res.statusCode) }, duration);
  });
  next();
});
app.use(tracingMiddleware);
app.use(helmet());
app.use(cors({ origin: u('CORS_ORIGIN', 'http://localhost:5173') }));
app.use(rateLimit({ windowMs: 60_000, limit: Number(u('RATE_LIMIT_MAX', 20000)), standardHeaders: true, legacyHeaders: false }));
app.use('/api/auth/login', rateLimit({ windowMs: 60_000, limit: Number(u('RATE_LIMIT_LOGIN', 100)) })); // brute-force guard

app.get(['/health', '/api/health'], (req, res) => res.json({ service: 'api-gateway', status: 'ok' }));
app.get('/metrics', async (req, res) => {
  res.setHeader('Content-Type', client.register.contentType);
  res.end(await client.register.metrics());
});
app.get(['/health/all', '/api/health/all'], async (req, res) => {
  const out = {};
  await Promise.all([...new Set(ROUTES.map((r) => r[1]))].map(async (target) => {
    try { const r = await fetch(`${target}/health`, { signal: AbortSignal.timeout(1500) }); out[target] = (await r.json()).status; }
    catch { out[target] = 'unreachable'; }
  }));
  res.json({ gateway: 'ok', services: out });
});

const OPENAPI_DIR = fs.existsSync(path.join(__dirname, '..', 'docs', 'openapi'))
  ? path.join(__dirname, '..', 'docs', 'openapi')
  : path.join(__dirname, '..', '..', 'docs', 'openapi');

app.get('/docs/openapi.yaml', (req, res) => {
  const filePath = path.join(OPENAPI_DIR, 'index.yaml');
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'not_found' });
  res.setHeader('Content-Type', 'text/yaml');
  res.sendFile(filePath);
});

app.get('/docs/openapi/:service.yaml', (req, res) => {
  const service = req.params.service.replace(/[^a-z0-9_-]/gi, '');
  const filePath = path.join(OPENAPI_DIR, `${service}.yaml`);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'not_found' });
  res.setHeader('Content-Type', 'text/yaml');
  res.sendFile(filePath);
});

app.get('/docs', (req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>EduFlow API Documentation</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    window.onload = () => {
      window.ui = SwaggerUIBundle({
        url: '/docs/openapi.yaml',
        dom_id: '#swagger-ui',
        presets: [
          SwaggerUIBundle.presets.apis,
          SwaggerUIBundle.SwaggerUIStandalonePreset
        ],
        layout: "BaseLayout",
        deepLinking: true
      });
    };
  </script>
</body>
</html>`);
});

// JWT check for everything under /api except the public routes.
app.use((req, res, next) => {
  if (!req.path.startsWith('/api')) return next();
  if (PUBLIC.some(([m, p]) => m === req.method && p === req.path)) return next();
  const h = req.headers.authorization || '';
  try { req.user = jwt.verify(h.startsWith('Bearer ') ? h.slice(7) : '', JWT_SECRET); return next(); }
  catch { return res.status(401).json({ error: 'invalid_or_missing_token' }); }
});

const rawRabbitUrl = u('RABBITMQ_MANAGEMENT_URL', 'http://eduflow:eduflow_dev_pwd@rabbitmq:15672');
let rabbitBaseUrl = rawRabbitUrl;
const rabbitHeaders = {};
try {
  const parsed = new URL(rawRabbitUrl);
  if (parsed.username || parsed.password) {
    rabbitHeaders['Authorization'] = 'Basic ' + Buffer.from(`${parsed.username}:${parsed.password}`).toString('base64');
    parsed.username = '';
    parsed.password = '';
  }
  rabbitBaseUrl = parsed.toString().replace(/\/$/, '');
} catch {}

const rabbitFetch = (path, options = {}) => {
  return fetch(`${rabbitBaseUrl}${path}`, {
    ...options,
    headers: {
      ...rabbitHeaders,
      ...(options.headers || {}),
    },
    signal: options.signal || AbortSignal.timeout(4000),
  });
};

const adminOnly = (req, res, next) => {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'forbidden' });
  }
  next();
};

// Admin endpoints: queues, dlq, dlq replay, outbox stats
app.get('/api/admin/queues', adminOnly, async (req, res) => {
  try {
    const r = await rabbitFetch('/api/queues');
    if (!r.ok) return res.status(502).json({ error: 'rabbitmq_mgmt_error', status: r.status });
    const queues = await r.json();
    const result = queues.map((q) => ({
      name: q.name,
      messages: q.messages ?? 0,
      messagesReady: q.messages_ready ?? 0,
      messagesUnacknowledged: q.messages_unacknowledged ?? 0,
      consumers: q.consumers ?? 0,
      state: q.state,
    }));
    res.json({ queues: result });
  } catch (e) {
    res.status(502).json({ error: 'rabbitmq_unavailable', details: e.message });
  }
});

app.get('/api/admin/dlq', adminOnly, async (req, res) => {
  try {
    const r = await rabbitFetch('/api/queues/%2F/edu.dead/get', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ count: 100, ackmode: 'ack_requeue_true', encoding: 'auto', truncate: 50000 }),
    });
    if (!r.ok) return res.status(502).json({ error: 'rabbitmq_mgmt_error', status: r.status });
    const msgs = await r.json();
    const formatted = msgs.map((m) => {
      let body = m.payload;
      try { body = JSON.parse(m.payload); } catch {}
      return {
        id: m.properties?.message_id || body?.id,
        routingKey: m.routing_key,
        exchange: m.exchange,
        type: m.properties?.type || body?.type,
        redelivered: m.redelivered,
        headers: m.properties?.headers || {},
        payload: body,
      };
    });
    res.json({ queue: 'edu.dead', count: formatted.length, messages: formatted });
  } catch (e) {
    res.status(502).json({ error: 'rabbitmq_unavailable', details: e.message });
  }
});

app.post('/api/admin/dlq/:id/replay', adminOnly, async (req, res) => {
  const targetId = req.params.id;
  try {
    const getRes = await rabbitFetch('/api/queues/%2F/edu.dead/get', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ count: 100, ackmode: 'ack_requeue_false', encoding: 'auto', truncate: 50000 }),
    });
    if (!getRes.ok) return res.status(502).json({ error: 'rabbitmq_mgmt_error', status: getRes.status });
    const msgs = await getRes.json();

    let found = null;
    const remaining = [];

    for (const m of msgs) {
      let body = m.payload;
      try { body = JSON.parse(m.payload); } catch {}
      const id = m.properties?.message_id || body?.id;
      if (id === targetId && !found) {
        found = { raw: m, body };
      } else {
        remaining.push(m);
      }
    }

    for (const m of remaining) {
      await rabbitFetch('/api/exchanges/%2F/amq.default/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          properties: m.properties || {},
          routing_key: 'edu.dead',
          payload: typeof m.payload === 'string' ? m.payload : JSON.stringify(m.payload),
          payload_encoding: 'string',
        }),
      });
    }

    if (!found) {
      return res.status(404).json({ error: 'message_not_found', id: targetId });
    }

    const routingKey = found.body?.type || found.raw.properties?.type || found.raw.routing_key || 'replayed';
    const payloadStr = typeof found.raw.payload === 'string' ? found.raw.payload : JSON.stringify(found.body);
    const headers = { ...(found.raw.properties?.headers || {}), 'x-attempt': 0, 'x-replayed': true };

    const pubRes = await rabbitFetch('/api/exchanges/%2F/edu.events/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        properties: {
          delivery_mode: 2,
          content_type: 'application/json',
          message_id: targetId,
          type: routingKey,
          headers,
        },
        routing_key: routingKey,
        payload: payloadStr,
        payload_encoding: 'string',
      }),
    });

    if (!pubRes.ok) return res.status(502).json({ error: 'replay_publish_failed', status: pubRes.status });
    res.json({ replayed: true, id: targetId, routingKey });
  } catch (e) {
    res.status(502).json({ error: 'rabbitmq_unavailable', details: e.message });
  }
});

app.get('/api/admin/audit-logs', adminOnly, async (req, res) => {
  const query = new URLSearchParams(req.query).toString();
  try {
    const authUrl = u('AUTH_URL', 'http://auth-service:3001');
    const r = await fetch(`${authUrl}/api/admin/audit-logs?${query}`, {
      headers: { Authorization: req.headers.authorization, 'x-request-id': req.id },
      signal: AbortSignal.timeout(4000),
    });
    const data = await r.json();
    for (const [k, v] of r.headers.entries()) {
      if (k.toLowerCase().startsWith('x-')) res.setHeader(k, v);
    }
    res.status(r.status).json(data);
  } catch (err) {
    res.status(502).json({ error: 'auth_service_unavailable', details: err.message });
  }
});

const ALL_SERVICES = [
  { name: 'auth-service', url: u('AUTH_URL', 'http://auth-service:3001') },
  { name: 'course-service', url: u('COURSE_URL', 'http://course-service:3002') },
  { name: 'resource-service', url: u('RESOURCE_URL', 'http://resource-service:3003') },
  { name: 'attendance-service', url: u('ATTENDANCE_URL', 'http://attendance-service:3004') },
  { name: 'submission-service', url: u('SUBMISSION_URL', 'http://submission-service:3005') },
  { name: 'grade-service', url: u('GRADE_URL', 'http://grade-service:3006') },
  { name: 'notification-service', url: u('NOTIFICATION_URL', 'http://notification-service:3007') },
  { name: 'risk-service', url: u('RISK_URL', 'http://risk-service:8000') },
];

app.get('/api/admin/outbox', adminOnly, async (req, res) => {
  const results = await Promise.all(
    ALL_SERVICES.map(async (s) => {
      try {
        const r = await fetch(`${s.url}/outbox/stats`, { signal: AbortSignal.timeout(2000) });
        if (!r.ok) return { service: s.name, status: 'error', error: `HTTP ${r.status}`, stats: [] };
        const data = await r.json();
        return { service: s.name, status: 'ok', stats: data.stats || [] };
      } catch (e) {
        return { service: s.name, status: 'unreachable', error: e.message, stats: [] };
      }
    })
  );
  res.json({ services: results });
});

// Circuit Breakers per upstream target
const breakers = new Map();

function getBreaker(target) {
  if (!breakers.has(target)) {
    const breaker = new CircuitBreaker(
      ({ req, res, proxyMiddleware, prefix }) =>
        new Promise((resolve, reject) => {
          let done = false;
          const finish = () => {
            if (!done) {
              done = true;
              if (res.statusCode >= 500) {
                reject(new Error(`Upstream returned ${res.statusCode}`));
              } else {
                resolve();
              }
            }
          };
          res.once('finish', finish);
          res.once('close', () => {
            if (!done) {
              done = true;
              if (!res.writableEnded) {
                reject(new Error('Connection closed prematurely'));
              } else {
                resolve();
              }
            }
          });
          proxyMiddleware(req, res, (err) => {
            if (!done) {
              done = true;
              reject(err || new Error('Proxy error'));
            }
          });
        }),
      {
        timeout: 5000,
        errorThresholdPercentage: 50,
        resetTimeout: 10000,
        volumeThreshold: 3,
      }
    );

    breaker.fallback(({ res, prefix }, err) => {
      if (!res.headersSent) {
        res.status(503).json({ error: 'service_unavailable', upstream: prefix });
      }
    });

    breakers.set(target, breaker);
  }
  return breakers.get(target);
}

for (const [prefix, target] of ROUTES) {
  const proxy = createProxyMiddleware({
    pathFilter: prefix,
    target,
    changeOrigin: true,
    proxyTimeout: 5000,
    timeout: 5000,
    on: {
      error: (err, req, res) => {
        log.warn({ err: err.message, prefix }, 'upstream error');
        if (!res.headersSent) {
          res.status(503).json({ error: 'service_unavailable', upstream: prefix });
        }
      },
    },
  });

  const breaker = getBreaker(target);

  app.use((req, res, next) => {
    if (!req.path.startsWith(prefix)) return next();
    breaker.fire({ req, res, proxyMiddleware: proxy, prefix }).catch(() => {
      if (!res.headersSent) {
        res.status(503).json({ error: 'service_unavailable', upstream: prefix });
      }
    });
  });
}

const ws = createProxyMiddleware({ pathFilter: '/socket.io', target: u('NOTIFICATION_URL', 'http://notification-service:3007'), ws: true, changeOrigin: true });
app.use(ws);
app.use((req, res) => res.status(404).json({ error: 'not_found' }));

const server = http.createServer(app);
server.on('upgrade', ws.upgrade);
server.listen(Number(u('PORT', 8080)), () => log.info('api-gateway listening'));
