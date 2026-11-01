const path = require('path');
const Redis = require('ioredis');
const { randomBytes } = require('crypto');
const { runService, authenticate, requireRole, addEvent, applyRoster, ROSTER_SQL, opt, required, HttpError, z } = require('@eduflow/common');

const QR_TTL = 30; // seconds

async function setup({ app, db, broker, jwtSecret, log }) {
  const redis = new Redis(required('REDIS_URL'), { maxRetriesPerRequest: 1, enableOfflineQueue: false });
  redis.on('error', (e) => log.warn({ err: e.message }, 'redis error'));
  const guard = async (fn) => { try { return await fn(); } catch { throw new HttpError(503, 'qr_store_unavailable'); } };
  const auth = authenticate(jwtSecret);
  await broker.consume({
    queue: 'attendance-service.events',
    bindings: ['roster.updated', 'subject.created'],
    db,
    handler: async (env, c) => {
      if (env.type === 'roster.updated') return applyRoster(env, c);
      if (env.type === 'subject.created') {
        const d = env.data;
        await c.query(`INSERT INTO subjects (id, teacher_id, name) VALUES ($1,$2,$3)
                       ON CONFLICT (id) DO UPDATE SET teacher_id = EXCLUDED.teacher_id, name = EXCLUDED.name`,
          [d.subjectId, d.teacherId, d.name]);
      }
    },
  });

  app.post('/api/attendance/sessions', auth, requireRole('teacher'), async (req, res) => {
    const { subjectId } = z.object({ subjectId: z.string().uuid() }).parse(req.body);

    // Ownership check: teacher must own the subject
    const subj = (await db.query('SELECT teacher_id FROM subjects WHERE id = $1', [subjectId])).rows[0];
    if (!subj) throw new HttpError(404, 'subject_not_found');
    if (subj.teacher_id !== req.user.sub) throw new HttpError(403, 'not_subject_owner');

    await guard(() => redis.ping()); // cannot start a session without the QR store (503)
    const open = await db.query("SELECT 1 FROM sessions WHERE subject_id = $1 AND status = 'open'", [subjectId]);
    if (open.rowCount) throw new HttpError(409, 'session_already_open');
    const { rows } = await db.query('INSERT INTO sessions (subject_id, teacher_id) VALUES ($1,$2) RETURNING *', [subjectId, req.user.sub]);
    res.status(201).json(rows[0]);
  });

  app.get('/api/attendance/sessions/active', auth, requireRole('teacher'), async (req, res) => {
    const { subjectId } = req.query;
    if (!subjectId) throw new HttpError(400, 'subject_id_required');
    const s = (await db.query("SELECT * FROM sessions WHERE subject_id = $1 AND teacher_id = $2 AND status = 'open' ORDER BY opened_at DESC LIMIT 1", [subjectId, req.user.sub])).rows[0];
    if (!s) return res.status(404).json({ error: 'no_active_session' });
    res.json(s);
  });

  // The teacher UI polls this every ~20 s. One shared token per session, rotated every 30 s.
  app.get('/api/attendance/sessions/:id/qr', auth, requireRole('teacher'), async (req, res) => {
    const s = (await db.query("SELECT * FROM sessions WHERE id = $1 AND status = 'open'", [req.params.id])).rows[0];
    if (!s || s.teacher_id !== req.user.sub) throw new HttpError(404, 'session_not_found');
    const key = `qr:${s.id}`;
    const out = await guard(async () => {
      await redis.set(key, randomBytes(16).toString('hex'), 'EX', QR_TTL, 'NX');
      return { token: await redis.get(key), expiresIn: await redis.ttl(key) };
    });
    res.json({ sessionId: s.id, ...out });
  });

  app.post('/api/attendance/scan', auth, requireRole('student'), async (req, res) => {
    const { sessionId, token } = z.object({ sessionId: z.string().uuid(), token: z.string().min(8) }).parse(req.body);
    const s = (await db.query('SELECT * FROM sessions WHERE id = $1', [sessionId])).rows[0];
    if (!s) throw new HttpError(404, 'session_not_found');
    if (s.status !== 'open') throw new HttpError(409, 'session_closed');
    const valid = await guard(() => redis.get(`qr:${sessionId}`));
    if (!valid || valid !== token) throw new HttpError(410, 'qr_expired');
    const enrolled = await db.query('SELECT 1 FROM rosters WHERE subject_id = $1 AND student_id = $2', [s.subject_id, req.user.sub]);
    if (!enrolled.rowCount) throw new HttpError(403, 'not_enrolled');
    await db.tx(async (c) => {
      const r = await c.query("INSERT INTO attendance (session_id, student_id, status) VALUES ($1,$2,'present') ON CONFLICT (session_id, student_id) DO NOTHING", [sessionId, req.user.sub]);
      if (r.rowCount === 0) throw new HttpError(409, 'already_scanned');
      await addEvent(c, 'attendance.recorded', { sessionId, subjectId: s.subject_id, studentId: req.user.sub, scannedAt: new Date().toISOString() });
    });
    res.json({ status: 'present' });
  });

  app.post('/api/attendance/sessions/:id/close', auth, requireRole('teacher'), async (req, res) => {
    const absent = await db.tx(async (c) => {
      const s = (await c.query("UPDATE sessions SET status = 'closed', closed_at = now() WHERE id = $1 AND teacher_id = $2 AND status = 'open' RETURNING *", [req.params.id, req.user.sub])).rows[0];
      if (!s) throw new HttpError(409, 'session_not_open');
      const { rows } = await c.query(
        `INSERT INTO attendance (session_id, student_id, status)
         SELECT $1, r.student_id, 'absent' FROM (SELECT DISTINCT student_id FROM rosters WHERE subject_id = $2) r
         ON CONFLICT (session_id, student_id) DO NOTHING RETURNING student_id`, [s.id, s.subject_id]);
      for (const r of rows) await addEvent(c, 'attendance.absent', { sessionId: s.id, subjectId: s.subject_id, studentId: r.student_id });
      return rows.length;
    });
    redis.del(`qr:${req.params.id}`).catch(() => {});
    res.json({ closed: true, absent });
  });

  app.get('/api/attendance/sessions/:id', auth, requireRole('teacher', 'admin'), async (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const offset = Math.max(Number(req.query.offset) || (page - 1) * limit, 0);
    const { rows } = await db.query('SELECT student_id, status, scanned_at FROM attendance WHERE session_id = $1 ORDER BY scanned_at LIMIT $2 OFFSET $3', [req.params.id, limit, offset]);
    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.json(rows);
  });
  app.get('/api/attendance/me', auth, requireRole('student'), async (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 200);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const offset = Math.max(Number(req.query.offset) || (page - 1) * limit, 0);

    const { rows: records } = await db.query(`
      SELECT 
        a.session_id, 
        s.subject_id, 
        COALESCE(sub.name, 'Matière') AS subject_name,
        a.status, 
        a.scanned_at,
        s.opened_at,
        s.closed_at
      FROM attendance a 
      JOIN sessions s ON s.id = a.session_id 
      LEFT JOIN subjects sub ON sub.id = s.subject_id
      WHERE a.student_id = $1 
      ORDER BY COALESCE(s.opened_at, a.scanned_at) DESC 
      LIMIT $2 OFFSET $3
    `, [req.user.sub, limit, offset]);

    const { rows: summary } = await db.query(`
      SELECT 
        r.subject_id,
        COALESCE(sub.name, 'Matière') AS subject_name,
        COUNT(a.session_id) AS total_sessions,
        COUNT(a.session_id) FILTER (WHERE a.status = 'present') AS present_count,
        COUNT(a.session_id) FILTER (WHERE a.status = 'absent') AS absent_count
      FROM (SELECT DISTINCT subject_id, student_id FROM rosters WHERE student_id = $1) r
      LEFT JOIN subjects sub ON sub.id = r.subject_id
      LEFT JOIN sessions s ON s.subject_id = r.subject_id
      LEFT JOIN attendance a ON a.session_id = s.id AND a.student_id = r.student_id
      GROUP BY r.subject_id, sub.name
      ORDER BY sub.name ASC
    `, [req.user.sub]);

    const totalAbsences = summary.reduce((acc, s) => acc + Number(s.absent_count), 0);
    const totalSessions = summary.reduce((acc, s) => acc + Number(s.total_sessions), 0);

    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.json({
      records,
      summary: summary.map((s) => ({
        subjectId: s.subject_id,
        subjectName: s.subject_name,
        totalSessions: Number(s.total_sessions),
        presentCount: Number(s.present_count),
        absentCount: Number(s.absent_count),
      })),
      totalAbsences,
      totalSessions,
    });
  });
}
if (require.main === module) runService({ name: 'attendance-service', port: Number(opt('PORT', 3004)), sqlFiles: [ROSTER_SQL, path.join(__dirname, '..', 'sql', 'init.sql')], setup });
module.exports = { setup };
