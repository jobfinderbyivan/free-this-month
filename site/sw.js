// Offline. Every GET of the site's own (the page, its scripts, /health and each schedule's data) goes to the network first
// and a copy of what came back is kept; with no network the copy answers. So online nothing is ever stale, and offline the
// page (and the app, which shows this site) opens and shows each schedule as it last looked. Writes are never cached: the
// page keeps a change it couldn't send and sends it when the connection is back (saveMine in app.js).
const C = 'ftm';
// The page's own files, kept as soon as this installs, so the very first visit already works offline afterwards. A file
// missing here is still kept the first time it loads.
const SHELL = ['/', '/report.js', '/app.js', '/logic.js', '/glyphs.js', '/icon.js', '/namefont.js', '/style.css', '/favicon.svg'];
// Its own errors go to the server's log, as the page's do (site/report.js); it can't see the page's report().
const report = (kind, err) => fetch('/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ kind: 'sw ' + kind, msg: String(err?.message ?? err).slice(0, 300) }) }).catch(() => {});
self.addEventListener('error', e => report('error', e.error || e.message));
self.addEventListener('unhandledrejection', e => report('rejection', e.reason));
// Every page the server serves is index.html (server/app.py's PAGE); another address opened in a tab is kept as itself.
const PAGE = /^\/(s\/[A-Za-z0-9-]{1,40}|palette)?$/;
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(C).then(c => c.addAll(SHELL)).catch(err => { report('install', err); throw err; }));  // tries again next visit
});
self.addEventListener('activate', e => e.waitUntil(moveIn().catch(err => report('move', err)).then(() => clients.claim())));
async function moveIn() {  // copies kept under the old name's cache (`wruf`, until 2026-12-15) move over once, so they still show offline
  if (!await caches.has('wruf')) return;
  const old = await caches.open('wruf'), c = await caches.open(C);
  for (const r of await old.keys()) if (!await c.match(r)) await c.put(r, await old.match(r));
  await caches.delete('wruf');
}
self.addEventListener('fetch', e => {
  const r = e.request;
  const url = new URL(r.url);
  // /health is never kept: offline it must fail, or the page would compare its version with an old answer and reload for nothing
  if (r.method !== 'GET' || url.origin !== location.origin || url.pathname === '/health') return;
  const key = r.mode === 'navigate' && PAGE.test(url.pathname) ? '/' : r;  // every page is index.html: one copy serves them all
  const kept = () => caches.match(key);
  e.respondWith(fetch(r).then(res => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(C).then(c => c.put(key, copy)).catch(err => report('keep', err))); }
    if (res.status === 404) e.waitUntil(caches.open(C).then(c => c.delete(key)));  // gone (blown up, run out): no copy shows it alive
    return res.status >= 500 ? kept().then(hit => hit || res) : res;  // a deploy's moment of 502s: the copy, if there is one
  }, () => kept().then(hit => hit || Response.error())));
  // shortcut: every schedule ever opened keeps one small copy (a few KB); prune if a device ever holds thousands
});
