// Boti News service worker: the app opens instantly and still shows the last feed when offline.
// - Pages: network first, cached copy when offline.
// - /assets, /fonts, /icons: cache first (file names of built assets change on every deploy).
// - /api/feed and /api/cluster: network first, last good answer when offline (marked with a header).
// - Everything else (status API, article images on other sites) is not touched.
const SHELL = 'boti-shell-v1';
const STATIC = 'boti-static-v1';
const API = 'boti-api-v1';
const KEEP = [SHELL, STATIC, API];
const MAX_STATIC = 80;
const MAX_API = 60;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icons/icon-192.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !KEEP.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(name, max) {
  const c = await caches.open(name);
  const keys = await c.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - max))) await c.delete(k);
}

async function networkFirst(req, cacheName, key) {
  const c = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res.ok) {
      await c.put(key, res.clone());
      if (cacheName === API) trim(API, MAX_API);
    }
    return res;
  } catch (err) {
    const hit = (await c.match(key)) || (req.mode === 'navigate' ? await caches.match('/') : undefined);
    if (!hit) throw err;
    if (cacheName !== API) return hit;
    const h = new Headers(hit.headers);
    h.set('x-boti-offline', '1');
    return new Response(hit.body, { status: hit.status, headers: h });
  }
}

async function cacheFirst(req) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    const c = await caches.open(STATIC);
    await c.put(req, res.clone());
    trim(STATIC, MAX_STATIC);
  }
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (url.pathname.startsWith('/sources') || url.pathname.startsWith('/api/admin')) return; // behind Access login: never cache
  if (req.mode === 'navigate') {
    e.respondWith(networkFirst(req, SHELL, url.pathname === '/status' ? '/status' : '/'));
  } else if (/^\/(assets|fonts|icons)\//.test(url.pathname)) {
    e.respondWith(cacheFirst(req));
  } else if (url.pathname === '/api/feed' || url.pathname.startsWith('/api/cluster/')) {
    url.searchParams.delete('t'); // the cache-buster of background refreshes
    e.respondWith(networkFirst(req, API, url.toString()));
  }
});
