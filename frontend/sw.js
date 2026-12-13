/* Offline support. The app files are kept so the page opens without a connection, and the last answers for
 * the library, statistics, timeline and friends are kept so you can still read them. Changes always need a
 * connection. Posters come straight from the sites and are not kept. */
'use strict';
const SHELL = 'watchlog-shell-v1';
const API = 'watchlog-api-v1';
const FILES = ['./', 'index.html', 'css/style.css', 'js/theme.js', 'js/util.js', 'js/api.js', 'js/ui.js', 'js/auth.js', 'js/entry.js',
  'js/library.js', 'js/search.js', 'js/stats.js', 'js/social.js', 'js/settings.js', 'js/app.js'];
const READABLE = ['/api/library', '/api/stats', '/api/timeline', '/api/friends', '/api/me', '/api/recommendations'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== SHELL && k !== API).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) {
    if (READABLE.indexOf(url.pathname) >= 0) e.respondWith(networkFirst(req));
    return;
  }
  e.respondWith(staleWhileRevalidate(req));
});

async function networkFirst(req) {
  const cache = await caches.open(API);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(req);
    if (!hit) throw err;
    const headers = new Headers(hit.headers);
    headers.set('X-Offline-Cache', '1');
    return new Response(await hit.blob(), { status: hit.status, headers: headers });
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(SHELL);
  const hit = await cache.match(req, { ignoreSearch: true });
  const update = fetch(req).then(res => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
  if (hit) return hit;
  const res = await update;
  return res || new Response('You are offline.', { status: 503 });
}
