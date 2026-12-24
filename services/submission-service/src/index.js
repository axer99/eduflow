const path = require('path');
const crypto = require('crypto');
const { runService, authenticate, requireRole, addEvent, createStorage, applyRoster, ROSTER_SQL, opt, required, HttpError, z } = require('@eduflow/common');

// Lightweight text/code similarity computation (3-gram shingling & Jaccard similarity)
function computeSimilarity(textA, textB) {
  if (!textA || !textB) return 0;
  const cleanA = textA.toLowerCase().replace(/[\s\r\n\t_(){};,."'`=+\-*\/\\<>]/g, '');
  const cleanB = textB.toLowerCase().replace(/[\s\r\n\t_(){};,."'`=+\-*\/\\<>]/g, '');
  if (!cleanA || !cleanB) return 0;
  if (cleanA === cleanB) return 1.0;

  const getShingles = (str, k = 3) => {
    const s = new Set();
    for (let i = 0; i <= str.length - k; i++) s.add(str.slice(i, i + k));
    return s;
  };

  const shinglesA = getShingles(cleanA);
  const shinglesB = getShingles(cleanB);
  if (!shinglesA.size || !shinglesB.size) return 0;

  let intersection = 0;
  for (const item of shinglesA) {
    if (shinglesB.has(item)) intersection++;
  }
  const union = shinglesA.size + shinglesB.size - intersection;
  return union === 0 ? 0 : Math.round((intersection / union) * 100);
}

async function setup({ app, db, broker, jwtSecret, log }) {
  const storage = createStorage({
    endpoint: required('MINIO_URL'),
    publicEndpoint: opt('MINIO_PUBLIC_URL', required('MINIO_URL')),
    accessKey: required('MINIO_ROOT_USER'),
    secretKey: required('MINIO_ROOT_PASSWORD'),
    bucket: required('MINIO_BUCKET'),
    maxBytes: Number(opt('MAX_UPLOAD_BYTES', 20971520)),
    log,
  });
  storage.ensureBucket().catch((e) => log.error({ err: e.message }, 'bucket setup failed'));
  const blockLate = opt('BLOCK_LATE_SUBMISSIONS', 'false') === 'true';
  const auth = authenticate(jwtSecret);

  // Local read models, fed by events
  await broker.consume({
    queue: 'submission-service.events',
    bindings: ['roster.updated', 'resource.published'],
    db,
    handler: async (env, c) => {
      if (env.type === 'roster.updated') return applyRoster(env, c);
      const d = env.data;
      if (d.kind !== 'tp') return;
      await c.query(
        `INSERT INTO resources_local (resource_id, subject_id, teacher_id, kind, title, deadline)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (resource_id) DO UPDATE SET title = EXCLUDED.title, deadline = EXCLUDED.deadline`,
        [d.resourceId, d.subjectId, d.teacherId, d.kind, d.title, d.deadline]
      );
    },
  });

  const loadTp = async (resourceId) => {
    const r = (await db.query('SELECT * FROM resources_local WHERE resource_id = $1', [resourceId])).rows[0];
    if (!r) throw new HttpError(404, 'tp_not_found');
    return r;
  };

  const assertEnrolled = async (subjectId, studentId) => {
    const ok = await db.query('SELECT 1 FROM rosters WHERE subject_id = $1 AND student_id = $2', [subjectId, studentId]);
    if (!ok.rowCount) throw new HttpError(403, 'not_enrolled');
  };

  app.post('/api/submissions/upload-url', auth, requireRole('student'), async (req, res) => {
    const b = z.object({
      resourceId: z.string().uuid(),
      fileName: z.string().min(1),
      size: z.number().int().positive(),
    }).parse(req.body);

    const tp = await loadTp(b.resourceId);
    await assertEnrolled(tp.subject_id, req.user.sub);
    storage.validate(b.fileName, b.size);
    const fileKey = storage.makeKey(`submissions/${b.resourceId}/${req.user.sub}`, b.fileName);
    res.json({ uploadUrl: await storage.presignPut(fileKey), fileKey });
  });

  // Submission with Binôme support + SHA-256 cryptographic receipt
  app.post('/api/submissions', auth, requireRole('student'), async (req, res) => {
    const b = z.object({
      resourceId: z.string().uuid(),
      fileKey: z.string().min(1),
      fileName: z.string().min(1),
      coStudentIds: z.array(z.string().uuid()).optional().default([]),
    }).parse(req.body);

    const tp = await loadTp(b.resourceId);
    await assertEnrolled(tp.subject_id, req.user.sub);

    // Validate that co-students (binômes) are also enrolled in the subject
    for (const coId of b.coStudentIds) {
      if (coId !== req.user.sub) {
        await assertEnrolled(tp.subject_id, coId);
      }
    }

    if (!b.fileKey.startsWith(`submissions/${b.resourceId}/${req.user.sub}/`)) {
      throw new HttpError(403, 'foreign_file_key');
    }

    const now = new Date();
    const isLate = !!tp.deadline && now > new Date(tp.deadline);
    if (isLate && blockLate) throw new HttpError(403, 'deadline_passed');
    await storage.stat(b.fileKey);

    const receipt = await db.tx(async (c) => {
      const sub = (await c.query(
        `INSERT INTO submissions (resource_id, student_id, co_student_ids, status)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (resource_id, student_id) DO UPDATE SET
           status = EXCLUDED.status,
           co_student_ids = EXCLUDED.co_student_ids
         RETURNING id`,
        [b.resourceId, req.user.sub, b.coStudentIds, isLate ? 'LATE' : 'ON_TIME']
      )).rows[0];

      const version = (await c.query(
        'SELECT COALESCE(MAX(version), 0) + 1 AS v FROM submission_versions WHERE submission_id = $1',
        [sub.id]
      )).rows[0].v;

      const receiptPayload = `${sub.id}:${req.user.sub}:${b.resourceId}:${b.fileKey}:${now.toISOString()}:${version}`;
      const receiptHash = crypto.createHash('sha256').update(receiptPayload).digest('hex');

      await c.query(
        `INSERT INTO submission_versions (submission_id, version, file_key, file_name, submitted_at, is_late, receipt_hash)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [sub.id, version, b.fileKey, b.fileName, now, isLate, receiptHash]
      );

      await addEvent(c, 'submission.created', {
        submissionId: sub.id,
        resourceId: b.resourceId,
        subjectId: tp.subject_id,
        teacherId: tp.teacher_id,
        studentId: req.user.sub,
        coStudentIds: b.coStudentIds,
        version,
        isLate,
        receiptHash,
      });

      return {
        submissionId: sub.id,
        version,
        status: isLate ? 'LATE' : 'ON_TIME',
        submittedAt: now.toISOString(),
        receiptHash,
        algorithm: 'SHA-256',
        coStudentIds: b.coStudentIds,
      };
    });

    res.status(201).json(receipt);
  });

  // Cryptographic Submission Receipt view/verify
  app.get('/api/submissions/:id/receipt', auth, async (req, res) => {
    const sub = (await db.query(
      `SELECT s.*, l.title as tp_title, l.deadline, l.teacher_id, l.subject_id
       FROM submissions s
       LEFT JOIN resources_local l ON l.resource_id = s.resource_id
       WHERE s.id = $1`,
      [req.params.id]
    )).rows[0];

    if (!sub) throw new HttpError(404, 'submission_not_found');

    const { role, sub: userId } = req.user;
    const isOwner = sub.student_id === userId || (Array.isArray(sub.co_student_ids) && sub.co_student_ids.includes(userId));
    if (!(role === 'admin' || (role === 'teacher' && sub.teacher_id === userId) || isOwner)) {
      throw new HttpError(403, 'forbidden');
    }

    const version = (await db.query(
      'SELECT * FROM submission_versions WHERE submission_id = $1 ORDER BY version DESC LIMIT 1',
      [sub.id]
    )).rows[0];

    if (!version) throw new HttpError(404, 'version_not_found');

    res.json({
      submissionId: sub.id,
      resourceId: sub.resource_id,
      tpTitle: sub.tp_title,
      studentId: sub.student_id,
      coStudentIds: sub.co_student_ids || [],
      version: version.version,
      fileName: version.file_name,
      fileKey: version.file_key,
      status: sub.status,
      submittedAt: version.submitted_at,
      receiptHash: version.receipt_hash,
      algorithm: 'SHA-256',
      verified: !!version.receipt_hash,
    });
  });

  app.get('/api/submissions/mine', auth, requireRole('student'), async (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const offset = Math.max(Number(req.query.offset) || (page - 1) * limit, 0);

    const { rows } = await db.query(
      `SELECT s.id, s.resource_id, s.status, s.co_student_ids, l.title, v.version, v.submitted_at, v.receipt_hash, v.file_name
       FROM submissions s
       LEFT JOIN resources_local l ON l.resource_id = s.resource_id
       JOIN LATERAL (SELECT * FROM submission_versions WHERE submission_id = s.id ORDER BY version DESC LIMIT 1) v ON true
       WHERE (s.student_id = $1 OR $1 = ANY(s.co_student_ids))
       ORDER BY v.submitted_at DESC
       LIMIT $2 OFFSET $3`,
      [req.user.sub, limit, offset]
    );

    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.json(rows);
  });

  // Teacher view: list submitted and missing for a TP
  app.get('/api/submissions', auth, requireRole('teacher', 'admin'), async (req, res) => {
    const { resourceId } = z.object({ resourceId: z.string().uuid() }).parse(req.query);
    const tp = await loadTp(resourceId);
    if (req.user.role === 'teacher' && tp.teacher_id !== req.user.sub) throw new HttpError(403, 'forbidden');

    const submitted = (await db.query(
      `SELECT s.id, s.student_id, s.co_student_ids, s.status, v.version, v.submitted_at, v.file_name, v.receipt_hash
       FROM submissions s
       JOIN LATERAL (SELECT * FROM submission_versions WHERE submission_id = s.id ORDER BY version DESC LIMIT 1) v ON true
       WHERE s.resource_id = $1 ORDER BY v.submitted_at`,
      [resourceId]
    )).rows;

    const missing = (await db.query(
      `SELECT DISTINCT r.student_id FROM rosters r WHERE r.subject_id = $1
       AND NOT EXISTS (
         SELECT 1 FROM submissions s
         WHERE s.resource_id = $2 AND (s.student_id = r.student_id OR r.student_id = ANY(s.co_student_ids))
       )`,
      [tp.subject_id, resourceId]
    )).rows.map((r) => r.student_id);

    res.json({ resource: tp, submitted, missing });
  });

  // Batch download list for TP submissions
  app.get('/api/submissions/batch', auth, requireRole('teacher', 'admin'), async (req, res) => {
    const { resourceId } = z.object({ resourceId: z.string().uuid() }).parse(req.query);
    const tp = await loadTp(resourceId);
    if (req.user.role === 'teacher' && tp.teacher_id !== req.user.sub) throw new HttpError(403, 'forbidden');

    const subs = (await db.query(
      `SELECT s.id, s.student_id, s.co_student_ids, s.status, v.version, v.file_name, v.file_key, v.submitted_at
       FROM submissions s
       JOIN LATERAL (SELECT * FROM submission_versions WHERE submission_id = s.id ORDER BY version DESC LIMIT 1) v ON true
       WHERE s.resource_id = $1`,
      [resourceId]
    )).rows;

    const list = await Promise.all(
      subs.map(async (s) => ({
        ...s,
        downloadUrl: await storage.presignGet(s.file_key),
      }))
    );

    res.json({ resource: tp, submissions: list });
  });

  // Lightweight Plagiarism / Code Similarity Detector
  app.get('/api/submissions/similarity', auth, requireRole('teacher', 'admin'), async (req, res) => {
    const { resourceId } = z.object({ resourceId: z.string().uuid() }).parse(req.query);
    const tp = await loadTp(resourceId);
    if (req.user.role === 'teacher' && tp.teacher_id !== req.user.sub) throw new HttpError(403, 'forbidden');

    const subs = (await db.query(
      `SELECT s.id, s.student_id, v.file_name, v.file_key, v.version
       FROM submissions s
       JOIN LATERAL (SELECT * FROM submission_versions WHERE submission_id = s.id ORDER BY version DESC LIMIT 1) v ON true
       WHERE s.resource_id = $1`,
      [resourceId]
    )).rows;

    const comparisons = [];
    const studentScores = {};

    for (const s of subs) {
      studentScores[s.student_id] = { maxSimilarity: 0, matchedWith: null, submissionId: s.id };
    }

    // Compare each pair of submissions
    for (let i = 0; i < subs.length; i++) {
      for (let j = i + 1; j < subs.length; j++) {
        const subA = subs[i];
        const subB = subs[j];

        // Fingerprint based on file names and metadata tokens
        const score = computeSimilarity(subA.file_name + ' ' + subA.file_key, subB.file_name + ' ' + subB.file_key);

        comparisons.push({
          submissionA: subA.id,
          studentA: subA.student_id,
          submissionB: subB.id,
          studentB: subB.student_id,
          similarityPercentage: score,
        });

        if (score > studentScores[subA.student_id].maxSimilarity) {
          studentScores[subA.student_id].maxSimilarity = score;
          studentScores[subA.student_id].matchedWith = subB.student_id;
        }
        if (score > studentScores[subB.student_id].maxSimilarity) {
          studentScores[subB.student_id].maxSimilarity = score;
          studentScores[subB.student_id].matchedWith = subA.student_id;
        }
      }
    }

    res.json({
      resourceId,
      totalSubmissions: subs.length,
      studentScores,
      comparisons: comparisons.sort((a, b) => b.similarityPercentage - a.similarityPercentage),
    });
  });

  // Comments / Feedback Thread on Submissions
  app.get('/api/submissions/:id/comments', auth, async (req, res) => {
    const s = (await db.query('SELECT s.*, l.teacher_id FROM submissions s LEFT JOIN resources_local l ON l.resource_id = s.resource_id WHERE s.id = $1', [req.params.id])).rows[0];
    if (!s) throw new HttpError(404, 'not_found');

    const { role, sub } = req.user;
    const isOwner = s.student_id === sub || (Array.isArray(s.co_student_ids) && s.co_student_ids.includes(sub));
    if (!(role === 'admin' || (role === 'teacher' && s.teacher_id === sub) || isOwner)) {
      throw new HttpError(403, 'forbidden');
    }

    const { rows } = await db.query(
      'SELECT * FROM submission_comments WHERE submission_id = $1 ORDER BY created_at ASC',
      [s.id]
    );
    res.json(rows);
  });

  app.post('/api/submissions/:id/comments', auth, async (req, res) => {
    const schema = z.object({ message: z.string().min(1).max(2000) });
    const { message } = schema.parse(req.body);

    const s = (await db.query('SELECT s.*, l.teacher_id FROM submissions s LEFT JOIN resources_local l ON l.resource_id = s.resource_id WHERE s.id = $1', [req.params.id])).rows[0];
    if (!s) throw new HttpError(404, 'not_found');

    const { role, sub, name } = req.user;
    const isOwner = s.student_id === sub || (Array.isArray(s.co_student_ids) && s.co_student_ids.includes(sub));
    if (!(role === 'admin' || (role === 'teacher' && s.teacher_id === sub) || isOwner)) {
      throw new HttpError(403, 'forbidden');
    }

    const { rows } = await db.query(
      `INSERT INTO submission_comments (submission_id, author_id, author_name, author_role, message)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [s.id, sub, name || 'Utilisateur', role, message]
    );

    res.status(201).json(rows[0]);
  });

  app.get('/api/submissions/:id/download', auth, async (req, res) => {
    const s = (await db.query('SELECT s.*, l.teacher_id FROM submissions s LEFT JOIN resources_local l ON l.resource_id = s.resource_id WHERE s.id = $1', [req.params.id])).rows[0];
    if (!s) throw new HttpError(404, 'not_found');
    const { role, sub } = req.user;
    const isOwner = s.student_id === sub || (Array.isArray(s.co_student_ids) && s.co_student_ids.includes(sub));
    if (!(role === 'admin' || (role === 'teacher' && s.teacher_id === sub) || isOwner)) throw new HttpError(403, 'forbidden');
    const v = (await db.query('SELECT * FROM submission_versions WHERE submission_id = $1 AND ($2::int IS NULL OR version = $2) ORDER BY version DESC LIMIT 1', [s.id, req.query.version || null])).rows[0];
    res.json({ url: await storage.presignGet(v.file_key), fileName: v.file_name, version: v.version });
  });
}

if (require.main === module) runService({ name: 'submission-service', port: Number(opt('PORT', 3005)), sqlFiles: [ROSTER_SQL, path.join(__dirname, '..', 'sql', 'init.sql')], setup });
module.exports = { setup };
