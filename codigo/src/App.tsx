import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Loja from './pages/Loja';
import Agendar from './pages/Agendar';
import Admin from './pages/Admin';
import { ModoTeste } from './components/Layout';
import { iniciarBanco } from './lib/dados';

iniciarBanco();

function RolarAoTopo() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <>
      <RolarAoTopo />
      <Routes>
        <Route path="/" element={<Loja />} />
        <Route path="/agendar" element={<Agendar />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <ModoTeste />
    </>
  );
}
