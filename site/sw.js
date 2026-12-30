// Offline. Every GET of the site's own (the page, its scripts and each schedule's data) goes to the network first and a copy of
// what came back is kept; with no network, an outage or a deploy's moment of errors, the copy answers. So online nothing is ever
// stale, and offline the page (and the app, which shows this site) opens and shows each schedule as it last looked. Writes are
// never cached: the page keeps a change it couldn't send and sends it when the connection is back (saveMine in app.js).
const C = 'ftm', API = '/api/schedules/';
// The page's own files, kept as soon as this installs, so the very first visit already works offline afterwards.
const SHELL = ['/', '/report.js', '/app.js', '/logic.js', '/glyphs.js', '/icon.js', '/namefont.js', '/style.css', '/favicon.svg'];
const fresh = () => SHELL.map(u => new Request(u, { cache: 'no-cache' }));  // past the browser's own cache, which may hold the last version
// Its own errors go to the server's log, as the page's do (site/report.js); it can't see the page's report().
const report = (kind, err) => fetch('/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ kind: 'sw ' + kind, msg: String(err?.message ?? err).slice(0, 300) }) }).catch(() => {});
self.addEventListener('error', e => report('error', e.error || e.message));
self.addEventListener('unhandledrejection', e => report('rejection', e.reason));
// Every page the server serves is index.html (`page` in server/src/main.rs), but /privacy; another address opened in a tab is kept as itself.
const PAGE = /^\/(s\/[A-Za-z0-9-]{1,40}|palette)?$/;
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(C).then(c => c.addAll(fresh())).catch(err => { report('install', err); throw err; }));  // tries again next visit
});
self.addEventListener('activate', e => e.waitUntil(moveIn().catch(err => report('move', err)).then(() => clients.claim())));
async function moveIn() {  // copies kept under the old name's cache (`wruf`, until 2026-12-15) move over once, so they still show offline
  if (!await caches.has('wruf')) return;
  const old = await caches.open('wruf'), c = await caches.open(C);
  for (const r of await old.keys()) if (!await c.match(r)) await c.put(r, await old.match(r));
  await caches.delete('wruf');
}
// The page's files are kept as one set, all of one version: a release whose files arrive only in part (a dropped connection, a
// 502) must never leave a new app.js beside an old logic.js, or the page is blank offline. After a page loads, if a new version
// is live, the whole set is fetched again and swapped in only once every file has come.
async function refresh() {
  const v = await fetch('/health').then(r => r.json()).then(h => h.commit), c = await caches.open(C);
  if (!v || await c.match('/~version').then(r => r?.text()) === v) return;
  const next = await caches.open(C + '-next');
  await next.addAll(fresh());
  for (const u of SHELL) await c.put(u, await next.match(u));
  await c.put('/~version', new Response(v));
  await caches.delete(C + '-next');
}
// A schedule is kept under the address it was asked by, its code and its name-address alike, stamped with when (X-Kept: its
// self-destruct counts down from then, on this device's own clock).
async function keep(key, path, res) {
  const c = await caches.open(C);
  if (!path.startsWith(API)) return c.put(key, res);
  const body = await res.text(), { slug, alias } = JSON.parse(body), headers = { 'Content-Type': 'application/json', 'X-Kept': String(Date.now()) };
  for (const n of new Set([path.slice(API.length), slug, alias])) if (n) await c.put(API + n, new Response(body, { headers }));
}
async function drop(key, path) {  // gone by its code: its name-address's copy too (a name-address alone may only have changed)
  const c = await caches.open(C), d = await c.match(key).then(r => r?.json()).catch(() => null);
  if (d?.alias && API + d.slug === path) await c.delete(API + d.alias);
  await c.delete(key);
}
// Gone only when this server says so: the hosting edge answers 404 too while the app can't be reached.
const gone = async res => res.status === 404 && (await res.clone().json().catch(() => ({}))).error === 'not found';
self.addEventListener('fetch', e => {
  const r = e.request;
  const url = new URL(r.url);
  // /health is never kept: offline it must fail, or the page would compare its version with an old answer and reload for nothing.
  // A schedule's live stream (listen() in app.js) never ends, so it goes straight through.
  if (r.method !== 'GET' || url.origin !== location.origin || url.pathname === '/health' || r.headers.get('accept') === 'text/event-stream') return;
  const page = r.mode === 'navigate' && PAGE.test(url.pathname), key = page ? '/' : r;  // every page is index.html: one copy serves them all
  const kept = () => caches.match(key);
  e.respondWith(fetch(r).then(async res => {
    if (res.ok) {
      if (page) e.waitUntil(refresh().catch(err => report('refresh', err)));  // offline or mid-deploy: the set stays as it was
      else if (!SHELL.includes(url.pathname)) e.waitUntil(keep(key, url.pathname, res.clone()).catch(err => report('keep', err)));
      return res;
    }
    if (url.pathname.startsWith(API) && await gone(res)) { e.waitUntil(drop(key, url.pathname)); return res; }  // blown up, run out: no copy shows it alive
    return res.status === 404 || res.status === 429 || res.status >= 500 ? kept().then(hit => hit || res) : res;  // an outage, a deploy, a limit: the copy
  }, () => kept().then(hit => hit || Response.error())));
  // shortcut: every schedule ever opened keeps one small copy (a few KB); prune if a device ever holds thousands
});
