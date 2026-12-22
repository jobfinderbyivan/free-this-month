// The page's pure logic: no page, storage or network in here, so node can test it (test/logic.test.js). app.js uses it.
import { hex, normalize } from './icon.js';

export const hash = s => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };  // FNV-1a
export const prng = s => {  // mulberry32: the same numbers from the same seed, in every browser
  let a = hash(s);
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
};
export const GREEN = 145, RED = 27, apart = (a, b) => Math.abs((a - b + 540) % 360 - 180);
export const ok = (l, c, h) => '#' + hex([l, c, h * Math.PI / 180]);  // OKLCH, hue in degrees; out-of-range colours are clipped
export function paint(seed) {  // a schedule's colours from its slug; rnd goes on to the wheel's
  const R = prng(seed), rnd = (a, b) => a + R() * (b - a);
  let O;
  do O = rnd(0, 360); while (apart(O, GREEN) < 50 || apart(O, RED) < 50);
  const H = O + 180;
  return { rnd, O, THEME: {
  bg: ok(rnd(.2, .26), rnd(.02, .045), H),    // the page
  line: ok(rnd(.36, .4), rnd(.03, .055), H),  // tally tracks, the name line
  dim: ok(rnd(.54, .6), rnd(.04, .07), H),    // tally fill, dots
  mute: ok(rnd(.76, .82), rnd(.03, .06), H),  // weekday letters, quiet icons
  ink: ok(rnd(.9, .95), rnd(.01, .03), H),    // dates, buttons, outlines
  wk0: ok(rnd(.74, .8), rnd(.12, .15), O),    // a day not answered yet
  yes: ok(.82, .19, GREEN),
  no: ok(.66, .21, RED),
  we: ok(.8, .16, O),                         // SA and SU
  } };
}

export const slots = name => {
  const ch = [...normalize(name || '')], per = Math.ceil(ch.length / 7) || 1;
  return Array.from({ length: 7 }, (_, j) => ch.slice(j * per, j * per + per).join('').trim());
};

// A day is tentative (in neither mask), yes (bit in `mask`) or no (bit in `no`). A tap moves it one step round.
export const day = (mask, no, i) => mask >> i & 1 ? 'yes' : no >> i & 1 ? 'no' : '';
export const NEXT = { '': 'yes', yes: 'no', no: '' };
// A date as YYYY-MM-DD in this device's own time zone (toISOString would give UTC's date).
export const iso = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n, i) => String(n).padStart(i ? 2 : 4, '0')).join('-');

// The best days: the most yes, and among those the fewest no; none while no one has said yes.
export function best(count, nos) {
  const top = Math.max(...count), least = Math.min(...nos.filter((_, i) => count[i] === top));
  return count.map((k, i) => k > 0 && k === top && nos[i] === least);
}

// How many weeks have a dot: up to the last week with a mark in it (marks: every row's days, ORed), and at least the one in view.
export const weeksShown = (marks, week) => Math.max(marks ? ((31 - Math.clz32(marks)) / 7 | 0) + 1 : 1, week + 1);
