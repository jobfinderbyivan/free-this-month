// The app's own lettering: a rounded monoline unicase drawn as SVG strokes. No font file is used anywhere.
// Units: cap height 10, baseline y=10, stroke 1.5. Lowercase draws as small caps. Each glyph: [width, path].
const SW = 1.5, GAP = 3, SMALL = 0.75;
const O = 'M2.5 0H4.5A2.5 2.5 0 0 1 7 2.5V7.5A2.5 2.5 0 0 1 4.5 10H2.5A2.5 2.5 0 0 1 0 7.5V2.5A2.5 2.5 0 0 1 2.5 0Z';
const C = 'M7 2.5A2.5 2.5 0 0 0 4.5 0H2.5A2.5 2.5 0 0 0 0 2.5V7.5A2.5 2.5 0 0 0 2.5 10H4.5A2.5 2.5 0 0 0 7 7.5';
export const GLYPHS = {
  A: [7, 'M0 10V2.5A2.5 2.5 0 0 1 2.5 0H4.5A2.5 2.5 0 0 1 7 2.5V10M0 6H7'],
  B: [7, 'M4 5H0V0H4A2.5 2.5 0 0 1 4 5H4.5A2.5 2.5 0 0 1 4.5 10H0V5'],
  C: [7, C],
  D: [7, 'M0 0H4A3 3 0 0 1 7 3V7A3 3 0 0 1 4 10H0Z'],
  E: [6, 'M6 0H0V10H6M0 5H5'],
  F: [6, 'M6 0H0V10M0 5H5'],
  G: [7, C + 'V5.5H4'],
  H: [7, 'M0 0V10M7 0V10M0 5H7'],
  I: [0, 'M0 0V10'],
  J: [6, 'M6 0V7.5A2.5 2.5 0 0 1 3.5 10H2.5A2.5 2.5 0 0 1 0 7.5'],
  K: [6.5, 'M0 0V10M6 0L0 6M2 4L6.5 10'],
  L: [6, 'M0 0V10H6'],
  M: [8, 'M0 10V0L4 5.5L8 0V10'],
  N: [7, 'M0 10V0L7 10V0'],
  O: [7, O],
  P: [6.75, 'M0 10V0H4A2.75 2.75 0 0 1 4 5.5H0'],
  Q: [7.4, O + 'M4.6 7.4L7.4 10.4'],
  R: [7, 'M0 10V0H4A2.75 2.75 0 0 1 4 5.5H0M3.5 5.5L7 10'],
  S: [7, 'M7 2A2 2 0 0 0 5 0H2.5A2.5 2.5 0 0 0 2.5 5H4.5A2.5 2.5 0 0 1 4.5 10H2A2 2 0 0 1 0 8'],
  T: [7, 'M0 0H7M3.5 0V10'],
  U: [7, 'M0 0V7.5A2.5 2.5 0 0 0 2.5 10H4.5A2.5 2.5 0 0 0 7 7.5V0'],
  V: [7, 'M0 0L3.5 10L7 0'],
  W: [9, 'M0 0L2 10L4.5 4L7 10L9 0'],
  X: [7, 'M0 0L7 10M7 0L0 10'],
  Y: [7, 'M0 0L3.5 5L7 0M3.5 5V10'],
  Z: [7, 'M0 0H7L0 10H7'],
  0: [6, 'M0 3A3 3 0 0 1 6 3V7A3 3 0 0 1 0 7Z'],
  1: [3, 'M0 2.5L3 0V10'],
  2: [6, 'M0 2.5A2.5 2.5 0 0 1 2.5 0H3.5A2.5 2.5 0 0 1 6 2.5V3.5L0 10H6'],
  3: [6, 'M0 0H3.5A2.5 2.5 0 0 1 3.5 5H1.5M3.5 5A2.5 2.5 0 0 1 3.5 10H0'],
  4: [6.5, 'M4.5 10V0L0 7H6.5'],
  5: [6.25, 'M6 0H0.5L0 4.5H3.5A2.75 2.75 0 0 1 3.5 10H0'],
  6: [6, 'M5.5 0H3A3 3 0 0 0 0 3V7.5A2.5 2.5 0 0 0 2.5 10H3.5A2.5 2.5 0 0 0 6 7.5V6.5A2.5 2.5 0 0 0 3.5 4H0'],
  7: [6, 'M0 0H6L2 10'],
  8: [6, 'M3 0A2.5 2.5 0 1 1 3 5A2.5 2.5 0 1 1 3 0ZM2.5 5H3.5A2.5 2.5 0 0 1 6 7.5A2.5 2.5 0 0 1 3.5 10H2.5A2.5 2.5 0 0 1 0 7.5A2.5 2.5 0 0 1 2.5 5Z'],
  9: [6, 'M0.5 10H3A3 3 0 0 0 6 7V2.5A2.5 2.5 0 0 0 3.5 0H2.5A2.5 2.5 0 0 0 0 2.5V3.5A2.5 2.5 0 0 0 2.5 6H6'],
  ' ': [0.5, ''],
  '-': [4, 'M0 5.5H4'],
  _: [6, 'M0 11.5H6'],
  '.': [0, 'M0 9.9V10'],
  "'": [0, 'M0 0V3'],
  '/': [4, 'M4 0L0 10'],  // for the schedule's link
  ':': [0, 'M0 3.9V4M0 9.9V10'],
  '&': [7, 'M7 10L2 4A2 2 0 1 1 4.6 4.3L1.6 6.3A2.1 2.1 0 0 0 2.8 10H3.6Q5.6 10 6.6 6.5'],
  '+': [5, 'M2.5 2.5V7.5M0 5H5'],
  '!': [0, 'M0 0V6.5M0 9.9V10'],
  '?': [5.5, 'M0 2.5A2.5 2.5 0 0 1 2.5 0H3A2.5 2.5 0 0 1 3 5H2.75V6.5M2.75 9.9V10'],
  '@': [8.4, 'M6 5A1.75 1.75 0 1 1 2.5 5A1.75 1.75 0 1 1 6 5V6.2A1.2 1.2 0 0 0 8.4 6.2V3.5A3 3 0 0 0 5.4 0.5H3A3 3 0 0 0 0 3.5V6.5A3 3 0 0 0 3 9.5H6.5'],
  '#': [7, 'M2.5 0.5L1.5 9.5M5.5 0.5L4.5 9.5M0.5 3.5H7M0 6.5H6.5'],
};
// shortcut: any other character (Cyrillic, kana, ß ...) draws as this diamond; add glyphs if people ask.
const UNKNOWN = [4, 'M0 5L2 3L4 5L2 7Z'];
// Combining accents, drawn around the base glyph's centre. Marks not listed here are dropped.
export const MARKS = {
  '́': 'M-0.7 -2.1L1 -4.1', '̀': 'M0.7 -2.1L-1 -4.1',
  '̂': 'M-1.8 -2.1L0 -3.9L1.8 -2.1', '̌': 'M-1.8 -3.9L0 -2.1L1.8 -3.9',
  '̈': 'M-1.6 -3V-2.9M1.6 -3V-2.9', '̃': 'M-2.2 -2.5Q-1.1 -4.1 0 -3.1T2.2 -3.7',
  '̊': 'M1.1 -3.3A1.1 1.1 0 1 1 -1.1 -3.3A1.1 1.1 0 1 1 1.1 -3.3', '̄': 'M-1.8 -2.9H1.8',
  '̧': 'M0 10L0.6 11.4Q1.8 12.6 -0.6 12.8',
};

// Returns an inline SVG string; 1em = cap height. Only numbers and the paths above reach the markup.
export function text(s) {
  let x = 0, last = null, out = '';
  const put = (tx, k, d) => out += `<path transform="translate(${+tx.toFixed(2)} ${+(10 - 10 * k).toFixed(2)})${k < 1 ? ` scale(${k})" stroke-width="${SW / k}` : ''}" d="${d}"/>`;
  for (const ch of s.normalize('NFD')) {
    if (/\p{M}/u.test(ch)) { if (MARKS[ch] && last) put(last.x + last.w / 2 * last.k, last.k, MARKS[ch]); continue; }
    const up = ch.toUpperCase(), k = ch !== up ? SMALL : 1;
    const [w, d] = GLYPHS[up] || UNKNOWN;
    if (d) put(x, k, d);
    last = { x, w, k };
    x += w * k + GAP;
  }
  const w = Math.max(x - GAP, 0) + 2 * SW;
  return `<svg class="t" aria-hidden="true" viewBox="${-SW} -4.5 ${+w.toFixed(2)} 17.5" width="${+(w / 10).toFixed(3)}em" height="1.75em" ` +
    `fill="none" stroke="currentColor" stroke-width="${SW}" stroke-linecap="round" stroke-linejoin="round">${out}</svg>`;
}
