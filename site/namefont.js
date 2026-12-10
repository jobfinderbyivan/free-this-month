// Names in bubble letters: the round skeletons of glyphs.js stroked fat in each letter's colour, then hollowed out.
// 1em = cap height. Lowercase draws as small caps, accents draw, and other characters draw as glyphs.js's diamond.
import { GLYPHS, MARKS, UNKNOWN } from './glyphs.js';

const OUT = 4.8, IN = 1.8, GAP = 4.8, SMALL = 0.75, PAD = 3, n = v => +v.toFixed(2);

// Where each stroke goes: [x, scale, path, colour] in cap-height-10 units, and the whole width.
function layout(s, colour) {
  let x = 0, last = null;
  const out = [];
  for (const ch of s.normalize('NFD')) {
    if (/\p{M}/u.test(ch)) { if (MARKS[ch] && last) out.push([last.x + last.w / 2 * last.k, last.k, MARKS[ch], last.c]); continue; }
    const up = ch.toUpperCase(), k = ch !== up ? SMALL : 1, [w, d] = GLYPHS[up] || UNKNOWN, c = colour(ch);
    if (d) out.push([x, k, d, c]);
    last = { x, w, k, c };
    x += w * k + GAP;
  }
  return [out, Math.max(x - GAP, 0) + 2 * PAD];
}

// A name as one inline SVG, each letter in colour(letter); the hollow is the page colour. Only numbers, paths and colours reach the markup.
export function nameText(s, colour = () => 'currentColor') {
  const [items, w] = layout(s, colour);
  const out = items.map(([x, k, d, c]) => `<g transform="translate(${n(x)} ${n(10 - 10 * k)}) scale(${k})">` +
    `<path style="stroke:${c}" stroke-width="${n(OUT / k)}" d="${d}"/><path style="stroke:var(--bg)" stroke-width="${n(IN / k)}" d="${d}"/></g>`).join('');
  return `<svg class="nt" aria-hidden="true" viewBox="${-PAD} -5 ${n(w)} 18" width="${n(w / 10)}em" height="1.8em" ` +
    `fill="none" stroke-linecap="round" stroke-linejoin="round">${out}</svg>`;
}

// The same lettering on a canvas, made of particles: one per screen pixel, so at rest it looks solid. A mouse moving
// near pushes them apart and they spring home; touch never does. Animates only while something moves: no idle loop.
export function dust(cv, s, colour, cap, maxW, still) {
  const [items, w] = layout(s, colour);
  cap = Math.min(cap, maxW * 10 / w);  // a long link shrinks to fit
  const dpr = devicePixelRatio || 1, u = cap / 10 * dpr, M = Math.round(20 * dpr);  // M: room to scatter into
  const W = Math.ceil(w * u) + 2 * M, H = Math.ceil(18 * u) + 2 * M;
  Object.assign(cv, { width: W, height: H });
  Object.assign(cv.style, { width: W / dpr + 'px', height: H / dpr + 'px', margin: -M / dpr + 'px' });
  const g = cv.getContext('2d');
  g.lineCap = g.lineJoin = 'round';
  for (const [x, k, d, c] of items) {
    g.setTransform(u * k, 0, 0, u * k, M + (PAD + x) * u, M + (5 + 10 - 10 * k) * u);
    const p = new Path2D(d);
    g.globalCompositeOperation = 'source-over';
    g.lineWidth = OUT / k; g.strokeStyle = c; g.stroke(p);
    g.globalCompositeOperation = 'destination-out';  // the hollow is see-through, so scattered bits never show a page-coloured hole
    g.lineWidth = IN / k; g.stroke(p);
  }
  const rest = g.getImageData(0, 0, W, H), px = new Uint32Array(rest.data.buffer);
  let N = 0;
  for (let i = 0; i < px.length; i++) if (px[i] >>> 24) N++;
  const hx = new Float32Array(N), hy = new Float32Array(N), x = new Float32Array(N), y = new Float32Array(N),
    vx = new Float32Array(N), vy = new Float32Array(N), col = new Uint32Array(N);
  for (let i = 0, j = 0; i < px.length; i++) if (px[i] >>> 24) { x[j] = hx[j] = i % W; y[j] = hy[j] = i / W | 0; col[j++] = px[i]; }
  const frame = new ImageData(W, H), fp = new Uint32Array(frame.data.buffer), R = 26 * dpr, R2 = R * R, F = 2.6 * dpr;
  let mx = -1e9, my = -1e9, running = false;
  const tick = () => {
    let moving = false;
    fp.fill(0);
    for (let i = 0; i < N; i++) {
      const dx = x[i] - mx, dy = y[i] - my, d2 = dx * dx + dy * dy;
      if (d2 < R2) { const d = Math.sqrt(d2) || 1, f = (1 - d2 / R2) * F / d; vx[i] += dx * f; vy[i] += dy * f; }
      vx[i] = (vx[i] + (hx[i] - x[i]) * 0.05) * 0.86;
      vy[i] = (vy[i] + (hy[i] - y[i]) * 0.05) * 0.86;
      x[i] += vx[i]; y[i] += vy[i];
      if (Math.abs(vx[i]) + Math.abs(vy[i]) > 0.05) moving = true;
      const X = Math.round(x[i]), Y = Math.round(y[i]);
      if (X >= 0 && X < W && Y >= 0 && Y < H) fp[Y * W + X] = col[i];
    }
    g.putImageData(frame, 0, 0);
    if (moving) return requestAnimationFrame(tick);
    running = false;
    if (mx < -1e8) { x.set(hx); y.set(hy); vx.fill(0); vy.fill(0); g.putImageData(rest, 0, 0); }  // settled and the mouse gone: exactly as drawn
  };
  g.putImageData(rest, 0, 0);
  const poke = e => {
    if (e.pointerType !== 'mouse' || still) return;
    const r = cv.getBoundingClientRect();
    [mx, my] = e.type === 'pointerleave' ? [-1e9, -1e9] : [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height];
    if (!running) { running = true; requestAnimationFrame(tick); }
  };
  cv.addEventListener('pointermove', poke);
  cv.addEventListener('pointerleave', poke);
}
