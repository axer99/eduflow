import { useState, useEffect } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { api, getSession, setSession } from './api.js';
import Notifications from './Notifications.jsx';
import Student from './pages/Student.jsx';
import Teacher from './pages/Teacher.jsx';
import Admin from './pages/Admin.jsx';
import {
  SunIcon,
  MoonIcon,
  BellIcon,
  ShieldIcon,
  LogOutIcon,
  GraduationCapIcon,
} from './components/Icons.jsx';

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
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem', background: 'var(--bg-canvas)' }}>
      <div className="card" style={{ width: '100%', maxWidth: '420px', padding: '2.5rem 2rem' }}>
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', background: 'var(--primary-tint)', color: 'var(--primary)', border: '1px solid var(--primary-border)', padding: '0.35rem 0.75rem', borderRadius: 'var(--radius-sm)', fontSize: '0.78rem', fontWeight: 700, marginBottom: '1rem' }}>
            <GraduationCapIcon size={16} />
            ISLAIB Béja — Université de Jendouba
          </div>
          <h1 style={{ fontSize: '1.65rem', fontWeight: 700, margin: '0 0 0.35rem', color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>EduFlow</h1>
          <p className="text-muted" style={{ margin: 0, fontSize: '0.9rem' }}>Système Pédagogique Universitaire LMD</p>
        </div>

        {err && <div className="alert alert-danger">{err}</div>}

        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.4rem', color: 'var(--text-secondary)' }}>Adresse e-mail institutionnelle</label>
            <input
              type="email"
              required
              autoFocus
              autoComplete="username"
              placeholder="ex: nom@eduflow.local"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={{ width: '100%' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.4rem', color: 'var(--text-secondary)' }}>Mot de passe</label>
            <input
              type="password"
              required
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{ width: '100%' }}
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={loading} style={{ width: '100%', marginTop: '0.5rem', minHeight: '42px' }}>
            {loading ? 'Connexion en cours…' : 'Se connecter'}
          </button>
        </form>
      </div>
    </div>
  );
}

const HOME = { student: Student, teacher: Teacher, admin: Admin };

function getInitials(name = '') {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase() || 'U';
}

function Home() {
  const s = getSession();
  const nav = useNavigate();
  const [showNotifs, setShowNotifs] = useState(false);
  const [showSecurityModal, setShowSecurityModal] = useState(false);

  // Theme (Dark / Light)
  const [theme, setTheme] = useState(() => localStorage.getItem('eduflow.theme') || 'light');
  // Language (FR / EN / AR)
  const [lang, setLang] = useState(() => localStorage.getItem('eduflow.lang') || 'fr');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('eduflow.theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    document.documentElement.setAttribute('lang', lang);
    localStorage.setItem('eduflow.lang', lang);
  }, [lang]);

  // Password change state
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [pwStatus, setPwStatus] = useState(null);

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPwStatus(null);
    try {
      await api('/auth/password', { method: 'PUT', body: pwForm });
      setPwStatus({ type: 'success', text: 'Mot de passe mis à jour avec succès.' });
      setPwForm({ currentPassword: '', newPassword: '' });
    } catch (err) {
      setPwStatus({ type: 'danger', text: `Erreur : ${err.message}` });
    }
  };

  if (!s) return <Navigate to="/login" replace />;
  const Page = HOME[s.user.role];

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--bg-canvas)' }}>
      <header className="app-header">
        <div className="brand">
          <span className="crest">ISLAIB</span>
          <div className="brand-title">
            <span className="brand-name">EduFlow</span>
            <span className="brand-sub">Université de Jendouba</span>
          </div>
        </div>

        <div className="user-nav">
          {/* Language Switcher */}
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            style={{ padding: '0.3rem 0.5rem', fontSize: '0.8rem', minHeight: '34px' }}
            aria-label="Langue de l'interface"
          >
            <option value="fr">Français</option>
            <option value="en">English</option>
            <option value="ar">العربية (RTL)</option>
          </select>

          {/* Theme Toggle Button */}
          <button
            className="btn btn-ghost"
            title="Basculer Mode Sombre / Clair"
            style={{ padding: '0.4rem', minHeight: '34px', width: '34px' }}
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label="Basculer le thème"
          >
            {theme === 'dark' ? <SunIcon size={18} /> : <MoonIcon size={18} />}
          </button>

          {/* Notification Button */}
          <button
            className="btn btn-ghost"
            title="Notifications"
            style={{ padding: '0.4rem', minHeight: '34px', width: '34px', position: 'relative' }}
            onClick={() => setShowNotifs(!showNotifs)}
            aria-label="Notifications"
          >
            <BellIcon size={18} />
          </button>

          {/* User Profile Badge */}
          <div className="user-badge">
            <div className="user-avatar">{getInitials(s.user.fullName)}</div>
            <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{s.user.fullName}</span>
            <span className="role-pill">
              {s.user.role === 'student' ? 'Étudiant' : s.user.role === 'teacher' ? 'Enseignant' : 'Administrateur'}
            </span>
          </div>

          {/* Security Modal Button */}
          <button
            className="btn btn-ghost"
            title="Paramètres de sécurité"
            style={{ padding: '0.4rem', minHeight: '34px', width: '34px' }}
            onClick={() => setShowSecurityModal(true)}
            aria-label="Sécurité et mot de passe"
          >
            <ShieldIcon size={18} />
          </button>

          {/* Logout Button */}
          <button
            className="btn btn-ghost"
            title="Déconnexion"
            style={{ padding: '0.4rem', minHeight: '34px', width: '34px' }}
            onClick={() => { setSession(null); nav('/login'); }}
            aria-label="Déconnexion"
          >
            <LogOutIcon size={18} />
          </button>
        </div>
      </header>

      {/* Security & Password Change Modal */}
      {showSecurityModal && (
        <div className="modal-overlay" onClick={() => setShowSecurityModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.15rem' }}>Sécurité & Mot de Passe</h3>
              <button className="btn btn-ghost" style={{ padding: '0.2rem 0.5rem', minHeight: 'auto' }} onClick={() => setShowSecurityModal(false)}>✕</button>
            </div>

            {pwStatus && <div className={`alert alert-${pwStatus.type}`} style={{ marginBottom: '1rem' }}>{pwStatus.text}</div>}

            <form onSubmit={handlePasswordChange} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Mot de passe actuel</label>
                <input
                  type="password"
                  required
                  value={pwForm.currentPassword}
                  onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>Nouveau mot de passe (min 8 caractères)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={pwForm.newPassword}
                  onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowSecurityModal(false)}>Fermer</button>
                <button type="submit" className="btn btn-primary">Mettre à jour</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <main className="container" style={{ flex: 1, padding: '1.5rem 1rem' }}>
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
