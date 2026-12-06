import { supabase } from '../lib/supabaseClient';
import { definirSlugCasa, origemPublica } from '../lib/plataforma';

/* ───────────────────────── Portal público (membro) ───────────────────────── */

export type PortalComunicado = { id: string; titulo: string; texto: string; fixado: boolean; publicado_em: string };
export type PortalEvento = {
  id: number;
  nome: string;
  data: string;
  hora: string | null;
  local: string | null;
  descricao: string | null;
  tipo: string | null;
};
export type PortalPublico = {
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
  comunicados?: PortalComunicado[];
  eventos?: PortalEvento[];
};

export type PortalDados = {
  pessoa: {
    nome: string;
    cpf: string | null;
    data_nascimento: string | null;
    data_entrada: string | null;
    contato: string | null;
    email: string | null;
    signo: string | null;
    obs?: string | null;
    tem_cpf?: boolean;
  } | null;
  cadastro?: PortalCadastro | null;
  mensalidades: Array<{ ano: number; mes: number; valor: number }>;
  cobrancas: Array<{ id: number; descricao: string | null; tipo: string | null; vencimento: string | null; saldo: number }>;
  atendimentos: Array<{ id: string; data: string; status: string; forma_pagamento: string | null; valor: number; itens: string[] }>;
  visitas: Array<{ id: string; data: string; resumo: string | null; valor: number | null; pago: boolean }>;
  agendamentos: Array<{
    id: string;
    inicio: string;
    fim: string | null;
    titulo: string;
    atendente: string | null;
    origem: string;
    pode_cancelar: boolean;
  }>;
  atendentes: Array<{ id: string; nome: string }>;
};

export type PortalOrisa = {
  orisa: string | null;
  qualidade: string | null;
  sobrenome: string | null;
  digina: string | null;
  reza: string | null;
} | null;

export type PortalCadastro = {
  orisas: {
    cabeca: PortalOrisa;
    corpo: PortalOrisa;
    passagem: PortalOrisa;
    saida: PortalOrisa;
    bori: string | null;
    iniciacao: string | null;
    feitura: string | null;
  } | null;
  orumale: Array<{
    orisa: string | null;
    qualidade: string | null;
    sobrenome: string | null;
    digina: string | null;
    data_feitura: string | null;
    historico: Array<{ data: string | null; descricao: string | null }>;
  }>;
  exus: Array<{ nome: string; data_feitura: string | null }>;
  umbanda: Array<{ nome: string; data_feitura: string | null }>;
};

export type PortalDadosPessoais = {
  nome: string;
  data_nascimento: string;
  /** Só dígitos; vazio = mantém o atual */
  cpf: string;
  contato: string;
  email: string;
  signo: string;
};

export async function portalAtualizarDados(sessao: string, dados: PortalDadosPessoais): Promise<string[]> {
  const { data, error } = await supabase.rpc('portal_atualizar_dados', { p_sessao: sessao, p_dados: dados });
  if (error) lancar(error, 'Não foi possível salvar.');
  return ((data as { mudou?: string[] } | null)?.mudou ?? []) as string[];
}

export type PortalDia = { data: string; horarios: Array<{ inicio: string; hora: string }> };

/** Sessão do membro: só na aba (sessionStorage), expira no servidor em 2h. */
const CHAVE_SESSAO = 'portal_sessao';

export function lerSessaoPortal(): string | null {
  try {
    return sessionStorage.getItem(CHAVE_SESSAO);
  } catch {
    return null;
  }
}

export function salvarSessaoPortal(s: string | null): void {
  try {
    if (s) sessionStorage.setItem(CHAVE_SESSAO, s);
    else sessionStorage.removeItem(CHAVE_SESSAO);
  } catch {
    /* sem storage: sessão vale só enquanto a página estiver aberta */
  }
}

function msgErro(e: { message?: string } | null | undefined, padrao: string): string {
  const m = String(e?.message ?? '').trim();
  return m || padrao;
}

export class SessaoExpiradaError extends Error {}

function lancar(error: { message?: string } | null, padrao: string): never {
  const m = msgErro(error, padrao);
  if (/Sessão expirada/i.test(m)) throw new SessaoExpiradaError(m);
  throw new Error(m);
}

export async function portalPublico(link: string): Promise<PortalPublico> {
  const { data, error } = await supabase.rpc('portal_publico', { p_link: link });
  if (error) lancar(error, 'Não foi possível abrir o portal.');
  return (data ?? { ok: false }) as PortalPublico;
}

export async function portalEntrar(
  link: string,
  cpf: string,
  nascimento: string,
): Promise<{ ok: boolean; erro?: string; sessao?: string; nome?: string }> {
  const { data, error } = await supabase.rpc('portal_entrar', { p_link: link, p_cpf: cpf, p_nascimento: nascimento });
  if (error) lancar(error, 'Não foi possível entrar agora.');
  return data as { ok: boolean; erro?: string; sessao?: string; nome?: string };
}

export async function portalSair(sessao: string): Promise<void> {
  await supabase.rpc('portal_sair', { p_sessao: sessao });
}

export async function portalMeusDados(sessao: string): Promise<PortalDados> {
  const { data, error } = await supabase.rpc('portal_meus_dados', { p_sessao: sessao });
  if (error) lancar(error, 'Não foi possível carregar seus dados.');
  return data as PortalDados;
}

export async function portalDisponibilidade(sessao: string, atendenteId: string): Promise<PortalDia[]> {
  const { data, error } = await supabase.rpc('portal_disponibilidade', { p_sessao: sessao, p_atendente: atendenteId });
  if (error) lancar(error, 'Não foi possível carregar os horários.');
  return (data ?? []) as PortalDia[];
}

export async function portalAgendar(
  sessao: string,
  atendenteId: string,
  inicio: string,
  obs: string,
): Promise<{ ok: boolean; inicio: string; fim: string; atendente: string; atendente_whatsapp?: string | null }> {
  const { data, error } = await supabase.rpc('portal_agendar', {
    p_sessao: sessao,
    p_atendente: atendenteId,
    p_inicio: inicio,
    p_obs: obs || null,
  });
  if (error) lancar(error, 'Não foi possível agendar.');
  return data as { ok: boolean; inicio: string; fim: string; atendente: string; atendente_whatsapp?: string | null };
}

export async function portalCancelar(sessao: string, id: string): Promise<void> {
  const { error } = await supabase.rpc('portal_cancelar', { p_sessao: sessao, p_id: id });
  if (error) lancar(error, 'Não foi possível cancelar.');
}

/* ───────────────────────── Painel (equipe) ───────────────────────── */

export type PortalLink = { id: string; token: string; ativo: boolean; created_at: string };

function origemSite(): string {
  return origemPublica();
}

export function portalUrl(token: string): string {
  return `${origemSite()}/portal/${token}`;
}

/** Endereço amigável: <plataforma>/<nome-da-casa> */
export function portalUrlSlug(slug: string): string {
  return `${origemSite()}/${slug}`;
}

export const SLUGS_RESERVADOS = [
  'sobre', 'eventos', 'catalogo', 'contato', 'cultos', 'termos-de-uso', 'politica-de-privacidade', 'login',
  'redefinir-senha', 'trocar-senha', 'cadastrar_membro', 'cadastro', 'pagar', 'portal', 'dashboard', 'static',
  'images', 'icons', 'api', 'admin', 'manifest', 'robots', 'sitemap', 'favicon', 'agendar',
  'associacao', 'cadastrar-casa', 'planos', 'entrar', 'sair', 'prototipo', 'app', 'www', 'suporte', 'ajuda',
];

/** "Ilê Àṣẹ de Oxum" → "ile-ase-de-oxum" */
export function gerarSlug(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
}

export function validarSlug(slug: string): string | null {
  if (slug.length < 3) return 'Use pelo menos 3 letras.';
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return 'Use só letras sem acento, números e hífen.';
  if (SLUGS_RESERVADOS.includes(slug)) return 'Esse endereço já é usado por outra página do site.';
  return null;
}

export async function fetchPortalSlug(): Promise<{ id: number; slug: string | null; nome: string | null } | null> {
  const { data, error } = await supabase
    .from('configuracoes_terreiro')
    .select('id, portal_slug, nome_ile')
    .order('id')
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const d = data as { id: number; portal_slug: string | null; nome_ile: string | null };
  return { id: d.id, slug: d.portal_slug, nome: d.nome_ile };
}

export async function salvarPortalSlug(id: number, slug: string): Promise<void> {
  const { error } = await supabase.from('configuracoes_terreiro').update({ portal_slug: slug }).eq('id', id);
  if (error) {
    if (/configuracoes_portal_slug_uniq|duplicate/.test(error.message)) throw new Error('Esse endereço já é de outra casa.');
    throw new Error(/portal_slug/.test(error.message) ? 'Endereço inválido ou reservado.' : error.message);
  }
  definirSlugCasa(slug);
}

/** Mostra só o começo e o fim do token: 3f9a••••••••c21b */
export function mascararToken(token: string): string {
  if (!token || token.length < 10) return '••••••••';
  return `${token.slice(0, 4)}••••••••${token.slice(-4)}`;
}

function tokenAleatorio(): string {
  const b = new Uint8Array(18);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export async function fetchPortalLink(): Promise<PortalLink | null> {
  const { data, error } = await supabase
    .from('portal_links')
    .select('id, token, ativo, created_at')
    .eq('ativo', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as PortalLink | null) ?? null;
}

export async function regenerarPortalLink(): Promise<PortalLink> {
  const { error: e1 } = await supabase
    .from('portal_links')
    .update({ ativo: false, updated_at: new Date().toISOString() })
    .eq('ativo', true);
  if (e1) throw new Error(e1.message);
  const { data, error } = await supabase
    .from('portal_links')
    .insert({ token: tokenAleatorio(), ativo: true })
    .select('id, token, ativo, created_at')
    .single();
  if (error) throw new Error(error.message);
  return data as PortalLink;
}

export type Comunicado = {
  id: string;
  titulo: string;
  texto: string;
  fixado: boolean;
  publicado: boolean;
  publicado_em: string;
  created_at: string;
};

export async function fetchComunicados(): Promise<Comunicado[]> {
  const { data, error } = await supabase
    .from('comunicados')
    .select('id, titulo, texto, fixado, publicado, publicado_em, created_at')
    .is('deleted_at', null)
    .order('fixado', { ascending: false })
    .order('publicado_em', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as Comunicado[];
}

export async function salvarComunicado(c: {
  id?: string | null;
  titulo: string;
  texto: string;
  fixado: boolean;
  publicado: boolean;
}): Promise<void> {
  const row = {
    titulo: c.titulo.trim(),
    texto: c.texto.trim(),
    fixado: c.fixado,
    publicado: c.publicado,
    updated_at: new Date().toISOString(),
  };
  const { error } = c.id
    ? await supabase.from('comunicados').update(row).eq('id', c.id)
    : await supabase.from('comunicados').insert(row);
  if (error) throw new Error(error.message);
}

export async function excluirComunicado(id: string): Promise<void> {
  const { error } = await supabase.from('comunicados').update({ deleted_at: new Date().toISOString() }).eq('id', id);
  if (error) throw new Error(error.message);
}

export type Atendente = {
  id: string;
  nome: string;
  user_id: string | null;
  ativo: boolean;
  ordem: number;
  whatsapp?: string | null;
};

export async function fetchAtendentes(incluirInativos = false): Promise<Atendente[]> {
  let q = supabase.from('agenda_atendentes').select('id, nome, user_id, ativo, ordem, whatsapp').is('deleted_at', null);
  if (!incluirInativos) q = q.eq('ativo', true);
  const { data, error } = await q.order('ordem').order('nome');
  if (error) throw new Error(error.message);
  return (data ?? []) as Atendente[];
}

export async function salvarAtendente(a: { id?: string | null; nome: string; ativo: boolean; ordem: number }): Promise<void> {
  const row = { nome: a.nome.trim(), ativo: a.ativo, ordem: a.ordem };
  const { error } = a.id
    ? await supabase.from('agenda_atendentes').update(row).eq('id', a.id)
    : await supabase.from('agenda_atendentes').insert(row);
  if (error) throw new Error(error.message);
}

export async function salvarWhatsappAtendente(id: string, whatsapp: string): Promise<void> {
  const d = whatsapp.replace(/\D/g, '');
  const { error } = await supabase.from('agenda_atendentes').update({ whatsapp: d || null }).eq('id', id);
  if (error) throw new Error(/whatsapp/.test(error.message) ? 'WhatsApp inválido: use DDD e número.' : error.message);
}

/** Número para wa.me: só dígitos, com 55 na frente se vier sem o país. */
export function numeroWhatsapp(v: string | null | undefined): string | null {
  const d = String(v ?? '').replace(/\D/g, '');
  if (d.length < 10) return null;
  return d.length <= 11 ? `55${d}` : d;
}

/** Vincula (ou desvincula, com null) o zelador a um acesso do sistema. */
export async function vincularAtendente(id: string, userId: string | null): Promise<void> {
  if (userId) {
    // um acesso só pode estar em um zelador
    const { error: e0 } = await supabase.from('agenda_atendentes').update({ user_id: null }).eq('user_id', userId).neq('id', id);
    if (e0) throw new Error(e0.message);
  }
  const { error } = await supabase.from('agenda_atendentes').update({ user_id: userId }).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function excluirAtendente(id: string): Promise<void> {
  const { error } = await supabase.from('agenda_atendentes').update({ deleted_at: new Date().toISOString(), ativo: false }).eq('id', id);
  if (error) throw new Error(error.message);
}

export type ConfigPortal = {
  portal_hora_inicio: string;
  portal_hora_fim: string;
  portal_duracao_min: number;
  portal_dias: number[];
  portal_antecedencia_horas: number;
  portal_janela_dias: number;
  portal_agendamento_ativo: boolean;
};

const CAMPOS_CFG =
  'id, portal_hora_inicio, portal_hora_fim, portal_duracao_min, portal_dias, portal_antecedencia_horas, portal_janela_dias, portal_agendamento_ativo';

export async function fetchConfigPortal(): Promise<(ConfigPortal & { id: number }) | null> {
  const { data, error } = await supabase.from('configuracoes_terreiro').select(CAMPOS_CFG).order('id').limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const d = data as ConfigPortal & { id: number };
  return {
    id: d.id,
    portal_hora_inicio: String(d.portal_hora_inicio ?? '09:00').slice(0, 5),
    portal_hora_fim: String(d.portal_hora_fim ?? '18:00').slice(0, 5),
    portal_duracao_min: Number(d.portal_duracao_min ?? 60),
    portal_dias: Array.isArray(d.portal_dias) ? d.portal_dias.map(Number) : [1, 2, 3, 4, 5, 6],
    portal_antecedencia_horas: Number(d.portal_antecedencia_horas ?? 24),
    portal_janela_dias: Number(d.portal_janela_dias ?? 45),
    portal_agendamento_ativo: d.portal_agendamento_ativo !== false,
  };
}

export async function salvarConfigPortal(id: number, cfg: ConfigPortal): Promise<void> {
  const { error } = await supabase.from('configuracoes_terreiro').update(cfg).eq('id', id);
  if (error) throw new Error(error.message);
}
