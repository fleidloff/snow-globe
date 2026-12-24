import test from 'node:test';
import assert from 'node:assert/strict';
import { PLATE, halves, plateRows } from '../src/plate.js';

const measure = (text) => [...text].reduce((n, c) => n + (/[WM]/.test(c) ? 0.95 : /[iljt .,·]/.test(c) ? 0.28 : 0.52), 0);

test('every text stays on the plate, in full and without overlap', () => {
  const W = 'W'.repeat(60), streets = ['', 'Weg 1', 'Donaudampfschifffahrtsgesellschaftsstraße 123 Hinterhaus 4b', W], places = ['Ulm · Christmas Eve 2026', 'Llanfairpwllgwyngyllgogerychwyrndrobwllll · Christmas Eve 2026', `${'W'.repeat(40)} · Christmas Eve 2026`, ...['Ulm · ', `${'W'.repeat(40)} · `, ''].flatMap((town) => ['Weihnachten 2026', 'Boże Narodzenie 2026'].map((eve) => town + eve))], greetings = ['', 'Hallo', 'Frohe Weihnachten, liebe Oma Gerda, und bis bald bei uns!', W];
  for (const street of streets) for (const place of places) for (const greeting of greetings) {
    const rows = plateRows([street, place, greeting], measure), all = rows.map((r) => r.text).join('').replace(/[ ·]/g, '');
    for (const text of [street, place, greeting]) assert.ok(all.includes(text.replace(/[ ·]/g, '')), text);
    rows.forEach((r, i) => {
      assert.ok(measure(r.text) * r.px <= PLATE.room + 1e-6, `${r.text} is too wide`);
      assert.ok(r.y - r.px * 0.5 > 40 && r.y + r.px * 0.4 < PLATE.h - 40, `${r.text} at ${r.y} ${r.px}`);
      if (i) assert.ok(r.y - rows[i - 1].y > (r.px + rows[i - 1].px) * 0.42, `${r.text} runs into the row above`);
    });
  }
});

test('a text breaks at a gap, and never inside a number', () => {
  assert.deepEqual(halves('Am Markt'), [['Am', 'Markt']]);
  assert.deepEqual(halves('Karl-Marx-Allee'), [['Karl-', 'Marx-Allee'], ['Karl-Marx-', 'Allee']]);
  assert.deepEqual(halves('A'), []);
  for (const text of ['Straße123456', '1234567', 'ab12', '青龍山勝国寺']) for (const [a, b] of halves(text)) { assert.equal(a + b, text); if (/\D/.test(text)) assert.ok(!(/\d$/.test(a) && /^\d/.test(b)), text); }
});
