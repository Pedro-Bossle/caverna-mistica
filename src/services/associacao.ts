import { supabase } from '../lib/supabaseClient';
import type { StatusCasa } from './casa';

export type PlanoCasa = 'ate_25' | 'ate_50' | 'acima_50';

export const PLANOS: Record<PlanoCasa, string> = {
  ate_25: '1 a 25 filhos',
  ate_50: '26 a 50 filhos',
  acima_50: '51 filhos ou mais',
};

export const STATUS_LABEL: Record<StatusCasa, string> = {
  aguardando: 'Aguardando liberação',
  teste: 'Em teste',
  ativa: 'Ativa',
  suspensa: 'Suspensa',
};

export const LINHAS = ['Umbanda', 'Quimbanda', 'Nação', 'Candomblé', 'Outra'];

export type CasaAssociacao = {
  id: string;
  nome: string;
  status: StatusCasa;
  teste_ate: string | null;
  plano: PlanoCasa | null;
  linhas: string[];
  dirigente_nome: string | null;
  dirigente_email: string | null;
  dirigente_telefone: string | null;
  cidade: string | null;
  uf: string | null;
  obs: string | null;
  filhos_estimado: number | null;
  liberado_em: string | null;
  created_at: string;
  slug: string | null;
  logo: string | null;
  /** Membros cadastrados (só a contagem; a associação não vê os dados da casa). */
  filhos: number;
  acessos: number;
};

/** Faixa do plano pelo número de filhos cadastrados. */
export function planoSugerido(filhos: number): PlanoCasa {
  if (filhos <= 25) return 'ate_25';
  if (filhos <= 50) return 'ate_50';
  return 'acima_50';
}

export async function fetchCasasAssociacao(): Promise<CasaAssociacao[]> {
  const { data, error } = await supabase.rpc('associacao_terreiros');
  if (error) throw new Error(error.message);
  return (data ?? []) as CasaAssociacao[];
}

export async function mudarStatusCasa(id: string, status: StatusCasa, diasTeste = 30): Promise<void> {
  const { error } = await supabase.rpc('associacao_mudar_status', {
    p_terreiro: id,
    p_status: status,
    p_dias_teste: diasTeste,
  });
  if (error) throw new Error(error.message);
}

export async function atualizarCasa(
  id: string,
  patch: Partial<Pick<CasaAssociacao, 'nome' | 'plano' | 'obs' | 'teste_ate' | 'linhas' | 'cidade' | 'uf' | 'dirigente_nome' | 'dirigente_telefone'>>,
): Promise<void> {
  const { error } = await supabase.from('terreiros').update(patch).eq('id', id);
  if (error) throw new Error(error.message);
}

export type NovaCasaInput = {
  nome: string;
  linhas: string[];
  cidade: string;
  uf: string;
  filhos_estimado: number | null;
  dirigente_nome: string;
  dirigente_email: string;
  dirigente_telefone: string;
  obs?: string;
  /** Só a associação escolhe; pelo site a casa entra como "aguardando". */
  status?: StatusCasa;
};

/**
 * Cria a casa e o acesso do dirigente (Edge Function criar-terreiro).
 * Sem login: pedido pelo site, a casa fica aguardando liberação.
 */
export type CasaCriada = { id: string; slug: string | null; email_enviado: boolean; senha_temporaria?: string | null };

export async function criarCasa(input: NovaCasaInput): Promise<CasaCriada> {
  const { data, error } = await supabase.functions.invoke('criar-terreiro', { body: input });
  if (error) {
    let msg = error.message;
    try {
      const ctx = (error as { context?: Response }).context;
      const corpo = ctx ? await ctx.json() : null;
      if (corpo?.error) msg = String(corpo.error);
    } catch {
      /* mantém a mensagem original */
    }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(String(data.error));
  return data as CasaCriada;
}
