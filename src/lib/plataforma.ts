/**
 * Identidade da plataforma (o que é da plataforma, não de uma casa).
 * O nome e o logo de cada casa vêm de "Dados da casa" (configuracoes_terreiro).
 */
export const PLATAFORMA_NOME = process.env.REACT_APP_PLATAFORMA_NOME || 'Plataforma Terreiros';

/**
 * Caminho base do site. Vazio quando o app está na raiz do domínio; no GitHub Pages
 * o build usa PUBLIC_URL=/SAAS-Terreiros e tudo (rotas, imagens, links) fica debaixo dele.
 */
export const BASE = (process.env.PUBLIC_URL || '').replace(/\/$/, '');

/** Caminho de um arquivo da pasta public (ex.: asset('/images/x.png')). */
export function asset(caminho: string): string {
  return `${BASE}${caminho}`;
}

export const LOGO_PLATAFORMA = asset('/images/logo-plataforma.svg');

/** Endereço público (links enviados por WhatsApp/e-mail). Sem barra no fim. */
export function origemPublica(): string {
  const env = (process.env.REACT_APP_PUBLIC_ORIGIN || '').trim().replace(/\/$/, '');
  if (env) return env;
  if (typeof window !== 'undefined') return `${window.location.origin}${BASE}`;
  return '';
}

/**
 * Endereço (slug) da casa logada. A área restrita define ao carregar; os montadores de link
 * (portal, agendar, cadastro, pagar) usam este valor.
 */
let slugAtual = '';
export function definirSlugCasa(slug: string | null | undefined): void {
  slugAtual = (slug ?? '').trim();
}
export function slugCasa(): string {
  return slugAtual;
}

let nomeAtual = '';
let logoAtual: string | null = null;
/** Nome e logo da casa logada (Dados da casa); usados em PDFs, recibos e e-mails. */
export function definirIdentidadeCasa(nome: string | null | undefined, logo?: string | null): void {
  nomeAtual = (nome ?? '').trim();
  if (logo !== undefined) logoAtual = logo || null;
}
export function nomeCasa(): string {
  return nomeAtual || 'Casa';
}
export function logoCasa(): string | null {
  return logoAtual;
}

/** Endereço público de uma página da casa: <origem>/<slug>/<caminho> */
export function urlCasa(caminho = ''): string {
  const c = caminho.replace(/^\/+/, '');
  return `${origemPublica()}/${slugAtual}${c ? `/${c}` : ''}`;
}

/** Domínio exibido nos textos (ex.: "plataforma.com.br/nome-da-casa"). */
export function dominioPublico(): string {
  return origemPublica().replace(/^https?:\/\//, '');
}
