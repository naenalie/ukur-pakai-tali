// The measurement card: which measurements a tailor asks for, a few checks
// that two numbers make sense together, and turning the card into a link or a
// WhatsApp message. No DOM here, so the tests can use it.

export const UKURAN = [
  { id: 'dada', nama: 'Lingkar dada', cara: 'Lilitkan tali di bagian dada yang paling penuh, lewat bawah ketiak, tali datar di punggung.' },
  { id: 'pinggang', nama: 'Lingkar pinggang', cara: 'Lilitkan di bagian pinggang yang paling kecil, biasanya sedikit di atas pusar.' },
  { id: 'panggul', nama: 'Lingkar panggul', cara: 'Lilitkan di bagian panggul yang paling lebar, kaki rapat.' },
  { id: 'leher', nama: 'Lingkar leher', cara: 'Lilitkan di pangkal leher, sisakan satu jari di dalam tali.' },
  { id: 'lenganatas', nama: 'Lingkar lengan atas', cara: 'Lilitkan di bagian lengan atas yang paling besar, lengan lemas.' },
  { id: 'pergelangan', nama: 'Lingkar pergelangan tangan', cara: 'Lilitkan di tulang pergelangan tangan.' },
  { id: 'paha', nama: 'Lingkar paha', cara: 'Lilitkan di bagian paha yang paling besar.' },
  { id: 'bahu', nama: 'Lebar bahu', cara: 'Rentangkan tali dari ujung bahu kiri ke ujung bahu kanan lewat belakang leher.' },
  { id: 'punggung', nama: 'Panjang punggung', cara: 'Dari tulang leher paling menonjol di belakang turun lurus sampai pinggang.' },
  { id: 'baju', nama: 'Panjang baju', cara: 'Dari pangkal leher di samping turun lewat dada sampai panjang baju yang diinginkan.' },
  { id: 'lengan', nama: 'Panjang lengan', cara: 'Dari ujung bahu, lewat siku yang sedikit ditekuk, sampai pergelangan.' },
  { id: 'celana', nama: 'Panjang celana atau rok', cara: 'Dari pinggang di samping badan turun sampai panjang yang diinginkan.' },
];

export const BY_ID = Object.fromEntries(UKURAN.map((u) => [u.id, u]));

/** Ratios that are rare on a real body. They only ask for a second look. */
const CHECKS = [
  ['pinggang', 'dada', 0.6, 1.2],
  ['panggul', 'dada', 0.8, 1.35],
  ['leher', 'dada', 0.3, 0.5],
  ['lenganatas', 'dada', 0.22, 0.45],
  ['pergelangan', 'lenganatas', 0.45, 0.75],
  ['paha', 'panggul', 0.45, 0.7],
];

export function cm(x) {
  return x.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** @param list [{id, nama, cm}] → notes in Indonesian for odd pairs */
export function periksa(list) {
  const v = Object.fromEntries(list.filter((u) => Object.hasOwn(BY_ID, u.id)).map((u) => [u.id, u.cm]));
  const notes = [];
  for (const [a, b, lo, hi] of CHECKS) {
    if (!(a in v) || !(b in v) || !v[b]) continue;
    const r = v[a] / v[b];
    if (r < lo || r > hi) {
      const kali = r.toLocaleString('id-ID', { maximumFractionDigits: 2 });
      notes.push(`${BY_ID[a].nama} besarnya ${kali} kali ${BY_ID[b].nama.toLowerCase()}. Ini jarang terjadi, mungkin salah satunya perlu diukur ulang.`);
    }
  }
  for (const u of list) {
    if (u.cm < 5 || u.cm > 200) notes.push(`${u.nama} ${cm(u.cm)} cm terlihat tidak wajar.`);
  }
  return notes;
}

// ---- link: #k=<base64url of a small JSON> ----
const b64u = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));

export function keTautan(kartu) {
  const data = { n: kartu.nama || '', m: kartu.ukuran.map((u) => (Object.hasOwn(BY_ID, u.id) ? [u.id, round1(u.cm)] : [0, round1(u.cm), u.nama])) };
  return 'k=' + b64u(JSON.stringify(data));
}

export function dariTautan(hash) {
  const m = /(?:^|[#&])k=([A-Za-z0-9_-]+)/.exec(hash);
  if (!m) return null;
  try {
    const data = JSON.parse(unb64u(m[1]));
    const ukuran = [];
    for (const row of data.m ?? []) {
      const [id, v, nama] = row;
      const angka = Number(v);
      if (!Number.isFinite(angka) || angka <= 0 || angka > 500) continue;
      if (typeof id === 'string' && Object.hasOwn(BY_ID, id)) ukuran.push({ id, nama: BY_ID[id].nama, cm: angka });
      else if (typeof nama === 'string') ukuran.push({ id: 'lain-' + ukuran.length, nama: nama.slice(0, 60), cm: angka });
    }
    return { nama: String(data.n ?? '').slice(0, 80), ukuran };
  } catch {
    return null;
  }
}

export function keTeks(kartu, alamat) {
  const lines = [`Kartu ukur${kartu.nama ? ': ' + kartu.nama : ''}`];
  for (const u of kartu.ukuran) lines.push(`${u.nama}: ${cm(u.cm)} cm`);
  lines.push('', 'Diukur pakai tali, dibaca dari foto.');
  if (alamat) lines.push(alamat);
  return lines.join('\n');
}

function round1(x) { return Math.round(x * 10) / 10; }
