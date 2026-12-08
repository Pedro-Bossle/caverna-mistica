import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Icone } from './Icones';
import { LOJA, linkWhatsLoja } from '../lib/loja';
import { LOGIN_TESTE, restaurarDadosDeExemplo } from '../lib/dados';
import { rolarPara } from '../lib/rolagem';

const img = (n: string) => `${process.env.PUBLIC_URL}/img/${n}`;

export const LOGO = img('logo-circular.webp');
export const EMBLEMA = img('emblema.webp');

/** Rola até uma seção da página inicial (vindo de outra página, navega antes). */
export function useIrPara() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return (id: string) => {
    const rolar = () => rolarPara(document.getElementById(id));
    if (pathname === '/') rolar();
    else {
      navigate('/');
      window.setTimeout(rolar, 80);
    }
  };
}

/** Borda de pedra (estalactites) entre a parte escura e a clara. `topo` vira a borda para cima. */
const PEDRA =
  'M0 0H1440V22L1390 30 1360 58 1340 28 1280 20 1230 40 1205 72 1185 36 1120 24 1060 34 1030 52 1010 30 940 18 880 30 850 64 830 26 760 22 700 38 670 56 655 30 590 20 520 32 495 70 478 28 410 22 350 36 320 50 305 26 240 20 180 34 150 62 132 30 70 22 0 30Z';

export function Borda({ topo = false }: { topo?: boolean }) {
  return (
    <svg
      className={`borda${topo ? ' borda--topo' : ''}`}
      viewBox="0 0 1440 80"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PEDRA} />
    </svg>
  );
}

export function Topo({ escuro = false }: { escuro?: boolean }) {
  const ir = useIrPara();
  const [aberto, setAberto] = useState(false);
  const [rolou, setRolou] = useState(false);
  useEffect(() => {
    if (!escuro) return;
    const ver = () => setRolou(window.scrollY > 24);
    ver();
    window.addEventListener('scroll', ver, { passive: true });
    return () => window.removeEventListener('scroll', ver);
  }, [escuro]);
  const itens: Array<[string, string]> = [
    ['vitrine', 'Loja'],
    ['atendimentos', 'Atendimentos'],
    ['sobre', 'Sobre'],
    ['visite', 'Visite'],
  ];
  return (
    <header className={`topo${escuro ? ' topo--escuro' : ''}${rolou ? ' topo--rolou' : ''}`}>
      <div className="wrap topo__in">
        <Link to="/" className="topo__marca" aria-label={`${LOJA.nome}, início`}>
          <img src={LOGO} alt="" width="44" height="44" />
          <span>{LOJA.nome}</span>
        </Link>
        <nav className={`topo__nav${aberto ? ' aberto' : ''}`} aria-label="Seções">
          {itens.map(([id, rotulo]) => (
            <button key={id} type="button" onClick={() => { setAberto(false); ir(id); }}>
              {rotulo}
            </button>
          ))}
        </nav>
        <Link to="/agendar" className="btn btn--pri btn--sm topo__cta">
          Agendar
        </Link>
        <button
          type="button"
          className="topo__menu"
          aria-expanded={aberto}
          aria-label={aberto ? 'Fechar menu' : 'Abrir menu'}
          onClick={() => setAberto((v) => !v)}
        >
          <span />
          <span />
        </button>
      </div>
    </header>
  );
}

export function Rodape() {
  return (
    <footer className="rodape">
      <div className="wrap rodape__in">
        <div className="rodape__marca">
          <img src={LOGO} alt="" width="56" height="56" loading="lazy" decoding="async" />
          <div>
            <strong>{LOJA.nome}</strong>
            <p>
              {LOJA.endereco} · {LOJA.bairro} · {LOJA.cidade}
              <br />
              Envio para todo o Brasil
            </p>
          </div>
        </div>
        <div className="rodape__links">
          <a href={LOJA.instagramUrl} target="_blank" rel="noopener noreferrer">
            <Icone nome="instagram" /> {LOJA.instagram}
          </a>
          <a href={LOJA.linktreeUrl} target="_blank" rel="noopener noreferrer">
            <Icone nome="link" /> {LOJA.linktree}
          </a>
          <a href={linkWhatsLoja(`Olá, ${LOJA.nome}!`)} target="_blank" rel="noopener noreferrer">
            <Icone nome="whatsapp" /> {LOJA.telefone}
          </a>
          <Link to="/admin">Área da loja (esboço)</Link>
        </div>
      </div>
      <div className="wrap rodape__base">
        <span>
          © {new Date().getFullYear()} {LOJA.nome} · Caxias do Sul/RS
        </span>
        <span>
          Esboço por Dev Bossle ·{' '}
          <a href="https://devbossle.com.br" target="_blank" rel="noopener noreferrer">
            devbossle.com.br
          </a>
        </span>
      </div>
    </footer>
  );
}

export function WhatsFlutuante() {
  return (
    <a
      className="wa-flut"
      href={linkWhatsLoja(`Olá, ${LOJA.nome}! Vim pelo site.`)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Falar com a ${LOJA.nome} no WhatsApp`}
    >
      <Icone nome="whatsapp" />
      <span>WhatsApp</span>
    </a>
  );
}

/** Aviso fixo de esboço/modo de teste (mesmo papel do ModoTeste do SAAS-Terreiros). */
export function ModoTeste() {
  const [aberto, setAberto] = useState(false);
  const restaurar = () => {
    if (!window.confirm('Apagar tudo o que foi feito neste navegador e voltar aos dados de exemplo?')) return;
    restaurarDadosDeExemplo();
    window.location.reload();
  };
  return (
    <div className="modo-teste">
      {aberto ? (
        <div className="modo-teste__painel" role="dialog" aria-label="Modo de teste">
          <div className="modo-teste__topo">
            <strong>Esboço · modo de teste</strong>
            <button type="button" onClick={() => setAberto(false)} aria-label="Fechar">
              <Icone nome="x" />
            </button>
          </div>
          <p>
            Este site é um esboço. Os agendamentos e clientes ficam só neste navegador; nada é enviado para a loja, a não ser
            a mensagem que você mesmo manda pelo WhatsApp.
          </p>
          <p className="modo-teste__rotulo">Área da loja</p>
          <p>
            <Link to="/admin" onClick={() => setAberto(false)}>
              Abrir o painel
            </Link>{' '}
            · <code>{LOGIN_TESTE.email}</code> · senha <code>{LOGIN_TESTE.senha}</code>
          </p>
          <button type="button" className="modo-teste__restaurar" onClick={restaurar}>
            Restaurar dados de exemplo
          </button>
        </div>
      ) : (
        <button type="button" className="modo-teste__chip" onClick={() => setAberto(true)}>
          Esboço · modo de teste
        </button>
      )}
    </div>
  );
}
