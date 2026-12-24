const { AsyncLocalStorage } = require('async_hooks');

// Carries the W3C traceparent / x-correlation-id of the current HTTP request (set by the api-gateway)
// or of the event being consumed, so that events emitted along the way stay on the same trace.
const store = new AsyncLocalStorage();

function traceContextMiddleware(req, res, next) {
  const traceparent = req.headers['traceparent'];
  const correlationId = req.headers['x-correlation-id'];
  if (!traceparent && !correlationId) return next();
  store.run({ traceparent, correlationId }, next);
}

const getTraceContext = () => store.getStore();
const runWithTrace = (trace, fn) => (trace ? store.run(trace, fn) : fn());

module.exports = { traceContextMiddleware, getTraceContext, runWithTrace };
