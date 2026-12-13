import test from 'node:test';
import assert from 'node:assert/strict';
import { keTautan, dariTautan, periksa, keTeks } from '../js/kartu.js';

const kartu = {
  nama: 'Bu Sari',
  ukuran: [
    { id: 'dada', nama: 'Lingkar dada', cm: 92.4 },
    { id: 'pinggang', nama: 'Lingkar pinggang', cm: 78.04 },
    { id: 'lain-1', nama: 'Lingkar betis', cm: 35 },
  ],
};

test('a card survives the trip through a link', () => {
  const back = dariTautan('#' + keTautan(kartu));
  assert.equal(back.nama, 'Bu Sari');
  assert.deepEqual(back.ukuran.map((u) => [u.nama, u.cm]), [['Lingkar dada', 92.4], ['Lingkar pinggang', 78], ['Lingkar betis', 35]]);
});

test('a broken or hostile link gives nothing, not an error', () => {
  assert.equal(dariTautan('#k=%%%'), null);
  assert.equal(dariTautan('#lain'), null);
  const evil = 'k=' + Buffer.from(JSON.stringify({ n: 'x', m: [['dada', 'abc'], ['dada', -5], ['__proto__', 50], [0, 30, '<img src=x>']] })).toString('base64url');
  const back = dariTautan('#' + evil);
  assert.equal(back.ukuran.length, 1); // only the custom one with a number
  assert.equal(back.ukuran[0].nama, '<img src=x>'); // kept as text, the page renders it with textContent
});

test('odd pairs get a note, normal ones do not', () => {
  assert.equal(periksa(kartu.ukuran).length, 0);
  assert.equal(periksa([{ id: 'dada', nama: 'Lingkar dada', cm: 90 }, { id: 'leher', nama: 'Lingkar leher', cm: 70 }]).length, 1);
});

test('the WhatsApp text lists every measurement with a comma decimal', () => {
  const t = keTeks(kartu, 'https://contoh');
  assert.match(t, /Lingkar dada: 92,4 cm/);
  assert.match(t, /Lingkar betis: 35,0 cm/);
});
