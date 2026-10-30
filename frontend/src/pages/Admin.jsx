import { useEffect, useState } from 'react';
import { api } from '../api.js';

export default function Admin() {
  const [msg, setMsg] = useState(null); // { type: 'success'|'danger'|'info', text: '' }
  const [users, setUsers] = useState([]);
  const [groups, setGroups] = useState([]);
  const [subjects, setSubjects] = useState([]);

  // Forms
  const [newUser, setNewUser] = useState({ email: '', password: '', fullName: '', role: 'student' });
  const [groupName, setGroupName] = useState('');
  const [newSubj, setNewSubj] = useState({ name: '', teacherId: '' });
  const [linkGroup, setLinkGroup] = useState({ subjectId: '', groupId: '' });
  const [memberAssign, setMemberAssign] = useState({ groupId: '', studentId: '' });

  // System Supervision
  const [healthData, setHealthData] = useState(null);
  const [queuesData, setQueuesData] = useState([]);
  const [outboxData, setOutboxData] = useState([]);
  const [dlqData, setDlqData] = useState({ count: 0, messages: [] });
  const [loadingSupervision, setLoadingSupervision] = useState(false);

  const loadCore = () => {
    api('/auth/users').then(setUsers).catch(() => {});
    api('/groups').then(setGroups).catch(() => {});
    api('/subjects').then(setSubjects).catch(() => {});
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

  const handleReplayDlq = async (id) => {
    try {
      await api(`/admin/dlq/${id}/replay`, { method: 'POST' });
      setMsg({ type: 'success', text: `Message DLQ ${id.slice(0, 8)}… rejoué vers edu.events.` });
      loadSupervision();
    } catch (e) {
      setMsg({ type: 'danger', text: `Erreur de rejeu : ${e.message}` });
    }
  };

  const students = users.filter((x) => x.role === 'student');
  const teachers = users.filter((x) => x.role === 'teacher');

  return (
    <>
      {msg && (
        <div className={`alert alert-${msg.type}`}>
          <span>{msg.text}</span>
        </div>
      )}

      {/* 1. User Management */}
      <section className="card">
        <h2>Création d'Utilisateur</h2>
        <div className="grid-2">
          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>E-mail institutionnel</label>
            <input
              type="email"
              placeholder="ex: prof.nom@islaib.tn"
              value={newUser.email}
              onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
              style={{ width: '100%' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Nom complet</label>
            <input
              placeholder="ex: Dr. Ahmed Ben Salem"
              value={newUser.fullName}
              onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })}
              style={{ width: '100%' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Mot de passe initial (8+ caractères)</label>
            <input
              type="password"
              placeholder="••••••••"
              value={newUser.password}
              onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
              style={{ width: '100%' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Rôle</label>
            <select
              value={newUser.role}
              onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
              style={{ width: '100%' }}
            >
              <option value="student">Étudiant (Student)</option>
              <option value="teacher">Enseignant (Teacher)</option>
              <option value="admin">Administrateur (Admin)</option>
            </select>
          </div>
        </div>

        <div style={{ marginTop: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="text-muted">
            Total : {students.length} étudiant(s), {teachers.length} enseignant(s)
          </span>
          <button
            className="btn btn-primary"
            onClick={executeAction(
              () => api('/auth/users', { method: 'POST', body: newUser }),
              'Utilisateur créé avec succès.'
            )}
          >
            Créer le compte
          </button>
        </div>
      </section>

      {/* 2. Groups & Cohorts */}
      <section className="card">
        <h2>Groupes & Affectation des Étudiants</h2>
        <div className="grid-2">
          {/* Create Group */}
          <div>
            <h3>Nouveau Groupe</h3>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <input
                placeholder="ex: L3 DSI Groupe 1"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                style={{ flex: 1 }}
              />
              <button
                className="btn btn-primary"
                onClick={executeAction(
                  () => api('/groups', { method: 'POST', body: { name: groupName } }),
                  'Groupe créé avec succès.'
                )}
              >
                Créer
              </button>
            </div>
          </div>

          {/* Add member to group */}
          <div>
            <h3>Ajouter un étudiant au groupe</h3>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <select
                value={memberAssign.groupId}
                onChange={(e) => setMemberAssign({ ...memberAssign, groupId: e.target.value })}
                style={{ flex: 1, minWidth: '140px' }}
              >
                <option value="">Sélectionner groupe…</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>

              <select
                value={memberAssign.studentId}
                onChange={(e) => setMemberAssign({ ...memberAssign, studentId: e.target.value })}
                style={{ flex: 1, minWidth: '160px' }}
              >
                <option value="">Sélectionner étudiant…</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>{s.full_name} ({s.email})</option>
                ))}
              </select>

              <button
                className="btn btn-primary"
                disabled={!memberAssign.groupId || !memberAssign.studentId}
                onClick={executeAction(
                  () => api(`/groups/${memberAssign.groupId}/members`, {
                    method: 'POST',
                    body: { studentIds: [memberAssign.studentId] },
                  }),
                  'Étudiant inscrit au groupe avec succès.'
                )}
              >
                Ajouter
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Subjects & Linking */}
      <section className="card">
        <h2>Matières & Association aux Groupes</h2>
        <div className="grid-2">
          {/* Create Subject */}
          <div>
            <h3>Nouvelle Matière</h3>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <input
                placeholder="ex: Applications Réparties"
                value={newSubj.name}
                onChange={(e) => setNewSubj({ ...newSubj, name: e.target.value })}
                style={{ flex: 1, minWidth: '180px' }}
              />
              <select
                value={newSubj.teacherId}
                onChange={(e) => setNewSubj({ ...newSubj, teacherId: e.target.value })}
                style={{ flex: 1, minWidth: '160px' }}
              >
                <option value="">Enseignant responsable…</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>{t.full_name}</option>
                ))}
              </select>
              <button
                className="btn btn-primary"
                disabled={!newSubj.name || !newSubj.teacherId}
                onClick={executeAction(
                  () => api('/subjects', { method: 'POST', body: newSubj }),
                  'Matière créée et enseignant affecté.'
                )}
              >
                Créer
              </button>
            </div>
          </div>

          {/* Link Group to Subject */}
          <div>
            <h3>Lier une Matière à un Groupe</h3>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <select
                value={linkGroup.subjectId}
                onChange={(e) => setLinkGroup({ ...linkGroup, subjectId: e.target.value })}
                style={{ flex: 1, minWidth: '140px' }}
              >
                <option value="">Sélectionner matière…</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>

              <select
                value={linkGroup.groupId}
                onChange={(e) => setLinkGroup({ ...linkGroup, groupId: e.target.value })}
                style={{ flex: 1, minWidth: '140px' }}
              >
                <option value="">Sélectionner groupe…</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>

              <button
                className="btn btn-primary"
                disabled={!linkGroup.subjectId || !linkGroup.groupId}
                onClick={executeAction(
                  () => api(`/subjects/${linkGroup.subjectId}/groups`, {
                    method: 'POST',
                    body: { groupId: linkGroup.groupId },
                  }),
                  'Groupe lié à la matière (propagation roster.updated effectuée).'
                )}
              >
                Lier
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Distributed Architecture Supervision */}
      <section className="card">
        <h2>
          <span>Supervision de l'Architecture Répartie</span>
          <button
            className="btn btn-secondary"
            onClick={loadSupervision}
            disabled={loadingSupervision}
            style={{ fontSize: '0.8rem', padding: '0.3rem 0.6rem', minHeight: '32px' }}
          >
            {loadingSupervision ? 'Actualisation…' : 'Rafraîchir'}
          </button>
        </h2>

        {/* 4.1 Service Health Matrix */}
        <h3>État des Microservices (/health/all)</h3>
        {healthData?.services ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '0.75rem', marginBottom: '1.5rem' }}>
            {Object.entries(healthData.services).map(([url, status]) => {
              const name = url.replace('http://', '').split(':')[0];
              const isOk = status === 'ok';
              return (
                <div
                  key={url}
                  style={{
                    background: isOk ? 'var(--status-ontime-bg)' : 'var(--status-absent-bg)',
                    border: `1px solid ${isOk ? 'var(--status-ontime-border)' : 'var(--status-absent-border)'}`,
                    borderRadius: 'var(--radius-sm)',
                    padding: '0.65rem 0.85rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>{name}</span>
                  <span className={`badge ${isOk ? 'badge-ontime' : 'badge-absent'}`}>
                    {status}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-muted">Données de santé non disponibles.</p>
        )}

        {/* 4.2 Outbox Queues Monitor */}
        <h3>Transactional Outbox par Service (Phase 2 Resilience)</h3>
        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Service</th>
                <th>Statut</th>
                <th>Événements PENDING</th>
                <th>Événements SENT</th>
              </tr>
            </thead>
            <tbody>
              {outboxData.map((s) => {
                const pending = s.stats.find((x) => x.status === 'PENDING')?.count || 0;
                const sent = s.stats.find((x) => x.status === 'SENT')?.count || 0;
                return (
                  <tr key={s.service}>
                    <td style={{ fontWeight: 600 }}>{s.service}</td>
                    <td>
                      <span className={`badge ${s.status === 'ok' ? 'badge-ontime' : 'badge-absent'}`}>
                        {s.status}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${pending > 0 ? 'badge-late' : 'badge-ontime'}`}>
                        {pending} en attente
                      </span>
                    </td>
                    <td className="text-muted">{sent} publiés</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* 4.3 Dead-Letter Queue (DLQ) Inspector */}
        <div style={{ marginTop: '1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <h3 style={{ margin: 0 }}>File Morte DLQ (edu.dead)</h3>
            <span className={`badge ${dlqData.count > 0 ? 'badge-risk-high' : 'badge-ontime'}`}>
              {dlqData.count} message(s) en échec
            </span>
          </div>

          {dlqData.messages.length === 0 ? (
            <p className="text-muted" style={{ marginTop: '0.5rem' }}>
              Aucun message en échec. Les files RabbitMQ fonctionnent normalement.
            </p>
          ) : (
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Identifiant</th>
                    <th>Type d'Événement</th>
                    <th>Routage</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {dlqData.messages.map((m) => (
                    <tr key={m.id}>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>{m.id}</td>
                      <td><strong>{m.type}</strong></td>
                      <td>{m.routingKey}</td>
                      <td>
                        <button
                          className="btn btn-secondary"
                          style={{ padding: '0.3rem 0.6rem', fontSize: '0.8rem' }}
                          onClick={() => handleReplayDlq(m.id)}
                        >
                          Rejouer
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
