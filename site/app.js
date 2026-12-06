import { segments, stops, clean, normalize, charColor, SUBS } from './icon.js';
import { text } from './glyphs.js';

const app = document.getElementById('app');
const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const fmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const ICON = {
  share: '<path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 12v6.5A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V12"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M7 7l10 10M17 7 7 17"/>',
  one: '<rect x="3" y="9" width="18" height="6" rx="3" fill="currentColor" stroke="none"/>',
  two: '<rect x="1" y="9" width="10" height="6" rx="3" fill="currentColor" stroke="none"/><rect x="13" y="9" width="10" height="6" rx="3" fill="currentColor" stroke="none"/>',
};
const svg = k => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
const CK = '<svg class="ck" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4 8-9"/></svg>';
const iso = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n, i) => String(n).padStart(i ? 2 : 4, '0')).join('-');

// One person per device per schedule: `mine` is {id, tok} from localStorage; name/mask are my row, saved or not.
const S = { slug: null, start: iso(new Date()), days: 14, rows: [], mine: null, name: '', mask: 0, touched: false, week: 0 };
const store = () => 'wruf:' + S.slug;
let cols = [], timer = null, paint = null, tapped = null, seq = 0;

async function api(method, path, body, tok) {
  const r = await fetch('/api/schedules' + path, { method, body: body && JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...(tok && { 'Edit-Token': tok }) } });
  if (!r.ok) throw r.status;
  return r.json();
}

async function icon(name) {
  const segs = await segments(name);
  if (!segs.length) return '<span class="ic"></span>';
  const k = segs.length, g = stops(segs).map(([a, h]) => `#${h} ${+a.toFixed(2)}deg`).join();
  let d = '';
  for (let j = 0; k > 1 && j < k; j++) d += `M0 0L${+(Math.sin(j * 2 * Math.PI / k) * 1.2).toFixed(3)} ${+(-Math.cos(j * 2 * Math.PI / k) * 1.2).toFixed(3)}`;
  return `<span class="ic" style="background:conic-gradient(${g})">${d ? `<svg viewBox="-1 -1 2 2"><path d="${d}" stroke="#fff" stroke-width=".05"/></svg>` : ''}</span>`;
}

// The name field: a real input kept invisible, with the typed name drawn over it in the app's own letters.
const nameEl = document.createElement('label');
nameEl.className = 'name';
nameEl.innerHTML = '<input maxlength="80" autocomplete="off" autocorrect="off" autocapitalize="words" spellcheck="false" enterkeyhint="done" aria-label="Name"><span class="shown"></span>';
const input = nameEl.querySelector('input');
input.addEventListener('input', e => {
  if (!e.isComposing && clean(input.value) !== input.value) input.value = clean(input.value);
  S.name = input.value;
  showName();
  changed();
});
input.addEventListener('compositionend', () => input.dispatchEvent(new Event('input')));
input.addEventListener('keydown', e => e.key === 'Enter' && input.blur());
// shortcut: the drawn caret always sits at the end, so the real one is pinned there too (no mid-name editing).
for (const ev of ['keyup', 'pointerup', 'focus', 'select']) input.addEventListener(ev, () => input.setSelectionRange(1e3, 1e3));

async function showName() {
  const caret = '<i class="caret"></i>';
  nameEl.querySelector('.shown').innerHTML = S.name ? text(S.name) + caret : caret + `<span class="ph">${text('NAME')}</span>`;
  const n = ++seq, html = await icon(S.name), slot = app.querySelector('.me .ic');
  if (n === seq && slot) slot.outerHTML = html;
}

async function load() {
  const d = await api('GET', '/' + S.slug).catch(e => e);
  if (d === 404) return location.replace('/');
  if (typeof d !== 'object') return;
  S.start = d.start;
  S.days = d.days;
  S.mine = JSON.parse(localStorage.getItem(store()) || 'null');
  const me = S.mine && d.rows.find(r => r.id === S.mine.id);
  if (S.mine && !me) forget();
  S.rows = d.rows.filter(r => r !== me);
  if (me) [S.name, S.mask, S.touched, input.value] = [me.name, me.mask, true, me.name];
  render();
}

function forget() {
  localStorage.removeItem(store());
  S.mine = null;
}

async function render() {
  const n = S.days;
  cols = Array.from({ length: n }, (_, i) => {
    const [y, m, dd] = S.start.split('-').map(Number), d = new Date(y, m - 1, dd + i);
    return { i, w: i / 7 | 0, we: d.getDay() % 6 === 0, wd: DAYS[d.getDay()], dn: d.getDate(), label: fmt.format(d) };
  });
  const cells = (mask, ed) => cols.map(c => {
    const on = mask >> c.i & 1, cls = `c${c.we ? ' we' : ''}${on ? ' on' : ''}${ed ? ' ed' : ''}`;
    return ed ? `<button class="${cls}" data-i="${c.i}" data-w="${c.w}" aria-pressed="${!!on}" aria-label="${c.label}">${CK}</button>`
      : `<div class="${cls}" data-w="${c.w}" role="checkbox" aria-readonly="true" aria-checked="${!!on}" aria-label="${c.label}">${CK}</div>`;
  }).join('');
  const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');  // the server allows none of " <, but still
  let h = '<div class="who hd"></div>' + cols.map(c => `<div class="h" data-w="${c.w}">${text(c.wd)}${text(String(c.dn))}</div>`).join('');
  if (S.rows.length) h += '<div class="who hd"></div>' + cols.map(c => `<div class="s" data-i="${c.i}" data-w="${c.w}"><i></i></div>`).join('');
  for (const r of S.rows) h += `<div class="who" role="heading" aria-level="2" aria-label="${esc(r.name)}">${await icon(r.name)}${text(r.name)}</div>` + cells(r.mask, false);
  h += `<div class="who me">${await icon(S.name)}<span class="slot"></span>${S.mine ? `<button class="x" aria-label="Remove">${svg('x')}</button>` : ''}</div>`;
  h += cells(S.mask, true);
  const len = S.slug ? '' : '<div class="len">' + [7, 14].map(v => `<button data-len="${v}" aria-pressed="${S.days === v}" aria-label="${v} days">${svg(v === 7 ? 'one' : 'two')}</button>`).join('') + '</div>';
  app.innerHTML = len + `<div class="grid p${S.week}" style="--n:${n}">${h}</div>` +
    `<div class="dots"${n === 14 ? '' : ' hidden'}>${[0, 1].map(w => `<button data-week="${w}" aria-label="Week ${w + 1}"></button>`).join('')}</div>` +
    '<button class="go" hidden></button>';
  app.querySelector('.slot').replaceWith(nameEl);
  showName();
  sync();
}

// Everything that follows from the current state without rebuilding the page.
function sync() {
  app.querySelector('.me').classList.toggle('hide', !S.touched);
  app.querySelectorAll('.dots button').forEach(b => b.classList.toggle('on', +b.dataset.week === S.week));
  const count = cols.map(c => S.rows.filter(r => r.mask >> c.i & 1).length + (S.mask >> c.i & 1));
  const top = Math.max(...count), total = S.rows.length + 1;
  app.querySelectorAll('.s').forEach(s => {
    const k = count[s.dataset.i];
    s.style.setProperty('--f', k / total);
    s.classList.toggle('best', k > 0 && k === top);
  });
  const go = app.querySelector('.go'), ready = normalize(S.name) && S.mask;
  go.dataset.act = S.mine ? 'share' : ready ? (S.slug ? 'save' : 'create') : '';
  go.hidden = !go.dataset.act;
  go.innerHTML = svg(go.dataset.act === 'save' ? 'check' : 'share');
  go.setAttribute('aria-label', go.dataset.act);
}

function changed() {
  S.touched = true;
  sync();
  if (S.mine) {
    clearTimeout(timer);
    timer = setTimeout(saveMine, 600);
  }
}

async function saveMine() {
  timer = null;
  const name = normalize(S.name);
  if (!name) return;
  try {
    await api('PUT', `/${S.slug}/rows/${S.mine.id}`, { name, mask: S.mask }, S.mine.tok);
  } catch (e) {
    if (e === 403 || e === 404) { forget(); load(); } else oops();
  }
}

function oops() {
  const go = app.querySelector('.go');
  go.classList.remove('err');
  void go.offsetWidth;
  go.classList.add('err');
}

// Phones get the share sheet; computers get the link copied, and the button shows a tick.
function share(url) {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) return navigator.share({ url }).catch(() => {});
  navigator.clipboard?.writeText(url).then(() => {
    const go = app.querySelector('.go');
    go.innerHTML = svg('check');
    setTimeout(sync, 1200);
  }, () => {});
}

function slug() {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  while (s.length < 10) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && s.length < 10) s += A[b % 62];
  return s;
}

async function act(go) {
  const kind = go.dataset.act;
  if (kind === 'share') return share(location.href);
  go.disabled = true;
  try {
    let r;
    if (kind === 'create') {
      const s = slug(), req = api('POST', '', { slug: s, start: S.start, days: S.days, name: normalize(S.name), mask: S.mask });
      share(location.origin + '/s/' + s);  // inside the tap, before any await, or browsers refuse
      r = await req;
      S.slug = s;
      history.replaceState(null, '', '/s/' + s);
    } else {
      r = await api('POST', `/${S.slug}/rows`, { name: normalize(S.name), mask: S.mask });
    }
    S.mine = { id: r.id, tok: r.tok };
    localStorage.setItem(store(), JSON.stringify(S.mine));
    await load();
  } catch {
    go.disabled = false;
    oops();
  }
}

function flip(c) {
  const i = +c.dataset.i;
  if (!!(S.mask >> i & 1) === paint) return;
  S.mask ^= 1 << i;
  c.classList.toggle('on', paint);
  c.setAttribute('aria-pressed', paint);
  navigator.vibrate?.(8);
  S.touched = true;
  sync();
}

// Tap a day to flip it; drag across days to paint them all the same way.
app.addEventListener('pointerdown', e => {
  const c = e.target.closest('.c.ed');
  if (!c || e.button) return;
  e.preventDefault();
  paint = !(S.mask >> c.dataset.i & 1);
  flip(c);
  tapped = c;
});
addEventListener('keydown', () => tapped = null);
addEventListener('pointermove', e => {
  const c = paint !== null && document.elementFromPoint(e.clientX, e.clientY)?.closest('.c.ed');
  if (c) flip(c);
});
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => {
  if (paint === null) return;
  paint = null;
  changed();
});
app.addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b === tapped) {
    tapped = null;
  } else if (b.matches('.c.ed')) {  // keyboard; pointers are handled above
    paint = !(S.mask >> b.dataset.i & 1);
    flip(b);
    paint = null;
    changed();
  } else if (b.dataset.len) {
    S.days = +b.dataset.len;
    S.mask &= (1 << S.days) - 1;
    S.week = 0;
    render();
  } else if (b.dataset.week) {
    S.week = +b.dataset.week;
    app.querySelector('.grid').className = 'grid p' + S.week;
    sync();
  } else if (b.matches('.go')) {
    act(b);
  } else if (b.matches('.x')) {
    await api('DELETE', `/${S.slug}/rows/${S.mine.id}`, null, S.mine.tok).catch(() => {});
    forget();
    [S.name, S.mask, S.touched, input.value] = ['', 0, false, ''];
    load();
  }
});
// Others' rows refresh when you come back to the page: an event, never a timer.
document.addEventListener('visibilitychange', () => !document.hidden && S.slug && !timer && load());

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

const path = location.pathname;
if (path === '/palette') palette();
else if (path.startsWith('/s/')) { S.slug = path.slice(3); load(); }
else render();
