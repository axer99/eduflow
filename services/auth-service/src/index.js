const path = require('path');
const bcrypt = require('bcryptjs');
const { runService, authenticate, requireRole, signToken, addEvent, recordAudit, opt, HttpError, z } = require('@eduflow/common');

const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });
const userSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  fullName: z.string().min(2),
  role: z.enum(['student', 'teacher', 'admin']),
});

async function createUser(db, u, actor = null) {
  const hash = await bcrypt.hash(u.password, 10);
  return db.tx(async (c) => {
    const { rows } = await c.query(
      'INSERT INTO users (email, password_hash, full_name, role) VALUES ($1,$2,$3,$4) RETURNING id, email, full_name, role',
      [u.email.toLowerCase(), hash, u.fullName, u.role]
    );
    const user = rows[0];
    await addEvent(c, 'user.created', { userId: user.id, email: user.email, fullName: user.full_name, role: user.role });
    await recordAudit(c, {
      actorId: actor?.sub || user.id,
      role: actor?.role || 'system',
      action: 'USER_CREATED',
      entity: 'user',
      entityId: user.id,
      newValue: JSON.stringify({ email: user.email, role: user.role }),
    });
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

    const clientIp = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'local';
    const userAgent = req.headers['user-agent'] || 'Browser';

    // Record session
    await db.query(
      'INSERT INTO active_sessions (user_id, device_info, ip) VALUES ($1, $2, $3)',
      [u.id, userAgent.substring(0, 200), clientIp]
    ).catch(() => {});

    const token = signToken({ sub: u.id, role: u.role, email: u.email, name: u.full_name }, jwtSecret);
    res.json({ token, user: { id: u.id, email: u.email, fullName: u.full_name, role: u.role } });
  });

  app.get('/api/auth/me', auth, (req, res) => {
    res.json({ id: req.user.sub, email: req.user.email, role: req.user.role, name: req.user.name });
  });

  // Local Password Change
  app.put('/api/auth/password', auth, async (req, res) => {
    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8),
    });
    const { currentPassword, newPassword } = schema.parse(req.body);

    const user = (await db.query('SELECT * FROM users WHERE id = $1', [req.user.sub])).rows[0];
    if (!user || !(await bcrypt.compare(currentPassword, user.password_hash))) {
      throw new HttpError(401, 'invalid_current_password');
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await db.tx(async (c) => {
      await c.query('UPDATE users SET password_hash = $1 WHERE id = $2', [newHash, req.user.sub]);
      await recordAudit(c, {
        actorId: req.user.sub,
        role: req.user.role,
        action: 'PASSWORD_CHANGE',
        entity: 'user',
        entityId: req.user.sub,
      });
    });

    res.json({ message: 'password_updated_successfully' });
  });

  // Active Sessions Management
  app.get('/api/auth/sessions', auth, async (req, res) => {
    const { rows } = await db.query(
      'SELECT id, device_info, ip, created_at, last_seen_at FROM active_sessions WHERE user_id = $1 AND is_revoked = false ORDER BY last_seen_at DESC',
      [req.user.sub]
    );
    res.json(rows);
  });

  app.delete('/api/auth/sessions/:id', auth, async (req, res) => {
    await db.query('UPDATE active_sessions SET is_revoked = true WHERE id = $1 AND user_id = $2', [req.params.id, req.user.sub]);
    res.json({ revoked: true });
  });

  // Create single user
  app.post('/api/auth/users', auth, requireRole('admin'), async (req, res) => {
    try {
      res.status(201).json(await createUser(db, userSchema.parse(req.body), req.user));
    } catch (e) {
      if (e.code === '23505') throw new HttpError(409, 'email_already_used');
      throw e;
    }
  });

  // Bulk User & Roster CSV Provisioning
  app.post('/api/auth/users/bulk-import', auth, requireRole('admin'), async (req, res) => {
    const schema = z.object({
      users: z.array(z.object({
        email: z.string().email(),
        password: z.string().min(6).optional().default('EduFlow123!'),
        fullName: z.string().min(2),
        role: z.enum(['student', 'teacher', 'admin']).optional().default('student'),
      })),
    });
    const { users } = schema.parse(req.body);

    const createdList = [];
    for (const item of users) {
      try {
        const u = await createUser(db, {
          email: item.email,
          password: item.password,
          fullName: item.fullName,
          role: item.role,
        });
        createdList.push(u);
      } catch (err) {
        // Skip duplicate emails if any
        if (err.code !== '23505') throw err;
      }
    }

    res.json({ importedCount: createdList.length, users: createdList });
  });

  app.get('/api/auth/users', auth, requireRole('admin', 'teacher'), async (req, res) => {
    const role = req.query.role;
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const offset = Math.max(Number(req.query.offset) || (page - 1) * limit, 0);
    const { rows } = await db.query(
      'SELECT id, email, full_name, role, created_at FROM users WHERE ($1::text IS NULL OR role = $1) ORDER BY full_name LIMIT $2 OFFSET $3',
      [role || null, limit, offset]
    );
    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.json(rows);
  });

  // Immutable Audit Logs Inspector for Admin
  app.get('/api/admin/audit-logs', auth, requireRole('admin'), async (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const offset = Math.max(Number(req.query.offset) || (page - 1) * limit, 0);
    const { entity, actorId } = req.query;

    const { rows } = await db.query(
      `SELECT * FROM audit_logs
       WHERE ($1::text IS NULL OR entity = $1)
         AND ($2::uuid IS NULL OR actor_id = $2)
       ORDER BY created_at DESC
       LIMIT $3 OFFSET $4`,
      [entity || null, actorId || null, limit, offset]
    );

    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.json(rows);
  });
}

if (require.main === module) runService({ name: 'auth-service', port: Number(opt('PORT', 3001)), sqlFiles: [path.join(__dirname, '..', 'sql', 'init.sql')], setup });
module.exports = { setup };
