import './Whatsapp.css';
import { buildWaMeLink } from '../../utils/whatsappLink';
import { asset } from '../../lib/plataforma';

/** Botão flutuante de WhatsApp da casa. */
const Whatsapp = ({ telefone }) => {
  const href = buildWaMeLink(telefone, 'Olá! Vim pelo site e gostaria de mais informações.');
  if (!href) return null;
  return (
    <a
      className="botao_wpp botao_wpp--low"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Conversar com a casa no WhatsApp"
    >
      <img className="botao_wpp_ico" src={asset('/images/icons/ico whatsapp 2.png')} alt="" />
    </a>
  );
};

export default Whatsapp;
