const path = require('path');
const { runService, authenticate, requireRole, addEvent, recordAudit, opt, HttpError, z } = require('@eduflow/common');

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

function generateIcs(entries) {
  const days = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//EduFlow//ISLAIB Beja Emploi du Temps//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:EduFlow Universite de Jendouba',
    'X-WR-TIMEZONE:Africa/Tunis',
  ];

  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

  for (const item of entries) {
    const dayCode = days[Math.max(0, Math.min(6, (item.day_of_week || 1) - 1))];
    lines.push(
      'BEGIN:VEVENT',
      `UID:${item.id}@eduflow.local`,
      `DTSTAMP:${nowStamp}`,
      `SUMMARY:${item.session_type} : ${item.subject_name || 'Cours'}`,
      `LOCATION:${item.room || 'Salle'}`,
      `DESCRIPTION:Groupe : ${item.group_name || 'Tous'} (${item.start_time} - ${item.end_time})`,
      `RRULE:FREQ=WEEKLY;BYDAY=${dayCode}`,
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

async function setup({ app, db, jwtSecret }) {
  const auth = authenticate(jwtSecret);

  // Subjects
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

  // Groups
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

  // Academic Hierarchy (Years, Semesters, Tracks)
  app.get('/api/academic-years', auth, async (req, res) => {
    const { rows } = await db.query('SELECT * FROM academic_years ORDER BY start_date DESC');
    res.json(rows);
  });

  app.post('/api/academic-years', auth, requireRole('admin'), async (req, res) => {
    const schema = z.object({
      code: z.string().min(4),
      name: z.string().min(2),
      startDate: z.string(),
      endDate: z.string(),
      isCurrent: z.boolean().optional().default(true),
    });
    const b = schema.parse(req.body);

    const row = await db.tx(async (c) => {
      if (b.isCurrent) {
        await c.query('UPDATE academic_years SET is_current = false');
      }
      const { rows } = await c.query(
        `INSERT INTO academic_years (code, name, start_date, end_date, is_current)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [b.code, b.name, b.startDate, b.endDate, b.isCurrent]
      );
      return rows[0];
    });
    res.status(201).json(row);
  });

  app.put('/api/academic-years/:id/rollover', auth, requireRole('admin'), async (req, res) => {
    const updated = await db.tx(async (c) => {
      await c.query('UPDATE academic_years SET is_archived = true, is_current = false WHERE id = $1', [req.params.id]);
      const nextYear = (await c.query(
        'SELECT * FROM academic_years WHERE id != $1 AND is_archived = false ORDER BY start_date DESC LIMIT 1',
        [req.params.id]
      )).rows[0];

      if (nextYear) {
        await c.query('UPDATE academic_years SET is_current = true WHERE id = $1', [nextYear.id]);
      }

      await recordAudit(c, {
        actorId: req.user.sub,
        role: req.user.role,
        action: 'SEMESTER_ROLLOVER',
        entity: 'academic_year',
        entityId: req.params.id,
        newValue: { archivedYear: req.params.id, activeYear: nextYear?.id },
      });

      return { rolledOver: true, previousYearId: req.params.id, activeYear: nextYear };
    });
    res.json(updated);
  });

  app.get('/api/semesters', auth, async (req, res) => {
    const { rows } = await db.query(
      `SELECT s.*, y.code as year_code, y.name as year_name
       FROM semesters s
       LEFT JOIN academic_years y ON y.id = s.academic_year_id
       ORDER BY s.created_at ASC`
    );
    res.json(rows);
  });

  app.post('/api/semesters', auth, requireRole('admin'), async (req, res) => {
    const schema = z.object({
      academicYearId: z.string().uuid(),
      code: z.string(),
      name: z.string(),
      startDate: z.string().optional(),
      endDate: z.string().optional(),
      isCurrent: z.boolean().optional().default(true),
    });
    const b = schema.parse(req.body);

    const { rows } = await db.query(
      `INSERT INTO semesters (academic_year_id, code, name, start_date, end_date, is_current)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [b.academicYearId, b.code, b.name, b.startDate || null, b.endDate || null, b.isCurrent]
    );
    res.status(201).json(rows[0]);
  });

  app.get('/api/tracks', auth, async (req, res) => {
    const { rows } = await db.query('SELECT * FROM tracks ORDER BY code ASC');
    res.json(rows);
  });

  app.post('/api/tracks', auth, requireRole('admin'), async (req, res) => {
    const schema = z.object({
      code: z.string(),
      name: z.string(),
      department: z.string().optional().default('Informatique'),
    });
    const b = schema.parse(req.body);

    const { rows } = await db.query(
      'INSERT INTO tracks (code, name, department) VALUES ($1, $2, $3) RETURNING *',
      [b.code, b.name, b.department]
    );
    res.status(201).json(rows[0]);
  });

  // Timetable & Scheduling
  app.get('/api/courses/timetable', auth, async (req, res) => {
    const { role, sub } = req.user;
    let query = '';
    let params = [];

    if (role === 'teacher') {
      query = `SELECT t.*, s.name as subject_name, g.name as group_name
               FROM timetables t
               JOIN subjects s ON s.id = t.subject_id
               LEFT JOIN student_groups g ON g.id = t.group_id
               WHERE s.teacher_id = $1
               ORDER BY t.day_of_week ASC, t.start_time ASC`;
      params = [sub];
    } else if (role === 'student') {
      query = `SELECT t.*, s.name as subject_name, g.name as group_name
               FROM timetables t
               JOIN subjects s ON s.id = t.subject_id
               LEFT JOIN student_groups g ON g.id = t.group_id
               LEFT JOIN group_members gm ON gm.group_id = g.id
               WHERE gm.student_id = $1 OR t.group_id IS NULL
               ORDER BY t.day_of_week ASC, t.start_time ASC`;
      params = [sub];
    } else {
      query = `SELECT t.*, s.name as subject_name, g.name as group_name
               FROM timetables t
               JOIN subjects s ON s.id = t.subject_id
               LEFT JOIN student_groups g ON g.id = t.group_id
               ORDER BY t.day_of_week ASC, t.start_time ASC`;
    }

    const { rows } = await db.query(query, params);
    res.json(rows);
  });

  app.post('/api/courses/timetable', auth, requireRole('teacher', 'admin'), async (req, res) => {
    const schema = z.object({
      subjectId: z.string().uuid(),
      groupId: z.string().uuid().optional(),
      room: z.string().min(1),
      dayOfWeek: z.number().int().min(1).max(7),
      startTime: z.string().regex(/^\d{2}:\d{2}$/),
      endTime: z.string().regex(/^\d{2}:\d{2}$/),
      sessionType: z.enum(['Cours', 'TD', 'TP', 'Rattrapage']).optional().default('TP'),
      isRescheduled: z.boolean().optional().default(false),
    });
    const b = schema.parse(req.body);

    const { rows } = await db.query(
      `INSERT INTO timetables (subject_id, group_id, room, day_of_week, start_time, end_time, session_type, is_rescheduled)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [b.subjectId, b.groupId || null, b.room, b.dayOfWeek, b.startTime, b.endTime, b.sessionType, b.isRescheduled]
    );
    res.status(201).json(rows[0]);
  });

  // Export iCal (.ics) format
  app.get('/api/courses/timetable.ics', async (req, res) => {
    const { rows } = await db.query(
      `SELECT t.*, s.name as subject_name, g.name as group_name
       FROM timetables t
       JOIN subjects s ON s.id = t.subject_id
       LEFT JOIN student_groups g ON g.id = t.group_id
       ORDER BY t.day_of_week ASC, t.start_time ASC`
    );

    const icsContent = generateIcs(rows);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename=eduflow-emploi-du-temps.ics');
    res.send(icsContent);
  });

  // Course Announcements (Teacher -> Enrolled Students via Outbox)
  app.get('/api/courses/:subjectId/announcements', auth, async (req, res) => {
    const { rows } = await db.query(
      'SELECT * FROM course_announcements WHERE subject_id = $1 ORDER BY created_at DESC LIMIT 50',
      [req.params.subjectId]
    );
    res.json(rows);
  });

  app.post('/api/courses/:subjectId/announcements', auth, requireRole('teacher', 'admin'), async (req, res) => {
    const { title, body } = z.object({
      title: z.string().min(2).max(200),
      body: z.string().min(2).max(5000),
    }).parse(req.body);

    const subj = (await db.query('SELECT id, name, teacher_id FROM subjects WHERE id = $1', [req.params.subjectId])).rows[0];
    if (!subj) throw new HttpError(404, 'subject_not_found');
    if (req.user.role === 'teacher' && subj.teacher_id !== req.user.sub) throw new HttpError(403, 'not_subject_owner');

    const row = await db.tx(async (c) => {
      const { rows } = await c.query(
        'INSERT INTO course_announcements (subject_id, teacher_id, title, body) VALUES ($1,$2,$3,$4) RETURNING *',
        [subj.id, req.user.sub, title, body]
      );
      await addEvent(c, 'course.announcement_created', {
        announcementId: rows[0].id,
        subjectId: subj.id,
        subjectName: subj.name,
        teacherId: req.user.sub,
        title,
        body,
      });
      return rows[0];
    });
    res.status(201).json(row);
  });

  // Course Q&A Forum (Public & Private)
  app.get('/api/courses/:subjectId/forum', auth, async (req, res) => {
    const subjectId = req.params.subjectId;
    const { rows: questions } = await db.query(
      `SELECT q.*,
              COUNT(a.id)::int as answer_count,
              BOOL_OR(a.is_accepted) as has_accepted_answer
       FROM forum_questions q
       LEFT JOIN forum_answers a ON a.question_id = q.id
       WHERE q.subject_id = $1
         AND (
           q.visibility = 'public'
           OR q.author_id = $2
           OR $3 = 'admin'
           OR EXISTS (SELECT 1 FROM subjects s WHERE s.id = q.subject_id AND s.teacher_id = $2)
         )
       GROUP BY q.id
       ORDER BY q.created_at DESC`,
      [subjectId, req.user.sub, req.user.role]
    );

    const questionsWithAnswers = await Promise.all(
      questions.map(async (q) => {
        const { rows: answers } = await db.query(
          'SELECT * FROM forum_answers WHERE question_id = $1 ORDER BY is_accepted DESC, created_at ASC',
          [q.id]
        );
        return { ...q, answers };
      })
    );

    res.json(questionsWithAnswers);
  });

  app.post('/api/courses/:subjectId/forum', auth, async (req, res) => {
    const schema = z.object({
      title: z.string().min(3).max(200),
      content: z.string().min(5).max(5000),
      visibility: z.enum(['public', 'private']).default('public'),
    });
    const { title, content, visibility } = schema.parse(req.body);

    const subj = (await db.query('SELECT id, name, teacher_id FROM subjects WHERE id = $1', [req.params.subjectId])).rows[0];
    if (!subj) throw new HttpError(404, 'subject_not_found');

    const row = await db.tx(async (c) => {
      const { rows } = await c.query(
        `INSERT INTO forum_questions (subject_id, author_id, author_name, author_role, visibility, title, content)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [subj.id, req.user.sub, req.user.name || 'Utilisateur', req.user.role, visibility, title, content]
      );
      await addEvent(c, 'course.comment_created', {
        questionId: rows[0].id,
        subjectId: subj.id,
        subjectName: subj.name,
        teacherId: subj.teacher_id,
        authorId: req.user.sub,
        authorName: req.user.name || 'Utilisateur',
        authorRole: req.user.role,
        visibility,
        title,
      });
      return rows[0];
    });
    res.status(201).json(row);
  });

  app.post('/api/courses/:subjectId/forum/:questionId/answers', auth, async (req, res) => {
    const schema = z.object({ content: z.string().min(2).max(5000) });
    const { content } = schema.parse(req.body);

    const q = (await db.query(
      `SELECT q.*, s.teacher_id, s.name as subject_name
       FROM forum_questions q
       JOIN subjects s ON s.id = q.subject_id
       WHERE q.id = $1`,
      [req.params.questionId]
    )).rows[0];
    if (!q) throw new HttpError(404, 'question_not_found');
    if (q.visibility === 'private' && req.user.sub !== q.author_id && req.user.sub !== q.teacher_id && req.user.role !== 'admin') {
      throw new HttpError(403, 'forbidden');
    }

    const row = await db.tx(async (c) => {
      const { rows } = await c.query(
        `INSERT INTO forum_answers (question_id, author_id, author_name, author_role, content)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [req.params.questionId, req.user.sub, req.user.name || 'Utilisateur', req.user.role, content]
      );
      await addEvent(c, 'course.comment_replied', {
        questionId: q.id,
        subjectId: q.subject_id,
        subjectName: q.subject_name,
        teacherId: q.teacher_id,
        questionAuthorId: q.author_id,
        authorId: req.user.sub,
        authorName: req.user.name || 'Utilisateur',
        authorRole: req.user.role,
        visibility: q.visibility,
      });
      return rows[0];
    });
    res.status(201).json(row);
  });

  app.put('/api/courses/:subjectId/forum/answers/:answerId/accept', auth, async (req, res) => {
    const a = (await db.query(
      `SELECT a.*, q.author_id as question_author, s.teacher_id
       FROM forum_answers a
       JOIN forum_questions q ON q.id = a.question_id
       JOIN subjects s ON s.id = q.subject_id
       WHERE a.id = $1`,
      [req.params.answerId]
    )).rows[0];

    if (!a) throw new HttpError(404, 'answer_not_found');
    if (req.user.sub !== a.question_author && req.user.sub !== a.teacher_id && req.user.role !== 'admin') {
      throw new HttpError(403, 'forbidden');
    }

    const { rows } = await db.query(
      'UPDATE forum_answers SET is_accepted = true WHERE id = $1 RETURNING *',
      [req.params.answerId]
    );
    res.json(rows[0]);
  });
}

if (require.main === module) runService({ name: 'course-service', port: Number(opt('PORT', 3002)), sqlFiles: [path.join(__dirname, '..', 'sql', 'init.sql')], setup });
module.exports = { setup };
