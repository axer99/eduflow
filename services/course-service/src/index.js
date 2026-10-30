const path = require('path');
const { runService, authenticate, requireRole, addEvent, opt, HttpError, z } = require('@eduflow/common');

// Publishes the full snapshot of one (subject, group) roster. Consumers keep a local copy.
async function publishRoster(c, subjectId, groupId) {
  const { rows } = await c.query('SELECT student_id FROM group_members WHERE group_id = $1', [groupId]);
  const linked = (await c.query('SELECT 1 FROM subject_groups WHERE subject_id = $1 AND group_id = $2', [subjectId, groupId])).rowCount > 0;
  await addEvent(c, 'roster.updated', { subjectId, groupId, studentIds: linked ? rows.map((r) => r.student_id) : [] });
}
async function publishGroupRosters(c, groupId) {
  const { rows } = await c.query('SELECT subject_id FROM subject_groups WHERE group_id = $1', [groupId]);
  for (const r of rows) await publishRoster(c, r.subject_id, groupId);
}

async function setup({ app, db, jwtSecret }) {
  const auth = authenticate(jwtSecret);

  app.post('/api/subjects', auth, requireRole('admin', 'teacher'), async (req, res) => {
    const b = z.object({ name: z.string().min(2), teacherId: z.string().uuid().optional() }).parse(req.body);
    const teacherId = req.user.role === 'teacher' ? req.user.sub : b.teacherId;
    if (!teacherId) throw new HttpError(422, 'teacherId_required');
    const row = await db.tx(async (c) => {
      const { rows } = await c.query('INSERT INTO subjects (name, teacher_id) VALUES ($1,$2) RETURNING *', [b.name, teacherId]);
      const s = rows[0];
      await addEvent(c, 'subject.created', { subjectId: s.id, teacherId: s.teacher_id, name: s.name });
      return s;
    });
    res.status(201).json(row);
  });
  app.get('/api/subjects', auth, async (req, res) => {
    const { role, sub } = req.user;
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const offset = Math.max(Number(req.query.offset) || (page - 1) * limit, 0);
    const q = role === 'teacher' ? ['SELECT * FROM subjects WHERE teacher_id = $1 ORDER BY name LIMIT $2 OFFSET $3', [sub, limit, offset]]
      : role === 'student' ? [`SELECT DISTINCT s.* FROM subjects s JOIN subject_groups sg ON sg.subject_id = s.id
                               JOIN group_members gm ON gm.group_id = sg.group_id WHERE gm.student_id = $1 ORDER BY s.name LIMIT $2 OFFSET $3`, [sub, limit, offset]]
        : ['SELECT * FROM subjects ORDER BY name LIMIT $1 OFFSET $2', [limit, offset]];
    const { rows } = await db.query(...q);
    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.json(rows);
  });
  app.post('/api/subjects/:id/groups', auth, requireRole('admin'), async (req, res) => {
    const { groupId } = z.object({ groupId: z.string().uuid() }).parse(req.body);
    await db.tx(async (c) => {
      await c.query('INSERT INTO subject_groups (subject_id, group_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.params.id, groupId]);
      await publishRoster(c, req.params.id, groupId);
    });
    res.status(204).end();
  });
  app.post('/api/groups', auth, requireRole('admin'), async (req, res) => {
    const { name } = z.object({ name: z.string().min(2) }).parse(req.body);
    try { res.status(201).json((await db.query('INSERT INTO student_groups (name) VALUES ($1) RETURNING *', [name])).rows[0]); }
    catch (e) { if (e.code === '23505') throw new HttpError(409, 'group_exists'); throw e; }
  });
  app.get('/api/groups', auth, requireRole('admin', 'teacher'), async (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const offset = Math.max(Number(req.query.offset) || (page - 1) * limit, 0);
    const { rows } = await db.query('SELECT * FROM student_groups ORDER BY name LIMIT $1 OFFSET $2', [limit, offset]);
    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.json(rows);
  });
  app.post('/api/groups/:id/members', auth, requireRole('admin'), async (req, res) => {
    const { studentIds } = z.object({ studentIds: z.array(z.string().uuid()).min(1) }).parse(req.body);
    await db.tx(async (c) => {
      for (const s of studentIds) await c.query('INSERT INTO group_members (group_id, student_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.params.id, s]);
      await publishGroupRosters(c, req.params.id);
    });
    res.status(204).end();
  });
  app.delete('/api/groups/:id/members/:studentId', auth, requireRole('admin'), async (req, res) => {
    await db.tx(async (c) => {
      await c.query('DELETE FROM group_members WHERE group_id = $1 AND student_id = $2', [req.params.id, req.params.studentId]);
      await publishGroupRosters(c, req.params.id);
    });
    res.status(204).end();
  });
}
if (require.main === module) runService({ name: 'course-service', port: Number(opt('PORT', 3002)), sqlFiles: [path.join(__dirname, '..', 'sql', 'init.sql')], setup });
module.exports = { setup };
