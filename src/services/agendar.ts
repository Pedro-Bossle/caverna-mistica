import { supabase } from '../lib/supabaseClient';
import { origemPublica, urlCasa } from '../lib/plataforma';
import { SessaoExpiradaError, type PortalDia } from './portal';

export type AgendarServico = {
  id: number;
  nome: string;
  categoria: string | null;
  valor: number | null;
  descricao: string | null;
  /** Subitens (variações) do item, cada um com seu valor */
  opcoes?: Array<{ nome: string; valor: number | null }>;
};

export type AgendarPublico = {
  ok: boolean;
  ile?: {
    nome: string | null;
    logo: string | null;
    cidade: string | null;
    uf: string | null;
    endereco: string | null;
    agendamento_ativo: boolean;
    slug?: string | null;
    whatsapp?: string | null;
  };
  servicos?: AgendarServico[];
  atendentes?: Array<{ id: string; nome: string }>;
};

export type AgendarEntrada = {
  ok: boolean;
  erro?: string;
  sessao?: string;
  nome?: string;
  filho?: boolean;
  novo?: boolean;
  ja_tinha?: boolean;
  nao_encontrado?: boolean;
};

export type AgendarConfirmado = {
  ok: boolean;
  id: string;
  inicio: string;
  fim: string;
  atendente: string;
  atendente_whatsapp?: string | null;
  servico: string;
  nome: string;
};

function lancar(error: { message?: string } | null, padrao: string): never {
  const m = String(error?.message ?? '').trim() || padrao;
  if (/Sessão expirada/i.test(m)) throw new SessaoExpiradaError(m);
  throw new Error(m);
}

export async function agendarPublico(link: string): Promise<AgendarPublico> {
  const { data, error } = await supabase.rpc('agendar_publico', { p_link: link });
  if (error) lancar(error, 'Não foi possível abrir a página.');
  return (data ?? { ok: false }) as AgendarPublico;
}

export async function agendarIdentificar(link: string, nome: string, nascimento: string): Promise<AgendarEntrada> {
  const { data, error } = await supabase.rpc('agendar_identificar', { p_link: link, p_nome: nome, p_nascimento: nascimento });
  if (error) lancar(error, 'Não foi possível continuar.');
  return data as AgendarEntrada;
}

export async function agendarCadastrar(
  link: string,
  dados: { nome: string; data_nascimento: string; whatsapp: string; email: string },
): Promise<AgendarEntrada> {
  const { data, error } = await supabase.rpc('agendar_cadastrar', { p_link: link, p_dados: dados });
  if (error) lancar(error, 'Não foi possível criar o cadastro.');
  return data as AgendarEntrada;
}

export async function agendarDisponibilidade(sessao: string, atendenteId: string): Promise<PortalDia[]> {
  const { data, error } = await supabase.rpc('agendar_disponibilidade', { p_sessao: sessao, p_atendente: atendenteId });
  if (error) lancar(error, 'Não foi possível carregar os horários.');
  return (data ?? []) as PortalDia[];
}

export async function agendarConfirmar(
  sessao: string,
  atendenteId: string,
  inicio: string,
  servicoId: number | null,
  obs: string,
  opcao?: string | null,
): Promise<AgendarConfirmado> {
  const { data, error } = await supabase.rpc('agendar_confirmar', {
    p_sessao: sessao,
    p_atendente: atendenteId,
    p_inicio: inicio,
    p_servico: servicoId,
    p_obs: obs || null,
    p_opcao: opcao || null,
  });
  if (error) lancar(error, 'Não foi possível agendar.');
  return data as AgendarConfirmado;
}

/* ───────── Painel ───────── */

export type AgendarLink = { id: string; token: string; ativo: boolean; created_at: string };

function origemSite(): string {
  return origemPublica();
}

/** Endereço curto: <plataforma>/<nome-da-casa>/agendar */
export function agendarUrlCurta(): string {
  return urlCasa('agendar');
}

export function agendarUrl(token: string): string {
  return `${origemSite()}/agendar/${token}`;
}

export async function fetchAgendarLink(): Promise<AgendarLink | null> {
  const { data, error } = await supabase
    .from('agendar_links')
    .select('id, token, ativo, created_at')
    .eq('ativo', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as AgendarLink | null) ?? null;
}

export async function regenerarAgendarLink(): Promise<AgendarLink> {
  const { error: e1 } = await supabase
    .from('agendar_links')
    .update({ ativo: false, updated_at: new Date().toISOString() })
    .eq('ativo', true);
  if (e1) throw new Error(e1.message);
  const b = new Uint8Array(18);
  crypto.getRandomValues(b);
  const token = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  const { data, error } = await supabase
    .from('agendar_links')
    .insert({ token, ativo: true })
    .select('id, token, ativo, created_at')
    .single();
  if (error) throw new Error(error.message);
  return data as AgendarLink;
}
