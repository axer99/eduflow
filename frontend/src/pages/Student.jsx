import { useEffect, useState } from 'react';
import { api, uploadFile } from '../api.js';

export default function Student() {
  const [subjects, setSubjects] = useState([]); const [resources, setResources] = useState([]);
  const [grades, setGrades] = useState(null); const [msg, setMsg] = useState('');
  const [scan, setScan] = useState({ sessionId: '', token: '' });
  const load = () => { api('/subjects').then(setSubjects); api('/resources').then(setResources); api('/grades/me').then(setGrades); };
  useEffect(load, []);

  const download = async (r) => { const { url } = await api(`/resources/${r.id}/download`); window.open(url, '_blank'); };
  const submitTp = async (r, file) => {
    try {
      const up = await uploadFile('/submissions/upload-url', file, { resourceId: r.id });
      const receipt = await api('/submissions', { method: 'POST', body: { resourceId: r.id, ...up } });
      setMsg(`Rendu reçu : version ${receipt.version}, ${receipt.status === 'LATE' ? 'en retard' : 'à temps'} (${new Date(receipt.submittedAt).toLocaleString()})`);
    } catch (e) { setMsg(`Erreur : ${e.message}`); }
  };
  const doScan = async () => {
    try { await api('/attendance/scan', { method: 'POST', body: scan }); setMsg('Présence enregistrée.'); }
    catch (e) { setMsg({ 410: 'QR expiré, rescannez.', 409: 'Présence déjà enregistrée.', 403: 'Vous n’êtes pas inscrit à cette matière.' }[e.status] || `Erreur : ${e.message}`); }
  };
  return (<>
    {msg && <section><strong>{msg}</strong></section>}
    <section><h2>Mes cours et TP</h2>
      <p className="muted">{subjects.map((s) => s.name).join(', ') || 'Aucune matière pour le moment.'}</p>
      <table><tbody>{resources.map((r) => (
        <tr key={r.id}><td>{r.kind === 'tp' ? 'TP' : 'Cours'}</td><td>{r.title}</td><td>{r.deadline ? new Date(r.deadline).toLocaleString() : ''}</td>
          <td><button onClick={() => download(r)}>Télécharger</button>
            {r.kind === 'tp' && <input type="file" onChange={(e) => e.target.files[0] && submitTp(r, e.target.files[0])} />}</td></tr>))}</tbody></table>
    </section>
    <section><h2>Présence</h2>
      <p className="muted">TODO(antigravity): remplacer la saisie manuelle par un scan caméra (html5-qrcode). Le QR encode : sessionId + token.</p>
      <input placeholder="sessionId" value={scan.sessionId} onChange={(e) => setScan({ ...scan, sessionId: e.target.value })} />
      <input placeholder="token" value={scan.token} onChange={(e) => setScan({ ...scan, token: e.target.value })} />
      <button onClick={doScan}>Valider ma présence</button>
    </section>
    <section><h2>Mes notes</h2>
      {grades && <p>Moyenne : {grades.average?.toFixed(2) ?? '—'} / 20</p>}
      <ul>{grades?.grades.map((g) => <li key={g.submission_id}>{g.value}/20 — {g.comment}</li>)}</ul></section>
  </>);
}
