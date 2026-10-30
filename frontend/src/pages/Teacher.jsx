import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { api, uploadFile } from '../api.js';

export default function Teacher() {
  const [subjects, setSubjects] = useState([]);
  const [subjectId, setSubjectId] = useState('');
  const [activeTab, setActiveTab] = useState('attendance'); // 'attendance' | 'resources' | 'grading'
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
  const [gradingSub, setGradingSub] = useState(null); // full sub object or null
  const [gradeInput, setGradeInput] = useState({ value: '', comment: '' });

  const [alert, setAlert] = useState(null); // { type: 'success'|'danger'|'warning'|'info', text: '' }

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
        .then((res) => {
          setResources(res);
          const tps = res.filter((r) => r.kind === 'tp');
          if (tps.length > 0 && (!selectedTp || selectedTp.subject_id !== subjectId)) {
            viewSubmissions(tps[0]);
          }
        })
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
      setAlert({ type: 'warning', text: 'La note doit être un nombre compris entre 0 et 20.' });
      return;
    }
    setAlert(null);
    try {
      await api(`/grades/${submissionId}`, {
        method: 'PUT',
        body: { value: val, comment: gradeInput.comment || undefined },
      });
      setAlert({ type: 'success', text: `Note de ${val}/20 enregistrée et publiée avec succès.` });
      setGradingSub(null);
      setGradeInput({ value: '', comment: '' });
      if (selectedTp) viewSubmissions(selectedTp);
    } catch (e) {
      setAlert({ type: 'danger', text: `Erreur d'enregistrement : ${e.message}` });
    }
  };

  const setDeadlinePreset = (days) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(23, 59, 0, 0);
    const pad = (n) => String(n).padStart(2, '0');
    const str = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    setForm({ ...form, deadline: str });
  };

  const tpsList = resources.filter((r) => r.kind === 'tp');

  return (
    <>
      {alert && (
        <div className={`alert alert-${alert.type}`} role="status">
          <span>{alert.text}</span>
        </div>
      )}

      {/* Top Banner: Active Subject & Class Status */}
      <div className="hero-card">
        <div className="flex-between">
          <div>
            <span className="text-muted" style={{ fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
              CLASSE & MATIÈRE ACTIVE
            </span>
            <div className="flex-row">
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                style={{ fontWeight: 600, minWidth: '280px', fontSize: '1.05rem', padding: '0.65rem 1rem' }}
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex-row">
            {session ? (
              <span className="projector-status-pill">
                <span className="pulse-dot"></span>
                Séance de présence active
              </span>
            ) : (
              <span className="badge badge-pending" style={{ padding: '0.5rem 0.85rem' }}>
                Aucune séance en cours
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Main Tabbed Navigation */}
      <nav className="nav-tabs" aria-label="Espaces enseignant">
        <button
          className={`nav-tab ${activeTab === 'attendance' ? 'active' : ''}`}
          onClick={() => setActiveTab('attendance')}
        >
          <span>🎯 Séance & QR Projecteur</span>
          {session && <span className="pulse-dot" style={{ marginLeft: '4px' }}></span>}
        </button>

        <button
          className={`nav-tab ${activeTab === 'resources' ? 'active' : ''}`}
          onClick={() => setActiveTab('resources')}
        >
          <span>📚 Documents & TPs</span>
          <span className="nav-tab-badge">{resources.length}</span>
        </button>

        <button
          className={`nav-tab ${activeTab === 'grading' ? 'active' : ''}`}
          onClick={() => setActiveTab('grading')}
        >
          <span>📝 Pupitre de Notation & Risques</span>
          <span className="nav-tab-badge">{tpsList.length}</span>
        </button>
      </nav>

      {/* TAB 1: ATTENDANCE & QR PROJECTOR */}
      {activeTab === 'attendance' && (
        <section className="card">
          <div className="flex-between" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
            <div>
              <h2 style={{ border: 'none', margin: 0, padding: 0 }}>Émargement & Projection du Code QR</h2>
              <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
                Projetez ce code sur l’écran de l'amphi. Les étudiants le scannent depuis leur smartphone.
              </p>
            </div>
            {session && (
              <button className="btn btn-danger" onClick={closeSession}>
                Clôturer la séance
              </button>
            )}
          </div>

          {!session ? (
            <div style={{ textAlign: 'center', padding: '3rem 1.5rem', background: 'var(--bg-subtle)', borderRadius: 'var(--radius-lg)' }}>
              <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>🎓</div>
              <h3 style={{ margin: '0 0 0.5rem' }}>Prêt à commencer le cours ?</h3>
              <p className="text-muted" style={{ maxWidth: '480px', margin: '0 auto 1.5rem' }}>
                Ouvrez la séance pour générer le code QR dynamique (renouvelé automatiquement toutes les 30 secondes via Redis).
              </p>
              <button className="btn btn-primary" onClick={openSession} disabled={!subjectId} style={{ padding: '0.75rem 2rem', fontSize: '1rem' }}>
                Ouvrir la séance de présence
              </button>
            </div>
          ) : (
            <div className="projector-card">
              <div className="flex-between" style={{ marginBottom: '1rem' }}>
                <span className="projector-status-pill">
                  <span className="pulse-dot"></span>
                  Projection active en classe
                </span>
                <span className="badge badge-ontime" style={{ fontSize: '0.85rem' }}>
                  Jeton dynamique Redis (TTL 30s)
                </span>
              </div>

              {qr ? (
                <div>
                  <div className="projector-qr-box">
                    <QRCodeSVG
                      value={JSON.stringify({ sessionId: qr.sessionId, token: qr.token })}
                      size={280}
                      level="H"
                    />
                  </div>

                  <div className="countdown-bar-container" style={{ maxWidth: '360px', margin: '1rem auto' }}>
                    <div
                      className="countdown-bar"
                      style={{
                        width: `${Math.max(0, (countdown / 30) * 100)}%`,
                        background: countdown <= 5 ? '#dc2626' : 'var(--primary)',
                      }}
                    ></div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'center', gap: '1.5rem', fontSize: '0.95rem' }}>
                    <span className="text-muted">Séance : <strong>{qr.sessionId.slice(0, 8)}…</strong></span>
                    <span style={{ fontWeight: 700, color: countdown <= 5 ? '#dc2626' : 'var(--text-primary)' }}>
                      Renouvellement dans : {countdown} s
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-muted">Génération du code QR en cours…</p>
              )}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: PUBLISH DOCUMENTS & TPS */}
      {activeTab === 'resources' && (
        <div style={{ display: 'grid', gap: '1.5rem' }}>
          <section className="card">
            <h2>Publier un Document ou Devoir (TP)</h2>
            <div className="grid-2" style={{ marginBottom: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                  Type de contenu
                </label>
                <select
                  value={form.kind}
                  onChange={(e) => setForm({ ...form, kind: e.target.value })}
                  style={{ width: '100%' }}
                >
                  <option value="tp">Travail Pratique (TP à rendre)</option>
                  <option value="course">Support de cours (PDF / Document)</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                  Titre du document
                </label>
                <input
                  placeholder="ex: TP 1 — Communication RabbitMQ"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>
            </div>

            {form.kind === 'tp' && (
              <div style={{ background: 'var(--bg-subtle)', padding: '1rem', borderRadius: 'var(--radius-md)', marginBottom: '1.25rem' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                  Date et heure limite de rendu
                </label>
                <div className="flex-row">
                  <input
                    type="datetime-local"
                    value={form.deadline}
                    onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                    style={{ minWidth: '260px' }}
                  />
                  <div className="flex-row" style={{ gap: '0.35rem' }}>
                    <button type="button" className="btn btn-secondary" style={{ minHeight: '36px', fontSize: '0.8rem' }} onClick={() => setDeadlinePreset(3)}>
                      +3 jours
                    </button>
                    <button type="button" className="btn btn-secondary" style={{ minHeight: '36px', fontSize: '0.8rem' }} onClick={() => setDeadlinePreset(7)}>
                      +1 semaine
                    </button>
                    <button type="button" className="btn btn-secondary" style={{ minHeight: '36px', fontSize: '0.8rem' }} onClick={() => setDeadlinePreset(14)}>
                      +2 semaines
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div>
              <label className="btn btn-primary" style={{ cursor: 'pointer', padding: '0.75rem 1.5rem' }}>
                {publishing ? 'Publication vers MinIO en cours…' : '📁 Sélectionner le fichier et publier'}
                <input
                  type="file"
                  style={{ display: 'none' }}
                  disabled={publishing}
                  onChange={(e) => e.target.files[0] && handlePublish(e.target.files[0])}
                />
              </label>
            </div>
          </section>

          <section className="card">
            <h2>Documents et Devoirs Publiés ({resources.length})</h2>
            {resources.length === 0 ? (
              <p className="text-muted">Aucun document publié dans cette matière.</p>
            ) : (
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Titre</th>
                      <th>Date limite</th>
                      <th>Publication</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resources.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <span className={`badge ${r.kind === 'tp' ? 'badge-ontime' : 'badge-pending'}`}>
                            {r.kind === 'tp' ? 'TP à rendre' : 'Support de cours'}
                          </span>
                        </td>
                        <td style={{ fontWeight: 600 }}>{r.title}</td>
                        <td>
                          {r.deadline ? (
                            <span>{new Date(r.deadline).toLocaleString('fr-FR')}</span>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                        <td className="text-muted">
                          {new Date(r.created_at).toLocaleDateString('fr-FR')}
                        </td>
                        <td>
                          <div className="flex-row">
                            {r.kind === 'tp' && (
                              <button
                                className="btn btn-primary"
                                style={{ minHeight: '34px', fontSize: '0.82rem' }}
                                onClick={() => {
                                  setActiveTab('grading');
                                  viewSubmissions(r);
                                }}
                              >
                                Évaluer les rendus
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: GRADING & RISK MONITORING DESK */}
      {activeTab === 'grading' && (
        <section className="card">
          <div className="flex-between" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
            <div>
              <h2 style={{ border: 'none', margin: 0, padding: 0 }}>Pupitre de Notation & Détection des Risques</h2>
              <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
                Évaluez les travaux déposés et visualisez les alertes de risque pédagogique calculées par l’IA.
              </p>
            </div>

            {tpsList.length > 0 && (
              <div className="flex-row">
                <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>Choisir le TP :</label>
                <select
                  value={selectedTp?.id || ''}
                  onChange={(e) => {
                    const tp = tpsList.find((t) => t.id === e.target.value);
                    if (tp) viewSubmissions(tp);
                  }}
                  style={{ minWidth: '220px' }}
                >
                  {tpsList.map((tp) => (
                    <option key={tp.id} value={tp.id}>
                      {tp.title}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {tpsList.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem', background: 'var(--bg-subtle)', borderRadius: 'var(--radius-md)' }}>
              <p className="text-muted" style={{ margin: 0 }}>
                Aucun TP à rendre n’a été publié dans cette matière. Publiez-en un dans l’onglet <strong>Documents & TPs</strong>.
              </p>
            </div>
          ) : !selectedTp ? (
            <p className="text-muted">Sélectionnez un TP ci-dessus pour consulter les rendus.</p>
          ) : !submissionsData ? (
            <p className="text-muted">Chargement des copies…</p>
          ) : (
            <div>
              <div className="flex-row" style={{ gap: '1rem', marginBottom: '1.25rem' }}>
                <div className="stat-card" style={{ flex: 1 }}>
                  <div className="stat-val">{submissionsData.submitted.length}</div>
                  <div className="stat-label">Copies rendues</div>
                </div>
                <div className="stat-card" style={{ flex: 1 }}>
                  <div className="stat-val" style={{ color: '#dc2626' }}>{submissionsData.missing.length}</div>
                  <div className="stat-label">Non rendus</div>
                </div>
              </div>

              {submissionsData.submitted.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem', background: 'var(--bg-subtle)', borderRadius: 'var(--radius-md)' }}>
                  <p className="text-muted" style={{ margin: 0 }}>
                    Aucun étudiant n’a encore déposé sa copie pour <strong>{selectedTp.title}</strong>.
                  </p>
                </div>
              ) : (
                <div className="table-responsive">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Étudiant</th>
                        <th>Version</th>
                        <th>Horodatage</th>
                        <th>Indicateur Risque</th>
                        <th>Actions</th>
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
                            <td style={{ fontWeight: 600 }}>
                              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.85rem' }}>
                                {sub.student_id.slice(0, 8)}…
                              </span>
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
                                style={{ cursor: 'help' }}
                              >
                                {risk ? `${risk.level} (${risk.score})` : 'Calcul…'}
                              </span>
                            </td>
                            <td>
                              <div className="flex-row">
                                <button
                                  className="btn btn-secondary"
                                  style={{ minHeight: '34px', fontSize: '0.82rem' }}
                                  onClick={() => downloadSubmission(sub.id)}
                                >
                                  📥 Télécharger
                                </button>
                                <button
                                  className="btn btn-primary"
                                  style={{ minHeight: '34px', fontSize: '0.82rem' }}
                                  onClick={() => {
                                    setGradingSub(sub);
                                    setGradeInput({ value: '', comment: '' });
                                  }}
                                >
                                  ✏️ Noter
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
            </div>
          )}

          {/* Focused Grading Modal */}
          {gradingSub && (
            <div className="modal-overlay">
              <div className="modal-card">
                <h3 style={{ margin: '0 0 0.5rem' }}>Évaluer la copie de l'étudiant</h3>
                <p className="text-muted" style={{ margin: '0 0 1.25rem' }}>
                  Étudiant : <code>{gradingSub.student_id}</code> (v{gradingSub.version})
                </p>

                <div style={{ display: 'grid', gap: '1rem', marginBottom: '1.5rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                      Note sur 20
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="20"
                      step="0.25"
                      placeholder="ex: 15.5"
                      value={gradeInput.value}
                      autoFocus
                      onChange={(e) => setGradeInput({ ...gradeInput, value: e.target.value })}
                      style={{ width: '100%', fontSize: '1.1rem', fontWeight: 700 }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                      Commentaire pédagogique
                    </label>
                    <textarea
                      rows={3}
                      placeholder="Remarques pédagogiques pour l'étudiant…"
                      value={gradeInput.comment}
                      onChange={(e) => setGradeInput({ ...gradeInput, comment: e.target.value })}
                      style={{ width: '100%', resize: 'vertical' }}
                    />
                  </div>
                </div>

                <div className="flex-row" style={{ justifyContent: 'flex-end', gap: '0.75rem' }}>
                  <button className="btn btn-secondary" onClick={() => setGradingSub(null)}>
                    Annuler
                  </button>
                  <button className="btn btn-primary" onClick={() => submitGrade(gradingSub.id)}>
                    Publier la note
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}
