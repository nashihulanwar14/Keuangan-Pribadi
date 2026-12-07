/**
 * =========================================================================
 * KAS PRIBADI PWA — SERVICE WORKER v4.0.4
 * - Core App (HTML/CSS/JS): Network-First + timeout 2.5 detik (update instan)
 * - Ikon, Manifest & CDN (Tailwind, Lucide, Chart.js, Fonts): Stale-While-Revalidate
 * - Google Apps Script API: Network-Only (tidak pernah di-cache SW)
 * =========================================================================
 */

const VERSION = 'v4.0.4';
const SHELL_CACHE = `kas-pribadi-shell-${VERSION}`;
const CDN_CACHE = `kas-pribadi-cdn-${VERSION}`;

const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/styles.css',
  '/app.js',
  '/manifest.json',
  '/icon.svg'
];

const CORE_PATHS = new Set(['/', '/index.html', '/styles.css', '/app.js']);

const TRUSTED_CDN_HOSTS = new Set([
  'cdn.tailwindcss.com',
  'unpkg.com',
  'cdn.jsdelivr.net',
  'fonts.googleapis.com',
  'fonts.gstatic.com'
]);

/* --- 1. INSTALL: Pre-cache kerangka utama aplikasi --- */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) =>
      Promise.all(
        SHELL_ASSETS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
        )
      )
    )
  );
  self.skipWaiting();
});

/* --- 2. ACTIVATE: Hapus seluruh cache versi lama --- */
self.addEventListener('activate', (event) => {
  const validCaches = new Set([SHELL_CACHE, CDN_CACHE]);
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => !validCaches.has(key))
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

/* --- 3. FETCH: Routing strategi cache per jenis aset --- */
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Jangan pernah intercept panggilan API Google Apps Script
  if (
    url.hostname.includes('script.google.com') ||
    url.hostname.includes('script.googleusercontent.com')
  ) {
    return;
  }

  // A. File inti aplikasi & navigasi halaman -> Network-First (batas 2,5 detik)
  if (
    url.origin === self.location.origin &&
    (request.mode === 'navigate' || CORE_PATHS.has(url.pathname))
  ) {
    event.respondWith(networkFirstWithTimeout(request, SHELL_CACHE, 2500));
    return;
  }

  // B. Aset statis lokal lain (ikon, manifest) -> Stale-While-Revalidate
  if (url.origin === self.location.origin) {
    event.respondWith(staleWhileRevalidate(request, SHELL_CACHE));
    return;
  }

  // C. Aset CDN terpercaya (Tailwind, Lucide, Chart.js, Fonts) -> Stale-While-Revalidate
  if (TRUSTED_CDN_HOSTS.has(url.hostname)) {
    event.respondWith(staleWhileRevalidate(request, CDN_CACHE));
  }
});

/* --- STRATEGI A: Network-First dengan Timeout Fallback --- */
async function networkFirstWithTimeout(request, cacheName, timeoutMs) {
  const cache = await caches.open(cacheName);
  const cached =
    (await cache.match(request, { ignoreSearch: true })) ||
    (request.mode === 'navigate' ? await cache.match('/index.html') : null);

  const networkPromise = fetch(request).then((res) => {
    if (res && res.status === 200 && res.type === 'basic') {
      cache.put(request, res.clone());
    }
    return res;
  });

  if (!cached) {
    return networkPromise.catch(async () => {
      const fallback = await cache.match('/index.html');
      return fallback || new Response('Offline', { status: 503, statusText: 'Offline' });
    });
  }

  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(cached);
      }
    }, timeoutMs);

    networkPromise
      .then((res) => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          resolve(res);
        }
      })
      .catch(() => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          resolve(cached);
        }
      });
  });
}

/* --- STRATEGI B: Stale-While-Revalidate --- */
async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);

  const networkPromise = fetch(request)
    .then((res) => {
      if (res && (res.status === 200 || res.type === 'opaque')) {
        cache.put(request, res.clone());
      }
      return res;
    })
    .catch(() => null);

  if (cached) {
    return cached;
  }

  const netRes = await networkPromise;
  return netRes || new Response('', { status: 504, statusText: 'Offline' });
}
