import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BASE } from '../../lib/plataforma';
import { MODO_TESTE } from '../../lib/supabaseClient';
import { restaurarDadosDeExemplo } from '../../lib/local/cliente';
import { LOGINS_TESTE, PORTAL_TESTE, SENHA_TESTE } from '../../lib/local/semente';
import './ModoTeste.css';

/** Aviso fixo do modo de teste: logins de exemplo e botão para restaurar os dados. */
export function ModoTeste() {
  const [aberto, setAberto] = useState(false);
  const { pathname } = useLocation();
  if (!MODO_TESTE) return null;

  const restaurar = () => {
    if (!window.confirm('Apagar tudo o que foi feito neste navegador e voltar aos dados de exemplo?')) return;
    restaurarDadosDeExemplo();
    window.location.assign(`${BASE}/`);
  };

  return (
    <div className={`modo-teste${pathname.startsWith('/dashboard') ? ' modo-teste--painel' : ''}`}>
      {aberto ? (
        <div className="modo-teste__painel" role="dialog" aria-label="Modo de teste">
          <div className="modo-teste__topo">
            <strong>Modo de teste</strong>
            <button type="button" onClick={() => setAberto(false)} aria-label="Fechar">
              ×
            </button>
          </div>
          <p>Os dados ficam só neste navegador. E-mails e notificações não são enviados.</p>
          <p className="modo-teste__rotulo">
            Logins (senha <code>{SENHA_TESTE}</code>)
          </p>
          <ul>
            {LOGINS_TESTE.map((l) => (
              <li key={l.email}>
                <code>{l.email}</code>
                <span>{l.papel}</span>
              </li>
            ))}
          </ul>
          <p className="modo-teste__rotulo">Portal do membro</p>
          <p>
            <Link to={`/${PORTAL_TESTE.slug}`}>/{PORTAL_TESTE.slug}</Link> · CPF <code>{PORTAL_TESTE.cpf}</code> · nascimento{' '}
            <code>{PORTAL_TESTE.nascimento}</code>
          </p>
          <p>
            Agendar: <Link to={`/${PORTAL_TESTE.slug}/agendar`}>/{PORTAL_TESTE.slug}/agendar</Link>
          </p>
          <button type="button" className="modo-teste__restaurar" onClick={restaurar}>
            Restaurar dados de exemplo
          </button>
        </div>
      ) : (
        <button type="button" className="modo-teste__chip" onClick={() => setAberto(true)}>
          Modo de teste
        </button>
      )}
    </div>
  );
}
