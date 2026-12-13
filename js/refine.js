// Pulls four roughly tapped corners onto the real edges of the card or paper.
// For each side: sample across the edge, find the strongest brightness step
// (sub-pixel), fit a straight line through those steps, then intersect the
// four lines. A finger tap is often 3-5 px off; a few px at the card turns
// into centimetres far away, so this step matters more than it looks.

import { orderCorners } from './homography.js';

function lum(lab, w, h, x, y) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const g = (xx, yy) => lab[(Math.min(h - 1, Math.max(0, yy)) * w + Math.min(w - 1, Math.max(0, xx))) * 3];
  return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy;
}

function fitLine(pts) {
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p.x, 0) / n, my = pts.reduce((s, p) => s + p.y, 0) / n;
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of pts) { sxx += (p.x - mx) ** 2; syy += (p.y - my) ** 2; sxy += (p.x - mx) * (p.y - my); }
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return { p: { x: mx, y: my }, d: { x: Math.cos(ang), y: Math.sin(ang) } };
}

function intersect(l1, l2) {
  const det = l1.d.x * l2.d.y - l1.d.y * l2.d.x;
  if (Math.abs(det) < 1e-9) return null;
  const t = ((l2.p.x - l1.p.x) * l2.d.y - (l2.p.y - l1.p.y) * l2.d.x) / det;
  return { x: l1.p.x + l1.d.x * t, y: l1.p.y + l1.d.y * t };
}

/**
 * @returns { corners, moved, ok } corners in order TL, TR, BR, BL
 */
export function refineCorners(lab, w, h, tapped, reach = 9) {
  const c = orderCorners(tapped);
  const lines = [];
  let strong = 0;
  for (let i = 0; i < 4; i++) {
    const a = c[i], b = c[(i + 1) % 4];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const t = { x: (b.x - a.x) / len, y: (b.y - a.y) / len }, nrm = { x: -t.y, y: t.x };
    const found = [];
    const samples = Math.max(12, Math.min(60, Math.floor(len / 4)));
    for (let k = 0; k < samples; k++) {
      const f = 0.12 + (0.76 * k) / (samples - 1);
      const base = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
      let best = -1, bestS = 0;
      const prof = [];
      for (let s = -reach; s <= reach; s += 0.5) prof.push(lum(lab, w, h, base.x + nrm.x * s, base.y + nrm.y * s));
      for (let j = 1; j < prof.length - 1; j++) {
        const g = Math.abs(prof[j + 1] - prof[j - 1]);
        if (g > best) { best = g; bestS = j; }
      }
      if (best < 8) continue; // no clear edge here
      // parabola through neighbours for sub-sample peak
      const g0 = Math.abs(prof[Math.max(bestS, 2) - 1] - prof[Math.max(bestS, 2) - 2] ?? 0);
      const g2 = bestS + 2 < prof.length ? Math.abs(prof[bestS + 2] - prof[bestS]) : best;
      const denom = g0 - 2 * best + g2;
      const off = denom !== 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (g0 - g2) / denom)) : 0;
      const s = -reach + (bestS + off) * 0.5;
      found.push({ x: base.x + nrm.x * s, y: base.y + nrm.y * s });
    }
    if (found.length < 6) return { corners: c, moved: 0, ok: false };
    // drop outliers once
    let L = fitLine(found);
    const res = found.map((p) => Math.abs((p.x - L.p.x) * -L.d.y + (p.y - L.p.y) * L.d.x));
    const med = [...res].sort((x, y) => x - y)[res.length >> 1];
    const kept = found.filter((_, k) => res[k] <= Math.max(1, 2.5 * med));
    if (kept.length >= 6) L = fitLine(kept);
    lines.push(L);
    strong++;
  }
  const out = [];
  for (let i = 0; i < 4; i++) {
    const p = intersect(lines[(i + 3) % 4], lines[i]);
    if (!p) return { corners: c, moved: 0, ok: false };
    out.push(p);
  }
  const moved = Math.max(...out.map((p, i) => Math.hypot(p.x - c[i].x, p.y - c[i].y)));
  if (moved > reach * 1.6) return { corners: c, moved, ok: false };
  return { corners: out, moved, ok: strong === 4 };
}
