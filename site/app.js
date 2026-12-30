import { segments, stops, clean, normalize, charColor, SUBS } from './icon.js';
import { prng, ok, paint, slots, day, NEXT, iso, best, weeksShown } from './logic.js';
import { text, letters } from './glyphs.js';
import { dust, wordsArt } from './namefont.js';

const app = document.getElementById('app');

// This device's storage. A browser that blocks it, or a damaged value, gives the defaults: the page still opens and remembers nothing.
const disk = f => { try { return f(localStorage); } catch { return null; } };
const keep = (k, v) => disk(l => l.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)));
const kept = (k, or = null) => disk(l => JSON.parse(l.getItem(k))) ?? or;
// What this device saved under the old name's keys (`wruf`, until 2026-12-15: edit keys, the shelf and its order) moves over once.
disk(l => {
  for (const k of Object.keys(l)) if (/^wruf[:-]/.test(k)) {
    const n = 'ftm' + k.slice(4);
    if (l.getItem(n) === null) l.setItem(n, l.getItem(k));
    l.removeItem(k);
  }
});

// Colours, new at every load: the page in one random hue, dark and dull; the days and the names bright, from across the wheel.
// Baked in: yes is always green and no always red, so open days take a hue well clear of both.
// The colours come from the schedule's address, so everyone who opens a link sees what its maker saw: the page, the wheel and
// the names' letters. A new schedule's page picks its address as it loads (create() uses it), and with it its colours.
// A schedule's slug stays its id and its seed even when its maker gives it a name-address (its title as its link), so a page
// opened by a name-address looks its slug up first.
const AT = location.pathname.startsWith('/s/') ? location.pathname.slice(3) : '';
// A 404 means gone only when this server says so: the hosting edge answers 404 too while the app can't be reached.
const gone = async r => r.status === 404 && (await r.clone().json().catch(() => ({}))).error === 'not found';
const read = async r => Object.assign(await r.json(), { at: +r.headers.get('X-Kept') || Date.now() });  // at: when it was answered (sw.js stamps its copies)
// The iPhone app carries the page, where no service worker runs (sw.js), so its copies of schedules, for offline, sit in localStorage.
async function ask(at) {
  if (!SITE) return fetch('/api/schedules/' + at);
  const k = n => 'ftm-copy:' + n, r = await fetch(SITE + '/api/schedules/' + at).catch(() => null);
  if (r?.ok) {
    const body = await r.text(), { slug, alias } = JSON.parse(body);
    for (const n of new Set([at, slug, alias])) if (n) keep(k(n), { body, at: Date.now() });  // under its code and its name-address, as sw.js
    return new Response(body);
  }
  const c = kept(k(at));
  if (r && await gone(r)) {
    for (const n of [at, c && JSON.parse(c.body).alias]) disk(l => l.removeItem(k(n)));
    return r;
  }
  if (!c && !r) throw 0;
  return c ? new Response(c.body, { headers: { 'X-Kept': c.at } }) : r;
}
let first = AT && await ask(AT).then(async r => r.ok ? read(r) : await gone(r) ? 404 : 503).catch(() => 0);  // load() takes it
let SEED = first?.slug || (/^[A-Za-z0-9]{10}$/.test(AT) ? AT : slug());
const { rnd, O, THEME } = paint(SEED);
for (const [k, v] of Object.entries(THEME)) document.documentElement.style.setProperty('--' + k, v);
document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME.bg);
// Each letter of a name gets its own bright colour for this load; the same letter keeps it everywhere on the page.
// Each letter has its own generator, so its colour doesn't depend on which names happened to be drawn first.
const LETTER = {}, letterLch = c => (k => LETTER[k] ??= (r => [.72 + .14 * r(), .12 + .06 * r(), O - 100 + 200 * r()])(prng(SEED + k)))(c.toUpperCase().normalize('NFKD')[0]);
// The name wheel: eight bright wedges across the same side of the colour wheel, a hub, and a pointer that stays put.
const WEDGE = Array.from({ length: 8 }, (_, i) => [rnd(.72, .86), rnd(.13, .18), O - 105 + i * 30]);  // OKLCH
document.documentElement.style.setProperty('--pin', ok(...WEDGE[6]));  // today's pin
const WHEEL = '<svg class="wheel" viewBox="-12 -13 24 25" aria-hidden="true"><g class="spin">' + Array.from({ length: 8 }, (_, i) => {
  const p = a => `${+(10.5 * Math.sin(a * Math.PI / 4)).toFixed(2)} ${+(-10.5 * Math.cos(a * Math.PI / 4)).toFixed(2)}`;
  return `<path fill="${ok(...WEDGE[i])}" d="M0 0L${p(i)}A10.5 10.5 0 0 1 ${p(i + 1)}Z"/>`;
}).join('') + '<circle r="2.2"/></g><path class="ptr" d="M-2.4 -12.8H2.4L0 -8.4Z"/></svg>';
const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const fmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const ICON = {
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M7 7l10 10M17 7 7 17"/>',
};
const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');  // the server allows none of " <, but still
const svg = k => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
// Today's column: a pin over a caret pointing down at its date, and a caret pointing up from under its last square, like a picker.
const TODAY = '<span class="td top" aria-hidden="true"><svg class="pin" viewBox="0 0 14 14"><path d="M7 13.5C3.5 9.5 2 7.5 2 5.3a5 5 0 0 1 10 0c0 2.2-1.5 4.2-5 8.2z"/>'
  + '<circle cx="7" cy="5.3" r="1.8"/></svg><svg viewBox="0 0 4.8 4.4"><path d="M0 0h4.8L2.4 4.4z"/></svg></span>';
const UP = '<svg viewBox="0 0 4.8 4.4" aria-hidden="true"><path d="M0 4.4h4.8L2.4 0z"/></svg>';  // the wheel's pointer, turned up
// A square is filled with the day's colour, a name's letters cut out of it. Its tick (yes) or x (no) flashes as it is tapped, only on
// a new schedule before the wheel gives a name; after that, colour alone.
const MK = '<svg class="mk" viewBox="0 0 24 24" aria-hidden="true"><path class="ck" d="M6 12.5l4 4 8-9"/><path class="xk" d="M7.5 7.5l9 9M16.5 7.5l-9 9"/></svg>';
// A row's name sits in its first squares, a letter in each (a name over seven letters shares them), over the days' colours,
// all in one colour, one of the wheel's: names are ranked by the hue of their letters' average colour (in OKLab) against all
// the wheel's names, and each eighth goes to a wedge in hue order, so every wedge has its names and a name from the wheel wears
// the wedge it came from.
const mean = n => { const ls = [...n].filter(ch => ch.trim()).map(ch => lab(letterLch(ch))); return [0, 1, 2].map(k => ls.reduce((s, v) => s + v[k], 0) / ls.length); };
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const hueOf = n => { const [, a, b] = mean(n); return ((Math.atan2(b, a) * 180 / Math.PI - O) % 360 + 540) % 360 - 180; };
let HUES;
const wedgeOf = n => { HUES ??= NAMES.map(hueOf); const h = hueOf(n); return Math.min(7, HUES.filter(v => v < h).length * 8 / NAMES.length | 0); };
const nameColour = n => ok(...WEDGE[wedgeOf(n)]);
// Each square's letters are centred on their own height (small caps sit on the baseline; 4.25 is the middle of text()'s viewBox).
const inSquare = (s, col) => {
  if (!s) return '<span class="lt"></span>';
  const [ls] = letters(s), mid = (Math.min(...ls.map(l => l[1])) + Math.max(...ls.map(l => l[1] + 10 * l[3]))) / 2;
  return `<span class="lt n${Math.min([...s].length, 3)}" style="translate:0 ${((4.25 - mid) / 10).toFixed(3)}em">${text(s, () => col)}</span>`;
};
const ARIA = { '': 'mixed', yes: 'true', no: 'false' }, TT = text('TENTATIVE');

// One person per device per schedule: `mine` is {id, tok, row, pend} from localStorage (row: the last the server took; pend: not
// yet sent); name/mask/no are my row, saved or not. Rows show in the order they joined, the same for everyone: `at` is where mine
// sits among the others (-1: last, as a row not in yet).
// A new schedule spans 4 weeks; the page shows one at a time, and a week's dot appears once anyone marks a day in it.
const S = { title: '', alias: null, slug: null, start: iso(new Date()), days: 28, rows: [], at: -1, mine: null, name: '', mask: 0, no: 0, week: 0, maker: null, fuse: 0, endAt: 0 };
const store = () => 'ftm:' + S.slug;
let cols = [], timer = null, tapped = null, making = false, made = false, linked = false, linkGone = false;  // made: on this page

const ME = slug();  // this page, to the server: its changes carry it, so the live stream (listen()) doesn't echo them back here
async function api(method, path, body, tok) {
  const r = method === 'GET' ? await ask(path.slice(1)) : await fetch(SITE + '/api/schedules' + path, { method, body: body && JSON.stringify(body), keepalive: !SITE,
    headers: { 'Content-Type': 'application/json', Page: ME, ...(tok && { 'Edit-Token': tok }) } });
  if (r.status === 400 || r.status >= 500) self.report?.('api', `${method} ${r.status} ${(await r.json().catch(() => ({}))).error || ''}`, '/api/schedules' + path);
  if (!r.ok) throw r.status === 404 && !await gone(r) ? 503 : r.status;
  return read(r);
}

// A short buzz when a tap or a hold has worked. iPhones have no navigator.vibrate: the app asks iOS itself.
const buzz = n => navigator.vibrate ? navigator.vibrate(n) : SITE && window.__TAURI__.core.invoke('plugin:haptics|impact_feedback',
  { style: n === 8 ? 'light' : n === 12 ? 'medium' : 'heavy' }).catch(() => {});

async function icon(name) {
  const segs = await segments(name);
  if (!segs.length) return '<span class="ic"></span>';
  const k = segs.length, g = stops(segs).map(([a, h]) => `#${h} ${+a.toFixed(2)}deg`).join();
  let d = '';
  for (let j = 0; k > 1 && j < k; j++) d += `M0 0L${+(Math.sin(j * 2 * Math.PI / k) * 1.2).toFixed(3)} ${+(-Math.cos(j * 2 * Math.PI / k) * 1.2).toFixed(3)}`;
  return `<span class="ic" style="background:conic-gradient(${g})">${d ? `<svg viewBox="-1 -1 2 2"><path d="${d}" stroke="#fff" stroke-width=".05"/></svg>` : ''}</span>`;
}

// The name: a real input kept invisible (never the system's caret or selection), its letters drawn in my row's first squares.
// A name comes from the wheel, or from holding my first square with no name yet and typing one. With a name, holding my row
// selects the whole name (drawn by us) and opens the keyboard, and typing replaces it, up to 20 characters. A typed name makes a
// new schedule once the typing ends, not at its first letter.
const input = Object.assign(document.createElement('template'), { innerHTML: '<input class="ni" maxlength="20" autocomplete="off" '
  + 'autocorrect="off" autocapitalize="words" spellcheck="false" enterkeyhint="done" aria-label="Name">' }).content.firstChild;
input.addEventListener('input', e => {
  if (!e.isComposing && clean(input.value) !== input.value) input.value = clean(input.value);
  S.name = input.value;
  showName();
  changed();
});
input.addEventListener('compositionend', () => input.dispatchEvent(new Event('input')));
input.addEventListener('keydown', e => e.key === 'Enter' && input.blur());
// shortcut: the drawn caret always sits at the end, so the real one is pinned there too (no mid-name editing).
input.addEventListener('keyup', () => input.selectionStart === input.selectionEnd && input.setSelectionRange(1e3, 1e3));
for (const ev of ['focus', 'select', 'keyup']) input.addEventListener(ev, () => showName());
input.addEventListener('blur', e => {
  showName(e.relatedTarget || 'away');  // while blur runs, the input may still count as focused
  setTimeout(() => !S.slug && changed());  // one-shot: a typed name makes the new schedule now
});

// The schedule's title, top left, centred on the wheel's line. The icons hide in the title and the title hides in the quill:
// a tap on the title tucks it into the quill, a tap on the quill brings it back out. Anyone with its link writes it, for
// everyone: with no title the quill alone, a tap to write one (the keyboard on a hidden input, a rounded underscore blinking
// where the next letter goes); the first letter hides the quill. Holding the title, or the quill it's tucked in, brings the
// icons out: the quill (write) and delete (the title goes, the quill comes back), and for the maker the link toggle, which also
// shows beside the title while they write. A tap elsewhere or Escape puts them away. The toggle makes the title the schedule's
// link (its name-address), if no other schedule has it; the link follows the title as anyone changes it.
const tinput = Object.assign(document.createElement('template'), { innerHTML: '<input class="ni" maxlength="40" autocomplete="off" '
  + 'autocorrect="off" autocapitalize="words" spellcheck="false" enterkeyhint="done" aria-label="Title">' }).content.firstChild;
const PEN = '<svg viewBox="0 0 44 44" aria-hidden="true"><rect x="3" y="3" width="38" height="38" rx="6"/>'
  + '<path class="vane" d="M32 11C22 12 16 18.5 14.5 27l-.8 4.5 3.8-2C27 26.5 31 20 32 11Z"/><path class="shaft" d="M11.5 33L21.5 22"/>'
  + '<path class="vein" d="M30 13.5L18 27.5"/></svg>';
const LINK = '<svg viewBox="0 0 44 44" aria-hidden="true"><rect x="3" y="3" width="38" height="38" rx="6"/>'
  + '<path transform="translate(7 7) scale(1.25)" d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1'
  + 'M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/></svg>';
const DEL = '<button class="tdel" aria-label="Delete title"><svg viewBox="0 0 44 44" aria-hidden="true"><rect x="3" y="3" width="38" height="38" rx="6"/>'
  + '<path d="M15.5 15.5l13 13M28.5 15.5l-13 13"/></svg></button>';
let tmode = 'title', tback = 'title', tnext = '', swapT = 0;  // what the corner shows: the title, the title tucked in the quill, or the icons
const isMaker = () => !!S.slug && !!S.mine && S.mine.id === S.maker;
const tidy = t => t.normalize('NFC').replace(/[\u2018\u2019]/g, "'").replace(/[^\p{L}\p{M}0-9\-_.'&+!?@# ]/gu, '');  // what the server takes
const addr = t => t.normalize('NFKD').replace(/\p{M}/gu, '').trim().replace(/\s+/g, '-').replace(/[^A-Za-z0-9-]/g, '')
  .replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
function showTitle() {
  const el = app.querySelector('.ttl');
  if (!el) return;
  const on = document.activeElement === tinput, m = isMaker(), w = !!S.slug, has = !!S.title.trim();
  tinput.disabled = !w;  // anyone, once the schedule is made
  const us = '<i class="us"></i>', pen = `<button class="pen" aria-label="Title">${PEN}${on && !S.title ? us : ''}</button>`;  // empty: the underscore under the quill
  const link = `<button class="alias${S.alias ? ' on' : ''}${has ? '' : ' none'}" aria-label="Title as the link" aria-pressed="${!!S.alias}">${LINK}</button>`;
  const tx = `<span class="tx"${S.title ? ` role="heading" aria-level="1" aria-label="${esc(S.title)}"` : ''}>`
    + `${text(S.title)}${on && S.title ? us : ''}</span>`;
  el.innerHTML = on ? (S.title ? '' : pen) + tx + (m ? link : '')  // writing: the quill goes with the first letter
    : !has ? (w ? pen : '')
    : tmode === 'opts' && w ? pen + (m ? link : '') + DEL
    : tmode === 'tuck' ? pen
    : tx;
}
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function swap(next) {  // what the corner shows shrinks into it, then the other grows out of it
  const el = app.querySelector('.ttl');
  if (!el || tnext === next || (!tnext && tmode === next)) return;
  tnext = next;
  clearTimeout(swapT);
  const go = () => {
    [tmode, tnext] = [next, ''];
    showTitle();
    if (!still()) for (const c of el.children) c.classList.add('tin');
  };
  if (still() || !el.children.length) return go();
  for (const c of el.children) c.classList.add('tout');
  swapT = setTimeout(go, 150);
}
function titleOpts() {
  if (tmode === 'opts' || tnext === 'opts') return;
  tback = tmode === 'tuck' ? 'tuck' : 'title';  // where the icons go back to
  swap('opts');
  say(app.querySelector('.ttl'), 'Shows the title options');
}
let titleHold = 0, titleHeld = false;
const goTo = () => history.replaceState(null, '', '/s/' + (S.alias || S.slug));
let titleT = 0;
tinput.addEventListener('input', () => {
  tinput.value = tidy(tinput.value);
  S.title = tinput.value;
  showTitle();
  clearTimeout(titleT);
  titleT = setTimeout(saveTitle, 600);
});
tinput.addEventListener('keydown', e => e.key === 'Enter' && tinput.blur());
tinput.addEventListener('focus', () => showTitle());
tinput.addEventListener('blur', () => {
  setTimeout(showTitle);
  clearTimeout(titleT);
  if (titleT || S.title !== hasTitle) saveTitle();
  else if (S.alias && addr(S.title) !== S.alias) setAlias(!!addr(S.title));  // saved mid-word: the link follows now
});
let hasTitle = '';  // the title as the server has it
async function saveTitle() {  // true once the server has it (from the corner, or from the shelf)
  titleT = 0;
  if (!S.slug) return false;
  const t = S.title;
  if (!await api('PUT', '/' + S.slug, { title: t }, S.mine?.tok).then(() => true, () => false)) {
    if (S.title === t && document.activeElement !== tinput) [S.title, tinput.value] = [hasTitle, hasTitle], showTitle();  // the old one comes back
    return false;
  }
  hasTitle = t;
  shelve(S.slug, t);
  // The link follows the title, or goes when it's emptied, once the writing ends: a pause mid-word could find a half title taken.
  if (S.alias && document.activeElement !== tinput && addr(t) !== S.alias) setAlias(!!addr(t));
  return true;
}
async function setAlias(on) {
  const a = on ? addr(S.title) : null, tok = S.mine?.tok;
  if (on && !a) return nope();
  try {
    await api('PUT', '/' + S.slug, { alias: a }, tok);
    S.alias = a;
  } catch (e) {
    if (e === 409 && S.alias) await api('PUT', '/' + S.slug, { alias: null }, tok).then(() => S.alias = null, () => {});
    goTo();
    redraw();
    return nope();
  }
  goTo();
  showTitle();
  redraw();
}
const redraw = () => { const l = made && app.querySelector('.link'); if (l && !l.querySelector('.busy')) drawLink(l); };  // the link drawn is the one copied
// The shelf: every schedule opened or made on this device (in the app too), most recently used first, with its title and when it
// first came to this device. The bottom-left button shows them, each in its own page colour with its day colour, and its title
// if it has one; a toggle there orders them by most recently used or newest (kept in localStorage `ftm-sort`).
const SHELF = 'ftm-shelf', SORT = 'ftm-sort', shelf = () => kept(SHELF, []);
function shelve(slug, title) {  // no title given: take it off
  const list = shelf(), was = list.find(e => e[0] === slug), rest = list.filter(e => e !== was);
  if (title !== undefined) rest.unshift([slug, title, was ? was[2] || 0 : Date.now()]);  // kept before the times were: 0, the oldest
  keep(SHELF, rest.slice(0, 100));  // shortcut: the 100 most recent, until someone keeps more
}
const BOX = '<svg viewBox="0 0 44 44" aria-hidden="true"><rect x="3" y="3" width="38" height="38" rx="6"/>'
  + '<path d="M12.5 14.5h19v5h-19zM14.5 19.5v10h15v-10M19.5 24h5"/></svg>';
const NEW = '<svg viewBox="0 0 44 44" aria-hidden="true"><rect x="3" y="3" width="38" height="38" rx="6"/>'  // two cycling arrows cut out
  + '<path d="M13.54 18.92A9 9 0 0 1 30.46 18.92M31.76 14.09L30.46 18.92 26.36 16.05M30.46 25.08A9 9 0 0 1 13.54 25.08M12.24 29.91L13.54 25.08 17.64 27.95"/></svg>';
// Work days: weekdays this device marks as work, chosen under the shelf's cards (kept in localStorage `ftm-work`, getDay numbers).
// My squares on those weekdays carry a tiny briefcase cut out of their top right corner, in every schedule; nobody else sees it.
const WORK = 'ftm-work', workDays = () => new Set(kept(WORK, []));
const BAG = '<svg class="bag" viewBox="0 0 44 44" aria-hidden="true"><rect x="30" y="7.2" width="10" height="6.6" rx="1.3"/><path d="M33.2 7.4V5.6h3.6v1.8"/></svg>';
const CASE = '<svg class="wicon" viewBox="0 0 44 44" aria-hidden="true"><rect width="44" height="44" rx="6"/>'  // the briefcase cut out of a square (owner's pick, 2026-12-18)
  + '<rect class="cut" x="11" y="17" width="22" height="15" rx="2.5"/><path d="M18 17v-3.2h8V17M11 23.5h22M22 22v3"/></svg>';
const LOCK = '<svg class="wicon" viewBox="0 0 44 44" aria-hidden="true"><rect width="44" height="44" rx="6"/>'  // a padlock cut out of a square
  + '<rect class="cut" x="13" y="20" width="18" height="13" rx="2.5"/><path d="M16.5 20v-3.5a5.5 5.5 0 0 1 11 0V20"/></svg>';
const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: 'long' }), WORK_ORDER = [1, 2, 3, 4, 5, 6, 0];
function markWork() {
  const w = workDays();
  app.querySelectorAll('.c.ed').forEach(c => {
    const col = cols[c.dataset.i], on = w.has(col.g);
    c.classList.toggle('work', on);
    c.setAttribute('aria-label', col.label + (on ? ', work day' : ''));
  });
}
// The order switch: a clock (most recently used first) and a sparkle (newest first) side by side, the knob under the one in use.
// Settings, opened by the toggle beside the close: for now one switch, descriptions off (a bubble struck through) or on (a
// bubble with lines), drawn like the order switch.
const GEAR = '<svg viewBox="0 0 44 44" aria-hidden="true"><rect x="4" y="4" width="36" height="36" rx="6"/>'  // sliders
  + '<path d="M12 15h20M12 22h20M12 29h20"/><circle cx="26" cy="15" r="3"/><circle cx="17" cy="22" r="3"/><circle cx="23" cy="29" r="3"/></svg>';
const BUBBLE = dx => `M${11 + dx} 10h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8l-4 3.5V22h-2a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z`;
const SAYS = on => '<svg viewBox="0 0 72 36" aria-hidden="true"><rect class="trk" x="1" y="1" width="70" height="34" rx="10"/>'
  + `<rect class="knob" x="${on ? 37 : 3}" y="3" width="32" height="30" rx="8"/>`
  + `<g class="off"><path d="${BUBBLE(0)}M10 8.5L28 26.5"/></g><g class="on"><path d="${BUBBLE(34)}M49 14.5h8M49 18h5"/></g></svg>`;
const ORDER = byNew => '<svg viewBox="0 0 72 36" aria-hidden="true"><rect class="trk" x="1" y="1" width="70" height="34" rx="10"/>'
  + `<rect class="knob" x="${byNew ? 37 : 3}" y="3" width="32" height="30" rx="8"/>`
  + '<g class="used"><circle cx="19" cy="18" r="8"/><path d="M19 13.5V18l3 2"/></g>'
  + '<g class="newest"><path d="M53 9C53.7 14.7 56.3 17.3 62 18 56.3 18.7 53.7 21.3 53 27 52.3 21.3 49.7 18.7 44 18 49.7 17.3 52.3 14.7 53 9Z"/></g></svg>';
// Over the cards: a new schedule (the same button as under the squares), the order toggle, settings and the close. Each card opens its schedule, and
// its share button copies that schedule's link, flashing Copied to Clipboard in place of the title.
function openShelf(set = false) {
  const v = document.createElement('div');
  v.className = 'shelf';
  v.setAttribute('role', 'dialog');
  v.setAttribute('aria-label', 'Schedules');
  v.setAttribute('aria-modal', 'true');
  const send = `<svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="30"/><path transform="translate(18 18)" d="${SHARE}"/></svg>`;
  const byNew = disk(l => l.getItem(SORT)) === 'new', list = shelf();
  if (byNew) list.sort((a, b) => (b[2] || 0) - (a[2] || 0));
  v.innerHTML = `<div class="top"><button class="anew" aria-label="New schedule">${NEW}</button>`
    + `<button class="order" aria-label="Newest first" aria-pressed="${byNew}">${ORDER(byNew)}</button>`
    + `<button class="gear" aria-label="Settings" aria-pressed="${set}">${GEAR}</button>`
    + `<button class="shut" aria-label="Close">${svg('x')}</button></div>`
    + `<div class="set" role="group" aria-label="Settings"${set ? '' : ' hidden'}>`
    + `<button class="sayt" aria-label="Descriptions" aria-pressed="${saying()}">${SAYS(saying())}</button></div>`
    + list.map(([s, t]) => {
      const { bg, wk0, ink, line } = paint(s).THEME, name = t ? esc(t) : 'Schedule';
      return `<div class="it${s === S.slug ? ' here' : ''}" style="--b:${bg};--d:${wk0};--k:${ink};--l:${line}">`
        + `<a href="/s/${s}" draggable="false" aria-label="${name}"><i></i>${t ? text(t) : ''}</a><button class="tell" data-s="${s}" aria-label="Share ${name}">${send}</button></div>`;
    }).join('')
    + `<div class="work" role="group" aria-label="Work days">${CASE}<div class="wdays">` + WORK_ORDER.map(g => `<button class="wday${g % 6 ? '' : ' we'}" data-g="${g}" `
      + `aria-pressed="${workDays().has(g)}" aria-label="${WEEKDAY.format(new Date(2026, 0, 4 + g))}">${text(DAYS[g])}${BAG}</button>`).join('') + '</div></div>'
    + `<a class="priv" href="/privacy" aria-label="Privacy and contact">${LOCK}</a>`;
  app.append(v);
  behind(true);
  v.querySelector('.shut').focus({ preventScroll: true });
  // Each name as it is now (anyone may have renamed it since this device last opened it); one found gone comes off the shelf.
  // shortcut: one look-up per card each time the shelf opens; a server call for all of them if shelves grow long
  for (const it of v.querySelectorAll('.it:not(.here)')) {
    const a = it.firstChild, s = it.lastChild.dataset.s;
    api('GET', '/' + s).then(d => {
      const t = d.title || '';
      if (shelf().find(e => e[0] === s)?.[1] === t || card?.a === a || a.was) return;  // the same, being written, or Copied to Clipboard showing
      titled(s, t);
      a.innerHTML = '<i></i>' + (t ? text(t) : '');
      a.setAttribute('aria-label', t || 'Schedule');
    }, e => e === 404 && (shelve(s), it.remove()));
  }
}
const behind = on => { for (const c of app.children) if (!c.matches('.shelf')) c.inert = on; };  // under the open shelf: out of reach

// Holding a card writes its title there, for everyone: lifting the finger opens the keyboard on a hidden input, and our
// underscore follows the letters. Enter or a tap off it keeps it, and the link follows the title, as on the schedule itself; if
// it can't be saved (offline, say), the old title comes back.
const sinput = tinput.cloneNode();
// shortcut: the drawn underscore always sits at the end, so the real caret is pinned there too, as for the name (ui-23)
for (const el of [tinput, sinput]) el.addEventListener('keyup', () => el.selectionStart === el.selectionEnd && el.setSelectionRange(1e3, 1e3));
let card = null, cardHold = 0, cardAt = null;
const drawCard = () => card.a.innerHTML = `<i></i><span class="tx">${text(sinput.value)}<i class="us"></i></span>`;
const titled = (s, t) => keep(SHELF, shelf().map(e => e[0] === s ? [s, t, e[2]] : e));  // in place: writing isn't using
sinput.addEventListener('input', () => {
  sinput.value = tidy(sinput.value);
  drawCard();
});
sinput.addEventListener('keydown', e => e.key === 'Enter' && sinput.blur());
sinput.addEventListener('blur', async () => {
  const { a, s, tok, alias, was } = card, t = sinput.value, show = t => a.innerHTML = '<i></i>' + (t ? text(t) : '');
  card = null;
  sinput.remove();
  show(t);
  if (t === was) return;
  titled(s, t);
  if (s === S.slug) {
    [S.title, tinput.value] = [t, t], showTitle();
    if (!await saveTitle()) show(was), titled(s, was);
    return;
  }
  const put = b => api('PUT', '/' + s, b, tok);
  if (!await put({ title: t }).then(() => true, () => false)) return show(was), titled(s, was);
  if (alias && addr(t) !== alias) await put({ alias: addr(t) || null }).catch(e => e === 409 && put({ alias: null })).catch(() => {});
});
app.addEventListener('pointerdown', e => {
  clearTimeout(cardHold);
  const a = e.target.closest('.shelf .it a'), s = a?.nextElementSibling.dataset.s;
  if (e.button || !s || card) return;
  cardAt = [e.clientX, e.clientY];
  const now = s === S.slug ? Promise.resolve({ title: S.title, alias: S.alias }) : api('GET', '/' + s).catch(() => null);
  cardHold = setTimeout(async () => {
    const d = await now;
    if (!d || !cardAt || !a.isConnected || card) return;  // lifted while the look-up was on its way: no hold
    card = { a, s, tok: kept('ftm:' + s)?.tok, alias: d.alias, was: d.title || '', held: true };
    clearTimeout(a.t), a.was = null;  // a Copied to Clipboard still showing doesn't come back over the writing (ui-32)
    sinput.value = card.was;
    drawCard();
    buzz(12);
    say(a, 'Renames it for everyone');
  }, 450);
});
addEventListener('pointermove', e => cardAt && Math.hypot(e.clientX - cardAt[0], e.clientY - cardAt[1]) > 10 && clearTimeout(cardHold));
addEventListener('pointerup', () => {
  clearTimeout(cardHold);
  cardAt = null;
  if (!card?.held) return;
  card.held = false;
  card.a.parentElement.append(sinput);
  sinput.focus({ preventScroll: true });  // inside the lift, so a phone opens its keyboard
  sinput.setSelectionRange(1e3, 1e3);
  eat = true;  // the click this lift makes would open the schedule
});
addEventListener('pointercancel', () => {
  clearTimeout(cardHold);
  cardAt = null;
  if (card?.held) card.a.innerHTML = '<i></i>' + (card.was ? text(card.was) : ''), card = null;
});

function nope() {  // taken (or nothing to make a link of): the toggle shakes and stays off
  showTitle();
  const t = app.querySelector('.alias');
  t?.classList.remove('err'), t?.offsetWidth, t?.classList.add('err');
}

// My row's squares, drawn from the name and the editing state: the letters, our own selection (all of it, after a hold) and our
// own caret (in the square the next letter goes into). The x that takes my row away shows while I'm editing.
let holding = false, xDown = false;
function showName(leaving) {
  const sl = slots(S.name), col = nameColour(S.name), n = [...normalize(S.name)].length, on = !leaving && document.activeElement === input;
  const at = Math.min(6, Math.floor(n / (Math.ceil(n / 7) || 1)));  // the square the next letter goes into, as slots() shares them
  const all = n > 0 && (holding || on && input.selectionStart === 0 && input.selectionEnd >= input.value.length);
  app.classList.toggle('marks', !S.slug && !n);
  app.querySelectorAll('.c.ed').forEach(c => {
    const j = c.dataset.i % 7, s = sl[j];
    c.querySelector('.lt').outerHTML = inSquare(s, col);
    c.classList.toggle('sel', all && !!s);
    c.classList.toggle('cur', on && !all && j === at);
    c.classList.toggle('end', !!sl[at]);
  });
  const x = app.querySelector('.x'), last = [...app.querySelectorAll('.grid:not(.ghost) .c.ed')].filter(c => c.offsetParent).at(-1);
  if (!x || !last) return;
  x.hidden = !(on || holding || xDown || leaving === x);
  Object.assign(x.style, { top: last.offsetTop + last.offsetHeight + 4 + 'px', left: last.offsetLeft + last.offsetWidth - 36 + 'px' });
}

async function load() {
  await saveQ;  // a save on its way lands first, so this read can't undo it
  const d = first || await api('GET', '/' + S.slug).catch(e => e);
  first = 0;
  if (d === 404) return shelve(S.slug), location.replace('/');
  if (!d?.rows) return;  // offline, with no copy of this schedule yet (sw.js keeps one of every schedule opened)
  if (d.slug !== S.slug) return location.reload();  // opened by a name-address the first look-up missed: again, with its colours
  S.start = d.start;
  S.days = d.days;
  S.maker = d.maker === undefined ? d.rows[0]?.id ?? null : d.maker;  // the maker's row id (the next row's once they left); copies kept before it was sent: the first row
  if (!fuseSend) [S.fuse, S.endAt] = lit = [d.fuse || 0, d.left == null ? 0 : d.at + d.left * 1000];  // not while a tap on the candle waits to go
  if (document.activeElement !== tinput) [S.title, S.alias, tinput.value, hasTitle] = [d.title || '', d.alias || null, d.title || '', d.title || ''];
  goTo();  // the address bar shows the name-address while there is one
  shelve(S.slug, S.title);
  // Only this device changes my row, so what it last kept (pend: not yet sent; row: the last the server took) beats the answer,
  // which may be an old copy, or older than a tap made while it was on its way.
  S.mine = kept(store());
  const me = S.mine && d.rows.find(r => r.id === S.mine.id), my = S.mine && (S.mine.pend || S.mine.row || me);
  if (!my) S.mine = null;  // not in this answer and nothing kept (an old copy, or a race with joining): the key stays for the next
  S.at = S.mine ? d.rows.findIndex(r => r.id === S.mine.id) : -1;
  S.rows = d.rows.filter(r => r.id !== S.mine?.id);
  named = me?.name || my?.name || named;
  if (my) [S.mask, S.no] = [my.mask, my.no || 0];
  if (my && document.activeElement !== input) [S.name, input.value] = [my.name, my.name];  // not while the name is being typed
  render();
  if (S.mine?.pend) clearTimeout(timer), saveMine();
  if (!feed) listen();
}

function forget() {
  disk(l => l.removeItem(store()));
  S.mine = null;
}

async function render() {
  const n = S.days;
  cols = Array.from({ length: n }, (_, i) => {
    const [y, m, dd] = S.start.split('-').map(Number), d = new Date(y, m - 1, dd + i);
    return { i, g: d.getDay(), w: i / 7 | 0, we: d.getDay() % 6 === 0, wd: DAYS[d.getDay()], dn: d.getDate(), label: fmt.format(d), today: iso(d) === iso(new Date()) };
  });
  const cells = (mask, no, ed, name, who) => {
    const sl = slots(name), col = name && nameColour(name);
    return cols.map(c => {
      const d = day(mask, no, c.i), cls = `c${d ? ' ' + d : ''}${ed ? ' ed' : ''}`, inner = MK + inSquare(sl[c.i % 7], col) + (ed ? BAG : '');
      return ed ? `<button class="${cls}" data-i="${c.i}" data-w="${c.w}" aria-pressed="${ARIA[d]}" aria-label="${c.label}">${inner}</button>`
        : `<div class="${cls}" data-w="${c.w}" role="checkbox" aria-readonly="true" aria-checked="${ARIA[d]}" aria-label="${who}, ${c.label}">${inner}</div>`;
    }).join('');
  };
  let h = cols.map(c => `<div class="h${c.we ? ' we' : ''}" data-w="${c.w}">${c.today ? TODAY : ''}${text(c.wd)}${text(String(c.dn))}</div>`).join('');
  if (S.rows.length) h += cols.map(c => `<div class="s" data-i="${c.i}" data-w="${c.w}"><i></i></div>`).join('');
  const rows = S.rows.map(r => cells(r.mask, r.no || 0, false, r.name, esc(r.name)));
  rows.splice(S.at < 0 ? rows.length : S.at, 0, cells(S.mask, S.no, true, S.name));
  h += rows.join('');
  h += cols.map(c => `<div class="tb" data-w="${c.w}">${c.today ? UP : ''}</div>`).join('');  // always, so nothing below moves
  const fk = focusKey(document.activeElement);
  // What's in use stays: the name and title inputs (a phone keyboard stays open mid-word), an open shelf, the firecracker's menu.
  for (const c of [...app.children]) if (c !== input && c !== tinput && !c.matches('.shelf, .boom-menu')) c.remove();
  app.insertAdjacentHTML('afterbegin', `<button class="roll" aria-label="Random name">${WHEEL}</button><div class="grid p${S.week}">${h}</div><div class="bar"><button class="kept" aria-label="Schedules">${BOX}</button><div class="dots" style="width:${S.days / 7 * 40}px"></div>`
    + `<button class="anew" aria-label="New schedule">${NEW}</button></div><button class="go" hidden></button>`
    + (S.mine ? `<button class="x" aria-label="Remove" hidden>${svg('x')}</button>` : '')
    + '<div class="ttl"></div>');
  if (!input.isConnected) app.append(input, tinput);
  if (press?.[2]) tapped = press[2] = app.querySelector(`.c.ed[data-i="${press[2].dataset.i}"]`);  // a press across this lands on the new square
  showTitle();
  app.querySelector('.wheel .spin').style.rotate = th + 'deg';  // a new page keeps the wheel where it was
  showName();
  markWork();
  sync();
  placeFuse();
  if (app.querySelector('.shelf')) behind(true);
  if (fk) app.querySelector(fk)?.focus({ preventScroll: true });
}
// A focused control is rebuilt with the page: this finds its new self, so a keyboard keeps its place.
const focusKey = el => el?.tagName === 'BUTTON' && app.contains(el) && !el.closest('.shelf, .boom-menu')
  && (el.dataset.week ? `[data-week="${el.dataset.week}"]` : `button.${el.classList[0]}${el.dataset.i ? `[data-i="${el.dataset.i}"]` : ''}`);

// The self-destruct: a candle in the top right corner. Its maker taps it on through off, 59 seconds, a day, a week and 30 days.
// Its size says which: a week is one band of wax, 30 days four, a day and 59 seconds shorter stubs. Lit, it melts down as the time
// runs out (a CSS animation, started part-way through), and its flame flickers now and then. Others see it only while it burns.
const FUSES = [0, 59, 86400, 604800, 2592000], TALL = [60, 5, 9, 15, 60], WAX = [5, 7, 0, 3, 6];
const FUSE_SAY = ['Schedule autodelete off', 'Schedule autodeletes in 59 seconds', 'Schedule autodeletes in 1 day',
  'Schedule autodeletes in 1 week', 'Schedule autodeletes in 30 days'];  // flashed under the candle when its maker taps it
const FUSE_LABEL = ['No self-destruct', 'Deletes in 59 seconds', 'Deletes in a day', 'Deletes in a week', 'Deletes in 30 days'];
let fuseQ = Promise.resolve(), fuseT = 0, fuseSend = 0, lit = [0, 0];  // lit: [fuse, endAt] as the server has it
function candle(k) {
  const h = TALL[k], top = 78 - h, total = FUSES[k] * 1000, left = Math.max(0, S.endAt - Date.now());
  let wax = `<rect x="12" y="${top}" width="16" height="${h}" fill="${ok(...WEDGE[WAX[k]])}"/>`;
  for (let i = 1; i < h / 15; i += 2) wax += `<rect x="12" y="${top + 15 * i}" width="16" height="15" fill="#fff" opacity=".16"/>`;  // weeks
  const flame = k ? `<g class="flame"><path d="M20 ${top - 18}c3.2 4.3 4.8 6.4 4.8 8.6a4.8 4.8 0 0 1-9.6 0c0-2.2 1.6-4.3 4.8-8.6z" fill="#ffc35c"/>`
    + `<ellipse cx="20" cy="${top - 8}" rx="1.8" ry="2.6" fill="#fff4cc"/></g>` : '';
  const melt = k ? ` class="melt" style="--h:${h}px;animation-duration:${total}ms;animation-delay:${left - total}ms"` : '';
  return `<svg viewBox="0 0 40 84" aria-hidden="true"><defs><clipPath id="fz"><rect y="-20" width="40" height="98"/></clipPath>`
    + `<clipPath id="wx"><rect x="12" y="${top}" width="16" height="${h}" rx="2.5"/></clipPath></defs>`
    + `<rect x="8" y="78" width="24" height="4" rx="2" fill="var(--dim)"/><g clip-path="url(#fz)"><g${melt}>`
    + `<g clip-path="url(#wx)">${wax}</g><path d="M20 ${top}v-4" stroke="var(--ink)" stroke-width="1.4" stroke-linecap="round"/>${flame}</g></g></svg>`;
}
function placeFuse() {
  clearTimeout(fuseT);
  const ms = S.fuse && S.endAt - Date.now();
  if (ms > 0 && ms < 2 ** 31 - 1) fuseT = setTimeout(load, ms + 300);  // shortcut: a page open over 24 days won't see it go; coming back to it will
  const maker = isMaker(), k = Math.max(0, FUSES.indexOf(S.fuse));
  let el = app.querySelector('.fuse');
  if (!maker && !S.fuse) return el?.remove();
  if (el?.tagName !== (maker ? 'BUTTON' : 'DIV')) {
    el?.remove();
    el = document.createElement(maker ? 'button' : 'div');
    el.className = 'fuse';
    if (!maker) el.setAttribute('role', 'img');
    app.append(el);
  }
  el.setAttribute('aria-label', FUSE_LABEL[k]);
  el.innerHTML = candle(k);
}
// Holding the candle (or its context menu) opens a lit firecracker: tapped, it asks Confirm; confirmed, the schedule is deleted
// now and it goes off. The page quakes, the squares and icons rattle until their colours drain away, the wheel is blown round,
// and a new schedule opens, as from the new-schedule button.
const CRACKER = '<svg class="fc" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="9" width="9" height="13" rx="2" fill="#e5484d"/>'
  + '<rect x="6" y="13" width="9" height="2.6" fill="#ffd34d"/><path d="M10.5 9c0-3 2.5-3.6 4.6-4.6" fill="none" stroke="#c9b28a" stroke-width="1.4" stroke-linecap="round"/>'
  + '<g class="spark"><circle cx="16.4" cy="4" r="1.5" fill="#fff3b0"/><path d="M16.4 .6v1.5M16.4 5.9v1.5M13 4h1.5M17.9 4h1.5M14 1.6l1 1M17.8 5.4l1 1M18.8 1.6l-1 1M15 5.4l-1 1" '
  + 'stroke="#ffb02e" stroke-width=".9" stroke-linecap="round"/></g></svg>';
let fuseHold = 0, fuseHeld = false, fuseDown = false;
function openBoom() {
  if (app.querySelector('.boom-menu') || !app.querySelector('button.fuse')) return;
  app.insertAdjacentHTML('beforeend', `<div class="boom-menu"><button class="cracker" aria-label="Delete now">${CRACKER}</button></div>`);
  app.querySelector('.cracker').focus();
  say(app.querySelector('.cracker'), 'Deletes this schedule now');
}
function closeBoom() {
  const m = app.querySelector('.boom-menu'), had = m?.contains(document.activeElement);
  m?.remove();
  if (had) app.querySelector('button.fuse')?.focus({ preventScroll: true });  // a keyboard goes back to the candle
}
async function blowUp(fc) {
  try {
    await api('DELETE', '/' + S.slug, null, S.mine?.tok);
  } catch (e) {
    if (e !== 404) return closeBoom();  // still there: nothing goes off
  }
  clearTimeout(timer);
  clearTimeout(fuseSend);
  fuseSend = 0;
  forget();
  shelve(S.slug);
  api('GET', '/' + S.slug).catch(() => {});  // a 404 now: sw.js drops its copy, so it doesn't come back offline
  const r = fc.getBoundingClientRect(), m = app.getBoundingClientRect();
  closeBoom();
  app.insertAdjacentHTML('beforeend', `<i class="blast" style="left:${r.left + r.width / 2 - m.left}px;top:${r.top + r.height / 2 - m.top}px"></i>`);
  app.classList.add('boom');
  buzz([40, 30, 120]);
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {  // the wheel, blown round by the blast
    names = [];
    mode = 'free';
    om = 2200;
    if (!t0) requestAnimationFrame(n => { t0 = n; requestAnimationFrame(frame); });
  }
  setTimeout(() => location.replace('/'), 1900);  // one-shot: a new schedule, once the dust settles
}
// A view a hold opened (the firecracker, the title's icons, my name or a shelf title being written) closes on the next tap off it, and that whole
// tap does nothing else: whatever it lands on, or slides over, stays as it was.
let eat = false;
addEventListener('pointerdown', e => {
  const v = app.querySelector('.boom-menu') ? '.boom-menu' : tmode === 'opts' || tnext === 'opts' ? '.ttl'
    : document.activeElement === input ? '.x, input' : document.activeElement === sinput ? 'input' : '';
  if (!(eat = !!v && !e.target.closest(v))) return;
  e.stopPropagation();
  e.preventDefault();
  if (v === '.boom-menu') closeBoom();
  else if (v === '.ttl') swap(tback);  // the icons go back into the title
  else document.activeElement.blur();  // my name, or a shelf title, being written: kept
}, true);
for (const ev of ['pointermove', 'touchmove', 'pointerup', 'contextmenu', 'click']) addEventListener(ev, e => {
  if (!eat || ev === 'pointermove' && !e.buttons) return;  // a mouse just passing by is not part of the tap
  e.stopPropagation();
  if (ev !== 'touchmove') e.preventDefault();
  if (ev === 'click') eat = false;
}, true);
app.addEventListener('pointerdown', e => {
  if (document.activeElement === tinput && !e.target.closest('.pen, .ttl')) tinput.blur();
  titleHeld = false;
  if (!e.button && S.slug && S.title.trim() && document.activeElement !== tinput && e.target.closest('.ttl .tx, .ttl .pen'))
    titleHold = setTimeout(() => { titleHeld = true; buzz(12); titleOpts(); }, 450);
  if (e.button || !e.target.closest('button.fuse')) return;
  fuseDown = true;
  fuseHeld = false;
  fuseHold = setTimeout(() => { fuseHeld = true; buzz(12); openBoom(); }, 450);
});
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => { fuseDown = false; clearTimeout(fuseHold); clearTimeout(titleHold); });
let downAt = [0, 0];  // sliding off the candle or the title is no hold (ui-31)
addEventListener('pointerdown', e => downAt = [e.clientX, e.clientY], true);
addEventListener('pointermove', e => Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 10 && (clearTimeout(fuseHold), clearTimeout(titleHold)));
// With a mouse, the link toggle beside a title being written would vanish as the press takes focus from it (ui-7).
app.addEventListener('mousedown', e => document.activeElement === tinput && e.target.closest('.alias') && e.preventDefault());

function lightFuse() {
  const f = S.fuse = FUSES[(FUSES.indexOf(S.fuse) + 1) % FUSES.length];
  S.endAt = f && Date.now() + f * 1000;
  placeFuse();
  app.querySelectorAll('.tt').forEach(e => e.remove());
  app.insertAdjacentHTML('beforeend', `<span class="tt fl" aria-hidden="true">${text(FUSE_SAY[FUSES.indexOf(f)])}</span>`);
  const t = app.lastChild;
  t.addEventListener('animationend', () => t.remove());
  // 59 seconds ticks to 58 with the real countdown, a second after the tap, before it goes (a longer flash for that one)
  if (f === 59) t.style.animationDuration = '1.9s', setTimeout(() => t.innerHTML = text('Schedule autodeletes in 58 seconds'), 1000);
  clearTimeout(fuseSend);
  fuseSend = setTimeout(sendFuse, 600);  // only where the candle comes to rest goes: off, 59 s, a day never sends the 59 s
}
function sendFuse() {  // the setting waiting to go, now (leaving the page, a new schedule)
  const tok = S.mine?.tok;
  if (!fuseSend || !tok) return fuseQ;
  clearTimeout(fuseSend);
  fuseSend = 0;
  const f = S.fuse, end = S.endAt;
  return fuseQ = fuseQ.then(() => api('PUT', '/' + S.slug, { fuse: f }, tok)).then(() => { lit = [f, end]; },
    () => { if (!fuseSend && S.fuse === f) [S.fuse, S.endAt] = lit, placeFuse(); });  // not saved: the candle shows what the server has
}

// Everything that follows from the current state without rebuilding the page.
function sync() {
  const named = !!normalize(S.name);
  input.disabled = !named && document.activeElement !== input;  // no name: only a hold on my first square opens it
  app.querySelector('.roll').classList.toggle('call', !named);  // no name yet: the wheel wiggles now and then to be tapped
  // Dots for every week with a mark in it and the week in view; one more for keyboards, hidden until it has focus.
  const marks = S.rows.reduce((a, r) => a | r.mask | (r.no || 0), S.mask | S.no);
  const shown = weeksShown(marks, S.week), dots = app.querySelector('.dots');
  const f = document.activeElement?.dataset?.week;
  dots.classList.toggle('quiet', shown < 2);
  dots.innerHTML = Array.from({ length: Math.min(S.days / 7, shown + 1) }, (_, w) =>
    `<button data-week="${w}" class="${w === S.week ? 'on' : ''}${w < shown ? '' : ' more'}" aria-label="Week ${w + 1}"></button>`).join('');
  if (f) dots.querySelector(`[data-week="${f}"]`)?.focus();
  const tally = (all, mine) => cols.map(c => S.rows.filter(r => all(r) >> c.i & 1).length + (mine >> c.i & 1));
  const count = tally(r => r.mask, S.mask), nos = tally(r => r.no || 0, S.no);
  const total = S.rows.length + 1, top = best(count, nos);
  app.querySelectorAll('.s').forEach(s => {
    const i = s.dataset.i;
    s.style.setProperty('--f', count[i] / total);
    s.classList.toggle('best', top[i]);
    s.setAttribute('role', 'img');
    s.setAttribute('aria-label', `${cols[i].label}: ${count[i]} of ${total}${top[i] ? ', best day' : ''}`);
  });
  const go = app.querySelector('.go'), ready = normalize(S.name) && (S.mask || S.no);
  go.dataset.act = S.mine ? '' : S.slug ? (ready ? 'save' : '') : normalize(S.name) && !making && document.activeElement !== input ? 'create' : '';  // once you're in, the moving link is the way to share; 'create' only if making it failed
  go.hidden = !go.dataset.act;
  go.innerHTML = svg('check');
  go.setAttribute('aria-label', go.dataset.act);
  placeLink();
}

function changed() {
  if (!S.slug && !making && normalize(S.name) && document.activeElement !== input) create();  // the name alone makes it, marked days or not
  sync();
  if (S.mine) {
    // Kept at the tap, so leaving at once, a failed save or a refresh landing loses nothing. A turning wheel's passing name isn't mine yet.
    const name = normalize(mode === 'rest' || document.activeElement === input ? S.name : before) || named;
    if (name) S.mine.pend = { name, mask: S.mask, no: S.no }, keepMine();
    clearTimeout(timer);
    timer = setTimeout(saveMine, 600);
  }
}
const keepMine = () => keep(store(), S.mine);
function settled(k, row) {  // the server has this row: kept as the last it took, and no longer waiting unless something newer is
  const m = k === store() && S.mine || kept(k);
  if (!m) return;
  if (JSON.stringify(m.pend) === JSON.stringify(row)) delete m.pend;
  m.row = row;
  keep(k, m);
}
function refused(k) {  // the server won't take what's waiting (a name it refuses, say): stop sending it, keep the last row it took
  const m = k === store() && S.mine || kept(k);
  if (m) delete m.pend, keep(k, m);
}

let saveQ = Promise.resolve(), named = '';  // named: my name as the server has it, used while the field is emptied
function saveMine() {  // one at a time, in order, so an older save never lands after a newer one
  timer = null;
  return saveQ = saveQ.then(send).catch(e => self.report?.('save', e));  // a fault here never stops the saves after it
}
async function send() {
  const { id, tok, pend: row } = S.mine || {};
  if (!row) return;
  try {
    await api('PUT', `/${S.slug}/rows/${id}`, row, tok);
    named = row.name;
    if (S.mine?.id === id) settled(store(), row);
  } catch (e) {
    if (e === 403 || e === 404) { forget(); load(); return; }
    if (e === 400) { refused(store()); load(); return; }
    oops();  // offline, or the server failed: it stays kept, and goes when the connection or the page comes back
  }
}
// Changes kept for other schedules (made offline, or left before they went) go when a page opens and when the connection is back.
async function sendKept() {
  for (const k of disk(l => Object.keys(l)) || []) {
    const m = /^ftm:[A-Za-z0-9]{10}$/.test(k) && k !== store() && kept(k);
    if (m?.pend) await api('PUT', `/${k.slice(4)}/rows/${m.id}`, m.pend, m.tok)
      .then(() => settled(k, m.pend), e => e === 403 || e === 404 ? disk(l => l.removeItem(k)) : e === 400 && refused(k));
  }
}
// The connection is back (an event, not a timer): send what was changed offline, or make the schedule that couldn't be made.
addEventListener('online', () => { S.slug ? load() : app.querySelector('.roll') && changed(); sendKept(); });  // and others' rows, or a page that couldn't load

function oops() {
  const go = app.querySelector('.go');
  go.classList.remove('err');
  void go.offsetWidth;
  go.classList.add('err');
}

// Under the schedule, a way to copy its link. On a schedule made on this page: the link itself, the moment the wheel's name has
// made it, popping up and roaming in. On one you opened: the share button, once your row is in, simply there. It stays
// until it is copied, and once copied it is gone for the rest of the visit.
function placeLink() {
  if (linkGone || app.querySelector('.link') || !S.mine || !normalize(S.name)) return;
  app.querySelector('.bar').insertAdjacentHTML('afterend', `<button class="link${made ? (linked ? '' : ' new') : ' btn'}" aria-label="${made ? 'Copy link' : 'Share'}"></button>`);
  linked = true;
  drawLink(app.querySelector('.link'));
}

// The link in the names' bubble letters, or the share button, made of particles: a mouse touching it, a tap or a click blows it up,
// twirling, into Copied to Clipboard and copies the link (site/namefont.js).
// In the app (app/), the clipboard is native: no click or focus needed, so any touch can copy. In a browser, the browser's rules.
// A link is always the site's own, from the iPhone app too.
const home = SITE || location.origin, here = () => home + location.pathname;
const clip = window.__TAURI__?.clipboardManager || navigator.clipboard;
const copy = u => clip ? clip.writeText(u).then(() => true, () => false) : Promise.resolve(false), copyLink = () => copy(here());
const SHARE = 'M12 3v12M7.5 7.5 12 3l4.5 4.5M5 12v6.5A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V12';
const shareArt = () => [60, 60, g => {  // the round button, its arrow cut out so the page shows through
  g.fillStyle = THEME.ink;
  g.beginPath(); g.arc(30, 30, 30, 0, 2 * Math.PI); g.fill();
  g.translate(18, 18);
  g.globalCompositeOperation = 'destination-out';
  g.lineWidth = 2.2; g.stroke(new Path2D(SHARE));
}, true];
function drawLink(b) {
  b.innerHTML = '<canvas aria-hidden="true"></canvas>';
  const fit = app.clientWidth - 40, form = made ? wordsArt(here().split('//')[1], 11, fit) : shareArt();
  b.blow = dust(b.firstChild, form, wordsArt('Copied to Clipboard', 11, fit), () => copyLink().then(c => (linkGone ||= c, c)),
    matchMedia('(prefers-reduced-motion: reduce)').matches, () => { linkGone = true; b.remove(); });
}

// This page's edit token, made here: if an answer to making the schedule or joining it is lost, the retry sends the same one
// and the server hands back the row it already made, rather than leaving one nobody can edit.
const TOK = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, '-').replace(/\//g, '_');

function slug() {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  while (s.length < 10) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && s.length < 10) s += A[b % 62];
  return s;
}

function fresh() {  // a new schedule's page left open past midnight: today is its first day again, and marks stay on their dates
  const now = iso(new Date()), n = Math.round((Date.parse(now) - Date.parse(S.start)) / 864e5);
  if (S.slug || making || !n || !app.querySelector('.roll')) return;
  const to = m => Math.abs(n) > 27 ? 0 : n > 0 ? m >> n : m << -n & 0xfffffff;
  [S.start, S.mask, S.no] = [now, to(S.mask), to(S.no)];
  render();
}
// A new schedule gets its link the moment the wheel gives it a name, with no tap.
async function create() {
  if (making) return;
  fresh();
  making = true;
  const s = SEED, sent = [S.name, S.mask, S.no];
  try {
    const r = await api('POST', '', { slug: s, start: S.start, days: S.days, name: normalize(S.name), mask: S.mask, no: S.no, tok: TOK });
    S.slug = s;
    made = true;
    S.mine = { id: r.id, tok: r.tok, row: { name: normalize(sent[0]), mask: sent[1], no: sent[2] } };
    S.maker = r.id;
    keepMine();
    history.replaceState(null, '', '/s/' + s);
    shelve(s, '');
    render();
    listen();
    api('GET', '/' + s).catch(() => {});  // so sw.js keeps a copy of it for offline
    if (sent.some((v, i) => v !== [S.name, S.mask, S.no][i])) changed();  // marked while it was on its way: save that too
  } catch (e) {
    if (e === 409) SEED = slug();  // that address was taken (all but impossible): the retry takes another, and other colours
    oops();
  }
  making = false;
  sync();  // after a failure the button offers to try again
}

async function act(go) {
  const kind = go.dataset.act;
  if (kind === 'create') return create();
  go.disabled = true;
  const sent = [S.name, S.mask, S.no];
  try {
    const r = await api('POST', `/${S.slug}/rows`, { name: normalize(S.name), mask: S.mask, no: S.no, tok: TOK });
    S.mine = { id: r.id, tok: r.tok, row: { name: normalize(sent[0]), mask: sent[1], no: sent[2] } };
    if (sent.some((v, i) => v !== [S.name, S.mask, S.no][i])) S.mine.pend = { name: normalize(S.name), mask: S.mask, no: S.no };  // tapped on the way: load() sends it
    keepMine();
    await load();
  } catch (e) {
    if (e === 404) return load();  // deleted meanwhile: off to a new schedule, as everywhere else
    go.disabled = false;
    oops();
  }
}

// The wheel's names: three letters, never anyone else's here.
const NAMES = ['Max', 'Tom', 'Sam', 'Ben', 'Leo', 'Ava', 'Mia', 'Zoe', 'Eve', 'Amy', 'Ivy', 'Ana', 'Eli', 'Ian',
  'Kai', 'Jay', 'Ray', 'Roy', 'Guy', 'Dan', 'Tim', 'Jim', 'Bob', 'Rob', 'Ted', 'Ned', 'Joe', 'Liz', 'Kim', 'Pam',
  'Meg', 'Sue', 'Ann', 'Abe', 'Gus', 'Hal', 'Sid', 'Rex', 'Rae', 'Lou', 'Lyn', 'Fay', 'May', 'Joy', 'Kit', 'Ada',
  'Ida', 'Uma', 'Ali', 'Gia', 'Lia', 'Nia', 'Tia', 'Bea', 'Dee', 'Jen', 'Ken', 'Len', 'Don', 'Ron', 'Jon', 'Lee',
  'Ari', 'Ash', 'Cal', 'Dax', 'Jax', 'Kay', 'Lex', 'Liv', 'Mae', 'Nat', 'Noa', 'Pat', 'Pia', 'Rio', 'Rod', 'Sal',
  'Sky', 'Tad', 'Val', 'Viv', 'Wes', 'Zac', 'Zed', 'Ace', 'Ira', 'Isa', 'Jed', 'Lev', 'Mel', 'Neo', 'Ren', 'Rue',
  'Sol', 'Tai', 'Vic', 'Abi', 'Ama', 'Aya', 'Bev', 'Cam', 'Deb', 'Dot', 'Eva', 'Flo', 'Gil', 'Ike', 'Jan', 'Kat',
  'Nan', 'Reg', 'Sia', 'Tam', 'Una', 'Zia', 'Ola', 'Oli', 'Teo', 'Ugo', 'Ivo'];
// Each wedge holds the free name whose colour (its letters' average, in OKLab) is nearest the wedge's: nearest pairs first,
// no name twice, so the eight names are the eight nearest the eight colours. With fewer than eight free, wedges share them;
// with none (everyone's here), any name, since no one else can join.
const lab = ([l, c, h]) => [l, c * Math.cos(h * Math.PI / 180), c * Math.sin(h * Math.PI / 180)];
function wheelNames() {
  const free = NAMES.filter(n => !S.rows.some(r => r.name === n)), pairs = [], out = [], used = new Set();
  for (const n of free.length ? free : NAMES) {
    const m = mean(n), k = wedgeOf(n);
    WEDGE.forEach((w, i) => pairs.push([gap(lab(w), m), i, n, i === k]));
  }
  pairs.sort((a, b) => b[3] - a[3] || a[0] - b[0]);  // a name on its own wedge first, so it lands wearing that wedge's colour
  for (const [, i, n] of pairs) if (!out[i] && !used.has(n)) { out[i] = n; used.add(n); }
  for (const [, i, n] of pairs) out[i] ??= n;
  return out;
}
// The wheel is heavy. One tap turns it gently one wedge on (a spring, a touch under critical damping). A second tap within
// 350 ms throws it: friction and drag, dw/dt = -(MU + DRAG w), slow it, and below 120 deg/s the spring eases it onto the next
// wedge ahead. The name follows the wedge under the pointer as it turns, and is kept when the wheel comes to rest. Frames run
// only while it moves.
const STEP = 45, K = 18, C = 7.6, MU = 150, DRAG = .6, THROW = 400;
let th = -22.5, om = 0, goal = th, mode = 'rest', lastTap = 0, t0 = 0, names = [], before = '';  // th: degrees clockwise
const under = () => ((Math.floor(-th / STEP) % 8) + 8) % 8;  // the wedge under the pointer
function turned() {
  app.querySelector('.wheel .spin').style.rotate = th + 'deg';
  const n = names[under()];
  if (n && n !== S.name && document.activeElement !== input) { S.name = input.value = n; showName(); }
}
function landed() {
  if (S.name === before) return;
  changed();
}
function roll(power = 0) {  // power: a throw from a long hold, in double taps' worth
  say(app.querySelector('.roll'), 'Spins a random name');
  const now = performance.now(), dbl = power > 0 || now - lastTap < 350;
  lastTap = dbl ? 0 : now;
  if (mode === 'rest') { names = wheelNames(); before = S.name; }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {  // no motion: it jumps, one wedge or a throw's worth
    th = goal = th + STEP * (dbl ? 3 + (Math.random() * 8 | 0) : 1);
    turned();
    return landed();
  }
  if (dbl) { mode = 'free'; om += THROW * (power || 1); }
  else if (mode !== 'free') { goal = (mode === 'settle' ? goal : th) + STEP; mode = 'settle'; }
  if (!t0) requestAnimationFrame(n => { t0 = n; requestAnimationFrame(frame); });
}
function frame(now) {
  const dt = Math.min((now - t0) / 1000, .05);
  t0 = now;
  if (mode === 'free') {
    om -= (MU + DRAG * om) * dt;
    if (om < 120) { mode = 'settle'; goal = Math.ceil((th + 22.5) / STEP) * STEP - 22.5; }
  }
  if (mode === 'settle') {
    om += (K * (goal - th) - C * om) * dt;
    if (Math.abs(goal - th) < .05 && Math.abs(om) < 2) { th = goal; om = 0; mode = 'rest'; }
  }
  th += om * dt;
  turned();
  if (mode !== 'rest') return requestAnimationFrame(frame);
  t0 = 0;
  landed();
}

// Holding the wheel winds it: it wiggles back and forth a little, more the longer it's held. Let go after a long hold (600 ms) and
// it is thrown, harder the longer the hold (up to three double taps' worth); a shorter press is a tap as before. Dragged off it,
// the wiggle stops and nothing changes.
const LONG = 600;
let hold = null, wheelSkip = false;
app.addEventListener('pointerdown', e => {
  wheelSkip = false;
  if (e.button || mode !== 'rest' || !e.target.closest('.roll')) return;
  hold = { t: performance.now(), id: e.pointerId };
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) requestAnimationFrame(wiggle);
});
function wiggle(now) {
  if (!hold) return;
  const t = Math.max(0, now - hold.t) / 1000;
  app.querySelector('.wheel .spin').style.rotate = th + Math.min(9, 3 + 4 * t) * Math.sin(t * 6 * Math.PI) + 'deg';
  requestAnimationFrame(wiggle);
}
function unwind(e, letGo) {  // a hold ends: let go (a tap, or a throw after a long hold) or dragged off (nothing)
  if (!hold || e.pointerId !== hold.id) return;
  const held = performance.now() - hold.t;
  hold = null;
  app.querySelector('.wheel .spin').style.rotate = th + 'deg';
  if (!letGo || held >= LONG) wheelSkip = true;  // the click that may follow is not a tap
  if (letGo && held >= LONG) roll(Math.min(3, 1 + (held - LONG) / 800));
}
addEventListener('pointerup', e => unwind(e, true));
addEventListener('pointercancel', e => unwind(e, false));
addEventListener('pointermove', e => {
  if (!hold || e.pointerId !== hold.id) return;
  const r = app.querySelector('.roll').getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) unwind(e, false);
});

// Move one of my days a step round: tentative -> yes -> no -> tentative.
function step(c) {
  const i = +c.dataset.i, b = 1 << i, to = NEXT[day(S.mask, S.no, i)];
  S.mask = to === 'yes' ? S.mask | b : S.mask & ~b;
  S.no = to === 'no' ? S.no | b : S.no & ~b;
  c.classList.toggle('yes', to === 'yes');
  c.classList.toggle('no', to === 'no');
  c.setAttribute('aria-pressed', ARIA[to]);
  c.classList.remove('pop'), c.offsetWidth, c.classList.add('pop');  // restarts the mark's flash (the reflow between counts)
  if (!to) flash(c);
  else if (saying()) flash(c, text(to === 'yes' ? 'FREE' : 'NOT FREE'));
  buzz(8);
  changed();
}

// Back to tentative: the word shows for a moment above the day, then the day is blank. To yes or no, FREE or NOT FREE does
// the same, unless descriptions are off.
function flash(c, w = TT) {
  app.querySelectorAll('.tt').forEach(e => e.remove());
  c.insertAdjacentHTML('beforeend', `<span class="tt" aria-hidden="true">${w}</span>`);
  const t = c.lastChild, r = t.getBoundingClientRect(), b = app.getBoundingClientRect();
  t.style.marginLeft = Math.max(0, b.left - r.left) - Math.max(0, r.right - b.right) + 'px';  // keep it inside the page at the edges
  t.addEventListener('animationend', () => t.remove());
}

// A description: what a control does, flashed on TENTATIVE's ink pill over it (under it, near the top of the screen) as it is
// used. The shelf's settings turn them off on this device (localStorage `ftm-say`); TENTATIVE and the candle's setting always show.
const SAY = 'ftm-say', saying = () => disk(l => l.getItem(SAY)) !== 'off';
function say(el, words, always) {
  if (!el?.isConnected || !always && !saying()) return;
  const r = el.getBoundingClientRect();
  if (!r.width && !r.height) return;  // hidden
  document.querySelectorAll('.say').forEach(e => e.remove());
  document.body.insertAdjacentHTML('beforeend', `<span class="tt say" aria-hidden="true">${text(words)}</span>`);
  const t = document.body.lastChild, w = t.offsetWidth, h = t.offsetHeight, up = r.top - h - 6;
  t.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2)) + 'px';
  t.style.top = (up < 6 ? r.bottom + 6 : up) + 'px';
  t.addEventListener('animationend', () => t.remove());
}
const DAY_NAME = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Swipe, trackpad, arrow keys or a dot: one week at a time, from the first week to the schedule's last.
// The week beside comes in next to this one, like pages side by side, from a copy of the grid laid over it. Nothing fades.
const grid = () => app.querySelector('.grid:not(.ghost)'), shift = (el, x) => el?.style.setProperty('--dx', x + 'px');
let ghost = null, W = 0, landing = 0, refocus = null;
const span = g => {  // from one week to the next: seven columns and a gap
  const h = g.querySelectorAll(`.h[data-w="${S.week}"]`);
  return h[6].getBoundingClientRect().right - h[0].getBoundingClientRect().left + parseFloat(getComputedStyle(g).columnGap);
};
function peek(w) {  // week w drawn beside the one in view; no copy when there is no such week
  const g = grid();
  if (ghost?.isConnected && ghost.dataset.w == w) return;
  ghost?.remove();
  ghost = null;
  if (!(w >= 0 && w < S.days / 7)) return;
  ghost = g.cloneNode(true);
  ghost.className = 'grid ghost drag p' + w;
  ghost.dataset.w = w;
  ghost.inert = true;
  ghost.setAttribute('aria-hidden', 'true');
  Object.assign(ghost.style, { left: g.offsetLeft + 'px', top: g.offsetTop + 'px', width: g.offsetWidth + 'px' });
  g.after(ghost);
}
function move(x) {  // the week in view at x, the copy one week to its side
  shift(grid(), x);
  shift(ghost, x + Math.sign(ghost?.dataset.w - S.week) * W);
}
function land() {  // the slide is over: the grid itself shows the new week where the copy was
  clearTimeout(landing);
  landing = 0;
  ghost?.remove();
  ghost = null;
  const g = grid();
  if (!g) return;
  g.className = 'grid drag p' + S.week;
  shift(g, 0);
  void g.offsetWidth;
  g.classList.remove('drag');
  refocus?.focus();
  refocus = null;
}
function setWeek(w) {
  if (landing) land();
  const g = grid(), f = document.activeElement?.closest?.('.c.ed'), was = S.week;
  if (!g || app.querySelector('.shelf')) return;
  w = Math.max(0, Math.min(w, S.days / 7 - 1));
  if (w === was) move(0);  // no week that way, or not far enough: back into place
  else {
    if (!(ghost?.isConnected && ghost.dataset.w == w)) {  // not dragged here: lay the week beside first
      W = span(g);
      peek(w);
      move(0);
      void ghost.offsetWidth;
      ghost.classList.remove('drag');
    }
    S.week = w;
    shift(g, Math.sign(was - w) * W);
    shift(ghost, 0);
    if (f) refocus = app.querySelector(`.c.ed[data-i="${+f.dataset.i + 7 * (w - was)}"]`);
    sync();
    say(app.querySelector('.dots'), 'Moves to week ' + (w + 1));
  }
  landing = setTimeout(land, 240);  // one-shot, just past the slide
}

// A sideways swipe anywhere, your own days included, drags the weeks and changes week; a tap on one of your days moves it a step.
let press = null, drag = false, wx = 0, wlast = -1e9, wdone = false, holdT = 0;
app.addEventListener('contextmenu', e => {  // a hold is ours, not the system's menu; on the candle it opens the firecracker
  if (e.target.closest('.c, .roll, .ttl, .shelf .it')) e.preventDefault();
  if (e.target.closest('.ttl .tx, .ttl .pen') && S.slug && S.title.trim() && document.activeElement !== tinput) {
    clearTimeout(titleHold);
    titleHeld = true;
    return titleOpts();
  }
  if (!e.target.closest('button.fuse')) return;
  e.preventDefault();
  if (fuseDown) fuseHeld = true;
  openBoom();
});
app.addEventListener('pointerdown', e => {
  if (!e.isPrimary) return;  // a second finger: no tap, no swipe, no hold of its own
  xDown = !!e.target.closest('.x');  // the x stays while my name loses focus to it
  if (e.button || e.target.closest('button:not(.c), .shelf')) return press = null;
  const c = e.target.closest('.c.ed'), sliding = !!landing;
  if (sliding) land();  // a slide still running ends now; a tap during it marks nothing, the days moved under it
  if (c) {
    e.preventDefault();
    tapped = c;  // the click that follows belongs to this press; a key press clears it, so keyboard clicks still count
  }
  press = [e.clientX, e.clientY, sliding ? null : c];
  drag = false;
  clearTimeout(holdT);
  // Holding one of my squares, once there's a name: the whole name shows selected, and lifting the finger opens the keyboard.
  if (c && !sliding && (!input.disabled || c.dataset.i % 7 === 0)) holdT = setTimeout(() => { holding = true; buzz(12); showName(); say(c, S.name ? 'Edits your name' : 'Types your name'); }, 450);
});
addEventListener('pointermove', e => {
  const g = grid();
  if (!press || !g || !e.isPrimary) return;
  const dx = e.clientX - press[0], dy = e.clientY - press[1];
  if (Math.hypot(dx, dy) > 10) clearTimeout(holdT);
  if (holding) return;
  if (!drag) {
    if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy)) return;
    drag = true;
    W = span(g);
    g.classList.add('drag');
  }
  peek(S.week + (dx < 0 ? 1 : -1));
  move(ghost ? dx : dx / 4);  // no week that way: it gives a little, then stops
});
const letGo = () => {  // ends a drag; true if there was one
  const was = drag;
  drag = false;
  if (was) [grid(), ghost].forEach(el => el?.classList.remove('drag'));
  return was;
};
addEventListener('pointerup', e => {
  if (!press || !e.isPrimary) return;
  const [x, y, c] = press, dx = e.clientX - x, dy = e.clientY - y, dragged = letGo();
  press = null;
  clearTimeout(holdT);
  if (holding) {  // inside the lift, so a phone opens its keyboard
    holding = false;
    input.disabled = false;
    input.style.top = c.offsetTop + 'px';  // where the system scrolls to keep it in view
    input.focus({ preventScroll: true });
    input.setSelectionRange(0, input.value.length);
    return showName();
  }
  if (c && document.activeElement === input) input.blur();  // a tap on a day ends the editing
  if (Math.abs(dx) > 30 && Math.abs(dx) > 1.5 * Math.abs(dy)) setWeek(S.week + (dx < 0 ? 1 : -1));
  else if (dragged) setWeek(S.week);
  else if (c && Math.hypot(dx, dy) < 12) step(c);
});
addEventListener('pointercancel', e => {
  if (!e.isPrimary) return;
  press = null;
  clearTimeout(holdT);
  if (holding) { holding = false; showName(); }
  if (letGo()) setWeek(S.week);
});
app.addEventListener('wheel', e => {  // a trackpad's sideways swipe
  if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
  e.preventDefault();  // or the browser takes it as back/forward
  if (e.timeStamp - wlast > 250) [wx, wdone] = [0, false];  // a new gesture moves one week, however long it runs
  wlast = e.timeStamp;
  if (!wdone && Math.abs(wx += e.deltaX) > 50) { wdone = true; setWeek(S.week + Math.sign(wx)); }
}, { passive: false });

addEventListener('keydown', e => {
  tapped = null;
  eat = false;  // a key's click is never part of a tap
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && e.target !== input && e.target !== tinput) setWeek(S.week + (e.key === 'ArrowRight' ? 1 : -1));
  if (e.key === 'Escape' && document.activeElement === sinput) sinput.blur();  // a shelf title first, then the shelf
  else if (e.key === 'Escape') closeBoom(), app.querySelector('.shelf .shut')?.click(), tmode === 'opts' && swap(tback);
  wheelSkip = false;  // a key's click on the wheel is always a tap
});
app.addEventListener('click', e => {  // a tap on the title tucks it into the quill
  if (!e.target.closest('.ttl .tx') || document.activeElement === tinput) return;
  if (titleHeld) titleHeld = false;
  else say(e.target.closest('.ttl .tx'), 'Hides the title in the quill'), swap('tuck');
});
app.addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b === tapped) {
    tapped = null;
  } else if (b.matches('.c.ed')) {  // keyboard; pointers are handled above
    step(b);
  } else if (b.dataset.week) {
    setWeek(+b.dataset.week);
  } else if (b.matches('.roll')) {
    if (wheelSkip) wheelSkip = false;
    else roll();
  } else if (b.matches('.fuse')) {
    if (fuseHeld) fuseHeld = false;  // the hold opened the firecracker; the lift is not a tap
    else lightFuse();
  } else if (b.matches('.kept')) {
    openShelf();
    say(app.querySelector('.shelf .top'), 'Lists your schedules on this device');
  } else if (b.matches('.order')) {  // the other order, kept on this device
    const byNew = disk(l => l.getItem(SORT)) !== 'new', set = !b.closest('.shelf').querySelector('.set').hidden;
    keep(SORT, byNew ? 'new' : 'used');
    b.closest('.shelf').remove();
    openShelf(set);
    app.querySelector('.shelf .order').focus({ preventScroll: true });
    say(app.querySelector('.shelf .order'), byNew ? 'Sorts newest first' : 'Sorts by last used');
  } else if (b.matches('.gear')) {  // settings, under the top row
    const set = b.closest('.shelf').querySelector('.set'), open = set.hidden;
    set.hidden = !open;
    b.setAttribute('aria-pressed', open);
    if (open) say(b, 'Shows settings');
  } else if (b.matches('.sayt')) {  // descriptions on or off, on this device; this one says so either way
    const on = !saying();
    keep(SAY, on ? 'on' : 'off');
    b.setAttribute('aria-pressed', on);
    b.innerHTML = SAYS(on);
    say(b, on ? 'Turns descriptions on' : 'Turns descriptions off', true);
  } else if (b.matches('.wday')) {
    const w = workDays(), g = +b.dataset.g, on = !w.has(g);
    on ? w.add(g) : w.delete(g);
    keep(WORK, [...w]);
    b.setAttribute('aria-pressed', on);
    markWork();
    say(b, (on ? 'Marks ' : 'Unmarks ') + DAY_NAME[g] + 's as work days');
  } else if (b.matches('.shut')) {
    b.closest('.shelf').remove();
    behind(false);
    app.querySelector('.kept')?.focus({ preventScroll: true });
  } else if (b.matches('.tell')) {  // a schedule's link from the shelf; the words only if the copy worked
    const a = b.previousElementSibling, s = b.dataset.s;
    if (!await copy(s === S.slug ? here() : home + '/s/' + s)) return;
    clearTimeout(a.t);
    a.was ??= a.innerHTML;
    a.innerHTML = '<i></i>' + text('Copied to Clipboard', ch => ok(...letterLch(ch)));
    a.t = setTimeout(() => { a.innerHTML = a.was; a.was = null; }, 1300);
  } else if (b.matches('.pen')) {
    if (titleHeld) titleHeld = false;  // the hold brought the icons out; the lift is not a tap
    else if (tmode === 'tuck' && S.title.trim()) say(b, 'Shows the title'), swap('title');  // the title comes back out of the quill
    else {  // write: inside the tap, so a phone opens its keyboard
      say(b, 'Writes a title');
      clearTimeout(swapT);
      [tmode, tnext] = ['title', ''];
      tinput.focus({ preventScroll: true });
      tinput.setSelectionRange(1e3, 1e3);
      showTitle();  // a window without focus gets no focus event
    }
  } else if (b.matches('.tdel')) {  // the title goes, and the quill is back
    say(b, 'Deletes the title');
    [S.title, tinput.value, tmode] = ['', '', 'title'];
    showTitle();
    clearTimeout(titleT);
    saveTitle();
  } else if (b.matches('.alias')) {  // said once it worked: a name already taken only shakes
    const on = !S.alias;
    setAlias(on).then(() => !!S.alias === on && say(app.querySelector('.alias') || app.querySelector('.ttl'),
      on ? 'Makes the title the link' : 'Makes the code the link'));
  } else if (b.matches('.cracker')) {
    if (!b.nextElementSibling) say(b, 'Confirm deletes it for everyone');
    if (!b.nextElementSibling) b.insertAdjacentHTML('afterend', `<button class="sure" aria-label="Confirm">${text('Confirm')}</button>`), b.nextElementSibling.focus();
  } else if (b.matches('.sure')) {
    blowUp(b.previousElementSibling);
  } else if (b.matches('.anew')) {  // a new schedule, once mine is saved
    if (making) return;
    if (timer) { clearTimeout(timer); await saveMine(); }
    await sendFuse();
    location.href = '/';
  } else if (b.matches('.go')) {
    say(b, b.dataset.act === 'create' ? 'Tries making it again' : 'Joins with your name and days');
    act(b);
  } else if (b.matches('.link')) {
    b.blow?.(e.clientX, e.clientY);  // inside the click, so every browser lets it copy
  } else if (b.matches('.x')) {
    say(b, 'Takes you off this schedule');
    xDown = false;
    try { await api('DELETE', `/${S.slug}/rows/${S.mine.id}`, null, S.mine.tok); } catch (e) { if (e !== 404) return; }  // kept till it's gone
    forget();
    [S.name, S.mask, S.no, input.value] = ['', 0, 0, ''];
    load();
  }
});
// Coming back to the page (or the app, which shows this live site) is an event, never a timer: if a new version has gone
// live since it loaded, it reloads, unless something of yours is unsaved; otherwise others' rows refresh.
let commit;  // undefined until the first /health answers; null if it failed (opened offline, say)
const live = async () => SITE ? null : fetch('/health').then(r => r.json()).then(h => h.commit, () => null);
live().then(c => commit = c);  // the iPhone app's page is its own: it changes with the app
// While a schedule shows, anyone else's change to it (a day, a name, the title, the candle) reloads it at once: the server says
// "changed" on an open event stream (`live` in server/src/main.rs), nothing polls. Hidden, the stream closes, and coming back
// loads it anyway. Dropped while open (a deploy), it opens once more at once and loads what changed meanwhile; refused or
// offline, it waits for the connection to come back or for the page to show again. Under a finger (a day being tapped, the
// weeks being swiped), the reload waits for the finger to lift.
let feed = null, stale = false;
function listen(back = false) {
  feed?.close();
  feed = null;
  // Framed, it is the QA page (test/qa.html; the app itself is never framed), whose headless run's clock stops while a request is open.
  if (!S.slug || document.hidden || !self.EventSource || self !== top) return;
  const f = feed = new EventSource(`${SITE}/api/schedules/${S.slug}/live/${ME}`);
  f.onopen = () => { f.up = true; if (back) look(); };
  f.onmessage = look;
  f.onerror = () => { f.close(); if (feed === f) feed = null, f.up && listen(true); };
}
const look = () => press ? stale = true : load();
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => !press && stale && (stale = false, load()));
addEventListener('online', () => !feed && listen(true));
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) {  // leaving: whatever is waiting goes now (keepalive)
    feed?.close();
    feed = null;
    sendFuse();
    if (timer || S.mine?.pend) clearTimeout(timer), saveMine();
    return;
  }
  const c = await live();
  await saveQ;
  // A new version: reload, by the code (a name-address may have changed meanwhile). A page that never learned its own version reloads too.
  if (c && commit !== undefined && c !== commit && !timer && !making && (S.mine || !(S.mask || S.no)))
    return S.slug ? location.replace('/s/' + S.slug) : location.reload();
  commit ||= c;
  if (S.slug) load();
  else fresh();
});

async function palette() {
  const sw = async c => `<div class="sw" style="background:#${await charColor(c)}">${text(c)}</div>`;
  const names = ['A', 'Jo', 'Amy', 'Levi', 'Mary', 'Kayla', 'Andrew', 'Natalie', 'Isabella', 'Christopher', 'José', 'x_99', 'Д', 'あ', 'Ω'];
  let h = '';
  for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') h += await sw(c);
  h += '</div><div class="pal">';
  for (const c of SUBS) h += await sw(c);
  h += '</div><div class="pal">';
  for (const n of names) h += `<div class="smp">${await icon(n)}${text(n)}</div>`;
  app.innerHTML = `<div class="pal">${h}</div>`;
}

if (!SITE) navigator.serviceWorker?.register('/sw.js').catch(() => {});  // offline: sw.js
navigator.serviceWorker?.addEventListener('controllerchange', () => S.slug && api('GET', '/' + S.slug).catch(() => {}));  // a first visit read it before the worker was there to keep it
sendKept();
const path = location.pathname;
if (path === '/palette') palette();
else if (path.startsWith('/s/')) {
  if (first?.slug || first === 404 || /^[A-Za-z0-9]{10}$/.test(AT)) S.slug = SEED, load();
  else for (const ev of ['online', 'visibilitychange']) addEventListener(ev, () => !document.hidden && location.reload());  // try again then
}
else render();
