// Finds the string between two taps and measures it.
//  1. first pass: cheapest path where pixels look like the tapped colour
//  2. learn a colour model of the string (pixels on the path) and of the
//     table around it (pixels beside the path), score every pixel with the
//     probability that it is string, and search again with that cost
//  3. pull the path to the middle of the string, cut it at the two taps,
//     map it to the table plane with the card homography, add up the length.
// Works on plain {w, h, data: RGBA} so it runs the same in node tests.

import { apply } from './homography.js';

// ---------- colour ----------
function srgb(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
const LIN = new Float32Array(256).map((_, i) => srgb(i));
function labOf(r, g, b) {
  const R = LIN[r], G = LIN[g], B = LIN[b];
  let x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
  let y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  let z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = f(x); y = f(y); z = f(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export function toLab(img) {
  const n = img.w * img.h, lab = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const [L, a, b] = labOf(img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]);
    lab[i * 3] = L; lab[i * 3 + 1] = a; lab[i * 3 + 2] = b;
  }
  return lab;
}

// ---------- shortest path ----------
class Heap {
  constructor(cap) { this.k = new Float64Array(cap); this.v = new Int32Array(cap); this.n = 0; }
  push(key, val) {
    let i = this.n++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.k[p] <= key) break;
      this.k[i] = this.k[p]; this.v[i] = this.v[p]; i = p;
    }
    this.k[i] = key; this.v[i] = val;
  }
  pop() {
    const top = this.v[0], key = this.k[--this.n], val = this.v[this.n];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= this.n) break;
      if (c + 1 < this.n && this.k[c + 1] < this.k[c]) c++;
      if (this.k[c] >= key) break;
      this.k[i] = this.k[c]; this.v[i] = this.v[c]; i = c;
    }
    this.k[i] = key; this.v[i] = val;
    return top;
  }
}

/** Dijkstra on the 8-connected pixel grid. cost: Float32Array per pixel. */
export function cheapestPath(w, h, cost, s, t) {
  const n = w * h, distA = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1);
  const heap = new Heap(n * 4);
  const si = s.y * w + s.x, ti = t.y * w + t.x;
  distA[si] = 0; heap.push(0, si);
  const D = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  while (heap.n) {
    const key = heap.k[0], i = heap.pop();
    if (key > distA[i]) continue;
    if (i === ti) break;
    const x = i % w, y = (i - x) / w;
    for (const [dx, dy, len] of D) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      const nd = key + len * 0.5 * (cost[i] + cost[j]);
      if (nd < distA[j]) { distA[j] = nd; prev[j] = i; heap.push(nd, j); }
    }
  }
  if (prev[ti] === -1 && si !== ti) throw new Error('jalur tali tidak ditemukan');
  const path = [];
  for (let i = ti; i !== -1; i = prev[i]) path.push({ x: i % w, y: Math.floor(i / w) });
  return path.reverse();
}

// ---------- colour models ----------
function gaussian(samples) {
  const m = [0, 0, 0], v = [0, 0, 0];
  for (const s of samples) for (let k = 0; k < 3; k++) m[k] += s[k] / samples.length;
  for (const s of samples) for (let k = 0; k < 3; k++) v[k] += (s[k] - m[k]) ** 2 / samples.length;
  return { m, v: v.map((x, k) => Math.max(x, k === 0 ? 16 : 9)) };
}
function logpdf(g, L, a, b) {
  const d0 = L - g.m[0], d1 = a - g.m[1], d2 = b - g.m[2];
  return -0.5 * (d0 * d0 / g.v[0] + d1 * d1 / g.v[1] + d2 * d2 / g.v[2]) - 0.5 * Math.log(g.v[0] * g.v[1] * g.v[2]);
}
function kmeans(samples, k = 3, iters = 8) {
  let cents = samples.filter((_, i) => i % Math.max(1, Math.floor(samples.length / k)) === 0).slice(0, k);
  let groups = [];
  for (let it = 0; it < iters; it++) {
    groups = cents.map(() => []);
    for (const s of samples) {
      let best = 0, bd = Infinity;
      cents.forEach((c, ci) => { const d = (s[0] - c[0]) ** 2 + (s[1] - c[1]) ** 2 + (s[2] - c[2]) ** 2; if (d < bd) { bd = d; best = ci; } });
      groups[best].push(s);
    }
    cents = groups.map((g, i) => (g.length ? [0, 1, 2].map((d) => g.reduce((t, s) => t + s[d], 0) / g.length) : cents[i]));
  }
  return groups.filter((g) => g.length > 4).map(gaussian);
}

const px = (lab, w, x, y) => { const i = (y * w + x) * 3; return [lab[i], lab[i + 1], lab[i + 2]]; };

function snap(lab, w, h, p, ref, r = 10) {
  let best = { x: Math.round(p.x), y: Math.round(p.y) }, bd = Infinity;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const x = Math.round(p.x) + dx, y = Math.round(p.y) + dy;
    if (x < 0 || y < 0 || x >= w || y >= h || dx * dx + dy * dy > r * r) continue;
    const c = px(lab, w, x, y);
    const d = (c[0] - ref[0]) ** 2 + (c[1] - ref[1]) ** 2 + (c[2] - ref[2]) ** 2 + 0.5 * (dx * dx + dy * dy);
    if (d < bd) { bd = d; best = { x, y }; }
  }
  return best;
}

/** Resample a polyline every `step` units. */
export function resample(pts, step) {
  const out = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    let a = pts[i - 1]; const b = pts[i];
    let seg = Math.hypot(b.x - a.x, b.y - a.y);
    while (carry + seg >= step) {
      const t = (step - carry) / seg;
      a = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      out.push(a); seg = Math.hypot(b.x - a.x, b.y - a.y); carry = 0;
    }
    carry += seg;
  }
  const last = pts[pts.length - 1];
  if (Math.hypot(last.x - out[out.length - 1].x, last.y - out[out.length - 1].y) > 1e-6) out.push(last);
  return out;
}

export function polyLength(pts) {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return s;
}

/**
 * Evens out lighting: each pixel's lightness minus the mean lightness of the
 * (2r+1)^2 block around it, plus the photo's mean. A shadow or a lamp's
 * fall-off moves string and table together, so this keeps the string's colour
 * the same from one end to the other. Returns a new Lab array.
 */
export function flatten(lab, w, h, r) {
  const n = w * h, out = new Float32Array(lab);
  const I = new Float64Array((w + 1) * (h + 1));
  let total = 0;
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += lab[(y * w + x) * 3];
      I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row;
    }
    total += row;
  }
  const mean = total / n;
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const sum = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0];
      out[(y * w + x) * 3] = lab[(y * w + x) * 3] - sum / ((y1 - y0) * (x1 - x0)) + mean;
    }
  }
  return out;
}

/**
 * Measure the string between two taps.
 * @param img {w,h,data}  photo (RGBA)
 * @param H photo->table homography (mm), from photoToTable
 * @param a, b taps (photo pixels) at the two ends of the measured stretch
 * @param opts.lab optional precomputed Lab image
 */
export function measureString(img, H, a, b, opts = {}) {
  const { w, h } = img;
  const lab = flatten(opts.lab ?? toLab(img), w, h, 24);
  // string colour: around each tap, the pixels least like their own
  // surroundings (a ring 14-24 px out). Scoring against the ring and not the
  // whole photo keeps a light string on a light floor apart from the dark
  // edges of the photo. A pixel's score is its distance to the 30th
  // percentile of the ring, so the string crossing the ring does not count.
  const d2 = (u, v) => (u[0] - v[0]) ** 2 + (u[1] - v[1]) ** 2 + (u[2] - v[2]) ** 2;
  const rings = [];
  const cands = [a, b].map((p) => {
    const ring = [];
    for (let dy = -24; dy <= 24; dy += 2) for (let dx = -24; dx <= 24; dx += 2) {
      const r2 = dx * dx + dy * dy;
      if (r2 < 196 || r2 > 576) continue;
      const x = Math.round(p.x) + dx, y = Math.round(p.y) + dy;
      if (x >= 0 && y >= 0 && x < w && y < h) ring.push(px(lab, w, x, y));
    }
    rings.push(...ring);
    const local = [];
    for (let dy = -9; dy <= 9; dy++) for (let dx = -9; dx <= 9; dx++) {
      const x = Math.round(p.x) + dx, y = Math.round(p.y) + dy;
      if (x < 0 || y < 0 || x >= w || y >= h || dx * dx + dy * dy > 81) continue;
      const c = px(lab, w, x, y);
      const ds = ring.map((r) => d2(c, r)).sort((u, v) => u - v);
      local.push({ c, score: ds[Math.floor(ds.length * 0.3)] });
    }
    local.sort((u, v) => v.score - u.score);
    return local.slice(0, Math.max(6, Math.floor(local.length * 0.08))).map((q) => q.c);
  });
  // The first tap is the free end of the string, so its colour leads. The
  // second tap usually sits on a pen mark or knot: only its pixels that look
  // like the first end's colour are used.
  const ref0 = cands[0].map((c) => c).sort((u, v) => u[0] - v[0])[cands[0].length >> 1];
  const spread = Math.max(64, ...cands[0].map((c) => d2(c, ref0)).sort((u, v) => u - v).slice(0, Math.ceil(cands[0].length * 0.6)).slice(-1));
  const near = [...cands[0], ...cands[1].filter((c) => d2(c, ref0) <= spread)];
  const ref = gaussian(near).m;
  const s = snap(lab, w, h, a, ref), t = snap(lab, w, h, b, ref);
  // table colour: median of the rings
  const bg = [0, 1, 2].map((k) => rings.map((r) => r[k]).sort((u, v) => u - v)[rings.length >> 1]);
  const contrast = Math.hypot(ref[0] - bg[0], ref[1] - bg[1], ref[2] - bg[2]);
  const tau = Math.max(10, contrast * 0.5);

  const n = w * h;
  const cost = new Float32Array(n);
  // distance to the string colour, then the smallest of each 3x3 block, so a
  // thin string whose edge pixels are blended with the table stays one cheap
  // unbroken line. The penalty is steep: a string can be four times longer
  // than the straight line between its ends.
  const dist = new Float32Array(n);
  for (let i = 0; i < n; i++) dist[i] = Math.hypot(lab[i * 3] - ref[0], lab[i * 3 + 1] - ref[1], lab[i * 3 + 2] - ref[2]) / tau;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let m = dist[y * w + x];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < w && yy < h && dist[yy * w + xx] < m) m = dist[yy * w + xx];
    }
    cost[y * w + x] = 1 + 300 * Math.min(1, m * m);
  }
  let path = cheapestPath(w, h, cost, s, t);

  // ---- learn the string and the table around it ----
  const on = [], off = [];
  const coarse = resample(path, 3);
  for (let i = 0; i < coarse.length; i++) {
    const p = coarse[i], q = coarse[Math.min(i + 1, coarse.length - 1)], o = coarse[Math.max(i - 1, 0)];
    on.push(px(lab, w, Math.round(p.x), Math.round(p.y)));
    let tx = q.x - o.x, ty = q.y - o.y; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
    for (const dist of [9, 14, 20]) for (const sg of [-1, 1]) {
      const x = Math.round(p.x - ty * dist * sg), y = Math.round(p.y + tx * dist * sg);
      if (x >= 0 && y >= 0 && x < w && y < h) off.push(px(lab, w, x, y));
    }
  }
  // trim blended edge pixels so the string model stays tight
  const med = [0, 1, 2].map((k) => on.map((c) => c[k]).sort((u, v) => u - v)[on.length >> 1]);
  const S = gaussian(on.map((c) => ({ c, d: d2(c, med) })).sort((u, v) => u.d - v.d).slice(0, Math.max(10, Math.floor(on.length * 0.7))).map((q) => q.c));
  // the table is sampled beside the path and over the whole photo, so every
  // shade of a patterned floor is in the model
  for (let y = 4; y < h; y += Math.max(3, h >> 6)) for (let x = 4; x < w; x += Math.max(3, w >> 6)) off.push(px(lab, w, x, y));
  // keep table samples that do not look like the string (the string may loop back nearby)
  const offClean = off.filter((c) => logpdf(S, ...c) < logpdf(S, ...S.m) - 6);
  const Bs = kmeans(offClean.length > 20 ? offClean : off, 4);
  const prior = Math.log(0.15 / 0.85);
  const prob = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const L = lab[i * 3], A = lab[i * 3 + 1], Bb = lab[i * 3 + 2];
    let lb = -Infinity;
    for (const g of Bs) lb = Math.max(lb, logpdf(g, L, A, Bb));
    const z = logpdf(S, L, A, Bb) - lb + prior;
    const pS = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
    prob[i] = pS;
    // both passes have to agree: the colour distance keeps the path off a
    // table that only looks a little like the string
    cost[i] = 0.5 * cost[i] + 60 * (1 - pS) * (1 - pS);
  }
  path = cheapestPath(w, h, cost, s, t);

  // ---- pull to the middle of the string ----
  const fine = resample(path, 2).map((p) => {
    let sx = 0, sy = 0, sw = 0;
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      if (dx * dx + dy * dy > 16) continue;
      const x = Math.round(p.x) + dx, y = Math.round(p.y) + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const wt = prob[y * w + x] ** 2;
      sx += wt * x; sy += wt * y; sw += wt;
    }
    return sw > 0.5 ? { x: sx / sw, y: sy / sw } : p;
  });
  // the ends are where the person tapped (the free end and the middle of the
  // pen mark), as long as the tap is close to the string; the snapped pixel
  // sits at the edge of a pen mark, not its middle
  // cut the path where it passes closest to the tap, so a path that runs on
  // past the pen mark and back does not count twice
  const nearest = (tap, from, to) => {
    let bi = from, bd = Infinity;
    for (let i = from; i !== to; i += Math.sign(to - from)) {
      const d = Math.hypot(fine[i].x - tap.x, fine[i].y - tap.y);
      if (d < bd) { bd = d; bi = i; }
    }
    return { i: bi, d: bd };
  };
  const span = Math.min(12, fine.length >> 2);
  const head = nearest(a, 0, span), tail = nearest(b, fine.length - 1, fine.length - 1 - span);
  const centre = [
    head.d < 12 ? { x: a.x, y: a.y } : s,
    ...fine.slice(head.d < 12 ? head.i + 1 : 1, tail.d < 12 ? tail.i : fine.length - 1),
    tail.d < 12 ? { x: b.x, y: b.y } : t,
  ];

  // a light [1 4 6 4 1] blur along the path (about 2 px) takes out the
  // pixel-step wobble, which otherwise adds about 1% to the length
  const calm = centre.map((p, i) => {
    if (i < 2 || i > centre.length - 3) return p;
    const k = [1, 4, 6, 4, 1];
    let x = 0, y = 0;
    for (let j = -2; j <= 2; j++) { x += k[j + 2] * centre[i + j].x; y += k[j + 2] * centre[i + j].y; }
    return { x: x / 16, y: y / 16 };
  });
  const onTable = calm.map((p) => apply(H, p));
  // the centred path is already smooth at 2 px spacing; resampling or extra
  // smoothing cuts the inside of curves and measured 1-2% short in tests
  const mm = polyLength(onTable);

  let conf = 0;
  for (const p of path) conf += prob[p.y * w + p.x];
  conf /= path.length;

  return { mm, cm: mm / 10, path: calm, start: s, end: t, confidence: conf, prob, stringColour: S.m };
}
