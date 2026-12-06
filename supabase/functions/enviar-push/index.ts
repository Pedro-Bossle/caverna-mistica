// Edge Function: envia notificações Web Push para os aparelhos inscritos (push_assinaturas).
// Chamada pelo banco (gatilhos e pg_cron via _push_enviar) com o cabeçalho x-push-segredo.
// As chaves VAPID e o segredo ficam no Supabase Vault e são lidos por push_config_envio()
// (só service_role). Secrets do ambiente usados: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
// Corpo: { terreiro_id, publico: 'equipe' | 'membro' | 'pessoa', pessoa_id?, titulo, corpo, url, tag }
// Sempre filtra pela casa (terreiro_id): cada casa só avisa os próprios aparelhos.
// Deploy: supabase functions deploy enviar-push --no-verify-jwt

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import webpush from 'npm:web-push@3.6.7';

type Config = { publica: string; privada: string; segredo: string };
type Corpo = {
  terreiro_id?: string;
  publico?: 'equipe' | 'membro' | 'pessoa';
  pessoa_id?: string;
  titulo?: string;
  corpo?: string;
  url?: string;
  tag?: string;
};

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

let config: Config | null = null;
async function carregarConfig(): Promise<Config> {
  if (config) return config;
  const { data, error } = await supabase.rpc('push_config_envio');
  if (error || !data?.privada || !data?.publica || !data?.segredo) throw new Error('Configuração de push indisponível');
  config = data as Config;
  webpush.setVapidDetails(Deno.env.get('SITE_URL') || 'mailto:contato@example.com', config.publica, config.privada);
  return config;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** Comparação em tempo constante */
function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i += 1) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ erro: 'Método não permitido' }, 405);

  let cfg: Config;
  try {
    cfg = await carregarConfig();
  } catch (e) {
    return json({ erro: (e as Error).message }, 500);
  }
  if (!iguais(req.headers.get('x-push-segredo') ?? '', cfg.segredo)) return json({ erro: 'Não autorizado' }, 401);

  let corpo: Corpo;
  try {
    corpo = await req.json();
  } catch {
    return json({ erro: 'JSON inválido' }, 400);
  }
  const titulo = String(corpo.titulo ?? '').slice(0, 120);
  if (!titulo) return json({ erro: 'Sem título' }, 400);

  const terreiroId = String(corpo.terreiro_id ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(terreiroId)) return json({ erro: 'Casa inválida' }, 400);
  let q = supabase.from('push_assinaturas').select('id, endpoint, p256dh, auth').eq('terreiro_id', terreiroId);
  if (corpo.publico === 'equipe') q = q.eq('publico', 'equipe');
  else if (corpo.publico === 'membro') q = q.eq('publico', 'membro');
  else if (corpo.publico === 'pessoa' && corpo.pessoa_id) q = q.eq('pessoa_id', corpo.pessoa_id);
  else return json({ erro: 'Público inválido' }, 400);

  const { data: subs, error } = await q.limit(1000);
  if (error) return json({ erro: error.message }, 500);

  const payload = JSON.stringify({
    title: titulo,
    body: String(corpo.corpo ?? '').slice(0, 300),
    url: String(corpo.url ?? '/').startsWith('/') ? corpo.url : '/',
    tag: corpo.tag ?? undefined,
  });

  let enviados = 0;
  const removidos: string[] = [];
  let falhas = 0;
  await Promise.all(
    (subs ?? []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
          TTL: 60 * 60 * 24,
          urgency: 'normal',
        });
        enviados += 1;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        // 404/410: o aparelho cancelou ou a inscrição expirou
        if (status === 404 || status === 410) removidos.push(s.id);
        else falhas += 1;
      }
    }),
  );
  if (removidos.length) await supabase.from('push_assinaturas').delete().in('id', removidos);

  return json({ enviados, removidos: removidos.length, falhas });
});
