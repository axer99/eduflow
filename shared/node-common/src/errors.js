class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function errorHandler(log) {
  // eslint-disable-next-line no-unused-vars
  return (err, req, res, next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err.name === 'ZodError') return res.status(422).json({ error: 'validation_error', details: err.issues });
    if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
    log.error({ err: err.message, stack: err.stack, path: req.originalUrl }, 'unhandled error');
    return res.status(500).json({ error: 'internal_error' });
  };
}
module.exports = { HttpError, errorHandler };
