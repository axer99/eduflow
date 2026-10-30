import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { api, uploadFile } from '../api.js';

export default function Teacher() {
  const [subjects, setSubjects] = useState([]);
  const [subjectId, setSubjectId] = useState('');
  const [resources, setResources] = useState([]);
  const [form, setForm] = useState({ kind: 'tp', title: '', deadline: '' });
  const [publishing, setPublishing] = useState(false);

  // Attendance session & live projection
  const [session, setSession] = useState(null);
  const [qr, setQr] = useState(null);
  const [countdown, setCountdown] = useState(30);

  // Submissions review & grading
  const [selectedTp, setSelectedTp] = useState(null);
  const [submissionsData, setSubmissionsData] = useState(null);
  const [studentRisks, setStudentRisks] = useState({});
  const [gradingSubId, setGradingSubId] = useState(null);
  const [gradeInput, setGradeInput] = useState({ value: '', comment: '' });

  const [alert, setAlert] = useState(null); // { type: 'success'|'danger'|'warning', text: '' }

  // Load teacher subjects on mount
  useEffect(() => {
    api('/subjects')
      .then((s) => {
        setSubjects(s);
        if (s.length > 0) setSubjectId(s[0].id);
      })
      .catch((e) => setAlert({ type: 'danger', text: `Erreur de chargement : ${e.message}` }));
  }, []);

  // Reload resources and active session when active subject changes
  useEffect(() => {
    if (subjectId) {
      api(`/resources?subjectId=${subjectId}`)
        .then(setResources)
        .catch(() => setResources([]));
      api(`/attendance/sessions/active?subjectId=${subjectId}`)
        .then(setSession)
        .catch(() => setSession(null));
    }
  }, [subjectId]);

  // Live QR refresh and 30s countdown loop
  useEffect(() => {
    if (!session) {
      setQr(null);
      return undefined;
    }

    let intervalId;
    let timerId;

    const fetchToken = async () => {
      try {
        const data = await api(`/attendance/sessions/${session.id}/qr`);
        setQr(data);
        setCountdown(data.expiresIn || 30);
      } catch (e) {
        setAlert({ type: 'warning', text: `Erreur rafraîchissement QR : ${e.message}` });
      }
    };

    fetchToken();
    intervalId = setInterval(fetchToken, 20000); // refresh every 20s before Redis TTL (30s) expires

    timerId = setInterval(() => {
      setCountdown((prev) => (prev > 1 ? prev - 1 : 30));
    }, 1000);

    return () => {
      clearInterval(intervalId);
      clearInterval(timerId);
    };
  }, [session]);

  const handlePublish = async (file) => {
    if (!file || !form.title.trim()) {
      setAlert({ type: 'warning', text: 'Veuillez saisir un titre et sélectionner un fichier.' });
      return;
    }
    setPublishing(true);
    setAlert(null);
    try {
      const up = await uploadFile('/resources/upload-url', file);
      await api('/resources', {
        method: 'POST',
        body: {
          subjectId,
          kind: form.kind,
          title: form.title,
          deadline: form.kind === 'tp' && form.deadline ? new Date(form.deadline).toISOString() : undefined,
          ...up,
        },
      });
      setAlert({ type: 'success', text: `Document publié avec succès : "${form.title}"` });
      setForm({ kind: 'tp', title: '', deadline: '' });
      const updated = await api(`/resources?subjectId=${subjectId}`);
      setResources(updated);
    } catch (e) {
      setAlert({ type: 'danger', text: `Erreur de publication : ${e.message}` });
    } finally {
      setPublishing(false);
    }
  };

  const openSession = async () => {
    setAlert(null);
    try {
      const s = await api('/attendance/sessions', { method: 'POST', body: { subjectId } });
      setSession(s);
      setAlert({ type: 'success', text: 'Séance de cours ouverte. Le code QR est projeté.' });
    } catch (e) {
      if (e.message && e.message.includes('session_already_open')) {
        try {
          const active = await api(`/attendance/sessions/active?subjectId=${subjectId}`);
          setSession(active);
          setAlert({ type: 'info', text: 'Séance en cours reprise. Le code QR est synchronisé.' });
          return;
        } catch {}
      }
      setAlert({ type: 'danger', text: `Impossible d'ouvrir la séance : ${e.message}` });
    }
  };

  const closeSession = async () => {
    if (!session) return;
    setAlert(null);
    try {
      const res = await api(`/attendance/sessions/${session.id}/close`, { method: 'POST' });
      setAlert({
        type: 'info',
        text: `Séance clôturée avec succès. ${res.absent} étudiant(s) marqué(s) absent(s).`,
      });
      setSession(null);
      setQr(null);
    } catch (e) {
      setAlert({ type: 'danger', text: `Erreur lors de la clôture : ${e.message}` });
    }
  };

  const viewSubmissions = async (tp) => {
    setSelectedTp(tp);
    setSubmissionsData(null);
    setAlert(null);
    try {
      const data = await api(`/submissions?resourceId=${tp.id}`);
      setSubmissionsData(data);

      // Fetch risk scores for all submitting students
      const risks = {};
      await Promise.all(
        data.submitted.map(async (s) => {
          try {
            const r = await api(`/risk/students/${s.student_id}`);
            risks[s.student_id] = r;
          } catch {}
        })
      );
      setStudentRisks(risks);
    } catch (e) {
      setAlert({ type: 'danger', text: `Erreur chargement des rendus : ${e.message}` });
    }
  };

  const downloadSubmission = async (subId) => {
    try {
      const { url } = await api(`/submissions/${subId}/download`);
      window.open(url, '_blank');
    } catch (e) {
      setAlert({ type: 'danger', text: `Erreur téléchargement : ${e.message}` });
    }
  };

  const submitGrade = async (submissionId) => {
    const val = parseFloat(gradeInput.value);
    if (isNaN(val) || val < 0 || val > 20) {
      setAlert({ type: 'warning', text: 'La note doit être comprise entre 0 et 20.' });
      return;
    }
    setAlert(null);
    try {
      await api(`/grades/${submissionId}`, {
        method: 'PUT',
        body: { value: val, comment: gradeInput.comment || undefined },
      });
      setAlert({ type: 'success', text: `Note de ${val}/20 enregistrée et publiée.` });
      setGradingSubId(null);
      setGradeInput({ value: '', comment: '' });
      if (selectedTp) viewSubmissions(selectedTp);
    } catch (e) {
      setAlert({ type: 'danger', text: `Erreur d'enregistrement : ${e.message}` });
    }
  };

  return (
    <>
      {alert && (
        <div className={`alert alert-${alert.type}`}>
          <span>{alert.text}</span>
        </div>
      )}

      {/* 1. Subject Selector */}
      <section className="card">
        <h2>Matière Active</h2>
        <div className="flex-row">
          <label style={{ fontWeight: 600 }}>Sélectionner la classe / matière :</label>
          <select
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            style={{ minWidth: '260px' }}
          >
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
      </section>

      {/* 2. Live Attendance Session (Projector Mode) */}
      <section className="card">
        <h2>
          <span>Séance de Présence & Code QR</span>
          {session ? (
            <span className="badge badge-ontime">Séance en cours</span>
          ) : (
            <span className="badge badge-pending">Aucune séance active</span>
          )}
        </h2>

        {!session ? (
          <div>
            <p className="text-muted" style={{ margin: '0 0 1rem' }}>
              Ouvrez une séance en classe pour projeter le code QR dynamique aux étudiants.
            </p>
            <button className="btn btn-primary" onClick={openSession} disabled={!subjectId}>
              Ouvrir la séance de présence
            </button>
          </div>
        ) : (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <p className="text-muted" style={{ margin: 0 }}>
                Projetez ce code QR sur l’écran de la salle. Le jeton s’actualise automatiquement.
              </p>
              <button className="btn btn-danger" onClick={closeSession}>
                Clôturer la séance
              </button>
            </div>

            {qr && (
              <div className="qr-projector-box">
                <div style={{ background: '#ffffff', padding: '1rem', display: 'inline-block', borderRadius: '8px' }}>
                  <QRCodeSVG
                    value={JSON.stringify({ sessionId: qr.sessionId, token: qr.token })}
                    size={260}
                    level="H"
                  />
                </div>

                <div className="countdown-bar-container">
                  <div
                    className="countdown-bar"
                    style={{ width: `${Math.max(0, (countdown / 30) * 100)}%` }}
                  ></div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                  <span>Jeton actif</span>
                  <span style={{ fontWeight: 700 }}>Expiration dans {countdown} s</span>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. Publish Document or TP */}
      <section className="card">
        <h2>Publier un Document ou Devoir (TP)</h2>
        <div className="grid-2">
          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Type</label>
            <select
              value={form.kind}
              onChange={(e) => setForm({ ...form, kind: e.target.value })}
              style={{ width: '100%' }}
            >
              <option value="tp">Travail Pratique (TP à rendre)</option>
              <option value="course">Support de cours (PDF)</option>
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Titre</label>
            <input
              placeholder="ex: TP 1 — Communication RabbitMQ"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              style={{ width: '100%' }}
            />
          </div>
        </div>

        {form.kind === 'tp' && (
          <div style={{ marginTop: '1rem' }}>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Date limite de rendu</label>
            <input
              type="datetime-local"
              value={form.deadline}
              onChange={(e) => setForm({ ...form, deadline: e.target.value })}
              style={{ width: '100%', maxWidth: '320px' }}
            />
          </div>
        )}

        <div style={{ marginTop: '1rem' }}>
          <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
            {publishing ? 'Publication en cours…' : 'Choisir le fichier et publier'}
            <input
              type="file"
              style={{ display: 'none' }}
              disabled={publishing}
              onChange={(e) => e.target.files[0] && handlePublish(e.target.files[0])}
            />
          </label>
        </div>
      </section>

      {/* 4. Submissions Desk & Grading */}
      <section className="card">
        <h2>Travaux Pratiques & Évaluation des Rendus</h2>

        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Titre du TP</th>
                <th>Date limite</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {resources.filter((r) => r.kind === 'tp').length === 0 ? (
                <tr>
                  <td colSpan="3" className="text-muted">Aucun TP publié dans cette matière.</td>
                </tr>
              ) : (
                resources.filter((r) => r.kind === 'tp').map((r) => (
                  <tr key={r.id}>
                    <td style={{ fontWeight: 600 }}>{r.title}</td>
                    <td>{r.deadline ? new Date(r.deadline).toLocaleString('fr-FR') : 'Sans délai'}</td>
                    <td>
                      <button className="btn btn-secondary" onClick={() => viewSubmissions(r)}>
                        Consulter les rendus
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {selectedTp && submissionsData && (
          <div style={{ marginTop: '1.5rem', borderTop: '2px solid var(--border-color)', paddingTop: '1rem' }}>
            <h3>Rendus reçus pour : {selectedTp.title}</h3>
            <p className="text-muted" style={{ marginBottom: '1rem' }}>
              {submissionsData.submitted.length} copie(s) rendue(s) • {submissionsData.missing.length} étudiant(s) n’ont pas rendu.
            </p>

            {submissionsData.submitted.length === 0 ? (
              <p className="text-muted">Aucun étudiant n’a encore déposé ce devoir.</p>
            ) : (
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Étudiant</th>
                      <th>Version</th>
                      <th>Dépôt</th>
                      <th>Indicateur Risque</th>
                      <th>Actions & Notation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {submissionsData.submitted.map((sub) => {
                      const risk = studentRisks[sub.student_id];
                      const riskBadgeClass = !risk
                        ? 'badge-pending'
                        : risk.level === 'HIGH'
                        ? 'badge-risk-high'
                        : risk.level === 'MEDIUM'
                        ? 'badge-risk-med'
                        : 'badge-risk-low';

                      return (
                        <tr key={sub.id}>
                          <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.85rem' }}>
                            {sub.student_id.slice(0, 8)}…
                          </td>
                          <td>v{sub.version}</td>
                          <td>
                            <span className={`badge ${sub.status === 'LATE' ? 'badge-late' : 'badge-ontime'}`}>
                              {sub.status === 'LATE' ? 'En retard' : 'À temps'}
                            </span>
                          </td>
                          <td>
                            <span
                              className={`badge ${riskBadgeClass}`}
                              title={Array.isArray(risk?.reasons) ? risk.reasons.join('; ') : (typeof risk?.reasons === 'string' ? risk.reasons : '')}
                            >
                              {risk ? `${risk.level} (${risk.score})` : 'Calcul…'}
                            </span>
                          </td>
                          <td>
                            <div className="flex-row">
                              <button className="btn btn-secondary" onClick={() => downloadSubmission(sub.id)}>
                                Télécharger
                              </button>
                              <button
                                className="btn btn-primary"
                                onClick={() => {
                                  setGradingSubId(sub.id);
                                  setGradeInput({ value: '', comment: '' });
                                }}
                              >
                                Noter
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {gradingSubId && (
              <div className="card" style={{ marginTop: '1rem', background: 'var(--bg-subtle)' }}>
                <h4 style={{ margin: '0 0 0.5rem' }}>Saisir la note d’évaluation</h4>
                <div className="flex-row">
                  <input
                    type="number"
                    min="0"
                    max="20"
                    step="0.25"
                    placeholder="Note / 20"
                    value={gradeInput.value}
                    onChange={(e) => setGradeInput({ ...gradeInput, value: e.target.value })}
                    style={{ width: '120px' }}
                  />
                  <input
                    type="text"
                    placeholder="Commentaire pédagogique"
                    value={gradeInput.comment}
                    onChange={(e) => setGradeInput({ ...gradeInput, comment: e.target.value })}
                    style={{ flex: 1, minWidth: '200px' }}
                  />
                  <button className="btn btn-primary" onClick={() => submitGrade(gradingSubId)}>
                    Publier la note
                  </button>
                  <button className="btn btn-secondary" onClick={() => setGradingSubId(null)}>
                    Annuler
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </>
  );
}
