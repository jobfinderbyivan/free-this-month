// Names in bubble letters: the round skeletons of glyphs.js stroked fat in each letter's colour, then hollowed in the page colour.
// 1em = cap height. Lowercase draws as small caps, accents draw, and other characters draw as glyphs.js's diamond.
import { GLYPHS, MARKS, UNKNOWN } from './glyphs.js';

const OUT = 4.8, IN = 1.8, GAP = 4.8, SMALL = 0.75, PAD = 3, n = v => +v.toFixed(2);

// A name as one inline SVG, each letter in colour(letter). Only numbers, the glyphs.js paths and colours reach the markup.
export function nameText(s, colour = () => 'currentColor') {
  let x = 0, last = null, out = '';
  const put = (tx, k, d, c) => out += `<g transform="translate(${n(tx)} ${n(10 - 10 * k)}) scale(${k})">` +
    `<path style="stroke:${c}" stroke-width="${n(OUT / k)}" d="${d}"/><path style="stroke:var(--bg)" stroke-width="${n(IN / k)}" d="${d}"/></g>`;
  for (const ch of s.normalize('NFD')) {
    if (/\p{M}/u.test(ch)) { if (MARKS[ch] && last) put(last.x + last.w / 2 * last.k, last.k, MARKS[ch], last.c); continue; }
    const up = ch.toUpperCase(), k = ch !== up ? SMALL : 1, [w, d] = GLYPHS[up] || UNKNOWN, c = colour(ch);
    if (d) put(x, k, d, c);
    last = { x, w, k, c };
    x += w * k + GAP;
  }
  const w = Math.max(x - GAP, 0) + 2 * PAD;
  return `<svg class="nt" aria-hidden="true" viewBox="${-PAD} -5 ${n(w)} 18" width="${n(w / 10)}em" height="1.8em" ` +
    `fill="none" stroke-linecap="round" stroke-linejoin="round">${out}</svg>`;
}
