// Edge Function: cadastra uma casa nova e o acesso do dirigente (administrador da casa).
//
// Dois jeitos de chamar:
//   • Pelo site, sem login (/cadastrar-casa): a casa entra "aguardando" a liberação da associação.
//   • Pela área da associação (login da diretoria): escolhe a situação inicial (teste, ativa, aguardando).
//
// Cria: terreiros (o gatilho semeia configuração, links, categorias e orixás), usuário Auth com senha
// provisória, profile admin da casa e password_change_required. Envia o acesso por e-mail (Resend).
//
// Secrets: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, SITE_URL
// Opcional: RESEND_API_KEY, EMAIL_FROM, PLATAFORMA_NOME, LIMITE_CADASTROS_HORA (padrão 10)
// Deploy: supabase functions deploy criar-terreiro --no-verify-jwt

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const PLATAFORMA = Deno.env.get('PLATAFORMA_NOME') || 'Plataforma Terreiros';
const STATUS = ['aguardando', 'teste', 'ativa'] as const;
const LINHAS = ['Umbanda', 'Quimbanda', 'Nação', 'Candomblé', 'Outra'];

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function gerarSenha(tamanho = 12): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const bytes = new Uint8Array(tamanho);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < tamanho; i += 1) out += alphabet[bytes[i]! % alphabet.length];
  return out;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function texto(v: unknown, max: number): string {
  return String(v ?? '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, max);
}

function siteUrl(): string {
  return (Deno.env.get('SITE_URL') || '').replace(/\/$/, '');
}

async function enviarEmail(to: string, subject: string, html: string, text: string): Promise<boolean> {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  const envFrom = Deno.env.get('EMAIL_FROM') || '';
  if (!apiKey || !envFrom) return false;
  const m = envFrom.match(/<\s*([^>\s]+@[^>\s]+)\s*>/);
  const email = (m?.[1] || (envFrom.includes('@') && !envFrom.includes(' ') ? envFrom.trim() : '')).toLowerCase();
  const from = email ? `"${PLATAFORMA}" <${email}>` : envFrom;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, html, text }),
  });
  return res.ok;
}

function emailAcesso(input: { nome: string; casa: string; email: string; senha: string; aguardando: boolean; slug: string | null }) {
  const login = `${siteUrl()}/login`;
  const linhaStatus = input.aguardando
    ? 'A casa está aguardando a liberação da associação. Você já pode entrar; a área restrita abre assim que a casa for liberada.'
    : 'A casa já está liberada. Entre e complete os Dados da casa (logo, Pix e endereço).';
  const text = [
    `Olá ${input.nome},`,
    '',
    `A casa ${input.casa} foi cadastrada na ${PLATAFORMA}.`,
    linhaStatus,
    '',
    `E-mail de acesso: ${input.email}`,
    `Senha provisória: ${input.senha}`,
    '',
    `Entre em: ${login}`,
    input.slug ? `Endereço público da casa: ${siteUrl()}/${input.slug}` : '',
    '',
    'No primeiro acesso será pedido para definir uma nova senha.',
    '',
    '—',
    PLATAFORMA,
  ]
    .filter((l, i, a) => l !== '' || a[i - 1] !== '')
    .join('\n');
  const html = `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /></head>
<body style="margin:0;padding:0;background:#f7f5f3;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#f7f5f3;border-collapse:collapse;">
    <tr><td align="center" style="padding:24px 12px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="560" style="max-width:560px;width:100%;background:#ffffff;border:1px solid #e8e0d8;border-radius:12px;border-collapse:collapse;">
        <tr><td style="height:6px;background:#530526;border-radius:12px 12px 0 0;font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td style="padding:28px 28px 24px;font-family:Georgia,'Times New Roman',serif;font-size:16px;line-height:1.55;color:#2c241c;">
          <h1 style="margin:0 0 18px;font-size:20px;line-height:1.3;color:#530526;">${escapeHtml(input.casa)}</h1>
          <p style="margin:0 0 14px;">Olá <strong>${escapeHtml(input.nome)}</strong>,</p>
          <p style="margin:0 0 14px;">A casa foi cadastrada na ${escapeHtml(PLATAFORMA)}. ${escapeHtml(linhaStatus)}</p>
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 18px;background:#faf7f4;border:1px solid #e8e0d8;border-radius:8px;border-collapse:collapse;">
            <tr><td style="padding:14px 16px;font-family:system-ui,sans-serif;font-size:14px;line-height:1.5;">
              <div style="margin:0 0 8px;"><strong>E-mail:</strong> ${escapeHtml(input.email)}</div>
              <div><strong>Senha provisória:</strong> <code style="font-size:14px;">${escapeHtml(input.senha)}</code></div>
            </td></tr>
          </table>
          <p style="margin:0 0 18px;"><a href="${escapeHtml(login)}" style="display:inline-block;padding:12px 18px;background:#530526;color:#ffffff;text-decoration:none;border-radius:8px;font-family:system-ui,sans-serif;font-size:14px;font-weight:600;">Entrar na área restrita</a></p>
          <p style="margin:0;">No primeiro acesso será pedido para definir uma nova senha.</p>
        </td></tr>
      </table>
      <p style="margin:16px 0 0;font-family:system-ui,sans-serif;font-size:11px;color:#9a8f84;">Mensagem automática · Não responda a este e-mail</p>
    </td></tr>
  </table>
</body></html>`;
  return { text, html };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { error: 'Método não permitido' });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!supabaseUrl || !anonKey || !serviceKey) return json(500, { error: 'Função sem variáveis de ambiente Supabase.' });

    const admin = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

    // Quem chama: diretoria da associação (com login) ou o site (sem login)
    let daAssociacao = false;
    const authHeader = req.headers.get('Authorization') ?? '';
    if (authHeader && !authHeader.endsWith(anonKey)) {
      const caller = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
      const { data: u } = await caller.auth.getUser();
      if (u?.user) {
        const { data: a } = await admin.from('associacao_admins').select('user_id').eq('user_id', u.user.id).maybeSingle();
        daAssociacao = Boolean(a);
      }
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const nome = texto(body.nome, 120);
    const dirigenteNome = texto(body.dirigente_nome, 120);
    const email = texto(body.dirigente_email, 160).toLowerCase();
    const telefone = String(body.dirigente_telefone ?? '').replace(/\D/g, '').slice(0, 13);
    const cidade = texto(body.cidade, 80) || null;
    const uf = texto(body.uf, 2).toUpperCase() || null;
    const linhas = Array.isArray(body.linhas) ? (body.linhas as unknown[]).map(String).filter((l) => LINHAS.includes(l)) : [];
    const filhos = Number.isFinite(Number(body.filhos_estimado)) && body.filhos_estimado !== null
      ? Math.max(0, Math.min(100000, Math.round(Number(body.filhos_estimado))))
      : null;
    const obs = daAssociacao ? texto(body.obs, 1000) || null : null;
    const statusPedido = String(body.status ?? '');
    const status = daAssociacao && (STATUS as readonly string[]).includes(statusPedido) ? statusPedido : 'aguardando';

    if (nome.length < 3) return json(400, { error: 'Informe o nome da casa.' });
    if (dirigenteNome.split(/\s+/).length < 2) return json(400, { error: 'Informe nome e sobrenome do dirigente.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(400, { error: 'Informe um e-mail válido.' });
    if (telefone.length < 10) return json(400, { error: 'Informe o WhatsApp com DDD.' });

    // Anti-abuso no cadastro pelo site
    if (!daAssociacao) {
      const limite = Number(Deno.env.get('LIMITE_CADASTROS_HORA') || 10);
      const umaHora = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const { count } = await admin
        .from('terreiros')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'aguardando')
        .gte('created_at', umaHora);
      if ((count ?? 0) >= limite) return json(429, { error: 'Muitos cadastros agora. Tente de novo mais tarde.' });
    }

    const { data: jaTem } = await admin.from('profiles').select('user_id').ilike('email', email).maybeSingle();
    const { data: jaAssoc } = await admin.from('associacao_admins').select('user_id').ilike('email', email).maybeSingle();
    if (jaTem || jaAssoc) return json(409, { error: 'Este e-mail já tem acesso na plataforma. Use outro e-mail para o dirigente.' });

    const { data: casa, error: casaErr } = await admin
      .from('terreiros')
      .insert({
        nome,
        status,
        teste_ate: status === 'teste' ? new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) : null,
        liberado_em: status === 'aguardando' ? null : new Date().toISOString(),
        linhas,
        dirigente_nome: dirigenteNome,
        dirigente_email: email,
        dirigente_telefone: telefone,
        cidade,
        uf,
        filhos_estimado: filhos,
        obs,
      })
      .select('id')
      .single();
    if (casaErr || !casa) return json(500, { error: casaErr?.message || 'Não foi possível cadastrar a casa.' });
    const terreiroId = casa.id as string;

    const desfazer = async (userId?: string) => {
      if (userId) await admin.auth.admin.deleteUser(userId);
      await admin.from('terreiros').delete().eq('id', terreiroId);
    };

    const senha = gerarSenha(12);
    const { data: criado, error: userErr } = await admin.auth.admin.createUser({
      email,
      password: senha,
      email_confirm: true,
      user_metadata: { nome_exibicao: dirigenteNome },
    });
    if (userErr || !criado.user) {
      await desfazer();
      return json(400, { error: userErr?.message || 'Não foi possível criar o acesso do dirigente.' });
    }
    const userId = criado.user.id;

    const { data: perms } = await admin.rpc('full_permissions_json');
    const { error: profErr } = await admin.from('profiles').insert({
      user_id: userId,
      terreiro_id: terreiroId,
      email,
      nome_exibicao: dirigenteNome,
      is_admin: true,
      ativo: true,
      permissions: perms ?? {},
    });
    if (profErr) {
      await desfazer(userId);
      return json(500, { error: profErr.message });
    }
    await admin.from('password_change_required').upsert({ user_id: userId, required_at: new Date().toISOString(), completed_at: null });

    // WhatsApp do dirigente vira o WhatsApp inicial da casa; o dirigente já entra como zelador da agenda
    await admin.from('configuracoes_terreiro').update({ whatsapp: telefone.length <= 13 ? telefone : null }).eq('terreiro_id', terreiroId);
    await admin.from('agenda_atendentes').insert({ terreiro_id: terreiroId, nome: dirigenteNome, user_id: userId, ordem: 1, whatsapp: telefone });

    const { data: cfg } = await admin.from('configuracoes_terreiro').select('portal_slug').eq('terreiro_id', terreiroId).maybeSingle();
    const slug = (cfg?.portal_slug as string | undefined) ?? null;

    const { text, html } = emailAcesso({ nome: dirigenteNome, casa: nome, email, senha, aguardando: status === 'aguardando', slug });
    const enviado = await enviarEmail(email, `Acesso à ${PLATAFORMA} — ${nome}`, html, text).catch(() => false);

    return json(200, {
      ok: true,
      id: terreiroId,
      slug,
      email_enviado: enviado,
      // A senha só volta para a associação, e só quando o e-mail falhou.
      senha_temporaria: daAssociacao && !enviado ? senha : null,
    });
  } catch (e) {
    return json(500, { error: e instanceof Error ? e.message : 'Erro inesperado' });
  }
});
