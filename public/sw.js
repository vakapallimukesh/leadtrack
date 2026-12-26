/* LeadTrack Service Worker (TC24)
 * Caches ONLY static app-shell assets.
 * NEVER caches Supabase responses, API/Auth/Edge Function calls, non-GET requests,
 * or cross-origin private data.
 */
const CACHE_NAME = 'leadtrack-shell-v2';
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-512-maskable.png',
];

function isPrivateOrApiRequest(url) {
  if (url.origin !== self.location.origin) return true;
  const p = url.pathname;
  if (
    p.startsWith('/rest/') ||
    p.startsWith('/auth/') ||
    p.startsWith('/functions/') ||
    p.startsWith('/storage/') ||
    p.startsWith('/realtime/') ||
    p.startsWith('/api/')
  ) {
    return true;
  }
  return url.hostname.endsWith('supabase.co');
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Strictly skip cross-origin, Supabase, and API/Auth requests
  if (isPrivateOrApiRequest(url)) return;

  // Never cache Authorization-bearing requests
  if (request.headers.get('authorization')) return;

  // Navigation requests: network-first, falling back to cached app shell
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic') {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  // Same-origin static assets (JS/CSS/icons/fonts bundled by Vite)
  const isStaticAsset =
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname === '/favicon.svg';

  if (!isStaticAsset) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok && response.type === 'basic') {
          const copy = response.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
