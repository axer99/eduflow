const path = require('path');
const bcrypt = require('bcryptjs');
const { runService, authenticate, requireRole, signToken, addEvent, opt, HttpError, z } = require('@eduflow/common');

const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });
const userSchema = z.object({
  email: z.string().email(), password: z.string().min(8),
  fullName: z.string().min(2), role: z.enum(['student', 'teacher', 'admin']),
});

async function createUser(db, u) {
  const hash = await bcrypt.hash(u.password, 10);
  return db.tx(async (c) => {
    const { rows } = await c.query(
      'INSERT INTO users (email, password_hash, full_name, role) VALUES ($1,$2,$3,$4) RETURNING id, email, full_name, role',
      [u.email.toLowerCase(), hash, u.fullName, u.role]);
    const user = rows[0];
    await addEvent(c, 'user.created', { userId: user.id, email: user.email, fullName: user.full_name, role: user.role });
    return user;
  });
}

async function setup({ app, db, jwtSecret, log }) {
  const adminEmail = opt('ADMIN_EMAIL', 'admin@eduflow.local');
  if (!(await db.query('SELECT 1 FROM users WHERE email = $1', [adminEmail.toLowerCase()])).rowCount) {
    await createUser(db, { email: adminEmail, password: opt('ADMIN_PASSWORD', 'ChangeMe123!'), fullName: 'Administrator', role: 'admin' });
    log.info({ adminEmail }, 'seeded admin account');
  }
  const auth = authenticate(jwtSecret);

  app.post('/api/auth/login', async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const { rows } = await db.query('SELECT * FROM users WHERE email = $1', [email.toLowerCase()]);
    const u = rows[0];
    if (!u || !(await bcrypt.compare(password, u.password_hash))) throw new HttpError(401, 'invalid_credentials');
    const token = signToken({ sub: u.id, role: u.role, email: u.email, name: u.full_name }, jwtSecret);
    res.json({ token, user: { id: u.id, email: u.email, fullName: u.full_name, role: u.role } });
  });
  app.get('/api/auth/me', auth, (req, res) => res.json({ id: req.user.sub, email: req.user.email, role: req.user.role, name: req.user.name }));
  app.post('/api/auth/users', auth, requireRole('admin'), async (req, res) => {
    try { res.status(201).json(await createUser(db, userSchema.parse(req.body))); }
    catch (e) { if (e.code === '23505') throw new HttpError(409, 'email_already_used'); throw e; }
  });
  app.get('/api/auth/users', auth, requireRole('admin', 'teacher'), async (req, res) => {
    const role = req.query.role;
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const offset = Math.max(Number(req.query.offset) || (page - 1) * limit, 0);
    const { rows } = await db.query(
      'SELECT id, email, full_name, role FROM users WHERE ($1::text IS NULL OR role = $1) ORDER BY full_name LIMIT $2 OFFSET $3',
      [role || null, limit, offset]
    );
    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.json(rows);
  });
}
if (require.main === module) runService({ name: 'auth-service', port: Number(opt('PORT', 3001)), sqlFiles: [path.join(__dirname, '..', 'sql', 'init.sql')], setup });
module.exports = { setup };
