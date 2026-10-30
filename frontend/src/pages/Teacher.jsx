import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { api, uploadFile } from '../api.js';

export default function Teacher() {
  const [subjects, setSubjects] = useState([]); const [subjectId, setSubjectId] = useState('');
  const [resources, setResources] = useState([]); const [form, setForm] = useState({ kind: 'tp', title: '', deadline: '' });
  const [session, setSession] = useState(null); const [qr, setQr] = useState(null); const [msg, setMsg] = useState('');
  const [view, setView] = useState(null);
  useEffect(() => { api('/subjects').then((s) => { setSubjects(s); setSubjectId(s[0]?.id || ''); }); }, []);
  useEffect(() => { if (subjectId) api(`/resources?subjectId=${subjectId}`).then(setResources); }, [subjectId, msg]);

  // The QR token lives 30 s in Redis: refresh it every 20 s while the session is open.
  useEffect(() => {
    if (!session) return undefined;
    const tick = () => api(`/attendance/sessions/${session.id}/qr`).then(setQr).catch(() => {});
    tick(); const t = setInterval(tick, 20000); return () => clearInterval(t);
  }, [session]);

  const publish = async (file) => {
    try {
      const up = await uploadFile('/resources/upload-url', file);
      await api('/resources', { method: 'POST', body: { subjectId, kind: form.kind, title: form.title, deadline: form.deadline ? new Date(form.deadline).toISOString() : undefined, ...up } });
      setMsg(`Publié : ${form.title}`);
    } catch (e) { setMsg(`Erreur : ${e.message}`); }
  };
  const openSession = async () => { try { setSession(await api('/attendance/sessions', { method: 'POST', body: { subjectId } })); } catch (e) { setMsg(`Erreur : ${e.message}`); } };
  const closeSession = async () => { const r = await api(`/attendance/sessions/${session.id}/close`, { method: 'POST' }); setMsg(`Séance clôturée : ${r.absent} absent(s).`); setSession(null); setQr(null); };
  const grade = async (submissionId) => {
    const value = Number(prompt('Note /20 ?')); if (Number.isNaN(value)) return;
    await api(`/grades/${submissionId}`, { method: 'PUT', body: { value, comment: prompt('Commentaire ?') || undefined } }); setMsg('Note publiée.');
  };
  return (<>
    {msg && <section><strong>{msg}</strong></section>}
    <section><h2>Matière</h2>
      <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
    </section>
    <section><h2>Publier un cours ou un TP</h2>
      <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}><option value="tp">TP</option><option value="course">Cours</option></select>
      <input placeholder="Titre" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
      {form.kind === 'tp' && <input type="datetime-local" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />}
      <input type="file" onChange={(e) => e.target.files[0] && publish(e.target.files[0])} />
    </section>
    <section><h2>Présence</h2>
      {!session ? <button onClick={openSession} disabled={!subjectId}>Ouvrir la séance</button> : (<>
        <button onClick={closeSession}>Clôturer la séance</button>
        {qr && <div><QRCodeSVG value={JSON.stringify({ sessionId: qr.sessionId, token: qr.token })} size={220} /><p className="muted">Expire dans {qr.expiresIn} s. sessionId : {qr.sessionId}</p></div>}</>)}
    </section>
    <section><h2>Rendus</h2>
      <table><tbody>{resources.filter((r) => r.kind === 'tp').map((r) => (
        <tr key={r.id}><td>{r.title}</td><td><button onClick={async () => setView(await api(`/submissions?resourceId=${r.id}`))}>Voir les rendus</button></td></tr>))}</tbody></table>
      {view && (<><h3>{view.resource.title}</h3>
        <ul>{view.submitted.map((s) => <li key={s.id}>{s.student_id.slice(0, 8)} — v{s.version} — {s.status} <button onClick={() => grade(s.id)}>Noter</button></li>)}</ul>
        <p className="muted">N’ont pas rendu : {view.missing.length}</p></>)}
    </section>
  </>);
}
