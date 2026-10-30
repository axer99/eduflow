/**
 * Distributed Tracing & Correlation Middleware for Eduflow API Gateway
 * Injects and propagates W3C traceparent and x-correlation-id headers downstream
 */
const { randomUUID } = require('crypto');

function tracingMiddleware(req, res, next) {
  const requestId = req.headers['x-request-id'] || req.headers['x-correlation-id'] || randomUUID();
  const correlationId = req.headers['x-correlation-id'] || requestId;
  let traceparent = req.headers['traceparent'];

  if (!traceparent) {
    const traceId = randomUUID().replace(/-/g, '');
    const parentId = randomUUID().replace(/-/g, '').substring(0, 16);
    traceparent = `00-${traceId}-${parentId}-01`;
  }

  req.id = requestId;
  req.correlationId = correlationId;
  req.traceparent = traceparent;

  // Propagate to downstream proxies
  req.headers['x-request-id'] = requestId;
  req.headers['x-correlation-id'] = correlationId;
  req.headers['traceparent'] = traceparent;

  res.setHeader('x-request-id', requestId);
  res.setHeader('x-correlation-id', correlationId);
  res.setHeader('traceparent', traceparent);

  next();
}

module.exports = { tracingMiddleware };
