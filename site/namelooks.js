// Five looks for names to pick from, shown at /fonts. Each draws the round skeletons of glyphs.js its own way.
// A look: letter gap, optional slant, and the layers each letter is stroked with: [width, colour, extra attributes].
import { GLYPHS, MARKS } from './glyphs.js';

const UNKNOWN = [4, 'M0 5L2 3L4 5L2 7Z'], SMALL = 0.75, n = v => +v.toFixed(2);
export const LOOKS = [
  { gap: 4.8, layers: c => [[4.8, c], [1.8, 'var(--bg)']] },                                   // 1 bubble: fat and hollow
  { gap: 3.6, layers: c => [[2.1, c, 'stroke-dasharray="0 2.7"']] },                           // 2 marquee: strings of lights
  { gap: 3.8, layers: c => [[3.8, c, 'stroke-opacity=".3"'], [1.5, c], [0.5, '#fff', 'stroke-opacity=".8"']] },  // 3 neon tube
  { gap: 4, slant: -12, layers: c => [[3, c, 'stroke-opacity=".4" transform="translate(1.2 1.2)"'], [3, c]] },  // 4 pop: slanted, with a shadow
  { gap: 3.4, slant: -8, layers: c => [-0.9, -0.45, 0, 0.45, 0.9].map(t => [0.8, c, `transform="translate(${t} ${-t})"`]) },  // 5 nib: a broad pen
];

export function looked(s, i, colour = () => 'currentColor') {
  const L = LOOKS[i];
  let x = 0, last = null, out = '';
  const put = (tx, k, d, c) => out += `<g transform="translate(${n(tx)} ${n(10 - 10 * k)})${L.slant ? ` skewX(${L.slant})` : ''} scale(${k})">` +
    L.layers(c).map(([w, col, more = '']) => `<path style="stroke:${col}" stroke-width="${n(w / k)}" ${more} d="${d}"/>`).join('') + '</g>';
  for (const ch of s.normalize('NFD')) {
    if (/\p{M}/u.test(ch)) { if (MARKS[ch] && last) put(last.x + last.w / 2 * last.k, last.k, MARKS[ch], last.c); continue; }
    const up = ch.toUpperCase(), k = ch !== up ? SMALL : 1, [w, d] = GLYPHS[up] || UNKNOWN, c = colour(ch);
    if (d) put(x, k, d, c);
    last = { x, w, k, c };
    x += w * k + L.gap;
  }
  const pad = 3, w = Math.max(x - L.gap, 0) + 2 * pad;
  return `<svg class="nt" aria-hidden="true" viewBox="${-pad} -5 ${n(w)} 18" width="${n(w / 10)}em" height="1.8em" ` +
    `fill="none" stroke-linecap="round" stroke-linejoin="round">${out}</svg>`;
}
