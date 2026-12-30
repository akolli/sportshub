// SportsHub Lightweight PWA Service Worker
// Network-first for live APIs and HTML; caches static icons & manifest for fast app-like launches.
const CACHE_NAME = 'sportshub-pwa-v27';
const STATIC_ASSETS = [
  '/manifest.json',
  '/sportshub-icon-192.png',
  '/sportshub-icon-512.png',
  '/apple-touch-icon.png',
  '/favicon.png'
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

  // Always network-first for API and navigation
  if (url.pathname.startsWith('/api/') || req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => caches.match(req))
    );
    return;
  }

  // Cache-first for icons/static assets, fallback to network
  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req))
  );
});
