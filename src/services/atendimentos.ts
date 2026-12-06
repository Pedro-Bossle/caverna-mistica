import { supabase } from '../lib/supabaseClient';
import { saveVisita } from './atendimento';
import type { FormaPagamento } from '../lib/formasPagamento';
import { expandCatalogoOpcoes } from '../utils/catalogoVariacoes';

export type AtendimentoStatus = 'em_andamento' | 'pago' | 'cancelado';

export type AtendimentoItem = {
  id?: string;
  catalogo_id: number | null;
  nome: string;
  valor: number;
  quantidade: number;
};

export type Atendimento = {
  id: string;
  cliente_id: string;
  compromisso_id: string | null;
  inicio: string;
  status: AtendimentoStatus;
  total: number;
  forma_pagamento: string | null;
  visita_id: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  cliente_nome?: string | null;
  itens?: AtendimentoItem[];
};

export type CatalogoAtivoItem = {
  id: number;
  nome: string;
  valor: number;
  categoria?: string | null;
  /** Identifica subcategoria quando expandida. */
  opcaoKey?: string;
};

export async function fetchCatalogoAtivo(): Promise<CatalogoAtivoItem[]> {
  const { data, error } = await supabase
    .from('catalogo')
    .select('id, nome, valor, categoria, variacoes')
    .is('deleted_at', null)
    .order('nome');
  if (error) throw new Error(error.message);
  return expandCatalogoOpcoes(data ?? []).map((o) => ({
    id: o.id,
    nome: o.nome,
    valor: o.valor,
    categoria: o.categoria,
    opcaoKey: o.opcaoKey,
  }));
}

function totalItens(itens: AtendimentoItem[]): number {
  return itens.reduce((acc, it) => acc + Number(it.valor) * Number(it.quantidade), 0);
}

export async function criarAtendimento(input: {
  cliente_id: string;
  compromisso_id?: string | null;
}): Promise<string> {
  const { data: sessao } = await supabase.auth.getSession();

  if (input.compromisso_id) {
    const { data: existing } = await supabase
      .from('atendimentos')
      .select('id')
      .eq('compromisso_id', input.compromisso_id)
      .eq('status', 'em_andamento')
      .is('deleted_at', null)
      .maybeSingle();
    if (existing?.id) return existing.id as string;
  }

  const { data, error } = await supabase
    .from('atendimentos')
    .insert({
      cliente_id: input.cliente_id,
      compromisso_id: input.compromisso_id ?? null,
      status: 'em_andamento',
      total: 0,
      created_by: sessao?.session?.user?.id ?? null,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  const atendimentoId = data.id as string;

  // Serviço previsto ao marcar: já entra na comanda (pode ser trocado durante o atendimento).
  if (input.compromisso_id) {
    try {
      const { data: comp } = await supabase
        .from('agenda_compromissos')
        .select('servico_catalogo_id, servico_nome, servico_valor')
        .eq('id', input.compromisso_id)
        .maybeSingle();
      const nome = String((comp as { servico_nome?: string | null } | null)?.servico_nome ?? '').trim();
      if (comp && nome) {
        const c = comp as { servico_catalogo_id: number | null; servico_valor: number | null };
        await salvarItensAtendimento(atendimentoId, [
          { catalogo_id: c.servico_catalogo_id ?? null, nome, valor: Number(c.servico_valor ?? 0), quantidade: 1 },
        ]);
      }
    } catch {
      /* sem a coluna de serviço (migração não aplicada) a comanda começa vazia, como antes */
    }
  }
  return atendimentoId;
}

export async function fetchAtendimento(id: string): Promise<Atendimento> {
  const { data, error } = await supabase
    .from('atendimentos')
    .select(
      'id, cliente_id, compromisso_id, inicio, status, total, forma_pagamento, visita_id, deleted_at, created_at, updated_at',
    )
    .eq('id', id)
    .single();
  if (error) throw new Error(error.message);

  const [{ data: itens, error: itErr }, { data: cli }] = await Promise.all([
    supabase
      .from('atendimento_itens')
      .select('id, catalogo_id, nome, valor, quantidade')
      .eq('atendimento_id', id)
      .order('nome'),
    supabase.from('clientes').select('nome').eq('id', data.cliente_id).maybeSingle(),
  ]);
  if (itErr) throw new Error(itErr.message);

  return {
    id: data.id,
    cliente_id: data.cliente_id,
    compromisso_id: data.compromisso_id,
    inicio: data.inicio,
    status: data.status as AtendimentoStatus,
    total: Number(data.total) || 0,
    forma_pagamento: data.forma_pagamento,
    visita_id: data.visita_id,
    deleted_at: data.deleted_at,
    created_at: data.created_at,
    updated_at: data.updated_at,
    cliente_nome: cli?.nome ?? null,
    itens: (itens ?? []).map((it) => ({
      id: it.id,
      catalogo_id: it.catalogo_id != null ? Number(it.catalogo_id) : null,
      nome: it.nome,
      valor: Number(it.valor) || 0,
      quantidade: Number(it.quantidade) || 1,
    })),
  };
}

export async function salvarItensAtendimento(
  atendimentoId: string,
  itens: AtendimentoItem[],
): Promise<number> {
  const total = Math.round(totalItens(itens) * 100) / 100;

  const { error: delErr } = await supabase
    .from('atendimento_itens')
    .delete()
    .eq('atendimento_id', atendimentoId);
  if (delErr) throw new Error(delErr.message);

  if (itens.length) {
    const { error: insErr } = await supabase.from('atendimento_itens').insert(
      itens.map((it) => ({
        atendimento_id: atendimentoId,
        catalogo_id: it.catalogo_id,
        nome: it.nome,
        valor: it.valor,
        quantidade: it.quantidade,
      })),
    );
    if (insErr) throw new Error(insErr.message);
  }

  const { error: updErr } = await supabase
    .from('atendimentos')
    .update({ total, updated_at: new Date().toISOString() })
    .eq('id', atendimentoId);
  if (updErr) throw new Error(updErr.message);

  return total;
}

export async function fecharAtendimentoPago(
  atendimentoId: string,
  formaPagamento: FormaPagamento,
): Promise<{ visitaId: string }> {
  const atend = await fetchAtendimento(atendimentoId);
  if (atend.status === 'pago') {
    return { visitaId: atend.visita_id || '' };
  }
  if (atend.status === 'cancelado') {
    throw new Error('Atendimento cancelado.');
  }
  const itens = atend.itens ?? [];
  if (!itens.length) throw new Error('Adicione ao menos um item antes de receber.');

  const total = Math.round(totalItens(itens) * 100) / 100;
  const resumo = itens
    .map((it) => `${it.quantidade}× ${it.nome}`)
    .join(', ')
    .slice(0, 240);
  const dataVisita = (atend.inicio || new Date().toISOString()).slice(0, 10);

  const visitaId = await saveVisita({
    cliente_id: atend.cliente_id,
    data: dataVisita,
    resumo: resumo || 'Atendimento',
    valor: total,
    pago: true,
    forma_pagamento: formaPagamento,
  });

  const { error } = await supabase
    .from('atendimentos')
    .update({
      status: 'pago',
      total,
      forma_pagamento: formaPagamento,
      visita_id: visitaId,
      updated_at: new Date().toISOString(),
    })
    .eq('id', atendimentoId);
  if (error) throw new Error(error.message);

  return { visitaId };
}

export async function cancelarAtendimento(atendimentoId: string): Promise<void> {
  const { error } = await supabase
    .from('atendimentos')
    .update({
      status: 'cancelado',
      deleted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', atendimentoId)
    .eq('status', 'em_andamento');
  if (error) throw new Error(error.message);
}

/** Atendimento ou visita de cliente com valor ainda não recebido. */
export type ContaAReceber = {
  tipo: 'atendimento' | 'visita';
  id: string;
  cliente_id: string;
  cliente_nome: string;
  data: string;
  resumo: string;
  valor: number;
  cliente_whatsapp?: string | null;
};

/**
 * Tudo que clientes ainda devem: atendimentos abertos com itens na comanda
 * e visitas registradas como não pagas.
 */
export async function fetchContasAReceber(): Promise<ContaAReceber[]> {
  const [atRes, viRes] = await Promise.all([
    supabase
      .from('atendimentos')
      .select('id, cliente_id, inicio, atendimento_itens(nome, valor, quantidade)')
      .eq('status', 'em_andamento')
      .is('deleted_at', null),
    supabase
      .from('cliente_visitas')
      .select('id, cliente_id, data, resumo, valor')
      .eq('pago', false)
      .is('deleted_at', null)
      .gt('valor', 0),
  ]);
  if (atRes.error) throw new Error(atRes.error.message);
  if (viRes.error) throw new Error(viRes.error.message);

  type ItemRow = { nome: string; valor: number; quantidade: number };
  const atend = (atRes.data ?? []).map((a) => {
    const itens = ((a as { atendimento_itens?: ItemRow[] }).atendimento_itens ?? []) as ItemRow[];
    const valor = Math.round(itens.reduce((s, it) => s + Number(it.valor) * Number(it.quantidade || 1), 0) * 100) / 100;
    return {
      tipo: 'atendimento' as const,
      id: String(a.id),
      cliente_id: String(a.cliente_id),
      cliente_nome: '',
      data: String(a.inicio || '').slice(0, 10),
      resumo: itens.map((it) => `${it.quantidade}× ${it.nome}`).join(', ') || 'Atendimento',
      valor,
    };
  }).filter((a) => a.valor > 0);

  const visitas = (viRes.data ?? []).map((v) => ({
    tipo: 'visita' as const,
    id: String(v.id),
    cliente_id: String(v.cliente_id),
    cliente_nome: '',
    data: String(v.data || '').slice(0, 10),
    resumo: String(v.resumo || 'Visita'),
    valor: Number(v.valor) || 0,
  }));

  const todas: ContaAReceber[] = [...atend, ...visitas];
  const ids = Array.from(new Set(todas.map((t) => t.cliente_id)));
  if (ids.length) {
    const { data: clis } = await supabase.from('clientes').select('id, nome, whatsapp').in('id', ids);
    const porId = new Map((clis ?? []).map((c) => [String(c.id), c as { nome?: string | null; whatsapp?: string | null }]));
    todas.forEach((t: ContaAReceber) => {
      const c = porId.get(t.cliente_id);
      t.cliente_nome = String(c?.nome || '') || 'Cliente';
      t.cliente_whatsapp = c?.whatsapp ?? null;
    });
  }
  return todas.sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));
}

/** Recebe uma conta: fecha o atendimento ou marca a visita como paga (entra no caixa). */
export async function receberConta(conta: ContaAReceber, forma: FormaPagamento): Promise<void> {
  if (conta.tipo === 'atendimento') {
    await fecharAtendimentoPago(conta.id, forma);
    return;
  }
  const { error } = await supabase
    .from('cliente_visitas')
    .update({ pago: true, forma_pagamento: forma })
    .eq('id', conta.id);
  if (error) throw new Error(error.message);
}
