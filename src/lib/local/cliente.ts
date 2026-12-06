/**
 * Cliente do modo de teste: mesma interface usada do supabase-js (from, rpc, auth, functions),
 * gravando tudo no localStorage. Quando o projeto Supabase existir, basta preencher
 * REACT_APP_SUPABASE_URL e REACT_APP_SUPABASE_ANON_KEY no .env.local: o app passa a usar o banco real.
 */
import './semente';
import { db, restaurarBanco } from './store';
import { Consulta } from './consulta';
import { chamarRpc } from './funcoesBanco';
import { invocarFuncao } from './funcoesEdge';
import { authLocal } from './auth';
import { definirSessao } from './contexto';

export function criarClienteLocal() {
  db();
  return {
    from: (t: string) => new Consulta(t),
    rpc: (nome: string, args?: Record<string, unknown>) => chamarRpc(nome, args),
    auth: authLocal,
    functions: { invoke: invocarFuncao },
  };
}

/** Apaga os dados deste navegador e volta aos dados de exemplo (sai do login). */
export function restaurarDadosDeExemplo(): void {
  definirSessao(null);
  restaurarBanco();
}
