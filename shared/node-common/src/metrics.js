const client = require('prom-client');

// Collect default metrics with prefix
client.collectDefaultMetrics({ prefix: 'eduflow_' });

const httpRequestsTotal = new client.Counter({
  name: 'eduflow_http_requests_total',
  help: 'Total HTTP requests',
  labelNames: ['service', 'method', 'route', 'status_code'],
});

const httpRequestDuration = new client.Histogram({
  name: 'eduflow_http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['service', 'method', 'route', 'status_code'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
});

const outboxPendingEvents = new client.Gauge({
  name: 'eduflow_outbox_pending_events',
  help: 'Number of PENDING events in outbox',
  labelNames: ['service'],
});

const outboxOldestPendingSeconds = new client.Gauge({
  name: 'eduflow_outbox_oldest_pending_seconds',
  help: 'Age of oldest PENDING event in outbox in seconds',
  labelNames: ['service'],
});

const rabbitmqEventsConsumedTotal = new client.Counter({
  name: 'eduflow_rabbitmq_events_consumed_total',
  help: 'Total RabbitMQ events consumed',
  labelNames: ['service', 'event_type', 'status'],
});

const rabbitmqHandlerErrorsTotal = new client.Counter({
  name: 'eduflow_rabbitmq_handler_errors_total',
  help: 'Total errors in RabbitMQ event handlers',
  labelNames: ['service', 'event_type'],
});

function metricsMiddleware(serviceName) {
  return (req, res, next) => {
    if (req.path === '/metrics') return next();
    const start = process.hrtime();
    res.on('finish', () => {
      const diff = process.hrtime(start);
      const duration = diff[0] + diff[1] / 1e9;
      const route = req.route?.path || req.baseUrl || req.path || 'unknown';
      const statusCode = String(res.statusCode);
      httpRequestsTotal.inc({ service: serviceName, method: req.method, route, status_code: statusCode });
      httpRequestDuration.observe({ service: serviceName, method: req.method, route, status_code: statusCode }, duration);
    });
    next();
  };
}

module.exports = {
  client,
  metricsMiddleware,
  httpRequestsTotal,
  httpRequestDuration,
  outboxPendingEvents,
  outboxOldestPendingSeconds,
  rabbitmqEventsConsumedTotal,
  rabbitmqHandlerErrorsTotal,
};
