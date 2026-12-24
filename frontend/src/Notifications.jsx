import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { api, getSession } from './api.js';

export default function Notifications() {
  const [items, setItems] = useState([]);
  const [toast, setToast] = useState(null);
  useEffect(() => {
    api('/notifications').then(setItems).catch(() => {});
    const s = getSession();
    const socket = io({ auth: { token: s.token } });
    socket.on('notification', (n) => { setItems((x) => [n, ...x]); setToast(n); setTimeout(() => setToast(null), 4000); });
    return () => socket.disconnect();
  }, []);
  return (
    <section className="card">
      <h2>Notifications ({items.filter((n) => !n.read_at).length} non lues)</h2>
      {items.length === 0 && <p className="muted">Aucune notification pour le moment.</p>}
      <ul>{items.slice(0, 8).map((n) => <li key={n.id}><strong>{n.title}</strong> — {n.body}</li>)}</ul>
      {toast && <div className="toast">{toast.title}</div>}
    </section>
  );
}
