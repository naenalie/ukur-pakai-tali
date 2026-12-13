import test from 'node:test';
import assert from 'node:assert/strict';
import { makeScene, STRING_COLOURS } from '../js/demo.js';
import { measureString, toLab } from '../js/trace.js';
import { refineCorners } from '../js/refine.js';
import { photoToTable, REFERENCES, apply, homography, orderCorners } from '../js/homography.js';

test('homography maps the card back to its size', () => {
  const H = homography([{ x: 10, y: 10 }, { x: 200, y: 20 }, { x: 210, y: 140 }, { x: 5, y: 120 }], [{ x: 0, y: 0 }, { x: 85.6, y: 0 }, { x: 85.6, y: 54 }, { x: 0, y: 54 }]);
  const p = apply(H, { x: 210, y: 140 });
  assert.ok(Math.abs(p.x - 85.6) < 1e-6 && Math.abs(p.y - 54) < 1e-6);
});

test('corner order does not depend on tap order', () => {
  const c = [{ x: 200, y: 20 }, { x: 5, y: 120 }, { x: 10, y: 10 }, { x: 210, y: 140 }];
  const o = orderCorners(c);
  assert.deepEqual(o.map((p) => p.x), [10, 200, 210, 5]);
});

const cases = [
  { seed: 1, tilt: 0.0 }, { seed: 2, tilt: 0.5 }, { seed: 3, tilt: 0.9 },
  { seed: 4, tilt: 0.6, colour: STRING_COLOURS.biru }, { seed: 5, tilt: 0.6, colour: STRING_COLOURS.putih, table: 'lantai' },
  { seed: 6, tilt: 0.6, thickness: 1.8 }, { seed: 8, tilt: 0.7, noise: 16 }, { seed: 9, tilt: 0.4, colour: STRING_COLOURS.kuning },
];

for (const c of cases) {
  test(`string length within 3% (${JSON.stringify(c)})`, () => {
    const s = makeScene(c);
    const lab = toLab(s.img);
    const ref = refineCorners(lab, s.img.w, s.img.h, s.cardCorners);
    assert.ok(ref.ok, 'card edges found');
    const H = photoToTable(ref.corners, REFERENCES.kartu);
    const r = measureString(s.img, H, s.a, s.b, { lab });
    const err = (r.mm - s.trueMm) / s.trueMm;
    console.log(`  true ${(s.trueMm / 10).toFixed(1)} cm, measured ${r.cm.toFixed(1)} cm, error ${(err * 100).toFixed(2)}%, confidence ${r.confidence.toFixed(2)}`);
    assert.ok(Math.abs(err) < 0.03, `error ${(err * 100).toFixed(2)}%`);
  });
}
