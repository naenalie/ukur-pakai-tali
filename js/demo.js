// Draws a fake photo of a string on a table next to a bank card, seen at an
// angle, with a known true length. Used for the "Coba contoh" button and for
// the accuracy tests in tests/. Plain RGBA, no canvas needed.

import { homography, invert, apply } from './homography.js';
import { resample, polyLength } from './trace.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function catmull(points, per = 24) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(i - 1, 0)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(i + 2, points.length - 1)];
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      out.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

export const STRING_COLOURS = {
  merah: [196, 46, 40], biru: [38, 74, 168], putih: [236, 233, 222], hitam: [32, 30, 30], kuning: [226, 178, 34],
};

/**
 * @param o.seed, o.width, o.height, o.tilt (0 = straight above, 1 = strong angle),
 *        o.colour, o.thickness (mm), o.noise, o.table: 'kayu' | 'lantai'
 */
function apart(pts, gap) {
  const step = 8; // every 2 mm
  for (let i = 0; i < pts.length; i += step) for (let j = i + 160; j < pts.length; j += step) {
    if (Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) < gap) return false;
  }
  return true;
}

export function makeScene(o = {}) {
  const r = rng(o.seed ?? 7);
  const W = o.width ?? 960, Hh = o.height ?? 720;
  const PW = 420, PH = 300, RES = 0.5; // table area mm, mm per cell
  const tilt = o.tilt ?? 0.6;
  const thick = o.thickness ?? 3;
  const colour = o.colour ?? STRING_COLOURS.merah;
  const noise = o.noise ?? 7;

  // where the table corners land in the photo (perspective)
  const inset = 120 * tilt;
  const planeCorners = [{ x: 0, y: 0 }, { x: PW, y: 0 }, { x: PW, y: PH }, { x: 0, y: PH }];
  const photoCorners = [
    { x: 60 + inset, y: 50 + inset * 0.4 },
    { x: W - 60 - inset * 0.7, y: 40 + inset * 0.55 },
    { x: W - 30, y: Hh - 30 },
    { x: 30 + inset * 0.15, y: Hh - 45 },
  ];
  const toPhoto = homography(planeCorners, photoCorners);
  const toPlane = invert(toPhoto);

  // card: 85.6 x 53.98 mm, a little rotated
  const ang = (r() - 0.5) * 0.5, cx = 70, cy = 60;
  const cardPlane = [[-42.8, -26.99], [42.8, -26.99], [42.8, 26.99], [-42.8, 26.99]].map(([x, y]) => ({
    x: cx + x * Math.cos(ang) - y * Math.sin(ang), y: cy + x * Math.sin(ang) + y * Math.cos(ang),
  }));

  // the string: a smooth wandering curve, the measured part ends at a pen mark
  // As the app asks, the string lies in loose waves: no strand closer than
  // 15 mm to another (unless o.loop, which tests a string that crosses itself)
  let dense;
  for (let tries = 0; tries < 40; tries++) {
    const ctrl = [];
    const nCtrl = 7 + Math.floor(r() * 3);
    for (let i = 0; i < nCtrl; i++) {
      ctrl.push({ x: 150 + (i / (nCtrl - 1)) * 230 + (r() - 0.5) * 30, y: 40 + r() * 220 });
    }
    if (o.loop) ctrl.splice(3, 0, { x: ctrl[3].x - 60, y: ctrl[2].y + 40 });
    dense = resample(catmull(ctrl, 40), 0.25);
    if (o.loop || apart(dense, 15)) break;
  }
  const total = polyLength(dense);
  const markAt = total * (0.82 + r() * 0.1);
  let acc = 0, markIdx = dense.length - 1;
  for (let i = 1; i < dense.length; i++) {
    acc += Math.hypot(dense[i].x - dense[i - 1].x, dense[i].y - dense[i - 1].y);
    if (acc >= markAt) { markIdx = i; break; }
  }
  const trueMm = acc;

  // rasterise table plane
  const GW = Math.ceil(PW / RES), GH = Math.ceil(PH / RES);
  const kind = new Uint8Array(GW * GH); // 0 table, 1 string, 2 mark, 3 card, 4 card band
  const stamp = (p, rad, k) => {
    const x0 = Math.floor((p.x - rad) / RES), x1 = Math.ceil((p.x + rad) / RES);
    const y0 = Math.floor((p.y - rad) / RES), y1 = Math.ceil((p.y + rad) / RES);
    for (let y = Math.max(0, y0); y <= Math.min(GH - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(GW - 1, x1); x++) {
      if ((x * RES - p.x) ** 2 + (y * RES - p.y) ** 2 <= rad * rad) kind[y * GW + x] = k;
    }
  };
  // card first (string may lie over it)
  const inCard = (q) => {
    for (let i = 0; i < 4; i++) {
      const a = cardPlane[i], b = cardPlane[(i + 1) % 4];
      if ((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x) < 0) return false;
    }
    return true;
  };
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const q = { x: x * RES, y: y * RES };
    if (inCard(q)) {
      // band near the top long edge
      const a = cardPlane[0], b = cardPlane[1];
      const d = ((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x)) / 85.6;
      kind[y * GW + x] = d > 8 && d < 18 ? 4 : 3;
    }
  }
  for (const p of resample(dense, RES * 0.8)) stamp(p, thick / 2, 1);
  stamp(dense[markIdx], thick * 0.9, 2);

  const img = { w: W, h: Hh, data: new Uint8ClampedArray(W * Hh * 4) };
  const table = o.table === 'lantai' ? [200, 196, 188] : [176, 128, 84];
  const colourAt = (q) => {
    let c;
    if (q.x < 0 || q.y < 0 || q.x >= PW || q.y >= PH) c = [70, 64, 58];
    else {
      let k = kind[Math.round(q.y / RES) * GW + Math.round(q.x / RES)];
      if (k === 3 || k === 4 || k === 0) {
        // card drawn from its exact outline, not the 0.5 mm grid, so its
        // edges sit where a real card's would
        if (inCard(q)) {
          const a = cardPlane[0], b = cardPlane[1];
          const d = ((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x)) / 85.6;
          k = d > 8 && d < 18 ? 4 : 3;
        } else if (k !== 0) k = 0;
      }
      if (k === 1) c = colour;
      else if (k === 2) c = [28, 28, 30];
      else if (k === 3) c = [238, 238, 232];
      else if (k === 4) c = [40, 70, 150];
      else {
        const grain = o.table === 'lantai'
          ? ((Math.floor(q.x / 60) + Math.floor(q.y / 60)) % 2 ? 6 : -6)
          : 14 * Math.sin(q.y * 0.21 + 3 * Math.sin(q.x * 0.013)) + 6 * Math.sin(q.y * 1.3);
        c = table.map((v) => v + grain);
      }
    }
    return c;
  };
  // each pixel averages 2x2 samples, like the slight blur of a real lens
  const OFF = [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]];
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    const c = [0, 0, 0];
    for (const [ox, oy] of OFF) {
      const cc = colourAt(apply(toPlane, { x: x + ox, y: y + oy }));
      c[0] += cc[0] / 4; c[1] += cc[1] / 4; c[2] += cc[2] / 4;
    }
    const shade = 1 - 0.18 * (y / Hh) * (x / W);
    const i = (y * W + x) * 4;
    for (let k = 0; k < 3; k++) img.data[i + k] = c[k] * shade + (r() - 0.5) * 2 * noise;
    img.data[i + 3] = 255;
  }

  const jitter = (p, s = 1.5) => ({ x: p.x + (r() - 0.5) * 2 * s, y: p.y + (r() - 0.5) * 2 * s });
  return {
    img,
    cardCorners: cardPlane.map((p) => jitter(apply(toPhoto, p))),
    cardTrue: cardPlane.map((p) => apply(toPhoto, p)),
    a: jitter(apply(toPhoto, dense[0]), 2),
    b: jitter(apply(toPhoto, dense[markIdx]), 2),
    trueMm,
    stringPlane: dense.slice(0, markIdx + 1),
    toPhoto,
  };
}
