/**
 * Funções do banco (supabase.rpc) no modo de teste. Mesma lógica das funções SQL em
 * supabase/migrations/20261201120000_esquema_multicasa.sql, presas à casa do link ou do login.
 */
import modelo from './modeloOrixas.json';
import { agoraIso, hojeIso, Row, salvar, tabela, token, uuid } from './store';
import { completarNova, depoisDeGravar, ErroBanco, normNome, SLUGS_RESERVADOS } from './regras';
import { ehAdminDaCasa, ehAssociacao, terreiroDoUsuario, terreiroLiberado, usuarioLogadoId } from './contexto';

const da = (t: string, tid: string) => tabela(t).filter((r) => r.terreiro_id === tid);
const vivo = (r: Row) => !r.deleted_at;

function inserir(t: string, linha: Row, tid: string | null): Row {
  const r = completarNova(t, linha, tid, usuarioLogadoId());
  tabela(t).push(r);
  depoisDeGravar(t, 'insert', r, null, usuarioLogadoId());
  return r;
}

function notificar(tid: string, tipo: string, titulo: string, corpo: string, entity: unknown): void {
  inserir('dashboard_notificacoes', { tipo, titulo, corpo, entity_id: entity, lida: false }, tid);
}

function erro(msg: string): never {
  throw new ErroBanco(msg, 'P0001');
}

function config(tid: string): Row {
  return tabela('configuracoes_terreiro').find((c) => c.terreiro_id === tid) ?? {};
}

function dataHoraBr(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()} às ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function endereco(c: Row): string | null {
  return [c.logradouro, c.numero, c.bairro].filter((x) => String(x ?? '').trim()).join(', ') || null;
}

function ileJson(c: Row): Row {
  return {
    nome: c.nome_ile ?? null, logo: c.logo_base64 ?? null, cidade: c.cidade ?? null, uf: c.uf ?? null, slug: c.portal_slug,
    whatsapp: c.whatsapp ?? null, endereco: endereco(c), agendamento_ativo: c.portal_agendamento_ativo !== false,
  };
}

/* ───────── Casa pelo link ───────── */

function porSlug(slug: unknown): string | null {
  const s = String(slug ?? '').trim().toLowerCase();
  const c = tabela('configuracoes_terreiro').find((x) => x.portal_slug === s);
  return c && terreiroLiberado(c.terreiro_id) ? c.terreiro_id : null;
}

function porLink(tabelaLinks: string, link: unknown): string | null {
  const l = tabela(tabelaLinks).find((x) => x.token === link && x.ativo);
  let tid: string | null = l?.terreiro_id ?? null;
  if (!tid) {
    tid = porSlug(link);
    if (tid && !tabela(tabelaLinks).some((x) => x.terreiro_id === tid && x.ativo)) tid = null;
  }
  return tid && terreiroLiberado(tid) ? tid : null;
}

function cadastroLink(link: unknown): { linkId: string; tid: string } | null {
  let l = tabela('membro_cadastro_links').find((x) => x.token === link && x.ativo);
  if (!l) {
    const tid = porSlug(link);
    if (tid) l = da('membro_cadastro_links', tid).filter((x) => x.ativo).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
  }
  if (!l || !terreiroLiberado(l.terreiro_id)) return null;
  return { linkId: l.id, tid: l.terreiro_id };
}

function sessaoPortal(s: unknown): { pessoa: Row; tid: string } {
  const sess = tabela('portal_sessoes').find((x) => x.token_hash === s && new Date(x.expira_em) > new Date());
  const pessoa = sess && tabela('pessoas').find((p) => p.id === sess.pessoa_id && vivo(p));
  if (!sess || !pessoa || !terreiroLiberado(sess.terreiro_id)) erro('Sessão expirada. Entre novamente com CPF ou e-mail e a data de nascimento.');
  return { pessoa, tid: sess.terreiro_id };
}

function sessaoAgendar(s: unknown): { cliente: Row; tid: string } {
  const sess = tabela('agendar_sessoes').find((x) => x.token_hash === s && new Date(x.expira_em) > new Date());
  const cliente = sess && tabela('clientes').find((c) => c.id === sess.cliente_id && vivo(c));
  if (!sess || !cliente || !terreiroLiberado(sess.terreiro_id)) erro('Sessão expirada. Comece o agendamento de novo.');
  return { cliente, tid: sess.terreiro_id };
}

function tentativas(tid: string, chave: string): { porChave: number; geral: number } {
  const t = tabela('portal_tentativas');
  const limite2d = Date.now() - 2 * 86_400_000;
  for (let i = t.length - 1; i >= 0; i -= 1) if (new Date(t[i].created_at).getTime() < limite2d) t.splice(i, 1);
  const q15 = Date.now() - 15 * 60_000;
  const q10 = Date.now() - 10 * 60_000;
  return {
    porChave: t.filter((x) => x.chave === chave && !x.sucesso && new Date(x.created_at).getTime() > q15).length,
    geral: t.filter((x) => x.terreiro_id === tid && !x.sucesso && new Date(x.created_at).getTime() > q10).length,
  };
}

/* ───────── Horários livres ───────── */

function minutos(h: unknown, padrao: string): number {
  const [hh, mm] = String(h || padrao).split(':').map(Number);
  return hh * 60 + (mm || 0);
}

function slots(tid: string, atendenteId: unknown, de: Date, dias: number): Array<{ inicio: Date; fim: Date }> {
  const c = config(tid);
  const atd = da('agenda_atendentes', tid).find((a) => a.id === atendenteId && a.ativo && vivo(a));
  if (!atd || c.portal_agendamento_ativo === false) return [];
  const hi = minutos(c.portal_hora_inicio, '09:00');
  const hf = minutos(c.portal_hora_fim, '18:00');
  const dur = Math.max(Number(c.portal_duracao_min) || 60, 15);
  const diasSemana: number[] = c.portal_dias ?? [1, 2, 3, 4, 5, 6];
  const minimo = Date.now() + (Number(c.portal_antecedencia_horas ?? 24)) * 3_600_000;
  const comps = da('agenda_compromissos', tid).filter(vivo);
  const eventos = da('eventos', tid).filter(vivo);
  const out: Array<{ inicio: Date; fim: Date }> = [];
  for (let i = 0; i <= dias; i += 1) {
    const dia = new Date(de.getFullYear(), de.getMonth(), de.getDate() + i);
    const iso = ((dia.getDay() + 6) % 7) + 1;
    if (!diasSemana.includes(iso)) continue;
    const diaStr = hojeIso(dia);
    const eventosDia = eventos.filter((e) => e.data === diaStr);
    for (let m = hi; m + dur <= hf; m += dur) {
      const ini = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), 0, m);
      const fim = new Date(ini.getTime() + dur * 60_000);
      if (ini.getTime() < minimo) continue;
      const ocupado = comps.some((cp) => {
        const ci = new Date(cp.inicio).getTime();
        const cf = cp.fim ? new Date(cp.fim).getTime() : ci + 3_600_000;
        if (!(ci < fim.getTime() && cf > ini.getTime())) return false;
        return cp.atendente_id === atd.id || (!cp.atendente_id && (!cp.atribuido_user_id || cp.atribuido_user_id === atd.user_id));
      });
      if (ocupado) continue;
      const temEvento = eventosDia.some((e) => {
        if (!e.hora) return true;
        const inicioEvento = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), 0, minutos(e.hora, '00:00') - 60);
        return inicioEvento.getTime() < fim.getTime();
      });
      if (temEvento) continue;
      out.push({ inicio: ini, fim });
    }
  }
  return out;
}

function disponibilidade(tid: string, atendente: unknown): Row[] {
  const janela = Math.min(Math.max(Number(config(tid).portal_janela_dias) || 45, 1), 120);
  const porDia = new Map<string, Row[]>();
  for (const s of slots(tid, atendente, new Date(), janela)) {
    const d = hojeIso(s.inicio);
    if (!porDia.has(d)) porDia.set(d, []);
    porDia.get(d)!.push({ inicio: s.inicio.toISOString(), hora: `${String(s.inicio.getHours()).padStart(2, '0')}:${String(s.inicio.getMinutes()).padStart(2, '0')}` });
  }
  return [...porDia.entries()].map(([data, horarios]) => ({ data, horarios }));
}

function fimDoSlot(tid: string, atendente: unknown, inicio: string): Date | null {
  const alvo = new Date(inicio).getTime();
  const d = new Date(inicio);
  const s = slots(tid, atendente, new Date(d.getFullYear(), d.getMonth(), d.getDate()), 0).find((x) => x.inicio.getTime() === alvo);
  return s?.fim ?? null;
}

/* ───────── Catálogo ───────── */

function variacoes(raw: unknown, valor: number): Array<{ nome: string; valor: number }> {
  const s = String(raw ?? '').trim();
  if (!s) return [];
  try {
    const j = JSON.parse(s);
    if (Array.isArray(j)) {
      return j
        .map((e) => (typeof e === 'object' && e ? { nome: String(e.nome ?? '').trim(), valor: e.valor === '' || e.valor == null ? valor : Number(e.valor) } : { nome: String(e).trim(), valor }))
        .filter((e) => e.nome);
    }
    if (j && typeof j === 'object') return Object.entries(j).map(([k, v]) => ({ nome: k, valor: v === '' || v == null ? valor : Number(v) }));
  } catch {
    /* lista separada por vírgula */
  }
  return s.split(',').map((x) => x.trim()).filter(Boolean).map((nome) => ({ nome, valor }));
}

/* ───────── Ficha do membro (portal) ───────── */

function nomeDe(t: string, id: unknown): string | null {
  return id == null ? null : tabela(t).find((x) => String(x.id) === String(id))?.nome ?? null;
}

function orisa(orixa: unknown, qual: unknown, sob: unknown, digina: unknown, reza: unknown): Row | null {
  if (orixa == null && !String(digina ?? '')) return null;
  return {
    orisa: nomeDe('orixas', orixa), qualidade: nomeDe('qualidades', qual), sobrenome: nomeDe('sobrenomes_orisa', sob),
    digina: String(digina ?? '').trim() || null, reza: String(reza ?? '').trim() || null,
  };
}

function fichaCompleta(pessoaId: string): Row {
  const c = tabela('cadastro_orixas').find((x) => x.pessoa_id === pessoaId);
  return {
    orisas: c ? {
      cabeca: orisa(c.orixa_cabeca_id, c.qualidade_cabeca_id, c.sobrenome_orisa_cabeca, c.digina_cabeca, c.orixa_cabeca_reza),
      corpo: orisa(c.orixa_corpo_id, c.qualidade_corpo_id, c.sobrenome_orisa_corpo, c.digina_corpo, c.orixa_corpo_reza),
      passagem: orisa(c.orixa_passagem_id, c.qualidade_passagem_id, c.sobrenome_orisa_passagem, c.digina_passagem, c.orixa_passagem_reza),
      saida: orisa(c.orixa_saida_id, c.qualidade_saida_id, c.sobrenome_orisa_saida, c.digina_saida, c.orixa_saida_reza),
      bori: c.data_feitura_bori ?? null, iniciacao: c.data_iniciacao ?? null, feitura: c.data_feitura ?? null,
    } : null,
    orumale: tabela('orumale').filter((o) => o.pessoa_id === pessoaId).map((o) => ({
      orisa: nomeDe('orixas', o.orixa_id), qualidade: nomeDe('qualidades', o.qualidade_id), sobrenome: nomeDe('sobrenomes_orisa', o.sobrenome_orisa_id),
      digina: String(o.digina ?? '').trim() || null, data_feitura: o.data_feitura ?? null,
      historico: tabela('historico_orunmila').filter((h) => h.orumale_id === o.id).sort((a, b) => String(a.data).localeCompare(String(b.data))).map((h) => ({ data: h.data, descricao: h.descricao })),
    })),
    exus: tabela('exus').filter((e) => e.pessoa_id === pessoaId && String(e.exu_nome ?? '').trim()).sort((a, b) => (a.exu_ordem ?? 99) - (b.exu_ordem ?? 99)).map((e) => ({ nome: e.exu_nome, data_feitura: e.data_feitura ?? null })),
    umbanda: tabela('umbanda').filter((u) => u.pessoa_id === pessoaId && String(u.umbanda_nome ?? '').trim()).sort((a, b) => (a.umbanda_ordem ?? 99) - (b.umbanda_ordem ?? 99)).map((u) => ({ nome: u.umbanda_nome, data_feitura: u.data_feitura ?? null })),
  };
}

function clienteDaPessoa(tid: string, p: Row): string {
  const c = da('clientes', tid).filter((x) => x.pessoa_id === p.id && vivo(x))[0];
  if (c) return c.id;
  return inserir('clientes', { nome: p.nome, data_nascimento: p.data_nascimento, whatsapp: p.contato, email: p.email, pessoa_id: p.id }, tid).id;
}

/* ───────── Casa nova ───────── */

export function slugDe(texto: string): string {
  return normNome(texto).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/g, '');
}

/** Configuração, links, categorias e cópia dos orixás da casa (como semear_terreiro). */
export function semearTerreiro(tid: string, slugPedido?: string | null): void {
  const t = tabela('terreiros').find((x) => x.id === tid);
  if (!t || tabela('configuracoes_terreiro').some((c) => c.terreiro_id === tid)) return;
  let base = slugDe(slugPedido || t.nome);
  if (base.length < 3) base = `casa-${base}`;
  const usados = new Set(tabela('configuracoes_terreiro').map((c) => c.portal_slug));
  let slug = base;
  for (let n = 2; usados.has(slug) || SLUGS_RESERVADOS.has(slug); n += 1) slug = `${base.slice(0, 56)}-${n}`;
  tabela('configuracoes_terreiro').push(completarNova('configuracoes_terreiro', { terreiro_id: tid, nome_ile: t.nome, cidade: t.cidade ?? null, uf: t.uf ?? null, portal_slug: slug }, tid, null));
  tabela('portal_links').push(completarNova('portal_links', { token: token(), created_by: null }, tid, null));
  tabela('agendar_links').push(completarNova('agendar_links', { token: token(), created_by: null }, tid, null));
  tabela('membro_cadastro_links').push(completarNova('membro_cadastro_links', { token: token(), label: 'Cadastro de membros', created_by: null }, tid, null));
  ([['Atendimento', 'entrada'], ['Despesa', 'saida'], ['Mensalidade', 'entrada'], ['Obrigação', 'entrada'], ['Outro', 'ambos'], ['Tambor', 'ambos'], ['Venda', 'ambos']] as const)
    .forEach(([nome, tipo], i) => tabela('caixa_categorias').push(completarNova('caixa_categorias', { nome, tipo, ordem: i + 1 }, tid, null)));
  ([['Atendimento', '#849cf0'], ['Compromisso', '#4e0e53'], ['Obrigação', '#c57c1d']] as const)
    .forEach(([nome, cor], i) => tabela('agenda_categorias').push(completarNova('agenda_categorias', { nome, cor, ordem: i + 1 }, tid, null)));
  const mapaO = new Map<number, number>();
  const mapaQ = new Map<number, number>();
  for (const [id, nome] of modelo.orixas as Array<[number, string]>) {
    const r = completarNova('orixas', { nome }, tid, null);
    tabela('orixas').push(r);
    mapaO.set(id, r.id);
  }
  for (const [id, orixa, nome] of modelo.qualidades as Array<[number, number, string]>) {
    const r = completarNova('qualidades', { orixa_id: mapaO.get(orixa), nome }, tid, null);
    tabela('qualidades').push(r);
    mapaQ.set(id, r.id);
  }
  const sob = tabela('sobrenomes_orisa');
  for (const [orixa, qual, nome] of modelo.sobrenomes as Array<[number, number | null, string]>) {
    sob.push({ id: uuid(), terreiro_id: tid, orixa_id: mapaO.get(orixa), qualidade_id: qual == null ? null : mapaQ.get(qual), nome, created_at: agoraIso() });
  }
}

export function fullPermissions(): Row {
  const crud = { c: true, r: true, u: true, d: true };
  return {
    visao_geral: { c: false, r: true, u: false, d: false, s: false },
    eventos: { ...crud, s: false }, catalogo: { ...crud, s: false },
    membros: { ...crud, s: false, excel: true },
    cobrancas: { ...crud, s: true, pagar: true, lote: true, sem_caixa: true },
    caixa: { ...crud, s: false }, clientes: { ...crud, s: true }, orcamentos: { ...crud, s: true }, agenda: { ...crud, s: true },
    dados_ile: { c: false, r: true, u: true, d: false, s: false }, orixas: { ...crud, s: false }, acessos: { ...crud, s: false },
    restaurar: { c: false, r: true, u: true, d: false, s: false },
  };
}

/* ───────── RPCs ───────── */

type Args = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const RPC: Record<string, (a: Args) => unknown> = {
  minha_casa() {
    const uid = usuarioLogadoId();
    const p = tabela('profiles').find((x) => x.user_id === uid && x.ativo !== false);
    const t = p && tabela('terreiros').find((x) => x.id === p.terreiro_id);
    return {
      associacao: ehAssociacao(uid),
      terreiro: t ? { id: t.id, nome: t.nome, status: t.status, teste_ate: t.teste_ate ?? null, liberada: terreiroLiberado(t.id), slug: config(t.id).portal_slug ?? null } : null,
    };
  },

  associacao_terreiros() {
    if (!ehAssociacao()) throw new ErroBanco('Somente a associação.', '42501');
    return [...tabela('terreiros')]
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .map((t) => ({
        ...t, slug: config(t.id).portal_slug ?? null, logo: config(t.id).logo_base64 ?? null,
        filhos: da('pessoas', t.id).filter(vivo).length,
        acessos: tabela('profiles').filter((p) => p.terreiro_id === t.id && p.ativo !== false).length,
      }));
  },

  associacao_mudar_status({ p_terreiro, p_status, p_dias_teste }) {
    if (!ehAssociacao()) throw new ErroBanco('Somente a associação.', '42501');
    if (!['aguardando', 'teste', 'ativa', 'suspensa'].includes(p_status)) erro('Situação inválida');
    const t = tabela('terreiros').find((x) => x.id === p_terreiro);
    if (!t) return null;
    t.status = p_status;
    if (p_status === 'teste') {
      const d = new Date();
      d.setDate(d.getDate() + Math.max(Number(p_dias_teste) || 30, 1));
      t.teste_ate = hojeIso(d);
    }
    if (['teste', 'ativa'].includes(p_status) && !t.liberado_em) t.liberado_em = agoraIso();
    t.updated_at = agoraIso();
    return null;
  },

  gerar_mensalidades_competencia({ p_ano, p_mes }) {
    const tid = terreiroDoUsuario();
    if (!tid) throw new ErroBanco('Casa não liberada para este acesso.', '42501');
    const ano = Number(p_ano) || new Date().getFullYear();
    const mes = Number(p_mes) || new Date().getMonth() + 1;
    if (mes < 1 || mes > 12) erro(`Mês inválido: ${mes}`);
    const valor = Number(config(tid).mensalidade_valor) > 0 ? Number(config(tid).mensalidade_valor) : 20;
    let n = 0;
    for (const p of da('pessoas', tid).filter(vivo)) {
      if (p.data_entrada) {
        const [ea, em] = String(p.data_entrada).split('-').map(Number);
        if (ea > ano || (ea === ano && em > mes)) continue;
      }
      if (tabela('mensalidades').some((m) => m.pessoa_id === p.id && m.ano === ano && m.mes === mes)) continue;
      inserir('mensalidades', { pessoa_id: p.id, ano, mes, status: 'aberto', valor }, tid);
      n += 1;
    }
    return n;
  },

  purge_audit_log_expirado({ dias }) {
    if (!ehAdminDaCasa()) erro('somente administrador');
    const tid = terreiroDoUsuario();
    const limite = Date.now() - (Number(dias) || 90) * 86_400_000;
    const t = tabela('audit_log');
    let n = 0;
    for (let i = t.length - 1; i >= 0; i -= 1) {
      if (t[i].terreiro_id === tid && new Date(t[i].created_at).getTime() < limite) {
        t.splice(i, 1);
        n += 1;
      }
    }
    return n;
  },

  /* Páginas públicas da casa */
  casa_publica({ p_slug }) {
    const tid = porSlug(p_slug);
    if (!tid) return { ok: false };
    const c = config(tid);
    return { ok: true, nome: c.nome_ile, logo: c.logo_base64 ?? null, slug: c.portal_slug, cidade: c.cidade ?? null, uf: c.uf ?? null, whatsapp: c.whatsapp ?? null, cadastro_ativo: da('membro_cadastro_links', tid).some((l) => l.ativo) };
  },

  pix_publico({ p_slug }) {
    const tid = porSlug(p_slug);
    if (!tid) return [];
    const c = config(tid);
    return [{ nome_ile: c.nome_ile ?? null, chave_pix: c.chave_pix ?? null, chave_pix_tipo: c.chave_pix_tipo ?? null, cidade: c.cidade ?? null }];
  },

  vitrine_publica({ p_slug }) {
    const tid = porSlug(p_slug);
    if (!tid) return { ok: false };
    const c = config(tid);
    const hoje = hojeIso();
    return {
      ok: true,
      casa: { nome: c.nome_ile, logo: c.logo_base64 ?? null, slug: c.portal_slug, cidade: c.cidade ?? null, uf: c.uf ?? null, whatsapp: c.whatsapp ?? null, endereco: endereco(c) },
      eventos: da('eventos', tid).filter((e) => vivo(e) && e.data >= hoje).sort((a, b) => `${a.data}${a.hora}`.localeCompare(`${b.data}${b.hora}`))
        .map(({ id, nome, data, hora, local, descricao, tipo, icone_customizado }) => ({ id, nome, data, hora, local, descricao, tipo, icone_customizado })),
      catalogo: da('catalogo', tid).filter(vivo).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || String(a.nome).localeCompare(String(b.nome)))
        .map(({ id, nome, categoria, valor, descricao, variacoes: v, ordem }) => ({ id, nome, categoria, valor, descricao, variacoes: v, ordem })),
    };
  },

  orixas_publicos({ p_link }) {
    const c = cadastroLink(p_link);
    if (!c) return { ok: false };
    return {
      ok: true,
      orixas: da('orixas', c.tid).map((o) => ({ id: o.id, nome: o.nome })).sort((a, b) => a.nome.localeCompare(b.nome)),
      qualidades: da('qualidades', c.tid).map((q) => ({ id: q.id, nome: q.nome, orixa_id: q.orixa_id })).sort((a, b) => a.nome.localeCompare(b.nome)),
      sobrenomes: da('sobrenomes_orisa', c.tid).map((s) => ({ id: s.id, nome: s.nome, orixa_id: s.orixa_id, qualidade_id: s.qualidade_id })).sort((a, b) => a.nome.localeCompare(b.nome)),
    };
  },

  validar_link_cadastro_membro({ p_token }) {
    return cadastroLink(p_token) != null;
  },

  submeter_cadastro_membro({ p_token, p_payload }) {
    const c = cadastroLink(p_token);
    if (!c) erro('Link de cadastro inválido ou inativo');
    const pessoa = p_payload?.pessoa ?? {};
    const nome = String(pessoa.nome ?? '').trim();
    if (!nome) erro('Nome é obrigatório');
    const cpf = String(pessoa.cpf ?? '').replace(/\D/g, '') || null;
    if (cpf && cpf.length !== 11) erro('CPF inválido');
    const limpa = (v: unknown) => String(v ?? '').trim() || null;
    const pend = inserir('membro_cadastro_pendentes', {
      link_id: c.linkId, nome, data_nascimento: pessoa.data_nascimento || null, data_entrada: pessoa.data_entrada || null,
      contato: limpa(pessoa.contato), email: limpa(pessoa.email), signo: limpa(pessoa.signo), obs: limpa(pessoa.obs), cpf,
      payload: { cadastro: p_payload?.cadastro ?? {}, orumale: p_payload?.orumale ?? [], exus: p_payload?.exus ?? [], umbanda: p_payload?.umbanda ?? [] },
      status: 'pendente',
    }, c.tid);
    notificar(c.tid, 'membro_cadastro', 'Novo cadastro de membro', `Ficha enviada por ${nome} — aguardando aprovação.`, pend.id);
    return pend.id;
  },

  /* Portal do membro */
  portal_publico({ p_link }) {
    const tid = porLink('portal_links', p_link);
    if (!tid) return { ok: false };
    const hoje = hojeIso();
    const ate = new Date();
    ate.setDate(ate.getDate() + 180);
    return {
      ok: true,
      ile: ileJson(config(tid)),
      comunicados: da('comunicados', tid).filter((x) => vivo(x) && x.publicado && new Date(x.publicado_em) <= new Date())
        .sort((a, b) => Number(b.fixado) - Number(a.fixado) || String(b.publicado_em).localeCompare(String(a.publicado_em))).slice(0, 30)
        .map(({ id, titulo, texto, fixado, publicado_em }) => ({ id, titulo, texto, fixado, publicado_em })),
      eventos: da('eventos', tid).filter((e) => vivo(e) && e.data >= hoje && e.data <= hojeIso(ate))
        .sort((a, b) => `${a.data}${a.hora}`.localeCompare(`${b.data}${b.hora}`)).slice(0, 60)
        .map(({ id, nome, data, hora, local, descricao, tipo }) => ({ id, nome, data, hora, local, descricao, tipo })),
    };
  },

  portal_entrar({ p_link, p_cpf, p_nascimento }) {
    const tid = porLink('portal_links', p_link);
    if (!tid) return { ok: false, erro: 'Este link foi desativado. Peça o link novo à casa.' };
    const ident = String(p_cpf ?? '').trim().toLowerCase();
    const ehEmail = ident.indexOf('@') > 0;
    const cpf = ident.replace(/\D/g, '');
    if (!p_nascimento || (ehEmail && ident.length < 5) || (!ehEmail && cpf.length !== 11)) {
      return { ok: false, erro: 'Informe o CPF (11 números) ou o e-mail, e a data de nascimento.' };
    }
    const chave = ehEmail ? `email:${ident}` : `cpf:${cpf}`;
    const t = tentativas(tid, chave);
    if (t.porChave >= 5) return { ok: false, erro: 'Muitas tentativas. Aguarde 15 minutos e tente de novo.' };
    if (t.geral >= 60) return { ok: false, erro: 'Acesso temporariamente bloqueado. Tente novamente mais tarde.' };
    const pessoa = da('pessoas', tid).find((p) => vivo(p) && p.data_nascimento === p_nascimento
      && (ehEmail ? String(p.email ?? '').trim().toLowerCase() === ident : p.cpf === cpf));
    if (!pessoa) {
      inserir('portal_tentativas', { chave, sucesso: false }, tid);
      return { ok: false, erro: ehEmail
        ? 'E-mail ou data de nascimento não conferem com o cadastro. Tente pelo CPF ou fale com a casa.'
        : 'CPF ou data de nascimento não conferem com o cadastro. Tente pelo e-mail ou fale com a casa.' };
    }
    inserir('portal_tentativas', { chave, sucesso: true }, tid);
    const sessao = token(32);
    tabela('portal_sessoes').push({ token_hash: sessao, terreiro_id: tid, pessoa_id: pessoa.id, expira_em: new Date(Date.now() + 2 * 3_600_000).toISOString(), created_at: agoraIso() });
    return { ok: true, sessao, nome: String(pessoa.nome).trim().split(' ')[0] };
  },

  portal_sair({ p_sessao }) {
    const t = tabela('portal_sessoes');
    const i = t.findIndex((x) => x.token_hash === p_sessao);
    if (i >= 0) t.splice(i, 1);
    return null;
  },

  portal_meus_dados({ p_sessao }) {
    const { pessoa: p, tid } = sessaoPortal(p_sessao);
    const agora = new Date();
    const ref = agora.getFullYear() * 100 + agora.getMonth() + 1;
    const entrada = p.data_entrada ? Number(String(p.data_entrada).slice(0, 4)) * 100 + Number(String(p.data_entrada).slice(5, 7)) : 0;
    const ant = Number(config(tid).portal_antecedencia_horas ?? 24);
    const clientesIds = da('clientes', tid).filter((c) => c.pessoa_id === p.id && vivo(c)).map((c) => c.id);
    return {
      pessoa: {
        nome: p.nome, cpf: p.cpf ? `•••.${p.cpf.slice(3, 6)}.${p.cpf.slice(6, 9)}-••` : null, tem_cpf: Boolean(p.cpf),
        data_nascimento: p.data_nascimento ?? null, data_entrada: p.data_entrada ?? null, contato: p.contato ?? null,
        email: p.email ?? null, signo: p.signo ?? null, obs: p.obs ?? null,
      },
      cadastro: fichaCompleta(p.id),
      mensalidades: tabela('mensalidades').filter((m) => m.pessoa_id === p.id && m.status === 'aberto' && Number(m.valor) > 0
        && m.ano * 100 + m.mes <= ref && m.ano * 100 + m.mes >= entrada)
        .sort((a, b) => a.ano * 100 + a.mes - (b.ano * 100 + b.mes)).map((m) => ({ ano: m.ano, mes: m.mes, valor: Number(m.valor) })),
      cobrancas: da('cobrancas', tid).filter((c) => c.pessoa_id === p.id && vivo(c))
        .map((c) => ({ id: c.id, descricao: c.descricao, tipo: c.tipo, vencimento: c.vencimento ?? null, saldo: Math.max(c.valor_saldo ?? Number(c.valor_total ?? c.valor ?? 0) - Number(c.valor_pago ?? 0), 0) }))
        .filter((c) => c.saldo > 0.009),
      atendimentos: da('atendimentos', tid).filter((a) => vivo(a) && clientesIds.includes(a.cliente_id))
        .sort((a, b) => String(b.inicio).localeCompare(String(a.inicio))).slice(0, 50).map((a) => {
          const itens = tabela('atendimento_itens').filter((i) => i.atendimento_id === a.id);
          return { id: a.id, data: a.inicio, status: a.status, forma_pagamento: a.forma_pagamento ?? null,
            valor: Number(a.total) || itens.reduce((s, i) => s + Number(i.valor || 0) * Number(i.quantidade || 1), 0), itens: itens.map((i) => i.nome) };
        }),
      visitas: da('cliente_visitas', tid).filter((v) => vivo(v) && clientesIds.includes(v.cliente_id))
        .sort((a, b) => String(b.data).localeCompare(String(a.data))).slice(0, 50)
        .map((v) => ({ id: v.id, data: v.data, resumo: v.resumo, valor: v.valor, pago: v.pago })),
      agendamentos: da('agenda_compromissos', tid).filter((c) => vivo(c) && new Date(c.inicio).getTime() >= Date.now() - 3_600_000
        && (c.pessoa_id === p.id || clientesIds.includes(c.cliente_id)))
        .sort((a, b) => String(a.inicio).localeCompare(String(b.inicio))).map((c) => ({
          id: c.id, inicio: c.inicio, fim: c.fim, titulo: c.titulo, atendente: nomeDe('agenda_atendentes', c.atendente_id), origem: c.origem,
          pode_cancelar: c.origem === 'portal' && new Date(c.inicio).getTime() > Date.now() + ant * 3_600_000,
        })),
      atendentes: da('agenda_atendentes', tid).filter((a) => a.ativo && vivo(a)).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)).map((a) => ({ id: a.id, nome: a.nome })),
    };
  },

  portal_disponibilidade({ p_sessao, p_atendente }) {
    const { tid } = sessaoPortal(p_sessao);
    return disponibilidade(tid, p_atendente);
  },

  portal_agendar({ p_sessao, p_atendente, p_inicio, p_obs }) {
    const { pessoa: p, tid } = sessaoPortal(p_sessao);
    const atd = da('agenda_atendentes', tid).find((a) => a.id === p_atendente && a.ativo && vivo(a));
    if (!atd) erro('Escolha com quem você quer agendar.');
    const fim = fimDoSlot(tid, p_atendente, p_inicio);
    if (!fim) erro('Esse horário acabou de ser ocupado. Escolha outro.');
    const marcados = da('agenda_compromissos', tid).filter((c) => vivo(c) && c.origem === 'portal' && c.pessoa_id === p.id && new Date(c.inicio) > new Date()).length;
    if (marcados >= 2) erro('Você já tem 2 agendamentos marcados. Cancele um ou fale com a casa para marcar outro.');
    const cliente = clienteDaPessoa(tid, p);
    const novo = inserir('agenda_compromissos', {
      titulo: `Atendimento — ${p.nome}`, inicio: new Date(p_inicio).toISOString(), fim: fim.toISOString(), cliente_id: cliente, pessoa_id: p.id,
      tipo: 'Atendimento', notas: String(p_obs ?? '').trim().slice(0, 500) || null, atendente_id: atd.id, atribuido_user_id: atd.user_id ?? null, origem: 'portal', created_by: null,
    }, tid);
    notificar(tid, 'portal_agendamento', 'Novo agendamento pelo portal', `${p.nome} marcou com ${atd.nome} em ${dataHoraBr(p_inicio)}.`, novo.id);
    return { ok: true, id: novo.id, inicio: novo.inicio, fim: novo.fim, atendente: atd.nome, atendente_whatsapp: atd.whatsapp ?? null };
  },

  portal_cancelar({ p_sessao, p_id }) {
    const { pessoa: p, tid } = sessaoPortal(p_sessao);
    const ant = Number(config(tid).portal_antecedencia_horas ?? 24);
    const c = da('agenda_compromissos', tid).find((x) => x.id === p_id && x.pessoa_id === p.id && x.origem === 'portal' && vivo(x));
    if (!c) erro('Agendamento não encontrado.');
    if (new Date(c.inicio).getTime() <= Date.now() + ant * 3_600_000) erro(`Faltam menos de ${ant} horas. Para cancelar, fale direto com a casa.`);
    c.deleted_at = agoraIso();
    c.updated_at = agoraIso();
    notificar(tid, 'portal_agendamento', 'Agendamento cancelado pelo portal', `${p.nome} cancelou o horário de ${dataHoraBr(c.inicio)}.`, c.id);
    return { ok: true };
  },

  portal_atualizar_dados({ p_sessao, p_dados }) {
    const { pessoa: p, tid } = sessaoPortal(p_sessao);
    const d = p_dados ?? {};
    const nome = String(d.nome ?? '').trim();
    if (nome.length < 3 || nome.length > 120) erro('Informe o nome completo.');
    const nasc = String(d.data_nascimento ?? '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nasc) || nasc > hojeIso() || nasc < '1900-01-01') erro('Data de nascimento inválida.');
    let cpf = String(d.cpf ?? '').replace(/\D/g, '') || null;
    if (cpf && cpf.length !== 11) erro('CPF inválido. Confira os 11 números.');
    if (!cpf) cpf = p.cpf ?? null;
    const contato = String(d.contato ?? '').replace(/\D/g, '') || null;
    if (contato && (contato.length < 10 || contato.length > 13)) erro('Telefone inválido. Use DDD e número.');
    const email = String(d.email ?? '').trim().toLowerCase() || null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) erro('E-mail inválido.');
    const signo = String(d.signo ?? '').trim() || null;
    const mudou: string[] = [];
    if (nome !== p.nome) mudou.push('nome');
    if (nasc !== p.data_nascimento) mudou.push('nascimento');
    if (cpf !== (p.cpf ?? null)) mudou.push('CPF');
    if (contato !== (p.contato ?? null)) mudou.push('telefone');
    if (email !== (p.email ?? null)) mudou.push('e-mail');
    if (signo !== (p.signo ?? null)) mudou.push('signo');
    if (!mudou.length) return { ok: true, mudou: [] };
    if (cpf && da('pessoas', tid).some((x) => x.id !== p.id && x.cpf === cpf && vivo(x))) erro('Este CPF já está cadastrado em outro membro. Fale com a casa.');
    const antes = { ...p };
    Object.assign(p, { nome, data_nascimento: nasc, cpf, contato, email, signo });
    depoisDeGravar('pessoas', 'update', p, antes, null);
    da('clientes', tid).filter((c) => c.pessoa_id === p.id && vivo(c)).forEach((c) => Object.assign(c, { nome, data_nascimento: nasc, whatsapp: contato, email, updated_at: agoraIso() }));
    notificar(tid, 'portal_dados', 'Dados atualizados pelo membro', `${nome} atualizou pelo portal: ${mudou.join(', ')}.`, p.id);
    inserir('audit_log', { actor_email: 'portal do membro', action: 'update', entity: 'pessoas', entity_id: p.id, resumo: `Membro atualizou os próprios dados pelo portal: ${mudou.join(', ')}` }, tid);
    return { ok: true, mudou };
  },

  /* Agendar (link público) */
  agendar_publico({ p_link }) {
    const tid = porLink('agendar_links', p_link);
    if (!tid) return { ok: false };
    return {
      ok: true,
      ile: ileJson(config(tid)),
      servicos: da('catalogo', tid).filter(vivo).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || String(a.nome).localeCompare(String(b.nome)))
        .map((s) => ({ id: s.id, nome: s.nome, categoria: s.categoria, valor: s.valor, descricao: s.descricao, opcoes: variacoes(s.variacoes, s.valor) })),
      atendentes: da('agenda_atendentes', tid).filter((a) => a.ativo && vivo(a)).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)).map((a) => ({ id: a.id, nome: a.nome })),
    };
  },

  agendar_identificar({ p_link, p_nome, p_nascimento }) {
    const tid = porLink('agendar_links', p_link);
    if (!tid) return { ok: false, erro: 'Este link foi desativado. Peça o link novo à casa.' };
    if (normNome(p_nome).length < 2 || !p_nascimento) return { ok: false, erro: 'Informe seu nome e a data de nascimento.' };
    const chave = `agendar:${normNome(p_nome)}:${p_nascimento}`;
    const t = tentativas(tid, chave);
    if (t.porChave >= 5) return { ok: false, erro: 'Muitas tentativas. Aguarde 15 minutos ou crie um cadastro novo.' };
    if (t.geral >= 60) return { ok: false, erro: 'Acesso temporariamente bloqueado. Tente mais tarde.' };
    const confere = (digitado: string, cadastrado: string) => {
      const d = normNome(digitado).split(' ');
      const c = normNome(cadastrado).split(' ');
      return Boolean(d[0]) && d[0] === c[0] && d.filter((x) => x.length >= 2).every((x) => c.includes(x));
    };
    let cli: Row | undefined = da('clientes', tid).filter((c) => vivo(c) && c.data_nascimento === p_nascimento && confere(p_nome, c.nome))
      .sort((a, b) => Number(Boolean(b.pessoa_id)) - Number(Boolean(a.pessoa_id)))[0];
    let pessoaId: string | null = cli?.pessoa_id ?? null;
    if (!cli) {
      const p = da('pessoas', tid).find((x) => vivo(x) && x.data_nascimento === p_nascimento && confere(p_nome, x.nome));
      if (p) {
        pessoaId = p.id;
        const id = clienteDaPessoa(tid, p);
        cli = tabela('clientes').find((c) => c.id === id);
      }
    }
    if (!cli) {
      inserir('portal_tentativas', { chave, sucesso: false }, tid);
      return { ok: false, nao_encontrado: true, erro: 'Não achamos cadastro com esse nome e data de nascimento. Confira ou crie seu cadastro.' };
    }
    inserir('portal_tentativas', { chave, sucesso: true }, tid);
    const sessao = token(32);
    tabela('agendar_sessoes').push({ token_hash: sessao, terreiro_id: tid, cliente_id: cli.id, expira_em: new Date(Date.now() + 3_600_000).toISOString(), created_at: agoraIso() });
    return { ok: true, sessao, nome: String(cli.nome).trim().split(' ')[0], filho: Boolean(pessoaId) };
  },

  agendar_cadastrar({ p_link, p_dados }) {
    const tid = porLink('agendar_links', p_link);
    if (!tid) return { ok: false, erro: 'Este link foi desativado. Peça o link novo à casa.' };
    const d = p_dados ?? {};
    const nome = String(d.nome ?? '').trim().replace(/\s+/g, ' ');
    if (nome.length < 5 || !nome.includes(' ') || nome.length > 120) return { ok: false, erro: 'Informe nome e sobrenome.' };
    const nasc = String(d.data_nascimento ?? '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nasc) || nasc > hojeIso() || nasc < '1900-01-01') return { ok: false, erro: 'Informe uma data de nascimento válida.' };
    const whats = String(d.whatsapp ?? '').replace(/\D/g, '');
    if (whats.length < 10 || whats.length > 13) return { ok: false, erro: 'Informe o WhatsApp com DDD.' };
    const email = String(d.email ?? '').trim().toLowerCase() || null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, erro: 'E-mail inválido.' };
    const existente = RPC.agendar_identificar({ p_link, p_nome: nome, p_nascimento: nasc }) as Row;
    if (existente.ok) return { ...existente, ja_tinha: true };
    const cli = inserir('clientes', { nome, data_nascimento: nasc, whatsapp: whats, email, obs: 'Cadastro feito pelo link de agendamento.' }, tid);
    notificar(tid, 'agendar', 'Novo cliente pelo link de agendamento', `${nome} criou o cadastro pelo link de agendamento.`, cli.id);
    const sessao = token(32);
    tabela('agendar_sessoes').push({ token_hash: sessao, terreiro_id: tid, cliente_id: cli.id, expira_em: new Date(Date.now() + 3_600_000).toISOString(), created_at: agoraIso() });
    return { ok: true, sessao, nome: nome.split(' ')[0], filho: false, novo: true };
  },

  agendar_disponibilidade({ p_sessao, p_atendente }) {
    const { tid } = sessaoAgendar(p_sessao);
    return disponibilidade(tid, p_atendente);
  },

  agendar_confirmar({ p_sessao, p_atendente, p_inicio, p_servico, p_obs, p_opcao }) {
    const { cliente: cli, tid } = sessaoAgendar(p_sessao);
    const atd = da('agenda_atendentes', tid).find((a) => a.id === p_atendente && a.ativo && vivo(a));
    if (!atd) erro('Escolha com quem você quer agendar.');
    const obs = String(p_obs ?? '').trim().slice(0, 500) || null;
    const serv = p_servico != null ? da('catalogo', tid).find((s) => String(s.id) === String(p_servico) && vivo(s)) : undefined;
    if (!serv && !obs) erro('Escolha um serviço ou descreva o que precisa.');
    let nomeServ: string | null = serv?.nome ?? null;
    let valorServ: number | null = serv ? Number(serv.valor) : null;
    if (serv && String(p_opcao ?? '').trim()) {
      const opc = variacoes(serv.variacoes, Number(serv.valor)).find((o) => o.nome.toLowerCase() === String(p_opcao).trim().toLowerCase());
      if (!opc) erro('Essa opção não está mais no catálogo. Escolha outra.');
      nomeServ = `${serv.nome} — ${opc.nome}`;
      valorServ = opc.valor;
    }
    const fim = fimDoSlot(tid, p_atendente, p_inicio);
    if (!fim) erro('Esse horário acabou de ser ocupado. Escolha outro.');
    const marcados = da('agenda_compromissos', tid).filter((c) => vivo(c) && c.cliente_id === cli.id && ['agendar', 'portal'].includes(c.origem) && new Date(c.inicio) > new Date()).length;
    if (marcados >= 2) erro('Você já tem 2 horários marcados. Para marcar outro, fale com a casa.');
    const novo = inserir('agenda_compromissos', {
      titulo: `${nomeServ || 'Atendimento'} · ${cli.nome}`, inicio: new Date(p_inicio).toISOString(), fim: fim.toISOString(), cliente_id: cli.id,
      pessoa_id: cli.pessoa_id ?? null, tipo: 'Atendimento', notas: obs, atendente_id: atd.id, atribuido_user_id: atd.user_id ?? null, origem: 'agendar',
      servico_catalogo_id: serv?.id ?? null, servico_nome: nomeServ, servico_valor: valorServ, created_by: null,
    }, tid);
    notificar(tid, 'agendar', 'Novo agendamento pelo link',
      `${cli.nome}${cli.pessoa_id ? ' (filho da casa)' : ''} marcou ${nomeServ || 'atendimento'} com ${atd.nome} em ${dataHoraBr(p_inicio)}.`, novo.id);
    return { ok: true, id: novo.id, inicio: novo.inicio, fim: novo.fim, atendente: atd.nome, atendente_whatsapp: atd.whatsapp ?? null, servico: nomeServ || 'Atendimento', nome: cli.nome };
  },

  /* Notificações push: sem servidor no modo de teste */
  push_chave_publica: () => null,
  push_status: () => null,
  push_assinar_equipe: () => erro('Notificações push não funcionam no modo de teste.'),
  portal_push_assinar: () => erro('Notificações push não funcionam no modo de teste.'),
  push_desassinar: () => null,
  complete_password_change_required() {
    const uid = usuarioLogadoId();
    tabela('password_change_required').filter((p) => p.user_id === uid && !p.completed_at).forEach((p) => { p.completed_at = agoraIso(); });
    return null;
  },
  full_permissions_json: () => fullPermissions(),
};

export async function chamarRpc(nome: string, args: Args = {}): Promise<{ data: unknown; error: { message: string; code: string } | null }> {
  await Promise.resolve();
  const fn = RPC[nome];
  if (!fn) return { data: null, error: { message: `Função ${nome} não existe no modo de teste`, code: 'PGRST202' } };
  try {
    const data = fn(args ?? {});
    salvar();
    return { data: data === undefined ? null : JSON.parse(JSON.stringify(data)), error: null };
  } catch (e) {
    salvar();
    const err = e instanceof ErroBanco ? e : new ErroBanco(e instanceof Error ? e.message : String(e));
    return { data: null, error: { message: err.message, code: err.code } };
  }
}
