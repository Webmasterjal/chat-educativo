// Service worker de La Plaza: hace que el chat se pueda INSTALAR como app. No guarda nada del chat (mensajes, conexiones, archivos):
// solo recuerda los archivos del diseño para abrir la app más rápido, y siempre intenta primero la versión más nueva de internet.
const CACHE = 'laplaza-v1';
const ARCHIVOS = ['/chat.html', '/style.css', '/client.js', '/radio.js', '/favicon.svg'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCHIVOS)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !ARCHIVOS.includes(u.pathname)) return; // todo lo demás va directo a la red
  e.respondWith(fetch(e.request).then(r => { const copia = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); return r; }).catch(() => caches.match(e.request)));
});
