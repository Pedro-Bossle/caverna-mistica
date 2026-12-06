/** Quem está logado no modo de teste e qual casa ele enxerga (o "RLS" local). */
import { Row, tabela } from './store';

const CHAVE_SESSAO = 'saas_terreiros_teste_sessao';

export function usuarioLogadoId(): string | null {
  try {
    const s = JSON.parse(localStorage.getItem(CHAVE_SESSAO) || 'null') as { userId?: string } | null;
    const id = s?.userId ?? null;
    if (id && !tabela('auth_users').some((u) => u.id === id)) return null;
    return id;
  } catch {
    return null;
  }
}

export function definirSessao(userId: string | null): void {
  try {
    if (userId) localStorage.setItem(CHAVE_SESSAO, JSON.stringify({ userId }));
    else localStorage.removeItem(CHAVE_SESSAO);
  } catch {
    /* sem storage: sessão só nesta aba */
  }
}

export function terreiroLiberado(id: string | null | undefined): boolean {
  if (!id) return false;
  const t = tabela('terreiros').find((x) => x.id === id);
  if (!t) return false;
  if (t.status === 'ativa') return true;
  if (t.status === 'teste') {
    const hoje = new Date();
    const hojeStr = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
    return !t.teste_ate || String(t.teste_ate) >= hojeStr;
  }
  return false;
}

export function perfilDe(userId: string | null): Row | undefined {
  if (!userId) return undefined;
  return tabela('profiles').find((p) => p.user_id === userId);
}

/** Casa do usuário logado (perfil ativo e casa liberada), como app_terreiro_id(). */
export function terreiroDoUsuario(userId = usuarioLogadoId()): string | null {
  const p = perfilDe(userId);
  if (!p || p.ativo === false || !p.terreiro_id) return null;
  return terreiroLiberado(p.terreiro_id) ? p.terreiro_id : null;
}

export function ehAssociacao(userId = usuarioLogadoId()): boolean {
  return Boolean(userId && tabela('associacao_admins').some((a) => a.user_id === userId));
}

export function ehAdminDaCasa(userId = usuarioLogadoId()): boolean {
  const p = perfilDe(userId);
  return Boolean(p?.is_admin && p.ativo !== false && p.terreiro_id && p.terreiro_id === terreiroDoUsuario(userId));
}
