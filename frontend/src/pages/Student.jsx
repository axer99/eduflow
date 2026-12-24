import { useEffect, useState, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { api, uploadFile, getSession } from '../api.js';
import Button from '../components/Button.jsx';
import Card from '../components/Card.jsx';
import StatusPill from '../components/StatusPill.jsx';
import Countdown from '../components/Countdown.jsx';
import EmptyState from '../components/EmptyState.jsx';
import ErrorMessage from '../components/ErrorMessage.jsx';
import StudentHero from '../components/student/StudentHero.jsx';
import ScanOutcomeModal from '../components/student/ScanOutcomeModal.jsx';
import ReceiptModal from '../components/student/ReceiptModal.jsx';
import PdfPreviewModal from '../components/student/PdfPreviewModal.jsx';
import {
  CameraIcon,
  ClipboardCheckIcon,
  GraduationCapIcon,
  CalendarIcon,
  FileTextIcon,
  AlertTriangleIcon,
  ShieldIcon,
  DownloadIcon,
  UploadIcon,
  ScaleIcon,
  ClockIcon,
  CheckCircleIcon,
  XCircleIcon,
  RefreshCwIcon,
  UsersIcon,
} from '../components/Icons.jsx';

export default function Student() {
  const session = getSession();
  const studentId = session?.user?.id;

  const [subjects, setSubjects] = useState([]);
  const [resources, setResources] = useState([]);
  const [grades, setGrades] = useState(null);
  const [attendance, setAttendance] = useState(null);
  const [justifications, setJustifications] = useState([]);
  const [appeals, setAppeals] = useState([]);
  const [riskInsight, setRiskInsight] = useState(null);
  const [timetable, setTimetable] = useState([]);
  const [classStudents, setClassStudents] = useState([]);

  // Active tab: 'scanner' | 'assignments' | 'grades' | 'calendar' | 'forum'
  const [activeTab, setActiveTab] = useState('scanner');
  const [alert, setAlert] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploadingId, setUploadingId] = useState(null);
  const [resourceFilter, setResourceFilter] = useState('all');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [mySubmissions, setMySubmissions] = useState([]);

  // Modals
  const [receiptModal, setReceiptModal] = useState(null);
  const [pdfPreview, setPdfPreview] = useState(null);
  const [scanOutcome, setScanOutcome] = useState(null);
  const [justificationModal, setJustificationModal] = useState(null);
  const [justificationForm, setJustificationForm] = useState({ reason: '', certificateUrl: '', file: null });
  const [appealModal, setAppealModal] = useState(null);
  const [appealForm, setAppealForm] = useState({ reason: '' });
  const [binomeSelection, setBinomeSelection] = useState({});

  // Forum & Announcements State
  const [forumSubjectId, setForumSubjectId] = useState('');
  const [announcements, setAnnouncements] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [newQuestion, setNewQuestion] = useState({ title: '', content: '', visibility: 'public' });
  const [activeQuestion, setActiveQuestion] = useState(null);
  const [answerContent, setAnswerContent] = useState('');

  // Scanner state
  const [manualScan, setManualScan] = useState({ sessionId: '', token: '' });
  const [isScanning, setIsScanning] = useState(false);
  const qrScannerRef = useRef(null);

  const loadData = () => {
    setLoading(true);
    const reqs = [
      api('/subjects').then((s) => {
        setSubjects(s);
        if (s.length > 0 && !forumSubjectId) setForumSubjectId(s[0].id);
      }),
      api('/resources').then(setResources),
      api('/submissions/mine').then((rows) => setMySubmissions(Array.isArray(rows) ? rows : [])),
      api('/grades/me').then(setGrades),
      api('/attendance/me').then(setAttendance),
      api('/attendance/justifications').then(setJustifications),
      api('/grades/appeals').then(setAppeals),
      api('/courses/timetable').then(setTimetable),
      studentId ? api(`/risk/students/${studentId}`).then(setRiskInsight) : Promise.resolve(),
      api('/auth/users').then((users) => {
        if (Array.isArray(users)) {
          setClassStudents(users.filter((u) => u.role === 'student' && u.id !== studentId));
        }
      }),
    ];
    Promise.allSettled(reqs).finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!justificationModal && !appealModal) return;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setJustificationModal(null);
        setAppealModal(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [justificationModal, appealModal]);

  useEffect(() => {
    if (forumSubjectId) {
      api(`/courses/${forumSubjectId}/forum`).then(setQuestions).catch(() => setQuestions([]));
      api(`/courses/${forumSubjectId}/announcements`).then(setAnnouncements).catch(() => setAnnouncements([]));
    }
  }, [forumSubjectId]);

  const downloadResource = async (r) => {
    try {
      const { url } = await api(`/resources/${r.id}/download`);
      window.open(url, '_blank');
    } catch (e) {
      setAlert({ type: 'danger', text: `Échec du téléchargement : ${e.message}` });
    }
  };

  const previewPdf = async (r) => {
    try {
      const { url, fileName } = await api(`/resources/${r.id}/download?inline=1`);
      setPdfPreview({ resource: r, url, title: r.title, fileName: fileName || r.fileName });
    } catch (e) {
      setAlert({ type: 'danger', text: `Impossible d'ouvrir l'aperçu PDF : ${e.message}` });
    }
  };

  const handleTpSubmit = async (r, file) => {
    if (!file) return;
    setUploadingId(r.id);
    setAlert(null);
    try {
      const up = await uploadFile('/submissions/upload-url', file, { resourceId: r.id });
      const coStudentId = binomeSelection[r.id];
      const coStudentIds = coStudentId ? [coStudentId] : [];

      const rec = await api('/submissions', {
        method: 'POST',
        body: { resourceId: r.id, coStudentIds, ...up },
      });

      setReceiptModal({
        title: r.title,
        receiptHash: rec.receiptHash,
        version: rec.version,
        status: rec.status,
        submittedAt: rec.submittedAt,
        coStudentIds: rec.coStudentIds,
      });

      setAlert({
        type: 'success',
        text: `Dépôt validé avec succès (Version ${rec.version}) — ${rec.status === 'LATE' ? 'En retard' : 'À temps'}. Reçu cryptographique généré.`,
      });
      loadData();
    } catch (e) {
      const msg = e.status === 403 && e.message === 'deadline_passed'
        ? 'Dépôt impossible : la date limite stricte est dépassée.'
        : `Échec du dépôt : ${e.message}`;
      setAlert({ type: 'danger', text: msg });
    } finally {
      setUploadingId(null);
    }
  };

  const processAttendanceScan = async (sessionId, token) => {
    setAlert(null);
    if (!navigator.onLine) {
      // The QR token lives 15 s, so a scan cannot be replayed later: say so instead of promising a sync.
      setScanOutcome({
        type: 'offline',
        title: 'Présence non enregistrée',
        message: 'Connexion réseau indisponible : votre présence n’a pas été transmise.',
        hint: 'Le code QR change toutes les 15 secondes et ne peut pas être validé plus tard. Reconnectez-vous, puis scannez le code actuellement affiché.',
        timestamp: new Date().toLocaleTimeString('fr-FR'),
        canRetry: true,
      });
      if (isScanning) stopCameraScanner();
      return;
    }

    try {
      await api('/attendance/scan', { method: 'POST', body: { sessionId, token } });
      setScanOutcome({
        type: 'success',
        title: 'Présence validée avec succès',
        message: 'Votre présence a été enregistrée et horodatée pour cette séance.',
        hint: 'Votre statut est désormais "Présent". Vous pouvez ranger votre appareil.',
        timestamp: new Date().toLocaleTimeString('fr-FR'),
        canRetry: false,
      });
      loadData();
      if (isScanning) stopCameraScanner();
    } catch (e) {
      if (isScanning) stopCameraScanner();
      if (e.status === 410) {
        setScanOutcome({
          type: 'expired',
          title: 'Code QR expiré',
          message: 'Le jeton de sécurité rotatif (15s) n’est plus valide.',
          hint: 'Regardez l’écran du vidéoprojecteur : le code QR se renouvelle toutes les 15 secondes. Rescannez le nouveau code affiché.',
          timestamp: new Date().toLocaleTimeString('fr-FR'),
          canRetry: true,
        });
      } else if (e.status === 409) {
        setScanOutcome({
          type: 'already',
          title: 'Présence déjà validée',
          message: 'Votre présence a déjà été confirmée pour cette séance.',
          hint: 'Le double émargement est impossible. Vous êtes en règle pour cette séance.',
          timestamp: new Date().toLocaleTimeString('fr-FR'),
          canRetry: false,
        });
      } else if (e.status === 403) {
        setScanOutcome({
          type: 'forbidden',
          title: 'Non inscrit à cette matière',
          message: 'Votre identifiant étudiant ne figure pas sur la liste d’émargement de ce cours.',
          hint: 'Signalez cette situation à votre enseignant en fin de séance pour régularisation dans le registre.',
          timestamp: new Date().toLocaleTimeString('fr-FR'),
          canRetry: false,
        });
      } else {
        setScanOutcome({
          type: 'error',
          title: 'Erreur d’émargement',
          message: e.message || 'Impossible de valider votre présence.',
          hint: 'Vérifiez la connexion ou demandez à l’enseignant de valider manuellement votre émargement.',
          timestamp: new Date().toLocaleTimeString('fr-FR'),
          canRetry: true,
        });
      }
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
        () => {}
      );
    } catch (err) {
      setIsScanning(false);
      setAlert({
        type: 'danger',
        text: `Accès caméra impossible : ${err?.message || err}. Utilisez la saisie manuelle ci-dessous.`,
      });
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

  const submitJustification = async (e) => {
    e.preventDefault();
    if (!justificationModal || !justificationForm.reason.trim()) return;
    try {
      let certUrl = justificationForm.certificateUrl;
      if (justificationForm.file) {
        const up = await uploadFile('/resources/upload-url', justificationForm.file);
        certUrl = `/api/resources/${up.fileKey}/download`;
      }
      await api('/attendance/justifications', {
        method: 'POST',
        body: {
          sessionId: justificationModal.sessionId,
          reason: justificationForm.reason,
          certificateUrl: certUrl || undefined,
        },
      });
      setAlert({ type: 'success', text: 'Justification d’absence transmise avec succès à l’enseignant.' });
      setJustificationModal(null);
      setJustificationForm({ reason: '', certificateUrl: '', file: null });
      loadData();
    } catch (err) {
      setAlert({ type: 'danger', text: `Erreur justification : ${err.message}` });
    }
  };

  const submitGradeAppeal = async (e) => {
    e.preventDefault();
    if (!appealModal || !appealForm.reason.trim()) return;
    try {
      await api('/grades/appeals', {
        method: 'POST',
        body: {
          submissionId: appealModal.submissionId,
          reason: appealForm.reason,
        },
      });
      setAlert({ type: 'success', text: 'Demande de recours / révision transmise avec succès à l’enseignant.' });
      setAppealModal(null);
      setAppealForm({ reason: '' });
      loadData();
    } catch (err) {
      setAlert({ type: 'danger', text: `Erreur recours : ${err.message}` });
    }
  };

  const postQuestion = async (e) => {
    e.preventDefault();
    if (!forumSubjectId || !newQuestion.title.trim()) return;
    try {
      await api(`/courses/${forumSubjectId}/forum`, {
        method: 'POST',
        body: newQuestion,
      });
      setNewQuestion({ title: '', content: '', visibility: 'public' });
      const q = await api(`/courses/${forumSubjectId}/forum`);
      setQuestions(q);
      setAlert({
        type: 'success',
        text: newQuestion.visibility === 'private'
          ? 'Votre message privé a été envoyé à l’enseignant.'
          : 'Votre question a été publiée sur le forum du cours.',
      });
    } catch (err) {
      setAlert({ type: 'danger', text: `Erreur forum : ${err.message}` });
    }
  };

  const postAnswer = async (e) => {
    e.preventDefault();
    if (!activeQuestion || !answerContent.trim()) return;
    try {
      await api(`/courses/${forumSubjectId}/forum/${activeQuestion.id}/answers`, {
        method: 'POST',
        body: { content: answerContent },
      });
      setAnswerContent('');
      const q = await api(`/courses/${forumSubjectId}/forum`);
      setQuestions(q);
      const updated = q.find((x) => x.id === activeQuestion.id);
      setActiveQuestion(updated || null);
      setAlert({ type: 'success', text: 'Votre réponse a été postée.' });
    } catch (err) {
      setAlert({ type: 'danger', text: `Erreur réponse : ${err.message}` });
    }
  };

  const filteredResources = resources.filter((r) => {
    if (resourceFilter === 'tp' && r.kind !== 'tp') return false;
    if (resourceFilter === 'td' && r.kind !== 'td') return false;
    if (resourceFilter === 'course' && r.kind !== 'course') return false;
    if (subjectFilter !== 'all' && r.subject_id !== subjectFilter && r.subjectId !== subjectFilter) return false;
    return true;
  });

  const latestSubmissionByResource = {};
  for (const sub of mySubmissions) {
    const rid = sub.resource_id || sub.resourceId;
    if (!rid) continue;
    const prev = latestSubmissionByResource[rid];
    if (!prev || Number(sub.version) > Number(prev.version)) {
      latestSubmissionByResource[rid] = sub;
    }
  }

  const tpsCount = resources.filter((r) => r.kind === 'tp').length;
  const tdsCount = resources.filter((r) => r.kind === 'td').length;
  const coursesCount = resources.filter((r) => r.kind === 'course').length;

  // Find active open session if any
  const openSession = attendance?.records?.find((r) => !r.closed_at);

  // TPs still to hand in: deadline ahead and no submission from me yet
  const pendingTps = resources
    .filter((r) => r.kind === 'tp' && r.deadline && new Date(r.deadline) > new Date() && !latestSubmissionByResource[r.id])
    .sort((a, b) => new Date(a.deadline) - new Date(b.deadline))
    .slice(0, 3);

  // Last published grades (newest first when the API gives a date, otherwise API order)
  const latestGrades = (grades?.grades || []).slice(0, 3);

  return (
    <>
      {alert && (
        <div className={`alert alert-${alert.type} flex-between`} role="status">
          <span>{alert.text}</span>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: '0.15rem 0.5rem', minHeight: '28px', marginLeft: '0.75rem' }}
            onClick={() => setAlert(null)}
            aria-label="Fermer le message"
          >
            ✕
          </button>
        </div>
      )}

      {loading && (
        <div className="text-muted" style={{ fontSize: '0.85rem', marginBottom: '0.75rem' }} aria-live="polite">
          Chargement de votre espace étudiant…
        </div>
      )}

      {/* Top Student Task Hero (Mobile-first: Scan CTA, Live session strip, Nearest TP countdown, Academic stats) */}
      <StudentHero
        fullName={session?.user?.fullName}
        openSession={openSession}
        pendingTps={pendingTps}
        latestGrades={latestGrades}
        grades={grades}
        attendance={attendance}
        riskInsight={riskInsight}
        onStartScan={() => {
          setActiveTab('scanner');
          if (!isScanning) startCameraScanner();
        }}
      />

      {/* Desktop Navigation Tabs */}
      <nav className="nav-tabs desktop-only-tabs" aria-label="Espaces étudiant">
        <button
          type="button"
          className={`nav-tab ${activeTab === 'scanner' ? 'active' : ''}`}
          onClick={() => setActiveTab('scanner')}
        >
          <CameraIcon size={16} aria-hidden="true" />
          <span>Présence</span>
          {attendance?.totalAbsences > 0 && (
            <span className="badge badge-absent" style={{ marginLeft: '4px', fontSize: '0.72rem' }}>
              {attendance.totalAbsences} abs.
            </span>
          )}
        </button>

        <button
          type="button"
          className={`nav-tab ${activeTab === 'assignments' ? 'active' : ''}`}
          onClick={() => setActiveTab('assignments')}
        >
          <ClipboardCheckIcon size={16} aria-hidden="true" />
          <span>Devoirs & TPs</span>
          <span className="nav-tab-badge">{tpsCount}</span>
        </button>

        <button
          type="button"
          className={`nav-tab ${activeTab === 'grades' ? 'active' : ''}`}
          onClick={() => setActiveTab('grades')}
        >
          <GraduationCapIcon size={16} aria-hidden="true" />
          <span>Relevé LMD</span>
          {grades?.grades && <span className="nav-tab-badge">{grades.grades.length}</span>}
        </button>

        <button
          type="button"
          className={`nav-tab ${activeTab === 'calendar' ? 'active' : ''}`}
          onClick={() => setActiveTab('calendar')}
        >
          <CalendarIcon size={16} aria-hidden="true" />
          <span>Planning</span>
        </button>

        <button
          type="button"
          className={`nav-tab ${activeTab === 'forum' ? 'active' : ''}`}
          onClick={() => setActiveTab('forum')}
        >
          <FileTextIcon size={16} aria-hidden="true" />
          <span>Forum Q&A</span>
        </button>
      </nav>

      {/* ========================================================= */}
      {/* TAB 1: ATTENDANCE & ABSENCES (JUSTIFICATION WORKFLOW)     */}
      {/* ========================================================= */}
      {activeTab === 'scanner' && (
        <div style={{ display: 'grid', gap: '1.5rem' }}>
          <section className="card">
            <div style={{ textAlign: 'center', maxWidth: '520px', margin: '0 auto 1.5rem' }}>
              <h2 style={{ border: 'none', margin: '0 0 0.5rem', justifyContent: 'center' }}>
                Émargement Express (Code QR Rotatif)
              </h2>
              <p className="text-muted" style={{ margin: 0 }}>
                Scannez le code QR dynamique (renouvelé toutes les 15s) projeté en classe pour enregistrer votre présence.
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
                  <Button
                    variant="primary"
                    size="lg"
                    fullWidth
                    icon={CameraIcon}
                    onClick={startCameraScanner}
                  >
                    Activer la caméra et scanner
                  </Button>
                ) : (
                  <Button
                    variant="danger"
                    size="md"
                    fullWidth
                    onClick={stopCameraScanner}
                  >
                    Arrêter la caméra
                  </Button>
                )}
              </div>

              <details style={{ marginTop: '1.5rem', textAlign: 'left', borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
                <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                  Saisie manuelle du code de session
                </summary>
                <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.75rem' }}>
                  <input
                    placeholder="ID de la séance (ex: 8b1...)"
                    value={manualScan.sessionId}
                    onChange={(e) => setManualScan({ ...manualScan, sessionId: e.target.value })}
                    style={{ width: '100%' }}
                  />
                  <input
                    placeholder="Code jeton (token 15s)"
                    value={manualScan.token}
                    onChange={(e) => setManualScan({ ...manualScan, token: e.target.value })}
                    style={{ width: '100%' }}
                  />
                  <Button
                    variant="secondary"
                    fullWidth
                    onClick={() => processAttendanceScan(manualScan.sessionId, manualScan.token)}
                  >
                    Valider le jeton manuellement
                  </Button>
                </div>
              </details>
            </div>
          </section>

          {/* Section B: Absence Summary per Course */}
          {attendance?.summary && attendance.summary.length > 0 && (
            <section className="card">
              <div style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
                <h2 style={{ border: 'none', margin: 0, padding: 0 }}>Bilan des Absences par Matière</h2>
                <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
                  Suivi réglementaire du volume d'absences autorisées avant commission de discipline.
                </p>
              </div>

              <div className="grid-2">
                {attendance.summary.map((s) => (
                  <div
                    key={s.subjectId}
                    className="stat-card"
                  >
                    <div className="flex-between">
                      <strong style={{ fontSize: 'var(--text-base)' }}>{s.subjectName}</strong>
                      <StatusPill
                        status={Number(s.absentCount) > 0 ? 'ABSENT' : 'PRESENT'}
                        text={`${s.absentCount} absence${Number(s.absentCount) > 1 ? 's' : ''}`}
                      />
                    </div>
                    <div className="text-muted" style={{ fontSize: '0.82rem', marginTop: '0.4rem' }}>
                      Présent : {s.presentCount} • Excusé : {s.excusedCount} • Total séances : {s.totalSessions}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Section C: Attendance History & Justification Action */}
          <section className="card">
            <div className="flex-between" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
              <div>
                <h2 style={{ border: 'none', margin: 0, padding: 0 }}>Historique des Séances & Justifications</h2>
                <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
                  Consultez vos émargements et déposez un certificat officiel pour chaque absence constatée.
                </p>
              </div>

              <span className="badge badge-neutral" style={{ fontVariantNumeric: 'tabular-nums' }}>
                {attendance?.records?.length || 0} séances enregistrées
              </span>
            </div>

            {!attendance?.records || attendance.records.length === 0 ? (
              <EmptyState
                icon={CalendarIcon}
                title="Aucune séance d'émargement"
                description="Vos émargements et absences apparaîtront ici dès que vos enseignants lanceront une séance."
              />
            ) : (
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Matière</th>
                      <th>Date de la séance</th>
                      <th>Statut</th>
                      <th>Justification d'absence</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {attendance.records.map((r) => {
                      const justif = justifications.find((j) => j.session_id === r.session_id);
                      return (
                        <tr key={r.session_id}>
                          <td style={{ fontWeight: 600 }}>{r.subject_name}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums' }}>
                            {new Date(r.opened_at || r.scanned_at).toLocaleString('fr-FR')}
                          </td>
                          <td>
                            <StatusPill
                              status={
                                r.status === 'present'
                                  ? 'PRESENT'
                                  : r.status === 'excused'
                                  ? 'EXCUSED'
                                  : 'ABSENT'
                              }
                            />
                          </td>
                          <td>
                            {justif ? (
                              <div>
                                <StatusPill status={justif.status} />
                                <div className="text-muted" style={{ fontSize: '0.75rem', marginTop: '0.2rem' }}>
                                  Motif : {justif.reason}
                                </div>
                              </div>
                            ) : r.status === 'absent' ? (
                              <span className="text-muted" style={{ fontSize: '0.82rem' }}>Non justifiée</span>
                            ) : (
                              <span className="text-muted">—</span>
                            )}
                          </td>
                          <td>
                            {r.status === 'absent' && !justif && (
                              <Button
                                variant="secondary"
                                size="sm"
                                icon={FileTextIcon}
                                onClick={() => setJustificationModal({ sessionId: r.session_id, subjectName: r.subject_name })}
                              >
                                Justifier
                              </Button>
                            )}
                            {justif && justif.status === 'REJECTED' && (
                              <Button
                                variant="secondary"
                                size="sm"
                                icon={RefreshCwIcon}
                                onClick={() => setJustificationModal({ sessionId: r.session_id, subjectName: r.subject_name })}
                              >
                                Re-soumettre
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 2: ASSIGNMENTS & TPS (BINOME & RECEIPT UPGRADE)       */}
      {/* ========================================================= */}
      {activeTab === 'assignments' && (
        <section className="card">
          <div className="flex-between" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
            <div>
              <h2 style={{ border: 'none', margin: 0, padding: 0 }}>Devoirs, TPs & Travaux en Binôme</h2>
              <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
                Téléchargez les consignes, sélectionnez votre partenaire et déposez vos travaux avec reçu certifié SHA-256.
              </p>
            </div>

            <div className="flex-row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
              {subjects.length > 0 && (
                <select
                  value={subjectFilter}
                  onChange={(e) => setSubjectFilter(e.target.value)}
                  aria-label="Filtrer par matière"
                  style={{ fontSize: '0.82rem', padding: '0.35rem 0.6rem' }}
                >
                  <option value="all">Toutes les matières</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              )}
              <div className="filter-pill-group">
                <button
                  type="button"
                  className={`filter-pill ${resourceFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setResourceFilter('all')}
                >
                  Tous ({resources.length})
                </button>
                <button
                  type="button"
                  className={`filter-pill ${resourceFilter === 'tp' ? 'active' : ''}`}
                  onClick={() => setResourceFilter('tp')}
                >
                  TPs ({tpsCount})
                </button>
                <button
                  type="button"
                  className={`filter-pill ${resourceFilter === 'td' ? 'active' : ''}`}
                  onClick={() => setResourceFilter('td')}
                >
                  TDs ({tdsCount})
                </button>
                <button
                  type="button"
                  className={`filter-pill ${resourceFilter === 'course' ? 'active' : ''}`}
                  onClick={() => setResourceFilter('course')}
                >
                  Cours ({coursesCount})
                </button>
              </div>
            </div>
          </div>

          {filteredResources.length === 0 ? (
            <EmptyState
              icon={ClipboardCheckIcon}
              title="Aucune ressource disponible"
              description="Vos enseignants n'ont pas encore mis d'énoncé ou de cours en ligne pour votre groupe."
            />
          ) : (
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Titre & Énoncé</th>
                    <th>Binôme</th>
                    <th>Échéance</th>
                    <th>Actions & Dépôt</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredResources.map((r) => {
                    const sub = latestSubmissionByResource[r.id];
                    const isPdf = (r.fileName || r.file_name || '').toLowerCase().endsWith('.pdf');
                    return (
                      <tr key={r.id}>
                        <td>
                          <span className={`badge ${r.kind === 'tp' ? 'badge-primary' : r.kind === 'td' ? 'badge-graded' : 'badge-neutral'}`}>
                            {r.kind === 'tp' ? 'TP' : r.kind === 'td' ? 'TD' : 'Cours'}
                          </span>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{r.title}</div>
                          <span className="text-muted" style={{ fontSize: '0.8rem' }}>{r.fileName || r.file_name}</span>
                          {sub && (
                            <div style={{ marginTop: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                              <StatusPill
                                status={sub.status === 'LATE' ? 'LATE' : 'PRESENT'}
                                text={`v${sub.version} • ${sub.status === 'LATE' ? 'En retard' : 'À temps'}`}
                              />
                              {sub.receipt_hash && (
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  style={{ padding: '0.15rem 0.45rem', minHeight: '24px', fontSize: '0.75rem' }}
                                  onClick={() =>
                                    setReceiptModal({
                                      title: r.title,
                                      receiptHash: sub.receipt_hash,
                                      version: sub.version,
                                      status: sub.status,
                                      submittedAt: sub.submitted_at,
                                      coStudentIds: sub.co_student_ids,
                                    })
                                  }
                                >
                                  Reçu
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                        <td>
                          {r.kind === 'tp' ? (
                            <select
                              value={binomeSelection[r.id] || ''}
                              onChange={(e) => setBinomeSelection({ ...binomeSelection, [r.id]: e.target.value })}
                              style={{ fontSize: '0.82rem', padding: '0.35rem 0.5rem', width: '100%', maxWidth: '200px' }}
                              aria-label={`Binôme pour ${r.title}`}
                            >
                              <option value="">Solo (individuel)</option>
                              {classStudents.map((st) => (
                                <option key={st.id} value={st.id}>
                                  Binôme : {st.fullName}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                        <td>
                          {r.deadline ? (
                            <div>
                              <Countdown targetDate={r.deadline} />
                              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                                {new Date(r.deadline).toLocaleString('fr-FR')}
                              </div>
                            </div>
                          ) : (
                            <span className="text-muted">Sans date limite</span>
                          )}
                        </td>
                        <td>
                          <div className="flex-row">
                            {isPdf && (
                              <Button
                                variant="secondary"
                                size="sm"
                                icon={FileTextIcon}
                                onClick={() => previewPdf(r)}
                              >
                                Lire
                              </Button>
                            )}
                            <Button
                              variant="secondary"
                              size="sm"
                              icon={DownloadIcon}
                              onClick={() => downloadResource(r)}
                            >
                              Télécharger
                            </Button>

                            {r.kind === 'tp' && (
                              <label
                                className="btn btn-primary"
                                style={{
                                  minHeight: '36px',
                                  fontSize: '0.82rem',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.4rem',
                                }}
                              >
                                {uploadingId === r.id ? (
                                  'Dépôt en cours…'
                                ) : (
                                  <>
                                    <UploadIcon size={14} aria-hidden="true" />
                                    <span>Déposer</span>
                                  </>
                                )}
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
      {/* TAB 3: GRADES & CLASS COMPARISON & RECHECK REQUEST        */}
      {/* ========================================================= */}
      {activeTab === 'grades' && (
        <section className="card">
          <div className="flex-between" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
            <div>
              <h2 style={{ border: 'none', margin: 0, padding: 0 }}>Relevé de Notes & Recours LMD</h2>
              <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
                Consultez vos notes avec barème, comparaison à la moyenne de promotion et procédure de contestation.
              </p>
            </div>

            {grades && grades.average !== null && grades.average !== undefined && (
              <span className="badge badge-graded" style={{ fontSize: '0.92rem', padding: '0.4rem 0.85rem' }}>
                Moyenne Générale : {Number(grades.average).toFixed(2)} / 20
              </span>
            )}
          </div>

          {!grades || !grades.grades || grades.grades.length === 0 ? (
            <EmptyState
              icon={GraduationCapIcon}
              title="Aucune note publiée"
              description="Les évaluations notées par vos professeurs apparaîtront ici dès leur publication officielle."
            />
          ) : (
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Évaluation / Matière</th>
                    <th>Ma Note</th>
                    <th>Moyenne Promo</th>
                    <th>Positionnement</th>
                    <th>Session</th>
                    <th>Remarque</th>
                    <th>État Recours</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {grades.grades.map((g) => {
                    const appeal = appeals.find((a) => a.submission_id === g.submission_id);
                    const diff =
                      g.tp_average !== null && g.tp_average !== undefined
                        ? Number(g.value) - Number(g.tp_average)
                        : null;

                    return (
                      <tr key={g.submission_id}>
                        <td style={{ fontWeight: 600 }}>{g.resource_title || 'Travail Pratique'}</td>
                        <td>
                          <span
                            className="badge badge-graded"
                            style={{ fontSize: '0.95rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
                          >
                            {Number(g.value).toFixed(1)} / 20
                          </span>
                        </td>
                        <td style={{ fontVariantNumeric: 'tabular-nums' }}>
                          {g.tp_average !== null && g.tp_average !== undefined ? (
                            <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
                              {Number(g.tp_average).toFixed(1)} / 20
                            </span>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                        <td>
                          {diff !== null ? (
                            <span
                              className={`badge ${diff > 0 ? 'badge-ontime' : diff < 0 ? 'badge-late' : 'badge-neutral'}`}
                              style={{ fontVariantNumeric: 'tabular-nums' }}
                            >
                              {diff > 0 ? `+${diff.toFixed(1)} pt` : diff < 0 ? `${diff.toFixed(1)} pt` : 'Dans la moyenne'}
                            </span>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                        <td>
                          <span className="badge badge-neutral">
                            {g.session_type === 'RATTRAPAGE' ? 'Rattrapage' : 'Principale'}
                          </span>
                        </td>
                        <td>
                          <div className="text-muted" style={{ fontSize: '0.85rem' }}>
                            {g.comment ? `« ${g.comment} »` : 'Aucun commentaire'}
                          </div>
                        </td>
                        <td>
                          {appeal ? (
                            <div>
                              <StatusPill status={appeal.status} />
                              {appeal.reviewer_note && (
                                <div className="text-muted" style={{ fontSize: '0.75rem', marginTop: '0.2rem' }}>
                                  Avis : {appeal.reviewer_note}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                        <td>
                          {!appeal ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              icon={ScaleIcon}
                              onClick={() =>
                                setAppealModal({
                                  submissionId: g.submission_id,
                                  resourceTitle: g.resource_title,
                                  gradeValue: g.value,
                                })
                              }
                            >
                              Recours
                            </Button>
                          ) : (
                            <span className="badge badge-neutral" style={{ fontSize: '0.75rem' }}>Déposé</span>
                          )}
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
      {/* TAB 4: UNIFIED DEADLINE CALENDAR & TIMETABLE             */}
      {/* ========================================================= */}
      {activeTab === 'calendar' && (
        <section className="card">
          <div className="flex-between" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
            <div>
              <h2 style={{ border: 'none', margin: 0, padding: 0 }}>Emploi du Temps Hebdomadaire & Calendrier</h2>
              <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
                Planning des cours magistraux, travaux dirigés, séances en laboratoire et échéances de remise.
              </p>
            </div>

            <a
              href="/api/courses/timetable.ics"
              download="eduflow-emploi-du-temps.ics"
              className="btn btn-primary"
              style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem' }}
            >
              <CalendarIcon size={16} aria-hidden="true" />
              Exporter vers iCal (.ics)
            </a>
          </div>

          <div className="grid-2">
            <div>
              <h3 style={{ fontSize: '1rem', marginBottom: '0.75rem' }}>Séances Hebdomadaires</h3>
              {timetable.length === 0 ? (
                <EmptyState
                  icon={CalendarIcon}
                  title="Aucune séance planifiée"
                  description="L'emploi du temps hebdomadaire n'a pas encore été configuré."
                />
              ) : (
                <div style={{ display: 'grid', gap: '1rem' }}>
                  {Object.entries(
                    timetable.reduce((acc, t) => {
                      const day = t.day_of_week || 'Autre';
                      if (!acc[day]) acc[day] = [];
                      acc[day].push(t);
                      return acc;
                    }, {})
                  ).map(([day, items]) => (
                    <div key={day}>
                      <div style={{ fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)', marginBottom: '0.4rem' }}>
                        {day}
                      </div>
                      <div style={{ display: 'grid', gap: '0.5rem' }}>
                        {items.map((t) => (
                          <div
                            key={t.id}
                            className="stat-card"
                            style={{ padding: '0.75rem 1rem' }}
                          >
                            <div className="flex-between">
                              <strong>{t.subject_name || 'Cours'}</strong>
                              <span className="badge badge-primary">{t.session_type}</span>
                            </div>
                            <div className="text-muted" style={{ fontSize: '0.85rem', marginTop: '0.25rem' }}>
                              {t.start_time?.slice(0, 5)} - {t.end_time?.slice(0, 5)} • Salle {t.room}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 style={{ fontSize: '1rem', marginBottom: '0.75rem' }}>Prochaines Échéances de TP</h3>
              <div style={{ display: 'grid', gap: '0.75rem' }}>
                {resources.filter((r) => r.kind === 'tp' && r.deadline).length === 0 ? (
                  <p className="text-muted">Aucune échéance de TP à venir.</p>
                ) : (
                  resources.filter((r) => r.kind === 'tp' && r.deadline).map((r) => {
                    const isLate = new Date() > new Date(r.deadline);
                    return (
                      <div
                        key={r.id}
                        className="stat-card"
                        style={{ padding: '0.75rem 1rem' }}
                      >
                        <div className="flex-between">
                          <strong>{r.title}</strong>
                          <StatusPill
                            status={isLate ? 'LATE' : 'PENDING'}
                            text={isLate ? 'Expiré' : 'À rendre'}
                          />
                        </div>
                        <div style={{ marginTop: '0.35rem' }}>
                          <Countdown targetDate={r.deadline} />
                          <div className="text-muted" style={{ fontSize: '0.8rem', marginTop: '0.15rem' }}>
                            {new Date(r.deadline).toLocaleString('fr-FR')}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ========================================================= */}
      {/* TAB 5: COURSE Q&A FORUM                                  */}
      {/* ========================================================= */}
      {activeTab === 'forum' && (
        <section className="card">
          <div className="flex-between" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
            <div>
              <h2 style={{ border: 'none', margin: 0, padding: 0 }}>Forum d'Échange & Questions Pédagogiques</h2>
              <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
                Posez vos questions aux enseignants et échangez avec vos camarades de promotion.
              </p>
            </div>

            <select
              value={forumSubjectId}
              onChange={(e) => setForumSubjectId(e.target.value)}
              style={{ maxWidth: '250px' }}
              aria-label="Sélectionner la matière pour le forum"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          {/* Teacher Announcements Stream */}
          {announcements.length > 0 && (
            <div style={{ marginBottom: '1.5rem', display: 'grid', gap: '0.6rem' }}>
              <h3 style={{ fontSize: '0.95rem', margin: 0 }}>Annonces de l'enseignant</h3>
              {announcements.map((a) => (
                <div
                  key={a.id}
                  style={{
                    padding: '0.85rem 1rem',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-subtle)',
                    borderLeft: '3px solid var(--primary)',
                  }}
                >
                  <div className="flex-between">
                    <strong>{a.title}</strong>
                    <span className="text-muted" style={{ fontSize: '0.75rem' }}>
                      {new Date(a.created_at).toLocaleString('fr-FR')}
                    </span>
                  </div>
                  <p style={{ margin: '0.35rem 0 0', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>{a.body}</p>
                </div>
              ))}
            </div>
          )}

          {/* New Question Form */}
          <form onSubmit={postQuestion} style={{ marginBottom: '1.5rem', background: 'var(--bg-subtle)', padding: '1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
            <h3 style={{ fontSize: '0.95rem', margin: '0 0 0.5rem' }}>Poser une question ou envoyer un message privé</h3>
            <div style={{ display: 'grid', gap: '0.75rem' }}>
              <div className="flex-row" style={{ gap: '0.75rem', flexWrap: 'wrap' }}>
                <label style={{ fontSize: '0.82rem', fontWeight: 600 }} htmlFor="student-comment-visibility">
                  Visibilité :
                </label>
                <select
                  id="student-comment-visibility"
                  value={newQuestion.visibility}
                  onChange={(e) => setNewQuestion({ ...newQuestion, visibility: e.target.value })}
                  style={{ maxWidth: '320px', fontSize: '0.85rem' }}
                >
                  <option value="public">Public (visible par toute la classe)</option>
                  <option value="private">Privé (uniquement vous et l'enseignant)</option>
                </select>
              </div>
              <input
                placeholder="Objet du message (ex: Problème TP2 ou question personnelle)"
                value={newQuestion.title}
                onChange={(e) => setNewQuestion({ ...newQuestion, title: e.target.value })}
                required
              />
              <textarea
                placeholder="Détaillez votre question ou message..."
                rows={3}
                value={newQuestion.content}
                onChange={(e) => setNewQuestion({ ...newQuestion, content: e.target.value })}
                required
              />
              <Button type="submit" variant="primary" icon={FileTextIcon} style={{ justifySelf: 'start' }}>
                {newQuestion.visibility === 'private' ? 'Envoyer en privé' : 'Publier sur le forum'}
              </Button>
            </div>
          </form>

          {/* Questions List */}
          <div style={{ display: 'grid', gap: '1rem' }}>
            {questions.length === 0 ? (
              <EmptyState
                icon={FileTextIcon}
                title="Aucune question posée"
                description="Soyez le premier à poser une question sur ce cours !"
              />
            ) : (
              questions.map((q) => (
                <div
                  key={q.id}
                  className="card"
                  style={{ padding: '1rem', border: '1px solid var(--border-color)' }}
                >
                  <div className="flex-between">
                    <div className="flex-row" style={{ gap: '0.5rem' }}>
                      <h3 style={{ margin: 0, fontSize: '1rem' }}>{q.title}</h3>
                      {q.visibility === 'private' && (
                        <span className="badge badge-pending" style={{ fontSize: '0.72rem' }}>Privé</span>
                      )}
                    </div>
                    <span className="badge badge-neutral" style={{ fontSize: '0.75rem' }}>
                      {q.answers?.length || 0} réponse(s)
                    </span>
                  </div>
                  <p style={{ margin: '0.5rem 0', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                    {q.content}
                  </p>
                  <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                    Par {q.author_name} • {new Date(q.created_at).toLocaleString('fr-FR')}
                  </div>

                  {/* Answers */}
                  {q.answers && q.answers.length > 0 && (
                    <div style={{ marginTop: '0.75rem', paddingLeft: '1rem', borderLeft: '2px solid var(--primary)' }}>
                      {q.answers.map((ans) => (
                        <div key={ans.id} style={{ margin: '0.5rem 0', fontSize: '0.85rem' }}>
                          <strong>{ans.author_name} : </strong>
                          <span>{ans.content}</span>
                          <span className="text-muted" style={{ fontSize: '0.75rem', marginLeft: '0.5rem' }}>
                            ({new Date(ans.created_at).toLocaleTimeString('fr-FR')})
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div style={{ marginTop: '0.75rem' }}>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setActiveQuestion(activeQuestion?.id === q.id ? null : q)}
                    >
                      {activeQuestion?.id === q.id ? 'Fermer' : 'Répondre'}
                    </Button>
                  </div>

                  {activeQuestion?.id === q.id && (
                    <form onSubmit={postAnswer} style={{ marginTop: '0.75rem', display: 'flex', gap: '0.5rem' }}>
                      <input
                        placeholder="Votre réponse..."
                        value={answerContent}
                        onChange={(e) => setAnswerContent(e.target.value)}
                        style={{ flex: 1 }}
                        required
                      />
                      <Button type="submit" variant="primary" size="sm">
                        Envoyer
                      </Button>
                    </form>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* ========================================================= */}
      {/* MOBILE BOTTOM NAVIGATION (Visible only on <= 768px)       */}
      {/* ========================================================= */}
      <nav className="student-mobile-nav" aria-label="Navigation mobile principale">
        <button
          type="button"
          className={`student-mobile-nav-item ${activeTab === 'scanner' ? 'active' : ''}`}
          onClick={() => setActiveTab('scanner')}
        >
          <CameraIcon size={20} aria-hidden="true" />
          <span>Présence</span>
        </button>

        <button
          type="button"
          className={`student-mobile-nav-item ${activeTab === 'assignments' ? 'active' : ''}`}
          onClick={() => setActiveTab('assignments')}
        >
          <ClipboardCheckIcon size={20} aria-hidden="true" />
          <span>Devoirs</span>
        </button>

        <button
          type="button"
          className={`student-mobile-nav-item ${activeTab === 'grades' ? 'active' : ''}`}
          onClick={() => setActiveTab('grades')}
        >
          <GraduationCapIcon size={20} aria-hidden="true" />
          <span>Notes</span>
        </button>

        <button
          type="button"
          className={`student-mobile-nav-item ${activeTab === 'calendar' ? 'active' : ''}`}
          onClick={() => setActiveTab('calendar')}
        >
          <CalendarIcon size={20} aria-hidden="true" />
          <span>Planning</span>
        </button>

        <button
          type="button"
          className={`student-mobile-nav-item ${activeTab === 'forum' ? 'active' : ''}`}
          onClick={() => setActiveTab('forum')}
        >
          <FileTextIcon size={20} aria-hidden="true" />
          <span>Forum</span>
        </button>
      </nav>

      {/* ========================================================= */}
      {/* MODAL: SCAN OUTCOME (SUCCESS, 410, 409, 403, OFFLINE)    */}
      {/* ========================================================= */}
      <ScanOutcomeModal
        outcome={scanOutcome}
        onClose={() => setScanOutcome(null)}
        onRetry={() => {
          setScanOutcome(null);
          startCameraScanner();
        }}
      />

      {/* ========================================================= */}
      {/* MODAL: CRYPTOGRAPHIC SUBMISSION RECEIPT                   */}
      {/* ========================================================= */}
      <ReceiptModal
        receipt={receiptModal}
        onClose={() => setReceiptModal(null)}
        onCopy={() => {
          if (receiptModal?.receiptHash) {
            navigator.clipboard.writeText(receiptModal.receiptHash);
            setAlert({ type: 'info', text: 'Empreinte SHA-256 copiée dans le presse-papier !' });
          }
        }}
      />

      {/* ========================================================= */}
      {/* MODAL: IN-APP PDF READER                                  */}
      {/* ========================================================= */}
      <PdfPreviewModal
        preview={pdfPreview}
        onClose={() => setPdfPreview(null)}
        onDownload={() => pdfPreview?.resource && downloadResource(pdfPreview.resource)}
      />

      {/* ========================================================= */}
      {/* MODAL: ABSENCE JUSTIFICATION                             */}
      {/* ========================================================= */}
      {justificationModal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="justification-modal-title">
          <div className="modal-card" style={{ maxWidth: '500px' }}>
            <div className="flex-between" style={{ marginBottom: '1rem' }}>
              <h3 id="justification-modal-title" style={{ margin: 0, fontSize: 'var(--text-lg)' }}>
                Justifier une Absence
              </h3>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '0.2rem 0.5rem', minHeight: '32px' }}
                onClick={() => setJustificationModal(null)}
                aria-label="Fermer"
              >
                ✕
              </button>
            </div>

            <p className="text-muted" style={{ fontSize: '0.85rem', margin: '0 0 1rem' }}>
              Matière : <strong>{justificationModal.subjectName}</strong>
            </p>

            <form onSubmit={submitJustification} style={{ display: 'grid', gap: '0.85rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.25rem' }}>
                  Motif de l'absence
                </label>
                <textarea
                  required
                  placeholder="ex: Certificat médical, convocation administrative, raison familiale urgente..."
                  rows={3}
                  value={justificationForm.reason}
                  onChange={(e) => setJustificationForm({ ...justificationForm, reason: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.25rem' }}>
                  Pièce justificative (Certificat PDF / Photo)
                </label>
                <input
                  type="file"
                  onChange={(e) => setJustificationForm({ ...justificationForm, file: e.target.files[0] })}
                  style={{ width: '100%' }}
                />
              </div>

              <div className="flex-between" style={{ marginTop: '0.5rem' }}>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setJustificationModal(null)}
                >
                  Annuler
                </Button>
                <Button type="submit" variant="primary">
                  Envoyer la justification
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: GRADE APPEAL / RECHECK REQUEST                     */}
      {/* ========================================================= */}
      {appealModal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="appeal-modal-title">
          <div className="modal-card" style={{ maxWidth: '500px' }}>
            <div className="flex-between" style={{ marginBottom: '1rem' }}>
              <h3 id="appeal-modal-title" style={{ margin: 0, fontSize: 'var(--text-lg)' }}>
                Demande de Recours / Révision de Note
              </h3>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '0.2rem 0.5rem', minHeight: '32px' }}
                onClick={() => setAppealModal(null)}
                aria-label="Fermer"
              >
                ✕
              </button>
            </div>

            <div style={{ background: 'var(--bg-subtle)', padding: '0.75rem', borderRadius: 'var(--radius-sm)', marginBottom: '1rem', fontSize: '0.85rem' }}>
              <div>Évaluation : <strong>{appealModal.resourceTitle}</strong></div>
              <div>Note actuelle : <strong>{Number(appealModal.gradeValue).toFixed(1)} / 20</strong></div>
            </div>

            <form onSubmit={submitGradeAppeal} style={{ display: 'grid', gap: '0.85rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.25rem' }}>
                  Motif précis de la contestation / révision
                </label>
                <textarea
                  required
                  placeholder="Expliquez poliment les éléments du barème ou du corrigé que vous souhaitez faire réexaminer..."
                  rows={4}
                  value={appealForm.reason}
                  onChange={(e) => setAppealForm({ ...appealForm, reason: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>

              <div className="flex-between" style={{ marginTop: '0.5rem' }}>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setAppealModal(null)}
                >
                  Annuler
                </Button>
                <Button type="submit" variant="primary">
                  Soumettre le recours
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
