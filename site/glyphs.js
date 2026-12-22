// The app's own lettering: round, fat and a little bouncy, drawn as SVG strokes. No font file is used anywhere.
// Units: cap height 10, baseline y=10, stroke 2.3. Lowercase draws as small caps. Each glyph: [width, path].
export const SW = 2.3;
const GAP = 3.2, SMALL = 0.75;
const O = 'M4 0A4 5 0 1 0 4 10A4 5 0 1 0 4 0Z', P = 'M0 10V0H3.2A2.9 2.9 0 0 1 3.2 5.8H0';
export const GLYPHS = {
  A: [8, 'M0 10L3.2 1.2Q4 -0.6 4.8 1.2L8 10M1.4 6.4H6.6'],
  B: [6.7, 'M0 10V0H3.6A2.5 2.5 0 0 1 3.6 5H0M3.6 5H4.2A2.5 2.5 0 0 1 4.2 10H0'],
  C: [7, 'M6.6 1.2A4 5 0 1 0 6.6 8.8'],
  D: [7.5, 'M0 0H2.5A5 5 0 0 1 2.5 10H0Z'],
  E: [6, 'M6 0H0V10H6M0 5H5'],
  F: [6, 'M6 0H0V10M0 5H5'],
  G: [8, 'M6.8 1.5A4 5 0 1 0 8 5H4.6'],
  H: [7, 'M0 0V10M7 0V10M0 5H7'],
  I: [0, 'M0 0V10'],
  J: [6, 'M6 0V6.5A3 3.5 0 0 1 0 6.5'],
  K: [6.8, 'M0 0V10M6.5 0L0 6.2M2.4 4L6.8 10'],
  L: [6, 'M0 0V10H6'],
  M: [8, 'M0 10V1L4 6.5L8 1V10'],
  N: [7, 'M0 10V0L7 10V0'],
  O: [8, O],
  P: [6.1, P],
  Q: [8.2, O + 'M5.2 7.4L8.2 10.6'],
  R: [6.6, P + 'M3.4 5.8L6.6 10'],
  S: [6.6, 'M6.4 1.8C5.6 0.4 4.4 0 3.3 0C1.6 0 0.4 1.1 0.4 2.6C0.4 6 6.6 4 6.6 7.4C6.6 9 5.2 10 3.3 10C2 10 0.8 9.4 0 8.2'],
  T: [7, 'M0 0H7M3.5 0V10'],
  U: [7, 'M0 0V6A3.5 4 0 0 0 7 6V0'],
  V: [7, 'M0 0L3.5 10L7 0'],
  W: [9, 'M0 0L2 10L4.5 4L7 10L9 0'],
  X: [7, 'M0 0L7 10M7 0L0 10'],
  Y: [7, 'M0 0L3.5 5L7 0M3.5 5V10'],
  Z: [7, 'M0 0H7L0 10H7'],
  0: [6, 'M3 0A3 5 0 1 0 3 10A3 5 0 1 0 3 0Z'],
  1: [3, 'M0.4 2.4L3 0V10'],
  2: [6.2, 'M0.3 2.6A3 2.8 0 0 1 6 3C6 5 0 7.6 0 10H6.2'],
  3: [5.9, 'M0.3 1.8A2.8 2.4 0 1 1 3 4.8A2.9 2.6 0 1 1 0.2 8.2'],
  4: [6.6, 'M4.6 10V0.6L0 7.2H6.6'],
  5: [5.9, 'M5.8 0H1L0.5 4.4C1.2 4 2 3.8 2.9 3.8A3 3.1 0 0 1 2.9 10C1.8 10 0.8 9.5 0.1 8.6'],
  6: [6, 'M5.4 0.8C4.8 0.3 4 0 3.2 0C1.3 0 0 2.4 0 6.6M0 6.8A3 3.2 0 1 0 6 6.8A3 3.2 0 1 0 0 6.8Z'],
  7: [6, 'M0 0H6C4 3 2.8 6.4 2.2 10'],
  8: [6, 'M3 0A2.5 2.4 0 1 0 3 4.8A2.5 2.4 0 1 0 3 0ZM3 4.8A3 2.6 0 1 0 3 10A3 2.6 0 1 0 3 4.8Z'],
  9: [6, 'M6 3.2A3 3.2 0 1 0 0 3.2A3 3.2 0 1 0 6 3.2ZM6 3.4C6 7.6 4.7 10 2.8 10C2 10 1.2 9.7 0.6 9.2'],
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
  '?': [5.6, 'M0.3 2.4A2.7 2.5 0 1 1 3.6 4.8C3 5.1 2.8 5.6 2.8 6.6M2.8 9.9V10'],
  '@': [8.4, 'M6 5A1.75 1.75 0 1 1 2.5 5A1.75 1.75 0 1 1 6 5V6.2A1.2 1.2 0 0 0 8.4 6.2V3.5A3 3 0 0 0 5.4 0.5H3A3 3 0 0 0 0 3.5V6.5A3 3 0 0 0 3 9.5H6.5'],
  '#': [7, 'M2.5 0.5L1.5 9.5M5.5 0.5L4.5 9.5M0.5 3.5H7M0 6.5H6.5'],
};
// shortcut: any other character (Cyrillic, kana, ß ...) draws as this diamond; add glyphs if people ask.
export const UNKNOWN = [4, 'M0 5L2 3L4 5L2 7Z'];
// Combining accents, drawn around the base glyph's centre. Marks not listed here are dropped.
export const MARKS = {
  '́': 'M-0.7 -2.1L1 -4.1', '̀': 'M0.7 -2.1L-1 -4.1',
  '̂': 'M-1.8 -2.1L0 -3.9L1.8 -2.1', '̌': 'M-1.8 -3.9L0 -2.1L1.8 -3.9',
  '̈': 'M-1.6 -3V-2.9M1.6 -3V-2.9', '̃': 'M-2.2 -2.5Q-1.1 -4.1 0 -3.1T2.2 -3.7',
  '̊': 'M1.1 -3.3A1.1 1.1 0 1 1 -1.1 -3.3A1.1 1.1 0 1 1 1.1 -3.3', '̄': 'M-1.8 -2.9H1.8',
  '̧': 'M0 10L0.6 11.4Q1.8 12.6 -0.6 12.8',
};

// Returns an inline SVG string; 1em = cap height. Only numbers and the paths above reach the markup.
// Where each letter goes: [x, y, turn in degrees about (width/2, 5), scale, path, width, character] in cap-height-10 units,
// and the whole width. Every other letter tips and lifts a little: the bounce. Accents take their letter's place and turn.
export function letters(s) {
  let x = 0, last = null, i = 0;
  const out = [], put = (tx, k, d, w, ch) => out.push([tx, 10 - 10 * k + (i % 2 ? 0.35 : -0.35), i % 2 ? 3 : -3, k, d, w, ch]);
  // Accents come apart from their letters to draw on them; a Korean syllable stays whole (one diamond, not one per jamo).
  for (const ch of [...s.normalize('NFC')].flatMap(c => /\p{Script=Hangul}/u.test(c) ? c : [...c.normalize('NFD')])) {
    if (/\p{M}/u.test(ch)) { if (MARKS[ch] && last) { i--; put(last.x + last.w / 2 * last.k, last.k, MARKS[ch], 0, last.ch); i++; } continue; }
    const up = ch.toUpperCase(), k = ch !== up ? SMALL : 1;
    const [w, d] = GLYPHS[up] || UNKNOWN;
    if (d) put(x, k, d, w, ch);
    last = { x, w, k, ch };
    i++;
    x += w * k + GAP;
  }
  return [out, Math.max(x - GAP, 0) + 2 * SW];
}

// Text as one inline SVG; with colour(letter), each letter in its own colour (names).
export function text(s, colour) {
  const [items, w] = letters(s);
  const out = items.map(([x, y, r, k, d, lw, ch]) => `<path transform="translate(${+x.toFixed(2)} ${+y.toFixed(2)}) rotate(${r} ${+(lw / 2).toFixed(2)} 5)`
    + `${k < 1 ? ` scale(${k})" stroke-width="${SW / k}` : ''}"${colour ? ` style="stroke:${colour(ch)}"` : ''} d="${d}"/>`).join('');
  return `<svg class="t" aria-hidden="true" viewBox="${-SW} -4.5 ${+w.toFixed(2)} 17.5" width="${+(w / 10).toFixed(3)}em" height="1.75em" ` +
    `fill="none" stroke="currentColor" stroke-width="${SW}" stroke-linecap="round" stroke-linejoin="round">${out}</svg>`;
}
