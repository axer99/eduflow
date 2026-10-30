import { useEffect, useState, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { api, uploadFile } from '../api.js';

export default function Student() {
  const [subjects, setSubjects] = useState([]);
  const [resources, setResources] = useState([]);
  const [grades, setGrades] = useState(null);
  const [alert, setAlert] = useState(null); // { type: 'success'|'warning'|'danger'|'info', text: '' }
  const [receipt, setReceipt] = useState(null);
  const [uploadingId, setUploadingId] = useState(null);

  // Manual fallback inputs
  const [manualScan, setManualScan] = useState({ sessionId: '', token: '' });
  const [isScanning, setIsScanning] = useState(false);
  const qrScannerRef = useRef(null);

  const loadData = () => {
    api('/subjects').then(setSubjects).catch(() => {});
    api('/resources').then(setResources).catch(() => {});
    api('/grades/me').then(setGrades).catch(() => {});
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
      setAlert({ type: 'success', text: 'Présence validée avec succès pour cette séance.' });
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
        () => {} // silent scan errors
      );
    } catch (err) {
      setIsScanning(false);
      setAlert({ type: 'danger', text: `Impossible d'accéder à la caméra : ${err?.message || err}. Utilisez la saisie manuelle ci-dessous.` });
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

  return (
    <>
      {alert && (
        <div className={`alert alert-${alert.type}`}>
          <span>{alert.text}</span>
        </div>
      )}

      {/* 1. Courses and TPs */}
      <section className="card">
        <h2>
          <span>Mes Cours & Travaux Pratiques</span>
          <span className="text-muted" style={{ fontSize: '0.85rem' }}>{subjects.length} matière(s)</span>
        </h2>

        {subjects.length === 0 ? (
          <p className="text-muted">Aucune matière affectée pour le moment.</p>
        ) : (
          <div style={{ marginBottom: '1rem' }}>
            <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>Matières inscrites : </span>
            <span className="text-muted">{subjects.map((s) => s.name).join(' • ')}</span>
          </div>
        )}

        {resources.length === 0 ? (
          <p className="text-muted">Aucun document ou travail pratique publié.</p>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Titre</th>
                  <th>Date limite</th>
                  <th>Actions & Rendu</th>
                </tr>
              </thead>
              <tbody>
                {resources.map((r) => {
                  const isLate = r.deadline && new Date() > new Date(r.deadline);
                  return (
                    <tr key={r.id}>
                      <td>
                        <span className={`badge ${r.kind === 'tp' ? 'badge-ontime' : 'badge-pending'}`}>
                          {r.kind === 'tp' ? 'TP' : 'Cours'}
                        </span>
                      </td>
                      <td style={{ fontWeight: 600 }}>{r.title}</td>
                      <td>
                        {r.deadline ? (
                          <div style={{ fontSize: '0.85rem' }}>
                            <div>{new Date(r.deadline).toLocaleString('fr-FR')}</div>
                            <span className={`badge ${isLate ? 'badge-late' : 'badge-ontime'}`} style={{ marginTop: '0.2rem' }}>
                              {isLate ? 'Délai dépassé' : 'En cours'}
                            </span>
                          </div>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td>
                        <div className="flex-row">
                          <button className="btn btn-secondary" onClick={() => downloadResource(r)}>
                            Télécharger
                          </button>

                          {r.kind === 'tp' && (
                            <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
                              {uploadingId === r.id ? 'Dépôt…' : 'Déposer le TP'}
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

        {receipt && (
          <div className="receipt-box">
            <div>
              <strong>Reçu de dépôt officiel : </strong>
              <span>{receipt.title} (v{receipt.version}) — Déposé le {new Date(receipt.submittedAt).toLocaleString('fr-FR')}</span>
            </div>
            <span className={`badge ${receipt.status === 'LATE' ? 'badge-late' : 'badge-ontime'}`}>
              {receipt.status === 'LATE' ? 'En retard' : 'À temps'}
            </span>
          </div>
        )}
      </section>

      {/* 2. Attendance & QR Scanner */}
      <section className="card">
        <h2>Validation de Présence (QR Code)</h2>
        <p className="text-muted" style={{ margin: '0 0 1rem' }}>
          Scannez le code QR projeté par l’enseignant en classe pour valider votre présence.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', margin: '1rem 0' }}>
          <div id="qr-reader-target" style={{ width: '100%', maxWidth: '320px', minHeight: isScanning ? '250px' : '0' }}></div>

          {!isScanning ? (
            <button className="btn btn-primary" onClick={startCameraScanner} style={{ padding: '0.75rem 1.5rem' }}>
              📷 Activer la caméra pour scanner
            </button>
          ) : (
            <button className="btn btn-danger" onClick={stopCameraScanner}>
              Arrêter le scanner
            </button>
          )}
        </div>

        <details style={{ marginTop: '1.5rem', borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
          <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
            Saisie manuelle (en cas de problème avec la caméra)
          </summary>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.75rem' }}>
            <input
              placeholder="Identifiant séance (sessionId)"
              value={manualScan.sessionId}
              onChange={(e) => setManualScan({ ...manualScan, sessionId: e.target.value })}
              style={{ flex: 1, minWidth: '200px' }}
            />
            <input
              placeholder="Code jeton (token)"
              value={manualScan.token}
              onChange={(e) => setManualScan({ ...manualScan, token: e.target.value })}
              style={{ width: '140px' }}
            />
            <button
              className="btn btn-secondary"
              onClick={() => processAttendanceScan(manualScan.sessionId, manualScan.token)}
            >
              Valider manuellement
            </button>
          </div>
        </details>
      </section>

      {/* 3. Grades Overview */}
      <section className="card">
        <h2>
          <span>Relevé de Notes</span>
          {grades && grades.average !== null && grades.average !== undefined && (
            <span className="badge badge-graded" style={{ fontSize: '0.85rem' }}>
              Moyenne : {Number(grades.average).toFixed(2)} / 20
            </span>
          )}
        </h2>

        {!grades || !grades.grades || grades.grades.length === 0 ? (
          <p className="text-muted">Aucune évaluation publiée pour le moment.</p>
        ) : (
          <div className="table-responsive">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Matière / Évaluation</th>
                  <th>Note</th>
                  <th>Appréciation de l’enseignant</th>
                </tr>
              </thead>
              <tbody>
                {grades.grades.map((g) => (
                  <tr key={g.submission_id}>
                    <td style={{ fontWeight: 600 }}>{g.resource_title || 'Travail pratique'}</td>
                    <td>
                      <span className="badge badge-graded" style={{ fontSize: '0.85rem' }}>
                        {Number(g.value).toFixed(1)} / 20
                      </span>
                    </td>
                    <td className="text-muted">{g.comment || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
