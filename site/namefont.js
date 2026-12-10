// Names in bubble letters: the round skeletons of glyphs.js stroked fat in each letter's colour, then hollowed out.
// 1em = cap height. Lowercase draws as small caps, accents draw, and other characters draw as glyphs.js's diamond.
import { GLYPHS, MARKS, UNKNOWN } from './glyphs.js';
import { hex } from './icon.js';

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

// [r, g, b, 0] of an OKLCH colour, hue in degrees.
const rgb = (l, c, h) => { const v = parseInt(hex([l, c, h * Math.PI / 180]), 16); return [v >> 16, v >> 8 & 255, v & 255, 0]; };
// Smootherstep: 0 to 1 with no jolt at either end.
const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (6 * t - 15) + 10);

// The link on a canvas, made of particles: one per screen pixel, so at rest it looks solid, each a pastel of its own.
// Everything about the two shapes is worked out here, when the link is made:
// - Pairing: both shapes' pixels are ordered left to right (top to bottom within a column), and particle p sits the same
//   fraction p/P of the way through both. That is the quantile coupling, the optimal way to carry one spread onto another along
//   a line, so the left of the link becomes the left of the words.
// - Colour: the link is a pastel rainbow left to right with a ripple; the words a shifted rainbow on a slant; every dot jittered.
// The first time a mouse touches it, it explodes and copy() runs. Each particle's flight is its natural one, the burst slowed by
// drag (after n frames it has gone v(1-d^n)/(1-d)), plus a correction C*ease(t) that starts at nothing, grows smoothly and is sized
// so the particle lands on its own pixel of the words at the last frame and stops there. Its colour switches fast, mid-flight, on
// the same curve. If the copy was refused, the target is the link again and the words never show. The words hold, fade (CSS),
// and the link comes back. Touch never sets it off; a tap copies (app.js). Nothing runs while it is still.
export function dust(cv, link, said, cap, maxW, copy, still) {
  const dpr = devicePixelRatio || 1, M = Math.round(140 * dpr);  // M: room for the blast around the words
  const ink = () => '#fff', [li, lw] = layout(link, ink), [si, sw] = layout(said, ink);
  const lu = Math.min(cap, maxW * 10 / lw) / 10 * dpr, su = Math.min(cap, maxW * 10 / sw) / 10 * dpr;  // long words shrink to fit
  const W = Math.ceil(Math.max(lw * lu, sw * su)) + 2 * M, H = Math.ceil(18 * Math.max(lu, su)) + 2 * M;
  Object.assign(cv, { width: W, height: H });
  Object.assign(cv.style, { width: W / dpr + 'px', height: H / dpr + 'px', margin: -M / dpr + 'px' });
  const g = cv.getContext('2d');
  // Draw some words centred; return the index of every inked pixel, column by column, and the pixels (for their edge alpha).
  const shape = (items, w, u) => {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    g.lineCap = g.lineJoin = 'round';
    const ox = (W - w * u) / 2, oy = (H - 18 * u) / 2;
    for (const [x, k, d, c] of items) {
      g.setTransform(u * k, 0, 0, u * k, ox + (PAD + x) * u, oy + (5 + 10 - 10 * k) * u);
      const p = new Path2D(d);
      g.globalCompositeOperation = 'source-over';
      g.lineWidth = OUT / k; g.strokeStyle = c; g.stroke(p);
      g.globalCompositeOperation = 'destination-out';  // the hollow is see-through, so flying bits never show a page-coloured hole
      g.lineWidth = IN / k; g.stroke(p);
    }
    g.globalCompositeOperation = 'source-over';
    const px = new Uint32Array(g.getImageData(0, 0, W, H).data.buffer), at = [];
    for (let X = 0; X < W; X++) for (let i = X; i < px.length; i += W) if (px[i] >>> 24) at.push(i);
    return [at, px];
  };
  const box = at => {
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (const i of at) { const X = i % W, Y = i / W | 0; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
    return [x0, y0, x1 - x0 || 1, y1 - y0 || 1];
  };
  const [A, aPx] = shape(li, lw, lu), [B, bPx] = shape(si, sw, su), [Ax, Ay, Aw, Ah] = box(A), [Bx, By, Bw, Bh] = box(B);
  const N1 = A.length, N2 = B.length, P = Math.max(N1, N2), h0 = Math.random() * 360;
  const ax = new Float32Array(P), ay = new Float32Array(P), bx = new Float32Array(P), by = new Float32Array(P),
    cA = new Float32Array(P * 4), dC = new Float32Array(P * 4);  // colour in the link, and how far it moves to the words', per channel
  for (let p = 0; p < P; p++) {
    const a = A[p * N1 / P | 0], b = B[p * N2 / P | 0];
    ax[p] = a % W; ay[p] = a / W | 0; bx[p] = b % W; by[p] = b / W | 0;
    const ua = (ax[p] - Ax) / Aw, va = (ay[p] - Ay) / Ah, ub = (bx[p] - Bx) / Bw, vb = (by[p] - By) / Bh, j = Math.random() - 0.5, k = Math.random() - 0.5;
    const ca = rgb(0.86 + 0.04 * k, 0.085, h0 + 320 * ua + 25 * Math.sin(2 * Math.PI * va) + 12 * j),
      cb = rgb(0.84 + 0.04 * k, 0.095, h0 + 70 + 260 * ub + 70 * vb + 12 * j);
    ca[3] = aPx[a] >>> 24; cb[3] = bPx[b] >>> 24;
    for (let c = 0; c < 4; c++) { cA[p * 4 + c] = ca[c]; dC[p * 4 + c] = cb[c] - ca[c]; }
  }
  const pack = (p, q) => {
    const i = p * 4;
    return (cA[i + 3] + dC[i + 3] * q) << 24 | (cA[i + 2] + dC[i + 2] * q) << 16 | (cA[i + 1] + dC[i + 1] * q) << 8 | (cA[i] + dC[i] * q);
  };
  const picture = (xs, ys, q) => {
    const img = new ImageData(W, H), o = new Uint32Array(img.data.buffer);
    for (let p = 0; p < P; p++) o[ys[p] * W + xs[p]] = pack(p, q);
    return img;
  };
  const lImg = picture(ax, ay, 0), sImg = picture(bx, by, 1), frame = new ImageData(W, H), fp = new Uint32Array(frame.data.buffer);

  const T = 70, D = 0.9, reach = n => (1 - D ** n) / (1 - D);  // flight in frames of 1/60 s; reach: how far drag lets a unit burst go
  const vx = new Float32Array(P), vy = new Float32Array(P), Cx = new Float32Array(P), Cy = new Float32Array(P);
  let phase = 'rest', t0 = 0, n0 = 0, T1 = T, words = null, copied = null, armed = false, mx = 0, my = 0;
  const rest = () => {
    phase = 'rest';
    armed = false;  // the mouse has to leave before it can go off again
    g.putImageData(lImg, 0, 0);
    cv.classList.remove('busy', 'gone');
  };
  const boom = () => {
    phase = 'fly'; t0 = performance.now(); words = copied = null;
    cv.classList.add('busy');
    copy().then(ok => copied = ok);
    for (let p = 0; p < P; p++) {  // outward from the mouse, hardest close to it, and a kick every which way, so it bursts
      const dx = ax[p] - mx, dy = ay[p] - my, d = Math.hypot(dx, dy) || 1, s = dpr * (1 + Math.random() * 3 + 160 / (d / dpr + 25));
      const a = Math.random() * 2 * Math.PI, kick = dpr * (1 + Math.random() * 6);
      vx[p] = dx / d * s + Math.cos(a) * kick;
      vy[p] = dy / d * s + Math.sin(a) * kick;
      Cx[p] = Cy[p] = 0;  // pure natural flight until the copy has answered
    }
    requestAnimationFrame(tick);
  };
  const aim = n => {  // the copy answered at frame n: size each correction so the flight ends on its pixel at frame T1
    words = copied; n0 = n; T1 = Math.max(T, n + 40);
    const [tx, ty] = words ? [bx, by] : [ax, ay], G = reach(T1);
    for (let p = 0; p < P; p++) { Cx[p] = tx[p] - ax[p] - vx[p] * G; Cy[p] = ty[p] - ay[p] - vy[p] * G; }
  };
  const tick = now => {
    let n = (now - t0) / (1000 / 60);  // by the clock, so a slow frame never slows the flight
    if (words === null && copied !== null) aim(n);
    if (words !== null) n = Math.min(n, T1);
    const t = words === null ? 0 : (n - n0) / (T1 - n0), G = reach(n), s = ease(t), q = words ? ease((t - 0.25) / 0.35) : 0;
    fp.fill(0);
    for (let p = 0; p < P; p++) {
      const X = Math.round(ax[p] + vx[p] * G + Cx[p] * s), Y = Math.round(ay[p] + vy[p] * G + Cy[p] * s);
      if (X >= 0 && X < W && Y >= 0 && Y < H) fp[Y * W + X] = pack(p, q);
    }
    g.putImageData(frame, 0, 0);
    if (words === null || n < T1) return requestAnimationFrame(tick);
    if (!words) return rest();
    phase = 'said';
    g.putImageData(sImg, 0, 0);  // exactly as drawn; CSS holds it, fades it, and transitionend brings the link back
    cv.classList.add('gone');
  };
  cv.addEventListener('transitionend', () => cv.classList.contains('gone') && rest());
  const near = e => {
    if (!cv.isConnected) return removeEventListener('pointermove', near);
    if (e.pointerType !== 'mouse' || still) return;
    const r = cv.getBoundingClientRect(), k = W / r.width, pad = 6 * dpr;
    mx = (e.clientX - r.left) * k; my = (e.clientY - r.top) * k;
    if (mx < Ax - pad || mx > Ax + Aw + pad || my < Ay - pad || my > Ay + Ah + pad) armed = true;
    else if (armed && phase === 'rest') boom();
  };
  addEventListener('pointermove', near);
  rest();
}
