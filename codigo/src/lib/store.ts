/**
 * Modo de teste: "banco" guardado no localStorage do navegador (reaproveitado do SAAS-Terreiros).
 * Mesma ideia do modo de teste do SAAS-Terreiros: tabelas em JSON, ids sequenciais e
 * "Restaurar dados de exemplo". Quando houver backend, troca-se só esta camada.
 */
export type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

type Banco = {
  versao: number;
  tabelas: Record<string, Row[]>;
  seq: Record<string, number>;
};

const CHAVE = 'caverna_mistica_teste_db';
const VERSAO = 1;

let banco: Banco | null = null;
let semeador: ((b: Banco) => void) | null = null;

export function registrarSemeador(fn: (b: Banco) => void): void {
  semeador = fn;
}

function vazio(): Banco {
  return { versao: VERSAO, tabelas: {}, seq: {} };
}

export function db(): Banco {
  if (banco) return banco;
  try {
    const bruto = localStorage.getItem(CHAVE);
    if (bruto) {
      const b = JSON.parse(bruto) as Banco;
      if (b?.versao === VERSAO && b.tabelas) {
        banco = b;
        return banco;
      }
    }
  } catch {
    /* armazenamento indisponível ou corrompido: recomeça */
  }
  banco = vazio();
  semeador?.(banco);
  salvar();
  return banco;
}

let agendado = false;
export function salvar(): void {
  if (agendado) return;
  agendado = true;
  queueMicrotask(() => {
    agendado = false;
    try {
      if (banco) localStorage.setItem(CHAVE, JSON.stringify(banco));
    } catch {
      /* cota cheia ou bloqueado: continua só em memória */
    }
  });
}

/** Apaga tudo e volta aos dados de exemplo. */
export function restaurarBanco(): void {
  banco = vazio();
  semeador?.(banco);
  try {
    localStorage.setItem(CHAVE, JSON.stringify(banco));
  } catch {
    /* ignora */
  }
}

export function tabela(nome: string): Row[] {
  const b = db();
  if (!b.tabelas[nome]) b.tabelas[nome] = [];
  return b.tabelas[nome];
}

export function proximoId(nome: string): number {
  const b = db();
  const atual = b.seq[nome] ?? Math.max(0, ...tabela(nome).map((r) => Number(r.id) || 0));
  b.seq[nome] = atual + 1;
  return atual + 1;
}

export function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function token(bytes = 18): string {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export function agoraIso(): string {
  return new Date().toISOString();
}

/** Data de hoje no fuso local (YYYY-MM-DD). */
export function hojeIso(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function clonar<T>(v: T): T {
  return v == null ? v : JSON.parse(JSON.stringify(v));
}
