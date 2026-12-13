import { toLab, measureString } from './trace.js';
import { refineCorners } from './refine.js';
import { photoToTable, orderCorners, REFERENCES } from './homography.js';
import { makeScene, STRING_COLOURS } from './demo.js';
import { UKURAN, BY_ID, periksa, keTautan, dariTautan, keTeks, cm } from './kartu.js';

const $ = (id) => document.getElementById(id);
const MAX_SISI = 1280; // working size of the photo, long side in px

// ---------------- tape strip in the header ----------------
function gambarPita() {
  const svg = $('pita-svg');
  const w = Math.max(window.innerWidth, 400);
  let s = '';
  for (let i = 0, x = 8; x < w; i++, x += 6) {
    const h = i % 10 === 0 ? 16 : i % 5 === 0 ? 11 : 6;
    s += `<line x1="${x}" y1="0" x2="${x}" y2="${h}" stroke="#1d1d1b" stroke-width="1"/>`;
    if (i % 10 === 0 && i > 0) s += `<text x="${x + 3}" y="25" font-family="IBM Plex Mono, monospace" font-size="9" fill="#1d1d1b">${i / 10}</text>`;
  }
  svg.innerHTML = s;
}
gambarPita();
addEventListener('resize', gambarPita);

// ---------------- the card (kartu ukur) ----------------
const SIMPAN_KEY = 'ukur-pakai-tali:kartu';
let kartu = muatKartu();

function muatKartu() {
  try {
    const k = JSON.parse(localStorage.getItem(SIMPAN_KEY));
    if (k && Array.isArray(k.ukuran)) return { nama: String(k.nama ?? ''), ukuran: k.ukuran.filter((u) => Number.isFinite(u.cm)) };
  } catch { /* nothing saved yet */ }
  return { nama: '', ukuran: [] };
}
function simpanKartu() {
  try { localStorage.setItem(SIMPAN_KEY, JSON.stringify(kartu)); } catch { /* private mode */ }
}

function isiPilihan(sel, denganLain) {
  sel.innerHTML = UKURAN.map((u) => `<option value="${u.id}">${u.nama}</option>`).join('')
    + (denganLain ? '<option value="lain">Ukuran lain</option>' : '');
}
isiPilihan($('jenis'), true);
isiPilihan($('manual-jenis'), true);

function ukuranTerpilih(selId, lainNama) {
  const v = $(selId).value;
  if (v === 'lain') {
    const nama = (lainNama ?? '').trim() || 'Ukuran lain';
    return { id: 'lain-' + Date.now().toString(36), nama };
  }
  return { id: v, nama: BY_ID[v].nama };
}

function tambahKeKartu(u) {
  const ada = kartu.ukuran.findIndex((x) => x.id === u.id);
  if (ada >= 0) kartu.ukuran[ada] = u;
  else kartu.ukuran.push(u);
  simpanKartu();
  gambarKartu();
}

function gambarKartu() {
  $('nama').value = kartu.nama;
  const tb = $('daftar');
  tb.innerHTML = '';
  for (const u of kartu.ukuran) {
    const tr = document.createElement('tr');
    const td1 = document.createElement('td'); td1.textContent = u.nama;
    const td2 = document.createElement('td'); td2.className = 'kanan';
    const inp = document.createElement('input');
    inp.type = 'number'; inp.step = '0.1'; inp.min = '1'; inp.max = '300'; inp.inputMode = 'decimal';
    inp.value = (Math.round(u.cm * 10) / 10).toString();
    inp.setAttribute('aria-label', u.nama + ' dalam cm');
    inp.addEventListener('change', () => {
      const v = Number(inp.value);
      if (Number.isFinite(v) && v > 0) { u.cm = v; u.asal = 'ketik'; simpanKartu(); gambarKartu(); }
    });
    td2.append(inp);
    const td3 = document.createElement('td'); td3.className = 'asal';
    td3.textContent = u.asal === 'foto' ? `foto${u.yakin != null ? ', yakin ' + Math.round(u.yakin * 100) + '%' : ''}` : 'diketik';
    const td4 = document.createElement('td');
    const del = document.createElement('button');
    del.type = 'button'; del.className = 'hapus'; del.textContent = 'hapus';
    del.addEventListener('click', () => { kartu.ukuran = kartu.ukuran.filter((x) => x !== u); simpanKartu(); gambarKartu(); });
    td4.append(del);
    tr.append(td1, td2, td3, td4);
    tb.append(tr);
  }
  $('kosong').hidden = kartu.ukuran.length > 0;
  $('catatan').innerHTML = '';
  for (const n of periksa(kartu.ukuran)) {
    const p = document.createElement('p'); p.textContent = n; $('catatan').append(p);
  }
  $('wa').href = 'https://wa.me/?text=' + encodeURIComponent(keTeks(kartu, alamatKartu()));
}

function alamatKartu() {
  return location.origin + location.pathname + '#' + keTautan(kartu);
}

$('nama').addEventListener('input', () => { kartu.nama = $('nama').value; simpanKartu(); $('wa').href = 'https://wa.me/?text=' + encodeURIComponent(keTeks(kartu, alamatKartu())); });

$('manual').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = Number($('manual-cm').value);
  if (!Number.isFinite(v) || v <= 0) return;
  let lainNama;
  if ($('manual-jenis').value === 'lain') lainNama = prompt('Nama ukuran', '') ?? '';
  const u = ukuranTerpilih('manual-jenis', lainNama);
  tambahKeKartu({ ...u, cm: v, asal: 'ketik' });
  $('manual-cm').value = '';
});

async function salin(teks, pesanOk) {
  try {
    await navigator.clipboard.writeText(teks);
    pesan(pesanOk);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = teks; document.body.append(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    pesan(ok ? pesanOk : 'Tidak bisa menyalin otomatis. Salin dari kotak teks secara manual.');
  }
}
function pesan(t) {
  $('pesan').textContent = t;
  clearTimeout(pesan.t);
  pesan.t = setTimeout(() => { $('pesan').textContent = ''; }, 4000);
}

$('salin').addEventListener('click', () => {
  if (!kartu.ukuran.length) return pesan('Kartu masih kosong.');
  salin(keTeks(kartu, alamatKartu()), 'Teks kartu ukur sudah disalin.');
});
$('tautan').addEventListener('click', () => {
  if (!kartu.ukuran.length) return pesan('Kartu masih kosong.');
  salin(alamatKartu(), 'Tautan kartu sudah disalin. Siapa pun yang membukanya akan melihat isi kartu ini.');
});
$('wa').addEventListener('click', (e) => { if (!kartu.ukuran.length) { e.preventDefault(); pesan('Kartu masih kosong.'); } });

function cetak(k) {
  const el = $('cetakan');
  el.innerHTML = '';
  const h = document.createElement('h1'); h.textContent = 'Kartu ukur' + (k.nama ? ': ' + k.nama : '');
  const p = document.createElement('p'); p.textContent = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  const t = document.createElement('table');
  for (const u of k.ukuran) {
    const tr = t.insertRow();
    tr.insertCell().textContent = u.nama;
    tr.insertCell().textContent = cm(u.cm) + ' cm';
  }
  el.append(h, p, t);
  window.print();
}
$('cetak').addEventListener('click', () => cetak(kartu));

// ---------------- a card opened from a link ----------------
const kiriman = dariTautan(location.hash);
if (kiriman && kiriman.ukuran.length) {
  $('kiriman').hidden = false;
  $('kiriman-nama').textContent = kiriman.nama ? 'Atas nama ' + kiriman.nama : 'Tanpa nama';
  const tb = $('kiriman-isi');
  for (const u of kiriman.ukuran) {
    const tr = tb.insertRow();
    tr.insertCell().textContent = u.nama;
    const c = tr.insertCell(); c.className = 'angka-sel'; c.textContent = cm(u.cm) + ' cm';
  }
  $('kiriman-catatan').textContent = periksa(kiriman.ukuran).join(' ');
  $('kiriman-ambil').addEventListener('click', () => {
    if (kartu.ukuran.length && !confirm('Ganti isi kartu ukurmu dengan kartu kiriman ini?')) return;
    kartu = { nama: kiriman.nama, ukuran: kiriman.ukuran.map((u) => ({ ...u, asal: 'ketik' })) };
    simpanKartu(); gambarKartu();
    $('kartu').scrollIntoView({ behavior: 'smooth' });
  });
  $('kiriman-cetak').addEventListener('click', () => cetak(kiriman));
}

gambarKartu();

// ---------------- measuring ----------------
const kanvas = $('kanvas');
const ctx = kanvas.getContext('2d');
const lup = $('lup');
const lupCtx = lup.getContext('2d');

const st = {
  img: null,       // {w, h, data}
  lab: null,
  foto: null,      // offscreen canvas holding the photo
  sudut: [],       // tapped corners
  rapi: null,      // refined corners {corners, ok}
  ujung: [],       // [free end, pen mark]
  hasil: null,
  peta: null,      // offscreen canvas with the probability map
  lihatPeta: false,
  contoh: null,    // demo scene's true length in mm
  sibuk: false,
};

$('jenis').addEventListener('change', () => {
  $('lain-wrap').hidden = $('jenis').value !== 'lain';
  tulisCara();
});
function tulisCara() {
  const v = $('jenis').value;
  $('cara-ini').textContent = v === 'lain'
    ? 'Lilitkan atau rentangkan tali mengikuti bagian badan yang ingin diukur.'
    : BY_ID[v].cara;
}
tulisCara();
$('pembanding').addEventListener('change', () => { st.rapi = null; ukurLagi(); });

$('foto').addEventListener('change', async () => {
  const f = $('foto').files[0];
  if (!f) return;
  try {
    const bmp = await bacaGambar(f);
    pasangFoto(bmp, bmp.width, bmp.height);
    st.contoh = null;
    $('kebenaran').hidden = true;
  } catch {
    tampilkanPanggung();
    tulisPetunjuk('Foto tidak bisa dibuka. Coba foto lain dalam format JPG atau PNG.');
  }
  $('foto').value = '';
});

async function bacaGambar(file) {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* fall back */ }
  }
  const url = URL.createObjectURL(file);
  const im = new Image();
  im.src = url;
  await im.decode();
  URL.revokeObjectURL(url);
  return im;
}

function pasangFoto(src, w0, h0) {
  const k = Math.min(1, MAX_SISI / Math.max(w0, h0));
  const w = Math.round(w0 * k), h = Math.round(h0 * k);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const cx = c.getContext('2d', { willReadFrequently: true });
  cx.drawImage(src, 0, 0, w, h);
  const d = cx.getImageData(0, 0, w, h);
  st.foto = c;
  st.img = { w, h, data: d.data };
  st.lab = toLab(st.img);
  kanvas.width = w; kanvas.height = h;
  bersihkanTitik();
  tampilkanPanggung();
  gambar();
}

function tampilkanPanggung() {
  $('panggung').hidden = false;
}

function bersihkanTitik() {
  st.sudut = []; st.rapi = null; st.ujung = []; st.hasil = null; st.peta = null; st.lihatPeta = false;
  $('peta').setAttribute('aria-pressed', 'false');
  $('peta').disabled = true;
  $('peta-ket').hidden = true;
  $('hasil').hidden = true;
  perbaruiPetunjuk();
}

$('ulang').addEventListener('click', () => { bersihkanTitik(); gambar(); });
$('peta').addEventListener('click', () => {
  st.lihatPeta = !st.lihatPeta;
  $('peta').setAttribute('aria-pressed', String(st.lihatPeta));
  $('peta-ket').hidden = !st.lihatPeta;
  gambar();
});

$('contoh').addEventListener('click', () => {
  const warna = ['merah', 'biru', 'kuning', 'putih', 'hitam'];
  const seed = Math.floor(Math.random() * 1e6);
  const pilih = warna[seed % warna.length];
  const meja = pilih === 'putih' || pilih === 'hitam' ? 'lantai' : 'kayu';
  $('pembanding').value = 'kartu';
  tulisPetunjuk('Membuat foto contoh…');
  tampilkanPanggung();
  setTimeout(() => {
    const s = makeScene({ seed, tilt: 0.3 + (seed % 5) / 10, colour: STRING_COLOURS[pilih], table: meja });
    const c = document.createElement('canvas');
    c.width = s.img.w; c.height = s.img.h;
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(s.img.data), s.img.w, s.img.h), 0, 0);
    pasangFoto(c, s.img.w, s.img.h);
    st.contoh = s.trueMm;
    st.sudut = s.cardCorners.map((p) => ({ ...p }));
    st.ujung = [{ ...s.a }, { ...s.b }];
    ukurLagi();
    $('panggung').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 30);
});

// ---------- tapping, dragging and the loupe ----------
let tarik = null; // {list, i}

function keFoto(e) {
  const r = kanvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (kanvas.width / r.width), y: (e.clientY - r.top) * (kanvas.height / r.height) };
}
function skala() { return kanvas.width / kanvas.getBoundingClientRect().width; }

kanvas.addEventListener('pointerdown', (e) => {
  if (!st.img || st.sibuk) return;
  e.preventDefault();
  kanvas.setPointerCapture(e.pointerId);
  const p = keFoto(e);
  const jangkau = 22 * skala();
  // grab an existing point if the finger is near one
  let best = null, bd = jangkau;
  for (const [list, name] of [[st.sudut, 'sudut'], [st.ujung, 'ujung']]) {
    list.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = { list, i, name }; } });
  }
  if (best) {
    tarik = { ...best, dx: best.list[best.i].x - p.x, dy: best.list[best.i].y - p.y };
  } else if (st.sudut.length < 4) {
    st.sudut.push(p); tarik = { list: st.sudut, i: st.sudut.length - 1, name: 'sudut', dx: 0, dy: 0 };
  } else if (st.ujung.length < 2) {
    st.ujung.push(p); tarik = { list: st.ujung, i: st.ujung.length - 1, name: 'ujung', dx: 0, dy: 0 };
  } else return;
  if (tarik.name === 'sudut') st.rapi = null;
  tampilLup(tarik.list[tarik.i], e);
  gambar();
});

kanvas.addEventListener('pointermove', (e) => {
  if (!tarik) return;
  const p = keFoto(e);
  tarik.list[tarik.i] = { x: clamp(p.x + tarik.dx, 0, kanvas.width - 1), y: clamp(p.y + tarik.dy, 0, kanvas.height - 1) };
  tampilLup(tarik.list[tarik.i], e);
  gambar();
});

function selesaiTarik() {
  if (!tarik) return;
  tarik = null;
  lup.hidden = true;
  ukurLagi();
}
kanvas.addEventListener('pointerup', selesaiTarik);
kanvas.addEventListener('pointercancel', selesaiTarik);

function tampilLup(p, e) {
  lup.hidden = false;
  // keep the loupe away from the finger
  const r = kanvas.getBoundingClientRect();
  lup.classList.toggle('kanan', e.clientX - r.left < r.width / 2 && e.clientY - r.top < 170);
  const Z = 3, W = lup.width, half = W / Z / 2;
  lupCtx.imageSmoothingEnabled = false;
  lupCtx.fillStyle = '#000';
  lupCtx.fillRect(0, 0, W, W);
  lupCtx.drawImage(st.foto, p.x - half, p.y - half, half * 2, half * 2, 0, 0, W, W);
  lupCtx.strokeStyle = '#f0c43a';
  lupCtx.lineWidth = 1.5;
  lupCtx.beginPath();
  lupCtx.moveTo(W / 2, W / 2 - 14); lupCtx.lineTo(W / 2, W / 2 - 4);
  lupCtx.moveTo(W / 2, W / 2 + 4); lupCtx.lineTo(W / 2, W / 2 + 14);
  lupCtx.moveTo(W / 2 - 14, W / 2); lupCtx.lineTo(W / 2 - 4, W / 2);
  lupCtx.moveTo(W / 2 + 4, W / 2); lupCtx.lineTo(W / 2 + 14, W / 2);
  lupCtx.stroke();
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- the measuring itself ----------
function ukurLagi() {
  if (!st.img) return;
  st.hasil = null; st.peta = null;
  $('hasil').hidden = true;
  $('peta').disabled = true;
  if (st.sudut.length === 4 && !st.rapi) {
    const r = refineCorners(st.lab, st.img.w, st.img.h, st.sudut);
    st.rapi = r;
  }
  perbaruiPetunjuk();
  gambar();
  if (st.sudut.length === 4 && st.ujung.length === 2) {
    st.sibuk = true;
    tulisPetunjuk('Menelusuri tali…');
    setTimeout(() => {
      try {
        const sudut = st.rapi?.ok ? st.rapi.corners : orderCorners(st.sudut);
        const H = photoToTable(sudut, REFERENCES[$('pembanding').value]);
        st.hasil = measureString(st.img, H, st.ujung[0], st.ujung[1], { lab: st.lab });
        buatPeta();
        tampilHasil();
      } catch (err) {
        st.hasil = null;
        tulisPetunjuk('Tali tidak ketemu di antara dua titik itu. Geser titik ujung tepat ke atas tali.');
      }
      st.sibuk = false;
      if (st.hasil) perbaruiPetunjuk();
      gambar();
    }, 20);
  }
}

function buatPeta() {
  const { w, h } = st.img;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const cx = c.getContext('2d');
  const d = cx.createImageData(w, h);
  const prob = st.hasil.prob;
  for (let i = 0; i < w * h; i++) {
    const v = Math.round(prob[i] * 255);
    d.data[i * 4] = v; d.data[i * 4 + 1] = Math.round(v * 0.82); d.data[i * 4 + 2] = Math.round(v * 0.3);
    d.data[i * 4 + 3] = 255;
  }
  cx.putImageData(d, 0, 0);
  st.peta = c;
  $('peta').disabled = false;
}

function tampilHasil() {
  const r = st.hasil;
  $('hasil').hidden = false;
  $('angka').textContent = cm(r.cm);
  const yakin = Math.round(r.confidence * 100);
  let ket = `Keyakinan jalur ${yakin}%.`;
  if (r.confidence < 0.8) ket += ' Rendah: periksa apakah garis kuning benar-benar mengikuti tali. Kalau tidak, foto ulang di alas yang warnanya beda jauh dari tali.';
  if (!st.rapi?.ok) ket += ' Sudut kartu tidak bisa dirapikan otomatis, jadi hasilnya bergantung pada ketepatan ketukanmu.';
  $('yakin').textContent = ket;
  if (st.contoh) {
    const salah = (r.mm - st.contoh) / st.contoh * 100;
    $('kebenaran').hidden = false;
    $('kebenaran').textContent = `Panjang sebenarnya di foto contoh ${cm(st.contoh / 10)} cm, selisih ${salah.toLocaleString('id-ID', { maximumFractionDigits: 1, signDisplay: 'always' })}%.`;
  } else $('kebenaran').hidden = true;
}

$('simpan').addEventListener('click', () => {
  if (!st.hasil) return;
  const u = ukuranTerpilih('jenis', $('lain').value);
  tambahKeKartu({ ...u, cm: Math.round(st.hasil.cm * 10) / 10, asal: 'foto', yakin: st.hasil.confidence });
  pesan(`${u.nama} ${cm(st.hasil.cm)} cm masuk ke kartu ukur.`);
  $('kartu').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

function perbaruiPetunjuk() {
  const ref = $('pembanding').value === 'a4' ? 'kertas' : 'kartu';
  if (!st.img) return;
  if (st.sudut.length < 4) return tulisPetunjuk(`Ketuk sudut ${ref} ke-${st.sudut.length + 1} dari 4`, 1);
  if (st.ujung.length === 0) return tulisPetunjuk('Ketuk ujung tali', 2);
  if (st.ujung.length === 1) return tulisPetunjuk('Ketuk tanda spidol di tali', 3);
  if (st.hasil) return tulisPetunjuk('Selesai. Geser titik mana pun untuk memperbaiki.', 4);
}

function tulisPetunjuk(t, no) {
  const el = $('petunjuk');
  el.textContent = '';
  if (no) { const s = document.createElement('span'); s.className = 'langkah-no'; s.textContent = `${no}/4`; el.append(s); }
  el.append(document.createTextNode(t));
}

// ---------- drawing ----------
function gambar() {
  if (!st.img) return;
  const s = skala();
  ctx.clearRect(0, 0, kanvas.width, kanvas.height);
  if (st.lihatPeta && st.peta) ctx.drawImage(st.peta, 0, 0);
  else ctx.drawImage(st.foto, 0, 0);

  // reference outline (refined when possible)
  const sudut = st.rapi?.ok ? st.rapi.corners : st.sudut.length === 4 ? orderCorners(st.sudut) : st.sudut;
  if (sudut.length > 1) {
    garis(sudut, st.sudut.length === 4, 5 * s, '#1d1d1b');
    garis(sudut, st.sudut.length === 4, 2.5 * s, '#f0c43a');
  }
  // traced string
  if (st.hasil) {
    garis(st.hasil.path, false, 6 * s, '#1d1d1b');
    garis(st.hasil.path, false, 3 * s, '#f0c43a');
  }
  st.sudut.forEach((p) => titik(p, 7 * s, '#ffffff'));
  st.ujung.forEach((p, i) => titik(p, 8 * s, i === 0 ? '#f0c43a' : '#c4352b'));
}

function garis(pts, tutup, lebar, warna) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  if (tutup) ctx.closePath();
  ctx.lineWidth = lebar; ctx.strokeStyle = warna; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.stroke();
}
function titik(p, r, isi) {
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fillStyle = isi; ctx.fill();
  ctx.lineWidth = r * 0.35; ctx.strokeStyle = '#1d1d1b'; ctx.stroke();
  ctx.beginPath();
  ctx.arc(p.x, p.y, r * 0.18, 0, Math.PI * 2);
  ctx.fillStyle = '#1d1d1b'; ctx.fill();
}

addEventListener('resize', () => gambar());
