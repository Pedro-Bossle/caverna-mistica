/* Service worker da plataforma: só notificações (não guarda páginas em cache). */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let dados = {};
  try {
    dados = event.data ? event.data.json() : {};
  } catch (e) {
    dados = { title: 'Terreiros', body: event.data ? event.data.text() : '' };
  }
  const titulo = dados.title || 'Plataforma Terreiros';
  event.waitUntil(
    self.registration.showNotification(titulo, {
      body: dados.body || '',
      icon: 'logo192.png',
      badge: 'logo192.png',
      tag: dados.tag || undefined,
      renotify: Boolean(dados.tag),
      data: { url: dados.url || '/' },
      lang: 'pt-BR',
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const destino = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((janelas) => {
      for (const j of janelas) {
        if (new URL(j.url).origin === self.location.origin && 'focus' in j) {
          if ('navigate' in j && j.url !== destino) j.navigate(destino);
          return j.focus();
        }
      }
      return self.clients.openWindow ? self.clients.openWindow(destino) : undefined;
    }),
  );
});
