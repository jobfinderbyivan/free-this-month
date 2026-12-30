// QA: drives the real page in the frame the way a person would, and checks what the server stored after each step.
// Run all of it with `py -3 test/qa.py` (a fresh server and database, headless Edge), or open /qa on a server started with QA=1.
// Waits are event-driven: a step waits for the frame's page to change or for its own request to finish, never on a timer;
// the only timers are each wait's deadline.
const F = document.getElementById('app'), out = document.getElementById('result'), bus = new EventTarget();
const tick = () => bus.dispatchEvent(new Event('tick'));
let W, D, reqs = [], errors = [], loads = 0;

F.addEventListener('load', () => {  // every page the frame loads, the app's own navigations included
  W = F.contentWindow;
  D = F.contentDocument;
  loads++;
  new W.MutationObserver(tick).observe(D, { subtree: true, childList: true, attributes: true, characterData: true });
  const f = W.fetch.bind(W);  // the page's api() looks fetch up at each call, so this sees every request made from here on
  W.fetch = async (u, o = {}) => {
    const r = { m: o.method || 'GET', u: String(u), s: 0 };
    try { const res = await f(u, o); r.s = res.status; return res; } finally { reqs.push(r); tick(); }
  };
  W.addEventListener('error', e => errors.push(e.message));
  W.addEventListener('unhandledrejection', e => errors.push('unhandled rejection: ' + (e.reason?.message ?? e.reason)));
  tick();
});

addEventListener('storage', tick);  // the frame's page writing its storage (an edit key, a change waiting) is a change too

function until(cond, what, ms = 20000) {
  return new Promise((ok, no) => {
    const t = setTimeout(() => { bus.removeEventListener('tick', check); no(new Error('timed out waiting for ' + what)); }, ms);
    function check() {
      let v;
      try { v = cond(); } catch { return; }
      if (v) { clearTimeout(t); bus.removeEventListener('tick', check); ok(v); }
    }
    bus.addEventListener('tick', check);
    check();
  });
}
const $ = s => D.querySelector(s), $$ = s => [...D.querySelectorAll(s)];
const day = i => $(`.grid:not(.ghost) .c.ed[data-i="${i}"]`);
const open = async url => { const n = loads; F.src = url; await until(() => loads > n && $('.roll'), 'the page at ' + url); };
const sent = async (m, part, from) => until(() => reqs.slice(from).find(r => r.m === m && r.u.includes(part) && r.s), `${m} ${part}`);
const slugNow = () => W.location.pathname.match(/^\/s\/([A-Za-z0-9]{10})$/)?.[1];
const get = async s => { const r = await fetch('/api/schedules/' + s, { cache: 'no-store' }); return r.ok ? r.json() : r.status; };
const eq = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
async function tap(el, part) {  // a keyboard-style click, the path the page takes for buttons without a pointer; wait for its save
  const from = reqs.length;
  el.click();
  if (part) return sent(part[0], part[1], from);
}

const results = [];
let slug, maker;
const steps = [
  ['a new page opens with the wheel and seven days of mine', async () => {
    await open('/');
    eq($$('.grid:not(.ghost) .c.ed').length, 28, 'my squares, four weeks');
  }],
  ['the wheel gives a name and that alone makes the schedule', async () => {
    const from = reqs.length;
    $('.roll').click();
    await sent('POST', '/api/schedules', from);
    slug = await until(slugNow, 'the address to become /s/<code>');
    maker = JSON.parse(localStorage.getItem('ftm:' + slug));
    if (!maker?.tok) throw new Error('no edit key kept for ' + slug);
    const d = await get(slug);
    eq(d.rows.length, 1, 'rows');
    eq(d.rows[0].id, maker.id, 'the maker is the first row');
    await until(() => $('.c.ed .lt svg'), 'the name drawn in my squares');
  }],
  ['tapping a day cycles yes, no, tentative, and each is saved', async () => {
    const want = [['yes', 2, 0], ['no', 0, 2], ['', 0, 0]];
    for (const [cls, mask, no] of want) {
      await tap(day(1), ['PUT', `/rows/${maker.id}`]);
      eq(day(1).className.includes('yes') ? 'yes' : day(1).className.includes('no') ? 'no' : '', cls, 'the square');
      const r = (await get(slug)).rows[0];
      eq([r.mask, r.no], [mask, no], 'stored yes/no masks');
    }
  }],
  ['a mark survives a reload, and the row is still mine', async () => {
    await tap(day(3), ['PUT', `/rows/${maker.id}`]);
    await open('/s/' + slug);
    await until(() => day(3)?.classList.contains('yes'), 'day 3 yes after the reload');
    if (!$('.fuse')) throw new Error('the candle (the maker\'s) is missing after a reload');
  }],
  ['the next week is reachable', async () => {
    $('.dots [data-week="1"]').click();
    await until(() => $('.grid:not(.ghost)').classList.contains('p1'), 'week 2 in view');
  }],
  ['the title is written and saved', async () => {
    $('.pen').click();
    const ti = D.activeElement;
    if (ti?.tagName !== 'INPUT') throw new Error('the quill did not open the keyboard');
    const from = reqs.length;
    ti.value = 'QA Trip <b>';
    ti.dispatchEvent(new W.Event('input', { bubbles: true }));
    ti.blur();
    await sent('PUT', '/api/schedules/' + slug, from);
    eq((await get(slug)).title, 'QA Trip b', 'the stored title (the < and > are dropped)');
  }],
  ['the candle steps off, 59 seconds, a day, and back to off, only where it rests being sent', async () => {
    const saves = from => reqs.slice(from).filter(r => r.m === 'PUT' && r.u.endsWith(slug) && r.s);
    let from = reqs.length;
    for (let i = 0; i < 2; i++) $('.fuse').click();  // off -> 59 s -> a day: the 59 s never goes
    await until(() => saves(from).length, 'the fuse save');
    eq(saves(from).length, 1, 'one save for two taps');
    eq((await get(slug)).fuse, 86400, 'fuse');
    from = reqs.length;
    for (let i = 0; i < 3; i++) $('.fuse').click();  // a week, 30 days, off
    await until(() => saves(from).length, 'the next fuse save');
    eq((await get(slug)).fuse, 0, 'fuse back off');
  }],
  ['a stale copy of the schedule never undoes days already saved', async () => {
    await tap(day(2), ['PUT', `/rows/${maker.id}`]);  // days 2 and 3 now saved
    const d = await get(slug), old = { ...d, rows: d.rows.map(r => ({ ...r, mask: 0, no: 0 })) };  // as an offline copy kept before them
    const real = W.fetch, g = $('.grid:not(.ghost)');
    let served = false;
    W.fetch = (u, o = {}) => (o.method || 'GET') === 'GET' && String(u).endsWith('/api/schedules/' + slug)
      ? (served = true, Promise.resolve(new W.Response(JSON.stringify(old), { headers: { 'Content-Type': 'application/json' } })))
      : real(u, o);
    try {
      D.dispatchEvent(new W.Event('visibilitychange'));  // coming back to the page reads the schedule again
      await until(() => served && $('.grid:not(.ghost)') !== g, 'the page redrawn from the old copy');
    } finally { W.fetch = real; }
    if (!day(2).classList.contains('yes') || !day(3).classList.contains('yes')) throw new Error('my saved days vanished under the old copy');
    await tap(day(4), ['PUT', `/rows/${maker.id}`]);
    eq((await get(slug)).rows[0].mask, 0b11100, 'stored after one more tap');
  }],
  ['the hosting edge\'s own 404 is an outage: the change and the edit key stay, and go once it is back', async () => {
    const k = 'ftm:' + slug, real = W.fetch;
    let tried = false;
    W.fetch = (u, o = {}) => String(u).includes('/api/schedules/') ? (tried = true, Promise.resolve(new W.Response(
      '{"status":"error","code":404,"message":"Application not found"}', { status: 404, headers: { 'Content-Type': 'application/json' } }))) : real(u, o);
    try {
      day(5).click();
      await until(() => tried && $('.go').classList.contains('err'), 'the save to fail');
    } finally { W.fetch = real; }
    const kept = JSON.parse(localStorage.getItem(k));
    if (!kept?.tok) throw new Error('the edit key was forgotten');
    eq(kept.pend?.mask, 0b111100, 'the change kept on the device');
    const from = reqs.length;
    W.dispatchEvent(new W.Event('online'));
    await sent('PUT', `/rows/${maker.id}`, from);
    await until(() => !JSON.parse(localStorage.getItem(k)).pend, 'the change no longer waiting');
    eq((await get(slug)).rows[0].mask, 0b111100, 'stored once it was back');
  }],
  ['a change kept for another schedule goes as soon as any page opens', async () => {
    const k = 'ftm:' + slug, m = JSON.parse(localStorage.getItem(k));
    m.pend = { ...m.row, mask: m.row.mask | 1 << 6 };  // marked offline and never sent
    localStorage.setItem(k, JSON.stringify(m));
    await open('/');
    await until(() => !JSON.parse(localStorage.getItem(k)).pend, 'the kept change to go');
    eq((await get(slug)).rows[0].mask, 0b1111100, 'stored from the new page');
    await open('/s/' + slug);
  }],
  ['the shelf lists it, and a work day puts a briefcase on my squares', async () => {
    $('.kept').click();
    await until(() => $(`.shelf .tell[data-s="${slug}"]`), 'its card on the shelf');
    $('.shelf .wday[data-g="1"]').click();  // Monday
    eq(JSON.parse(localStorage.getItem('ftm-work')), [1], 'work days kept');
    eq($$('.grid:not(.ghost) .c.ed.work').length, 4, 'four Mondays with a briefcase');
    $('.shelf .wday[data-g="1"]').click();
    eq($$('.grid:not(.ghost) .c.ed.work').length, 0, 'no briefcases once Monday is off');
    $('.shelf .shut').click();
    await until(() => !$('.shelf'), 'the shelf closed');
  }],
  ['a control says what it does, and the shelf\'s settings turn that off', async () => {
    $('.kept').click();
    await until(() => $('.shelf'), 'the shelf');
    const said = () => $$('.say').length, wday = () => $('.shelf .wday[data-g="2"]');
    wday().click();
    eq(said(), 1, 'a work day toggle described');
    $('.shelf .gear').click();
    if ($('.shelf .set').hidden) throw new Error('settings did not open');
    $('.shelf .sayt').click();
    eq([localStorage.getItem('ftm-say'), said()], ['off', 1], 'descriptions off, and that one said so');
    $$('.say').forEach(e => e.remove());
    wday().click();
    eq(said(), 0, 'no description once they are off');
    $('.shelf .sayt').click();
    eq(localStorage.getItem('ftm-say'), 'on', 'descriptions back on');
    $('.shelf .shut').click();
    await until(() => !$('.shelf'), 'the shelf closed');
  }],
  ['a visitor renames it from the corner, then joins with the wheel\'s name and a marked day', async () => {
    localStorage.removeItem('ftm:' + slug);  // this frame is now someone else's device
    await open('/s/' + slug);
    if ($('.fuse')) throw new Error('a visitor sees the candle while it is off');
    $('.ttl .tx').dispatchEvent(new W.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));  // a hold
    await until(() => $('.ttl .pen'), 'the title\'s icons for a visitor');
    if ($('.ttl .alias')) throw new Error('a visitor sees the link toggle, which is the maker\'s');
    $('.ttl .pen').click();  // the lift that ends the hold
    $('.ttl .pen').click();
    const ti = D.activeElement;
    if (ti?.tagName !== 'INPUT') throw new Error('the quill did not open the keyboard for a visitor');
    let from = reqs.length;
    ti.value = 'Our Trip';
    ti.dispatchEvent(new W.Event('input', { bubbles: true }));
    ti.blur();
    await sent('PUT', '/api/schedules/' + slug, from);
    eq((await get(slug)).title, 'Our Trip', 'the title a visitor wrote');
    $('.roll').click();
    await until(() => $$('.c.ed .lt svg').length, 'a name for the visitor');
    day(5).click();
    await until(() => !$('.go').hidden, 'the tick to join');
    from = reqs.length;
    $('.go').click();
    await sent('POST', `/api/schedules/${slug}/rows`, from);
    const d = await get(slug);
    eq(d.rows.length, 2, 'rows after joining');
    eq(d.rows[1].mask, 1 << 5, 'the visitor\'s day');
  }],
  ['the maker deletes it with the firecracker, and a new schedule opens', async () => {
    localStorage.setItem('ftm:' + slug, JSON.stringify(maker));
    await open('/s/' + slug);
    // rows in the order they joined, for everyone: the maker's own row stays first, above the visitor's
    if (!$('.grid:not(.ghost) .c').classList.contains('ed')) throw new Error('the maker\'s row is not first, where it joined');
    $('.fuse').dispatchEvent(new W.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await until(() => $('.boom-menu .cracker'), 'the firecracker');
    $('.boom-menu .cracker').click();
    const from = reqs.length, n = loads;
    $('.boom-menu .sure').click();
    await sent('DELETE', '/api/schedules/' + slug, from);
    eq(await get(slug), 404, 'the schedule after deleting');
    await until(() => loads > n && W.location.pathname === '/', 'a new schedule page');
  }],
];

const keep = Object.fromEntries(Object.entries(localStorage));  // this origin's storage is the developer's too: put it back after
try {
  for (const k of Object.keys(localStorage)) if (k.startsWith('ftm')) localStorage.removeItem(k);
  for (const [name, fn] of steps) {
    const before = errors.length;
    try {
      await fn();
      if (errors.length > before) throw new Error('page errors: ' + errors.slice(before).join(' | '));
      results.push('ok   ' + name);
    } catch (e) {
      results.push('FAIL ' + name + '\n     ' + (e?.message || e));
      break;  // later steps build on this one
    }
    out.textContent = results.join('\n') + '\nrunning';
  }
} finally {
  localStorage.clear();
  for (const [k, v] of Object.entries(keep)) localStorage.setItem(k, v);
}
const failed = results.filter(r => r.startsWith('FAIL')).length;
out.textContent = results.join('\n') + `\n\nQA ${failed ? 'FAIL' : 'PASS'}: ${results.length - failed} of ${steps.length} steps passed`;
