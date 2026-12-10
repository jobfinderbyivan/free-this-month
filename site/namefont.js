// The lettering for names, a face of its own: straight strokes (verticals and diagonals) are thick slabs with flat ends,
// horizontals and curves are hairlines, and round letters are stadiums whose straight sides are slabs.
// Units: cap height 10, baseline y=10. Each glyph: [width, thick path, thin path]. Lowercase draws as small caps.
const TW = 2.2, tw = 0.8, T = TW / 2, t = tw / 2, GAP = 1.7, SMALL = 0.75;
const n = v => +v.toFixed(2);
const V = (x, a = 0, b = 10) => `M${n(x)} ${n(a)}V${n(b)}`;  // a slab
const H = (y, a, b) => `M${n(a)} ${n(y)}H${n(b)}`;            // a hairline
const P = (...xy) => 'M' + xy.map(n).reduce((s, v, i) => s + (i && !(i % 2) ? 'L' : i ? ' ' : '') + v, '');
// Hairline caps across a whole width W: over the top (cap) or under the bottom (cup). Both return [path, y where they meet the sides].
const cap = W => { const r = (W - tw) / 2; return [`M${t} ${n(t + r)}A${n(r)} ${n(r)} 0 0 1 ${n(W - t)} ${n(t + r)}`, t + r]; };
const cup = W => { const r = (W - tw) / 2; return [`M${t} ${n(10 - t - r)}A${n(r)} ${n(r)} 0 0 0 ${n(W - t)} ${n(10 - t - r)}`, 10 - t - r]; };
// A hairline bowl on the right of x0 from y1 to y2, reaching out to xr; `end` is where its lower line stops (default x0).
const bowl = (x0, y1, y2, xr, end = x0) => { const r = (y2 - y1) / 2; return `M${n(x0)} ${n(y1)}H${n(xr - r)}A${n(r)} ${n(r)} 0 0 1 ${n(xr - r)} ${n(y2)}H${n(end)}`; };
const ring = (cx, cy, r) => `M${n(cx - r)} ${n(cy)}A${n(r)} ${n(r)} 0 1 0 ${n(cx + r)} ${n(cy)}A${n(r)} ${n(r)} 0 1 0 ${n(cx - r)} ${n(cy)}`;
const stadium = W => { const [c, a] = cap(W), [u, b] = cup(W); return [V(T, a, b) + V(W - T, a, b), c + u]; };

export const NAME_GLYPHS = {
  A: (W => { const [c, a] = cap(W); return [W, V(T, a) + V(W - T, a), c + H(6, T, W - T)]; })(6.4),
  B: [6, V(T), bowl(T, t, 5, 5.1) + bowl(T, 5, 10 - t, 6 - t)],
  C: (W => { const [c, a] = cap(W), [u, b] = cup(W); return [W, V(T, a, b), c + u]; })(6),
  D: [6.4, V(T) + V(6.4 - T, 3.2, 6.8), `M${T} ${t}H3.2A2.8 2.8 0 0 1 6 3.2M6 6.8A2.8 2.8 0 0 1 3.2 ${10 - t}H${T}`],
  E: [5, V(T), H(t, T, 5) + H(5, T, 4.3) + H(10 - t, T, 5)],
  F: [5, V(T), H(t, T, 5) + H(5, T, 4.3)],
  G: (W => { const [c, a] = cap(W), [u, b] = cup(W); return [W, V(T, a, b) + V(W - T, 5.4, b), c + u + H(5.4, 3.3, W)]; })(6.2),
  H: [6.2, V(T) + V(6.2 - T), H(5, T, 6.2 - T)],
  I: [TW, V(T), ''],
  J: (W => { const [u, b] = cup(W); return [W, V(W - T, 0, b), u]; })(5),
  K: [6, V(T) + 'M5.7 0L2 5.3M3.3 4.1L5.9 10', ''],
  L: [5, V(T), H(10 - t, T, 5)],
  M: [8, P(T, 10, T, 0, 4, 7, 8 - T, 0, 8 - T, 10), ''],
  N: [6.4, P(T, 10, T, 0, 6.4 - T, 10, 6.4 - T, 0), ''],
  O: [6.4, ...stadium(6.4)],
  P: [5.8, V(T), bowl(T, t, 5.4, 5.8 - t)],
  Q: (W => { const [s, h] = stadium(W); return [W, s + 'M3.9 7.3L6.4 10.6', h]; })(6.4),
  R: [6, V(T) + 'M3 5.4L5.9 10', bowl(T, t, 5.4, 5.6 - t)],
  S: [5.8, 'M1.1 2.9L4.7 7.1', `M${5.8 - t} 2.9A2.5 2.5 0 0 0 ${t} 2.9M${5.8 - t} 7.1A2.5 2.5 0 0 1 ${t} 7.1`],
  T: [6, V(3), H(t, 0, 6)],
  U: (W => { const [u, b] = cup(W); return [W, V(T, 0, b) + V(W - T, 0, b), u]; })(6.2),
  V: [6.2, P(0.9, 0, 3.1, 10, 5.3, 0), ''],
  W: [9, P(0.9, 0, 2.7, 10, 4.5, 2.6, 6.3, 10, 8.1, 0), ''],
  X: [6, 'M1 0L5 10M5 0L1 10', ''],
  Y: [6.2, P(0.9, 0, 3.1, 5.2, 5.3, 0) + V(3.1, 5.2, 10), ''],
  Z: [5.6, 'M4.9 0.6L0.9 9.4', H(t, 0.2, 5.4) + H(10 - t, 0.2, 5.6)],
  0: (W => { const [s, h] = stadium(W); return [W, s, h + 'M3.9 3.4L1.5 6.6']; })(5.4),
  1: [3.6, V(2.5), 'M0.4 2.4L2.2 0.4'],
  2: [5.6, 'M4.6 3.4L1 9.4', `M${t} 2.8A2.4 2.4 0 0 1 ${5.6 - t} 2.8` + H(10 - t, 0.2, 5.6)],
  3: [5.4, 'M4.9 0.7L2 4.6', H(t, 0.3, 5) + bowl(1.8, 4.7, 10 - t, 5.4 - t, 0.3)],
  4: [6, V(4.4) + 'M4.4 0.3L0.7 7', H(7, t, 6)],
  5: [5.6, V(T, 0, 4.6), H(t, T, 5.4) + bowl(T, 4.6, 10 - t, 5.6 - t, 0.3)],
  6: [5.6, V(T, 2.8, 7.2), `M${5.6 - t} 2.8A2.4 2.4 0 0 0 ${t} 2.8` + ring(2.8, 7.2, 2.4)],
  7: [5.4, 'M5 0.6L1.9 10', H(t, 0.2, 5.4)],
  8: [5.6, '', ring(2.8, 2.65, 2.25) + ring(2.8, 7.15, 2.45)],
  9: [5.6, V(5.6 - T, 2.8, 7.2), ring(2.8, 2.8, 2.4) + `M${5.6 - t} 7.2A2.4 2.4 0 0 1 ${t} 7.2`],
  ' ': [1.6, '', ''],
  '-': [4, 'M0.3 5.4H3.7', ''],
  _: [5.4, '', H(10 - t, 0, 5.4)],
  '.': [TW, V(T, 8.3), ''],
  "'": [TW, V(T, 0, 3), ''],
  '!': [TW, V(T, 0, 6.6) + V(T, 8.3), ''],
  '?': [5.4, 'M4.7 2.9L2.7 6.6' + V(2.7, 8.3), 'M0.4 2.5A2.3 2.3 0 0 1 5 2.5'],
  '+': [6, V(3, 2.2, 7.8), H(5, 0.3, 5.7)],
  '&': [6.6, 'M1.9 3.9L6.2 10', 'M1.9 3.9A1.85 1.85 0 1 1 4.6 3.6L1.5 6.1A2.2 2.2 0 0 0 4.4 9.5L6.3 6.6'],
  '@': [7.6, V(5.3, 3.4, 6.4), 'M7.2 5A3.4 3.4 0 1 0 5.5 7.94' + ring(3.8, 5, 1.5) + 'M5.3 6.4A0.95 0.95 0 0 0 7.2 6.1V5'],
  '#': [6.6, 'M2.6 0.8L1.8 9.2M5.2 0.8L4.4 9.2', H(3.6, t, 6.4) + H(6.4, 0.2, 6.2)],
};
// Any other character (Cyrillic, kana, ß ...) draws as a slab in a hairline diamond.
const UNKNOWN = [6, V(3, 3.4, 6.6), 'M3 0.6L5.6 5L3 9.4L0.4 5Z'];
// Accents in the same two weights, drawn around the base glyph's centre: [thick, thin]. Others are dropped.
export const NAME_MARKS = {
  '́': ['M-0.6 -1.6L1 -3.8', ''], '̀': ['M0.6 -1.6L-1 -3.8', ''],
  '̂': ['', 'M-1.8 -1.6L0 -3.6L1.8 -1.6'], '̌': ['', 'M-1.8 -3.6L0 -1.6L1.8 -3.6'],
  '̈': ['M-1.5 -3.4V-1.8M1.5 -3.4V-1.8', ''], '̃': ['', 'M-2 -2.2Q-1 -3.8 0 -2.8T2 -3.4'],
  '̊': ['', ring(0, -2.8, 1)], '̄': ['', 'M-1.8 -2.6H1.8'], '̧': ['', 'M0 10L0.6 11.4Q1.6 12.4 -0.6 12.6'],
};

// A name as one inline SVG, each letter in colour(letter). 1em = cap height. Only numbers, paths and colours reach the markup.
export function nameText(s, colour = () => 'currentColor') {
  let x = 0, last = null, out = '';
  const put = (tx, k, d1, d2, c) => {
    out += `<g stroke="${c}" transform="translate(${n(tx)} ${n(10 - 10 * k)})${k < 1 ? ` scale(${k})` : ''}">` +
      (d1 ? `<path stroke-width="${n(TW / k)}" stroke-linejoin="bevel" d="${d1}"/>` : '') + (d2 ? `<path stroke-width="${n(tw / k)}" d="${d2}"/>` : '') + '</g>';
  };
  for (const ch of s.normalize('NFD')) {
    if (/\p{M}/u.test(ch)) { if (NAME_MARKS[ch] && last) put(last.x + last.w / 2 * last.k, last.k, ...NAME_MARKS[ch], last.c); continue; }
    const up = ch.toUpperCase(), k = ch !== up ? SMALL : 1, [w, d1, d2] = NAME_GLYPHS[up] || UNKNOWN, c = colour(ch);
    if (d1 || d2) put(x, k, d1, d2, c);
    last = { x, w, k, c };
    x += w * k + GAP;
  }
  const w = Math.max(x - GAP, 0) + 1;
  return `<svg class="nt" aria-hidden="true" viewBox="-0.5 -4.5 ${n(w)} 17.5" width="${n(w / 10)}em" height="1.75em" fill="none">${out}</svg>`;
}
