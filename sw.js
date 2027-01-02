// Raise this whenever a file in ASSETS changes.
const CACHE = 'altar-v13';
const SDK_CACHE = 'altar-sdk-13.5.1';
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/'; // Same version as in index.html.
const BIBLE_CACHE = 'altar-bible-1'; // Raise when Cedar's Bible text changes.
const BIBLE = new URL('../Cedar/data/', registration.scope).href;
const ASSETS = ['./', 'lock.js?v=2', 'notify.js?v=1', 'bible.js?v=1', 'manifest.webmanifest?v=2', 'icons/icon.svg?v=2', 'icons/apple-touch-icon.png?v=2', 'icons/icon-192.png?v=2', 'icons/icon-512.png?v=2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('altar-') && k !== CACHE && k !== SDK_CACHE && k !== BIBLE_CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function cacheFirst(name, request) {
  const cache = await caches.open(name);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) await cache.put(request, res.clone()).catch(() => {});
  return res;
}

// The page comes from the network so updates show right away, but a slow connection never holds it up.
async function page(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match('./');
  const fresh = fetch(request).then(res => { if (res.ok) cache.put('./', res.clone()).catch(() => {}); return res; });
  if (!saved) return fresh;
  return Promise.race([fresh.catch(() => saved), new Promise(r => setTimeout(r, 2500, saved))]);
}

self.addEventListener('fetch', e => {
  if (new URL(e.request.url).pathname.endsWith('/privacy.html')) return; // A page of its own, always read fresh.
  if (e.request.method !== 'GET') return;
  // Keeping the Firebase code lets a signed-in person open Altar offline.
  if (e.request.url.startsWith(SDK)) { e.respondWith(cacheFirst(SDK_CACHE, e.request)); return; }
  // Books of the Bible that were opened once stay readable offline.
  if (e.request.url.startsWith(BIBLE)) { e.respondWith(cacheFirst(BIBLE_CACHE, e.request)); return; }
  if (!e.request.url.startsWith(registration.scope)) return;
  if (e.request.mode === 'navigate') e.respondWith(page(e.request));
  else e.respondWith(cacheFirst(CACHE, e.request));
});

// Notifications, sent from the Brief repo (notify/). Tapping one opens the app at the right place.
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json(); } catch (_) {}
  e.waitUntil(registration.showNotification(d.title || 'Altar', { body: d.body || '', tag: d.tag || undefined, renotify: Boolean(d.tag), icon: new URL('icons/icon-192.png', registration.scope).href, data: { go: d.go } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const go = String(e.notification.data?.go || ''), hash = go[0] === '#' ? go : '';
  e.waitUntil((async () => {
    const open = (await clients.matchAll({ type: 'window', includeUncontrolled: true })).find(c => c.url.startsWith(registration.scope));
    if (!open) return clients.openWindow(registration.scope + hash);
    await open.focus();
    if (hash) open.postMessage({ vlinGo: hash });
  })());
});
