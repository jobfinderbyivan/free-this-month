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

// The link on a canvas, made of particles: one per screen pixel, so at rest it looks solid. The first time a mouse touches it,
// it explodes and copy() runs; if that copied the link the particles fly together into `said`, which holds, fades, and the
// link comes back; if the copy was refused they fly back into the link. Touch never sets it off; a tap copies (app.js).
// Animates only while something moves: no idle loop.
export function dust(cv, link, said, colour, cap, maxW, copy, still) {
  const dpr = devicePixelRatio || 1, M = Math.round(120 * dpr);  // M: room for the blast around the words
  const [li, lw] = layout(link, colour), [si, sw] = layout(said, colour);
  const lu = Math.min(cap, maxW * 10 / lw) / 10 * dpr, su = Math.min(cap, maxW * 10 / sw) / 10 * dpr;  // long words shrink to fit
  const W = Math.ceil(Math.max(lw * lu, sw * su)) + 2 * M, H = Math.ceil(18 * Math.max(lu, su)) + 2 * M;
  Object.assign(cv, { width: W, height: H });
  Object.assign(cv.style, { width: W / dpr + 'px', height: H / dpr + 'px', margin: -M / dpr + 'px' });
  const g = cv.getContext('2d');
  // Draw some words centred and keep their pixels: [image, pixels, index of every pixel with ink].
  const raster = (items, w, u) => {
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
    const img = g.getImageData(0, 0, W, H), px = new Uint32Array(img.data.buffer), at = [];
    for (let i = 0; i < px.length; i++) if (px[i] >>> 24) at.push(i);
    return [img, px, at];
  };
  const [sImg, sPx, sAt] = raster(si, sw, su), [lImg, lPx, lAt] = raster(li, lw, lu);
  const N1 = lAt.length, N2 = sAt.length, P = Math.max(N1, N2);  // particle i lives at link pixel i % N1; extras overlap until the blast
  const x = new Float32Array(P), y = new Float32Array(P), vx = new Float32Array(P), vy = new Float32Array(P),
    tx = new Float32Array(P), ty = new Float32Array(P), col = new Uint32Array(P);
  let bx0 = W, by0 = H, bx1 = 0, by1 = 0;
  for (const i of lAt) { const X = i % W, Y = i / W | 0; bx0 = Math.min(bx0, X); bx1 = Math.max(bx1, X); by0 = Math.min(by0, Y); by1 = Math.max(by1, Y); }
  const frame = new ImageData(W, H), fp = new Uint32Array(frame.data.buffer);
  let phase = 'rest', f = 0, copied = null, words = false, armed = false, mx = 0, my = 0;
  const rest = () => {
    phase = 'rest';
    armed = false;  // the mouse has to leave before it can go off again
    for (let i = 0; i < P; i++) { const j = lAt[i % N1]; x[i] = j % W; y[i] = j / W | 0; vx[i] = vy[i] = 0; }
    g.putImageData(lImg, 0, 0);
    cv.classList.remove('busy', 'gone');
  };
  const boom = () => {
    phase = 'boom'; f = 0; copied = null;
    cv.classList.add('busy');
    copy().then(ok => copied = ok);
    for (let i = 0; i < P; i++) {  // outward from the mouse, hardest close to it
      const dx = x[i] - mx, dy = y[i] - my, d = Math.hypot(dx, dy) || 1, s = dpr * (1 + Math.random() * 3 + 160 / (d / dpr + 25));
      const a = Math.random() * 2 * Math.PI, kick = dpr * (1 + Math.random() * 6);  // and a kick every which way, so it bursts
      vx[i] = dx / d * s + Math.cos(a) * kick;
      vy[i] = dy / d * s + Math.sin(a) * kick;
      col[i] = lPx[lAt[i % N1]];
    }
    requestAnimationFrame(tick);
  };
  const form = ok => {  // each particle picks a pixel of the words (or of the link again); the ones left over fade out
    phase = 'form'; f = 0; words = ok;
    const [at, px, n] = ok ? [sAt, sPx, N2] : [lAt, lPx, N1], order = Uint32Array.from({ length: P }, (_, i) => i);
    for (let i = P - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [order[i], order[j]] = [order[j], order[i]]; }
    for (let i = 0; i < P; i++) {
      const slot = ok ? order[i] : i;
      if (slot < n || !ok) { const t = at[slot % n]; tx[i] = t % W; ty[i] = t / W | 0; col[i] = px[t]; } else tx[i] = -1;
    }
  };
  const tick = () => {
    f++;
    if (phase === 'boom' && f > 24 && copied !== null) form(copied);
    const fade = phase === 'form' ? Math.max(0, 1 - f / 20) : 1;
    let moving = phase === 'boom' || fade > 0;
    fp.fill(0);
    for (let i = 0; i < P; i++) {
      const loose = phase === 'boom' || tx[i] < 0;
      if (loose) { vx[i] *= 0.9; vy[i] *= 0.9; }
      else {
        vx[i] = (vx[i] + (tx[i] - x[i]) * 0.09) * 0.78;
        vy[i] = (vy[i] + (ty[i] - y[i]) * 0.09) * 0.78;
        if (Math.abs(tx[i] - x[i]) + Math.abs(ty[i] - y[i]) > 0.5) moving = true;
      }
      x[i] += vx[i]; y[i] += vy[i];
      const X = Math.round(x[i]), Y = Math.round(y[i]);
      if (X < 0 || X >= W || Y < 0 || Y >= H) continue;
      if (phase === 'form' && tx[i] < 0) { if (fade) fp[Y * W + X] = (col[i] & 0xffffff) | ((col[i] >>> 24) * fade | 0) << 24; }
      else fp[Y * W + X] = col[i];
    }
    g.putImageData(frame, 0, 0);
    if (moving) return requestAnimationFrame(tick);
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
    if (mx < bx0 - pad || mx > bx1 + pad || my < by0 - pad || my > by1 + pad) armed = true;
    else if (armed && phase === 'rest') boom();
  };
  addEventListener('pointermove', near);
  rest();
}
