import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import Header from '../Header/Header';
import Footer from '../Footer/Footer';
import Whatsapp from '../Whatsapp/Whatsapp';
import { fetchVitrine } from '../../services/casa';

/**
 * Layout do site público. Em /<casa>/... carrega nome, logo e WhatsApp da casa;
 * nas páginas da plataforma (/, termos, privacidade) mostra a plataforma.
 */
const Layout = ({ children }) => {
  const { slug } = useParams();
  const [casa, setCasa] = useState(null);
  useEffect(() => {
    let vivo = true;
    setCasa(null);
    if (!slug) return undefined;
    fetchVitrine(slug)
      .then((v) => vivo && setCasa(v.ok ? v.casa : null))
      .catch(() => vivo && setCasa(null));
    return () => {
      vivo = false;
    };
  }, [slug]);

  return (
    <div>
      <Header casa={casa} slug={slug || ''} />
      <main>{children}</main>
      {casa?.whatsapp ? <Whatsapp telefone={casa.whatsapp} /> : null}
      <Footer casa={casa} />
    </div>
  );
};
export default Layout;
