import { useEffect, useState, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { api, uploadFile } from '../api.js';

export default function Student() {
  const [subjects, setSubjects] = useState([]);
  const [resources, setResources] = useState([]);
  const [grades, setGrades] = useState(null);
  const [attendance, setAttendance] = useState(null);
  const [activeTab, setActiveTab] = useState('scanner'); // 'scanner' | 'assignments' | 'grades'
  const [alert, setAlert] = useState(null); // { type: 'success'|'warning'|'danger'|'info', text: '' }
  const [receipt, setReceipt] = useState(null);
  const [uploadingId, setUploadingId] = useState(null);
  const [resourceFilter, setResourceFilter] = useState('all'); // 'all' | 'tp' | 'course'

  // Manual fallback inputs
  const [manualScan, setManualScan] = useState({ sessionId: '', token: '' });
  const [isScanning, setIsScanning] = useState(false);
  const qrScannerRef = useRef(null);

  const loadData = () => {
    api('/subjects').then(setSubjects).catch(() => {});
    api('/resources').then(setResources).catch(() => {});
    api('/grades/me').then(setGrades).catch(() => {});
    api('/attendance/me').then(setAttendance).catch(() => {});
  };

  useEffect(() => {
    loadData();
  }, []);

  const downloadResource = async (r) => {
    try {
      const { url } = await api(`/resources/${r.id}/download`);
      window.open(url, '_blank');
    } catch (e) {
      setAlert({ type: 'danger', text: `Échec du téléchargement : ${e.message}` });
    }
  };

  const handleTpSubmit = async (r, file) => {
    if (!file) return;
    setUploadingId(r.id);
    setAlert(null);
    try {
      const up = await uploadFile('/submissions/upload-url', file, { resourceId: r.id });
      const rec = await api('/submissions', { method: 'POST', body: { resourceId: r.id, ...up } });
      setReceipt({
        title: r.title,
        version: rec.version,
        status: rec.status,
        submittedAt: rec.submittedAt,
      });
      setAlert({
        type: 'success',
        text: `Dépôt validé avec succès (Version ${rec.version}) — ${rec.status === 'LATE' ? 'En retard' : 'À temps'}.`,
      });
      loadData();
    } catch (e) {
      const msg = e.status === 403 && e.message === 'deadline_passed'
        ? 'Dépôt refusé : la date limite est expirée.'
        : `Erreur lors du dépôt : ${e.message}`;
      setAlert({ type: 'danger', text: msg });
    } finally {
      setUploadingId(null);
    }
  };

  const processAttendanceScan = async (sessionId, token) => {
    setAlert(null);
    try {
      await api('/attendance/scan', { method: 'POST', body: { sessionId, token } });
      setAlert({ type: 'success', text: 'Présence validée avec succès pour cette séance !' });
      loadData();
      if (isScanning) stopCameraScanner();
    } catch (e) {
      let message = `Erreur : ${e.message}`;
      let alertType = 'danger';

      if (e.status === 410) {
        message = 'Code QR expiré. Veuillez rescanner le nouveau code affiché à l’écran.';
        alertType = 'warning';
      } else if (e.status === 409) {
        message = 'Votre présence a déjà été validée pour cette séance.';
        alertType = 'info';
      } else if (e.status === 403) {
        message = 'Accès refusé : vous n’êtes pas inscrit à cette matière.';
        alertType = 'danger';
      }

      setAlert({ type: alertType, text: message });
    }
  };

  const startCameraScanner = async () => {
    setIsScanning(true);
    setAlert(null);
    try {
      const html5QrCode = new Html5Qrcode('qr-reader-target');
      qrScannerRef.current = html5QrCode;

      await html5QrCode.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 250 } },
        (decodedText) => {
          try {
            const data = JSON.parse(decodedText);
            if (data.sessionId && data.token) {
              processAttendanceScan(data.sessionId, data.token);
            } else {
              setAlert({ type: 'warning', text: 'Format de code QR non reconnu.' });
            }
          } catch {
            setAlert({ type: 'warning', text: 'Format de code QR invalide.' });
          }
        },
        () => {} // silent scan frame errors
      );
    } catch (err) {
      setIsScanning(false);
      setAlert({ type: 'danger', text: `Accès caméra impossible : ${err?.message || err}. Utilisez la saisie manuelle ci-dessous.` });
    }
  };

  const stopCameraScanner = async () => {
    if (qrScannerRef.current) {
      try {
        await qrScannerRef.current.stop();
        qrScannerRef.current.clear();
      } catch {}
      qrScannerRef.current = null;
    }
    setIsScanning(false);
  };

  const filteredResources = resources.filter((r) => {
    if (resourceFilter === 'tp') return r.kind === 'tp';
    if (resourceFilter === 'course') return r.kind === 'course';
    return true;
  });

  const tpsCount = resources.filter((r) => r.kind === 'tp').length;

  return (
    <>
      {alert && (
        <div className={`alert alert-${alert.type}`} role="status">
          <span>{alert.text}</span>
        </div>
      )}

      {/* Student Profile & Academic Summary Banner */}
      <div className="hero-card">
        <div className="flex-between">
          <div>
            <span className="text-muted" style={{ fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
              ESPACE ÉTUDIANT
            </span>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              Bienvenue sur votre portail académique
            </div>
            <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
              {subjects.length > 0 ? (
                <>Inscrit en : {subjects.map((s) => s.name).join(' • ')}</>
              ) : (
                'Aucune matière enregistrée'
              )}
            </p>
          </div>

          <div className="flex-row">
            {/* GPA Card */}
            {grades && grades.average !== null && grades.average !== undefined ? (
              <div className="stat-card" style={{ padding: '0.6rem 1rem', textAlign: 'center' }}>
                <div style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--primary)' }}>
                  {Number(grades.average).toFixed(2)} / 20
                </div>
                <div className="stat-label">Moyenne Générale</div>
              </div>
            ) : (
              <span className="badge badge-pending">Moyenne en attente</span>
            )}

            {/* Total Absences Card */}
            <div className="stat-card" style={{ padding: '0.6rem 1rem', textAlign: 'center' }}>
              <div
                style={{
                  fontSize: '1.35rem',
                  fontWeight: 700,
                  color: (attendance?.totalAbsences || 0) > 0 ? '#b91c1c' : '#15803d',
                }}
              >
                {attendance?.totalAbsences || 0}
              </div>
              <div className="stat-label">Absences au total</div>
            </div>
          </div>
        </div>
      </div>

      {/* Modern Fluid Navigation Tabs */}
      <nav className="nav-tabs" aria-label="Espaces étudiant">
        <button
          className={`nav-tab ${activeTab === 'scanner' ? 'active' : ''}`}
          onClick={() => setActiveTab('scanner')}
        >
          <span>📸 Présence & Absences</span>
          {attendance?.totalAbsences > 0 ? (
            <span className="badge badge-absent" style={{ marginLeft: '4px', fontSize: '0.72rem' }}>
              {attendance.totalAbsences} abs.
            </span>
          ) : (
            <span className="badge badge-ontime" style={{ marginLeft: '4px', fontSize: '0.72rem' }}>
              100%
            </span>
          )}
        </button>

        <button
          className={`nav-tab ${activeTab === 'assignments' ? 'active' : ''}`}
          onClick={() => setActiveTab('assignments')}
        >
          <span>📋 Mes Devoirs & TPs</span>
          <span className="nav-tab-badge">{tpsCount}</span>
        </button>

        <button
          className={`nav-tab ${activeTab === 'grades' ? 'active' : ''}`}
          onClick={() => setActiveTab('grades')}
        >
          <span>🎓 Relevé de Notes & Moyennes</span>
          {grades?.grades && (
            <span className="nav-tab-badge">{grades.grades.length}</span>
          )}
        </button>
      </nav>

      {/* ========================================================= */}
      {/* TAB 1: ATTENDANCE & ABSENCES BY COURSE                   */}
      {/* ========================================================= */}
      {activeTab === 'scanner' && (
        <div style={{ display: 'grid', gap: '1.5rem' }}>
          {/* Section A: Live Scanner */}
          <section className="card">
            <div style={{ textAlign: 'center', maxWidth: '520px', margin: '0 auto 1.5rem' }}>
              <h2 style={{ border: 'none', margin: '0 0 0.5rem', justifyContent: 'center' }}>
                Émargement Express (Code QR)
              </h2>
              <p className="text-muted" style={{ margin: 0 }}>
                Pointez la caméra de votre téléphone vers l’écran du professeur pour valider votre présence en direct.
              </p>
            </div>

            <div className="scanner-viewport-card" style={{ maxWidth: '420px', margin: '0 auto' }}>
              <div
                id="qr-reader-target"
                style={{
                  width: '100%',
                  minHeight: isScanning ? '260px' : '0',
                  borderRadius: 'var(--radius-md)',
                  overflow: 'hidden',
                  background: isScanning ? '#000000' : 'transparent',
                }}
              ></div>

              <div style={{ marginTop: '1.25rem' }}>
                {!isScanning ? (
                  <button
                    className="btn btn-primary"
                    onClick={startCameraScanner}
                    style={{ width: '100%', padding: '0.85rem 1.5rem', fontSize: '1rem', boxShadow: 'var(--shadow-sm)' }}
                  >
                    📸 Activer la caméra et scanner
                  </button>
                ) : (
                  <button className="btn btn-danger" onClick={stopCameraScanner} style={{ width: '100%', padding: '0.75rem' }}>
                    Arrêter la caméra
                  </button>
                )}
              </div>

              <details style={{ marginTop: '1.5rem', textAlign: 'left', borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
                <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                  Saisie manuelle du code (secours)
                </summary>
                <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.75rem' }}>
                  <input
                    placeholder="ID de la séance (ex: 8b1...)"
                    value={manualScan.sessionId}
                    onChange={(e) => setManualScan({ ...manualScan, sessionId: e.target.value })}
                    style={{ width: '100%' }}
                  />
                  <input
                    placeholder="Code jeton (token)"
                    value={manualScan.token}
                    onChange={(e) => setManualScan({ ...manualScan, token: e.target.value })}
                    style={{ width: '100%' }}
                  />
                  <button
                    className="btn btn-secondary"
                    onClick={() => processAttendanceScan(manualScan.sessionId, manualScan.token)}
                    style={{ width: '100%' }}
                  >
                    Valider le jeton manuellement
                  </button>
                </div>
              </details>
            </div>
          </section>

          {/* Section B: Absences Breakdown by Course */}
          <section className="card">
            <div className="flex-between" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
              <div>
                <h2 style={{ border: 'none', margin: 0, padding: 0 }}>Bilan d'Assiduité par Cours</h2>
                <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
                  Nombre d’absences et taux de présence officiel pour chaque matière.
                </p>
              </div>

              <span
                className={`badge ${(attendance?.totalAbsences || 0) > 0 ? 'badge-absent' : 'badge-ontime'}`}
                style={{ fontSize: '0.88rem', padding: '0.4rem 0.8rem' }}
              >
                {attendance?.totalAbsences || 0} absence(s) au total
              </span>
            </div>

            {!attendance?.summary || attendance.summary.length === 0 ? (
              <p className="text-muted">Aucune séance d'émargement enregistrée pour le moment.</p>
            ) : (
              <div className="grid-2">
                {attendance.summary.map((s) => {
                  const rate = s.totalSessions > 0 ? Math.round((s.presentCount / s.totalSessions) * 100) : 100;
                  return (
                    <div
                      key={s.subjectId}
                      className="stat-card"
                      style={{
                        borderLeft: `4px solid ${s.absentCount > 0 ? '#b91c1c' : '#15803d'}`,
                      }}
                    >
                      <div className="flex-between" style={{ marginBottom: '0.5rem' }}>
                        <span style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--text-primary)' }}>
                          {s.subjectName}
                        </span>
                        <span className={`badge ${s.absentCount > 0 ? 'badge-absent' : 'badge-ontime'}`}>
                          {s.absentCount} absence{s.absentCount > 1 ? 's' : ''}
                        </span>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                        <span>Séances assistées : <strong>{s.presentCount} / {s.totalSessions}</strong></span>
                        <span style={{ fontWeight: 600 }}>Taux : {rate}%</span>
                      </div>

                      <div className="countdown-bar-container" style={{ margin: '0.65rem 0 0', height: '5px' }}>
                        <div
                          className="countdown-bar"
                          style={{
                            width: `${rate}%`,
                            background: rate < 80 ? '#b91c1c' : '#15803d',
                          }}
                        ></div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Attendance History */}
            {attendance?.records && attendance.records.length > 0 && (
              <details style={{ marginTop: '1.5rem', borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
                <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                  Consulter l'historique détaillé des séances ({attendance.records.length})
                </summary>
                <div className="table-responsive" style={{ marginTop: '0.75rem' }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Matière</th>
                        <th>Date de la séance</th>
                        <th>Statut</th>
                      </tr>
                    </thead>
                    <tbody>
                      {attendance.records.map((r) => (
                        <tr key={r.session_id}>
                          <td style={{ fontWeight: 600 }}>{r.subject_name}</td>
                          <td>{new Date(r.opened_at || r.scanned_at).toLocaleString('fr-FR')}</td>
                          <td>
                            <span className={`badge ${r.status === 'present' ? 'badge-ontime' : 'badge-absent'}`}>
                              {r.status === 'present' ? 'Présent' : 'Absent'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}
          </section>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 2: ASSIGNMENTS & TPS (WITH CLASS AVERAGE)            */}
      {/* ========================================================= */}
      {activeTab === 'assignments' && (
        <section className="card">
          <div className="flex-between" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
            <div>
              <h2 style={{ border: 'none', margin: 0, padding: 0 }}>Devoirs et Travaux Pratiques</h2>
              <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
                Téléchargez les consignes, observez la moyenne de la classe et déposez vos travaux.
              </p>
            </div>

            <div className="flex-row">
              <button
                className={`btn ${resourceFilter === 'all' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ minHeight: '34px', fontSize: '0.82rem' }}
                onClick={() => setResourceFilter('all')}
              >
                Tous ({resources.length})
              </button>
              <button
                className={`btn ${resourceFilter === 'tp' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ minHeight: '34px', fontSize: '0.82rem' }}
                onClick={() => setResourceFilter('tp')}
              >
                TPs à rendre ({tpsCount})
              </button>
              <button
                className={`btn ${resourceFilter === 'course' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ minHeight: '34px', fontSize: '0.82rem' }}
                onClick={() => setResourceFilter('course')}
              >
                Cours ({resources.length - tpsCount})
              </button>
            </div>
          </div>

          {receipt && (
            <div className="receipt-box" style={{ marginBottom: '1.25rem' }}>
              <div>
                <strong>Reçu officiel de dépôt : </strong>
                <span>{receipt.title} (v{receipt.version}) — Déposé le {new Date(receipt.submittedAt).toLocaleString('fr-FR')}</span>
              </div>
              <span className={`badge ${receipt.status === 'LATE' ? 'badge-late' : 'badge-ontime'}`}>
                {receipt.status === 'LATE' ? 'En retard' : 'À temps'}
              </span>
            </div>
          )}

          {filteredResources.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2.5rem', background: 'var(--bg-subtle)', borderRadius: 'var(--radius-md)' }}>
              <p className="text-muted" style={{ margin: 0 }}>
                Aucun document ou devoir ne correspond à ce filtre.
              </p>
            </div>
          ) : (
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Titre & Sujet</th>
                    <th>Moyenne Classe (TP)</th>
                    <th>Échéance</th>
                    <th>Actions & Rendu</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredResources.map((r) => {
                    const isLate = r.deadline && new Date() > new Date(r.deadline);
                    const tpAvgInfo = grades?.tpAverages && grades.tpAverages[r.id];

                    return (
                      <tr key={r.id}>
                        <td>
                          <span className={`badge ${r.kind === 'tp' ? 'badge-ontime' : 'badge-pending'}`}>
                            {r.kind === 'tp' ? 'TP' : 'Cours'}
                          </span>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{r.title}</div>
                          <div className="text-muted" style={{ fontSize: '0.8rem' }}>
                            Publié le {new Date(r.created_at).toLocaleDateString('fr-FR')}
                          </div>
                        </td>
                        <td>
                          {r.kind === 'tp' ? (
                            tpAvgInfo ? (
                              <div>
                                <span className="badge badge-graded" style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                                  {Number(tpAvgInfo.average).toFixed(1)} / 20
                                </span>
                                <div className="text-muted" style={{ fontSize: '0.75rem', marginTop: '0.2rem' }}>
                                  {tpAvgInfo.count} copie{tpAvgInfo.count > 1 ? 's' : ''} notée{tpAvgInfo.count > 1 ? 's' : ''}
                                </div>
                              </div>
                            ) : (
                              <span className="text-muted" style={{ fontSize: '0.82rem' }}>
                                En attente de correction
                              </span>
                            )
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                        <td>
                          {r.deadline ? (
                            <div style={{ fontSize: '0.85rem' }}>
                              <div>{new Date(r.deadline).toLocaleString('fr-FR')}</div>
                              <span className={`badge ${isLate ? 'badge-late' : 'badge-ontime'}`} style={{ marginTop: '0.2rem' }}>
                                {isLate ? 'Délai dépassé' : 'En cours'}
                              </span>
                            </div>
                          ) : (
                            <span className="text-muted">Sans date limite</span>
                          )}
                        </td>
                        <td>
                          <div className="flex-row">
                            <button
                              className="btn btn-secondary"
                              style={{ minHeight: '34px', fontSize: '0.82rem' }}
                              onClick={() => downloadResource(r)}
                            >
                              📥 Télécharger
                            </button>

                            {r.kind === 'tp' && (
                              <label
                                className="btn btn-primary"
                                style={{ minHeight: '34px', fontSize: '0.82rem', cursor: 'pointer' }}
                              >
                                {uploadingId === r.id ? 'Dépôt en cours…' : '📤 Déposer le TP'}
                                <input
                                  type="file"
                                  style={{ display: 'none' }}
                                  disabled={uploadingId === r.id}
                                  onChange={(e) => e.target.files[0] && handleTpSubmit(r, e.target.files[0])}
                                />
                              </label>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* ========================================================= */}
      {/* TAB 3: GRADES TRANSCRIPT (WITH CLASS TP AVERAGE)         */}
      {/* ========================================================= */}
      {activeTab === 'grades' && (
        <section className="card">
          <div className="flex-between" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
            <div>
              <h2 style={{ border: 'none', margin: 0, padding: 0 }}>Relevé de Notes & Moyennes de TP</h2>
              <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
                Comparez vos résultats avec la moyenne de chaque TP et consultez les remarques de l’enseignant.
              </p>
            </div>

            {grades && grades.average !== null && grades.average !== undefined && (
              <span className="badge badge-graded" style={{ fontSize: '0.95rem', padding: '0.4rem 0.85rem' }}>
                Moyenne Générale : {Number(grades.average).toFixed(2)} / 20
              </span>
            )}
          </div>

          {!grades || !grades.grades || grades.grades.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2.5rem', background: 'var(--bg-subtle)', borderRadius: 'var(--radius-md)' }}>
              <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem' }}>📝</div>
              <h3 style={{ margin: '0 0 0.5rem' }}>Aucune note publiée</h3>
              <p className="text-muted" style={{ margin: 0 }}>
                Vos enseignants n’ont pas encore publié de note pour vos devoirs.
              </p>
            </div>
          ) : (
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Matière / Évaluation</th>
                    <th>Ma Note</th>
                    <th>Moyenne du TP (Classe)</th>
                    <th>Comparaison</th>
                    <th>Commentaire de l’enseignant</th>
                  </tr>
                </thead>
                <tbody>
                  {grades.grades.map((g) => {
                    const matchedRes = resources.find((res) => res.id === g.resource_id);
                    const title = matchedRes ? matchedRes.title : (g.resource_title || 'Travail pratique');
                    const diff = g.tp_average !== null && g.tp_average !== undefined ? Number(g.value) - Number(g.tp_average) : null;

                    return (
                      <tr key={g.submission_id}>
                        <td style={{ fontWeight: 600 }}>{title}</td>
                        <td>
                          <span className="badge badge-graded" style={{ fontSize: '0.92rem', fontWeight: 700 }}>
                            {Number(g.value).toFixed(1)} / 20
                          </span>
                        </td>
                        <td>
                          {g.tp_average !== null && g.tp_average !== undefined ? (
                            <div>
                              <span style={{ fontWeight: 600 }}>{Number(g.tp_average).toFixed(1)} / 20</span>
                              <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                                ({g.tp_count || 1} noté{g.tp_count > 1 ? 's' : ''})
                              </div>
                            </div>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                        <td>
                          {diff !== null ? (
                            <span
                              className={`badge ${diff >= 0 ? 'badge-ontime' : 'badge-late'}`}
                              style={{ fontSize: '0.8rem' }}
                            >
                              {diff >= 0 ? `+${diff.toFixed(1)}` : diff.toFixed(1)} pts
                            </span>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                        <td className="text-muted" style={{ fontStyle: g.comment ? 'normal' : 'italic' }}>
                          {g.comment ? `« ${g.comment} »` : 'Aucun commentaire renseigné'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </>
  );
}
