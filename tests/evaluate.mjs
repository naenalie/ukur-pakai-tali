// Runs the measurement on many synthetic photos and prints a table for the
// README. node tests/evaluate.mjs
import { makeScene, STRING_COLOURS } from '../js/demo.js';
import { toLab, measureString } from '../js/trace.js';
import { refineCorners } from '../js/refine.js';
import { photoToTable, REFERENCES } from '../js/homography.js';

const groups = [
  ['kayu, tali merah, foto lurus', { tilt: 0 }],
  ['kayu, tali merah, miring sedang', { tilt: 0.5 }],
  ['kayu, tali merah, miring kuat', { tilt: 0.9 }],
  ['kayu, tali biru', { tilt: 0.6, colour: STRING_COLOURS.biru }],
  ['kayu, tali kuning', { tilt: 0.6, colour: STRING_COLOURS.kuning }],
  ['lantai terang, tali putih', { tilt: 0.6, colour: STRING_COLOURS.putih, table: 'lantai' }],
  ['lantai terang, tali hitam', { tilt: 0.6, colour: STRING_COLOURS.hitam, table: 'lantai' }],
  ['tali tipis 1,8 mm', { tilt: 0.6, thickness: 1.8 }],
  ['foto berbintik (noise kuat)', { tilt: 0.7, noise: 16 }],
  ['tali bersilang (di luar kemampuan)', { tilt: 0.5, loop: true }],
];
const N = Number(process.argv[2] ?? 6);
const rows = [];
let all = [], allRaw = [];
for (const [name, o] of groups) {
  const errs = [], raw = [];
  for (let k = 0; k < N; k++) {
    const s = makeScene({ ...o, seed: 100 + k * 7 + groups.findIndex((g) => g[0] === name) * 1000 });
    const lab = toLab(s.img);
    const ref = refineCorners(lab, s.img.w, s.img.h, s.cardCorners);
    const r = measureString(s.img, photoToTable(ref.corners, REFERENCES.kartu), s.a, s.b, { lab });
    errs.push((r.mm - s.trueMm) / s.trueMm * 100);
    // ablation: same trace, corners exactly as tapped
    const r0 = measureString(s.img, photoToTable(s.cardCorners, REFERENCES.kartu), s.a, s.b, { lab });
    raw.push((r0.mm - s.trueMm) / s.trueMm * 100);
  }
  const mae = (e) => e.reduce((t, x) => t + Math.abs(x), 0) / e.length;
  const mx = (e) => Math.max(...e.map(Math.abs));
  rows.push(`| ${name} | ${N} | ${mae(errs).toFixed(2)}% | ${mx(errs).toFixed(2)}% | ${mae(raw).toFixed(2)}% |`);
  if (!o.loop) { all.push(...errs); allRaw.push(...raw); }
  process.stderr.write('.');
}
const mae = (e) => e.reduce((t, x) => t + Math.abs(x), 0) / e.length;
console.log('\n| Kondisi | Foto | Galat rata-rata | Galat terbesar | Tanpa penajaman sudut |');
console.log('|---|---|---|---|---|');
console.log(rows.join('\n'));
console.log(`| **Semua, tanpa tali bersilang** | ${all.length} | **${mae(all).toFixed(2)}%** | ${Math.max(...all.map(Math.abs)).toFixed(2)}% | ${mae(allRaw).toFixed(2)}% |`);
console.log(`within 2%: ${all.filter((e) => Math.abs(e) <= 2).length}/${all.length}`);
