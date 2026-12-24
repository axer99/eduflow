function idempotencyMiddleware(db) {
  return async (req, res, next) => {
    const key = req.headers['idempotency-key'];
    if (!key || (req.method !== 'POST' && req.method !== 'PUT' && req.method !== 'PATCH')) {
      return next();
    }

    try {
      const existing = await db.query('SELECT status_code, response_body FROM idempotency_keys WHERE key = $1', [key]);
      if (existing.rowCount > 0) {
        const cached = existing.rows[0];
        res.setHeader('X-Idempotent-Replay', 'true');
        res.setHeader('X-Cache', 'IDEMPOTENT');
        return res.status(cached.status_code).json(cached.response_body);
      }
    } catch {
      // Table might not exist yet or connection blip, proceed normally
      return next();
    }

    const originalJson = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        db.query(
          'INSERT INTO idempotency_keys (key, status_code, response_body) VALUES ($1, $2, $3) ON CONFLICT (key) DO NOTHING',
          [key, res.statusCode, body]
        ).catch(() => {});
      }
      return originalJson(body);
    };

    next();
  };
}

module.exports = { idempotencyMiddleware };
