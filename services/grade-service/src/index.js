const path = require('path');
const { runService, authenticate, requireRole, addEvent, recordAudit, opt, HttpError, z } = require('@eduflow/common');

async function setup({ app, db, broker, jwtSecret }) {
  const auth = authenticate(jwtSecret);

  await broker.consume({
    queue: 'grade-service.events',
    bindings: ['submission.created'],
    db,
    handler: async (env, c) => {
      const d = env.data;
      const coStudents = Array.isArray(d.coStudentIds) ? d.coStudentIds : [];
      await c.query(
        `INSERT INTO submissions_local (submission_id, resource_id, subject_id, teacher_id, student_id, co_student_ids)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (submission_id) DO UPDATE SET
           resource_id = EXCLUDED.resource_id,
           subject_id = EXCLUDED.subject_id,
           teacher_id = EXCLUDED.teacher_id,
           student_id = EXCLUDED.student_id,
           co_student_ids = EXCLUDED.co_student_ids`,
        [d.submissionId, d.resourceId, d.subjectId, d.teacherId, d.studentId, coStudents]
      );
    },
  });

  // Grade scale is 0..20 (Tunisian LMD system). Supports rubrics and sessionType ('PRINCIPALE' | 'RATTRAPAGE')
  app.put('/api/grades/:submissionId', auth, requireRole('teacher'), async (req, res) => {
    const b = z.object({
      value: z.number().min(0).max(20),
      comment: z.string().max(2000).optional(),
      rubric: z.record(z.any()).optional(),
      sessionType: z.enum(['PRINCIPALE', 'RATTRAPAGE']).optional().default('PRINCIPALE'),
    }).parse(req.body);

    const s = (await db.query('SELECT * FROM submissions_local WHERE submission_id = $1', [req.params.submissionId])).rows[0];
    if (!s) throw new HttpError(404, 'submission_not_found');
    if (s.teacher_id !== req.user.sub) throw new HttpError(403, 'not_your_submission');

    const out = await db.tx(async (c) => {
      const oldGrade = (await c.query('SELECT * FROM grades WHERE submission_id = $1', [s.submission_id])).rows[0];

      await c.query(
        `INSERT INTO grades (submission_id, resource_id, student_id, teacher_id, value, comment, rubric, session_type, published_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now())
         ON CONFLICT (submission_id) DO UPDATE SET
           value = EXCLUDED.value,
           comment = EXCLUDED.comment,
           rubric = EXCLUDED.rubric,
           session_type = EXCLUDED.session_type,
           published_at = now()`,
        [s.submission_id, s.resource_id, s.student_id, s.teacher_id, b.value, b.comment || null, b.rubric ? JSON.stringify(b.rubric) : null, b.sessionType]
      );

      const average = Number((await c.query('SELECT AVG(value) AS a FROM grades WHERE student_id = $1', [s.student_id])).rows[0].a);
      await addEvent(c, 'grade.published', {
        submissionId: s.submission_id,
        resourceId: s.resource_id,
        studentId: s.student_id,
        value: b.value,
        average: Math.round(average * 100) / 100,
        sessionType: b.sessionType,
      });

      // Binôme propagation: if submission was done with a partner, publish for partner as well if not separately graded
      if (Array.isArray(s.co_student_ids) && s.co_student_ids.length > 0) {
        for (const coId of s.co_student_ids) {
          const coAvg = Number((await c.query('SELECT AVG(value) AS a FROM grades WHERE student_id = $1', [coId])).rows[0]?.a || b.value);
          await addEvent(c, 'grade.published', {
            submissionId: s.submission_id,
            resourceId: s.resource_id,
            studentId: coId,
            value: b.value,
            average: Math.round(coAvg * 100) / 100,
            sessionType: b.sessionType,
          });
        }
      }

      if (oldGrade) {
        await recordAudit(c, {
          actorId: req.user.sub,
          role: req.user.role,
          action: 'POST_PUBLICATION_GRADE_CHANGE',
          entity: 'grade',
          entityId: s.submission_id,
          oldValue: { value: Number(oldGrade.value), comment: oldGrade.comment },
          newValue: { value: b.value, comment: b.comment },
        });
      }

      return { submissionId: s.submission_id, value: b.value, average, rubric: b.rubric, sessionType: b.sessionType };
    });

    res.json(out);
  });

  // Bulk Grading Endpoint
  app.post('/api/grades/bulk', auth, requireRole('teacher'), async (req, res) => {
    const schema = z.object({
      grades: z.array(z.object({
        submissionId: z.string().uuid(),
        value: z.number().min(0).max(20),
        comment: z.string().max(2000).optional(),
        rubric: z.record(z.any()).optional(),
        sessionType: z.enum(['PRINCIPALE', 'RATTRAPAGE']).optional().default('PRINCIPALE'),
      })),
    });
    const { grades } = schema.parse(req.body);

    const results = await db.tx(async (c) => {
      const saved = [];
      for (const item of grades) {
        const s = (await c.query('SELECT * FROM submissions_local WHERE submission_id = $1', [item.submissionId])).rows[0];
        if (!s || s.teacher_id !== req.user.sub) continue;

        await c.query(
          `INSERT INTO grades (submission_id, resource_id, student_id, teacher_id, value, comment, rubric, session_type, published_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now())
           ON CONFLICT (submission_id) DO UPDATE SET
             value = EXCLUDED.value,
             comment = EXCLUDED.comment,
             rubric = EXCLUDED.rubric,
             session_type = EXCLUDED.session_type,
             published_at = now()`,
          [s.submission_id, s.resource_id, s.student_id, s.teacher_id, item.value, item.comment || null, item.rubric ? JSON.stringify(item.rubric) : null, item.sessionType]
        );

        const average = Number((await c.query('SELECT AVG(value) AS a FROM grades WHERE student_id = $1', [s.student_id])).rows[0].a);
        await addEvent(c, 'grade.published', {
          submissionId: s.submission_id,
          resourceId: s.resource_id,
          studentId: s.student_id,
          value: item.value,
          average: Math.round(average * 100) / 100,
          sessionType: item.sessionType,
        });

        saved.push({ submissionId: s.submission_id, studentId: s.student_id, value: item.value });
      }
      return saved;
    });

    res.json({ gradedCount: results.length, grades: results });
  });

  // CSV Import for bulk grade entry
  app.post('/api/grades/import', auth, requireRole('teacher'), async (req, res) => {
    const schema = z.object({
      rows: z.array(z.object({
        submissionId: z.string().uuid(),
        value: z.number().min(0).max(20),
        comment: z.string().optional(),
      })),
    });
    const { rows } = schema.parse(req.body);

    const saved = await db.tx(async (c) => {
      const results = [];
      for (const r of rows) {
        const s = (await c.query('SELECT * FROM submissions_local WHERE submission_id = $1', [r.submissionId])).rows[0];
        if (!s || s.teacher_id !== req.user.sub) continue;

        await c.query(
          `INSERT INTO grades (submission_id, resource_id, student_id, teacher_id, value, comment, published_at)
           VALUES ($1,$2,$3,$4,$5,$6,now())
           ON CONFLICT (submission_id) DO UPDATE SET value = EXCLUDED.value, comment = EXCLUDED.comment, published_at = now()`,
          [s.submission_id, s.resource_id, s.student_id, s.teacher_id, r.value, r.comment || null]
        );

        const average = Number((await c.query('SELECT AVG(value) AS a FROM grades WHERE student_id = $1', [s.student_id])).rows[0].a);
        await addEvent(c, 'grade.published', {
          submissionId: s.submission_id,
          resourceId: s.resource_id,
          studentId: s.student_id,
          value: r.value,
          average: Math.round(average * 100) / 100,
        });

        results.push({ submissionId: s.submission_id, value: r.value });
      }
      return results;
    });

    res.json({ imported: saved.length });
  });

  // CSV Export for a subject roster and grades
  app.get('/api/grades/export', auth, requireRole('teacher', 'admin'), async (req, res) => {
    const { subjectId } = req.query;
    if (!subjectId) throw new HttpError(400, 'subjectId_required');

    const { rows } = await db.query(
      `SELECT 
         s.student_id,
         ROUND(AVG(g.value)::numeric, 2) AS tp_average,
         MAX(CASE WHEN e.eval_type = 'DS' THEN e.value ELSE NULL END) AS ds_grade,
         MAX(CASE WHEN e.eval_type = 'EXAM_PRINCIPALE' THEN e.value ELSE NULL END) AS exam_p_grade,
         MAX(CASE WHEN e.eval_type = 'EXAM_RATTRAPAGE' THEN e.value ELSE NULL END) AS exam_r_grade
       FROM submissions_local s
       LEFT JOIN grades g ON g.submission_id = s.submission_id
       LEFT JOIN evaluations e ON e.subject_id = s.subject_id AND e.student_id = s.student_id
       WHERE s.subject_id = $1
       GROUP BY s.student_id`,
      [subjectId]
    );

    let csv = 'StudentID,TP_Average,DS,Exam_Principale,Exam_Rattrapage,Final_Moyenne,Decision\n';
    for (const r of rows) {
      const tp = r.tp_average !== null ? Number(r.tp_average) : 0;
      const ds = r.ds_grade !== null ? Number(r.ds_grade) : 0;
      const ep = r.exam_p_grade !== null ? Number(r.exam_p_grade) : 0;
      const er = r.exam_r_grade !== null ? Number(r.exam_r_grade) : 0;
      const finalExam = Math.max(ep, er);
      const moyPrincipale = Math.round(((tp * 0.2) + (ds * 0.2) + (ep * 0.6)) * 100) / 100;
      const moyRattrapage = Math.round(((tp * 0.2) + (ds * 0.2) + (finalExam * 0.6)) * 100) / 100;
      const finalMoy = Math.max(moyPrincipale, moyRattrapage);
      const decision = finalMoy >= 10.0 ? 'Admis' : 'Ajourne';
      csv += `${r.student_id},${tp},${ds},${ep},${er},${finalMoy},${decision}\n`;
    }

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=grades-${subjectId}.csv`);
    res.send(csv);
  });

  // Grade Appeal Workflow
  app.post('/api/grades/appeals', auth, requireRole('student'), async (req, res) => {
    const schema = z.object({
      submissionId: z.string().uuid(),
      reason: z.string().min(5).max(1000),
    });
    const { submissionId, reason } = schema.parse(req.body);

    const sub = (await db.query(
      `SELECT s.*, g.value as current_grade
       FROM submissions_local s
       LEFT JOIN grades g ON g.submission_id = s.submission_id
       WHERE s.submission_id = $1 AND (s.student_id = $2 OR $2 = ANY(s.co_student_ids))`,
      [submissionId, req.user.sub]
    )).rows[0];

    if (!sub) throw new HttpError(404, 'graded_submission_not_found');

    const { rows } = await db.query(
      `INSERT INTO grade_appeals (submission_id, resource_id, student_id, teacher_id, reason, status)
       VALUES ($1, $2, $3, $4, $5, 'PENDING')
       RETURNING *`,
      [submissionId, sub.resource_id, req.user.sub, sub.teacher_id, reason]
    );

    res.status(201).json(rows[0]);
  });

  app.get('/api/grades/appeals', auth, async (req, res) => {
    const { role, sub } = req.user;
    let query = '';
    let params = [];

    if (role === 'student') {
      query = `SELECT a.*, g.value as current_grade
               FROM grade_appeals a
               LEFT JOIN grades g ON g.submission_id = a.submission_id
               WHERE a.student_id = $1
               ORDER BY a.created_at DESC`;
      params = [sub];
    } else if (role === 'teacher') {
      query = `SELECT a.*, g.value as current_grade
               FROM grade_appeals a
               LEFT JOIN grades g ON g.submission_id = a.submission_id
               WHERE a.teacher_id = $1
               ORDER BY a.created_at DESC`;
      params = [sub];
    } else {
      query = `SELECT a.*, g.value as current_grade
               FROM grade_appeals a
               LEFT JOIN grades g ON g.submission_id = a.submission_id
               ORDER BY a.created_at DESC`;
    }

    const { rows } = await db.query(query, params);
    res.json(rows);
  });

  app.put('/api/grades/appeals/:id', auth, requireRole('teacher', 'admin'), async (req, res) => {
    const schema = z.object({
      status: z.enum(['ACCEPTED', 'REJECTED']),
      teacherComment: z.string().max(1000).optional(),
      newValue: z.number().min(0).max(20).optional(),
    });
    const { status, teacherComment, newValue } = schema.parse(req.body);

    const appeal = (await db.query('SELECT * FROM grade_appeals WHERE id = $1', [req.params.id])).rows[0];
    if (!appeal) throw new HttpError(404, 'appeal_not_found');
    if (req.user.role === 'teacher' && appeal.teacher_id !== req.user.sub) {
      throw new HttpError(403, 'not_appeal_owner');
    }

    const updated = await db.tx(async (c) => {
      const { rows } = await c.query(
        `UPDATE grade_appeals
         SET status = $1, teacher_comment = $2, resolved_at = now()
         WHERE id = $3
         RETURNING *`,
        [status, teacherComment || null, req.params.id]
      );

      if (status === 'ACCEPTED' && newValue !== undefined) {
        const s = (await c.query('SELECT * FROM submissions_local WHERE submission_id = $1', [appeal.submission_id])).rows[0];
        const oldG = (await c.query('SELECT value FROM grades WHERE submission_id = $1', [appeal.submission_id])).rows[0];

        await c.query(
          `UPDATE grades SET value = $1, comment = $2, published_at = now() WHERE submission_id = $3`,
          [newValue, `[Recours Accepté] ${teacherComment || ''}`, appeal.submission_id]
        );

        const average = Number((await c.query('SELECT AVG(value) AS a FROM grades WHERE student_id = $1', [appeal.student_id])).rows[0].a);
        await addEvent(c, 'grade.published', {
          submissionId: appeal.submission_id,
          resourceId: appeal.resource_id,
          studentId: appeal.student_id,
          value: newValue,
          average: Math.round(average * 100) / 100,
        });

        await recordAudit(c, {
          actorId: req.user.sub,
          role: req.user.role,
          action: 'GRADE_APPEAL_ACCEPTED',
          entity: 'grade',
          entityId: appeal.submission_id,
          oldValue: { value: Number(oldG?.value) },
          newValue: { value: newValue, comment: teacherComment },
        });
      }

      return rows[0];
    });

    res.json(updated);
  });

  // Dynamic LMD Course Rules (Weights & Credits)
  app.get('/api/grades/rules/:subjectId', auth, async (req, res) => {
    const { rows } = await db.query('SELECT * FROM subject_evaluation_rules WHERE subject_id = $1', [req.params.subjectId]);
    if (!rows.length) {
      return res.json({ subjectId: req.params.subjectId, tpWeight: 0.20, dsWeight: 0.20, examWeight: 0.60, coefficient: 3.0, credits: 5 });
    }
    const r = rows[0];
    res.json({
      subjectId: r.subject_id,
      tpWeight: Number(r.tp_weight),
      dsWeight: Number(r.ds_weight),
      examWeight: Number(r.exam_weight),
      coefficient: Number(r.coefficient),
      credits: Number(r.credits),
    });
  });

  app.put('/api/grades/rules/:subjectId', auth, requireRole('teacher', 'admin'), async (req, res) => {
    const raw = req.body || {};
    const normalized = {
      tpWeight: raw.tpWeight ?? raw.tp_weight,
      dsWeight: raw.dsWeight ?? raw.ds_weight,
      examWeight: raw.examWeight ?? raw.exam_weight,
      coefficient: raw.coefficient,
      credits: raw.credits,
    };
    const schema = z.object({
      tpWeight: z.number().min(0).max(1),
      dsWeight: z.number().min(0).max(1),
      examWeight: z.number().min(0).max(1),
      coefficient: z.number().min(0.5).max(10),
      credits: z.number().int().min(1).max(30),
    });
    const b = schema.parse(normalized);
    if (Math.abs((b.tpWeight + b.dsWeight + b.examWeight) - 1.0) > 0.01) {
      throw new HttpError(400, 'weights_sum_must_equal_1');
    }

    const { rows } = await db.query(
      `INSERT INTO subject_evaluation_rules (subject_id, tp_weight, ds_weight, exam_weight, coefficient, credits, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, now())
       ON CONFLICT (subject_id) DO UPDATE SET
         tp_weight = EXCLUDED.tp_weight,
         ds_weight = EXCLUDED.ds_weight,
         exam_weight = EXCLUDED.exam_weight,
         coefficient = EXCLUDED.coefficient,
         credits = EXCLUDED.credits,
         updated_at = now()
       RETURNING *`,
      [req.params.subjectId, b.tpWeight, b.dsWeight, b.examWeight, b.coefficient, b.credits]
    );

    const r = rows[0];
    res.json({
      subjectId: r.subject_id,
      tpWeight: Number(r.tp_weight),
      dsWeight: Number(r.ds_weight),
      examWeight: Number(r.exam_weight),
      coefficient: Number(r.coefficient),
      credits: Number(r.credits),
    });
  });

  // DS & Exam Evaluations
  app.post('/api/grades/evaluations', auth, requireRole('teacher', 'admin'), async (req, res) => {
    const schema = z.object({
      subjectId: z.string().uuid(),
      evalType: z.enum(['DS', 'EXAM_PRINCIPALE', 'EXAM_RATTRAPAGE']),
      grades: z.array(z.object({
        studentId: z.string().uuid(),
        value: z.number().min(0).max(20),
      })),
    });
    const { subjectId, evalType, grades } = schema.parse(req.body);

    const saved = await db.tx(async (c) => {
      const results = [];
      for (const item of grades) {
        await c.query(
          `INSERT INTO evaluations (subject_id, student_id, eval_type, value, created_at)
           VALUES ($1, $2, $3, $4, now())
           ON CONFLICT (subject_id, student_id, eval_type) DO UPDATE SET value = EXCLUDED.value, created_at = now()`,
          [subjectId, item.studentId, evalType, item.value]
        );
        results.push(item);
      }
      return results;
    });

    res.json({ subjectId, evalType, count: saved.length });
  });

  // Official PV de Délibération Export Data
  app.get('/api/grades/pv', auth, requireRole('teacher', 'admin'), async (req, res) => {
    const { subjectId } = req.query;
    if (!subjectId) throw new HttpError(400, 'subjectId_required');

    const rules = (await db.query('SELECT * FROM subject_evaluation_rules WHERE subject_id = $1', [subjectId])).rows[0] || {
      tp_weight: 0.20,
      ds_weight: 0.20,
      exam_weight: 0.60,
      coefficient: 3.0,
      credits: 5,
    };

    const { rows: studentRecords } = await db.query(
      `SELECT 
         s.student_id,
         ROUND(AVG(g.value)::numeric, 2) AS tp_average,
         MAX(CASE WHEN e.eval_type = 'DS' THEN e.value ELSE NULL END) AS ds_grade,
         MAX(CASE WHEN e.eval_type = 'EXAM_PRINCIPALE' THEN e.value ELSE NULL END) AS exam_p_grade,
         MAX(CASE WHEN e.eval_type = 'EXAM_RATTRAPAGE' THEN e.value ELSE NULL END) AS exam_r_grade
       FROM submissions_local s
       LEFT JOIN grades g ON g.submission_id = s.submission_id
       LEFT JOIN evaluations e ON e.subject_id = s.subject_id AND e.student_id = s.student_id
       WHERE s.subject_id = $1
       GROUP BY s.student_id`,
      [subjectId]
    );

    const tpW = Number(rules.tp_weight);
    const dsW = Number(rules.ds_weight);
    const exW = Number(rules.exam_weight);

    const sheet = studentRecords.map((r) => {
      const tp = r.tp_average !== null ? Number(r.tp_average) : 0;
      const ds = r.ds_grade !== null ? Number(r.ds_grade) : 0;
      const ep = r.exam_p_grade !== null ? Number(r.exam_p_grade) : 0;
      const er = r.exam_r_grade !== null ? Number(r.exam_r_grade) : 0;
      const finalExam = Math.max(ep, er);

      const moyPrincipale = Math.round(((tp * tpW) + (ds * dsW) + (ep * exW)) * 100) / 100;
      const moyRattrapage = Math.round(((tp * tpW) + (ds * dsW) + (finalExam * exW)) * 100) / 100;
      const finalMoy = Math.max(moyPrincipale, moyRattrapage);

      let decision = 'Ajourné';
      if (finalMoy >= 10.0) {
        decision = 'Admis';
      } else if (er === 0 && ep < 10.0) {
        decision = 'Rattrapage';
      }

      return {
        studentId: r.student_id,
        tpAverage: tp,
        dsGrade: ds,
        examPrincipale: ep,
        examRattrapage: er,
        moyennePrincipale: moyPrincipale,
        moyenneRattrapage: er > 0 ? moyRattrapage : null,
        finalGrade: finalMoy,
        decision,
      };
    });

    const passedCount = sheet.filter((s) => s.decision === 'Admis').length;
    const passRate = sheet.length > 0 ? Math.round((passedCount / sheet.length) * 100) : 0;

    res.json({
      subjectId,
      rules: {
        tpWeight: tpW,
        dsWeight: dsW,
        examWeight: exW,
        coefficient: Number(rules.coefficient),
        credits: Number(rules.credits),
      },
      stats: {
        totalStudents: sheet.length,
        passedCount,
        passRate,
      },
      deliberations: sheet,
      students: sheet,
    });
  });

  // Official Student Transcript
  app.get('/api/grades/transcripts/:studentId', auth, async (req, res) => {
    const studentId = req.params.studentId;
    if (req.user.role === 'student' && req.user.sub !== studentId) {
      throw new HttpError(403, 'forbidden');
    }

    const { rows } = await db.query(
      `SELECT 
         s.subject_id,
         ROUND(AVG(g.value)::numeric, 2) AS tp_average,
         COALESCE(r.tp_weight, 0.20) as tp_weight,
         COALESCE(r.ds_weight, 0.20) as ds_weight,
         COALESCE(r.exam_weight, 0.60) as exam_weight,
         COALESCE(r.coefficient, 3.0) as coefficient,
         COALESCE(r.credits, 5) as credits,
         MAX(CASE WHEN e.eval_type = 'DS' THEN e.value ELSE NULL END) AS ds_grade,
         MAX(CASE WHEN e.eval_type = 'EXAM_PRINCIPALE' THEN e.value ELSE NULL END) AS exam_p_grade,
         MAX(CASE WHEN e.eval_type = 'EXAM_RATTRAPAGE' THEN e.value ELSE NULL END) AS exam_r_grade
       FROM submissions_local s
       LEFT JOIN grades g ON g.submission_id = s.submission_id
       LEFT JOIN subject_evaluation_rules r ON r.subject_id = s.subject_id
       LEFT JOIN evaluations e ON e.subject_id = s.subject_id AND e.student_id = s.student_id
       WHERE s.student_id = $1
       GROUP BY s.subject_id, r.tp_weight, r.ds_weight, r.exam_weight, r.coefficient, r.credits`,
      [studentId]
    );

    let totalPoints = 0;
    let totalCoeffs = 0;
    let totalCreditsEarned = 0;

    const subjects = rows.map((r) => {
      const tp = r.tp_average !== null ? Number(r.tp_average) : 0;
      const ds = r.ds_grade !== null ? Number(r.ds_grade) : 0;
      const ep = r.exam_p_grade !== null ? Number(r.exam_p_grade) : 0;
      const er = r.exam_r_grade !== null ? Number(r.exam_r_grade) : 0;
      const coeff = Number(r.coefficient);
      const cred = Number(r.credits);
      const finalExam = Math.max(ep, er);

      const moy = Math.max(
        (tp * Number(r.tp_weight)) + (ds * Number(r.ds_weight)) + (ep * Number(r.exam_weight)),
        (tp * Number(r.tp_weight)) + (ds * Number(r.ds_weight)) + (finalExam * Number(r.exam_weight))
      );
      const roundedMoy = Math.round(moy * 100) / 100;

      totalPoints += roundedMoy * coeff;
      totalCoeffs += coeff;
      if (roundedMoy >= 10.0) totalCreditsEarned += cred;

      return {
        subjectId: r.subject_id,
        tpAverage: tp,
        dsGrade: ds,
        examPrincipale: ep,
        examRattrapage: er,
        finalGrade: roundedMoy,
        coefficient: coeff,
        credits: cred,
        status: roundedMoy >= 10.0 ? 'Validé' : 'Non Validé',
      };
    });

    const semesterAverage = totalCoeffs > 0 ? Math.round((totalPoints / totalCoeffs) * 100) / 100 : 0;
    let mention = 'Passable';
    if (semesterAverage >= 16) mention = 'Très Bien';
    else if (semesterAverage >= 14) mention = 'Bien';
    else if (semesterAverage >= 12) mention = 'Assez Bien';
    else if (semesterAverage < 10) mention = 'Ajourné';

    res.json({
      studentId,
      institution: 'ISLAIB Béja — Université de Jendouba',
      semesterAverage,
      totalCreditsEarned,
      mention,
      subjects,
    });
  });

  app.get('/api/grades/me', auth, requireRole('student'), async (req, res) => {
    const { rows } = await db.query(`
      SELECT 
        g.submission_id, 
        g.resource_id, 
        g.value, 
        g.comment, 
        g.rubric,
        g.session_type,
        g.published_at,
        tp_stat.tp_average,
        tp_stat.tp_count,
        app.id as appeal_id,
        app.status as appeal_status,
        app.reason as appeal_reason,
        app.teacher_comment as appeal_teacher_comment
      FROM grades g
      LEFT JOIN (
        SELECT resource_id, ROUND(AVG(value)::numeric, 2) AS tp_average, COUNT(*) AS tp_count
        FROM grades
        GROUP BY resource_id
      ) tp_stat ON tp_stat.resource_id = g.resource_id
      LEFT JOIN grade_appeals app ON app.submission_id = g.submission_id AND app.student_id = g.student_id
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
    const { rows } = await db.query(
      'SELECT * FROM grades WHERE resource_id = $1 ORDER BY published_at DESC LIMIT $2 OFFSET $3',
      [resourceId, limit, offset]
    );
    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.json(rows);
  });
}

if (require.main === module) runService({ name: 'grade-service', port: Number(opt('PORT', 3006)), sqlFiles: [path.join(__dirname, '..', 'sql', 'init.sql')], setup });
module.exports = { setup };
