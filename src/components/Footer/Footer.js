import "./Footer.css"
import { Link } from "react-router-dom"
import { LOGO_PLATAFORMA, PLATAFORMA_NOME } from "../../lib/plataforma"
import { buildWaMeLink } from "../../utils/whatsappLink"
import { asset } from "../../lib/plataforma"

/** Rodapé do site público: dados da casa (quando houver) e da plataforma. */
const Footer = ({ casa = null }) => {
    const anoAtual = new Date().getFullYear();
    const whats = casa?.whatsapp ? buildWaMeLink(casa.whatsapp, 'Olá! Vim pelo site e gostaria de mais informações.') : null;
    return (
        <section id="footer">
            <div className="footer">
                <div className="footer-container">
                    <div>
                        <div className="footer-message">
                            <img className="footer-logo" src={casa?.logo || LOGO_PLATAFORMA} alt="logo"></img>
                            <div className="footer-message-title_container">
                                <h2 className="footer-main_title">{casa?.nome || PLATAFORMA_NOME}</h2>
                                {casa ? null : <p className="footer-sub_title">Gestão para casas de religião de matriz africana</p>}
                            </div>
                        </div>
                    </div>
                    {casa && (whats || casa.endereco || casa.cidade) ? (
                        <div className="footer-contacts">
                            <h3 className="footer-section-title">Contato</h3>
                            <ul>
                                {whats ? (
                                    <a className="footer-list_item" href={whats} target="_blank" rel="noopener noreferrer">
                                        <img className="icon" src={asset('/images/icons/ico whatsapp.png')} alt="" aria-hidden="true"></img>WhatsApp da casa
                                    </a>
                                ) : null}
                                {casa.endereco || casa.cidade ? (
                                    <p className="footer-list_item">
                                        <img className="icon" src={asset('/images/icons/ico location.png')} alt="" aria-hidden="true"></img>
                                        {[casa.endereco, [casa.cidade, casa.uf].filter(Boolean).join(' - ')].filter(Boolean).join(', ')}
                                    </p>
                                ) : null}
                            </ul>
                        </div>
                    ) : null}
                </div>

                <ul className="ul-copyright">
                    <p className="footer__copyright"> © {anoAtual} {PLATAFORMA_NOME}. Todos os direitos reservados.<br></br> Feito por <a className="footer__copyright-link" href="https://devbossle.com.br" target="_blank" rel="noreferrer">Pedro Bossle Sandi</a></p>
                    <div className="footer-legal-links">
                        <Link to="/politica-de-privacidade">Política de Privacidade</Link>
                        <Link to="/termos-de-uso">Termos de uso</Link>
                    </div>
                </ul>
            </div>
        </section >
    );
}

export default Footer;
