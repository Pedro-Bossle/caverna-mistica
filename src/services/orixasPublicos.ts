import { supabase } from '../lib/supabaseClient';

/**
 * Na ficha pública de cadastro (/<casa>/cadastro ou /cadastro/<código>) quem preenche não tem login,
 * então orixás, qualidades e sobrenomes da casa vêm de uma função pública ligada ao link.
 * Os serviços de orixás consultam este módulo quando um link público está definido.
 */
type OrixaPub = { id: number; nome: string };
type QualidadePub = { id: number; nome: string; orixa_id: number };
type SobrenomePub = { id: string; nome: string; orixa_id: number; qualidade_id: number | null };
export type CatalogoOrixasPublico = { orixas: OrixaPub[]; qualidades: QualidadePub[]; sobrenomes: SobrenomePub[] };

let linkPublico: string | null = null;
let cache: Promise<CatalogoOrixasPublico> | null = null;

export function definirLinkPublicoOrixas(link: string | null): void {
  if (link !== linkPublico) cache = null;
  linkPublico = link;
}

export function emModoPublico(): boolean {
  return linkPublico != null;
}

export function catalogoOrixasPublico(): Promise<CatalogoOrixasPublico> {
  if (!linkPublico) return Promise.resolve({ orixas: [], qualidades: [], sobrenomes: [] });
  if (!cache) {
    const link = linkPublico;
    cache = (async () => {
      const { data, error } = await supabase.rpc('orixas_publicos', { p_link: link });
      if (error) throw new Error(error.message);
      const d = (data ?? {}) as Partial<CatalogoOrixasPublico> & { ok?: boolean };
      return { orixas: d.orixas ?? [], qualidades: d.qualidades ?? [], sobrenomes: d.sobrenomes ?? [] };
    })();
    cache.catch(() => {
      cache = null;
    });
  }
  return cache;
}
