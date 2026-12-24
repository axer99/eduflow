const path = require('path');
const cron = require('node-cron');
const { runService, authenticate, requireRole, addEvent, createStorage, applyRoster, ROSTER_SQL, opt, required, HttpError, z } = require('@eduflow/common');

async function setup({ app, db, broker, jwtSecret, log }) {
  const storage = createStorage({
    endpoint: required('MINIO_URL'), publicEndpoint: opt('MINIO_PUBLIC_URL', required('MINIO_URL')),
    accessKey: required('MINIO_ROOT_USER'), secretKey: required('MINIO_ROOT_PASSWORD'),
    bucket: required('MINIO_BUCKET'), maxBytes: Number(opt('MAX_UPLOAD_BYTES', 20971520)), log });
  storage.ensureBucket().catch((e) => log.error({ err: e.message }, 'bucket setup failed'));
  const auth = authenticate(jwtSecret);

  await broker.consume({
    queue: 'resource-service.events',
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

  // 1) ask for a presigned upload URL (the browser then PUTs the file straight to MinIO)
  app.post('/api/resources/upload-url', auth, requireRole('teacher'), async (req, res) => {
    const b = z.object({ fileName: z.string().min(1), size: z.number().int().positive() }).parse(req.body);
    storage.validate(b.fileName, b.size);
    const fileKey = storage.makeKey(`resources/${req.user.sub}`, b.fileName);
    res.json({ uploadUrl: await storage.presignPut(fileKey), fileKey });
  });
  // 2) confirm: verify the object exists, then write row + outbox event in ONE transaction
  app.post('/api/resources', auth, requireRole('teacher'), async (req, res) => {
    const b = z.object({
      subjectId: z.string().uuid(), kind: z.enum(['course', 'td', 'tp']), title: z.string().min(2),
      fileKey: z.string().min(1), fileName: z.string().min(1), deadline: z.string().datetime().optional(),
    }).parse(req.body);
    if (!b.fileKey.startsWith(`resources/${req.user.sub}/`)) throw new HttpError(403, 'foreign_file_key');
    if (b.kind === 'tp' && !b.deadline) throw new HttpError(422, 'deadline_required_for_tp');

    // Ownership check: teacher must own the subject
    const subj = (await db.query('SELECT teacher_id FROM subjects WHERE id = $1', [b.subjectId])).rows[0];
    if (!subj) throw new HttpError(404, 'subject_not_found');
    if (subj.teacher_id !== req.user.sub) throw new HttpError(403, 'not_subject_owner');

    await storage.stat(b.fileKey);
    const r = await db.tx(async (c) => {
      const { rows } = await c.query(
        'INSERT INTO resources (subject_id, teacher_id, kind, title, file_key, file_name, deadline) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',
        [b.subjectId, req.user.sub, b.kind, b.title, b.fileKey, b.fileName, b.deadline || null]);
      const x = rows[0];
      await addEvent(c, 'resource.published', { resourceId: x.id, subjectId: x.subject_id, teacherId: x.teacher_id, kind: x.kind, title: x.title, deadline: x.deadline });
      return x;
    });
    res.status(201).json(r);
  });
  app.get('/api/resources', auth, async (req, res) => {
    const { role, sub } = req.user; const subjectId = req.query.subjectId || null;
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const offset = Math.max(Number(req.query.offset) || (page - 1) * limit, 0);

    const q = role === 'student'
      ? ['SELECT r.* FROM resources r WHERE r.subject_id IN (SELECT subject_id FROM rosters WHERE student_id = $1) AND ($2::uuid IS NULL OR r.subject_id = $2) ORDER BY r.created_at DESC LIMIT $3 OFFSET $4', [sub, subjectId, limit, offset]]
      : role === 'teacher' ? ['SELECT * FROM resources WHERE teacher_id = $1 AND ($2::uuid IS NULL OR subject_id = $2) ORDER BY created_at DESC LIMIT $3 OFFSET $4', [sub, subjectId, limit, offset]]
        : ['SELECT * FROM resources WHERE ($1::uuid IS NULL OR subject_id = $1) ORDER BY created_at DESC LIMIT $2 OFFSET $3', [subjectId, limit, offset]];
    const { rows } = await db.query(...q);
    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.json(rows);
  });
  app.get('/api/resources/:id/download', auth, async (req, res) => {
    const { rows } = await db.query('SELECT * FROM resources WHERE id = $1', [req.params.id]);
    const r = rows[0]; if (!r) throw new HttpError(404, 'not_found');
    const { role, sub } = req.user;
    const allowed = role === 'admin' || (role === 'teacher' && r.teacher_id === sub) ||
      (role === 'student' && (await db.query('SELECT 1 FROM rosters WHERE subject_id = $1 AND student_id = $2', [r.subject_id, sub])).rowCount > 0);
    if (!allowed) throw new HttpError(403, 'forbidden');
    const isInlinePdf = req.query.inline === '1' && r.file_name?.toLowerCase().endsWith('.pdf');
    const respHeaders = isInlinePdf
      ? { 'response-content-disposition': `inline; filename="${r.file_name.replace(/"/g, '')}"`, 'response-content-type': 'application/pdf' }
      : undefined;
    res.json({ url: await storage.presignGet(r.file_key, 300, respHeaders), fileName: r.file_name });
  });

  // Deadline reminders: TP due within 24h, once per resource (same transaction as the outbox event).
  cron.schedule('*/5 * * * *', async () => {
    try {
      await db.tx(async (c) => {
        const { rows } = await c.query("UPDATE resources SET reminded = true WHERE kind = 'tp' AND NOT reminded AND deadline BETWEEN now() AND now() + interval '24 hours' RETURNING *");
        for (const r of rows) await addEvent(c, 'deadline.reminder', { resourceId: r.id, subjectId: r.subject_id, title: r.title, deadline: r.deadline });
      });
    } catch (e) { log.warn({ err: e.message }, 'reminder job failed'); }
  });
}
if (require.main === module) runService({ name: 'resource-service', port: Number(opt('PORT', 3003)), sqlFiles: [ROSTER_SQL, path.join(__dirname, '..', 'sql', 'init.sql')], setup });
module.exports = { setup };
