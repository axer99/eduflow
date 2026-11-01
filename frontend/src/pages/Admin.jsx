import { useEffect, useState } from 'react';
import { api } from '../api.js';
import Button from '../components/Button.jsx';
import Card from '../components/Card.jsx';
import StatusPill from '../components/StatusPill.jsx';
import EmptyState from '../components/EmptyState.jsx';
import ServiceHealthGrid from '../components/admin/ServiceHealthGrid.jsx';
import {
  BookOpenIcon,
  UserIcon,
  ShieldIcon,
  GraduationCapIcon,
  FileTextIcon,
  ClockIcon,
  RefreshCwIcon,
  UploadIcon,
  CheckCircleIcon,
  XCircleIcon,
} from '../components/Icons.jsx';

export default function Admin() {
  const [msg, setMsg] = useState(null);
  // Active Tab: 'academic' | 'users' | 'risk' | 'transcripts' | 'audit' | 'supervision'
  const [activeTab, setActiveTab] = useState('academic');

  // Academic Hierarchy
  const [academicYears, setAcademicYears] = useState([]);
  const [semesters, setSemesters] = useState([]);
  const [tracks, setTracks] = useState([]);
  const [groups, setGroups] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [users, setUsers] = useState([]);

  // Forms for Academic Hierarchy
  const [newYear, setNewYear] = useState({ name: '', startDate: '', endDate: '' });
  const [newSem, setNewSem] = useState({ academicYearId: '', code: 'S1', name: 'Semestre 1', startDate: '', endDate: '' });
  const [newTrack, setNewTrack] = useState({ code: '', name: '', department: 'Informatique' });
  const [groupName, setGroupName] = useState('');
  const [newSubj, setNewSubj] = useState({ name: '', teacherId: '' });
  const [linkGroup, setLinkGroup] = useState({ subjectId: '', groupId: '' });
  const [memberAssign, setMemberAssign] = useState({ groupId: '', studentId: '' });

  // Bulk Provisioning
  const [newUser, setNewUser] = useState({ email: '', password: '', fullName: '', role: 'student' });
  const [bulkCsv, setBulkCsv] = useState('');

  // Risk Engine Configuration
  const [riskConfig, setRiskConfig] = useState({
    max_unexcused_absences: 3,
    passing_grade_threshold: 10.0,
    absence_weight: 0.6,
    grade_weight: 0.4,
  });

  // Audit Logs
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditFilter, setAuditFilter] = useState('');

  // Transcripts & PV
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [pvData, setPvData] = useState(null);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [transcriptData, setTranscriptData] = useState(null);

  // System Supervision
  const [healthData, setHealthData] = useState(null);
  const [queuesData, setQueuesData] = useState([]);
  const [outboxData, setOutboxData] = useState([]);
  const [dlqData, setDlqData] = useState({ count: 0, messages: [] });
  const [loadingSupervision, setLoadingSupervision] = useState(false);

  const loadCore = () => {
    api('/auth/users').then(setUsers).catch(() => {});
    api('/groups').then(setGroups).catch(() => {});
    api('/subjects').then((s) => {
      setSubjects(s);
      if (s.length > 0 && !selectedSubjectId) setSelectedSubjectId(s[0].id);
    }).catch(() => {});

    api('/academic-years').then((y) => {
      setAcademicYears(y);
      if (y.length > 0 && !newSem.academicYearId) {
        setNewSem((prev) => ({ ...prev, academicYearId: y[0].id }));
      }
    }).catch(() => {});

    api('/semesters').then(setSemesters).catch(() => {});
    api('/tracks').then(setTracks).catch(() => {});
    api('/risk/config').then(setRiskConfig).catch(() => {});
    api('/admin/audit-logs').then(setAuditLogs).catch(() => []);
  };

  const loadSupervision = async () => {
    setLoadingSupervision(true);
    try {
      const [h, q, o, d] = await Promise.all([
        fetch('/health/all').then((r) => r.json()).catch(() => null),
        api('/admin/queues').catch(() => ({ queues: [] })),
        api('/admin/outbox').catch(() => ({ services: [] })),
        api('/admin/dlq').catch(() => ({ count: 0, messages: [] })),
      ]);
      setHealthData(h);
      setQueuesData(q.queues || []);
      setOutboxData(o.services || []);
      setDlqData(d);
    } finally {
      setLoadingSupervision(false);
    }
  };

  useEffect(() => {
    loadCore();
    loadSupervision();
  }, []);

  const executeAction = (actionFn, successMsg) => async () => {
    setMsg(null);
    try {
      await actionFn();
      setMsg({ type: 'success', text: successMsg || 'Action effectuée avec succès.' });
      loadCore();
    } catch (e) {
      setMsg({ type: 'danger', text: `Erreur : ${e.message}` });
    }
  };

  const handleRollover = async (yearId) => {
    if (!window.confirm('Confirmer le basculement (rollover) vers la nouvelle année académique ?')) return;
    try {
      await api(`/academic-years/${yearId}/rollover`, { method: 'POST' });
      setMsg({ type: 'success', text: 'Basculement d’année académique opéré avec succès.' });
      loadCore();
    } catch (e) {
      setMsg({ type: 'danger', text: `Erreur basculement : ${e.message}` });
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    executeAction(
      () => api('/auth/users', { method: 'POST', body: newUser }),
      `Utilisateur ${newUser.fullName} créé avec succès.`
    )();
    setNewUser({ email: '', password: '', fullName: '', role: 'student' });
  };

  const handleBulkImport = async (e) => {
    e.preventDefault();
    if (!bulkCsv.trim()) return;
    try {
      const rows = bulkCsv
        .split('\n')
        .map((r) => r.trim())
        .filter(Boolean);

      const usersToCreate = rows.map((r) => {
        const [email, fullName, role, password] = r.split(',').map((c) => c.trim());
        return { email, fullName, role: role || 'student', password: password || 'ChangeMe123!' };
      });

      const res = await api('/admin/users/bulk', { method: 'POST', body: { users: usersToCreate } });
      setMsg({ type: 'success', text: `${res.createdCount || usersToCreate.length} utilisateurs provisionnés avec succès.` });
      setBulkCsv('');
      loadCore();
    } catch (err) {
      setMsg({ type: 'danger', text: `Erreur import en masse : ${err.message}` });
    }
  };

  const handleSaveRiskConfig = async (e) => {
    e.preventDefault();
    try {
      await api('/risk/config', {
        method: 'PUT',
        body: riskConfig,
      });
      setMsg({ type: 'success', text: 'Paramètres du moteur de risque mis à jour avec succès.' });
    } catch (err) {
      setMsg({ type: 'danger', text: `Erreur mise à jour règles de risque : ${err.message}` });
    }
  };

  const loadPv = async () => {
    if (!selectedSubjectId) return;
    try {
      const data = await api(`/grades/pv?subjectId=${selectedSubjectId}`);
      setPvData(data);
    } catch (e) {
      setMsg({ type: 'danger', text: `Erreur calcul PV : ${e.message}` });
    }
  };

  const loadTranscript = async () => {
    if (!selectedStudentId) return;
    try {
      const data = await api(`/grades/students/${selectedStudentId}/transcript`);
      setTranscriptData(data);
    } catch (e) {
      setMsg({ type: 'danger', text: `Erreur génération relevé : ${e.message}` });
    }
  };

  const handleReplayDlq = async (messageId) => {
    try {
      await api(`/admin/dlq/${messageId}/replay`, { method: 'POST' });
      setMsg({ type: 'success', text: 'Message AMQP renvoyé dans la file principale pour rejeu.' });
      loadSupervision();
    } catch (e) {
      setMsg({ type: 'danger', text: `Erreur rejeu DLQ : ${e.message}` });
    }
  };

  const teachers = users.filter((u) => u.role === 'teacher');
  const students = users.filter((u) => u.role === 'student');

  const filteredAudit = auditLogs.filter((l) => {
    if (!auditFilter) return true;
    const term = auditFilter.toLowerCase();
    return (
      l.action?.toLowerCase().includes(term) ||
      l.entity?.toLowerCase().includes(term) ||
      l.actor_id?.toLowerCase().includes(term)
    );
  });

  return (
    <>
      {msg && (
        <div className={`alert alert-${msg.type}`} role="status">
          <span>{msg.text}</span>
        </div>
      )}

      {/* Admin Academic Header */}
      <div className="card" style={{ marginBottom: '1.25rem', padding: '1rem 1.25rem' }}>
        <div className="flex-between">
          <div>
            <div style={{ fontSize: 'var(--text-lg)', fontWeight: 700, color: 'var(--text-primary)' }}>
              Direction des Études & Administration LMD
            </div>
            <p className="text-muted" style={{ margin: '0.2rem 0 0' }}>
              ISLAIB Béja — Paramétrage du cycle académique, des groupes, des risques et supervision de la plateforme.
            </p>
          </div>

          <div className="flex-row">
            <span className="badge badge-primary">
              {users.length} comptes actifs
            </span>
            <span className="badge badge-neutral">
              {subjects.length} cours
            </span>
          </div>
        </div>
      </div>

      {/* Shortened Navigation Tabs */}
      <nav className="nav-tabs" aria-label="Espaces administrateur">
        <button
          type="button"
          className={`nav-tab ${activeTab === 'academic' ? 'active' : ''}`}
          onClick={() => setActiveTab('academic')}
        >
          <BookOpenIcon size={16} aria-hidden="true" />
          <span>Structure</span>
        </button>

        <button
          type="button"
          className={`nav-tab ${activeTab === 'users' ? 'active' : ''}`}
          onClick={() => setActiveTab('users')}
        >
          <UserIcon size={16} aria-hidden="true" />
          <span>Utilisateurs</span>
          <span className="nav-tab-badge">{users.length}</span>
        </button>

        <button
          type="button"
          className={`nav-tab ${activeTab === 'risk' ? 'active' : ''}`}
          onClick={() => setActiveTab('risk')}
        >
          <ShieldIcon size={16} aria-hidden="true" />
          <span>Risques</span>
        </button>

        <button
          type="button"
          className={`nav-tab ${activeTab === 'transcripts' ? 'active' : ''}`}
          onClick={() => setActiveTab('transcripts')}
        >
          <GraduationCapIcon size={16} aria-hidden="true" />
          <span>PV & Relevés</span>
        </button>

        <button
          type="button"
          className={`nav-tab ${activeTab === 'audit' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('audit');
            api('/admin/audit-logs').then(setAuditLogs).catch(() => []);
          }}
        >
          <FileTextIcon size={16} aria-hidden="true" />
          <span>Audit</span>
          <span className="nav-tab-badge">{auditLogs.length}</span>
        </button>

        <button
          type="button"
          className={`nav-tab ${activeTab === 'supervision' ? 'active' : ''}`}
          onClick={() => setActiveTab('supervision')}
        >
          <ClockIcon size={16} aria-hidden="true" />
          <span>Supervision</span>
          {dlqData.count > 0 && (
            <span className="badge badge-rejected" style={{ marginLeft: '4px', fontSize: '0.72rem' }}>
              {dlqData.count} DLQ
            </span>
          )}
        </button>
      </nav>

      {/* ========================================================= */}
      {/* TAB 1: ACADEMIC HIERARCHY & LIFECYCLE                    */}
      {/* ========================================================= */}
      {activeTab === 'academic' && (
        <div style={{ display: 'grid', gap: '1.5rem' }}>
          {/* Academic Years & Rollover */}
          <section className="card">
            <h2>Années Universitaires & Clôture / Basculement (Rollover)</h2>
            <div className="table-responsive" style={{ marginBottom: '1.25rem' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Année Universitaire</th>
                    <th>Date de début</th>
                    <th>Date de clôture</th>
                    <th>Statut</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {academicYears.map((ay) => (
                    <tr key={ay.id}>
                      <td><strong>{ay.name}</strong></td>
                      <td>{ay.start_date ? new Date(ay.start_date).toLocaleDateString('fr-FR') : '—'}</td>
                      <td>{ay.end_date ? new Date(ay.end_date).toLocaleDateString('fr-FR') : '—'}</td>
                      <td>
                        <StatusPill
                          status={ay.is_active ? 'ON_TIME' : 'PENDING'}
                          text={ay.is_active ? 'Active' : 'Clôturée'}
                        />
                      </td>
                      <td>
                        {ay.is_active && (
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={RefreshCwIcon}
                            onClick={() => handleRollover(ay.id)}
                          >
                            Clôturer & Basculer (Rollover)
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid-2">
              <input
                placeholder="Nouvelle année (ex: 2027-2028)"
                value={newYear.name}
                onChange={(e) => setNewYear({ ...newYear, name: e.target.value })}
              />
              <Button
                variant="primary"
                onClick={executeAction(
                  () => api('/academic-years', { method: 'POST', body: newYear }),
                  'Année académique créée.'
                )}
              >
                Créer Année Académique
              </Button>
            </div>
          </section>

          {/* Semesters & Tracks */}
          <div className="grid-2">
            <section className="card">
              <h2>Semestres (S1 / S2)</h2>
              <div className="table-responsive">
                <table className="data-table" style={{ fontSize: '0.85rem' }}>
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Intitulé</th>
                    </tr>
                  </thead>
                  <tbody>
                    {semesters.map((s) => (
                      <tr key={s.id}>
                        <td><strong>{s.code}</strong></td>
                        <td>{s.name}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="card">
              <h2>Filières & Spécialités (Tracks)</h2>
              <div className="table-responsive">
                <table className="data-table" style={{ fontSize: '0.85rem' }}>
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Filière</th>
                      <th>Département</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tracks.map((t) => (
                      <tr key={t.id}>
                        <td><strong>{t.code}</strong></td>
                        <td>{t.name}</td>
                        <td>{t.department}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* Groups & Subject Assignments */}
          <section className="card">
            <h2>Groupes de TD/TP & Affectation Enseignant-Matière</h2>
            <div className="grid-2">
              <div>
                <h3>Nouveau Groupe</h3>
                <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
                  <input
                    placeholder="ex: L3 DSI Groupe 3"
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    style={{ flex: 1 }}
                  />
                  <Button
                    variant="primary"
                    onClick={executeAction(
                      () => api('/groups', { method: 'POST', body: { name: groupName } }),
                      'Groupe créé avec succès.'
                    )}
                  >
                    Créer
                  </Button>
                </div>

                <h3>Affecter un Étudiant à un Groupe</h3>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <select
                    value={memberAssign.groupId}
                    onChange={(e) => setMemberAssign({ ...memberAssign, groupId: e.target.value })}
                    style={{ flex: 1 }}
                    aria-label="Groupe"
                  >
                    <option value="">Sélectionner groupe…</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                  </select>
                  <select
                    value={memberAssign.studentId}
                    onChange={(e) => setMemberAssign({ ...memberAssign, studentId: e.target.value })}
                    style={{ flex: 1 }}
                    aria-label="Étudiant"
                  >
                    <option value="">Sélectionner étudiant…</option>
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>{s.full_name || s.fullName} ({s.email})</option>
                    ))}
                  </select>
                  <Button
                    variant="secondary"
                    onClick={executeAction(
                      () => api(`/groups/${memberAssign.groupId}/members`, { method: 'POST', body: { studentId: memberAssign.studentId } }),
                      'Étudiant affecté au groupe.'
                    )}
                  >
                    Affecter
                  </Button>
                </div>
              </div>

              <div>
                <h3>Créer une Matière & Enseignant Référent</h3>
                <div style={{ display: 'grid', gap: '0.5rem', marginBottom: '1rem' }}>
                  <input
                    placeholder="Intitulé matière (ex: Architecture Microservices)"
                    value={newSubj.name}
                    onChange={(e) => setNewSubj({ ...newSubj, name: e.target.value })}
                  />
                  <select
                    value={newSubj.teacherId}
                    onChange={(e) => setNewSubj({ ...newSubj, teacherId: e.target.value })}
                    aria-label="Enseignant responsable"
                  >
                    <option value="">Sélectionner enseignant responsable…</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>{t.full_name || t.fullName} ({t.email})</option>
                    ))}
                  </select>
                  <Button
                    variant="primary"
                    onClick={executeAction(
                      () => api('/subjects', { method: 'POST', body: newSubj }),
                      'Matière enregistrée avec enseignant affecté.'
                    )}
                  >
                    Enregistrer la Matière
                  </Button>
                </div>

                <h3>Inscrire un Groupe à une Matière (Roster)</h3>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <select
                    value={linkGroup.subjectId}
                    onChange={(e) => setLinkGroup({ ...linkGroup, subjectId: e.target.value })}
                    style={{ flex: 1 }}
                    aria-label="Matière"
                  >
                    <option value="">Sélectionner matière…</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                  <select
                    value={linkGroup.groupId}
                    onChange={(e) => setLinkGroup({ ...linkGroup, groupId: e.target.value })}
                    style={{ flex: 1 }}
                    aria-label="Groupe à inscrire"
                  >
                    <option value="">Sélectionner groupe…</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                  </select>
                  <Button
                    variant="secondary"
                    onClick={executeAction(
                      () => api(`/subjects/${linkGroup.subjectId}/groups`, { method: 'POST', body: { groupId: linkGroup.groupId } }),
                      'Groupe rattaché à la matière.'
                    )}
                  >
                    Rattacher
                  </Button>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 2: BULK USER PROVISIONING                            */}
      {/* ========================================================= */}
      {activeTab === 'users' && (
        <div style={{ display: 'grid', gap: '1.5rem' }}>
          <section className="card">
            <h2>Créer un Compte Individuel</h2>
            <form onSubmit={handleCreateUser} className="grid-2">
              <input
                type="text"
                placeholder="Nom complet (ex: Dr. Sami Ben Ali)"
                value={newUser.fullName}
                onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })}
                required
              />
              <input
                type="email"
                placeholder="Email institutionnel"
                value={newUser.email}
                onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                required
              />
              <input
                type="password"
                placeholder="Mot de passe initial"
                value={newUser.password}
                onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                required
              />
              <select
                value={newUser.role}
                onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                aria-label="Rôle utilisateur"
              >
                <option value="student">Étudiant (Student)</option>
                <option value="teacher">Enseignant (Teacher)</option>
                <option value="admin">Administrateur (Admin)</option>
              </select>
              <div style={{ gridColumn: '1 / -1' }}>
                <Button type="submit" variant="primary">
                  Créer l'utilisateur
                </Button>
              </div>
            </form>
          </section>

          <section className="card">
            <div className="flex-between" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1rem' }}>
              <div>
                <h2 style={{ border: 'none', margin: 0, padding: 0 }}>Importation en Masse (CSV)</h2>
                <p className="text-muted" style={{ margin: '0.2rem 0 0' }}>
                  Format requis : <code>email, nom complet, role (student|teacher|admin), mot de passe</code>
                </p>
              </div>
            </div>

            <form onSubmit={handleBulkImport} style={{ display: 'grid', gap: '0.75rem' }}>
              <textarea
                rows={6}
                placeholder={"etudiant1@islaib.tn, Mohamed Ben Salem, student, Secret123!\nprof1@islaib.tn, Dr. Nadia Trabelsi, teacher, Secret123!"}
                value={bulkCsv}
                onChange={(e) => setBulkCsv(e.target.value)}
                style={{ fontFamily: 'monospace', fontSize: '0.85rem' }}
                required
              />
              <Button type="submit" variant="primary" icon={UploadIcon} style={{ justifySelf: 'start' }}>
                Importer la liste d'utilisateurs
              </Button>
            </form>
          </section>

          <section className="card">
            <h2>Répertoire des Utilisateurs Actifs ({users.length})</h2>
            <div className="table-responsive" style={{ maxHeight: '400px', overflowY: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Nom Complet</th>
                    <th>Email</th>
                    <th>Rôle</th>
                    <th>Date de Création</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td><strong>{u.full_name || u.fullName}</strong></td>
                      <td>{u.email}</td>
                      <td>
                        <span className={`badge ${u.role === 'admin' ? 'badge-rejected' : u.role === 'teacher' ? 'badge-approved' : 'badge-primary'}`}>
                          {u.role === 'admin' ? 'Administrateur' : u.role === 'teacher' ? 'Enseignant' : 'Étudiant'}
                        </span>
                      </td>
                      <td style={{ fontVariantNumeric: 'tabular-nums' }}>
                        {u.created_at ? new Date(u.created_at).toLocaleDateString('fr-FR') : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 3: RISK ENGINE RULES CONFIGURATION                   */}
      {/* ========================================================= */}
      {activeTab === 'risk' && (
        <section className="card">
          <div className="flex-between" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
            <div>
              <h2 style={{ border: 'none', margin: 0, padding: 0 }}>Règles et Pondérations du Moteur de Risque (Python)</h2>
              <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
                Ajustez les seuils réglementaires d'élimination et les poids d'assiduité / notes pour le diagnostic automatique.
              </p>
            </div>
            <StatusPill status="NORMAL" text="Moteur Actif (FastAPI)" />
          </div>

          <form onSubmit={handleSaveRiskConfig} style={{ display: 'grid', gap: '1.25rem', maxWidth: '640px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                Nombre maximal d'absences non-excusées avant élimination officielle
              </label>
              <input
                type="number"
                min="1"
                max="10"
                value={riskConfig.max_unexcused_absences}
                onChange={(e) => setRiskConfig({ ...riskConfig, max_unexcused_absences: Number(e.target.value) })}
                style={{ width: '100%' }}
                required
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                Note seuil minimale de validation (/20)
              </label>
              <input
                type="number"
                min="5"
                max="15"
                step="0.5"
                value={riskConfig.passing_grade_threshold}
                onChange={(e) => setRiskConfig({ ...riskConfig, passing_grade_threshold: Number(e.target.value) })}
                style={{ width: '100%' }}
                required
              />
            </div>

            <div className="grid-2">
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                  Poids de l'Assiduité dans le Score (0.0 - 1.0)
                </label>
                <input
                  type="number"
                  min="0"
                  max="1"
                  step="0.05"
                  value={riskConfig.absence_weight}
                  onChange={(e) => setRiskConfig({ ...riskConfig, absence_weight: Number(e.target.value) })}
                  style={{ width: '100%' }}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                  Poids des Notes dans le Score (0.0 - 1.0)
                </label>
                <input
                  type="number"
                  min="0"
                  max="1"
                  step="0.05"
                  value={riskConfig.grade_weight}
                  onChange={(e) => setRiskConfig({ ...riskConfig, grade_weight: Number(e.target.value) })}
                  style={{ width: '100%' }}
                  required
                />
              </div>
            </div>

            <Button type="submit" variant="primary" style={{ justifySelf: 'start' }}>
              Sauvegarder les règles de risque
            </Button>
          </form>
        </section>
      )}

      {/* ========================================================= */}
      {/* TAB 4: TRANSCRIPTS & OFFICIAL PV DELIBERATION            */}
      {/* ========================================================= */}
      {activeTab === 'transcripts' && (
        <div style={{ display: 'grid', gap: '1.5rem' }}>
          {/* Section A: PV de Jury Officiel */}
          <section className="card">
            <div className="flex-between" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
              <div>
                <h2 style={{ border: 'none', margin: 0, padding: 0 }}>Feuille de Délibération & PV de Jury</h2>
                <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
                  Consultez les résultats consolidés avec calcul automatique MAX(Principale, Rattrapage).
                </p>
              </div>

              <div className="flex-row">
                <select
                  value={selectedSubjectId}
                  onChange={(e) => setSelectedSubjectId(e.target.value)}
                  style={{ minWidth: '220px' }}
                  aria-label="Matière pour PV"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <Button variant="primary" onClick={loadPv}>
                  Calculer PV
                </Button>
              </div>
            </div>

            {pvData ? (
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
                      <th>Décision Jury</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pvData.students?.map((st) => (
                      <tr key={st.id}>
                        <td><strong>{st.fullName}</strong></td>
                        <td>{st.tpGrade !== null ? `${Number(st.tpGrade).toFixed(1)}` : '—'}</td>
                        <td>{st.dsGrade !== null ? `${Number(st.dsGrade).toFixed(1)}` : '—'}</td>
                        <td>{st.examMain !== null ? `${Number(st.examMain).toFixed(1)}` : '—'}</td>
                        <td>{st.averageMain !== null ? `${Number(st.averageMain).toFixed(2)}` : '—'}</td>
                        <td>{st.examRetake !== null ? `${Number(st.examRetake).toFixed(1)}` : '—'}</td>
                        <td>
                          <span
                            className={`badge ${st.finalAverage >= 10 ? 'badge-ontime' : 'badge-rejected'}`}
                            style={{ fontWeight: 700 }}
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
            ) : (
              <EmptyState
                icon={GraduationCapIcon}
                title="Aucun PV calculé"
                description="Sélectionnez une matière ci-dessus et cliquez sur 'Calculer PV'."
              />
            )}
          </section>

          {/* Section B: Individual Student Academic Transcript */}
          <section className="card">
            <div className="flex-between" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
              <div>
                <h2 style={{ border: 'none', margin: 0, padding: 0 }}>Générateur de Relevé de Notes Individuel</h2>
                <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
                  Édition du relevé officiel avec calcul de la moyenne générale et mention LMD.
                </p>
              </div>

              <div className="flex-row">
                <select
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  style={{ minWidth: '220px' }}
                  aria-label="Étudiant pour relevé"
                >
                  <option value="">Sélectionner un étudiant…</option>
                  {students.map((st) => (
                    <option key={st.id} value={st.id}>{st.full_name || st.fullName} ({st.email})</option>
                  ))}
                </select>
                <Button variant="secondary" onClick={loadTranscript} disabled={!selectedStudentId}>
                  Afficher Relevé
                </Button>
              </div>
            </div>

            {transcriptData && (
              <div style={{ background: 'var(--bg-card)', padding: '1.5rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
                <div className="flex-between" style={{ borderBottom: '2px solid var(--primary)', paddingBottom: '0.75rem', marginBottom: '1rem' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.1rem' }}>RELEVÉ DE NOTES OFFICIEL</h3>
                    <div className="text-muted" style={{ fontSize: '0.85rem' }}>Institut Supérieur des Langues Appliquées et Informatique de Béja</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: 700 }}>{transcriptData.student?.fullName}</div>
                    <div className="text-muted" style={{ fontSize: '0.85rem' }}>{transcriptData.student?.email}</div>
                  </div>
                </div>

                <div className="table-responsive">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Matière</th>
                        <th>Coefficient</th>
                        <th>Note Finale (/20)</th>
                        <th>Résultat</th>
                      </tr>
                    </thead>
                    <tbody>
                      {transcriptData.courses?.map((c) => (
                        <tr key={c.subjectId}>
                          <td><strong>{c.subjectName}</strong></td>
                          <td>{c.coefficient || 1.0}</td>
                          <td><strong>{Number(c.finalGrade).toFixed(2)} / 20</strong></td>
                          <td>
                            <StatusPill
                              status={c.finalGrade >= 10 ? 'ON_TIME' : 'LATE'}
                              text={c.finalGrade >= 10 ? 'Validé' : 'Ajourné'}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex-between" style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--border-color)' }}>
                  <div>
                    <strong>Moyenne Générale : </strong>
                    <span style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--primary)', fontVariantNumeric: 'tabular-nums' }}>
                      {Number(transcriptData.overallAverage).toFixed(2)} / 20
                    </span>
                    <span style={{ marginLeft: '1rem' }}>
                      Mention : <strong>{transcriptData.mention || 'Passable'}</strong>
                    </span>
                  </div>
                  <Button variant="secondary" icon={FileTextIcon} onClick={() => window.print()}>
                    Imprimer Relevé
                  </Button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 5: IMMUTABLE AUDIT LOGS                              */}
      {/* ========================================================= */}
      {activeTab === 'audit' && (
        <section className="card">
          <div className="flex-between" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem', marginBottom: '1.25rem' }}>
            <div>
              <h2 style={{ border: 'none', margin: 0, padding: 0 }}>Journal d'Audit Immuable (Traçabilité Cryptographique)</h2>
              <p className="text-muted" style={{ margin: '0.25rem 0 0' }}>
                Enregistrement inaltérable de toutes les mutations sensibles (modifications de notes, dérogations de présence, ajustements de seuils).
              </p>
            </div>

            <input
              placeholder="Filtrer par action ou entité..."
              value={auditFilter}
              onChange={(e) => setAuditFilter(e.target.value)}
              style={{ maxWidth: '260px' }}
              aria-label="Filtrer le journal d'audit"
            />
          </div>

          <div className="table-responsive" style={{ maxHeight: '500px', overflowY: 'auto' }}>
            <table className="data-table" style={{ fontSize: '0.8rem' }}>
              <thead>
                <tr>
                  <th>Horodatage</th>
                  <th>Acteur (Rôle)</th>
                  <th>Action</th>
                  <th>Entité</th>
                  <th>Ancienne Valeur</th>
                  <th>Nouvelle Valeur</th>
                  <th>Adresse IP</th>
                </tr>
              </thead>
              <tbody>
                {filteredAudit.map((log) => (
                  <tr key={log.id}>
                    <td style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {new Date(log.timestamp).toLocaleString('fr-FR')}
                    </td>
                    <td>
                      <strong>{log.actor_id?.slice(0, 8)}…</strong> ({log.role})
                    </td>
                    <td>
                      <span className="badge badge-primary">{log.action}</span>
                    </td>
                    <td>{log.entity} #{log.entity_id?.slice(0, 8)}</td>
                    <td style={{ maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {log.old_value || '—'}
                    </td>
                    <td style={{ maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      <strong>{log.new_value || '—'}</strong>
                    </td>
                    <td><code>{log.ip || '127.0.0.1'}</code></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* ========================================================= */}
      {/* TAB 6: SUPERVISION TECHNIQUE & SERVICE HEALTH GRID       */}
      {/* ========================================================= */}
      {activeTab === 'supervision' && (
        <ServiceHealthGrid
          healthData={healthData}
          queuesData={queuesData}
          outboxData={outboxData}
          dlqData={dlqData}
          loading={loadingSupervision}
          onRefresh={loadSupervision}
          onReplayDlq={handleReplayDlq}
        />
      )}
    </>
  );
}
