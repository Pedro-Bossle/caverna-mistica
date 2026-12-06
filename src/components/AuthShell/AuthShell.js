import { Link } from 'react-router-dom';
import './AuthShell.css';
import { LOGO_PLATAFORMA, PLATAFORMA_NOME } from '../../lib/plataforma';

/**
 * Identidade exibida na entrada da área restrita: a plataforma (cada casa entra pelo mesmo login).
 * Também é o padrão das páginas públicas enquanto os dados da casa carregam.
 */
export const CASA = {
  nome: PLATAFORMA_NOME,
  zeladores: 'Gestão para casas de religião de matriz africana',
  logo: LOGO_PLATAFORMA,
};

/**
 * Casco das telas de acesso (login, redefinir e trocar senha):
 * painel bordô com o abebé dourado à esquerda, formulário à direita.
 */
export default function AuthShell({ children }) {
  return (
    <div className="auth-shell">
      <aside className="auth-shell__casa" aria-label={CASA.nome}>
        <div className="auth-shell__abebe" aria-hidden="true">
          <svg viewBox="0 0 400 400" className="auth-shell__aneis">
            <circle cx="200" cy="200" r="196" />
            <circle cx="200" cy="200" r="168" />
            <circle cx="200" cy="200" r="132" />
            <circle cx="200" cy="200" r="104" />
          </svg>
          <img className="auth-shell__logo" src={CASA.logo} alt="" />
        </div>
        <p className="auth-shell__nome">{CASA.nome}</p>
        <p className="auth-shell__zeladores">{CASA.zeladores}</p>
      </aside>

      <main className="auth-shell__lado">
        <Link className="auth-shell__voltar" to="/">
          Voltar ao início
        </Link>
        <div className="auth-shell__conteudo">{children}</div>
        <p className="auth-shell__rodape">Acesso restrito à zeladoria e à administração da casa.</p>
      </main>
    </div>
  );
}
