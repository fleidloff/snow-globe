import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SCALE, WORDS, countryAt, goodCountry, pack, plateForYou, plateWord, unpack } from '../src/country.js';
import { decodePlace, encodePlace, movedPlace } from '../src/hash.js';
import { PLACES } from '../src/places.js';
import { toResults } from '../src/search.js';

const file = readFileSync(new URL('../places/countries.json', import.meta.url), 'utf8'), lines = JSON.parse(file), at = (lat, lon) => countryAt(lat, lon, lines);

test('the word on the plate follows the country', () => {
  for (const c of ['DE', 'AT', 'LI']) assert.equal(plateWord(c), 'Weihnachten');
  assert.equal(plateWord('FR'), 'Noël');
  for (const c of ['CH', 'BE', 'LU', 'US', undefined, '', 'toString', '__proto__']) assert.equal(plateWord(c), 'Christmas Eve');
  assert.equal(plateForYou('DE'), 'Eine Schneekugel für dich');
  assert.equal(plateForYou('FR'), 'A snow globe for you');
  for (const c in WORDS) assert.equal(goodCountry(c), c);
});

test('towns at the border are in the right country', () => {
  const towns = {
    DE: { Görlitz: [51.1566, 14.9912], 'Frankfurt (Oder)': [52.3425, 14.5517], Kehl: [48.5727, 7.8152], Konstanz: [47.6603, 9.1758], Freilassing: [47.8409, 12.9811], Flensburg: [54.7836, 9.4321], Aachen: [50.7753, 6.0839], Lindau: [47.546, 9.6841], Laufen: [47.9376, 12.929], Passau: [48.574, 13.465], Guben: [51.95, 14.716], Büsingen: [47.6967, 8.6897], Sylt: [54.9079, 8.3033], List: [55.017, 8.439], Rügen: [54.5167, 13.6433], Helgoland: [54.1825, 7.8858], Berlin: [52.5163, 13.3777] },
    PL: { Zgorzelec: [51.15, 15.008], Słubice: [52.3507, 14.5607], Gubin: [51.951, 14.73] },
    FR: { Strasbourg: [48.5734, 7.7521], Ajaccio: [41.9192, 8.7386], Réunion: [-20.8789, 55.4481], Martinique: [14.6037, -61.0674], Papeete: [-17.5373, -149.5665] },
    AT: { Salzburg: [47.7981, 13.0465], Bregenz: [47.5031, 9.7471], Braunau: [48.256, 13.035] },
    NL: { Vaals: [50.7703, 6.0175], Kerkrade: [50.866, 6.065], Bonaire: [12.1508, -68.2767] },
    DK: { Kruså: [54.8503, 9.4022] }, LI: { Vaduz: [47.141, 9.5209] }, IT: { Vatican: [41.9022, 12.4533], Palermo: [38.1157, 13.3615] }, NO: { Tromsø: [69.6492, 18.9553] },
    undefined: { Kreuzlingen: [47.6458, 9.1783], Rheinfelden: [47.554, 7.794], Basel: [47.558, 7.588], Buchs: [47.167, 9.478], 'San Marino': [43.9356, 12.4473], 'the sea': [56.5, 3.5], London: [51.5007, -0.1246], 'New York': [40.7484, -73.9857], Sydney: [-33.8568, 151.2153] },
  };
  for (const [code, list] of Object.entries(towns)) for (const [name, p] of Object.entries(list)) assert.equal(String(at(...p)), code, name);
  for (const p of PLACES) assert.equal(at(p.lat, p.lon), p.country, p.city);
});

test('the borders are small, and every country is closed', () => {
  assert.ok(file.length < 60000, `${file.length} bytes`);
  assert.deepEqual(new Set(lines.flatMap(([codes]) => codes.split(' '))), new Set(Object.keys(WORDS)));
  const ends = new Map();
  for (const [codes, border] of lines) { const n = unpack(border); for (const c of codes.split(' ')) for (const p of [n.slice(0, 2), n.slice(-2)]) ends.set(`${c} ${p}`, (ends.get(`${c} ${p}`) ?? 0) + 1); }
  for (const [end, n] of ends) assert.equal(n % 2, 0, end);
  const points = [[-85 * SCALE, 180 * SCALE], [0, 0], [15, -16], [-1, 1]];
  assert.deepEqual(unpack(pack(points)), points.flat());
});

test('the country travels in the link, and a bad one is ignored', () => {
  const p = { lat: 52.5163, lon: 13.3777, street: 'x', city: '', greeting: '', country: 'DE' };
  assert.match(encodePlace(p), /&cc=DE/);
  assert.equal(decodePlace(encodePlace(p)).country, 'DE');
  for (const c of ['XX', 'D', 'DEU', '', '<b>', '12', 'D E']) assert.ok(!('country' in decodePlace(`#v=1&at=1,2&cc=${encodeURIComponent(c)}`)), c);
  assert.ok(!('country' in decodePlace('#v=1&at=1,2&s=a')));
  assert.ok(!encodePlace({ ...p, country: 'XX' }).includes('cc='));
});

test('a moved globe forgets the country of the old place', () => {
  const old = { street: 'Oma', city: 'Görlitz', country: 'DE', own: ['street', 'city'], year: 2026 };
  for (const moves of [true, false]) assert.equal(movedPlace(old, { lat: 51.15, lon: 15.008 }, moves).country, undefined);
});

test('the search brings the country', () => {
  const first = (countrycode) => toResults({ features: [{ geometry: { coordinates: [13, 52] }, properties: { street: 'Weg', countrycode } }] })[0];
  assert.equal(first('DE').country, 'DE');
  assert.equal(first('de').country, 'DE');
  for (const bad of [undefined, 5, 'XX', {}]) assert.ok(!('country' in first(bad)));
});
