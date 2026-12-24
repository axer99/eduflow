const path = require('path');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const { Server } = require('socket.io');
const { runService, authenticate, applyRoster, ROSTER_SQL, opt, HttpError } = require('@eduflow/common');

async function setup({ app, server, db, broker, jwtSecret, log }) {
  const io = new Server(server, { cors: { origin: true } });
  io.use((socket, next) => {
    try { socket.user = jwt.verify(socket.handshake.auth?.token, jwtSecret); next(); } catch { next(new Error('unauthorized')); }
  });
  io.on('connection', (s) => s.join(`user:${s.user.sub}`));

  const mailer = process.env.SMTP_HOST ? nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(opt('SMTP_PORT', 1025)), secure: false }) : null;
  const auth = authenticate(jwtSecret);

  // Persist + push in real time + e-mail (best effort: a mail failure never fails the event).
  const notify = async (c, userId, type, title, body, payload) => {
    const { rows } = await c.query('INSERT INTO notifications (user_id, type, title, body, payload) VALUES ($1,$2,$3,$4,$5) RETURNING *', [userId, type, title, body, payload]);
    io.to(`user:${userId}`).emit('notification', rows[0]);
    if (mailer) {
      const ct = (await c.query('SELECT email FROM contacts WHERE user_id = $1', [userId])).rows[0];
      if (ct) mailer.sendMail({ from: 'EduFlow <no-reply@eduflow.local>', to: ct.email, subject: title, text: body }).catch((e) => log.warn({ err: e.message }, 'mail failed'));
    }
  };
  const notifyRoster = async (c, subjectId, ...args) => {
    const { rows } = await c.query('SELECT DISTINCT student_id FROM rosters WHERE subject_id = $1', [subjectId]);
    for (const r of rows) await notify(c, r.student_id, ...args);
  };

  const handlers = {
    'user.created': (e, c) => c.query('INSERT INTO contacts (user_id, email, full_name) VALUES ($1,$2,$3) ON CONFLICT (user_id) DO UPDATE SET email = EXCLUDED.email', [e.data.userId, e.data.email, e.data.fullName]),
    'roster.updated': applyRoster,
    'resource.published': (e, c) => notifyRoster(c, e.data.subjectId, e.type, e.data.kind === 'tp' ? 'Nouveau TP' : e.data.kind === 'td' ? 'Nouveau TD' : 'Nouveau cours', e.data.title, e.data),
    'course.announcement_created': (e, c) => notifyRoster(c, e.data.subjectId, e.type, `Annonce (${e.data.subjectName || 'Cours'}) : ${e.data.title}`, e.data.body, e.data),
    'course.comment_created': (e, c) => (e.data.authorRole === 'student' && e.data.teacherId ? notify(c, e.data.teacherId, e.type, e.data.visibility === 'private' ? `Message privé de ${e.data.authorName}` : `Question en ${e.data.subjectName || 'cours'}`, e.data.title, e.data) : undefined),
    'course.comment_replied': (e, c) => (e.data.authorId !== e.data.questionAuthorId ? notify(c, e.data.questionAuthorId, e.type, e.data.visibility === 'private' ? `Réponse privée de ${e.data.authorName}` : `Nouvelle réponse (${e.data.subjectName || 'Forum'})`, `${e.data.authorName} a répondu à votre message.`, e.data) : undefined),
    'deadline.reminder': (e, c) => notifyRoster(c, e.data.subjectId, e.type, 'Rappel : TP à rendre sous 24 h', e.data.title, e.data),
    'attendance.absent': (e, c) => notify(c, e.data.studentId, e.type, 'Absence enregistrée', 'Une absence a été enregistrée pour une séance.', e.data),
    'attendance.excused': (e, c) => notify(c, e.data.studentId, e.type, 'Absence régularisée', 'Votre justification d absence a été validée avec succès.', e.data),
    'submission.created': (e, c) => notify(c, e.data.teacherId, e.type, e.data.isLate ? 'Rendu reçu (en retard)' : 'Rendu reçu', `Version ${e.data.version}`, e.data),
    'grade.published': (e, c) => notify(c, e.data.studentId, e.type, 'Note publiée', `Votre note : ${e.data.value}/20`, e.data),
    'grade.appealed': (e, c) => notify(c, e.data.teacherId, e.type, 'Demande de recours', 'Un recours sur note a été soumis par un étudiant.', e.data),
    'grade.appeal_resolved': (e, c) => notify(c, e.data.studentId, e.type, 'Résolution de recours', `Votre recours a été ${e.data.status === 'ACCEPTED' ? 'accepté' : 'rejeté'}.`, e.data),
    'risk.high': async (e, c) => { for (const t of e.data.teacherIds || []) await notify(c, t, e.type, 'Étudiant à risque élevé', (e.data.reasons || []).join(', '), e.data); },
    'risk.intervention': (e, c) => notify(c, e.data.studentId, e.type, e.data.type === 'meeting' ? 'Convocation pédagogique' : 'Alerte académique', e.data.message, e.data),
  };
  await broker.consume({
    queue: 'notification-service.events', bindings: Object.keys(handlers), db,
    handler: (env, c) => (handlers[env.type] ? handlers[env.type](env, c) : undefined),
  });

  app.get('/api/notifications', auth, async (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const offset = Math.max(Number(req.query.offset) || (page - 1) * limit, 0);
    const { rows } = await db.query('SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3', [req.user.sub, limit, offset]);
    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.json(rows);
  });
  app.post('/api/notifications/:id/read', auth, async (req, res) => {
    const r = await db.query('UPDATE notifications SET read_at = now() WHERE id = $1 AND user_id = $2', [req.params.id, req.user.sub]);
    if (!r.rowCount) throw new HttpError(404, 'not_found');
    res.status(204).end();
  });
}
if (require.main === module) runService({ name: 'notification-service', port: Number(opt('PORT', 3007)), sqlFiles: [ROSTER_SQL, path.join(__dirname, '..', 'sql', 'init.sql')], setup });
module.exports = { setup };
