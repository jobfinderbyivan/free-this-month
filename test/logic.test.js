// The page's pure logic (site/logic.js). Run: node test/logic.test.js (npm test runs it with the others)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { prng, paint, GREEN, RED, slots, day, NEXT, iso, best, weeksShown } from '../site/logic.js';

// A schedule's colours come from its address, so everyone who opens a link sees what its maker saw. Frozen, as icon.js's tables
// are: if this vector changes, every schedule ever made changes colour.
assert.deepEqual(paint('AbCdE12345').THEME, { bg: '#291c0c', line: '#4b3b2a', dim: '#866a4a', mute: '#ceb292', ink: '#efe1d1',
  wk0: '#6cb5fd', yes: '#68e371', no: '#f84c45', we: '#65c3ff' });
const apart = (a, b) => Math.abs((a - b + 540) % 360 - 180);
for (let i = 0; i < 500; i++) {  // the open days' hue keeps clear of yes's green and no's red, whatever the address
  const { O } = paint('seed' + i);
  assert.ok(apart(O, GREEN) >= 50 && apart(O, RED) >= 50, 'seed' + i);
}
{
  const a = prng('x'), b = prng('x'), xs = Array.from({ length: 1000 }, a);
  assert.deepEqual(Array.from({ length: 1000 }, b), xs);  // the same numbers from the same seed
  assert.ok(xs.every(x => x >= 0 && x < 1));
}

// A name's letters across the seven squares: one each, shared when over seven, spaces at a square's edge dropped.
assert.deepEqual(slots('Max'), ['M', 'a', 'x', '', '', '', '']);
assert.deepEqual(slots('Christopher Robin'), ['Chr', 'ist', 'oph', 'er', 'Rob', 'in', '']);
assert.deepEqual(slots(''), ['', '', '', '', '', '', '']);
assert.deepEqual(slots(null), ['', '', '', '', '', '', '']);

// A tap moves a day tentative -> yes -> no -> tentative.
assert.equal(day(0b10, 0, 1), 'yes');
assert.equal(day(0, 0b10, 1), 'no');
assert.equal(day(0, 0, 1), '');
assert.deepEqual([NEXT[''], NEXT.yes, NEXT.no], ['yes', 'no', '']);
assert.equal(day(1 << 27, 0, 27), 'yes');  // the 28th day, the last bit used

// Dates are the device's own day, not UTC's.
assert.equal(iso(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
assert.equal(iso(new Date(2026, 11, 31, 0, 0)), '2026-12-31');

// The best days: the most yes, then the fewest no; none while there is no yes.
assert.deepEqual(best([0, 0, 0], [1, 0, 2]), [false, false, false]);
assert.deepEqual(best([2, 2, 1], [1, 0, 0]), [false, true, false]);
assert.deepEqual(best([2, 2, 1], [0, 0, 0]), [true, true, false]);

// Week dots: as far as the last marked week, at least the one in view.
assert.equal(weeksShown(0, 0), 1);
assert.equal(weeksShown(0, 2), 3);
assert.equal(weeksShown(1 << 6, 0), 1);
assert.equal(weeksShown(1 << 7, 0), 2);
assert.equal(weeksShown(1 << 27, 0), 4);

// The Android app's one-time move from Railway's address (site/report.js): everything a phone keeps, once, never over what is there.
{
  const code = readFileSync(new URL('../site/report.js', import.meta.url), 'utf8');
  const visit = (url, saved, app = true) => {
    const store = Object.defineProperties({ ...saved }, { getItem: { value: k => store[k] ?? null }, setItem: { value: (k, v) => { store[k] = v; } } });
    const u = new URL(url), out = { store, to: null, shown: url, offline: null };
    const self = { ...(app && { __TAURI__: {} }), localStorage: store, addEventListener() {}, navigator: { serviceWorker: { register: async f => { out.offline = f; } } }, history: { replaceState: (a, b, p) => { out.shown = p; } },
      location: { protocol: u.protocol, hostname: u.hostname, origin: u.origin, pathname: u.pathname, hash: u.hash, replace: x => { out.to = x; } } };
    self.self = self;
    runInNewContext(code, self);
    return Object.assign(out, { leaving: self.LEAVING });
  };
  const OLD = 'https://whenrufree-production.up.railway.app/s/AbCdE12345', NEW = 'https://freethismonth.windthorndevelopment.com/s/AbCdE12345';
  const phone = { 'ftm:AbCdE12345': '{"id":1,"tok":"t","pend":{"name":"Zo\u00eb #1%"}}', 'ftm-shelf': '[["AbCdE12345","Caf\u00e9 & \ud83c\udf89",1]]', 'wruf:Old1234567': '{"tok":"o"}', other: 'x' };
  const left = visit(OLD, phone), { other, ...ours } = phone;
  assert.ok(left.leaving && left.to.startsWith(NEW + '#ftm=') && left.store['ftm-shelf'] === phone['ftm-shelf']);  // and nothing is removed there
  assert.equal(left.offline, '/sw.js');  // or a new phone's app would not open offline
  const came = visit(left.to, {});
  assert.deepEqual({ ...came.store }, { ...ours, 'ftm-moved': '1' });
  assert.equal(came.shown, '/s/AbCdE12345');  // the keys are out of the address at once
  const later = { 'ftm:AbCdE12345': 'newer', 'ftm-moved': '1' };  // every later opening: what the phone did since stands, what it dropped stays dropped
  assert.deepEqual({ ...visit(left.to, later).store }, later);
  assert.deepEqual({ ...visit(left.to, {}, false).store }, {});  // a browser takes nothing from a link, and is never moved
  assert.equal(visit(OLD, phone, false).to, null);
  const early = visit(NEW, {});  // the app from 0.2.10 on starts at the new address: before the move it goes to fetch it, after it never leaves
  assert.ok(early.leaving && early.to === OLD);
  assert.equal(visit(NEW, { 'ftm-moved': '1' }).to, null);
  assert.equal(visit(NEW, {}, false).to, null);
}

console.log('logic ok');
