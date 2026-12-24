import { useState, useEffect } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { api, getSession, setSession } from './api.js';
import Notifications from './Notifications.jsx';
import Student from './pages/Student.jsx';
import Teacher from './pages/Teacher.jsx';
import Admin from './pages/Admin.jsx';
import IslaibLogo from './components/IslaibLogo.jsx';
import { MailIcon, LockIcon, EyeIcon, EyeOffIcon, ArrowRightIcon } from './components/LoginIcons.jsx';
import {
  SunIcon,
  MoonIcon,
  BellIcon,
  ShieldIcon,
  LogOutIcon,
  GraduationCapIcon,
  CameraIcon,
  ClockIcon,
} from './components/Icons.jsx';

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const nav = useNavigate();
  const [showPw, setShowPw] = useState(false);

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
    <div className="auth-shell">
      <aside className="auth-visual">
        <div className="auth-brand">
          <IslaibLogo size={48} mono />
          <div>
            <strong>EduFlow</strong>
            <span>ISLAIB Béja · Université de Jendouba</span>
          </div>
        </div>

        <h2 className="auth-headline">Vos cours, vos présences et vos rendus. Au même endroit.</h2>

        {/* Phone: two sample tags instead of the card stack */}
        <div className="auth-chips" aria-hidden="true">
          <span className="auth-chip auth-chip-live">Séance ouverte</span>
          <span className="auth-chip auth-chip-tp">TP3 dans 2 j</span>
        </div>

        {/* Decorative preview of the app (sample data, hidden from screen readers) */}
        <div className="auth-preview" aria-hidden="true">
          <div className="ap-card ap-live">
            <div className="ap-live-row"><span className="ap-dot" />Séance ouverte</div>
            <div className="ap-title">Applications Réparties &amp; Microservices</div>
            <div className="ap-btn"><CameraIcon size={16} /> Scanner ma présence</div>
          </div>
          <div className="ap-card ap-tp">
            <div className="ap-label">À rendre</div>
            <div className="ap-title">TP3 — API REST</div>
            <span className="ap-chip">dans 2 j 4 h</span>
          </div>
          <div className="ap-card ap-avg">
            <div className="ap-num">17,50</div>
            <div className="ap-label">Moyenne sur 20</div>
          </div>
        </div>
      </aside>

      <main className="auth-panel">
        <div className="auth-form">
          <div>
            <h1>Content de vous revoir</h1>
            <p className="text-muted" style={{ margin: '0.5rem 0 0' }}>
              Connectez-vous pour valider votre présence et suivre vos rendus.
            </p>
          </div>

          {err && <div className="alert alert-danger" role="alert">{err}</div>}

          <form onSubmit={submit} style={{ display: 'grid', gap: '1.15rem' }}>
            <div className="field">
              <label htmlFor="login-email">Adresse e-mail institutionnelle</label>
              <div className="auth-input">
                <span className="ic"><MailIcon /></span>
                <input
                  id="login-email"
                  type="email"
                  required
                  autoFocus
                  autoComplete="username"
                  placeholder="nom@eduflow.local"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="login-password">Mot de passe</label>
              <div className="auth-input">
                <span className="ic"><LockIcon /></span>
                <input
                  id="login-password"
                  type={showPw ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="toggle"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  aria-pressed={showPw}
                >
                  {showPw ? <EyeOffIcon /> : <EyeIcon />}
                </button>
              </div>
            </div>

            <button type="submit" className="btn btn-primary auth-submit" disabled={loading}>
              {loading ? 'Connexion en cours…' : (<>Se connecter <ArrowRightIcon /></>)}
            </button>
          </form>

          <p className="auth-help">Un souci pour vous connecter ? Contactez l’administration de l’ISLAIB.</p>
        </div>
      </main>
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

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('eduflow.theme', theme);
  }, [theme]);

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
          <IslaibLogo size={34} />
          <div className="brand-title">
            <span className="brand-name">EduFlow</span>
            <span className="brand-sub">ISLAIB Béja · Université de Jendouba</span>
          </div>
        </div>

        <div className="user-nav">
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
