import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { api, uploadFile, getSession } from '../api.js';
import Button from '../components/Button.jsx';
import StatusPill from '../components/StatusPill.jsx';
import EmptyState from '../components/EmptyState.jsx';
import ProjectorFullscreen from '../components/teacher/ProjectorFullscreen.jsx';
import SubmissionsTable from '../components/teacher/SubmissionsTable.jsx';
import PdfPreviewModal from '../components/student/PdfPreviewModal.jsx';
import {
  QrIcon,
  BookOpenIcon,
  ClipboardCheckIcon,
  FileTextIcon,
  ScaleIcon,
  GraduationCapIcon,
  DownloadIcon,
  UploadIcon,
  AlertTriangleIcon,
  CheckIcon,
  XCircleIcon,
  UsersIcon,
  ClockIcon,
} from '../components/Icons.jsx';

export default function Teacher() {
  const [subjects, setSubjects] = useState([]);
  const [subjectId, setSubjectId] = useState('');
  // Active Tab: 'attendance' | 'resources' | 'grading' | 'justifications' | 'appeals' | 'pv'
  const [activeTab, setActiveTab] = useState('attendance');
  const [resources, setResources] = useState([]);
  const [form, setForm] = useState({ kind: 'tp', title: '', deadline: '' });
  const [publishing, setPublishing] = useState(false);

  // Attendance session & live projection
  const [session, setSession] = useState(null);
  const [qr, setQr] = useState(null);
  const [countdown, setCountdown] = useState(15);
  const [sessionRoster, setSessionRoster] = useState([]);
  const [isProjectorFullscreen, setIsProjectorFullscreen] = useState(false);

  // Submissions review & grading
  const [selectedTp, setSelectedTp] = useState(null);
  const [submissionsData, setSubmissionsData] = useState(null);
  const [studentRisks, setStudentRisks] = useState({});
  const [gradingSub, setGradingSub] = useState(null);
  const [rubric, setRubric] = useState({ architecture: 4, codeQuality: 8, tests: 4 });
  const [gradeInput, setGradeInput] = useState({ sessionType: 'PRINCIPALE', comment: '' });

  // Plagiarism / Similarity
  const [similarityData, setSimilarityData] = useState(null);
  const [loadingSimilarity, setLoadingSimilarity] = useState(false);

  // Absence Justifications & Grade Appeals
  const [justifications, setJustifications] = useState([]);
  const [appeals, setAppeals] = useState([]);
  const [appealReviewModal, setAppealReviewModal] = useState(null);
  const [appealReviewForm, setAppealReviewForm] = useState({ status: 'ACCEPTED', reviewerNote: '', newGrade: '' });

  // At-Risk 1-Click Intervention Modal
  const [interventionModal, setInterventionModal] = useState(null);
  const [interventionForm, setInterventionForm] = useState({ type: 'WARNING', message: '' });

  // Deliberation PV
  const [pvData, setPvData] = useState(null);
  const [loadingPv, setLoadingPv] = useState(false);

  // CSV Import Modal
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [csvText, setCsvText] = useState('');

  // Search, student directory & PDF preview
  const [studentsList, setStudentsList] = useState([]);
  const [rosterSearch, setRosterSearch] = useState('');
  const [submissionSearch, setSubmissionSearch] = useState('');
  const [pdfPreview, setPdfPreview] = useState(null);

  // Course Announcements & Forum (Public / Private)
  const [announcements, setAnnouncements] = useState([]);
  const [announcementForm, setAnnouncementForm] = useState({ title: '', body: '' });
  const [forumQuestions, setForumQuestions] = useState([]);
  const [activeForumQuestion, setActiveForumQuestion] = useState(null);
  const [forumReply, setForumReply] = useState('');

  const [alert, setAlert] = useState(null);

  // Load teacher subjects & student directory on mount
  useEffect(() => {
    api('/subjects')
      .then((s) => {
        setSubjects(s);
        if (s.length > 0) setSubjectId(s[0].id);
      })
      .catch((e) => setAlert({ type: 'danger', text: `Erreur de chargement : ${e.message}` }));

    api('/auth/users')
      .then((users) => {
        if (Array.isArray(users)) setStudentsList(users.filter((u) => u.role === 'student'));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!gradingSub && !interventionModal && !appealReviewModal && !showCsvModal) return;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setGradingSub(null);
        setInterventionModal(null);
        setAppealReviewModal(null);
        setShowCsvModal(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [gradingSub, interventionModal, appealReviewModal, showCsvModal]);

  const loadSubjectData = () => {
    if (!subjectId) return;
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
      .then((s) => {
        setSession(s);
        if (s) loadSessionRoster(s.id);
      })
      .catch(() => {
        setSession(null);
        setSessionRoster([]);
      });

    api(`/attendance/justifications?subjectId=${subjectId}`)
      .then(setJustifications)
      .catch(() => setJustifications([]));

    api(`/grades/appeals?subjectId=${subjectId}`)
      .then(setAppeals)
      .catch(() => setAppeals([]));

    api(`/courses/${subjectId}/announcements`)
      .then(setAnnouncements)
      .catch(() => setAnnouncements([]));

    api(`/courses/${subjectId}/forum`)
      .then(setForumQuestions)
      .catch(() => setForumQuestions([]));
  };

  useEffect(() => {
    loadSubjectData();
  }, [subjectId]);

  const loadSessionRoster = async (sessionId) => {
    try {
      const data = await api(`/attendance/sessions/${sessionId}`);
      const rows = Array.isArray(data) ? data : data?.roster || [];
      const byId = Object.fromEntries(studentsList.map((u) => [u.id, u]));
      setSessionRoster(
        rows.map((r) => {
          const id = r.id || r.student_id;
          const u = byId[id];
          return {
            ...r,
            id,
            fullName: r.fullName || r.full_name || u?.fullName || `${id.slice(0, 8)}…`,
            email: r.email || u?.email || '',
          };
        })
      );
    } catch {}
  };

  // Dynamic QR polling (TTL 15s)
  useEffect(() => {
    if (!session) {
      setQr(null);
      return;
    }

    let intervalId;
    let timerId;

    const fetchToken = async () => {
      try {
        const data = await api(`/attendance/sessions/${session.id}/qr`);
        setQr(data);
        setCountdown(data.expiresIn || 15);
        loadSessionRoster(session.id);
      } catch (e) {
        setAlert({ type: 'warning', text: `Erreur rafraîchissement QR : ${e.message}` });
      }
    };

    fetchToken();
    intervalId = setInterval(fetchToken, 12000);

    timerId = setInterval(() => {
      setCountdown((prev) => (prev > 1 ? prev - 1 : 15));
    }, 1000);

    return () => {
      clearInterval(intervalId);
      clearInterval(timerId);
    };
  }, [session]);

  const handleManualOverride = async (sessionId, stId, status) => {
    try {
      await api(`/attendance/sessions/${sessionId}/override`, {
        method: 'PUT',
        body: { studentId: stId, status },
      });
      setAlert({ type: 'success', text: `Statut de présence mis à jour : ${status.toUpperCase()}` });
      loadSessionRoster(sessionId);
    } catch (e) {
      setAlert({ type: 'danger', text: `Erreur d'ajustement : ${e.message}` });
    }
  };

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
      loadSessionRoster(s.id);
      setAlert({ type: 'success', text: 'Séance de cours ouverte. Code QR dynamique actif (rotation 15s).' });
    } catch (e) {
      if (e.message && e.message.includes('session_already_open')) {
        try {
          const active = await api(`/attendance/sessions/active?subjectId=${subjectId}`);
          setSession(active);
          loadSessionRoster(active.id);
          setAlert({ type: 'info', text: 'Séance en cours reprise. Code QR synchronisé.' });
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
      setSessionRoster([]);
      setIsProjectorFullscreen(false);
    } catch (e) {
      setAlert({ type: 'danger', text: `Erreur lors de la clôture : ${e.message}` });
    }
  };

  const viewSubmissions = async (tp) => {
    setSelectedTp(tp);
    setSubmissionsData(null);
    setSimilarityData(null);
    setAlert(null);
    try {
      const data = await api(`/submissions?resourceId=${tp.id}`);
      setSubmissionsData(data);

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

  const runSimilarityCheck = async () => {
    if (!selectedTp) return;
    setLoadingSimilarity(true);
    try {
      const data = await api(`/submissions/similarity?resourceId=${selectedTp.id}`);
      setSimilarityData(data);
      setAlert({ type: 'info', text: `Analyse de similarité terminée sur ${data.totalSubmissions} rendus.` });
    } catch (e) {
      setAlert({ type: 'danger', text: `Erreur similarité : ${e.message}` });
    } finally {
      setLoadingSimilarity(false);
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

  const downloadResource = async (r) => {
    try {
      const { url } = await api(`/resources/${r.id}/download`);
      window.open(url, '_blank');
    } catch (e) {
      setAlert({ type: 'danger', text: `Erreur téléchargement : ${e.message}` });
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

  const exportGradesCsv = async () => {
    if (!subjectId) return;
    try {
      const token = getSession()?.token;
      const res = await fetch(`/api/grades/export?subjectId=${encodeURIComponent(subjectId)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `notes-${subjectId.slice(0, 8)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setAlert({ type: 'danger', text: `Erreur export CSV : ${e.message}` });
    }
  };

  const batchDownload = async () => {
    if (!selectedTp) return;
    try {
      const data = await api(`/submissions/batch?resourceId=${selectedTp.id}`);
      if (data.submissions?.length === 0) {
        setAlert({ type: 'warning', text: 'Aucune soumission déposée pour ce TP.' });
        return;
      }
      data.submissions.forEach((s) => {
        if (s.downloadUrl) window.open(s.downloadUrl, '_blank');
      });
    } catch (e) {
      setAlert({ type: 'danger', text: `Échec du téléchargement groupé : ${e.message}` });
    }
  };

  const submitGrade = async (submissionId) => {
    const total = Number(rubric.architecture) + Number(rubric.codeQuality) + Number(rubric.tests);
    setAlert(null);
    try {
      await api('/grades', {
        method: 'POST',
        body: {
          submissionId,
          value: total,
          sessionType: gradeInput.sessionType,
          comment: gradeInput.comment || undefined,
        },
      });
      setAlert({ type: 'success', text: `Note de ${total}/20 enregistrée et publiée avec succès.` });
      setGradingSub(null);
      if (selectedTp) viewSubmissions(selectedTp);
    } catch (e) {
      setAlert({ type: 'danger', text: `Erreur enregistrement note : ${e.message}` });
    }
  };

  const handleReviewJustification = async (justificationId, decision) => {
    try {
      await api(`/attendance/justifications/${justificationId}`, {
        method: 'PUT',
        body: { status: decision },
      });
      setAlert({
        type: 'success',
        text: `Justification ${decision === 'APPROVED' ? 'acceptée (absence excusée)' : 'rejetée'}.`,
      });
      loadSubjectData();
    } catch (e) {
      setAlert({ type: 'danger', text: `Erreur traitement justification : ${e.message}` });
    }
  };

  const handleResolveAppeal = async (e) => {
    e.preventDefault();
    if (!appealReviewModal) return;
    try {
      await api(`/grades/appeals/${appealReviewModal.id}`, {
        method: 'PUT',
        body: {
          status: appealReviewForm.status,
          reviewerNote: appealReviewForm.reviewerNote || undefined,
          newGrade: appealReviewForm.status === 'ACCEPTED' ? Number(appealReviewForm.newGrade) : undefined,
        },
      });
      setAlert({ type: 'success', text: 'Recours résolu avec succès.' });
      setAppealReviewModal(null);
      loadSubjectData();
    } catch (err) {
      setAlert({ type: 'danger', text: `Erreur résolution recours : ${err.message}` });
    }
  };

  const handleSendIntervention = async (e) => {
    e.preventDefault();
    if (!interventionModal || !interventionForm.message.trim()) return;
    try {
      await api('/risk/interventions', {
        method: 'POST',
        body: {
          studentId: interventionModal.studentId,
          subjectId,
          type: interventionForm.type,
          message: interventionForm.message,
        },
      });
      setAlert({ type: 'success', text: `Intervention envoyée à l'étudiant ${interventionModal.studentName}.` });
      setInterventionModal(null);
      setInterventionForm({ type: 'WARNING', message: '' });
    } catch (err) {
      setAlert({ type: 'danger', text: `Erreur envoi intervention : ${err.message}` });
    }
  };

  const loadPv = async () => {
    if (!subjectId) return;
    setLoadingPv(true);
    try {
      const data = await api(`/grades/pv?subjectId=${subjectId}`);
      setPvData(data);
    } catch (e) {
      setAlert({ type: 'danger', text: `Erreur calcul PV : ${e.message}` });
    } finally {
      setLoadingPv(false);
    }
  };

  const handleImportCsv = async (e) => {
    e.preventDefault();
    if (!csvText.trim()) return;
    try {
      const rows = csvText
        .split('\n')
        .map((r) => r.trim())
        .filter(Boolean);

      const byEmail = Object.fromEntries(studentsList.map((u) => [u.email?.toLowerCase(), u.id]));
      const grades = rows.map((r) => {
        const [rawId, value, comment] = r.split(',').map((c) => c.trim());
        const studentId = rawId.includes('@') ? byEmail[rawId.toLowerCase()] || rawId : rawId;
        return { studentId, value: Number(value), comment };
      });

      const res = await api('/grades/import', {
        method: 'POST',
        body: { subjectId, grades },
      });

      setAlert({ type: 'success', text: `${res.importedCount || grades.length} note(s) importée(s) avec succès !` });
      setShowCsvModal(false);
      setCsvText('');
      loadSubjectData();
    } catch (err) {
      setAlert({ type: 'danger', text: `Erreur import CSV : ${err.message}` });
    }
  };

  const postAnnouncement = async (e) => {
    e.preventDefault();
    if (!subjectId || !announcementForm.title.trim() || !announcementForm.body.trim()) return;
    try {
      await api(`/courses/${subjectId}/announcements`, {
        method: 'POST',
        body: announcementForm,
      });
      setAnnouncementForm({ title: '', body: '' });
      setAlert({ type: 'success', text: 'Annonce publiée et notification envoyée à tous les étudiants inscrits.' });
      loadSubjectData();
    } catch (err) {
      setAlert({ type: 'danger', text: `Erreur annonce : ${err.message}` });
    }
  };

  const postForumReply = async (e) => {
    e.preventDefault();
    if (!activeForumQuestion || !forumReply.trim()) return;
    try {
      await api(`/courses/${subjectId}/forum/${activeForumQuestion.id}/answers`, {
        method: 'POST',
        body: { content: forumReply },
      });
      setForumReply('');
      setActiveForumQuestion(null);
      setAlert({ type: 'success', text: 'Réponse envoyée à l’étudiant.' });
      loadSubjectData();
    } catch (err) {
      setAlert({ type: 'danger', text: `Erreur réponse : ${err.message}` });
    }
  };

  const setDeadlinePreset = (days) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(23, 59, 0, 0);
    const iso = d.toISOString().slice(0, 16);
    setForm({ ...form, deadline: iso });
  };

  const currentSubject = subjects.find((s) => s.id === subjectId);
  const tpsList = resources.filter((r) => r.kind === 'tp');
  const presentStudentsCount = sessionRoster.filter((r) => r.status === 'present').length;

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

      {/* Top Academic Selector Bar */}
      <div className="card" style={{ marginBottom: '1.25rem', padding: '1rem 1.25rem' }}>
        <div className="flex-between">
          <div>
            <div style={{ fontSize: 'var(--text-lg)', fontWeight: 700, color: 'var(--text-primary)' }}>
              Espace Pédagogique & Enseignement
            </div>
            <p className="text-muted" style={{ margin: '0.2rem 0 0' }}>
              ISLAIB Béja — Gestion des séances, travaux pratiques et délibérations LMD.
            </p>
          </div>

          <div className="flex-row">
            <label htmlFor="teacher-subject-select" className="text-muted" style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>
              Matière active :
            </label>
            <select
              id="teacher-subject-select"
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              style={{ fontWeight: 600, minWidth: '240px' }}
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Shortened Tabbed Navigation */}
      <nav className="nav-tabs" aria-label="Espaces enseignant">
        <button
          type="button"
          className={`nav-tab ${activeTab === 'attendance' ? 'active' : ''}`}
          onClick={() => setActiveTab('attendance')}
        >
          <QrIcon size={16} aria-hidden="true" />
          <span>Séance</span>
          {session && <span className="live-dot" style={{ marginLeft: '4px', width: '8px', height: '8px' }} />}
        </button>

        <button
          type="button"
          className={`nav-tab ${activeTab === 'resources' ? 'active' : ''}`}
          onClick={() => setActiveTab('resources')}
        >
          <BookOpenIcon size={16} aria-hidden="true" />
          <span>Documents</span>
          <span className="nav-tab-badge">{resources.length}</span>
        </button>

        <button
          type="button"
          className={`nav-tab ${activeTab === 'grading' ? 'active' : ''}`}
          onClick={() => setActiveTab('grading')}
        >
          <ClipboardCheckIcon size={16} aria-hidden="true" />
          <span>Pupitre</span>
          <span className="nav-tab-badge">{tpsList.length}</span>
        </button>

        <button
          type="button"
          className={`nav-tab ${activeTab === 'justifications' ? 'active' : ''}`}
          onClick={() => setActiveTab('justifications')}
        >
          <FileTextIcon size={16} aria-hidden="true" />
          <span>Justifications</span>
          {justifications.filter((j) => j.status === 'PENDING').length > 0 && (
            <span className="badge badge-pending" style={{ marginLeft: '4px', fontSize: '0.72rem' }}>
              {justifications.filter((j) => j.status === 'PENDING').length}
            </span>
          )}
        </button>

        <button
          type="button"
          className={`nav-tab ${activeTab === 'appeals' ? 'active' : ''}`}
          onClick={() => setActiveTab('appeals')}
        >
          <ScaleIcon size={16} aria-hidden="true" />
          <span>Recours</span>
          {appeals.filter((a) => a.status === 'PENDING').length > 0 && (
            <span className="badge badge-pending" style={{ marginLeft: '4px', fontSize: '0.72rem' }}>
              {appeals.filter((a) => a.status === 'PENDING').length}
            </span>
          )}
        </button>

        <button
          type="button"
          className={`nav-tab ${activeTab === 'pv' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('pv');
            loadPv();
          }}
        >
          <GraduationCapIcon size={16} aria-hidden="true" />
          <span>PV Jury</span>
        </button>

        <button
          type="button"
          className={`nav-tab ${activeTab === 'forum' ? 'active' : ''}`}
          onClick={() => setActiveTab('forum')}
        >
          <FileTextIcon size={16} aria-hidden="true" />
          <span>Annonces & Forum</span>
          {forumQuestions.length > 0 && (
            <span className="nav-tab-badge">{forumQuestions.length}</span>
          )}
        </button>
      </nav>

      {/* ========================================================= */}
      {/* TAB 1: ATTENDANCE, QR PROJECTOR & MANUAL OVERRIDE         */}
      {/* ========================================================= */}
      {activeTab === 'attendance' && (
        <section className="card">
          <div className="flex-between" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
            <div>
              <h2 style={{ border: 'none', margin: 0, padding: 0 }}>Émargement & Code QR Anti-Triche Rotatif</h2>
              <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
                Jeton TOTP renouvelé toutes les 15 secondes via Redis pour empêcher les partages de photos d'écran.
              </p>
            </div>

            {session && (
              <div className="flex-row">
                <Button
                  variant="primary"
                  onClick={() => setIsProjectorFullscreen(true)}
                >
                  Mode Vidéoprojecteur (Plein Écran)
                </Button>
                <Button variant="danger" onClick={closeSession}>
                  Clôturer la séance
                </Button>
              </div>
            )}
          </div>

          {!session ? (
            <div style={{ textAlign: 'center', padding: '3rem 1.5rem', background: 'var(--bg-subtle)', borderRadius: 'var(--radius-lg)' }}>
              <div style={{ width: '56px', height: '56px', borderRadius: '50%', background: 'var(--primary-bg)', color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: '1rem' }}>
                <GraduationCapIcon size={28} aria-hidden="true" />
              </div>
              <h3 style={{ margin: '0 0 0.5rem' }}>Prêt à commencer le cours ?</h3>
              <p className="text-muted" style={{ maxWidth: '480px', margin: '0 auto 1.5rem' }}>
                Ouvrez la séance pour générer le code QR dynamique (renouvelé automatiquement toutes les 15 secondes via Redis).
              </p>
              <Button variant="primary" size="lg" onClick={openSession} disabled={!subjectId}>
                Ouvrir la séance de présence
              </Button>
            </div>
          ) : (
            <div className="grid-2">
              <div className="projector-card">
                <div className="flex-between" style={{ marginBottom: '1rem' }}>
                  <span className="projector-status-pill">
                    <span className="live-dot" />
                    Projection active en classe
                  </span>
                  <StatusPill status="PRESENT" text="Jeton TOTP (15s)" />
                </div>

                {qr ? (
                  <div>
                    <div className="projector-qr-box">
                      <QRCodeSVG
                        value={JSON.stringify({ sessionId: qr.sessionId, token: qr.token })}
                        size={260}
                        level="H"
                        aria-label="Code QR d'émargement"
                      />
                    </div>

                    <div className="countdown-bar-container" style={{ maxWidth: '320px', margin: '1rem auto' }}>
                      <div
                        className="countdown-bar"
                        style={{
                          width: `${Math.max(0, (countdown / 15) * 100)}%`,
                          background: countdown <= 4 ? '#b42318' : 'var(--primary)',
                        }}
                      />
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'center', gap: '1.5rem', fontSize: '0.95rem' }}>
                      <span className="text-muted">Séance : <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{qr.sessionId.slice(0, 8)}…</strong></span>
                      <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: countdown <= 4 ? '#b42318' : 'var(--text-primary)' }}>
                        Rotation dans : {countdown} s
                      </span>
                    </div>

                    <div style={{ textAlign: 'center', marginTop: '1.25rem' }}>
                      <Button
                        variant="secondary"
                        onClick={() => setIsProjectorFullscreen(true)}
                      >
                        Agrandir pour l'Amphithéâtre
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-muted">Génération du code QR en cours…</p>
                )}
              </div>

              {/* Live Attendance Roster & Manual Override Toggles */}
              <div className="card" style={{ padding: '1rem' }}>
                <div className="flex-between" style={{ marginBottom: '0.5rem' }}>
                  <h3 style={{ fontSize: '1rem', margin: 0 }}>
                    Émargements en direct ({presentStudentsCount} / {sessionRoster.length} présents)
                  </h3>
                  <StatusPill
                    status={presentStudentsCount > 0 ? 'PRESENT' : 'PENDING'}
                    text={`${presentStudentsCount} présent(s)`}
                  />
                </div>
                <p className="text-muted" style={{ fontSize: '0.82rem', margin: '0 0 0.75rem' }}>
                  En cas de panne de batterie ou de caméra, ajustez manuellement le statut d'un étudiant.
                </p>

                <input
                  type="search"
                  placeholder="Rechercher un étudiant (nom ou email)…"
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  style={{ width: '100%', marginBottom: '0.75rem', fontSize: '0.82rem' }}
                  aria-label="Rechercher dans la liste d'émargement"
                />

                <div style={{ maxHeight: '360px', overflowY: 'auto' }}>
                  <table className="data-table" style={{ fontSize: '0.82rem' }}>
                    <thead>
                      <tr>
                        <th>Étudiant</th>
                        <th>Statut</th>
                        <th>Ajustement Manuel</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sessionRoster
                        .filter((st) => {
                          const q = rosterSearch.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            (st.fullName || '').toLowerCase().includes(q) ||
                            (st.email || '').toLowerCase().includes(q)
                          );
                        })
                        .map((st) => (
                        <tr key={st.id}>
                          <td>
                            <strong>{st.fullName}</strong>
                            <div className="text-muted" style={{ fontSize: '0.72rem' }}>{st.email}</div>
                          </td>
                          <td>
                            <StatusPill
                              status={
                                st.status === 'present'
                                  ? 'PRESENT'
                                  : st.status === 'excused'
                                  ? 'EXCUSED'
                                  : 'ABSENT'
                              }
                            />
                          </td>
                          <td>
                            <div className="flex-row" style={{ gap: '0.25rem' }}>
                              <Button
                                variant="secondary"
                                size="sm"
                                style={{ padding: '0.15rem 0.45rem', fontSize: '0.72rem' }}
                                onClick={() => handleManualOverride(session.id, st.id, 'present')}
                              >
                                Présent
                              </Button>
                              <Button
                                variant="secondary"
                                size="sm"
                                style={{ padding: '0.15rem 0.45rem', fontSize: '0.72rem' }}
                                onClick={() => handleManualOverride(session.id, st.id, 'absent')}
                              >
                                Absent
                              </Button>
                              <Button
                                variant="secondary"
                                size="sm"
                                style={{ padding: '0.15rem 0.45rem', fontSize: '0.72rem' }}
                                onClick={() => handleManualOverride(session.id, st.id, 'excused')}
                              >
                                Excusé
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ========================================================= */}
      {/* TAB 2: COURSE DOCUMENTS & ASSIGNMENT CREATION             */}
      {/* ========================================================= */}
      {activeTab === 'resources' && (
        <div style={{ display: 'grid', gap: '1.5rem' }}>
          <section className="card">
            <h2 style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
              Publier un Nouveau Document ou Énoncé de TP
            </h2>

            <div className="grid-2" style={{ marginBottom: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                  Nature de la ressource
                </label>
                <select
                  value={form.kind}
                  onChange={(e) => setForm({ ...form, kind: e.target.value })}
                  style={{ width: '100%' }}
                >
                  <option value="tp">Travail Pratique (TP noté)</option>
                  <option value="td">Série de TD (Travaux Dirigés)</option>
                  <option value="course">Support de cours (CM)</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                  Titre du document
                </label>
                <input
                  type="text"
                  placeholder="ex: TP 03 — Architecture Microservices"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>
            </div>

            {form.kind === 'tp' && (
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                  Date et heure limite de rendu
                </label>
                <div className="flex-row">
                  <input
                    type="datetime-local"
                    value={form.deadline}
                    onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                  />
                  <Button variant="secondary" size="sm" onClick={() => setDeadlinePreset(7)}>
                    Dans 1 semaine
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => setDeadlinePreset(14)}>
                    Dans 2 semaines
                  </Button>
                </div>
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                Fichier source (PDF, ZIP, DOCX...)
              </label>
              <input
                type="file"
                disabled={publishing}
                onChange={(e) => e.target.files[0] && handlePublish(e.target.files[0])}
              />
            </div>
          </section>

          <section className="card">
            <h2>Documents et Devoirs Publiés ({resources.length})</h2>
            {resources.length === 0 ? (
              <EmptyState
                icon={BookOpenIcon}
                title="Aucun document publié"
                description="Publiez votre premier énoncé de cours ou sujet de TP ci-dessus."
              />
            ) : (
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Titre</th>
                      <th>Fichier</th>
                      <th>Date Limite</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resources.map((r) => {
                      const fname = r.fileName || r.file_name || '';
                      const isPdf = fname.toLowerCase().endsWith('.pdf');
                      return (
                        <tr key={r.id}>
                          <td>
                            <span className={`badge ${r.kind === 'tp' ? 'badge-primary' : r.kind === 'td' ? 'badge-graded' : 'badge-neutral'}`}>
                              {r.kind === 'tp' ? 'TP' : r.kind === 'td' ? 'TD' : 'Cours'}
                            </span>
                          </td>
                          <td style={{ fontWeight: 600 }}>{r.title}</td>
                          <td>{fname}</td>
                          <td>{r.deadline ? new Date(r.deadline).toLocaleString('fr-FR') : 'Sans date limite'}</td>
                          <td>
                            <div className="flex-row">
                              {isPdf && (
                                <Button variant="secondary" size="sm" icon={FileTextIcon} onClick={() => previewPdf(r)}>
                                  Lire
                                </Button>
                              )}
                              <Button variant="secondary" size="sm" icon={DownloadIcon} onClick={() => downloadResource(r)}>
                                Télécharger
                              </Button>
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
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 3: GRADING, RUBRICS, SIMILARITY & INTERVENTION       */}
      {/* ========================================================= */}
      {activeTab === 'grading' && (
        <section className="card">
          <div className="flex-between" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
            <div>
              <h2 style={{ border: 'none', margin: 0, padding: 0 }}>Pupitre de Notation & Détection de Similarités</h2>
              <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
                Barème par rubriques, téléchargement groupé, analyse anti-plagiat et alertes de risque académique.
              </p>
            </div>

            <div className="flex-row">
              <Button
                variant="secondary"
                icon={DownloadIcon}
                onClick={batchDownload}
                disabled={!selectedTp}
              >
                Télécharger tout (ZIP)
              </Button>
              <Button
                variant="secondary"
                icon={AlertTriangleIcon}
                onClick={runSimilarityCheck}
                disabled={!selectedTp || loadingSimilarity}
              >
                {loadingSimilarity ? 'Analyse en cours…' : 'Détecter Plagiat'}
              </Button>
              <Button
                variant="secondary"
                icon={FileTextIcon}
                onClick={exportGradesCsv}
              >
                Exporter CSV
              </Button>
              <Button
                variant="primary"
                icon={UploadIcon}
                onClick={() => setShowCsvModal(true)}
              >
                Importer CSV
              </Button>
            </div>
          </div>

          {/* TP Selector Pills */}
          <div className="filter-pill-group" style={{ marginBottom: '1.25rem' }}>
            {tpsList.map((tp) => (
              <button
                type="button"
                key={tp.id}
                className={`filter-pill ${selectedTp?.id === tp.id ? 'active' : ''}`}
                onClick={() => viewSubmissions(tp)}
              >
                {tp.title}
              </button>
            ))}
          </div>

          {/* Submissions Table with search, sticky header & missing students */}
          {submissionsData ? (
            <div style={{ display: 'grid', gap: '1.25rem' }}>
              <div className="flex-between" style={{ gap: '0.75rem', flexWrap: 'wrap' }}>
                <input
                  type="search"
                  placeholder="Filtrer les rendus par nom ou email…"
                  value={submissionSearch}
                  onChange={(e) => setSubmissionSearch(e.target.value)}
                  style={{ maxWidth: '320px', width: '100%', fontSize: '0.85rem' }}
                  aria-label="Filtrer les rendus"
                />
                <div className="flex-row" style={{ gap: '0.5rem' }}>
                  <StatusPill status="PRESENT" text={`${submissionsData.submitted?.length || 0} rendu(s)`} />
                  <StatusPill
                    status={(submissionsData.missing?.length || 0) > 0 ? 'LATE' : 'PRESENT'}
                    text={`${submissionsData.missing?.length || 0} manquant(s)`}
                  />
                </div>
              </div>

              <SubmissionsTable
                submissions={(submissionsData.submitted || []).filter((s) => {
                  const q = submissionSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    (s.student_name || '').toLowerCase().includes(q) ||
                    (s.email || '').toLowerCase().includes(q)
                  );
                })}
                studentRisks={studentRisks}
                similarityData={similarityData}
                onDownload={downloadSubmission}
                onGrade={(sub) => {
                  setGradingSub(sub);
                  setGradeInput({
                    sessionType: sub.session_type || 'PRINCIPALE',
                    comment: sub.comment || '',
                  });
                }}
                onConvene={(id, name) => setInterventionModal({ studentId: id, studentName: name })}
              />

              {submissionsData.missing && submissionsData.missing.length > 0 && (
                <details style={{ borderTop: '1px solid var(--border-color)', paddingTop: '0.75rem' }}>
                  <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                    Étudiants n'ayant pas encore déposé ({submissionsData.missing.length})
                  </summary>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.75rem' }}>
                    {submissionsData.missing.map((m) => (
                      <span key={m.student_id || m.id} className="badge badge-neutral" style={{ fontSize: '0.8rem' }}>
                        {m.full_name || m.fullName || m.email || m.student_id}
                      </span>
                    ))}
                  </div>
                </details>
              )}
            </div>
          ) : (
            <EmptyState
              icon={ClipboardCheckIcon}
              title="Sélectionnez un TP"
              description="Cliquez sur l'un des TPs ci-dessus pour afficher la liste des devoirs rendus."
            />
          )}
        </section>
      )}

      {/* ========================================================= */}
      {/* TAB 4: ABSENCE JUSTIFICATIONS REVIEW                     */}
      {/* ========================================================= */}
      {activeTab === 'justifications' && (
        <section className="card">
          <div className="flex-between" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
            <div>
              <h2 style={{ border: 'none', margin: 0, padding: 0 }}>Examen des Justifications d'Absence</h2>
              <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
                Validez ou refusez les certificats médicaux et motifs d'absence soumis par les étudiants.
              </p>
            </div>
            <StatusPill
              status="PENDING"
              text={`${justifications.filter((j) => j.status === 'PENDING').length} en attente`}
            />
          </div>

          {justifications.length === 0 ? (
            <EmptyState
              icon={FileTextIcon}
              title="Aucune justification déposée"
              description="Toutes les absences constatées pour ce cours ont été traitées ou aucune demande n'a été soumise."
            />
          ) : (
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Étudiant(e)</th>
                    <th>Date d'Absence</th>
                    <th>Motif Soumis</th>
                    <th>Certificat / Pièce</th>
                    <th>Statut</th>
                    <th>Décision</th>
                  </tr>
                </thead>
                <tbody>
                  {justifications.map((j) => (
                    <tr key={j.id}>
                      <td><strong>{j.student_name}</strong></td>
                      <td>{new Date(j.created_at).toLocaleDateString('fr-FR')}</td>
                      <td>{j.reason}</td>
                      <td>
                        {j.certificate_url ? (
                          <a
                            href={j.certificate_url}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-secondary"
                            style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem' }}
                          >
                            Voir Pièce
                          </a>
                        ) : (
                          <span className="text-muted">Sans document</span>
                        )}
                      </td>
                      <td>
                        <StatusPill status={j.status} />
                      </td>
                      <td>
                        {j.status === 'PENDING' && (
                          <div className="flex-row">
                            <Button
                              variant="secondary"
                              size="sm"
                              icon={CheckIcon}
                              style={{ color: '#0f4a3c' }}
                              onClick={() => handleReviewJustification(j.id, 'APPROVED')}
                            >
                              Accepter
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              icon={XCircleIcon}
                              style={{ color: '#b42318' }}
                              onClick={() => handleReviewJustification(j.id, 'REJECTED')}
                            >
                              Refuser
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* ========================================================= */}
      {/* TAB 5: GRADE APPEALS RESOLUTION                          */}
      {/* ========================================================= */}
      {activeTab === 'appeals' && (
        <section className="card">
          <div className="flex-between" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
            <div>
              <h2 style={{ border: 'none', margin: 0, padding: 0 }}>Demandes de Recours & Révisions de Notes</h2>
              <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
                Traitez les contestations d'évaluations et ajustez la note si nécessaire.
              </p>
            </div>
            <StatusPill
              status="PENDING"
              text={`${appeals.filter((a) => a.status === 'PENDING').length} en attente`}
            />
          </div>

          {appeals.length === 0 ? (
            <EmptyState
              icon={ScaleIcon}
              title="Aucun recours de note"
              description="Aucune réclamation de note n'a été déposée par les étudiants pour cette matière."
            />
          ) : (
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Étudiant(e)</th>
                    <th>Évaluation</th>
                    <th>Note Actuelle</th>
                    <th>Motif du Recours</th>
                    <th>Statut</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {appeals.map((a) => (
                    <tr key={a.id}>
                      <td><strong>{a.student_name}</strong></td>
                      <td>{a.resource_title}</td>
                      <td>
                        <span className="badge badge-graded">{Number(a.grade_value).toFixed(1)} / 20</span>
                      </td>
                      <td style={{ maxWidth: '300px' }}>{a.reason}</td>
                      <td>
                        <StatusPill status={a.status} />
                      </td>
                      <td>
                        {a.status === 'PENDING' && (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => {
                              setAppealReviewModal(a);
                              setAppealReviewForm({ status: 'ACCEPTED', reviewerNote: '', newGrade: a.grade_value });
                            }}
                          >
                            Statuer
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* ========================================================= */}
      {/* TAB 6: OFFICIAL PV DE DÉLIBÉRATION                      */}
      {/* ========================================================= */}
      {activeTab === 'pv' && (
        <section className="card">
          <div className="flex-between" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
            <div>
              <h2 style={{ border: 'none', margin: 0, padding: 0 }}>Procès-Verbal (PV) Officiel de Délibération</h2>
              <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
                Feuille de calcul officielle LMD intégrant la règle MAX(Principale, Rattrapage) et décisions finales.
              </p>
            </div>

            <Button variant="primary" onClick={() => window.print()}>
              Imprimer / Exporter PDF
            </Button>
          </div>

          {loadingPv ? (
            <p className="text-muted">Génération du PV de délibération…</p>
          ) : !pvData ? (
            <EmptyState
              icon={GraduationCapIcon}
              title="Aucune donnée de délibération"
              description="Les notes d'examen et moyennes n'ont pas encore été calculées pour ce cours."
            />
          ) : (
            <div className="table-responsive">
              <table className="data-table pv-sheet" style={{ fontSize: '0.85rem' }}>
                <thead>
                  <tr>
                    <th>Étudiant(e)</th>
                    <th>Note TP (/20)</th>
                    <th>DS (/20)</th>
                    <th>Examen Princ. (/20)</th>
                    <th>Moyenne Princ.</th>
                    <th>Examen Ratt. (/20)</th>
                    <th>Moyenne Finale</th>
                    <th>Décision du Jury</th>
                  </tr>
                </thead>
                <tbody>
                  {pvData.students?.map((st) => (
                    <tr key={st.id}>
                      <td><strong>{st.fullName}</strong></td>
                      <td>{st.tpGrade !== null ? `${Number(st.tpGrade).toFixed(1)}` : '—'}</td>
                      <td>{st.dsGrade !== null ? `${Number(st.dsGrade).toFixed(1)}` : '—'}</td>
                      <td>{st.examMain !== null ? `${Number(st.examMain).toFixed(1)}` : '—'}</td>
                      <td>
                        <strong>{st.averageMain !== null ? `${Number(st.averageMain).toFixed(2)}` : '—'}</strong>
                      </td>
                      <td>{st.examRetake !== null ? `${Number(st.examRetake).toFixed(1)}` : '—'}</td>
                      <td>
                        <span
                          className={`badge ${
                            st.finalAverage >= 10 ? 'badge-ontime' : 'badge-rejected'
                          }`}
                          style={{ fontWeight: 700, fontSize: '0.9rem' }}
                        >
                          {st.finalAverage !== null ? `${Number(st.finalAverage).toFixed(2)} / 20` : '—'}
                        </span>
                      </td>
                      <td>
                        <StatusPill
                          status={st.decision === 'ADMIS' ? 'ON_TIME' : st.decision === 'AJOURNE' ? 'LATE' : 'PENDING'}
                          text={st.decision}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* ========================================================= */}
      {/* TAB 7: ANNOUNCEMENTS & PUBLIC/PRIVATE FORUM               */}
      {/* ========================================================= */}
      {activeTab === 'forum' && (
        <div style={{ display: 'grid', gap: '1.5rem' }}>
          <section className="card">
            <h2 style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1rem' }}>
              Annonces de Cours (Notification immédiate)
            </h2>
            <form onSubmit={postAnnouncement} style={{ display: 'grid', gap: '0.75rem', marginBottom: '1.25rem' }}>
              <input
                placeholder="Objet (ex: Changement de salle — Amphi 1 vers Amphi 4)"
                value={announcementForm.title}
                onChange={(e) => setAnnouncementForm({ ...announcementForm, title: e.target.value })}
                required
              />
              <textarea
                rows={2}
                placeholder="Détails pour tous les étudiants inscrits à cette matière..."
                value={announcementForm.body}
                onChange={(e) => setAnnouncementForm({ ...announcementForm, body: e.target.value })}
                required
              />
              <Button type="submit" variant="primary" style={{ justifySelf: 'start' }}>
                Publier l'annonce & Notifier la classe
              </Button>
            </form>

            {announcements.length > 0 && (
              <div style={{ display: 'grid', gap: '0.5rem' }}>
                {announcements.map((a) => (
                  <div key={a.id} style={{ padding: '0.75rem 1rem', background: 'var(--bg-subtle)', borderLeft: '3px solid var(--primary)', borderRadius: 'var(--radius-sm)' }}>
                    <div className="flex-between">
                      <strong>{a.title}</strong>
                      <span className="text-muted" style={{ fontSize: '0.75rem' }}>{new Date(a.created_at).toLocaleString('fr-FR')}</span>
                    </div>
                    <p style={{ margin: '0.25rem 0 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{a.body}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <h2 style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1rem' }}>
              Questions Publiques & Messages Privés des Étudiants ({forumQuestions.length})
            </h2>
            {forumQuestions.length === 0 ? (
              <EmptyState
                icon={FileTextIcon}
                title="Aucun message"
                description="Les questions publiques et messages privés des étudiants apparaîtront ici."
              />
            ) : (
              <div style={{ display: 'grid', gap: '0.85rem' }}>
                {forumQuestions.map((q) => (
                  <div key={q.id} className="stat-card" style={{ padding: '1rem' }}>
                    <div className="flex-between">
                      <div className="flex-row" style={{ gap: '0.5rem' }}>
                        <strong>{q.title}</strong>
                        <span className={`badge ${q.visibility === 'private' ? 'badge-pending' : 'badge-neutral'}`} style={{ fontSize: '0.72rem' }}>
                          {q.visibility === 'private' ? 'Privé' : 'Public'}
                        </span>
                      </div>
                      <span className="text-muted" style={{ fontSize: '0.75rem' }}>
                        {q.author_name} • {new Date(q.created_at).toLocaleString('fr-FR')}
                      </span>
                    </div>
                    <p style={{ margin: '0.4rem 0', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>{q.content}</p>
                    {q.answers && q.answers.length > 0 && (
                      <div style={{ marginTop: '0.5rem', paddingLeft: '0.85rem', borderLeft: '2px solid var(--primary)' }}>
                        {q.answers.map((ans) => (
                          <div key={ans.id} style={{ fontSize: '0.83rem', margin: '0.35rem 0' }}>
                            <strong>{ans.author_name} : </strong>
                            <span>{ans.content}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    <div style={{ marginTop: '0.6rem' }}>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setActiveForumQuestion(activeForumQuestion?.id === q.id ? null : q)}
                      >
                        {activeForumQuestion?.id === q.id ? 'Fermer' : 'Répondre'}
                      </Button>
                    </div>
                    {activeForumQuestion?.id === q.id && (
                      <form onSubmit={postForumReply} style={{ marginTop: '0.6rem', display: 'flex', gap: '0.5rem' }}>
                        <input
                          placeholder="Votre réponse..."
                          value={forumReply}
                          onChange={(e) => setForumReply(e.target.value)}
                          style={{ flex: 1 }}
                          required
                        />
                        <Button type="submit" variant="primary" size="sm">Envoyer</Button>
                      </form>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ========================================================= */}
      {/* FULLSCREEN PROJECTOR SCREEN (AMPHITHEATRE VIEW)           */}
      {/* ========================================================= */}
      <ProjectorFullscreen
        isOpen={isProjectorFullscreen}
        onClose={() => setIsProjectorFullscreen(false)}
        qr={qr}
        countdown={countdown}
        session={session}
        sessionRoster={sessionRoster}
        subjectName={currentSubject?.name}
      />

      {/* ========================================================= */}
      {/* MODAL: RUBRIC GRADING & INTERVENTION                     */}
      {/* ========================================================= */}
      {gradingSub && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="grading-modal-title">
          <div className="modal-card" style={{ maxWidth: '520px' }}>
            <div className="flex-between" style={{ marginBottom: '1rem' }}>
              <h3 id="grading-modal-title" style={{ margin: 0, fontSize: 'var(--text-lg)' }}>
                Notation par Barème : {gradingSub.student_name}
              </h3>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '0.2rem 0.5rem', minHeight: '32px' }}
                onClick={() => setGradingSub(null)}
                aria-label="Fermer"
              >
                ✕
              </button>
            </div>

            <div style={{ display: 'grid', gap: '0.75rem', marginBottom: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.82rem', fontWeight: 600 }}>Architecture & Modélisation (/5 pts)</label>
                <input
                  type="number"
                  min="0"
                  max="5"
                  step="0.5"
                  value={rubric.architecture}
                  onChange={(e) => setRubric({ ...rubric, architecture: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.82rem', fontWeight: 600 }}>Qualité du Code & Propreté (/10 pts)</label>
                <input
                  type="number"
                  min="0"
                  max="10"
                  step="0.5"
                  value={rubric.codeQuality}
                  onChange={(e) => setRubric({ ...rubric, codeQuality: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.82rem', fontWeight: 600 }}>Tests & Tolérance aux pannes (/5 pts)</label>
                <input
                  type="number"
                  min="0"
                  max="5"
                  step="0.5"
                  value={rubric.tests}
                  onChange={(e) => setRubric({ ...rubric, tests: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ background: 'var(--bg-subtle)', padding: '0.75rem', borderRadius: 'var(--radius-sm)' }}>
                <strong>Total Calculé : </strong>
                <span style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--primary)' }}>
                  {(Number(rubric.architecture) + Number(rubric.codeQuality) + Number(rubric.tests)).toFixed(1)} / 20
                </span>
              </div>

              <div>
                <label style={{ fontSize: '0.82rem', fontWeight: 600 }}>Session d'Examen</label>
                <select
                  value={gradeInput.sessionType}
                  onChange={(e) => setGradeInput({ ...gradeInput, sessionType: e.target.value })}
                  style={{ width: '100%' }}
                >
                  <option value="PRINCIPALE">Session Principale</option>
                  <option value="RATTRAPAGE">Session de Rattrapage</option>
                </select>
              </div>

              <div>
                <label style={{ fontSize: '0.82rem', fontWeight: 600 }}>Remarques pédagogiques</label>
                <textarea
                  rows={3}
                  placeholder="Conseils, points forts, axes d'amélioration..."
                  value={gradeInput.comment}
                  onChange={(e) => setGradeInput({ ...gradeInput, comment: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>
            </div>

            <div className="flex-between">
              <Button variant="secondary" onClick={() => setGradingSub(null)}>
                Annuler
              </Button>
              <Button variant="primary" onClick={() => submitGrade(gradingSub.id)}>
                Enregistrer & Publier
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: 1-CLICK AT-RISK INTERVENTION                      */}
      {/* ========================================================= */}
      {interventionModal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="intervention-modal-title">
          <div className="modal-card" style={{ maxWidth: '480px' }}>
            <div className="flex-between" style={{ marginBottom: '1rem' }}>
              <h3 id="intervention-modal-title" style={{ margin: 0, fontSize: 'var(--text-lg)' }}>
                Intervention Pédagogique Rapide
              </h3>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '0.2rem 0.5rem', minHeight: '32px' }}
                onClick={() => setInterventionModal(null)}
                aria-label="Fermer"
              >
                ✕
              </button>
            </div>

            <p className="text-muted" style={{ fontSize: '0.85rem', margin: '0 0 1rem' }}>
              Destinataire : <strong>{interventionModal.studentName}</strong> (Signalé à Risque)
            </p>

            <form onSubmit={handleSendIntervention} style={{ display: 'grid', gap: '0.85rem' }}>
              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>Type d'intervention</label>
                <select
                  value={interventionForm.type}
                  onChange={(e) => setInterventionForm({ ...interventionForm, type: e.target.value })}
                  style={{ width: '100%' }}
                >
                  <option value="WARNING">Avertissement Officiel d'Assiduité</option>
                  <option value="CONVOCATION">Convocation au Bureau Enseignant</option>
                </select>
              </div>

              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>Message direct pour l'étudiant</label>
                <textarea
                  rows={4}
                  required
                  placeholder="ex: Vous avez accumulé 2 absences. Veuillez me rencontrer lors de ma permanence mercredi pour éviter l'élimination..."
                  value={interventionForm.message}
                  onChange={(e) => setInterventionForm({ ...interventionForm, message: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>

              <div className="flex-between">
                <Button type="button" variant="secondary" onClick={() => setInterventionModal(null)}>
                  Annuler
                </Button>
                <Button type="submit" variant="primary">
                  Envoyer l'intervention
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: APPEAL REVIEW RESOLUTION                          */}
      {/* ========================================================= */}
      {appealReviewModal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="appeal-modal-title">
          <div className="modal-card" style={{ maxWidth: '480px' }}>
            <div className="flex-between" style={{ marginBottom: '1rem' }}>
              <h3 id="appeal-modal-title" style={{ margin: 0, fontSize: 'var(--text-lg)' }}>
                Traitement du Recours de Note
              </h3>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '0.2rem 0.5rem', minHeight: '32px' }}
                onClick={() => setAppealReviewModal(null)}
                aria-label="Fermer"
              >
                ✕
              </button>
            </div>

            <div style={{ background: 'var(--bg-subtle)', padding: '0.75rem', borderRadius: 'var(--radius-sm)', marginBottom: '1rem', fontSize: '0.85rem' }}>
              <div>Étudiant(e) : <strong>{appealReviewModal.student_name}</strong></div>
              <div>Motif du recours : <em>« {appealReviewModal.reason} »</em></div>
            </div>

            <form onSubmit={handleResolveAppeal} style={{ display: 'grid', gap: '0.85rem' }}>
              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>Décision</label>
                <select
                  value={appealReviewForm.status}
                  onChange={(e) => setAppealReviewForm({ ...appealReviewForm, status: e.target.value })}
                  style={{ width: '100%' }}
                >
                  <option value="ACCEPTED">Accepter la réclamation & ajuster</option>
                  <option value="REJECTED">Rejeter la contestation</option>
                </select>
              </div>

              {appealReviewForm.status === 'ACCEPTED' && (
                <div>
                  <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>Nouvelle Note (/20)</label>
                  <input
                    type="number"
                    min="0"
                    max="20"
                    step="0.5"
                    value={appealReviewForm.newGrade}
                    onChange={(e) => setAppealReviewForm({ ...appealReviewForm, newGrade: e.target.value })}
                    style={{ width: '100%' }}
                    required
                  />
                </div>
              )}

              <div>
                <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>Commentaire de l'enseignant</label>
                <textarea
                  rows={3}
                  placeholder="Justification de la décision..."
                  value={appealReviewForm.reviewerNote}
                  onChange={(e) => setAppealReviewForm({ ...appealReviewForm, reviewerNote: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>

              <div className="flex-between">
                <Button type="button" variant="secondary" onClick={() => setAppealReviewModal(null)}>
                  Annuler
                </Button>
                <Button type="submit" variant="primary">
                  Valider la décision
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: CSV GRADE IMPORT                                  */}
      {/* ========================================================= */}
      {showCsvModal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="csv-modal-title">
          <div className="modal-card" style={{ maxWidth: '500px' }}>
            <div className="flex-between" style={{ marginBottom: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <UploadIcon size={20} style={{ color: 'var(--primary)' }} />
                <h3 id="csv-modal-title" style={{ margin: 0, fontSize: 'var(--text-lg)' }}>
                  Import de Notes en Masse (CSV)
                </h3>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '0.2rem 0.5rem', minHeight: '32px' }}
                onClick={() => setShowCsvModal(false)}
                aria-label="Fermer"
              >
                ✕
              </button>
            </div>

            <p className="text-muted" style={{ fontSize: '0.82rem', margin: '0 0 0.75rem' }}>
              Collez vos données au format : <code>email ou studentId, note, commentaire</code>
            </p>

            <form onSubmit={handleImportCsv} style={{ display: 'grid', gap: '0.75rem' }}>
              <textarea
                rows={8}
                placeholder={"etudiant.salem@islaib.tn, 15.5, Bon travail\nuuid-etudiant-2, 12.0, Attention aux tests"}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                style={{ fontFamily: 'monospace', fontSize: '0.8rem', width: '100%' }}
                required
              />
              <div className="flex-between">
                <Button type="button" variant="secondary" onClick={() => setShowCsvModal(false)}>
                  Annuler
                </Button>
                <Button type="submit" variant="primary">
                  Importer les notes
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PdfPreviewModal
        preview={pdfPreview}
        onClose={() => setPdfPreview(null)}
        onDownload={() => pdfPreview?.resource && downloadResource(pdfPreview.resource)}
      />
    </>
  );
}
