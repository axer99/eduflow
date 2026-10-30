class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}
function errorHandler(log) {
  // eslint-disable-next-line no-unused-vars
  return (err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (req.id) res.setHeader('x-request-id', req.id);
    if (err instanceof HttpError) {
      const resp = { error: err.message };
      if (err.details !== undefined) resp.details = err.details;
      return res.status(err.status).json(resp);
    }
    if (err.name === 'ZodError') return res.status(422).json({ error: 'validation_error', details: err.issues });
    if (err.status && err.status < 500) {
      const resp = { error: err.message || 'client_error' };
      if (err.details !== undefined) resp.details = err.details;
      return res.status(err.status).json(resp);
    }
    log.error({ err: err.message, stack: err.stack, path: req.originalUrl, reqId: req.id }, 'unhandled error');
    return res.status(500).json({ error: 'internal_error' });
  };
}
module.exports = { HttpError, errorHandler };
