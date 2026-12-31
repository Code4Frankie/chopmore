// Keeps the pages opening on a weak connection. Orders, prices and personal details are never stored here.
const CACHE = 'chopmore-v7';
const SHELL = [
  '/',
  '/offline',
  '/styles.css',
  '/logo-wide.svg',
  '/symbol.svg',
  '/favicon.svg',
  '/js/lib.js',
  '/js/config.js',
  '/js/index.js',
  '/js/install.js',
  '/icons/icon-192.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  // Newest first, saved copy only when offline.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && !response.redirected && request.mode !== 'navigate') {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(
        async () =>
          (await caches.match(request)) ||
          (request.mode === 'navigate' ? caches.match('/offline') : Response.error()),
      ),
  );
});
