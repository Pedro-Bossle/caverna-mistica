/**
 * Dados do modo de teste da Caverna Mística (localStorage).
 * Agendamentos, clientes e horários livres seguem a lógica do SAAS-Terreiros
 * (agenda_compromissos, clientes, slots por dia), sem multi-casa nem módulos religiosos.
 */
import { agoraIso, hojeIso, proximoId, registrarSemeador, restaurarBanco, Row, salvar, tabela, db } from './store';
import { A_CONFIRMAR, LOJA } from './loja';

export type Servico = {
  id: number;
  nome: string;
  descricao: string;
  /** Minutos; null = duração ainda a confirmar com a loja */
  duracao_min: number | null;
  ativo: boolean;
  ordem: number;
};

export type Cliente = {
  id: number;
  nome: string;
  whatsapp: string;
  email: string;
  nascimento: string;
  obs: string;
  origem: 'site' | 'painel';
  created_at: string;
};

export type Status = 'solicitado' | 'confirmado' | 'concluido' | 'cancelado';

export type Agendamento = {
  id: number;
  cliente_id: number;
  servico_id: number;
  inicio: string;
  fim: string;
  status: Status;
  origem: 'site' | 'painel';
  obs: string;
  created_at: string;
};

export type Config = {
  /** 1 = segunda … 7 = domingo */
  dias: number[];
  hora_inicio: string;
  hora_fim: string;
  intervalo_min: number;
  antecedencia_horas: number;
  janela_dias: number;
  /** false enquanto a loja não confirmar os horários: o site mostra "horários de exemplo" */
  confirmados: boolean;
};

export const STATUS_ROTULO: Record<Status, string> = {
  solicitado: 'Solicitado',
  confirmado: 'Confirmado',
  concluido: 'Concluído',
  cancelado: 'Cancelado',
};

export const LOGIN_TESTE = { email: 'loja@teste.com', senha: 'teste123' };

const CONFIG_PADRAO: Config = {
  dias: [1, 2, 3, 4, 5, 6],
  hora_inicio: '10:00',
  hora_fim: '18:00',
  intervalo_min: 60,
  antecedencia_horas: 2,
  janela_dias: 21,
  confirmados: false,
};

/* ───────── Semente ───────── */

function quando(deslocamentoDias: number, hora: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + deslocamentoDias);
  d.setHours(hora, 0, 0, 0);
  return d;
}

registrarSemeador((b) => {
  b.tabelas.config = [{ id: 1, ...CONFIG_PADRAO }];
  b.tabelas.servicos = [
    { id: 1, nome: 'Leitura de Cartas', descricao: '', duracao_min: null, ativo: true, ordem: 1 },
    { id: 2, nome: 'Consulta', descricao: '', duracao_min: null, ativo: true, ordem: 2 },
  ];
  b.seq.servicos = 2;
  const ex = [
    { nome: 'Cliente de exemplo A', whatsapp: '54900000001' },
    { nome: 'Cliente de exemplo B', whatsapp: '54900000002' },
    { nome: 'Cliente de exemplo C', whatsapp: '54900000003' },
  ];
  b.tabelas.clientes = ex.map((c, i) => ({
    id: i + 1, nome: c.nome, whatsapp: c.whatsapp, email: '', nascimento: '',
    obs: 'Cadastro de exemplo do modo de teste.', origem: 'painel', created_at: agoraIso(),
  }));
  b.seq.clientes = ex.length;
  const ag = [
    { cliente_id: 1, servico_id: 1, ini: quando(1, 14), status: 'solicitado', origem: 'site' },
    { cliente_id: 2, servico_id: 2, ini: quando(2, 11), status: 'confirmado', origem: 'painel' },
    { cliente_id: 3, servico_id: 1, ini: quando(-3, 15), status: 'concluido', origem: 'site' },
  ];
  b.tabelas.agendamentos = ag.map((a, i) => ({
    id: i + 1, cliente_id: a.cliente_id, servico_id: a.servico_id, inicio: a.ini.toISOString(),
    fim: new Date(a.ini.getTime() + 60 * 60_000).toISOString(), status: a.status, origem: a.origem,
    obs: '', created_at: agoraIso(),
  }));
  b.seq.agendamentos = ag.length;
});

export function restaurarDadosDeExemplo(): void {
  sair();
  restaurarBanco();
}

/* ───────── Leitura ───────── */

const ordemServ = (a: Servico, b: Servico) => a.ordem - b.ordem || a.id - b.id;

export function config(): Config {
  const c = tabela('config')[0];
  return { ...CONFIG_PADRAO, ...(c ?? {}) } as Config;
}

export function salvarConfig(c: Config): void {
  const t = tabela('config');
  t.splice(0, t.length, { id: 1, ...c });
  salvar();
}

export function servicos(soAtivos = false): Servico[] {
  return (tabela('servicos') as Servico[]).filter((s) => !soAtivos || s.ativo).sort(ordemServ);
}

export function servico(id: number): Servico | undefined {
  return (tabela('servicos') as Servico[]).find((s) => s.id === id);
}

export function clientes(): Cliente[] {
  return [...(tabela('clientes') as Cliente[])].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

export function cliente(id: number): Cliente | undefined {
  return (tabela('clientes') as Cliente[]).find((c) => c.id === id);
}

export function agendamentos(): Agendamento[] {
  return [...(tabela('agendamentos') as Agendamento[])].sort((a, b) => a.inicio.localeCompare(b.inicio));
}

export function agendamentosDoCliente(id: number): Agendamento[] {
  return agendamentos().filter((a) => a.cliente_id === id).reverse();
}

/* ───────── Escrita ───────── */

function upsert<T extends { id: number }>(nome: string, linha: Omit<T, 'id'> & { id?: number }): T {
  const t = tabela(nome);
  if (linha.id) {
    const i = t.findIndex((r) => r.id === linha.id);
    if (i >= 0) {
      t[i] = { ...t[i], ...linha };
      salvar();
      return t[i] as T;
    }
  }
  const nova = { ...linha, id: proximoId(nome) } as Row;
  t.push(nova);
  salvar();
  return nova as T;
}

function remover(nome: string, id: number): void {
  const t = tabela(nome);
  const i = t.findIndex((r) => r.id === id);
  if (i >= 0) t.splice(i, 1);
  salvar();
}

export function salvarServico(s: Omit<Servico, 'id'> & { id?: number }): Servico {
  return upsert<Servico>('servicos', s);
}

export function removerServico(id: number): void {
  remover('servicos', id);
}

export function salvarCliente(c: Partial<Cliente> & { nome: string }): Cliente {
  return upsert<Cliente>('clientes', {
    whatsapp: '', email: '', nascimento: '', obs: '', origem: 'painel', created_at: agoraIso(), ...c,
  } as Cliente);
}

export function removerCliente(id: number): void {
  remover('clientes', id);
  const t = tabela('agendamentos');
  for (let i = t.length - 1; i >= 0; i -= 1) if (t[i].cliente_id === id) t.splice(i, 1);
  salvar();
}

const soDigitos = (v: string) => String(v ?? '').replace(/\D/g, '');

/** Mesmo cliente se o WhatsApp bate (como o "agendar_identificar" do SAAS, por contato). */
export function acharOuCriarCliente(nome: string, whatsapp: string, origem: 'site' | 'painel'): Cliente {
  const w = soDigitos(whatsapp);
  const existente = (tabela('clientes') as Cliente[]).find((c) => w && soDigitos(c.whatsapp) === w);
  if (existente) return existente;
  return salvarCliente({
    nome: nome.trim(), whatsapp: w, origem,
    obs: origem === 'site' ? 'Cadastro feito pelo agendamento do site.' : '',
  });
}

export function duracaoDe(servicoId: number): number {
  return servico(servicoId)?.duracao_min || config().intervalo_min || 60;
}

export function salvarAgendamento(a: Partial<Agendamento> & { cliente_id: number; servico_id: number; inicio: string }): Agendamento {
  const fim = new Date(new Date(a.inicio).getTime() + duracaoDe(a.servico_id) * 60_000).toISOString();
  return upsert<Agendamento>('agendamentos', {
    status: 'solicitado', origem: 'painel', obs: '', created_at: agoraIso(), ...a, fim,
  } as Agendamento);
}

export function mudarStatus(id: number, status: Status): void {
  const a = (tabela('agendamentos') as Agendamento[]).find((x) => x.id === id);
  if (a) a.status = status;
  salvar();
}

export function removerAgendamento(id: number): void {
  remover('agendamentos', id);
}

/* ───────── Horários livres (lógica de "slots" do SAAS-Terreiros) ───────── */

function minutos(h: string): number {
  const [hh, mm] = String(h || '00:00').split(':').map(Number);
  return hh * 60 + (mm || 0);
}

export type Dia = { data: string; horarios: Array<{ inicio: string; hora: string }> };

export function disponibilidade(servicoId: number, ignorarId?: number): Dia[] {
  const c = config();
  const dur = Math.max(duracaoDe(servicoId), 15);
  const passo = Math.max(Number(c.intervalo_min) || 60, 15);
  const hi = minutos(c.hora_inicio);
  const hf = minutos(c.hora_fim);
  const minimo = Date.now() + (Number(c.antecedencia_horas) || 0) * 3_600_000;
  const ocupados = agendamentos().filter((a) => a.id !== ignorarId && a.status !== 'cancelado');
  const hoje = new Date();
  const out: Dia[] = [];
  for (let i = 0; i <= Math.min(Math.max(c.janela_dias, 1), 90); i += 1) {
    const dia = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + i);
    const iso = ((dia.getDay() + 6) % 7) + 1;
    if (!c.dias.includes(iso)) continue;
    const horarios: Dia['horarios'] = [];
    for (let m = hi; m + dur <= hf; m += passo) {
      const ini = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), 0, m);
      const fim = new Date(ini.getTime() + dur * 60_000);
      if (ini.getTime() < minimo) continue;
      const ocupado = ocupados.some((a) => new Date(a.inicio) < fim && new Date(a.fim) > ini);
      if (ocupado) continue;
      horarios.push({
        inicio: ini.toISOString(),
        hora: `${String(ini.getHours()).padStart(2, '0')}:${String(ini.getMinutes()).padStart(2, '0')}`,
      });
    }
    if (horarios.length) out.push({ data: hojeIso(dia), horarios });
  }
  return out;
}

/* ───────── Textos ───────── */

const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const SEMANA_CURTA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

export function dataBr(iso: string): string {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function diaSemana(iso: string, curto = false): string {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return (curto ? SEMANA_CURTA : SEMANA)[d.getDay()];
}

export function horaBr(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function dataHoraBr(iso: string): string {
  return `${diaSemana(iso)}, ${dataBr(iso)} às ${horaBr(iso)}`;
}

export function duracaoTexto(s: Servico | undefined): string {
  return s?.duracao_min ? `${s.duracao_min} min` : A_CONFIRMAR;
}

/** Mensagem que o cliente manda para a loja ao confirmar pelo site. */
export function mensagemPedido(a: { servico: string; inicio: string; nome: string; whatsapp: string; obs?: string }): string {
  const linhas = [
    `Olá, ${LOJA.nome}! Quero agendar pelo site:`,
    `• Serviço: ${a.servico}`,
    `• Dia e horário: ${dataHoraBr(a.inicio)}`,
    `• Nome: ${a.nome}`,
    `• WhatsApp: ${a.whatsapp}`,
  ];
  if (a.obs?.trim()) linhas.push(`• Observação: ${a.obs.trim()}`);
  linhas.push('Fico no aguardo da confirmação.');
  return linhas.join('\n');
}

/** Mensagem que a loja manda para o cliente pelo painel. */
export function mensagemParaCliente(a: Agendamento): string {
  const c = cliente(a.cliente_id);
  const s = servico(a.servico_id);
  const nome = c?.nome?.split(' ')[0] ?? '';
  if (a.status === 'cancelado') {
    return `Olá, ${nome}! Aqui é da ${LOJA.nome}. Seu horário de ${s?.nome ?? 'atendimento'} em ${dataHoraBr(a.inicio)} foi cancelado. Quer marcar outro dia?`;
  }
  return `Olá, ${nome}! Aqui é da ${LOJA.nome}. Seu horário de ${s?.nome ?? 'atendimento'} está confirmado para ${dataHoraBr(a.inicio)}. Endereço: ${LOJA.endereco}, ${LOJA.bairro}, ${LOJA.cidade}. Até lá!`;
}

/* ───────── Acesso do painel (modo de teste) ───────── */

const SESSAO = 'caverna_mistica_sessao';

export function entrar(email: string, senha: string): boolean {
  const ok = email.trim().toLowerCase() === LOGIN_TESTE.email && senha === LOGIN_TESTE.senha;
  if (ok) {
    try { sessionStorage.setItem(SESSAO, '1'); } catch { /* ignora */ }
  }
  return ok;
}

export function logado(): boolean {
  try { return sessionStorage.getItem(SESSAO) === '1'; } catch { return false; }
}

export function sair(): void {
  try { sessionStorage.removeItem(SESSAO); } catch { /* ignora */ }
}

/** Garante que o banco local existe (cria os dados de exemplo na primeira visita). */
export function iniciarBanco(): void {
  db();
}
