// Service worker for 漢字 Practice — enables offline use.
// Bump CACHE_VERSION whenever you want to force-refresh cached files.
const CACHE_VERSION = 'kanji-v247';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './jmdict.json',
  './cedict.json',
];

// On install, pre-cache the core app files.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) =>
      // Add what we can; don't fail the whole install if one optional file is missing.
      Promise.allSettled(CORE_ASSETS.map((url) => cache.add(url)))
    ).then(() => self.skipWaiting())
  );
});

// On activate, clean up old caches.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Fetch strategy:
// - For navigation/HTML: network first (so you get updates), fall back to cache offline.
// - For everything else (scripts, dictionary, CDN libs): cache first, then network,
//   and cache successful responses for next time.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  // Never cache API/data requests (Supabase, Tatoeba worker, etc.) - these must
  // always be fresh, or reads return stale data. Let them hit the network.
  const url = req.url || '';
  if (url.includes('supabase.co') || url.includes('workers.dev') ||
      url.includes('/rest/v1/') || url.includes('api.anthropic.com')) {
    return; // don't call respondWith - browser handles it normally, uncached
  }
  // The app asks for the dictionary under a versioned address when it needs the newest
  // copy; that request must reach the server, and its (large) answer is not stored twice.
  if (url.includes('cedict.json?')) return;

  const isNavigation = req.mode === 'navigate' ||
    (req.headers.get('accept') || '').includes('text/html');

  if (isNavigation) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((c) => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        // Cache same-origin and CDN GET responses for offline reuse.
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => cached);
    })
  );
});
