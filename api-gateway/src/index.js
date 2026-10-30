const express = require('express');
const http = require('http');
const helmet = require('helmet');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const pino = require('pino');
const { rateLimit } = require('express-rate-limit');
const { createProxyMiddleware } = require('http-proxy-middleware');

const log = pino({ name: 'api-gateway' });
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error('JWT_SECRET is required');
const u = (k, d) => process.env[k] || d;

// prefix -> upstream. Services re-verify the JWT themselves (defence in depth).
const ROUTES = [
  ['/api/auth', u('AUTH_URL', 'http://auth-service:3001')],
  ['/api/subjects', u('COURSE_URL', 'http://course-service:3002')],
  ['/api/groups', u('COURSE_URL', 'http://course-service:3002')],
  ['/api/resources', u('RESOURCE_URL', 'http://resource-service:3003')],
  ['/api/attendance', u('ATTENDANCE_URL', 'http://attendance-service:3004')],
  ['/api/submissions', u('SUBMISSION_URL', 'http://submission-service:3005')],
  ['/api/grades', u('GRADE_URL', 'http://grade-service:3006')],
  ['/api/notifications', u('NOTIFICATION_URL', 'http://notification-service:3007')],
  ['/api/risk', u('RISK_URL', 'http://risk-service:8000')],
];
const PUBLIC = [['POST', '/api/auth/login']];

const app = express();
app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin: u('CORS_ORIGIN', 'http://localhost:5173') }));
app.use(rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: true, legacyHeaders: false }));
app.use('/api/auth/login', rateLimit({ windowMs: 60_000, limit: 20 })); // brute-force guard

app.get('/health', (req, res) => res.json({ service: 'api-gateway', status: 'ok' }));
app.get('/health/all', async (req, res) => {
  const out = {};
  await Promise.all([...new Set(ROUTES.map((r) => r[1]))].map(async (target) => {
    try { const r = await fetch(`${target}/health`, { signal: AbortSignal.timeout(1500) }); out[target] = (await r.json()).status; }
    catch { out[target] = 'unreachable'; }
  }));
  res.json({ gateway: 'ok', services: out });
});

// JWT check for everything under /api except the public routes.
app.use((req, res, next) => {
  if (!req.path.startsWith('/api')) return next();
  if (PUBLIC.some(([m, p]) => m === req.method && p === req.path)) return next();
  const h = req.headers.authorization || '';
  try { req.user = jwt.verify(h.startsWith('Bearer ') ? h.slice(7) : '', JWT_SECRET); return next(); }
  catch { return res.status(401).json({ error: 'invalid_or_missing_token' }); }
});

// TODO(antigravity): add a circuit breaker (opossum) + per-route timeouts here.
for (const [prefix, target] of ROUTES) {
  app.use(createProxyMiddleware({
    pathFilter: prefix, target, changeOrigin: true, proxyTimeout: 15_000, timeout: 15_000,
    on: { error: (err, req, res) => { log.warn({ err: err.message, prefix }, 'upstream error'); if (res.writeHead) res.status(502).json({ error: 'upstream_unavailable', upstream: prefix }); } },
  }));
}
const ws = createProxyMiddleware({ pathFilter: '/socket.io', target: u('NOTIFICATION_URL', 'http://notification-service:3007'), ws: true, changeOrigin: true });
app.use(ws);
app.use((req, res) => res.status(404).json({ error: 'not_found' }));

const server = http.createServer(app);
server.on('upgrade', ws.upgrade);
server.listen(Number(u('PORT', 8080)), () => log.info('api-gateway listening'));
