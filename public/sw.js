// Service worker di Vicini: serve SOLO alle notifiche "nuovo manifesto nel tuo comune" (Blocco 10).
// Nessuna cache: il sito si carica sempre dalla rete, così non resta mai una versione vecchia.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let dati = {};
  try {
    dati = event.data ? event.data.json() : {};
  } catch {
    dati = { testo: event.data ? event.data.text() : '' };
  }
  const url = typeof dati.url === 'string' && dati.url.startsWith('/') ? dati.url : '/bacheca';
  event.waitUntil(
    self.registration.showNotification(dati.titolo || 'Vicini', {
      body: dati.testo || 'Nuovo manifesto pubblicato.',
      icon: '/icone/icona-192.png',
      badge: '/icone/favicon-32.png',
      tag: dati.tag || undefined,
      lang: 'it',
      data: { url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/bacheca', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((finestre) => {
      for (const f of finestre) {
        if (f.url === url && 'focus' in f) return f.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
