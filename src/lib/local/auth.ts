/** Login do modo de teste (mesma interface de supabase.auth). Senhas ficam no navegador: só para testes. */
import { agoraIso, salvar, tabela, uuid } from './store';
import { definirSessao, usuarioLogadoId } from './contexto';

type Evento = 'INITIAL_SESSION' | 'SIGNED_IN' | 'SIGNED_OUT' | 'USER_UPDATED' | 'PASSWORD_RECOVERY';
type Ouvinte = (evento: Evento, sessao: Sessao | null) => void;
type Sessao = { access_token: string; token_type: string; user: Usuario };
type Usuario = { id: string; email: string; user_metadata: Record<string, unknown>; app_metadata: Record<string, unknown>; aud: string; created_at: string };

const ouvintes = new Set<Ouvinte>();

function usuario(id: string | null): Usuario | null {
  const u = id ? tabela('auth_users').find((x) => x.id === id) : null;
  if (!u) return null;
  return { id: u.id, email: u.email, user_metadata: { nome_exibicao: u.nome_exibicao ?? null }, app_metadata: {}, aud: 'authenticated', created_at: u.created_at };
}

function sessaoAtual(): Sessao | null {
  const u = usuario(usuarioLogadoId());
  return u ? { access_token: `teste-${u.id}`, token_type: 'bearer', user: u } : null;
}

function avisar(evento: Evento): void {
  const s = sessaoAtual();
  ouvintes.forEach((fn) => {
    try {
      fn(evento, s);
    } catch {
      /* ouvinte com erro não derruba os outros */
    }
  });
}

/** Cria usuário de login (usado pelos dados de exemplo e pelas funções criar-acesso/criar-terreiro). */
export function criarUsuario(email: string, senha: string, nome: string | null = null): string {
  const id = uuid();
  tabela('auth_users').push({ id, email: email.trim().toLowerCase(), senha, nome_exibicao: nome, created_at: agoraIso() });
  salvar();
  return id;
}

export function apagarUsuario(id: string): void {
  const t = tabela('auth_users');
  const i = t.findIndex((u) => u.id === id);
  if (i >= 0) t.splice(i, 1);
  salvar();
}

export function emailJaUsado(email: string): boolean {
  return tabela('auth_users').some((u) => u.email === email.trim().toLowerCase());
}

const erroAuth = (message: string, status = 400) => ({ name: 'AuthApiError', message, status });

export const authLocal = {
  async getSession() {
    return { data: { session: sessaoAtual() }, error: null };
  },
  async getUser() {
    const u = usuario(usuarioLogadoId());
    return u ? { data: { user: u }, error: null } : { data: { user: null }, error: erroAuth('Auth session missing!', 401) };
  },
  async signInWithPassword({ email, password }: { email: string; password: string }) {
    const u = tabela('auth_users').find((x) => x.email === String(email ?? '').trim().toLowerCase() && x.senha === password);
    if (!u) return { data: { user: null, session: null }, error: erroAuth('Invalid login credentials') };
    definirSessao(u.id);
    const s = sessaoAtual();
    queueMicrotask(() => avisar('SIGNED_IN'));
    return { data: { user: s?.user ?? null, session: s }, error: null };
  },
  async signOut() {
    definirSessao(null);
    queueMicrotask(() => avisar('SIGNED_OUT'));
    return { error: null };
  },
  async updateUser(dados: { password?: string; data?: Record<string, unknown> }) {
    const u = tabela('auth_users').find((x) => x.id === usuarioLogadoId());
    if (!u) return { data: { user: null }, error: erroAuth('Auth session missing!', 401) };
    if (dados.password) {
      if (dados.password.length < 6) return { data: { user: null }, error: erroAuth('Password should be at least 6 characters.', 422) };
      if (dados.password === u.senha) return { data: { user: null }, error: erroAuth('New password should be different from the old password.', 422) };
      u.senha = dados.password;
    }
    if (dados.data?.nome_exibicao !== undefined) u.nome_exibicao = dados.data.nome_exibicao;
    salvar();
    queueMicrotask(() => avisar('USER_UPDATED'));
    return { data: { user: usuario(u.id) }, error: null };
  },
  async resetPasswordForEmail() {
    return { data: {}, error: null };
  },
  async verifyOtp() {
    return { data: { user: null, session: null }, error: erroAuth('No modo de teste não há e-mail de redefinição. Peça ao administrador da casa ou restaure os dados de exemplo.') };
  },
  async exchangeCodeForSession() {
    return { data: { user: null, session: null }, error: erroAuth('No modo de teste não há e-mail de redefinição.') };
  },
  onAuthStateChange(fn: Ouvinte) {
    ouvintes.add(fn);
    queueMicrotask(() => fn('INITIAL_SESSION', sessaoAtual()));
    return { data: { subscription: { id: uuid(), unsubscribe: () => ouvintes.delete(fn) } } };
  },
};
