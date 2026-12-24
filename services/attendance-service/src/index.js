const path = require('path');
const Redis = require('ioredis');
const { randomBytes } = require('crypto');
const { runService, authenticate, requireRole, addEvent, recordAudit, applyRoster, ROSTER_SQL, opt, required, HttpError, z } = require('@eduflow/common');

const QR_TTL = 15; // Rotating TOTP-style token every 15s to prevent photo sharing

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

    const subj = (await db.query('SELECT teacher_id FROM subjects WHERE id = $1', [subjectId])).rows[0];
    if (!subj) throw new HttpError(404, 'subject_not_found');
    if (subj.teacher_id !== req.user.sub) throw new HttpError(403, 'not_subject_owner');

    await guard(() => redis.ping());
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

  // Dynamic QR: Token rotated every 15s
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
    const clientIp = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'local';
    const s = (await db.query('SELECT * FROM sessions WHERE id = $1', [sessionId])).rows[0];
    if (!s) throw new HttpError(404, 'session_not_found');
    if (s.status !== 'open') throw new HttpError(409, 'session_closed');
    const valid = await guard(() => redis.get(`qr:${sessionId}`));
    if (!valid || valid !== token) throw new HttpError(410, 'qr_expired');
    const enrolled = await db.query('SELECT 1 FROM rosters WHERE subject_id = $1 AND student_id = $2', [s.subject_id, req.user.sub]);
    if (!enrolled.rowCount) throw new HttpError(403, 'not_enrolled');
    if (process.env.PROXY_GUARD === 'true') {
      const sameIp = await db.query('SELECT 1 FROM attendance WHERE session_id = $1 AND client_ip = $2 AND student_id <> $3', [sessionId, clientIp, req.user.sub]);
      if (sameIp.rowCount) throw new HttpError(409, 'ip_already_used');
    }
    await db.tx(async (c) => {
      const r = await c.query("INSERT INTO attendance (session_id, student_id, status, client_ip) VALUES ($1,$2,'present',$3) ON CONFLICT (session_id, student_id) DO NOTHING", [sessionId, req.user.sub, clientIp]);
      if (r.rowCount === 0) throw new HttpError(409, 'already_scanned');
      await addEvent(c, 'attendance.recorded', { sessionId, subjectId: s.subject_id, studentId: req.user.sub, scannedAt: new Date().toISOString(), clientIp });
    });
    res.json({ status: 'present' });
  });

  // Manual Attendance Override for Teachers
  app.put('/api/attendance/sessions/:id/override', auth, requireRole('teacher', 'admin'), async (req, res) => {
    const schema = z.object({
      studentId: z.string().uuid(),
      status: z.enum(['present', 'absent', 'excused']),
    });
    const { studentId, status } = schema.parse(req.body);
    const clientIp = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'local';

    const s = (await db.query('SELECT * FROM sessions WHERE id = $1', [req.params.id])).rows[0];
    if (!s) throw new HttpError(404, 'session_not_found');
    if (req.user.role === 'teacher' && s.teacher_id !== req.user.sub) throw new HttpError(403, 'not_session_owner');

    const result = await db.tx(async (c) => {
      const oldRec = (await c.query('SELECT status FROM attendance WHERE session_id = $1 AND student_id = $2', [s.id, studentId])).rows[0];
      await c.query(
        `INSERT INTO attendance (session_id, student_id, status, client_ip, scanned_at)
         VALUES ($1, $2, $3, $4, now())
         ON CONFLICT (session_id, student_id) DO UPDATE SET status = EXCLUDED.status, client_ip = EXCLUDED.client_ip`,
        [s.id, studentId, status, clientIp]
      );

      if (status === 'present') {
        await addEvent(c, 'attendance.recorded', { sessionId: s.id, subjectId: s.subject_id, studentId, scannedAt: new Date().toISOString() });
      } else if (status === 'excused') {
        await addEvent(c, 'attendance.excused', { sessionId: s.id, subjectId: s.subject_id, studentId });
      } else if (status === 'absent') {
        await addEvent(c, 'attendance.absent', { sessionId: s.id, subjectId: s.subject_id, studentId });
      }

      await recordAudit(c, {
        actorId: req.user.sub,
        role: req.user.role,
        action: 'ATTENDANCE_OVERRIDE',
        entity: 'attendance',
        entityId: `${s.id}:${studentId}`,
        oldValue: oldRec ? { status: oldRec.status } : null,
        newValue: { status },
        ip: clientIp,
      });

      return { sessionId: s.id, studentId, status };
    });

    res.json(result);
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
    const { rows } = await db.query('SELECT student_id, status, scanned_at, client_ip FROM attendance WHERE session_id = $1 ORDER BY scanned_at LIMIT $2 OFFSET $3', [req.params.id, limit, offset]);
    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.json(rows);
  });

  // Absence Justifications Workflow
  app.post('/api/attendance/justifications', auth, requireRole('student'), async (req, res) => {
    const schema = z.object({
      sessionId: z.string().uuid(),
      reason: z.string().min(5).max(1000),
      fileKey: z.string().optional(),
      fileName: z.string().optional(),
    });
    const { sessionId, reason, fileKey, fileName } = schema.parse(req.body);

    const att = (await db.query('SELECT status FROM attendance WHERE session_id = $1 AND student_id = $2', [sessionId, req.user.sub])).rows[0];
    if (!att || att.status !== 'absent') {
      throw new HttpError(400, 'absence_record_not_found_or_not_absent');
    }

    const { rows } = await db.query(
      `INSERT INTO absence_justifications (session_id, student_id, reason, file_key, file_name, status)
       VALUES ($1, $2, $3, $4, $5, 'PENDING')
       RETURNING *`,
      [sessionId, req.user.sub, reason, fileKey || null, fileName || null]
    );

    res.status(201).json(rows[0]);
  });

  app.get('/api/attendance/justifications', auth, async (req, res) => {
    const { role, sub } = req.user;
    let query = '';
    let params = [];

    if (role === 'student') {
      query = `SELECT j.*, s.subject_id, sub.name as subject_name, s.opened_at as session_date
               FROM absence_justifications j
               JOIN sessions s ON s.id = j.session_id
               LEFT JOIN subjects sub ON sub.id = s.subject_id
               WHERE j.student_id = $1
               ORDER BY j.submitted_at DESC`;
      params = [sub];
    } else if (role === 'teacher') {
      query = `SELECT j.*, s.subject_id, sub.name as subject_name, s.opened_at as session_date
               FROM absence_justifications j
               JOIN sessions s ON s.id = j.session_id
               JOIN subjects sub ON sub.id = s.subject_id
               WHERE sub.teacher_id = $1
               ORDER BY j.submitted_at DESC`;
      params = [sub];
    } else {
      query = `SELECT j.*, s.subject_id, sub.name as subject_name, s.opened_at as session_date
               FROM absence_justifications j
               JOIN sessions s ON s.id = j.session_id
               LEFT JOIN subjects sub ON sub.id = s.subject_id
               ORDER BY j.submitted_at DESC`;
    }

    const { rows } = await db.query(query, params);
    res.json(rows);
  });

  app.put('/api/attendance/justifications/:id', auth, requireRole('teacher', 'admin'), async (req, res) => {
    const schema = z.object({
      status: z.enum(['APPROVED', 'REJECTED']),
      comment: z.string().max(1000).optional(),
    });
    const { status, comment } = schema.parse(req.body);

    const just = (await db.query(
      `SELECT j.*, s.subject_id, s.teacher_id
       FROM absence_justifications j
       JOIN sessions s ON s.id = j.session_id
       WHERE j.id = $1`,
      [req.params.id]
    )).rows[0];

    if (!just) throw new HttpError(404, 'justification_not_found');
    if (req.user.role === 'teacher' && just.teacher_id !== req.user.sub) {
      throw new HttpError(403, 'not_subject_owner');
    }

    const updated = await db.tx(async (c) => {
      const { rows } = await c.query(
        `UPDATE absence_justifications
         SET status = $1, teacher_comment = $2, reviewed_at = now()
         WHERE id = $3
         RETURNING *`,
        [status, comment || null, req.params.id]
      );

      if (status === 'APPROVED') {
        await c.query(
          "UPDATE attendance SET status = 'excused' WHERE session_id = $1 AND student_id = $2",
          [just.session_id, just.student_id]
        );
        await addEvent(c, 'attendance.excused', {
          sessionId: just.session_id,
          subjectId: just.subject_id,
          studentId: just.student_id,
          justificationId: just.id,
        });
      }

      await recordAudit(c, {
        actorId: req.user.sub,
        role: req.user.role,
        action: 'JUSTIFICATION_REVIEW',
        entity: 'absence_justification',
        entityId: just.id,
        oldValue: { status: just.status },
        newValue: { status, comment },
      });

      return rows[0];
    });

    res.json(updated);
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
        s.closed_at,
        j.id AS justification_id,
        j.status AS justification_status,
        j.reason AS justification_reason,
        j.teacher_comment AS justification_comment
      FROM attendance a 
      JOIN sessions s ON s.id = a.session_id 
      LEFT JOIN subjects sub ON sub.id = s.subject_id
      LEFT JOIN absence_justifications j ON j.session_id = a.session_id AND j.student_id = a.student_id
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
        COUNT(a.session_id) FILTER (WHERE a.status = 'absent') AS absent_count,
        COUNT(a.session_id) FILTER (WHERE a.status = 'excused') AS excused_count
      FROM (SELECT DISTINCT subject_id, student_id FROM rosters WHERE student_id = $1) r
      LEFT JOIN subjects sub ON sub.id = r.subject_id
      LEFT JOIN sessions s ON s.subject_id = r.subject_id
      LEFT JOIN attendance a ON a.session_id = s.id AND a.student_id = r.student_id
      GROUP BY r.subject_id, sub.name
      ORDER BY sub.name ASC
    `, [req.user.sub]);

    const totalAbsences = summary.reduce((acc, s) => acc + Number(s.absent_count), 0);
    const totalExcused = summary.reduce((acc, s) => acc + Number(s.excused_count), 0);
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
        excusedCount: Number(s.excused_count),
      })),
      totalAbsences,
      totalExcused,
      totalSessions,
    });
  });
}

if (require.main === module) runService({ name: 'attendance-service', port: Number(opt('PORT', 3004)), sqlFiles: [ROSTER_SQL, path.join(__dirname, '..', 'sql', 'init.sql')], setup });
module.exports = { setup };
