import { supabase } from '../lib/supabaseClient';

export type StatusCasa = 'aguardando' | 'teste' | 'ativa' | 'suspensa';

export type MinhaCasa = {
  associacao: boolean;
  terreiro: {
    id: string;
    nome: string;
    status: StatusCasa;
    teste_ate: string | null;
    liberada: boolean;
    slug: string | null;
  } | null;
};

/** Casa do acesso logado (mesmo bloqueada) e se o acesso é da diretoria da associação. */
export async function fetchMinhaCasa(): Promise<MinhaCasa> {
  const { data, error } = await supabase.rpc('minha_casa');
  if (error) throw new Error(error.message);
  return (data ?? { associacao: false, terreiro: null }) as MinhaCasa;
}

export type CasaPublica = {
  ok: boolean;
  nome?: string | null;
  logo?: string | null;
  slug?: string;
  cidade?: string | null;
  uf?: string | null;
  cadastro_ativo?: boolean;
};

/** Nome e logo da casa para as páginas abertas (/<casa>/cadastro, /<casa>/pagar). */
export async function fetchCasaPublica(slug: string): Promise<CasaPublica> {
  const { data, error } = await supabase.rpc('casa_publica', { p_slug: slug });
  if (error) throw new Error(error.message);
  return (data ?? { ok: false }) as CasaPublica;
}

export type VitrineEvento = {
  id: number;
  nome: string;
  data: string;
  hora: string | null;
  local: string | null;
  descricao: string | null;
  tipo: string | null;
  icone_customizado: string | null;
};

export type VitrineItem = {
  id: number;
  nome: string;
  categoria: string;
  valor: number;
  descricao: string;
  variacoes: string;
  ordem: number;
};

export type Vitrine = {
  ok: boolean;
  casa?: { nome: string | null; logo: string | null; slug: string; cidade: string | null; uf: string | null };
  eventos?: VitrineEvento[];
  catalogo?: VitrineItem[];
};

/** Próximos eventos e catálogo público de uma casa. Guarda em memória por página. */
const cacheVitrine = new Map<string, Promise<Vitrine>>();
export function fetchVitrine(slug: string): Promise<Vitrine> {
  const chave = slug.trim().toLowerCase();
  let p = cacheVitrine.get(chave);
  if (!p) {
    p = (async () => {
      const { data, error } = await supabase.rpc('vitrine_publica', { p_slug: chave });
      if (error) throw new Error(error.message);
      return (data ?? { ok: false }) as Vitrine;
    })();
    cacheVitrine.set(chave, p);
    p.catch(() => cacheVitrine.delete(chave));
  }
  return p;
}
