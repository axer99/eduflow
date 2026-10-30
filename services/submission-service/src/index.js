const path = require('path');
const { runService, authenticate, requireRole, addEvent, createStorage, applyRoster, ROSTER_SQL, opt, required, HttpError, z } = require('@eduflow/common');

async function setup({ app, db, broker, jwtSecret, log }) {
  const storage = createStorage({
    endpoint: required('MINIO_URL'), publicEndpoint: opt('MINIO_PUBLIC_URL', required('MINIO_URL')),
    accessKey: required('MINIO_ROOT_USER'), secretKey: required('MINIO_ROOT_PASSWORD'),
    bucket: required('MINIO_BUCKET'), maxBytes: Number(opt('MAX_UPLOAD_BYTES', 20971520)), log });
  storage.ensureBucket().catch((e) => log.error({ err: e.message }, 'bucket setup failed'));
  const blockLate = opt('BLOCK_LATE_SUBMISSIONS', 'false') === 'true';
  const auth = authenticate(jwtSecret);

  // Local read models, fed by events (no call to other services, no foreign database access).
  await broker.consume({
    queue: 'submission-service.events', bindings: ['roster.updated', 'resource.published'], db,
    handler: async (env, c) => {
      if (env.type === 'roster.updated') return applyRoster(env, c);
      const d = env.data;
      if (d.kind !== 'tp') return;
      await c.query(`INSERT INTO resources_local (resource_id, subject_id, teacher_id, kind, title, deadline) VALUES ($1,$2,$3,$4,$5,$6)
                     ON CONFLICT (resource_id) DO UPDATE SET title = EXCLUDED.title, deadline = EXCLUDED.deadline`,
        [d.resourceId, d.subjectId, d.teacherId, d.kind, d.title, d.deadline]);
    },
  });

  const loadTp = async (resourceId) => {
    const r = (await db.query('SELECT * FROM resources_local WHERE resource_id = $1', [resourceId])).rows[0];
    if (!r) throw new HttpError(404, 'tp_not_found');
    return r;
  };
  const assertEnrolled = async (subjectId, studentId) => {
    if (!(await db.query('SELECT 1 FROM rosters WHERE subject_id = $1 AND student_id = $2', [subjectId, studentId])).rowCount) throw new HttpError(403, 'not_enrolled');
  };

  app.post('/api/submissions/upload-url', auth, requireRole('student'), async (req, res) => {
    const b = z.object({ resourceId: z.string().uuid(), fileName: z.string().min(1), size: z.number().int().positive() }).parse(req.body);
    const tp = await loadTp(b.resourceId);
    await assertEnrolled(tp.subject_id, req.user.sub);
    storage.validate(b.fileName, b.size);
    const fileKey = storage.makeKey(`submissions/${b.resourceId}/${req.user.sub}`, b.fileName);
    res.json({ uploadUrl: await storage.presignPut(fileKey), fileKey });
  });

  // Receipt: server clock decides ON_TIME / LATE; new version each time; event goes through the outbox.
  app.post('/api/submissions', auth, requireRole('student'), async (req, res) => {
    const b = z.object({ resourceId: z.string().uuid(), fileKey: z.string().min(1), fileName: z.string().min(1) }).parse(req.body);
    const tp = await loadTp(b.resourceId);
    await assertEnrolled(tp.subject_id, req.user.sub);
    if (!b.fileKey.startsWith(`submissions/${b.resourceId}/${req.user.sub}/`)) throw new HttpError(403, 'foreign_file_key');
    const now = new Date();
    const isLate = !!tp.deadline && now > new Date(tp.deadline);
    if (isLate && blockLate) throw new HttpError(403, 'deadline_passed');
    await storage.stat(b.fileKey);
    const receipt = await db.tx(async (c) => {
      const sub = (await c.query(
        `INSERT INTO submissions (resource_id, student_id, status) VALUES ($1,$2,$3)
         ON CONFLICT (resource_id, student_id) DO UPDATE SET status = EXCLUDED.status RETURNING id`,
        [b.resourceId, req.user.sub, isLate ? 'LATE' : 'ON_TIME'])).rows[0];
      const version = (await c.query('SELECT COALESCE(MAX(version), 0) + 1 AS v FROM submission_versions WHERE submission_id = $1', [sub.id])).rows[0].v;
      await c.query('INSERT INTO submission_versions (submission_id, version, file_key, file_name, submitted_at, is_late) VALUES ($1,$2,$3,$4,$5,$6)',
        [sub.id, version, b.fileKey, b.fileName, now, isLate]);
      await addEvent(c, 'submission.created', { submissionId: sub.id, resourceId: b.resourceId, subjectId: tp.subject_id, teacherId: tp.teacher_id, studentId: req.user.sub, version, isLate });
      return { submissionId: sub.id, version, status: isLate ? 'LATE' : 'ON_TIME', submittedAt: now.toISOString() };
    });
    res.status(201).json(receipt);
  });

  app.get('/api/submissions/mine', auth, requireRole('student'), async (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const offset = Math.max(Number(req.query.offset) || (page - 1) * limit, 0);
    const { rows } = await db.query(
      `SELECT s.id, s.resource_id, s.status, l.title, v.version, v.submitted_at
       FROM submissions s LEFT JOIN resources_local l ON l.resource_id = s.resource_id
       JOIN LATERAL (SELECT * FROM submission_versions WHERE submission_id = s.id ORDER BY version DESC LIMIT 1) v ON true
       WHERE s.student_id = $1 ORDER BY v.submitted_at DESC LIMIT $2 OFFSET $3`, [req.user.sub, limit, offset]);
    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.json(rows);
  });

  // Teacher view: who submitted (latest version) and who did not.
  app.get('/api/submissions', auth, requireRole('teacher', 'admin'), async (req, res) => {
    const { resourceId } = z.object({ resourceId: z.string().uuid() }).parse(req.query);
    const tp = await loadTp(resourceId);
    if (req.user.role === 'teacher' && tp.teacher_id !== req.user.sub) throw new HttpError(403, 'forbidden');
    const submitted = (await db.query(
      `SELECT s.id, s.student_id, s.status, v.version, v.submitted_at FROM submissions s
       JOIN LATERAL (SELECT * FROM submission_versions WHERE submission_id = s.id ORDER BY version DESC LIMIT 1) v ON true
       WHERE s.resource_id = $1 ORDER BY v.submitted_at`, [resourceId])).rows;
    const missing = (await db.query(
      `SELECT DISTINCT r.student_id FROM rosters r WHERE r.subject_id = $1
       AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.resource_id = $2 AND s.student_id = r.student_id)`, [tp.subject_id, resourceId])).rows.map((r) => r.student_id);
    res.json({ resource: tp, submitted, missing });
  });

  app.get('/api/submissions/:id/download', auth, async (req, res) => {
    const s = (await db.query('SELECT s.*, l.teacher_id FROM submissions s LEFT JOIN resources_local l ON l.resource_id = s.resource_id WHERE s.id = $1', [req.params.id])).rows[0];
    if (!s) throw new HttpError(404, 'not_found');
    const { role, sub } = req.user;
    if (!(role === 'admin' || (role === 'teacher' && s.teacher_id === sub) || (role === 'student' && s.student_id === sub))) throw new HttpError(403, 'forbidden');
    const v = (await db.query('SELECT * FROM submission_versions WHERE submission_id = $1 AND ($2::int IS NULL OR version = $2) ORDER BY version DESC LIMIT 1', [s.id, req.query.version || null])).rows[0];
    res.json({ url: await storage.presignGet(v.file_key), fileName: v.file_name, version: v.version });
  });
}
if (require.main === module) runService({ name: 'submission-service', port: Number(opt('PORT', 3005)), sqlFiles: [ROSTER_SQL, path.join(__dirname, '..', 'sql', 'init.sql')], setup });
module.exports = { setup };
