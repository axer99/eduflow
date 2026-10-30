import { useEffect, useState } from 'react';
import { api } from '../api.js';

export default function Admin() {
  const [msg, setMsg] = useState(''); const [users, setUsers] = useState([]); const [groups, setGroups] = useState([]); const [subjects, setSubjects] = useState([]);
  const [u, setU] = useState({ email: '', password: '', fullName: '', role: 'student' });
  const [name, setName] = useState(''); const [sub, setSub] = useState({ name: '', teacherId: '' });
  const [link, setLink] = useState({ subjectId: '', groupId: '' }); const [member, setMember] = useState({ groupId: '', studentId: '' });
  const load = () => { api('/auth/users').then(setUsers); api('/groups').then(setGroups); api('/subjects').then(setSubjects); };
  useEffect(load, []);
  const run = (fn) => async () => { try { await fn(); setMsg('OK'); load(); } catch (e) { setMsg(`Erreur : ${e.message}`); } };
  const students = users.filter((x) => x.role === 'student'); const teachers = users.filter((x) => x.role === 'teacher');
  return (<>
    {msg && <section><strong>{msg}</strong></section>}
    <section><h2>Créer un utilisateur</h2>
      <input placeholder="E-mail" onChange={(e) => setU({ ...u, email: e.target.value })} /><input placeholder="Nom complet" onChange={(e) => setU({ ...u, fullName: e.target.value })} />
      <input placeholder="Mot de passe (8+)" type="password" onChange={(e) => setU({ ...u, password: e.target.value })} />
      <select onChange={(e) => setU({ ...u, role: e.target.value })}><option>student</option><option>teacher</option><option>admin</option></select>
      <button onClick={run(() => api('/auth/users', { method: 'POST', body: u }))}>Créer</button></section>
    <section><h2>Groupes</h2>
      <input placeholder="Nom du groupe" value={name} onChange={(e) => setName(e.target.value)} /><button onClick={run(() => api('/groups', { method: 'POST', body: { name } }))}>Créer</button><br />
      <select onChange={(e) => setMember({ ...member, groupId: e.target.value })}><option value="">Groupe…</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
      <select onChange={(e) => setMember({ ...member, studentId: e.target.value })}><option value="">Étudiant…</option>{students.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select>
      <button onClick={run(() => api(`/groups/${member.groupId}/members`, { method: 'POST', body: { studentIds: [member.studentId] } }))}>Ajouter</button></section>
    <section><h2>Matières</h2>
      <input placeholder="Nom de la matière" onChange={(e) => setSub({ ...sub, name: e.target.value })} />
      <select onChange={(e) => setSub({ ...sub, teacherId: e.target.value })}><option value="">Enseignant…</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select>
      <button onClick={run(() => api('/subjects', { method: 'POST', body: sub }))}>Créer</button><br />
      <select onChange={(e) => setLink({ ...link, subjectId: e.target.value })}><option value="">Matière…</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      <select onChange={(e) => setLink({ ...link, groupId: e.target.value })}><option value="">Groupe…</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
      <button onClick={run(() => api(`/subjects/${link.subjectId}/groups`, { method: 'POST', body: { groupId: link.groupId } }))}>Lier au groupe</button></section>
    <section><h2>Supervision</h2><p className="muted">TODO(antigravity): état des services (/health/all), taille des files RabbitMQ, file morte edu.dead, risque par groupe.</p></section>
  </>);
}
