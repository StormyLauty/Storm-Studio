/* Primero la red, para que cada cambio llegue al abrir; la copia guardada solo sirve sin conexión. Nunca guarda datos ni respuestas de la API. */
const CAJA = 'stormz-1';
const CASCARA = ['./', 'app.js', 'actividad.js', 'actividad.css', 'categorias.js', 'categorias.css', 'chat.js', 'agenda.js', 'agenda.css', 'gym.js', 'gym.css', 'chat.css', 'foxy.css', 'foxy.js', 'notis.css', 'notis.js', 'estilo.css', 'fuentes.css', 'icono-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CAJA).then(c => c.addAll(CASCARA))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(n => Promise.all(n.filter(x => x !== CAJA).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith('/stormz-app/movil/')) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' })
    .then(r => { if (r.ok) { const copia = r.clone(); caches.open(CAJA).then(c => c.put(e.request, copia)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json(); } catch (x) { d = {}; }
  e.waitUntil(self.registration.showNotification(d.titulo || 'Stormz Studio', { body: d.texto || '', icon: 'icono-192.png', badge: 'icono-192.png', data: d.ir }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const a = e.notification.data === '#/gym' ? './#/gym' : './#/agenda';
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(l => (l.length ? l[0].focus().then(c => c.navigate(a)) : self.clients.openWindow(a))));
});
