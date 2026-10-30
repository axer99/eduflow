const jwt = require('jsonwebtoken');
const signToken = (payload, secret, expiresIn = '2h') => jwt.sign(payload, secret, { expiresIn });
// Express middleware: verifies "Authorization: Bearer <jwt>" and sets req.user = { sub, role, email, name }.
function authenticate(secret) {
  return (req, res, next) => {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'missing_token' });
    try { req.user = jwt.verify(token, secret); return next(); }
    catch { return res.status(401).json({ error: 'invalid_token' }); }
  };
}
const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user?.role) ? next() : res.status(403).json({ error: 'forbidden' });
module.exports = { signToken, authenticate, requireRole };
