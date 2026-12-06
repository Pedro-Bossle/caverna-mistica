// Edge Function: envia o e-mail de redefinição de senha com o visual da plataforma (Resend),
// no lugar do modelo padrão do Supabase.
// Gera o token com auth.admin.generateLink e monta o link próprio:
//   {site}/redefinir-senha?token_hash=...&type=recovery  (a página chama verifyOtp)
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, EMAIL_FROM
// Opcional: EMAIL_PUBLIC_BASE_URL (endereço do site; padrão SITE_URL), PLATAFORMA_NOME
//           EMAIL_ALLOWED_ORIGINS (lista separada por vírgula de origens aceitas para o link)
// Deploy: supabase functions deploy enviar-redefinicao-senha --no-verify-jwt

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const NOME_ILE_PADRAO = Deno.env.get('PLATAFORMA_NOME') || 'Plataforma Terreiros';
const LIMITE_POR_EMAIL_HORA = 3;
const LIMITE_GLOBAL_HORA = 30;

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function validarEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function publicBaseUrl(): string {
  return (Deno.env.get('EMAIL_PUBLIC_BASE_URL') || Deno.env.get('SITE_URL') || '').replace(/\/$/, '');
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Só aceita origens conhecidas (evita usar o e-mail da casa para links de terceiros). */
function resolverOrigem(siteUrl: string): string {
  const base = publicBaseUrl();
  let pedida: URL;
  try {
    pedida = new URL(siteUrl);
  } catch {
    return base;
  }
  const baseHost = new URL(base).hostname.replace(/^www\./, '');
  const extras = (Deno.env.get('EMAIL_ALLOWED_ORIGINS') || '')
    .split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean);
  const host = pedida.hostname;
  const ok =
    host === baseHost ||
    host === `www.${baseHost}` ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    extras.includes(pedida.origin);
  return ok ? pedida.origin : base;
}

let assinaturaNome = Deno.env.get('PLATAFORMA_NOME') || 'Plataforma Terreiros';

function signatureHtml(): string {
  return `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:28px;border-collapse:collapse;">
  <tr>
    <td style="padding-top:18px;border-top:1px solid #e8e0d8;font-family:Georgia,'Times New Roman',serif;font-size:16px;color:#530526;font-weight:700;">
      ${escapeHtml(assinaturaNome)}
    </td>
  </tr>
</table>`;
}

function montarHtml(nome: string | null, link: string): string {
  const p = "margin:0 0 14px;font-family:Georgia,'Times New Roman',serif;font-size:16px;line-height:1.55;color:#2c241c;";
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /></head>
<body style="margin:0;padding:0;background:#f7f5f3;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#f7f5f3;border-collapse:collapse;">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="560" style="max-width:560px;width:100%;background:#ffffff;border:1px solid #e8e0d8;border-radius:12px;border-collapse:collapse;">
          <tr><td style="height:6px;background:#530526;border-radius:12px 12px 0 0;font-size:0;line-height:0;">&nbsp;</td></tr>
          <tr>
            <td style="padding:28px 28px 24px;">
              <h1 style="margin:0 0 18px;font-family:Georgia,'Times New Roman',serif;font-size:20px;line-height:1.3;color:#530526;font-weight:700;">Redefinir sua senha</h1>
              <p style="${p}">Olá${nome ? ` <strong>${escapeHtml(nome)}</strong>` : ''},</p>
              <p style="${p}">Recebemos um pedido para redefinir a senha da sua conta na área restrita da casa. Toque no botão abaixo para escolher uma nova senha.</p>
              <p style="margin:0 0 18px;">
                <a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 18px;background:#530526;color:#ffffff;text-decoration:none;border-radius:8px;font-family:system-ui,sans-serif;font-size:14px;font-weight:600;">Criar nova senha</a>
              </p>
              <p style="margin:0 0 8px;font-family:system-ui,sans-serif;font-size:13px;line-height:1.5;color:#666;">O link vale por 1 hora e só pode ser usado uma vez.</p>
              <p style="margin:0 0 8px;font-family:system-ui,sans-serif;font-size:13px;line-height:1.5;color:#666;">Se você não pediu a troca, ignore este e-mail: sua senha continua a mesma.</p>
              <p style="margin:0;font-family:system-ui,sans-serif;font-size:12px;line-height:1.5;color:#9a8f84;word-break:break-all;">Se o botão não abrir, copie este endereço no navegador:<br />${escapeHtml(link)}</p>
              ${signatureHtml()}
            </td>
          </tr>
        </table>
        <p style="margin:16px 0 0;font-family:system-ui,sans-serif;font-size:11px;line-height:1.4;color:#9a8f84;text-align:center;">Mensagem automática · Não responda a este e-mail</p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/** Remetente com o nome da casa do acesso (ou da plataforma, para a associação). */
async function resolveFrom(
  // deno-lint-ignore no-explicit-any
  client: any,
  terreiroId: string | null,
): Promise<string> {
  const envFrom = Deno.env.get('EMAIL_FROM') || '';
  const m = envFrom.match(/<\s*([^>\s]+@[^>\s]+)\s*>/);
  const email = (m?.[1] || (envFrom.includes('@') && !envFrom.includes(' ') ? envFrom.trim() : '')).toLowerCase();
  let nome = NOME_ILE_PADRAO;
  if (terreiroId) {
    const { data } = await client.from('configuracoes_terreiro').select('nome_ile').eq('terreiro_id', terreiroId).maybeSingle();
    nome = String(data?.nome_ile ?? '').trim().replace(/"/g, '') || NOME_ILE_PADRAO;
  }
  assinaturaNome = nome;
  return email ? `"${nome}" <${email}>` : envFrom;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return json(405, { error: 'Método não permitido' });
  }

  // Resposta neutra: nunca revela se o e-mail tem conta.
  const neutro = () => json(200, { ok: true });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const apiKey = Deno.env.get('RESEND_API_KEY') ?? '';
    if (!supabaseUrl || !serviceKey) {
      return json(500, { error: 'Função sem variáveis de ambiente Supabase.' });
    }
    if (!apiKey) {
      return json(503, { error: 'Envio de e-mail não configurado (RESEND_API_KEY).' });
    }

    const body = (await req.json().catch(() => ({}))) as { email?: string; site_url?: string };
    const email = String(body.email ?? '').trim().toLowerCase();
    if (!validarEmail(email)) {
      return json(400, { error: 'Informe um e-mail válido.' });
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Limite simples de envios (por e-mail e geral) na última hora.
    const umaHora = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const [{ count: porEmail }, { count: geral }] = await Promise.all([
      admin.from('auth_email_envios').select('id', { count: 'exact', head: true }).eq('email', email).gte('created_at', umaHora),
      admin.from('auth_email_envios').select('id', { count: 'exact', head: true }).gte('created_at', umaHora),
    ]);
    if ((porEmail ?? 0) >= LIMITE_POR_EMAIL_HORA || (geral ?? 0) >= LIMITE_GLOBAL_HORA) {
      return json(429, { error: 'Muitos pedidos de redefinição. Aguarde alguns minutos e tente de novo.' });
    }
    await admin.from('auth_email_envios').insert({ email, tipo: 'recovery' });

    // Só contas com acesso ativo (de uma casa ou da diretoria da associação) recebem o link.
    let { data: perfil } = await admin
      .from('profiles')
      .select('user_id, nome_exibicao, ativo, terreiro_id')
      .ilike('email', email)
      .maybeSingle();
    if (!perfil) {
      const { data: assoc } = await admin.from('associacao_admins').select('user_id, nome').ilike('email', email).maybeSingle();
      if (assoc?.user_id) perfil = { user_id: assoc.user_id, nome_exibicao: assoc.nome, ativo: true, terreiro_id: null };
    }
    if (!perfil?.user_id || !perfil.ativo) return neutro();

    const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
      type: 'recovery',
      email,
    });
    const tokenHash = linkData?.properties?.hashed_token;
    if (linkErr || !tokenHash) return neutro();

    const origem = resolverOrigem(String(body.site_url ?? ''));
    const link = `${origem}/redefinir-senha?token_hash=${encodeURIComponent(tokenHash)}&type=recovery`;
    const nome = String(perfil.nome_exibicao ?? '').trim() || null;

    const text: string[] = [
      `Olá${nome ? ` ${nome}` : ''},`,
      '',
      'Recebemos um pedido para redefinir a senha da sua conta na área restrita da casa.',
      'Abra o link abaixo para escolher uma nova senha:',
      '',
      link,
      '',
      'O link vale por 1 hora e só pode ser usado uma vez.',
      'Se você não pediu a troca, ignore este e-mail: sua senha continua a mesma.',
      '',
    ];

    const from = await resolveFrom(admin, perfil.terreiro_id ?? null);
    text.push('—', assinaturaNome, publicBaseUrl());
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [email],
        subject: `Redefinir sua senha · ${assinaturaNome}`,
        html: montarHtml(nome, link),
        text: text.join('\n'),
      }),
    });
    if (!res.ok) {
      const detail = await res.text();
      return json(502, { error: detail || `Falha no envio (HTTP ${res.status})` });
    }
    return neutro();
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Erro inesperado';
    return json(500, { error: msg });
  }
});
