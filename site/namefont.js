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

// Something dust() can be made of: [width, height in CSS px, paint(g) drawing it from 0,0 in CSS px, keep its own colours?].
// Words in the bubble letters, at cap height `cap` px, shrunk to fit maxW:
export function wordsArt(s, cap, maxW) {
  const [items, w] = layout(s, () => '#fff'), u = Math.min(cap, maxW * 10 / w) / 10;
  return [w * u, 18 * u, g => {
    for (const [x, k, d, c] of items) {
      g.save();
      g.translate((PAD + x) * u, (5 + 10 - 10 * k) * u);
      g.scale(u * k, u * k);
      const p = new Path2D(d);
      g.globalCompositeOperation = 'source-over';
      g.lineWidth = OUT / k; g.strokeStyle = c; g.stroke(p);
      g.globalCompositeOperation = 'destination-out';  // the hollow is see-through, so flying bits never show a page-coloured hole
      g.lineWidth = IN / k; g.stroke(p);
      g.restore();
    }
  }, false];
}

// A shape on a canvas, made of particles: one per screen pixel, so at rest it looks solid. Words are pastels, every dot its own.
// Everything about the two forms (a: the link or the share button, b: the words it becomes) is worked out here, when it is made:
// - Pairing: both forms' pixels are ordered left to right (top to bottom within a column), and particle p sits the same
//   fraction p/P of the way through both. That is the quantile coupling, the optimal way to carry one spread onto another along
//   a line, so the left of one becomes the left of the other.
// - Colour: words as the link are a pastel rainbow left to right with a ripple; the words it becomes a shifted rainbow on a
//   slant; every dot jittered. A form that keeps its own colours (the button) starts as drawn.
// The first time a mouse (in the app, a finger too) touches it, or a tap or click lands on it (through the blow(x, y) this returns), it explodes and copy()
// runs. Each particle's flight is its natural one, the burst slowed by drag (after n frames it has gone v(1-d^n)/(1-d)) and
// twirled about the blast's centre, plus a correction C*ease(t) that starts at nothing, grows smoothly and is sized so the particle lands on its own pixel of the words
// at the last frame and stops there. Its colour switches fast, mid-flight, on the same curve. If the copy was refused, the
// target is the first form again and the words never show. The words hold and fade (CSS), then gone() is called: it does not
// come back. Nothing runs while it is still.
export function dust(cv, a, b, copy, still, gone) {
  const dpr = devicePixelRatio || 1, M = Math.round(140 * dpr);  // M: room for the blast around it
  const W = Math.ceil(Math.max(a[0], b[0]) * dpr) + 2 * M, H = Math.ceil(Math.max(a[1], b[1]) * dpr) + 2 * M;
  Object.assign(cv, { width: W, height: H });
  Object.assign(cv.style, { width: W / dpr + 'px', height: H / dpr + 'px', margin: -M / dpr + 'px' });
  const g = cv.getContext('2d');
  // Paint a form centred; return the index of every inked pixel, column by column, and the pixels themselves.
  const shape = ([w, h, paint]) => {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    g.setTransform(dpr, 0, 0, dpr, Math.round((W - w * dpr) / 2), Math.round((H - h * dpr) / 2));
    g.lineCap = g.lineJoin = 'round';
    paint(g);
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
  const [A, aPx] = shape(a), [B, bPx] = shape(b), [Ax, Ay, Aw, Ah] = box(A), [Bx, By, Bw, Bh] = box(B);
  const N1 = A.length, N2 = B.length, P = Math.max(N1, N2), h0 = Math.random() * 360, own = a[3];
  const ax = new Float32Array(P), ay = new Float32Array(P), bx = new Float32Array(P), by = new Float32Array(P),
    cA = new Float32Array(P * 4), dC = new Float32Array(P * 4);  // colour in the first form, and how far it moves to the words', per channel
  for (let p = 0; p < P; p++) {
    const ia = A[p * N1 / P | 0], ib = B[p * N2 / P | 0], v = aPx[ia];
    ax[p] = ia % W; ay[p] = ia / W | 0; bx[p] = ib % W; by[p] = ib / W | 0;
    const ua = (ax[p] - Ax) / Aw, va = (ay[p] - Ay) / Ah, ub = (bx[p] - Bx) / Bw, vb = (by[p] - By) / Bh, j = Math.random() - 0.5, k = Math.random() - 0.5;
    const ca = own ? [v & 255, v >> 8 & 255, v >> 16 & 255, 0] : rgb(0.86 + 0.04 * k, 0.085, h0 + 320 * ua + 25 * Math.sin(2 * Math.PI * va) + 12 * j),
      cb = rgb(0.84 + 0.04 * k, 0.095, h0 + 70 + 260 * ub + 70 * vb + 12 * j);
    ca[3] = v >>> 24; cb[3] = bPx[ib] >>> 24;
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
  const twist = n => (1 - D ** n) ** 3;  // how far the twirl has turned: next to nothing while it bursts, then it swirls and winds down
  const vx = new Float32Array(P), vy = new Float32Array(P), Cx = new Float32Array(P), Cy = new Float32Array(P), spin = new Float32Array(P);
  let phase = 'rest', t0 = 0, n0 = 0, T1 = T, words = null, copied = null, armed = false, mx = 0, my = 0, ox = 0, oy = 0;
  // The twirl: the natural flight turns about the blast's centre (ox, oy) by spin[p] * twist(n), so it bursts first and swirls after.
  // Where particle p would be by its natural flight alone at frame n, and the correction's share s:
  const at = (p, G, turn, s) => {
    const rx = ax[p] + vx[p] * G - ox, ry = ay[p] + vy[p] * G - oy, c = Math.cos(spin[p] * turn), sn = Math.sin(spin[p] * turn);
    return [ox + rx * c - ry * sn + Cx[p] * s, oy + rx * sn + ry * c + Cy[p] * s];
  };
  const rest = () => {
    phase = 'rest';
    armed = false;  // the mouse has to leave before it can go off again
    g.putImageData(lImg, 0, 0);
    cv.classList.remove('busy', 'gone');
  };
  const done = () => {
    phase = 'said';
    g.putImageData(sImg, 0, 0);  // exactly as drawn; CSS holds it and fades it out, and transitionend calls gone()
    cv.classList.add('gone');
  };
  const boom = () => {
    phase = 'fly'; t0 = performance.now(); words = copied = null;
    cv.classList.add('busy');
    if (still) return copy().then(ok => ok ? done() : rest());  // reduced motion: no blast, just the words
    copy().then(ok => copied = ok);
    ox = mx; oy = my;
    const way = Math.random() < 0.5 ? -1 : 1;  // which way it twirls
    for (let p = 0; p < P; p++) {  // outward from the mouse, hardest close to it, and a kick every which way, so it bursts
      const dx = ax[p] - mx, dy = ay[p] - my, d = Math.hypot(dx, dy) || 1, s = dpr * (1 + Math.random() * 3 + 160 / (d / dpr + 25));
      const a = Math.random() * 2 * Math.PI, kick = dpr * (1 + Math.random() * 6);
      vx[p] = dx / d * s + Math.cos(a) * kick;
      vy[p] = dy / d * s + Math.sin(a) * kick;
      spin[p] = way * 3.2 * 60 / (d / dpr + 60);  // a whirlpool: up to about half a turn near the centre, less further out
      Cx[p] = Cy[p] = 0;  // pure natural flight until the copy has answered
    }
    requestAnimationFrame(tick);
  };
  const aim = n => {  // the copy answered at frame n: size each correction so the flight ends on its pixel at frame T1
    words = copied; n0 = n; T1 = Math.max(T, n + 40);
    const [tx, ty] = words ? [bx, by] : [ax, ay], G = reach(T1), turn = twist(T1);
    for (let p = 0; p < P; p++) { Cx[p] = Cy[p] = 0; const [X, Y] = at(p, G, turn, 0); Cx[p] = tx[p] - X; Cy[p] = ty[p] - Y; }
  };
  const tick = now => {
    let n = (now - t0) / (1000 / 60);  // by the clock, so a slow frame never slows the flight
    if (words === null && copied !== null) aim(n);
    if (words !== null) n = Math.min(n, T1);
    const t = words === null ? 0 : (n - n0) / (T1 - n0), G = reach(n), turn = twist(n), s = ease(t), q = words ? ease((t - 0.25) / 0.35) : 0;
    fp.fill(0);
    for (let p = 0; p < P; p++) {
      const [x, y] = at(p, G, turn, s), X = Math.round(x), Y = Math.round(y);
      if (X >= 0 && X < W && Y >= 0 && Y < H) fp[Y * W + X] = pack(p, q);
    }
    g.putImageData(frame, 0, 0);
    if (words === null || n < T1) return requestAnimationFrame(tick);
    if (!words) return rest();
    done();
  };
  cv.addEventListener('transitionend', () => cv.classList.contains('gone') && gone());
  const app = !!window.__TAURI__;  // in the app a finger counts too: pressing it or sliding onto it, since the app can always copy
  const near = e => {
    if (!cv.isConnected) return removeEventListener('pointermove', near), removeEventListener('pointerdown', near), removeEventListener('touchmove', slide);
    if (e.pointerType !== 'mouse' && !app || still) return;
    const r = cv.getBoundingClientRect(), k = W / r.width, pad = 6 * dpr;
    mx = (e.clientX - r.left) * k; my = (e.clientY - r.top) * k;
    if (mx < Ax - pad || mx > Ax + Aw + pad || my < Ay - pad || my > Ay + Ah + pad) armed = true;
    else if (armed && phase === 'rest') boom();
  };
  // A finger moving up or down is a scroll: the browser takes the pointer (pointercancel), but touch moves still come.
  const slide = e => near(e.touches[0]);
  addEventListener('pointermove', near);
  if (app) addEventListener('pointerdown', near), addEventListener('touchmove', slide, { passive: true });
  rest();
  armed = true;  // a mouse already on it when it appears (the share button takes the tick's place) sets it off with its first move
  return (cx, cy) => {  // a tap or click: from where it landed, or from the middle for a key press
    if (phase !== 'rest') return;
    const r = cv.getBoundingClientRect(), k = W / r.width;
    [mx, my] = cx || cy ? [(cx - r.left) * k, (cy - r.top) * k] : [Ax + Aw / 2, Ay + Ah / 2];
    boom();
  };
}
