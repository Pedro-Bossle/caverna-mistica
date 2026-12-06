/**
 * Regras do banco no modo de teste, espelhando supabase/migrations/20261201120000_esquema_multicasa.sql:
 * tabelas por casa, valores padrão, colunas geradas e gatilhos (caixa, clientes, saldo).
 */
import { agoraIso, hojeIso, proximoId, Row, tabela, uuid } from './store';

/** Tabelas com terreiro_id (cada casa só vê as suas linhas). */
export const TABELAS_DA_CASA = new Set([
  'pessoas', 'orixas', 'qualidades', 'sobrenomes_orisa', 'cadastro_orixas', 'orumale', 'historico_orunmila', 'exus', 'umbanda',
  'eventos', 'catalogo', 'clientes', 'cliente_visitas', 'orcamentos', 'orcamento_itens', 'cobrancas', 'cobranca_pagamentos',
  'mensalidades', 'caixa_categorias', 'caixa_lancamentos', 'agenda_categorias', 'agenda_atendentes', 'agenda_compromissos',
  'atendimentos', 'atendimento_itens', 'membro_cadastro_links', 'membro_cadastro_pendentes', 'dashboard_notificacoes',
  'comunicados', 'portal_links', 'agendar_links', 'configuracoes_terreiro', 'audit_log', 'push_assinaturas',
  'portal_sessoes', 'agendar_sessoes', 'portal_tentativas',
]);

/** Tabelas por usuário (sem casa). */
export const TABELAS_DO_USUARIO = new Set(['dashboard_tutorials', 'password_change_required']);

/** Ids numéricos (identity/serial); as demais usam uuid. */
const ID_NUMERICO = new Set(['eventos', 'catalogo', 'cobrancas', 'orixas', 'qualidades', 'portal_tentativas']);

/** Chave primária quando não é "id". */
export function chavePrimaria(t: string): string[] {
  if (t === 'profiles' || t === 'password_change_required' || t === 'associacao_admins') return ['user_id'];
  if (t === 'configuracoes_terreiro') return ['terreiro_id'];
  if (t === 'portal_sessoes' || t === 'agendar_sessoes') return ['token_hash'];
  return ['id'];
}

/** Restrições de unicidade verificadas no insert/upsert. */
const UNICAS: Record<string, string[][]> = {
  mensalidades: [['pessoa_id', 'ano', 'mes']],
  dashboard_tutorials: [['user_id', 'screen']],
  configuracoes_terreiro: [['portal_slug']],
  caixa_categorias: [['terreiro_id', 'nome']],
  agenda_categorias: [['terreiro_id', 'nome']],
  orixas: [['terreiro_id', 'nome']],
  push_assinaturas: [['endpoint']],
};

export function unicas(t: string): string[][] {
  return UNICAS[t] ?? [];
}

function padroes(t: string): Row {
  const agora = agoraIso();
  const base: Row = { created_at: agora };
  const comum: Record<string, Row> = {
    pessoas: { deleted_at: null },
    eventos: { tipo: 'umbanda', deleted_at: null, nome: '' },
    catalogo: { ordem: 0, deleted_at: null },
    clientes: { deleted_at: null, updated_at: agora },
    cliente_visitas: { data: hojeIso(), pago: false, deleted_at: null },
    orcamentos: { status: 'rascunho', total: 0, deleted_at: null, updated_at: agora },
    orcamento_itens: { valor: 0, quantidade: 1 },
    cobrancas: { tipo: 'mensalidade', valor_pago: 0, deleted_at: null },
    mensalidades: { status: 'aberto', valor: 20, sem_caixa: false, updated_at: agora },
    caixa_categorias: { tipo: 'ambos', ativo: true, ordem: 0, deleted_at: null, updated_at: agora },
    caixa_lancamentos: { data: hojeIso(), categoria: 'Outro', origem: 'manual', deleted_at: null, updated_at: agora },
    agenda_categorias: { cor: '#2e5a44', ordem: 0, ativo: true, deleted_at: null, updated_at: agora },
    agenda_atendentes: { ativo: true, ordem: 0, deleted_at: null },
    agenda_compromissos: { tipo: 'atendimento', origem: 'painel', deleted_at: null, updated_at: agora },
    atendimentos: { inicio: agora, status: 'em_andamento', total: 0, deleted_at: null, updated_at: agora },
    atendimento_itens: { valor: 0, quantidade: 1 },
    membro_cadastro_links: { ativo: true, updated_at: agora },
    membro_cadastro_pendentes: { status: 'pendente', payload: {}, deleted_at: null },
    dashboard_notificacoes: { tipo: 'membro_cadastro', lida: false, deleted_at: null },
    comunicados: { texto: '', fixado: false, publicado: true, publicado_em: agora, deleted_at: null, updated_at: agora },
    portal_links: { ativo: true, updated_at: agora },
    agendar_links: { ativo: true, updated_at: agora },
    profiles: { role: 'user', is_admin: false, ativo: true, permissions: {}, updated_at: agora },
    dashboard_tutorials: { completed_at: agora },
    password_change_required: { required_at: agora, completed_at: null },
    historico_orunmila: { updated_at: agora },
    configuracoes_terreiro: {
      id: 1, mensalidade_valor: 20, portal_hora_inicio: '09:00:00', portal_hora_fim: '18:00:00', portal_duracao_min: 60,
      portal_dias: [1, 2, 3, 4, 5, 6], portal_antecedencia_horas: 24, portal_janela_dias: 45, portal_agendamento_ativo: true,
      updated_at: agora,
    },
    terreiros: { status: 'aguardando', linhas: [], updated_at: agora },
  };
  return { ...base, ...(comum[t] ?? {}) };
}

/** Linha nova com padrões, id e casa (quando a tabela é da casa). */
export function completarNova(t: string, linha: Row, terreiroId: string | null, userId: string | null): Row {
  const r: Row = { ...padroes(t), ...linha };
  const pk = chavePrimaria(t);
  if (pk[0] === 'id' && (r.id === undefined || r.id === null)) r.id = ID_NUMERICO.has(t) ? proximoId(t) : uuid();
  if (TABELAS_DA_CASA.has(t) && !r.terreiro_id && terreiroId) r.terreiro_id = terreiroId;
  if (t === 'profiles' && r.terreiro_id === undefined) r.terreiro_id = terreiroId;
  for (const c of ['created_by']) if (r[c] === undefined && userId && ['eventos', 'agenda_compromissos', 'atendimentos', 'cliente_visitas', 'orcamentos', 'caixa_lancamentos', 'comunicados', 'membro_cadastro_links', 'portal_links', 'agendar_links'].includes(t)) r[c] = userId;
  return calcular(t, r);
}

/** Colunas geradas. */
export function calcular(t: string, r: Row): Row {
  if (t === 'cobrancas') r.valor_saldo = Number(r.valor_total ?? 0) - Number(r.valor_pago ?? 0);
  return r;
}

/** Erro no formato do PostgREST. */
export class ErroBanco extends Error {
  code: string;
  details: string | null;
  hint: string | null;
  constructor(message: string, code = 'P0001') {
    super(message);
    this.code = code;
    this.details = null;
    this.hint = null;
  }
}

export function validar(t: string, r: Row): void {
  if (t === 'pessoas' && r.cpf != null && !/^[0-9]{11}$/.test(String(r.cpf))) {
    throw new ErroBanco('new row for relation "pessoas" violates check constraint "pessoas_cpf_formato"', '23514');
  }
  if (t === 'pessoas' && r.cpf && !r.deleted_at) {
    const dup = tabela('pessoas').some((p) => p.id !== r.id && p.terreiro_id === r.terreiro_id && p.cpf === r.cpf && !p.deleted_at);
    if (dup) throw new ErroBanco('duplicate key value violates unique constraint "pessoas_cpf_uniq"', '23505');
  }
  if (t === 'configuracoes_terreiro' && r.portal_slug != null) {
    const s = String(r.portal_slug);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s) || s.length < 3 || s.length > 60 || SLUGS_RESERVADOS.has(s)) {
      throw new ErroBanco('new row violates check constraint "configuracoes_portal_slug_formato" (portal_slug)', '23514');
    }
  }
  if (t === 'agenda_atendentes' && r.whatsapp != null && !/^[0-9]{10,13}$/.test(String(r.whatsapp))) {
    throw new ErroBanco('WhatsApp inválido', '23514');
  }
  if (t === 'configuracoes_terreiro' && r.whatsapp != null && !/^[0-9]{10,13}$/.test(String(r.whatsapp))) {
    throw new ErroBanco('WhatsApp inválido', '23514');
  }
}

export const SLUGS_RESERVADOS = new Set([
  'sobre', 'eventos', 'catalogo', 'contato', 'cultos', 'termos-de-uso', 'politica-de-privacidade', 'login', 'redefinir-senha',
  'trocar-senha', 'cadastrar_membro', 'cadastro', 'pagar', 'portal', 'dashboard', 'static', 'images', 'icons', 'api', 'admin',
  'manifest', 'robots', 'sitemap', 'favicon', 'agendar', 'associacao', 'cadastrar-casa', 'planos', 'entrar', 'sair', 'prototipo',
  'app', 'www', 'suporte', 'ajuda',
]);

/* ───────────────────────── Gatilhos ───────────────────────── */

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function caixaPor(col: string, id: unknown): Row | undefined {
  return tabela('caixa_lancamentos').find((c) => c[col] === id);
}

function removerCaixa(col: string, id: unknown): void {
  const t = tabela('caixa_lancamentos');
  for (let i = t.length - 1; i >= 0; i -= 1) if (t[i][col] === id) t.splice(i, 1);
}

function gravarCaixa(col: string, id: unknown, dados: Row, userId: string | null): void {
  const existente = caixaPor(col, id);
  if (existente) {
    Object.assign(existente, dados, { updated_at: agoraIso(), deleted_at: null });
  } else {
    tabela('caixa_lancamentos').push(
      completarNova('caixa_lancamentos', { ...dados, tipo: 'entrada', [col]: id, created_by: userId }, dados.terreiro_id, userId),
    );
  }
}

function nomePessoa(id: unknown): string | null {
  return tabela('pessoas').find((p) => p.id === id)?.nome ?? null;
}

function modalidade(f: unknown): string {
  return String(f ?? '').trim() || 'Pix';
}

/** Mensalidade paga (e não "sem caixa") vira entrada no caixa; reaberta, sai do caixa. */
function syncMensalidade(m: Row, userId: string | null, apagada = false): void {
  if (apagada || m.status !== 'pago' || m.sem_caixa) {
    removerCaixa('mensalidade_id', m.id);
    return;
  }
  const nome = nomePessoa(m.pessoa_id);
  gravarCaixa('mensalidade_id', m.id, {
    terreiro_id: m.terreiro_id,
    data: m.data_pagamento || hojeIso(),
    categoria: 'Mensalidade',
    descricao: `${(nome || '').trim() || 'Membro'} - Mensalidade ${MESES[Number(m.mes) - 1]}/${m.ano}`,
    valor: Number(m.valor),
    forma_pagamento: modalidade(m.forma_pagamento),
    pessoa_id: m.pessoa_id,
    membro_nome: nome,
    origem: 'mensalidade',
  }, userId);
}

function syncPagamento(p: Row, userId: string | null, apagado = false): void {
  if (apagado) {
    removerCaixa('pagamento_id', p.id);
    return;
  }
  const nome = nomePessoa(p.pessoa_id);
  const cob = tabela('cobrancas').find((c) => c.id === p.cobranca_id);
  const tipo = String(cob?.tipo ?? '').trim().toLowerCase();
  const categoria = tipo === 'mensalidade' ? 'Mensalidade' : tipo === 'obrigacao' ? 'Cobrança' : tipo === 'outros' || !tipo ? 'Outro' : String(cob?.tipo).trim();
  gravarCaixa('pagamento_id', p.id, {
    terreiro_id: p.terreiro_id,
    data: String(p.data_pagamento || hojeIso()).slice(0, 10),
    categoria,
    descricao: `${(nome || '').trim() || 'Membro'} - ${String(cob?.descricao ?? '').trim() || 'Cobrança'}`,
    valor: Number(p.valor),
    forma_pagamento: modalidade(p.forma_pagamento),
    pessoa_id: p.pessoa_id,
    membro_nome: nome,
    origem: 'pagamento',
  }, userId);
}

function atualizarValorPago(cobrancaId: unknown): void {
  const cob = tabela('cobrancas').find((c) => c.id === cobrancaId);
  if (!cob) return;
  cob.valor_pago = tabela('cobranca_pagamentos')
    .filter((p) => p.cobranca_id === cobrancaId)
    .reduce((s, p) => s + Number(p.valor || 0), 0);
  calcular('cobrancas', cob);
}

function syncVisita(v: Row, userId: string | null, apagada = false): void {
  if (apagada || v.deleted_at || v.pago !== true || v.valor == null || Number(v.valor) <= 0) {
    removerCaixa('visita_id', v.id);
    return;
  }
  const nome = tabela('clientes').find((c) => c.id === v.cliente_id)?.nome ?? null;
  gravarCaixa('visita_id', v.id, {
    terreiro_id: v.terreiro_id,
    data: v.data || hojeIso(),
    categoria: 'Atendimento',
    descricao: `${(nome || '').trim() || 'Cliente'} - ${String(v.resumo ?? '').trim() || 'Atendimento'}`,
    valor: Number(v.valor),
    forma_pagamento: modalidade(v.forma_pagamento),
    membro_nome: nome,
    origem: 'visita',
  }, v.created_by ?? userId);
}

/** Lançamento de mensalidade apagado do caixa reabre a mensalidade. */
function caixaApagado(c: Row): void {
  let mid = c.mensalidade_id;
  if (!mid && c.descricao) {
    const m = /Mensalidade\s+([A-Za-zÇç]{3})\/(\d{4})/i.exec(String(c.descricao));
    if (m) {
      const mes = MESES.findIndex((x) => x.toLowerCase() === m[1].toLowerCase()) + 1;
      const nome = String(c.membro_nome || String(c.descricao).split(' - ')[0] || '').trim().toLowerCase();
      const alvo = tabela('mensalidades').find((x) => {
        if (x.terreiro_id !== c.terreiro_id || x.ano !== Number(m[2]) || x.mes !== mes) return false;
        if (c.pessoa_id) return x.pessoa_id === c.pessoa_id;
        return String(nomePessoa(x.pessoa_id) ?? '').trim().toLowerCase() === nome;
      });
      mid = alvo?.id;
    }
  }
  const mens = tabela('mensalidades').find((x) => x.id === mid && x.terreiro_id === c.terreiro_id && x.status === 'pago');
  if (mens) Object.assign(mens, { status: 'aberto', data_pagamento: null, forma_pagamento: null, updated_at: agoraIso() });
}

/** Todo membro também é cliente da mesma casa. */
function syncCliente(p: Row, apagada = false): void {
  const clientes = tabela('clientes');
  if (apagada || p.deleted_at) {
    clientes.filter((c) => c.pessoa_id === p.id && !c.deleted_at).forEach((c) => Object.assign(c, { deleted_at: agoraIso(), updated_at: agoraIso() }));
    return;
  }
  const wa = String(p.contato ?? '').replace(/\D/g, '') || null;
  const email = String(p.email ?? '').trim().toLowerCase() || null;
  let cli: Row | undefined = clientes.filter((c) => c.pessoa_id === p.id).sort((a, b) => (a.deleted_at ? 1 : 0) - (b.deleted_at ? 1 : 0))[0];
  if (cli) {
    Object.assign(cli, { nome: p.nome, data_nascimento: p.data_nascimento, whatsapp: wa ?? cli.whatsapp, email: p.email ?? cli.email, deleted_at: null, updated_at: agoraIso() });
    return;
  }
  const livres = clientes.filter((c) => c.terreiro_id === p.terreiro_id && !c.deleted_at && !c.pessoa_id);
  cli = (email && livres.find((c) => String(c.email ?? '').trim().toLowerCase() === email)) || undefined;
  if (!cli && wa && wa.length >= 10) {
    cli = livres.find((c) => {
      const d = String(c.whatsapp ?? '').replace(/\D/g, '');
      return d.length >= 10 && (d === wa || d.slice(-9) === wa.slice(-9));
    });
  }
  if (cli) {
    Object.assign(cli, { pessoa_id: p.id, nome: p.nome, data_nascimento: p.data_nascimento ?? cli.data_nascimento, whatsapp: wa ?? cli.whatsapp, email: p.email ?? cli.email, updated_at: agoraIso() });
    return;
  }
  clientes.push(completarNova('clientes', { nome: p.nome, data_nascimento: p.data_nascimento ?? null, whatsapp: wa, email: p.email ?? null, obs: String(p.obs ?? '').trim() || null, pessoa_id: p.id }, p.terreiro_id, null));
}

/** Acesso novo vincula o zelador sem acesso cujo primeiro nome confere. */
function vincularAtendente(perfil: Row): void {
  if (perfil.ativo === false || !perfil.terreiro_id) return;
  const atds = tabela('agenda_atendentes');
  if (atds.some((a) => a.user_id === perfil.user_id && !a.deleted_at)) return;
  const tokens = normNome(`${perfil.nome_exibicao ?? ''} ${perfil.nome ?? ''}`).split(' ');
  const alvo = atds
    .filter((a) => a.terreiro_id === perfil.terreiro_id && !a.user_id && !a.deleted_at)
    .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
    .find((a) => {
      const primeiro = normNome(a.nome).split(' ')[0];
      return primeiro.length >= 3 && tokens.includes(primeiro);
    });
  if (alvo) alvo.user_id = perfil.user_id;
}

export function normNome(p: unknown): string {
  return String(p ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Roda os gatilhos depois de gravar. */
export function depoisDeGravar(t: string, op: 'insert' | 'update' | 'delete', nova: Row | null, velha: Row | null, userId: string | null): void {
  const r = (nova ?? velha) as Row;
  switch (t) {
    case 'mensalidades':
      syncMensalidade(r, userId, op === 'delete');
      break;
    case 'cobranca_pagamentos':
      syncPagamento(r, userId, op === 'delete');
      atualizarValorPago(r.cobranca_id);
      if (velha && nova && velha.cobranca_id !== nova.cobranca_id) atualizarValorPago(velha.cobranca_id);
      break;
    case 'cobrancas':
      if (op === 'delete') {
        const pags = tabela('cobranca_pagamentos');
        for (let i = pags.length - 1; i >= 0; i -= 1) if (pags[i].cobranca_id === r.id) {
          removerCaixa('pagamento_id', pags[i].id);
          pags.splice(i, 1);
        }
      }
      break;
    case 'cliente_visitas':
      syncVisita(r, userId, op === 'delete');
      break;
    case 'caixa_lancamentos':
      if (op === 'delete' || (op === 'update' && nova?.deleted_at && !velha?.deleted_at)) caixaApagado(r);
      break;
    case 'pessoas':
      syncCliente(r, op === 'delete');
      if (op === 'delete') {
        for (const filha of ['cadastro_orixas', 'orumale', 'exus', 'umbanda', 'mensalidades', 'cobranca_pagamentos']) {
          const lista = tabela(filha);
          for (let i = lista.length - 1; i >= 0; i -= 1) if (lista[i].pessoa_id === r.id) lista.splice(i, 1);
        }
      }
      break;
    case 'profiles':
      if (op !== 'delete') vincularAtendente(r);
      break;
    case 'atendimentos':
      if (op === 'delete') {
        const itens = tabela('atendimento_itens');
        for (let i = itens.length - 1; i >= 0; i -= 1) if (itens[i].atendimento_id === r.id) itens.splice(i, 1);
      }
      break;
    case 'orcamentos':
      if (op === 'delete') {
        const itens = tabela('orcamento_itens');
        for (let i = itens.length - 1; i >= 0; i -= 1) if (itens[i].orcamento_id === r.id) itens.splice(i, 1);
      }
      break;
    case 'orumale':
      if (op === 'delete') {
        const h = tabela('historico_orunmila');
        for (let i = h.length - 1; i >= 0; i -= 1) if (h[i].orumale_id === r.id) h.splice(i, 1);
      }
      break;
    default:
      break;
  }
}

/** Antes de gravar (validações de gatilho). */
export function antesDeGravar(t: string, r: Row): void {
  if (t === 'orumale' && r.qualidade_id != null) {
    const ok = tabela('qualidades').some((q) => String(q.id) === String(r.qualidade_id) && String(q.orixa_id) === String(r.orixa_id));
    if (!ok) throw new ErroBanco('Qualidade não pertence ao orixá');
  }
  if (['configuracoes_terreiro', 'historico_orunmila', 'profiles', 'terreiros'].includes(t)) r.updated_at = agoraIso();
}
