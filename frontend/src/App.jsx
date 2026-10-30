import { useState } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { api, getSession, setSession } from './api.js';
import Notifications from './Notifications.jsx';
import Student from './pages/Student.jsx';
import Teacher from './pages/Teacher.jsx';
import Admin from './pages/Admin.jsx';

function Login() {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [err, setErr] = useState('');
  const nav = useNavigate();
  const submit = async (e) => {
    e.preventDefault();
    try { const r = await api('/auth/login', { method: 'POST', body: { email, password } }); setSession(r); nav('/'); }
    catch { setErr('E-mail ou mot de passe incorrect.'); }
  };
  return (
    <main><section><h2>Connexion</h2>
      <form onSubmit={submit}>
        <input placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input placeholder="Mot de passe" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <button>Se connecter</button>{err && <p className="err">{err}</p>}
      </form></section></main>
  );
}

const HOME = { student: Student, teacher: Teacher, admin: Admin };
function Home() {
  const s = getSession(); const nav = useNavigate();
  if (!s) return <Navigate to="/login" />;
  const Page = HOME[s.user.role];
  return (<>
    <header><h1>EduFlow — {s.user.fullName} ({s.user.role})</h1><button onClick={() => { setSession(null); nav('/login'); }}>Déconnexion</button></header>
    <main><Page /><Notifications /></main>
  </>);
}
export default function App() { return <Routes><Route path="/login" element={<Login />} /><Route path="*" element={<Home />} /></Routes>; }
