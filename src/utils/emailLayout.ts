import { nomeCasa, origemPublica, PLATAFORMA_NOME } from '../lib/plataforma';

/** Base pública dos links dos e-mails. */
export const EMAIL_PUBLIC_ORIGIN = origemPublica();

export function escapeHtmlEmail(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Assinatura: nome da casa que envia (ou da plataforma). */
export function emailSignatureHtml(_baseUrl: string = EMAIL_PUBLIC_ORIGIN): string {
  return `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:28px;border-collapse:collapse;" data-email-signature="1">
  <tr>
    <td style="padding-top:18px;border-top:1px solid #e8e0d8;font-family:Georgia,'Times New Roman',serif;font-size:16px;color:#530526;font-weight:700;">
      ${escapeHtmlEmail(nomeCasa())}
    </td>
  </tr>
</table>`;
}

export function emailSignatureText(baseUrl: string = EMAIL_PUBLIC_ORIGIN): string {
  return `\n\n—\n${nomeCasa()}\n${baseUrl.replace(/\/$/, '')}\n`;
}

/** Converte texto plano (com quebras de linha) em parágrafos HTML seguros. */
export function plainTextToEmailBodyHtml(text: string): string {
  const normalized = String(text ?? '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return '';
  return normalized
    .split(/\n{2,}/)
    .map((block) => {
      const inner = escapeHtmlEmail(block).replace(/\n/g, '<br />');
      return `<p style="margin:0 0 14px;font-family:Georgia,'Times New Roman',serif;font-size:16px;line-height:1.55;color:#2c241c;">${inner}</p>`;
    })
    .join('');
}

function hasAssinatura(html: string): boolean {
  return html.includes('data-email-signature="1"');
}

/**
 * Envelope HTML dos e-mails transacionais + assinatura gráfica.
 * Idempotente: não duplica a assinatura se o HTML já a trouxer.
 */
export function buildTransactionalEmail(input: {
  text: string;
  html?: string;
  title?: string;
  baseUrl?: string;
}): { html: string; text: string } {
  const baseUrl = input.baseUrl ?? EMAIL_PUBLIC_ORIGIN;
  const textBody = String(input.text ?? '').trim();
  const rawHtml = String(input.html ?? '').trim();
  const bodyHtml = rawHtml || plainTextToEmailBodyHtml(textBody);
  const titleHtml = input.title
    ? `<h1 style="margin:0 0 18px;font-family:Georgia,'Times New Roman',serif;font-size:20px;line-height:1.3;color:#530526;font-weight:700;">${escapeHtmlEmail(input.title)}</h1>`
    : '';

  const sigHtml = hasAssinatura(bodyHtml) ? '' : emailSignatureHtml(baseUrl);
  const sigText = textBody.includes(nomeCasa()) ? '' : emailSignatureText(baseUrl);

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtmlEmail(input.title || PLATAFORMA_NOME)}</title>
</head>
<body style="margin:0;padding:0;background:#f7f5f3;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#f7f5f3;border-collapse:collapse;">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="560" style="max-width:560px;width:100%;background:#ffffff;border:1px solid #e8e0d8;border-radius:12px;border-collapse:collapse;">
          <tr>
            <td style="height:6px;background:#530526;border-radius:12px 12px 0 0;font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:28px 28px 24px;" data-email-signature="pending">
              ${titleHtml}
              ${bodyHtml}
              ${sigHtml}
            </td>
          </tr>
        </table>
        <p style="margin:16px 0 0;font-family:system-ui,sans-serif;font-size:11px;line-height:1.4;color:#9a8f84;text-align:center;">
          Mensagem automática · Não responda a este e-mail
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    html,
    text: `${textBody}${sigText}`.trim(),
  };
}
