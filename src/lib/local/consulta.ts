/**
 * Construtor de consultas do modo de teste, com a mesma interface do supabase-js
 * (from().select().eq()...). Aplica as mesmas permissões do RLS do Supabase.
 */
import { clonar, Row, salvar, tabela } from './store';
import {
  antesDeGravar,
  calcular,
  chavePrimaria,
  completarNova,
  depoisDeGravar,
  ErroBanco,
  TABELAS_DA_CASA,
  TABELAS_DO_USUARIO,
  unicas,
  validar,
} from './regras';
import { ehAdminDaCasa, ehAssociacao, terreiroDoUsuario, usuarioLogadoId } from './contexto';

type Filtro = (r: Row) => boolean;
type Resultado = { data: unknown; error: { message: string; code: string; details: string | null; hint: string | null } | null; count: number | null; status: number };

const SO_FUNCOES = new Set(['portal_sessoes', 'agendar_sessoes', 'portal_tentativas', 'push_assinaturas', 'auth_users', 'auth_email_envios', 'modelo_orixas', 'modelo_qualidades', 'modelo_sobrenomes_orisa']);

/* ───────── Permissões (espelho das políticas RLS) ───────── */

function podeVer(t: string, r: Row, uid: string | null, casa: string | null): boolean {
  if (SO_FUNCOES.has(t)) return false;
  if (t === 'profiles') return Boolean(uid) && (r.user_id === uid || (Boolean(casa) && r.terreiro_id === casa && ehAdminDaCasa(uid)));
  if (t === 'terreiros') return ehAssociacao(uid) || (Boolean(uid) && tabela('profiles').some((p) => p.user_id === uid && p.terreiro_id === r.id));
  if (t === 'associacao_admins') return ehAssociacao(uid);
  if (t === 'audit_log') return Boolean(casa) && r.terreiro_id === casa && ehAdminDaCasa(uid);
  if (TABELAS_DO_USUARIO.has(t)) return Boolean(uid) && r.user_id === uid;
  if (TABELAS_DA_CASA.has(t)) return Boolean(casa) && r.terreiro_id === casa;
  return false;
}

function negar(): never {
  throw new ErroBanco('new row violates row-level security policy', '42501');
}

function podeGravar(t: string, r: Row, uid: string | null, casa: string | null, velha?: Row): void {
  if (SO_FUNCOES.has(t) || !uid) negar();
  if (t === 'profiles') {
    if (!velha) {
      if (!casa || r.terreiro_id !== casa || !ehAdminDaCasa(uid)) throw new ErroBanco('Só o administrador da casa cria acessos.', '42501');
      return;
    }
    if (r.terreiro_id !== velha.terreiro_id || r.user_id !== velha.user_id) throw new ErroBanco('Não é possível mudar o acesso de casa.', '42501');
    const sensivel = ['is_admin', 'ativo', 'permissions', 'role'].some((c) => JSON.stringify(r[c]) !== JSON.stringify(velha[c]));
    if (sensivel && !ehAdminDaCasa(uid)) throw new ErroBanco('Só o administrador da casa muda permissões.', '42501');
    if (velha.user_id !== uid && !(velha.terreiro_id === casa && ehAdminDaCasa(uid))) negar();
    return;
  }
  if (t === 'terreiros') {
    if (!ehAssociacao(uid)) negar();
    return;
  }
  if (t === 'associacao_admins') negar();
  if (t === 'audit_log' && velha) negar();
  if (TABELAS_DO_USUARIO.has(t)) {
    if (r.user_id !== uid) negar();
    return;
  }
  if (TABELAS_DA_CASA.has(t)) {
    if (!casa || r.terreiro_id !== casa) negar();
    return;
  }
  negar();
}

/* ───────── Filtros ───────── */

function comparar(a: unknown, b: unknown): number {
  if (a == null && b == null) return 0;
  if (a == null) return -1;
  if (b == null) return 1;
  const na = Number(a);
  const nb = Number(b);
  if (typeof a !== 'boolean' && typeof b !== 'boolean' && a !== '' && b !== '' && Number.isFinite(na) && Number.isFinite(nb) && !/^\d{4}-\d{2}/.test(String(a))) return na - nb;
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}

function igual(a: unknown, b: unknown): boolean {
  if (a == null || b == null) return false;
  if (typeof a === 'object' || typeof b === 'object') return JSON.stringify(a) === JSON.stringify(b);
  return String(a) === String(b);
}

function curinga(padrao: string, sensivel: boolean): RegExp {
  const esc = padrao.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.');
  return new RegExp(`^${esc}$`, sensivel ? 's' : 'is');
}

function valorFiltro(v: string): unknown {
  if (v === 'null') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return v.replace(/^"(.*)"$/, '$1');
}

function filtroOperador(col: string, op: string, valor: unknown): Filtro {
  switch (op) {
    case 'eq':
      return (r) => igual(r[col], valor);
    case 'neq':
      return (r) => r[col] != null && !igual(r[col], valor);
    case 'gt':
      return (r) => r[col] != null && comparar(r[col], valor) > 0;
    case 'gte':
      return (r) => r[col] != null && comparar(r[col], valor) >= 0;
    case 'lt':
      return (r) => r[col] != null && comparar(r[col], valor) < 0;
    case 'lte':
      return (r) => r[col] != null && comparar(r[col], valor) <= 0;
    case 'is':
      return (r) => (valor === null ? r[col] == null : r[col] === valor);
    case 'like':
      return (r) => r[col] != null && curinga(String(valor), true).test(String(r[col]));
    case 'ilike':
      return (r) => r[col] != null && curinga(String(valor), false).test(String(r[col]));
    case 'in': {
      const lista = Array.isArray(valor)
        ? valor
        : String(valor).replace(/^\(|\)$/g, '').split(',').map((x) => valorFiltro(x.trim()));
      return (r) => lista.some((v) => igual(r[col], v));
    }
    case 'contains':
      return (r) => Array.isArray(r[col]) && (valor as unknown[]).every((v) => (r[col] as unknown[]).some((x) => igual(x, v)));
    default:
      throw new ErroBanco(`Operador não suportado no modo de teste: ${op}`);
  }
}

/** Divide por vírgulas no nível de fora dos parênteses. */
function dividir(s: string): string[] {
  const out: string[] = [];
  let nivel = 0;
  let atual = '';
  for (const ch of s) {
    if (ch === '(') nivel += 1;
    if (ch === ')') nivel -= 1;
    if (ch === ',' && nivel === 0) {
      out.push(atual);
      atual = '';
    } else atual += ch;
  }
  if (atual.trim()) out.push(atual);
  return out.map((x) => x.trim());
}

/** Filtros no formato do PostgREST: "col.op.valor,and(col.op.valor,...)". */
function filtroTexto(expr: string, conector: 'or' | 'and'): Filtro {
  const partes = dividir(expr).map((p): Filtro => {
    const grupo = /^(and|or)\((.*)\)$/.exec(p);
    if (grupo) return filtroTexto(grupo[2], grupo[1] as 'or' | 'and');
    const [col, op, ...resto] = p.split('.');
    const neg = op === 'not';
    const opReal = neg ? resto.shift()! : op;
    const f = filtroOperador(col, opReal, valorFiltro(resto.join('.')));
    return neg ? (r) => !f(r) : f;
  });
  return conector === 'or' ? (r) => partes.some((f) => f(r)) : (r) => partes.every((f) => f(r));
}

/* ───────── Seleção de colunas ───────── */

type Coluna = { nome: string; alias: string; filhos?: Coluna[] };

function parseColunas(s: string): Coluna[] {
  return dividir(s.replace(/\s+/g, ' ')).map((item) => {
    let alias = '';
    let resto = item;
    const m = /^([a-zA-Z0-9_]+):(.*)$/.exec(item);
    if (m) {
      alias = m[1];
      resto = m[2];
    }
    const rel = /^([a-zA-Z0-9_]+)(?:![a-zA-Z0-9_]+)?\((.*)\)$/.exec(resto.trim());
    if (rel) return { nome: rel[1], alias: alias || rel[1], filhos: parseColunas(rel[2]) };
    const nome = resto.trim().split('::')[0];
    return { nome, alias: alias || nome };
  });
}

function singular(t: string): string {
  return t.replace(/s$/, '');
}

function projetar(t: string, r: Row, cols: Coluna[]): Row {
  const out: Row = {};
  for (const c of cols) {
    if (c.nome === '*') {
      Object.assign(out, clonar(r));
      continue;
    }
    if (c.filhos) {
      const fkFilho = `${singular(t)}_id`;
      const filhos = tabela(c.nome).filter((x) => x[fkFilho] === r.id);
      if (filhos.length || !(`${singular(c.nome)}_id` in r)) {
        out[c.alias] = filhos.map((x) => projetar(c.nome, x, c.filhos!));
      } else {
        const pai = tabela(c.nome).find((x) => x.id === r[`${singular(c.nome)}_id`]);
        out[c.alias] = pai ? projetar(c.nome, pai, c.filhos!) : null;
      }
      continue;
    }
    out[c.alias] = r[c.nome] === undefined ? null : clonar(r[c.nome]);
  }
  return out;
}

/* ───────── Consulta ───────── */

type Operacao = 'select' | 'insert' | 'update' | 'upsert' | 'delete';

export class Consulta implements PromiseLike<Resultado> {
  private op: Operacao = 'select';
  private filtros: Filtro[] = [];
  private ordens: Array<{ col: string; asc: boolean; nullsFirst?: boolean }> = [];
  private limite: number | null = null;
  private inicio = 0;
  private colunas = '*';
  private retornar = false;
  private contar = false;
  private soCabecalho = false;
  private unico: 'single' | 'maybe' | null = null;
  private dados: Row[] = [];
  private patch: Row = {};
  private conflito: string[] | null = null;
  private ignorarDuplicados = false;

  constructor(private t: string) {}

  select(colunas = '*', opcoes?: { count?: string; head?: boolean }) {
    this.colunas = colunas || '*';
    if (this.op === 'select') {
      this.contar = Boolean(opcoes?.count);
      this.soCabecalho = Boolean(opcoes?.head);
    } else this.retornar = true;
    return this;
  }

  insert(linhas: Row | Row[]) {
    this.op = 'insert';
    this.dados = Array.isArray(linhas) ? linhas : [linhas];
    return this;
  }

  upsert(linhas: Row | Row[], opcoes?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    this.op = 'upsert';
    this.dados = Array.isArray(linhas) ? linhas : [linhas];
    this.conflito = opcoes?.onConflict ? opcoes.onConflict.split(',').map((s) => s.trim()) : null;
    this.ignorarDuplicados = Boolean(opcoes?.ignoreDuplicates);
    return this;
  }

  update(patch: Row) {
    this.op = 'update';
    this.patch = patch;
    return this;
  }

  delete() {
    this.op = 'delete';
    return this;
  }

  private add(f: Filtro) {
    this.filtros.push(f);
    return this;
  }

  eq(c: string, v: unknown) { return this.add(filtroOperador(c, 'eq', v)); }
  neq(c: string, v: unknown) { return this.add(filtroOperador(c, 'neq', v)); }
  gt(c: string, v: unknown) { return this.add(filtroOperador(c, 'gt', v)); }
  gte(c: string, v: unknown) { return this.add(filtroOperador(c, 'gte', v)); }
  lt(c: string, v: unknown) { return this.add(filtroOperador(c, 'lt', v)); }
  lte(c: string, v: unknown) { return this.add(filtroOperador(c, 'lte', v)); }
  is(c: string, v: unknown) { return this.add(filtroOperador(c, 'is', v)); }
  like(c: string, v: string) { return this.add(filtroOperador(c, 'like', v)); }
  ilike(c: string, v: string) { return this.add(filtroOperador(c, 'ilike', v)); }
  in(c: string, v: unknown[]) { return this.add(filtroOperador(c, 'in', v)); }
  contains(c: string, v: unknown[]) { return this.add(filtroOperador(c, 'contains', v)); }
  match(obj: Row) {
    Object.entries(obj).forEach(([c, v]) => this.add(filtroOperador(c, 'eq', v)));
    return this;
  }
  not(c: string, op: string, v: unknown) {
    const f = filtroOperador(c, op, v);
    return this.add((r) => !f(r));
  }
  or(expr: string) { return this.add(filtroTexto(expr, 'or')); }
  filter(c: string, op: string, v: unknown) { return this.add(filtroOperador(c, op, v)); }

  order(col: string, opcoes?: { ascending?: boolean; nullsFirst?: boolean }) {
    this.ordens.push({ col, asc: opcoes?.ascending !== false, nullsFirst: opcoes?.nullsFirst });
    return this;
  }

  limit(n: number) {
    this.limite = n;
    return this;
  }

  range(de: number, ate: number) {
    this.inicio = de;
    this.limite = ate - de + 1;
    return this;
  }

  single() {
    this.unico = 'single';
    return this;
  }

  maybeSingle() {
    this.unico = 'maybe';
    return this;
  }

  abortSignal() {
    return this;
  }

  then<A = Resultado, B = never>(ok?: ((v: Resultado) => A | PromiseLike<A>) | null, falha?: ((e: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    return Promise.resolve()
      .then(() => this.executar())
      .then(ok, falha);
  }

  private executar(): Resultado {
    try {
      const uid = usuarioLogadoId();
      const casa = terreiroDoUsuario(uid);
      const linhas = tabela(this.t);
      const passa = (r: Row) => podeVer(this.t, r, uid, casa) && this.filtros.every((f) => f(r));
      let afetadas: Row[] = [];

      if (this.op === 'select') {
        afetadas = linhas.filter(passa);
      } else if (this.op === 'insert' || this.op === 'upsert') {
        for (const bruta of this.dados) {
          const nova = completarNova(this.t, bruta, casa, uid);
          const chave = this.op === 'upsert' ? this.conflito ?? chavePrimaria(this.t) : null;
          const existente = chave ? linhas.find((r) => chave.every((c) => nova[c] !== undefined && igual(r[c], nova[c]))) : undefined;
          if (existente) {
            if (this.ignorarDuplicados) continue;
            if (!podeVer(this.t, existente, uid, casa)) negar();
            const velha = clonar(existente);
            const candidata = calcular(this.t, { ...existente, ...bruta });
            podeGravar(this.t, candidata, uid, casa, velha);
            antesDeGravar(this.t, candidata);
            validar(this.t, candidata);
            Object.assign(existente, candidata);
            depoisDeGravar(this.t, 'update', existente, velha, uid);
            afetadas.push(existente);
            continue;
          }
          podeGravar(this.t, nova, uid, casa);
          antesDeGravar(this.t, nova);
          validar(this.t, nova);
          for (const grupo of unicas(this.t)) {
            if (grupo.every((c) => nova[c] != null) && linhas.some((r) => grupo.every((c) => igual(r[c], nova[c])))) {
              throw new ErroBanco(`duplicate key value violates unique constraint "${this.t}_${grupo.join('_')}_key"`, '23505');
            }
          }
          linhas.push(nova);
          depoisDeGravar(this.t, 'insert', nova, null, uid);
          afetadas.push(nova);
        }
      } else if (this.op === 'update') {
        for (const r of linhas.filter(passa)) {
          const velha = clonar(r);
          const candidata = calcular(this.t, { ...r, ...this.patch });
          podeGravar(this.t, candidata, uid, casa, velha);
          antesDeGravar(this.t, candidata);
          validar(this.t, candidata);
          for (const grupo of unicas(this.t)) {
            if (grupo.some((c) => c in this.patch) && grupo.every((c) => candidata[c] != null)
              && linhas.some((o) => o !== r && grupo.every((c) => igual(o[c], candidata[c])))) {
              throw new ErroBanco(`duplicate key value violates unique constraint "configuracoes_portal_slug_uniq"`, '23505');
            }
          }
          Object.assign(r, candidata);
          depoisDeGravar(this.t, 'update', r, velha, uid);
          afetadas.push(r);
        }
      } else if (this.op === 'delete') {
        const alvo = linhas.filter(passa);
        for (const r of alvo) {
          podeGravar(this.t, r, uid, casa, r);
          linhas.splice(linhas.indexOf(r), 1);
          depoisDeGravar(this.t, 'delete', null, r, uid);
        }
        afetadas = alvo;
      }
      if (this.op !== 'select') salvar();

      const total = afetadas.length;
      if (this.op === 'select') {
        afetadas = [...afetadas];
        for (let i = this.ordens.length - 1; i >= 0; i -= 1) {
          const { col, asc, nullsFirst } = this.ordens[i];
          afetadas.sort((a, b) => {
            const an = a[col] == null;
            const bn = b[col] == null;
            if (an || bn) {
              if (an && bn) return 0;
              const primeiroNulo = nullsFirst ?? !asc;
              return an ? (primeiroNulo ? -1 : 1) : primeiroNulo ? 1 : -1;
            }
            const c = comparar(a[col], b[col]);
            return asc ? c : -c;
          });
        }
        if (this.inicio || this.limite != null) afetadas = afetadas.slice(this.inicio, this.limite != null ? this.inicio + this.limite : undefined);
      } else if (this.limite != null) {
        afetadas = afetadas.slice(0, this.limite);
      }

      const devolve = this.op === 'select' || this.retornar;
      let data: unknown = devolve && !this.soCabecalho ? afetadas.map((r) => projetar(this.t, r, parseColunas(this.colunas))) : null;
      if (this.unico && Array.isArray(data)) {
        if (data.length > 1) throw new ErroBanco('JSON object requested, multiple (or no) rows returned', 'PGRST116');
        if (data.length === 0) {
          if (this.unico === 'single') throw new ErroBanco('JSON object requested, multiple (or no) rows returned', 'PGRST116');
          data = null;
        } else data = data[0];
      }
      return { data, error: null, count: this.contar ? total : null, status: 200 };
    } catch (e) {
      const err = e instanceof ErroBanco ? e : new ErroBanco(e instanceof Error ? e.message : String(e));
      return { data: null, error: { message: err.message, code: err.code, details: err.details, hint: err.hint }, count: null, status: 400 };
    }
  }
}
