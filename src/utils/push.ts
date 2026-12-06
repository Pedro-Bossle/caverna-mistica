import { supabase } from '../lib/supabaseClient';
import { asset } from '../lib/plataforma';

/** Notificações push (Web Push) no navegador. */

export type SuportePush = 'ok' | 'ios-instalar' | 'sem-suporte';

function ehIOS(): boolean {
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export function rodandoComoApp(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

export function suportePush(): SuportePush {
  if (typeof window === 'undefined') return 'sem-suporte';
  const temApis = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  // No iPhone/iPad as notificações só existem com o site adicionado à Tela de Início
  if (ehIOS() && !rodandoComoApp()) return 'ios-instalar';
  return temApis ? 'ok' : 'sem-suporte';
}

export function permissaoNotificacao(): NotificationPermission | 'indisponivel' {
  return 'Notification' in window ? Notification.permission : 'indisponivel';
}

function base64UrlParaUint8(b64: string): Uint8Array {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export async function registrarServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  try {
    const reg = await navigator.serviceWorker.register(asset('/sw.js'), { scope: asset('/') });
    await navigator.serviceWorker.ready;
    return reg;
  } catch {
    return null;
  }
}

async function assinaturaDoAparelho(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator)) return null;
  const reg = await navigator.serviceWorker.getRegistration(asset('/'));
  return reg ? reg.pushManager.getSubscription() : null;
}

/** Este aparelho está recebendo? Devolve 'equipe' | 'membro' | null. */
export async function statusPushAparelho(): Promise<'equipe' | 'membro' | null> {
  const sub = await assinaturaDoAparelho();
  if (!sub) return null;
  const { data } = await supabase.rpc('push_status', { p_endpoint: sub.endpoint });
  return (data as 'equipe' | 'membro' | null) ?? null;
}

/**
 * Pede permissão, assina o aparelho e registra na casa.
 * publico 'equipe' usa o login da área restrita; 'membro' usa a sessão do portal.
 */
export async function ativarPush(publico: 'equipe' | 'membro', sessaoPortal?: string): Promise<void> {
  if (suportePush() !== 'ok') throw new Error('Este navegador não recebe notificações.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') {
    throw new Error(
      perm === 'denied'
        ? 'As notificações estão bloqueadas para este site. Libere nas configurações do navegador e tente de novo.'
        : 'Permissão não concedida.',
    );
  }
  const reg = await registrarServiceWorker();
  if (!reg) throw new Error('Não foi possível preparar as notificações neste navegador.');

  const { data: chave, error: e1 } = await supabase.rpc('push_chave_publica');
  if (e1 || !chave) throw new Error('Notificações indisponíveis no momento.');

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: base64UrlParaUint8(String(chave)),
      });
    } catch {
      throw new Error(
        'O navegador não conseguiu ativar as notificações. Use o Chrome (Android) ou o app instalado na Tela de Início (iPhone) e tente de novo.',
      );
    }
  }
  const j = sub.toJSON() as { endpoint: string; keys?: { p256dh?: string; auth?: string } };
  if (!j.keys?.p256dh || !j.keys?.auth) throw new Error('Inscrição inválida. Tente de novo.');

  const args = { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_user_agent: navigator.userAgent };
  const { error } =
    publico === 'equipe'
      ? await supabase.rpc('push_assinar_equipe', args)
      : await supabase.rpc('portal_push_assinar', { p_sessao: sessaoPortal, ...args });
  if (error) throw new Error(error.message || 'Não foi possível ativar.');
}

export async function desativarPush(): Promise<void> {
  const sub = await assinaturaDoAparelho();
  if (!sub) return;
  await supabase.rpc('push_desassinar', { p_endpoint: sub.endpoint });
  await sub.unsubscribe().catch(() => undefined);
}
