import { useState } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { api, getSession, setSession } from './api.js';
import Notifications from './Notifications.jsx';
import Student from './pages/Student.jsx';
import Teacher from './pages/Teacher.jsx';
import Admin from './pages/Admin.jsx';

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const nav = useNavigate();

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    setLoading(true);
    try {
      const r = await api('/auth/login', { method: 'POST', body: { email, password } });
      setSession(r);
      nav('/');
    } catch {
      setErr('E-mail ou mot de passe incorrect.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}>
      <div className="card" style={{ width: '100%', maxWidth: '400px', padding: '2rem' }}>
        <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
          <div style={{ display: 'inline-block', background: 'var(--primary-tint)', color: 'var(--primary)', padding: '0.35rem 0.75rem', borderRadius: '4px', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.5rem' }}>
            ISLAIB Béja
          </div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, margin: '0 0 0.25rem' }}>EduFlow</h1>
          <p className="text-muted" style={{ margin: 0 }}>Plateforme Pédagogique Répartie</p>
        </div>

        {err && <div className="alert alert-danger">{err}</div>}

        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Adresse e-mail</label>
            <input
              type="email"
              required
              autoFocus
              placeholder="ex: nom@eduflow.local"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={{ width: '100%' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Mot de passe</label>
            <input
              type="password"
              required
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{ width: '100%' }}
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={loading} style={{ width: '100%', marginTop: '0.5rem' }}>
            {loading ? 'Connexion en cours…' : 'Se connecter'}
          </button>
        </form>
      </div>
    </div>
  );
}

const HOME = { student: Student, teacher: Teacher, admin: Admin };

function Home() {
  const s = getSession();
  const nav = useNavigate();
  const [showNotifs, setShowNotifs] = useState(false);

  if (!s) return <Navigate to="/login" replace />;
  const Page = HOME[s.user.role];

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <header className="app-header">
        <div className="brand">
          <span className="crest">ISLAIB</span>
          <span>EduFlow</span>
        </div>

        <div className="user-nav">
          <div className="user-info">
            <span>{s.user.fullName}</span>
            <span className="role-pill">{s.user.role}</span>
          </div>

          <button
            className="btn btn-secondary"
            style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem', minHeight: '32px' }}
            onClick={() => setShowNotifs(!showNotifs)}
          >
            Notifications
          </button>

          <button
            className="btn btn-secondary"
            style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem', minHeight: '32px' }}
            onClick={() => { setSession(null); nav('/login'); }}
          >
            Déconnexion
          </button>
        </div>
      </header>

      <main className="container">
        {showNotifs && <Notifications />}
        <Page />
      </main>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="*" element={<Home />} />
    </Routes>
  );
}
