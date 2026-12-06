import { useEffect, useRef } from 'react';
import { Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { supabase } from './lib/supabaseClient';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import Layout from './components/Layout/Layout';
import Plataforma from './pages/Plataforma';
import CadastrarCasa from './pages/CadastrarCasa';
import Associacao from './pages/Associacao';
import Calendario from './pages/Calendario';
import Catalogo from './pages/Catalogo';
import Login from './pages/Login';
import RedefinirSenha from './pages/RedefinirSenha';
import TermosDeUso from './pages/TermosDeUso';
import PoliticaPrivacidade from './pages/PoliticaPrivacidade';
import TrocarSenha from './pages/TrocarSenha';
import Dashboard from './pages/Dashboard';
import CadastroMembroPublico from './pages/CadastroMembroPublico';
import Pagar from './pages/Pagar';
import Portal from './pages/Portal';
import Agendar from './pages/Agendar';
import { ModoTeste } from './components/ModoTeste/ModoTeste';
import { BASE } from './lib/plataforma';

function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const lenisRef = useRef(null);

  // Quem já tem login e abre o site (entrada direta no início) vai para a
  // área restrita. Navegar para "Início" pelo menu continua no site público.
  const entradaRef = useRef(location.pathname);
  useEffect(() => {
    if (entradaRef.current !== '/') return undefined;
    entradaRef.current = null;
    supabase.auth.getSession().then(({ data }) => {
      if (window.location.pathname.replace(BASE, '') !== '/') return;
      if (data?.session) {
        navigate('/dashboard', { replace: true });
        return;
      }
      // App instalado pela tela do portal: abre direto no portal
      const standalone = window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone;
      let inicio = null;
      try {
        inicio = localStorage.getItem('app_inicio');
      } catch {
        inicio = null;
      }
      if (standalone && inicio && inicio.startsWith('/') && inicio !== '/') navigate(inicio, { replace: true });
    });
    return undefined;
  }, [navigate]);

  // Lenis só no site público. Na dashboard, `stop()` aplica overflow:clip e
  // preventDefault na roda — bloqueia o scroll nativo (ex.: editar membro).
  useEffect(() => {
    const onDashboard = location.pathname.startsWith('/dashboard');

    if (onDashboard) {
      window.scrollTo(0, 0);
      return;
    }

    // allowNestedScroll: listas, janelas e campos com rolagem própria rolam com a roda do mouse
    const lenis = new Lenis({ allowNestedScroll: true });
    lenisRef.current = lenis;
    window.__lenis = lenis;
    let rafId;
    function raf(time) {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    }
    rafId = requestAnimationFrame(raf);
    lenis.scrollTo(0, { immediate: true });

    // Âncora (ex.: /cultos#cultos-umbanda): rola até a seção depois de montar.
    let hashTimer;
    const id = decodeURIComponent(location.hash.replace(/^#/, ''));
    if (id) {
      hashTimer = window.setTimeout(() => {
        const alvo = document.getElementById(id);
        const secao = alvo?.closest('section') || alvo;
        if (secao) lenis.scrollTo(secao, { offset: -90 });
      }, 120);
    }

    return () => {
      window.clearTimeout(hashTimer);
      cancelAnimationFrame(rafId);
      lenis.destroy();
      lenisRef.current = null;
      window.__lenis = null;
    };
  }, [location.pathname, location.hash]);

  const renderWithLayout = (page) => <Layout>{page}</Layout>;

  return (
    <>
    <ModoTeste />
    <Routes>
      {/* Plataforma */}
      <Route path="/" element={renderWithLayout(<Plataforma />)} />
      <Route path="/cadastrar-casa" element={renderWithLayout(<CadastrarCasa />)} />
      <Route path="/associacao" element={<Associacao />} />
      <Route path="/termos-de-uso" element={renderWithLayout(<TermosDeUso />)} />
      <Route path="/politica-de-privacidade" element={renderWithLayout(<PoliticaPrivacidade />)} />
      <Route path="/login" element={<Login />} />
      <Route path="/redefinir-senha" element={<RedefinirSenha />} />
      <Route path="/trocar-senha" element={<TrocarSenha />} />
      <Route path="/dashboard" element={<Dashboard />} />
      {/* Links com código (podem ser trocados pela casa a qualquer momento) */}
      <Route path="/cadastro/:token" element={renderWithLayout(<CadastroMembroPublico />)} />
      <Route path="/portal/:token" element={<Portal />} />
      <Route path="/agendar/:token" element={<Agendar />} />
      {/* Páginas de cada casa: <plataforma>/<nome-da-casa>/... — sempre por último */}
      <Route path="/:slug/eventos" element={renderWithLayout(<Calendario />)} />
      <Route path="/:slug/catalogo" element={renderWithLayout(<Catalogo />)} />
      <Route path="/:slug/cadastro" element={renderWithLayout(<CadastroMembroPublico />)} />
      <Route path="/:slug/pagar" element={<Pagar />} />
      <Route path="/:slug/agendar" element={<Agendar />} />
      <Route path="/:slug" element={<Portal />} />
    </Routes>
    </>
  );
}
export default App;
