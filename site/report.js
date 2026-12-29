// Error logging for the page, and for the phone app, which shows this page. It loads before app.js, so it hears every part of it:
// an uncaught error or rejected promise anywhere, a file that fails to load, and what app.js passes to report(). Each goes to
// the server's log (POST /api/log), which keeps only what failed and where: no names, titles, tokens or schedule codes. At most
// ten a visit, each once; while offline nothing is sent, since a missing connection is not a fault.
// Where the server is: this very site, except in the iPhone app, which carries the page itself.
self.OWN = 'https://freethismonth.windthorndevelopment.com';
self.SITE = location.protocol === 'tauri:' || location.hostname === 'tauri.localhost' ? OWN : '';
(() => {
  const seen = new Set();
  let left = 10;
  const report = self.report = (kind, err, at) => {
    const msg = String(err?.message ?? err ?? ''), where = String(at || err?.stack?.split('\n').find(l => /:\d+:\d+/.test(l)) || '').trim();
    const key = kind + msg + where;
    if (!navigator.onLine || !left || seen.has(key)) return;
    seen.add(key);
    left--;
    fetch(SITE + '/api/log', { method: 'POST', keepalive: !SITE, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, msg: msg.slice(0, 300), at: where.slice(0, 200), app: !!self.__TAURI__ }) })
      .catch(() => {});  // a report that can't be sent has nowhere else to go
  };
  addEventListener('error', e => {
    const t = e.target;
    if (t && t !== self && (t.src || t.href)) return report('load', t.tagName + ' ' + new URL(t.src || t.href, location.href).pathname);
    report('error', e.error || e.message, e.filename && `${e.filename}:${e.lineno}:${e.colno}`);
  }, true);  // capture, so a file that fails to load is heard too
  addEventListener('unhandledrejection', e => report('rejection', e.reason));
})();
// The Android app opened Railway's address until 0.2.10, and what a phone keeps (edit keys, the shelf) is kept per address. So there,
// in the app, the page hands it all to OWN after the #, which no server sees, and stops (LEAVING, app.js); OWN takes it once, never over
// anything it has. An app that starts at OWN before that goes there for it, once. Browsers stay at the address they opened. Last in this file: if it ever fails, that is reported and the page opens.
if (self.__TAURI__ && location.hostname.endsWith('.up.railway.app')) {
  navigator.serviceWorker?.register('/sw.js').catch(() => {});  // offline the app still starts here: app.js, which does this, never runs here now
  location.replace(OWN + location.pathname + '#ftm=' + encodeURIComponent(JSON.stringify(
    Object.entries(localStorage).filter(([k]) => /^(ftm|wruf)[:-]/.test(k)))));
  self.LEAVING = true;
} else if (self.__TAURI__ && location.hash.startsWith('#ftm=')) {
  const all = JSON.parse(decodeURIComponent(location.hash.slice(5)));
  if (!localStorage.getItem('ftm-moved')) for (const [k, v] of [...all, ['ftm-moved', '1']]) if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
  history.replaceState(null, '', location.pathname);
} else if (self.__TAURI__ && location.origin === OWN && !localStorage.getItem('ftm-moved')) {
  location.replace('https://whenrufree-production.up.railway.app' + location.pathname);
  self.LEAVING = true;
}
