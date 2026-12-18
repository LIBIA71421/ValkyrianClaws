import { useEffect, useState } from 'react';
import { ArrowUp, Menu, X } from 'lucide-react';
import { signOut } from '@firebase/auth';
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import Assistant from './components/Assistant';
import LoginDialog, { type StudioUser } from './components/LoginDialog';
import './trends.css';
import { api, clearApiSessionToken, jsonBody, type ApiUser, type BookingInput } from './data/api';
import { firebaseAuth } from './firebase';
import { instagramUrl, whatsappUrl } from './data/contact';
import AdminPage from './pages/AdminPage';
import BookingPage from './pages/BookingPage';
import GalleryPage from './pages/GalleryPage';
import GiftsPage from './pages/GiftsPage';
import HomePage from './pages/HomePage';
import LoyaltyPage from './pages/LoyaltyPage';
import ServicesPage from './pages/ServicesPage';

const navigation = [
  { label: 'El estudio', to: '/' },
  { label: 'Servicios', to: '/servicios' },
  { label: 'Inspiración', to: '/galeria' },
  { label: 'Agenda', to: '/agenda' },
  { label: 'Fidelidad', to: '/fidelidad' },
  { label: 'Regalos', to: '/regalos' },
];

export default function App() {
  const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || undefined;
  return <BrowserRouter basename={basename}><StudioApp /></BrowserRouter>;
}

function StudioApp() {
  const [user, setUser] = useState<StudioUser | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [navAtEnd, setNavAtEnd] = useState(false);
  const [bookedDates, setBookedDates] = useState<string[]>([]);
  const [sessionReady, setSessionReady] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    let active = true;
    api<{ user: ApiUser }>('/auth/me')
      .then(({ user: sessionUser }) => { if (active) setUser(sessionUser); })
      .catch(() => { if (active) setUser(null); })
      .finally(() => { if (active) setSessionReady(true); });
    refreshAvailability()
      .catch(() => { if (active) setBookedDates([]); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    setMenuOpen(false);
    setNavAtEnd(false);
    const footer = document.getElementById('footer');
    if (!footer) return;
    const observer = new IntersectionObserver(([entry]) => setNavAtEnd(entry.isIntersecting), { threshold: 0.1 });
    observer.observe(footer);
    return () => observer.disconnect();
  }, [location.pathname]);

  async function refreshAvailability() {
    const result = await api<{ bookedDates: string[] }>('/bookings/availability');
    setBookedDates(result.bookedDates);
  }

  function onLogin(nextUser: StudioUser) {
    setUser(nextUser);
    setLoginOpen(false);
  }

  async function logout() {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch (error) {
      console.error(error);
    } finally {
      try {
        await signOut(firebaseAuth);
      } catch (error) {
        console.error(error);
      }
      clearApiSessionToken();
      setUser(null);
      if (location.pathname === '/admin') navigate('/');
    }
  }

  async function reserve(booking: BookingInput) {
    await api('/bookings', { method: 'POST', body: jsonBody(booking) });
    await refreshAvailability();
  }

  return (
    <>
      <header className={`site-header ${navAtEnd ? 'at-page-end' : ''}`}>
        <Link className="brand" to="/" aria-label="Valkyrian Claws, inicio">
          <span className="brand-mark">V<span>C</span></span>
          <span className="brand-name">VALKYRIAN <b>CLAWS</b><small>NAIL STUDIO · EST. WITH LOVE</small></span>
        </Link>
        <nav className={`main-nav ${menuOpen ? 'menu-open' : ''}`} aria-label="Navegación principal">
          {navigation.map((item) => <NavLink end={item.to === '/'} to={item.to} key={item.to}>{item.label}</NavLink>)}
          {user?.isAdmin && <NavLink to="/admin">Panel</NavLink>}
        </nav>
        <div className="header-actions">
          {user
            ? <button className="account-button" onClick={() => void logout()} title="Cerrar sesión">{user.isAdmin ? 'VALKYRIA' : user.email}<span>· salir</span></button>
            : <button className="login-button" disabled={!sessionReady} onClick={() => setLoginOpen(true)}>{sessionReady ? 'Iniciar sesión' : 'Cargando…'} <span>↗</span></button>}
        </div>
        <button className="mobile-menu" onClick={() => setMenuOpen((open) => !open)} aria-label={menuOpen ? 'Cerrar menú' : 'Abrir menú'}>{menuOpen ? <X size={21} /> : <Menu size={21} />}</button>
      </header>

      <main className={`route-view route-${location.pathname.split('/')[1] || 'home'}`} key={location.pathname}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/servicios" element={<ServicesPage />} />
          <Route path="/galeria" element={<GalleryPage user={user} onRequireLogin={() => setLoginOpen(true)} />} />
          <Route path="/agenda" element={<BookingPage user={user} bookedDates={bookedDates} onRequireLogin={() => setLoginOpen(true)} onSubmit={reserve} />} />
          <Route path="/fidelidad" element={<LoyaltyPage user={user} onRequireLogin={() => setLoginOpen(true)} />} />
          <Route path="/regalos" element={<GiftsPage user={user} onRequireLogin={() => setLoginOpen(true)} />} />
          <Route path="/admin" element={user?.isAdmin ? <AdminPage /> : <Navigate to="/" replace />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>

      <footer className="site-footer" id="footer">
        <Link className="brand footer-brand" to="/">
          <span className="brand-mark">V<span>C</span></span>
          <span className="brand-name">VALKYRIAN <b>CLAWS</b><small>NAIL STUDIO · EST. WITH LOVE</small></span>
        </Link>
        <p>Un espacio para el arte, el cuidado<br />y todo lo que te hace ser tú.</p>
        <div className="footer-links">
          <Link to="/servicios">Servicios</Link><Link to="/agenda">Agenda</Link><Link to="/regalos">Gift cards</Link>
          <a href={whatsappUrl} target="_blank" rel="noreferrer">WhatsApp ↗</a>
          <a href={instagramUrl} target="_blank" rel="noreferrer">Instagram ↗</a>
          <span>Cercado · Cochabamba</span>
        </div>
        <div className="footer-bottom"><span>© 2026 VALKYRIAN CLAWS · HECHO CON AMOR</span><Link to="/"><ArrowUp size={12} /> VOLVER AL INICIO</Link></div>
      </footer>

      <Assistant onBook={() => navigate('/agenda')} />
      {loginOpen && <LoginDialog onClose={() => setLoginOpen(false)} onLogin={onLogin} />}
    </>
  );
}

function NotFound() {
  return <section className="not-found"><span className="eyebrow">404 · camino equivocado</span><h1>Esta página<br /><em>no está aquí.</em></h1><Link to="/" className="button button-dark">Volver al estudio</Link></section>;
}
