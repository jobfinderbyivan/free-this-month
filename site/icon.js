// Name icon math (spec 2.4). Both tables are frozen: changing one entry changes everyone's icon.
const LETTER = {A:'9EDAC2',B:'FEC4FF',C:'B2D7ED',D:'ECACDF',E:'C2EDFE',F:'DFC1EE',G:'90F1D6',H:'FCA9BD',I:'CDF7B3',
  J:'C9E0BF',K:'FFC7A3',L:'91FDFE',M:'FFD8C6',N:'F4E9B4',O:'C4F5DD',P:'AAD795',Q:'F0C4C9',R:'C7E49B',S:'BFBCFC',
  T:'9AC8FD',U:'6CD8D9',V:'FEDBFE',W:'F7B386',X:'D7D7FB',Y:'EBD88A',Z:'82E9FE'};
// Letter slots in hue order: only for letters outside A-Z (rule 3).
export const SLOTS = ('FCA9BD F0C4C9 FFD8C6 F7B386 FFC7A3 EBD88A F4E9B4 C7E49B CDF7B3 AAD795 C9E0BF C4F5DD 9EDAC2 ' +
  '90F1D6 6CD8D9 91FDFE 82E9FE C2EDFE B2D7ED 9AC8FD D7D7FB BFBCFC DFC1EE FEDBFE FEC4FF ECACDF').split(' ');
export const SUBS = "0123456789-_.'&+!?@#";
export const SUB = ('FFDFE0 D3BCAC E4D5BE BCB7AD D5C9B1 E7E9DE BEC5AC A6BEAE CFE9D9 A9C9C3 B6D6D0 D0DEE0 A0BDC8 ' +
  'B0CDD9 B8C0D8 E9E5F7 CFCCD6 BFB1C8 F1D5E2 D5B8C1').split(' ');
export const MAX = 24;
const OK = /[\p{L}0-9 \-_.'&+!?@#]/u;

// What a person may type: letters, digits, space and the ten specials, 24 non-space characters at most.
export const clean = s => {
  let n = 0;
  // Composed first, so accents typed or pasted as separate marks stay on their letters; curly apostrophes count as the straight one.
  return [...s.normalize('NFC').replace(/[\u2018\u2019]/g, "'")].filter(c => OK.test(c) && (c === ' ' || ++n <= MAX)).join('');
};
export const normalize = s => s.normalize('NFKC').trim().split(/\s+/).join(' ');

async function hashMod(s, m) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return d.reduce((r, b) => (r * 256 + b) % m, 0);
}

export async function charColor(c) {
  const k = String.fromCodePoint(c.toUpperCase().normalize('NFKD').codePointAt(0));
  if (LETTER[k]) return LETTER[k];
  const i = SUBS.indexOf(k);
  if (i >= 0) return SUB[i];
  const letter = /\p{L}/u.test(k);
  const r = await hashMod('findatime-char-v1:' + k, letter ? 26 : 20);
  return letter ? SLOTS[r] : SUB[r];
}

// [[ [char, hex], ... ], ...]: one inner list per segment, in clockwise order from 12 o'clock.
export async function segments(name) {
  const cs = [...normalize(name)].filter(c => c !== ' ');
  const n = cs.length;
  if (!n) return [];
  const even = n + (n % 2);
  const k = n === 1 ? 1 : even <= 4 ? 2 : even === 6 ? 3 : 4;
  const cols = await Promise.all(cs.map(charColor));
  const out = [];
  for (let s = 0, i = 0; s < k; s++) {
    const len = Math.floor(n / k) + (s < n % k ? 1 : 0);
    out.push(cs.slice(i, i + len).map((c, j) => [c, cols[i + j]]));
    i += len;
  }
  return out;
}

// sRGB hex <-> OKLCH (Bjorn Ottosson's Oklab matrices).
const lin = c => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
const gam = c => Math.round(255 * Math.min(1, Math.max(0, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)));
function lch(hex) {
  const [r, g, b] = [0, 2, 4].map(i => lin(parseInt(hex.slice(i, i + 2), 16)));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, Math.hypot(A, B), Math.atan2(B, A)];
}
export function hex([L, C, h]) {
  const A = C * Math.cos(h), B = C * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s].map(v => gam(v).toString(16).padStart(2, '0')).join('');
}
// OKLCH mix along the shorter hue arc; lightness and chroma linear.
export function mix(a, b, t) {
  const [x, y] = [lch(a), lch(b)];
  let dh = y[2] - x[2];
  dh -= 2 * Math.PI * Math.round(dh / (2 * Math.PI));
  return hex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + dh * t]);
}

// Absolute [degrees, hex] stops, at least 8 per segment, hard edges between segments.
export function stops(segs) {
  const out = [], span = 360 / segs.length;
  segs.forEach((seg, k) => {
    const cols = seg.map(([, c]) => c), n = Math.max(8, Math.ceil(span / 5));
    for (let i = 0; i <= n; i++) {
      const p = i / n * (cols.length - 1), j = Math.min(Math.floor(p), cols.length - 2);
      out.push([k * span + span * i / n, cols.length === 1 ? cols[0] : mix(cols[j], cols[j + 1], p - j)]);
    }
  });
  return out;
}
