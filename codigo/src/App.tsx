import { Suspense, lazy, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Loja from './pages/Loja';
import Agendar from './pages/Agendar';
import { ModoTeste } from './components/Layout';
import { iniciarBanco } from './lib/dados';
import { desligarRolagem, ligarRolagem, rolarPara } from './lib/rolagem';

// O painel só baixa quando alguém abre #/admin: o site público fica mais leve.
const Admin = lazy(() => import('./pages/Admin'));

iniciarBanco();

function RolarAoTopo() {
  const { pathname } = useLocation();
  useEffect(() => {
    rolarPara(0, { imediato: true });
  }, [pathname]);
  return null;
}

/** Lenis só no site público; o painel tem listas e modais com rolagem própria. */
function RolagemSuave() {
  const { pathname } = useLocation();
  const painel = pathname.startsWith('/admin');
  useEffect(() => {
    if (painel) return;
    ligarRolagem();
    return desligarRolagem;
  }, [painel]);
  return null;
}

export default function App() {
  return (
    <>
      <RolagemSuave />
      <RolarAoTopo />
      <Routes>
        <Route path="/" element={<Loja />} />
        <Route path="/agendar" element={<Agendar />} />
        <Route
          path="/admin"
          element={
            <Suspense fallback={<div className="carregando" aria-busy="true" />}>
              <Admin />
            </Suspense>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <ModoTeste />
    </>
  );
}
