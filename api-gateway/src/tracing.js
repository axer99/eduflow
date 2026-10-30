/**
 * Distributed Tracing & Correlation Middleware for Eduflow API Gateway
 * Injects and propagates W3C traceparent and x-correlation-id headers downstream
 */
const { randomUUID } = require('crypto');

function tracingMiddleware(req, res, next) {
  const correlationId = req.headers['x-correlation-id'] || randomUUID();
  let traceparent = req.headers['traceparent'];

  if (!traceparent) {
    const traceId = randomUUID().replace(/-/g, '');
    const parentId = randomUUID().replace(/-/g, '').substring(0, 16);
    traceparent = `00-${traceId}-${parentId}-01`;
  }

  req.correlationId = correlationId;
  req.traceparent = traceparent;

  // Propagate to downstream proxies
  req.headers['x-correlation-id'] = correlationId;
  req.headers['traceparent'] = traceparent;

  res.setHeader('x-correlation-id', correlationId);
  res.setHeader('traceparent', traceparent);

  next();
}

module.exports = { tracingMiddleware };
