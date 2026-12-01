// Enkel service worker: hämtar alltid från nätet först och faller tillbaka på cache offline.
const CACHE = 'karate2000-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // Ljudfiler hämtas med Range-anrop; låt webbläsaren sköta dem själv
  if (req.headers.has('range')) return;
  e.respondWith(
    fetch(req)
      .then(res => {
        if (res.ok && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then(r => r || Response.error())),
  );
});
