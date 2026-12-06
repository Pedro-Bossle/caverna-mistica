import { createClient } from '@supabase/supabase-js';
import { criarClienteLocal } from './local/cliente';

/**
 * Apenas URL + anon/publishable key (públicas por desenho do Supabase).
 * Nunca use service_role com prefixo REACT_APP_ — CRA embute REACT_APP_* no bundle do browser.
 *
 * Sem essas variáveis (ou com REACT_APP_MODO_TESTE=true), o app roda no MODO DE TESTE:
 * tudo fica no localStorage do navegador, com dados de exemplo (src/lib/local).
 * Preenchendo o .env.local com o projeto Supabase, o mesmo código passa a usar o banco real.
 */
const supabaseUrl = process.env.REACT_APP_SUPABASE_URL?.trim();
const supabaseAnonKey = process.env.REACT_APP_SUPABASE_ANON_KEY?.trim();

export const MODO_TESTE = process.env.REACT_APP_MODO_TESTE === 'true' || !supabaseUrl || !supabaseAnonKey;

/** @type {import('@supabase/supabase-js').SupabaseClient} */
export const supabase = MODO_TESTE
  ? /** @type {any} */ (criarClienteLocal())
  : createClient(/** @type {string} */ (supabaseUrl), /** @type {string} */ (supabaseAnonKey));
