import { useEffect } from 'react';
import { origemPublica, PLATAFORMA_NOME } from '../../lib/plataforma';

const DEFAULT_DESC =
  'Gestão para casas de religião de matriz africana: agenda, membros, mensalidades, caixa e portal do membro.';

export type PageMetaProps = {
  /** Parte após "<site> | …" no <title> */
  title: string;
  /** Nome da casa (páginas /<casa>/...); sem ele, usa o nome da plataforma. */
  site?: string | null;
  /** Imagem do cartão (logo da casa); padrão: logo da plataforma. */
  imagem?: string | null;
  description?: string;
  /** Caminho absoluto ou relativo para og:url (ex.: /sobre) */
  path?: string;
};

/**
 * Atualiza <title> e meta tags de SEO/OG por rota (SPA sem react-helmet).
 * Mantém uma única fonte de padrão para description e imagem OG.
 */
export function PageMeta({ title, description = DEFAULT_DESC, path = '', site = null, imagem = null }: PageMetaProps) {
  const SITE = site || PLATAFORMA_NOME;
  useEffect(() => {
    document.title = `${SITE} | ${title}`;

    const setMeta = (attr: 'name' | 'property', key: string, content: string) => {
      let el = document.querySelector(`meta[${attr}="${key}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    const base = typeof window !== 'undefined' ? origemPublica() : '';
    const url = path ? `${base}${path.startsWith('/') ? path : `/${path}`}` : typeof window !== 'undefined' ? window.location.href : '';

    setMeta('name', 'description', description);
    setMeta('property', 'og:title', `${SITE} — ${title}`);
    setMeta('property', 'og:description', description);
    const ogImg = imagem && /^https?:/.test(imagem) ? imagem : `${base}/logo512.png`;
    setMeta('property', 'og:image', ogImg);
    if (url) setMeta('property', 'og:url', url);
    // Logo quadrado: cartão "summary" (o grande corta a imagem).
    setMeta('name', 'twitter:card', 'summary');
    if (url) {
      let canon = document.querySelector('link[rel="canonical"]');
      if (!canon) {
        canon = document.createElement('link');
        canon.setAttribute('rel', 'canonical');
        document.head.appendChild(canon);
      }
      canon.setAttribute('href', url.split('#')[0].split('?')[0]);
    }
    setMeta('name', 'twitter:title', `${SITE} — ${title}`);
    setMeta('name', 'twitter:description', description);
    setMeta('name', 'twitter:image', ogImg);
  }, [title, description, path, SITE, imagem]);

  return null;
}
