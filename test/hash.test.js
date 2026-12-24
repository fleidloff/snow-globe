import test from 'node:test';
import assert from 'node:assert/strict';
import { movedPlace, roundPlace, LIMITS, decodePlace, encodePlace } from '../src/hash.js';
import { toResults } from '../src/search.js';

test('a globe survives the link', () => {
  const p = { lat: 49.374266, lon: -10.180187, street: 'Plönlein 1 & 2 #5', city: 'Rothenburg', greeting: 'Frohe Weihnacht 🎄 100% + ♥' };
  assert.deepEqual(decodePlace(encodePlace(p)), p);
  assert.equal(decodePlace(encodePlace({ lat: 1, lon: 2 })).greeting, '');
});

test('bad links are refused', () => {
  for (const h of ['', '#', undefined, null, 5, '#v=1', '#v=2&at=1,2', '#v=1&at=1', '#v=1&at=NaN,2', '#v=1&at=1e3,2', '#v=1&at=91,2', '#v=1&at=86,2', '#v=1&at=1,181', '#v=1&at=1,2,3', '#v=1&at=Infinity,0', '#v=1&at=%E0%A4%A,0', '#v=1&at=1,2&s=' + 'x'.repeat(5000)]) assert.equal(decodePlace(h), null, String(h).slice(0, 40));
});

test('link text is shortened and loses control characters', () => {
  const p = decodePlace('#v=1&at=1,2&s=%3Cimg%20src=x%3E%00%0A%E2%80%AEabc&g=' + '🎄'.repeat(200));
  assert.equal(p.street, 'img src=x abc');
  assert.equal([...p.greeting].length, LIMITS.greeting);
});

test('search answers are checked', () => {
  assert.deepEqual(toResults(null), []);
  assert.deepEqual(toResults({ features: [null, {}, { geometry: { coordinates: ['a', 1] } }, { geometry: { coordinates: [1, 2] } }] }), []);
  const f = (properties) => ({ geometry: { coordinates: [4.88, 52.37] }, properties });
  const r = toResults({ features: [f({ type: 'house', street: 'Prinsengracht', housenumber: '263', city: 'Amsterdam', postcode: '1016GV' }), f({ type: 'house', street: 'Prinsengracht', housenumber: '263', city: 'Amsterdam', postcode: '1016GV' })] });
  assert.equal(r.length, 1);
  assert.equal(r[0].street, 'Prinsengracht 263');
  assert.equal(r[0].city, 'Amsterdam');
});

test('joined emoji stay together, other invisible characters go', () => {
  const family = '👨‍👩‍👧', p = decodePlace(encodePlace({ lat: 1, lon: 2, greeting: `Von ${family} ❤️‍🔥 a\u200db \u202e` }));
  assert.equal(p.greeting, `Von ${family} ❤️‍🔥 a b`);
  assert.ok(!decodePlace(encodePlace({ lat: 1, lon: 2, greeting: 'x'.repeat(58) + family })).greeting.endsWith('\u200d'));
});

test('sender and receiver build from the same numbers', () => {
  const p = roundPlace({ lat: 47.5898694, lon: 13.6569655, street: 'x' }), q = decodePlace(encodePlace(p));
  assert.deepEqual([p.lat, p.lon], [q.lat, q.lon]);
});

test('the year of the greeting travels in the link', () => {
  const p = { lat: 1, lon: 2, street: 'x', city: '', greeting: '' };
  assert.equal(decodePlace(encodePlace({ ...p, year: 2026 })).year, 2026);
  assert.ok(!('year' in decodePlace(encodePlace(p))));
  for (const y of ['1999', '2100', '20261', 'abcd', '-2026', '2026.5', '', '%202026']) assert.ok(!('year' in decodePlace(`#v=1&at=1,2&y=${y}`)), y);
});

test('an empty first line stays empty, a missing one stays open', () => {
  assert.equal(decodePlace(encodePlace({ lat: 1, lon: 2, street: '', city: '', greeting: 'x' })).street, '');
  assert.equal(decodePlace(encodePlace({ lat: 1, lon: 2, greeting: 'x' })).street, undefined);
  // The link knows which lines the visitor wrote.
  for (const own of [['street'], ['city'], ['street', 'city']]) assert.deepEqual(decodePlace(encodePlace({ lat: 1, lon: 2, street: 'Oma', city: 'Ulm', own })).own, own);
  for (const o of ['', 'x', 'cs', 'ss', 's%20', 'sc1']) assert.ok(!('own' in decodePlace(`#v=1&at=1,2&s=a&o=${o}`)), o);
  assert.equal(decodePlace(encodePlace({ lat: 1, lon: 2, street: 'Our <cabin>', city: '' })).street, 'Our cabin');
});

test('a house number travels in the link, and nothing else gets into its field', () => {
  for (const number of ['7', '12a', '12-14', '3/5', '101 B']) assert.equal(decodePlace(encodePlace({ lat: 1, lon: 2, number })).number, number);
  for (const number of ['', 'abc', '123456789', '<b>1', '1\n2', 5, null]) assert.ok(!('number' in decodePlace(encodePlace({ lat: 1, lon: 2, number }))), String(number));
  assert.ok(!('number' in decodePlace('#v=1&at=1,2&n=%3Cb%3E1')));
});

test('a searched house number stays with its house', () => {
  const place = { lat: 1, lon: 2, street: 'Weg 7', city: 'Ulm', number: '7', greeting: 'Hi', year: 2026, own: ['city'] }, spot = { lat: 3, lon: 4, street: 'Gasse 9', city: 'Bonn', number: '9' };
  for (const from of [place, null]) for (const moves of from ? [true, false] : [false]) {
    const next = movedPlace(from, spot, moves);
    assert.ok(!('number' in next) && next.lat === 3 && next.lon === 4);
    assert.ok(!('number' in decodePlace(encodePlace(next))));
  }
  assert.deepEqual([movedPlace(place, spot, true).street, movedPlace(place, spot, false).street, movedPlace(place, spot, false).city], ['Weg 7', 'Gasse 9', 'Ulm']);
});
