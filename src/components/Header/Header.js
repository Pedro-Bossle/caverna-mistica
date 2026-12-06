import './Header.css';
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { NavLink } from 'react-router-dom';
import { LOGO_PLATAFORMA, PLATAFORMA_NOME } from '../../lib/plataforma';
import { asset } from '../../lib/plataforma';

/**
 * Cabeçalho do site público. Com `casa` (páginas /<casa>/...), mostra nome e logo da casa e o menu
 * dela; sem `casa`, mostra a plataforma.
 */
const Header = ({ casa = null, slug = '' }) => {
    const [menuAberto, setMenuAberto] = useState(false);

    const handleCloseMenu = () => setMenuAberto(false);

    // Logado: "Área Restrita" vai direto para a dashboard.
    const [logado, setLogado] = useState(false);
    useEffect(() => {
        let vivo = true;
        supabase.auth.getSession().then(({ data }) => vivo && setLogado(Boolean(data?.session)));
        const { data: sub } = supabase.auth.onAuthStateChange((_e, sessao) => setLogado(Boolean(sessao)));
        return () => {
            vivo = false;
            sub?.subscription?.unsubscribe();
        };
    }, []);

    const nome = casa?.nome || (slug ? '' : PLATAFORMA_NOME);
    const sub = casa ? [casa.cidade, casa.uf].filter(Boolean).join(' - ') : 'Gestão para casas de religião de matriz africana';

    return (
        <div className="header">
            <div className="header-logo-container">
                <img className="header-logo" src={casa?.logo || LOGO_PLATAFORMA} alt="logo" />
                <div className='header-title-container'>
                    <h1 className="header-title">{nome}</h1>
                    {sub ? <p className='header-sub-title'>{sub}</p> : null}
                </div>
            </div>

            <button
                className="header-hamburger"
                type="button"
                aria-label="Abrir menu"
                onClick={() => setMenuAberto((prev) => !prev)}
            >
                <span></span>
                <span></span>
                <span></span>
            </button>

            <nav className={`header-nav ${menuAberto ? 'open' : ''}`}>
                {slug ? (
                    <>
                        <NavLink className="header-menu" to={`/${slug}`} end onClick={handleCloseMenu}>Portal do membro</NavLink>
                        <NavLink className="header-menu" to={`/${slug}/eventos`} onClick={handleCloseMenu}>Eventos</NavLink>
                        <NavLink className="header-menu" to={`/${slug}/catalogo`} onClick={handleCloseMenu}>Catálogo</NavLink>
                        <NavLink className="header-menu" to={`/${slug}/agendar`} onClick={handleCloseMenu}>Agendar</NavLink>
                    </>
                ) : (
                    <>
                        <NavLink className="header-menu" to="/" end onClick={handleCloseMenu}>Início</NavLink>
                        <NavLink className="header-menu" to="/cadastrar-casa" onClick={handleCloseMenu}>Cadastrar minha casa</NavLink>
                    </>
                )}
                <NavLink className="header-menu login-button" to={logado ? "/dashboard" : "/login"} onClick={handleCloseMenu}><img className='button_icon' src={asset('/images/icons/user-icon.png')} alt=''/> Área Restrita</NavLink>
            </nav>
        </div>
    )
}
export default Header;
