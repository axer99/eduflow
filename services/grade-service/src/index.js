const path = require('path');
const { runService, authenticate, requireRole, addEvent, opt, HttpError, z } = require('@eduflow/common');

async function setup({ app, db, broker, jwtSecret }) {
  const auth = authenticate(jwtSecret);
  await broker.consume({
    queue: 'grade-service.events', bindings: ['submission.created'], db,
    handler: async (env, c) => {
      const d = env.data;
      await c.query(`INSERT INTO submissions_local (submission_id, resource_id, subject_id, teacher_id, student_id) VALUES ($1,$2,$3,$4,$5)
                     ON CONFLICT (submission_id) DO NOTHING`, [d.submissionId, d.resourceId, d.subjectId, d.teacherId, d.studentId]);
    },
  });

  // Grade scale is 0..20 (Tunisian system). Change the CHECK constraint + zod schema together if needed.
  app.put('/api/grades/:submissionId', auth, requireRole('teacher'), async (req, res) => {
    const b = z.object({ value: z.number().min(0).max(20), comment: z.string().max(2000).optional() }).parse(req.body);
    const s = (await db.query('SELECT * FROM submissions_local WHERE submission_id = $1', [req.params.submissionId])).rows[0];
    if (!s) throw new HttpError(404, 'submission_not_found');
    if (s.teacher_id !== req.user.sub) throw new HttpError(403, 'not_your_submission');
    const out = await db.tx(async (c) => {
      await c.query(`INSERT INTO grades (submission_id, resource_id, student_id, teacher_id, value, comment) VALUES ($1,$2,$3,$4,$5,$6)
                     ON CONFLICT (submission_id) DO UPDATE SET value = EXCLUDED.value, comment = EXCLUDED.comment, published_at = now()`,
        [s.submission_id, s.resource_id, s.student_id, s.teacher_id, b.value, b.comment || null]);
      const average = Number((await c.query('SELECT AVG(value) AS a FROM grades WHERE student_id = $1', [s.student_id])).rows[0].a);
      await addEvent(c, 'grade.published', { submissionId: s.submission_id, resourceId: s.resource_id, studentId: s.student_id, value: b.value, average: Math.round(average * 100) / 100 });
      return { submissionId: s.submission_id, value: b.value, average };
    });
    res.json(out);
  });
  app.get('/api/grades/me', auth, requireRole('student'), async (req, res) => {
    const { rows } = await db.query(`
      SELECT 
        g.submission_id, 
        g.resource_id, 
        g.value, 
        g.comment, 
        g.published_at,
        tp_stat.tp_average,
        tp_stat.tp_count
      FROM grades g
      LEFT JOIN (
        SELECT resource_id, ROUND(AVG(value)::numeric, 2) AS tp_average, COUNT(*) AS tp_count
        FROM grades
        GROUP BY resource_id
      ) tp_stat ON tp_stat.resource_id = g.resource_id
      WHERE g.student_id = $1 
      ORDER BY g.published_at DESC
    `, [req.user.sub]);

    const { rows: allTpAverages } = await db.query(`
      SELECT resource_id, ROUND(AVG(value)::numeric, 2) AS tp_average, COUNT(*) AS tp_count
      FROM grades
      GROUP BY resource_id
    `);

    const average = rows.length ? rows.reduce((a, r) => a + Number(r.value), 0) / rows.length : null;
    res.json({
      grades: rows.map((r) => ({
        ...r,
        value: Number(r.value),
        tp_average: r.tp_average !== null && r.tp_average !== undefined ? Number(r.tp_average) : null,
        tp_count: r.tp_count !== null && r.tp_count !== undefined ? Number(r.tp_count) : 0,
      })),
      average: average !== null ? Math.round(average * 100) / 100 : null,
      tpAverages: Object.fromEntries(
        allTpAverages.map((t) => [t.resource_id, { average: Number(t.tp_average), count: Number(t.tp_count) }])
      ),
    });
  });
  app.get('/api/grades', auth, requireRole('teacher', 'admin'), async (req, res) => {
    const { resourceId } = z.object({ resourceId: z.string().uuid() }).parse(req.query);
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const offset = Math.max(Number(req.query.offset) || (page - 1) * limit, 0);
    const { rows } = await db.query('SELECT * FROM grades WHERE resource_id = $1 ORDER BY published_at DESC LIMIT $2 OFFSET $3', [resourceId, limit, offset]);
    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.json(rows);
  });
}
if (require.main === module) runService({ name: 'grade-service', port: Number(opt('PORT', 3006)), sqlFiles: [path.join(__dirname, '..', 'sql', 'init.sql')], setup });
module.exports = { setup };
