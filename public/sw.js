// Service worker mínimo: guarda la interfaz para que Tonea abra al instante y se pueda instalar. Las llamadas a /api y /files siempre van a la red.
const V = 'tonea-v26', SHELL = ['/', '/style.css', '/profiles.js', '/app.js', '/player.js', '/icon.svg', '/manifest.webmanifest', '/fonts/plus-jakarta-sans-latin.woff2', '/fonts/plus-jakarta-sans-latin-ext.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || /^\/(api|files|auth)\//.test(u.pathname)) return;
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});
