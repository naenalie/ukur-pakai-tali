// Plane homography from four point pairs. Maps photo pixels to millimetres on
// the table, so a photo taken at an angle still gives true lengths.

function solve(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-12) throw new Error('titik kartu segaris');
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/** H such that dst ~ H * src, as a flat array of 9 (h33 = 1). */
export function homography(src, dst) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i], { x: u, y: v } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  return [...solve(A, b), 1];
}

export function apply(H, p) {
  const w = H[6] * p.x + H[7] * p.y + H[8];
  return { x: (H[0] * p.x + H[1] * p.y + H[2]) / w, y: (H[3] * p.x + H[4] * p.y + H[5]) / w };
}

export function invert(H) {
  const [a, b, c, d, e, f, g, h, i] = H;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  const inv = [
    A, -(b * i - c * h), b * f - c * e,
    B, a * i - c * g, -(a * f - c * d),
    C, -(a * h - b * g), a * e - b * d,
  ].map((v) => v / det);
  return inv.map((v) => v / inv[8]);
}

/** Put four tapped corners in order: top-left, top-right, bottom-right, bottom-left. */
export function orderCorners(pts) {
  const cx = pts.reduce((s, p) => s + p.x, 0) / 4;
  const cy = pts.reduce((s, p) => s + p.y, 0) / 4;
  const sorted = [...pts].sort((p, q) => Math.atan2(p.y - cy, p.x - cx) - Math.atan2(q.y - cy, q.x - cx));
  // atan2 order starts near -pi (left); rotate so the first is the one with smallest x+y
  let start = 0;
  sorted.forEach((p, i) => { if (p.x + p.y < sorted[start].x + sorted[start].y) start = i; });
  return [...sorted.slice(start), ...sorted.slice(0, start)];
}

export const REFERENCES = {
  kartu: { nama: 'Kartu ATM / KTP', w: 85.6, h: 53.98 },
  a4: { nama: 'Kertas A4', w: 297, h: 210 },
};

/**
 * Photo -> table homography from the tapped reference corners. The longer
 * edge in the photo is taken as the long side of the reference.
 */
export function photoToTable(corners, ref) {
  const [tl, tr, br, bl] = orderCorners(corners);
  const d = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
  const across = (d(tl, tr) + d(bl, br)) / 2, down = (d(tl, bl) + d(tr, br)) / 2;
  const [W, Hh] = across >= down ? [ref.w, ref.h] : [ref.h, ref.w];
  return homography([tl, tr, br, bl], [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: Hh }, { x: 0, y: Hh }]);
}
