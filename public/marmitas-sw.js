// App das marmitas da Kern: só recebe os avisos. Não guarda página nenhuma,
// para o cardápio nunca aparecer velho.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let a = {};
  try { a = e.data ? e.data.json() : {}; } catch { a = {}; }
  e.waitUntil(self.registration.showNotification(a.titulo || 'Marmitas Kern', {
    body: a.corpo || '', tag: a.tag || 'kern', renotify: true, lang: 'pt-BR',
    icon: '/icons/kern-192.png', data: { link: a.link || '/marmitas' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const abertas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const j = abertas.find((c) => new URL(c.url).pathname.startsWith('/marmitas') && !c.url.includes('#admin'));
    return j ? j.focus() : self.clients.openWindow(e.notification.data.link);
  })());
});
