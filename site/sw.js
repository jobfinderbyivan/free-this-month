// Offline. Every GET of the site's own (the page, its scripts, /health and each schedule's data) goes to the network first
// and a copy of what came back is kept; with no network the copy answers. So online nothing is ever stale, and offline the
// page (and the app, which shows this site) opens and shows each schedule as it last looked. Writes are never cached: the
// page keeps a change it couldn't send and sends it when the connection is back (saveMine in app.js).
const C = 'wruf';
// The page's own files, kept as soon as this installs, so the very first visit already works offline afterwards. A file
// missing here is still kept the first time it loads.
const SHELL = ['/', '/app.js', '/glyphs.js', '/icon.js', '/namefont.js', '/style.css', '/favicon.svg'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(SHELL))); });
self.addEventListener('activate', e => e.waitUntil(clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  const key = r.mode === 'navigate' ? '/' : r;  // every page is index.html: one copy serves /, /s/... and /palette
  e.respondWith(fetch(r).then(res => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(C).then(c => c.put(key, copy))); }
    return res;
  }, () => caches.match(key).then(hit => hit || Response.error())));
  // shortcut: every schedule ever opened keeps one small copy (a few KB); prune if a device ever holds thousands
});
