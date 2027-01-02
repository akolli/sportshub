// SportsHub Lightweight PWA Service Worker
// Stale-While-Revalidate for the App Shell (/) & cache-first for versioned JS/CSS/icons for <50ms launches;
// Network-first for live APIs and secondary pages (/guide, /analytics, /widget).
const CACHE_NAME = 'sportshub-pwa-v40';
const STATIC_ASSETS = [
  '/',
  '/styles.css?v=40',
  '/app.js?v=40',
  '/teams.js?v=40',
  '/manifest.json?v=40',
  '/sportshub-icon-192.png',
  '/sportshub-icon-512.png',
  '/apple-touch-icon.png?v=40',
  '/favicon.png?v=40'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Always network-first for live APIs and secondary HTML pages
  if (url.pathname.startsWith('/api/') || url.pathname === '/guide' || url.pathname === '/analytics' || url.pathname === '/widget') {
    event.respondWith(
      fetch(req).catch(() => caches.match(req))
    );
    return;
  }

  // Instant App Shell (Stale-While-Revalidate) for root navigation (/, /?team=..., /?teams=...)
  if (req.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html')) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match('/').then((cached) => {
          const networkFetch = fetch(req).then((res) => {
            if (res && res.ok) cache.put('/', res.clone()).catch(() => {});
            return res;
          }).catch(() => cached);
          return cached || networkFetch;
        })
      )
    );
    return;
  }

  // Cache-first for versioned JS/CSS & icons, populating cache on miss
  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok && /\.(css|js|png|jpe?g|svg|ico|webp|json)$/i.test(url.pathname)) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});
