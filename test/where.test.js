import test from 'node:test';
import assert from 'node:assert/strict';
import { distToRing, inRing } from '../src/geo.js';
import { decodePlace, encodePlace, roundPlace } from '../src/hash.js';
import { isEmpty, makePlan } from '../src/plan.js';
import { MAX_ZOOM, addressOf, findPoint, holdsPoint, isNumbers, maybePoint, metresPerPixel, panBy, pickHouse, readPoint, tidyView, tilesIn, toPlace, toScreen, townOf, unproject, viewAt, wayTo, zoomAt, zoomFor } from '../src/where.js';
import { numberFor } from '../src/signs.js';
import { PLACES } from '../src/places.js';
import { readFileSync } from 'node:fs';
import { toResults, typedNumber } from '../src/search.js';
import { tidy, townTiles } from '../src/tiles.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);

test('typed coordinates are read in every usual form', () => {
  for (const [text, lat, lon] of [
    ['52.51628, 13.37770', 52.51628, 13.37770], ['52.51628 13.37770', 52.51628, 13.37770], ['52.51628,13.37770', 52.51628, 13.37770], ['52,51628, 13,37770', 52.51628, 13.37770], ['52,51628 13,37770', 52.51628, 13.37770], ['52,51628; 13,37770', 52.51628, 13.37770],
    ['52.51628° N, 13.37770° E', 52.51628, 13.37770], ['52.51628°N 13.37770°E', 52.51628, 13.37770], ['33.85° S, 151.21° E', -33.85, 151.21], ['40.7° N, 73.9° W', 40.7, -73.9], ['N 48.7 E 11.4', 48.7, 11.4], ['48,5° N, 11,4° O', 48.5, 11.4], ['13.37770° E, 52.51628° N', 52.51628, 13.37770],
    ['  -33.8568,  151.2153 ', -33.8568, 151.2153], ['−33.8568, −70.65', -33.8568, -70.65], ['0.00, 0.00', 0, 0], ['55.5, 4.2', 55.5, 4.2], ['52°30\'58.6"N 13°22\'39.7"E', 52.51628, 13.37769], ['52° 30′ 58,6″ N, 13° 22′ 39,7″ E', 52.51628, 13.37769],
    ['N 52° 30.976 E 13° 22.662', 52.516267, 13.3777], ["52° 30.976' N, 13° 22.662' E", 52.516267, 13.3777], ["S 33° 51,408 W 70° 39,0", -33.8568, -70.65], ['(52.51628, 13.37770)', 52.51628, 13.37770], ['[ 52.51628 13.37770 ]', 52.51628, 13.37770], ['52.5 13.4', 52.5, 13.4], ['52,5 13,4', 52.5, 13.4], ['52.5,13.4', 52.5, 13.4], ['52.5° 13.4°', 52.5, 13.4], ['52° N 13° E', 52, 13], ['52º 30\' N 13º 30\' E', 52.5, 13.5],
  ]) { const p = readPoint(text); assert.ok(p?.lat !== undefined, text); near(p.lat, lat, 1e-5); near(p.lon, lon, 1e-5); }
});

test('coordinates outside the map are refused, not searched', () => {
  for (const text of ['95.12345, 20.12345', '48.12345, 190.12345', '-91.00, 0.00', '86.5° N, 10.1° E', '52° 75\' N, 13° 10\' E', '10.5° N, 200.5° W']) assert.equal(readPoint(text), 'range', text);
});

test('addresses, postcodes and dates are not coordinates', () => {
  for (const text of ['', '24000', '24000 Seestadt', '10115 Berlin', 'Lange Str. 41c, 24000 Seestadt', '5th Avenue 10', '12 10', '48, 11', '12.5, 3', '24.12.2026', '12.5 Hauptstr', '1012 AB', '350 5th Ave, New York', '10-12', 'C1 12', '52.51628', '52.51628, ', '1.2.3, 4.5', 'Weg 1, 12345', '12345 12345', '52.51628 N, 13.37770 S', '12345.67, 10.12', 'E 11.4']) assert.equal(readPoint(text), null, text);
});

test('a position never goes to the address search, whole or half typed', () => {
  for (const whole of ['52.51628, 13.37770', 'N 52° 30.976 E 13° 22.662', '(52.51628, 13.37770)', '52.5 13.4', '52°30\'58.6"N 13°22\'39.7"E', '-33,8568; 151,2153', '95.1, 10.1']) for (let n = 1; n <= whole.length; n++) {
    const part = whole.slice(0, n).trim();
    // The search starts at three characters.
    if (part.length > 2 && (/[.,]|°/.test(part) || /^[([-]/.test(part))) assert.ok(isNumbers(part), part);
  }
  for (const text of ['24000', '10-12', '10115 Berlin', '48, 11', 'Weg 1.5', '12.5 Hauptstr', 'Lange Str. 41c, 24000 Seestadt', 'Seeweg 3', '', 'NO', 'C1 12', 'E1 1EW', 'SE1 0SW', 'SW1W 0NS', 'O 7, 12', 'S6 26']) assert.ok(!isNumbers(text), text);
});

test('a position inside other text is read and never searched', () => {
  for (const text of ['https://www.google.com/maps/@52.51628,13.37770,17z', 'https://www.google.com/maps/place/X/@52.5,13.3,17z/data=!3d52.51628!4d13.37770', 'geo:52.51628,13.37770', 'geo:52.51628,13.37770?z=17', '52.51628, 13.37770 Berlin', 'Berlin 52.51628, 13.37770', '52.51628/13.37770', 'lat 52.51628 lon 13.37770', 'lat=52.51628&lng=13.37770', 'Latitude: 52.51628, Longitude: 13.37770', '52.51628° Nord, 13.37770° Ost', '52,51628° Nord, 13,37770° Ost', 'https://www.openstreetmap.org/#map=17/52.51628/13.37770', '52.51628%2C13.37770', "Haus, 52°30'58.6\"N 13°22'39.7\"E"]) {
    const p = findPoint(text); assert.ok(p?.lat !== undefined, text); near(p.lat, 52.51628, 1e-4); near(p.lon, 13.3777, 1e-4); assert.ok(holdsPoint(text), text);
  }
  assert.ok(findPoint('33.8568° South, 151.2153° East').lat < 0 && findPoint('geo:95.12345,10.12345') === 'range');
  for (const text of ['https://maps.app.goo.gl/abc', 'lat 52.51628', 'Berlin 52.51628', '52.5° N Berlin']) assert.ok(holdsPoint(text), text);
  for (const link of ['https://www.google.com/maps/place/X/@52.5170,13.3888,15z/data=!4m6!3m5!1s0x47a!8m2!3d52.51628!4d13.37770!16s', 'https://www.openstreetmap.org/?mlat=52.51628&mlon=13.37770#map=17/52.52000/13.40000']) near(findPoint(link).lon, 13.3777, 1e-6);
  for (const text of ['Auf der Breite 12, 79117 Freiburg', 'In der Breite 5', 'Hauptstr. 12,10115 Berlin', 'Seeweg 3,24000 Seestadt', 'Rua 1º de Maio 12, Lisboa', 'Via 1° Maggio 5, Roma', 'Calle Mayor 5, 2º B, Madrid', '45 N 120 W Provo', '50 S 100 E, Provo', '300 S 50 E Salt Lake City', 'Latham 5, London 12', 'Hauptstr. 12, 10115 Berlin', 'Straße des 17. Juni 135', '12.5 Hauptstr', 'Lange Str. 41c, 24000 Seestadt', 'Platz 3 12345 Ort', 'Latham Road 5', 'Weg 1.5', '1012 AB', 'Breite Straße 12', 'Lange Straße 41', 'Nord 3', 'Oststraße 12, 10.5']) assert.ok(!holdsPoint(text) && !findPoint(text), text);
});

test('no beginning of a position goes to the search while it is typed', () => {
  const read = ['52,51628 nördliche Breite, 13,37770 östliche Länge', 'Position 52,51628 und 13,37770', 'x=13,37770 y=52,51628', 'y=52,51628 x=13,37770', '52 30 58.6 N 13 22 39.7 E', 'N 52 30 58.6 E 13 22 39.7', '52 30 58,6 Nord 13 22 39,7 Ost', '52 Grad 30 Minuten 58,6 Sekunden Nord, 13 Grad 22 Minuten 39,7 Sekunden Ost', 'Berlin 52,51628, 13,37770', 'Berlin 52.516, 13.377', 'Haus 13.37770 E und 52.51628 N', '52° 30.977 N und 13° 22.662 E', '52 30.977 N 13 22.662 E', '52:30:58.6 N 13:22:39.7 E', '52-30-58.6N 13-22-39.7E', '52.51628 north latitude and 13.37770 east longitude', '52,51628,13,37770', 'www.google.com/maps/@52.51628,13.37770,17z', 'google.de/maps?q=52.51628,13.37770', 'geo:52.51628,13.37770', '13.37770 E, 52.51628', '52.51628, 13.37770 E bei Berlin', 'longitude 13.37770 and latitude 52.51628', 'Länge 13,37770 und Breite 52,51628', '13.37770 longitude and 52.51628 latitude', '52,51628° nördl. Breite, 13,37770° östl. Länge', '52,51628 n. Br. und 13,37770 ö. L.'];
  const unread = ['maps.app.goo.gl/abcdef', 'https://maps.app.goo.gl/abcdef', 'goo.gl/maps/abc', '9F4MG98H+GX', '9f4mg98h+gx Berlin', 'G98H+GX Berlin', '52 30 58 N und 13 22', '52 30 58 N', 'Berlin 52.516', '52.51628 N 13.37770', '52.51628 O, 13.37770', '52,51628° foo, 13,37770° bar', '52 30.976 13 22.662'];
  for (const text of read) { const p = findPoint(text); assert.ok(p?.lat !== undefined, text); near(p.lat, 52.5163, 5e-4); near(p.lon, 13.3777, 8e-4); }
  for (const text of unread) assert.equal(findPoint(text), null, text);
  near(findPoint('Hauptstr. 12 52.51628, 13.37770')?.lat, 52.51628, 1e-6);
  for (const text of ['33.8568 S, 151.2153', '33,8568° südl. Breite, 151,2153° östl. Länge', 'Position −33,8568 und 151,2153', '151.2153, S 33.8568']) { const p = findPoint(text); near(p?.lat, -33.8568, 1e-4); near(p.lon, 151.2153, 1e-4); }
  for (const text of [...read, ...unread]) {
    assert.ok(holdsPoint(text), text);
    for (let n = 3; n <= text.length; n++) {
      const part = text.slice(0, n).trim(); if (maybePoint(part)) continue;
      // What is sent holds at most whole degrees and minutes, one decimal, or six characters of a plus code, and no address of a link.
      if (/^[2-9a-z]{3,6}$/i.test(part)) continue;
      assert.ok(!/\d[.,]\d\d|\d\D+\d+\D+\d|\/|\+|geo:/.test(part) && (part.match(/\d/g) ?? []).length <= 4, `${text}: ${part}`);
    }
  }
});

test('addresses are searched, also while they are typed', () => {
  for (const text of ['Hauptstr. 12, 10115 Berlin', 'Straße des 17. Juni 135', 'Platz des 4. Juli 1', 'Musterweg 3.1', '1600 Pennsylvania Ave NW', '12 1/2 Main St', '221B Baker Street', 'Nördliche Ringstraße 12', 'Westliche Karl-Friedrich-Straße 5, Pforzheim', 'St.Georgen/Schwarzwald', 'Frankfurt a.M./Höchst', '10 Downing Street, SW1A 2AA', 'CR2 6XH', 'Bd. Saint-Michel 5', 'Plaza 25 de Mayo 3', 'Ost 7', '350 5th Ave, New York', 'Hauptstr. 5 // Hinterhaus']) for (let n = 3; n <= text.length; n++) { const part = text.slice(0, n).trim(); assert.ok(!maybePoint(part) && !findPoint(part), `${text}: ${part}`); }
  // Here a comma or dot can still be a decimal sign, so these wait for Enter.
  for (const text of ['Hauptstr. 12,10115 Berlin', '12,10115 Berlin', 'Weg 12,1010 Wien', 'Straße des 17.06.1953', 'Laugavegur 12,101 Reykjavík', 'MG Road 12,560001 Bangalore', 'Apt 5 12 10 W Main St', 'Unit 3-12-10 E Main St']) assert.ok(maybePoint(text) && !holdsPoint(text), text);
});

test('names of the map are cleaned, and tunnels are no streets', () => {
  const none = { roads: [{ line: [[0, 0], [50, 0]] }], streams: [], poi: [{ kind: 'x', sub: '', name: 'A\u0007 \u202Eb', at: [0, 0] }], numbers: [{ n: '1\u00002', at: [0, 0] }, { n: Array.from({ length: 30 }, (_, i) => 3300 + i).join(';'), at: [0, 0] }] }, name = (n, z) => ({ name: n, kind: 'minor', line: [[0, z], [50, z]] });
  const out = tidy({ ...none, names: [name('Weg', 0), name('Tunnel Nord', 40), name('x'.repeat(400), 0), name('\u0000', 0)] }, [[[0, 40], [50, 40]]]);
  assert.equal(numberFor(out.numbers.slice(1), '3328'), '3328', 'a long list of numbers stays whole');
  assert.deepEqual(out.names.map((o) => o.name.slice(0, 9)), ['Weg', 'xxxxxxxxx']); assert.ok(out.names[1].name.length <= 60);
  assert.ok(![out.poi[0].name, out.numbers[0].n].some((s) => /[\p{Cc}\p{Cf}]/u.test(s)));
  for (const p of PLACES) assert.ok(!JSON.parse(readFileSync(new URL(`../places/${p.id}.json`, import.meta.url))).names.some((o) => /ferry|aerialway/.test(o.kind) || /tunnel/i.test(o.name)), p.id);
});

test('the name of the town costs few tiles everywhere', () => {
  for (let lat = -85; lat <= 85; lat += 0.5) for (const lon of [0.001, 11.4, 179.99]) { const l = townTiles(lat, lon); assert.ok(l.length > 0 && l.length <= 9, `${l.length} tiles at ${lat}`); if (Math.abs(lat) < 60) assert.equal(l[0].z, 11); }
});

test('a typed house number wins over the name of the site', () => {
  const f = (properties) => ({ geometry: { coordinates: [11, 50] }, properties }), site = { name: 'Schule am See', street: 'Lange Straße', housenumber: '41c', postcode: '24000', city: 'Seestadt', type: 'house' }, first = (q, p = site) => toResults({ features: [f(p)] }, q)[0];
  for (const q of ['Lange Str. 41c, 24000 Seestadt', 'lange straße 41 c', 'Lange Straße 41C', '41c Lange Straße']) { const r = first(q); assert.equal(r.street, 'Lange Straße 41c', q); assert.match(r.detail, /^Schule am See/); }
  for (const q of ['Schule am See', 'Schule am See 24000 Seestadt', 'Lange Straße', 'Lange Straße 41', 'Lange Straße 4']) { const r = first(q); assert.equal(r.street, 'Schule am See', q); assert.match(r.detail, /^Lange Straße 41c/); }
  assert.equal(first('Seedorf 12', { housenumber: '12', village: 'Seedorf', country: 'Austria' }).street, 'Seedorf 12');
  assert.equal(first('Kapelle Oberndorf', { name: 'Stille-Nacht-Kapelle', city: 'Oberndorf', type: 'house' }).street, 'Stille-Nacht-Kapelle');
  assert.ok(!typedNumber('Schule, 5020 Salzburg', { housenumber: '5020', postcode: '5020' }) && typedNumber('Weg 12-14', { housenumber: '12-14' }) && !typedNumber('Weg', {}));
});

test('a chosen place lies well inside its house, and a courtyard is no house', () => {
  const box = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]], L = { ring: [[0, 0], [40, 0], [40, 6], [6, 6], [6, 40], [0, 40]], holes: [], h: 9, min: 0 }, yard = { ring: box(60, 0, 100, 40), holes: [box(70, 10, 90, 30).reverse()], h: 9, min: 0 }, data = { buildings: [L, yard], names: [{ name: 'Weg', line: [[-10, -5], [110, -5]] }], numbers: [{ n: '3', at: [20, 3] }] };
  const l = pickHouse(data, 39, 1); assert.ok(inRing(...l.at, L.ring) && distToRing(...l.at, L.ring) > 2);
  assert.equal(pickHouse(data, 80, 20), null); assert.ok(pickHouse(data, 65, 20)); assert.equal(pickHouse(data, 50, 20), null); assert.ok(pickHouse(data, 57, 20, 5)); assert.equal(pickHouse(data, 50, 20, 5), null);
  assert.deepEqual(addressOf(data, l), { number: '3', street: 'Weg', text: 'Weg 3' });
  const corner = { ...data, names: [...data.names, { name: 'Allee', line: [[20, -4], [20, -60]] }] }; assert.equal(addressOf(corner, l).text, 'Allee');
});

test('screen and place are the same point in both directions', () => {
  for (const [w, h] of [[390, 844], [1280, 800]]) for (const z of [0.5, 3, 9.7, 14.9, 18]) for (const [lat, lon] of [[48.7, 11.4], [-33.8, 151.2], [0, 0], [64, -21.9], [10, 179.99]]) {
    const v = tidyView(viewAt(lat, lon, z), w, h); let p = toScreen(v, w, h, lat, lon); near(p[0], w / 2, 1e-3); near(p[1], h / 2, 1e-3);
    for (const [x, y] of [[w * 0.3, h * 0.4], [w * 0.7, h * 0.6]]) { const q = toPlace(v, w, h, x, y); p = toScreen(v, w, h, q.lat, q.lon); near(p[0], x, 1e-3); near(p[1], y, 1e-3); }
    const c = zoomAt(v, w, h, w * 0.4, h * 0.55, 0.8), a = toPlace(v, w, h, w * 0.4, h * 0.55), b = toPlace(c, w, h, w * 0.4, h * 0.55); near(a.lat, b.lat, 1e-6); near(((a.lon - b.lon + 540) % 360) - 180, 0, 1e-6);
  }
  near(metresPerPixel(50, zoomFor(50, 600, 390)) * 390, 600, 1e-6);
});

test('the map has no edge to the east and west and asks for few tiles', () => {
  const w = 1280, h = 800; let v = viewAt(50, 170, 5);
  for (let i = 0; i < 400; i++) v = panBy(v, w, h, -300, i % 2 ? 40 : -40);
  assert.ok(v.x >= 0 && v.x < 1);
  // Every place one can choose has a link.
  for (const dy of [1e9, -1e9]) { const far = panBy(v, w, h, 0, dy); for (const y of [0, h / 2, h]) { const p = roundPlace(toPlace(far, w, h, 5, y)); assert.ok(Math.abs(p.lat) <= 85 && decodePlace(encodePlace(p)), `${p.lat}`); } assert.ok(Math.abs(Math.abs(unproject(far.x, far.y).lat) - 85) < 1e-6, 'the view ends there too'); }
  assert.ok(zoomAt(v, w, h, 0, 0, 99).z === MAX_ZOOM);
  for (const lon of [-179.999, 179.999]) { const xs = tilesIn(viewAt(50, lon, 12), 390, 844).map((q) => q.x); assert.ok(xs.includes(0) && xs.includes(4095), 'both sides of the date line'); }
  for (let z = -1; z < 19; z += 0.3) for (const lat of [0, 50, 84.9]) { const l = tilesIn(tidyView(viewAt(lat, 179.9, z), w, h), w, h); assert.ok(l.length > 0 && l.length <= 20, `${l.length} at ${z}`); for (const t of l) assert.ok(t.z >= 0 && t.z <= 14 && t.x >= 0 && t.x < 2 ** t.z && t.y >= 0 && t.y < 2 ** t.z); }
});

test('directions and towns', () => {
  const a = { lat: 50, lon: 10 };
  for (const [lat, lon, side] of [[50.01, 10, 0], [50.01, 10.0156, 1], [50, 10.01, 2], [49.99, 10, 4], [50, 9.99, 6], [50.01, 9.9844, 7]]) assert.equal(wayTo(a, { lat, lon }).side, side);
  near(wayTo(a, { lat: 50.01, lon: 10 }).metres, 1112, 1); near(wayTo({ lat: 0, lon: 179.99 }, { lat: 0, lon: -179.99 }).metres, 2224, 2);
  const l = [{ name: 'Ulm', kind: 'city', lat: 50.05, lon: 10 }, { name: 'Dorf', kind: 'village', lat: 50.01, lon: 10 }, { name: 'Viertel', kind: 'suburb', lat: 50, lon: 10 }];
  assert.equal(townOf(l, a), 'Dorf'); assert.equal(townOf(l, { lat: 50.055, lon: 10 }), 'Ulm'); assert.equal(townOf(l, { lat: 54, lon: 10 }), '');
});

test('a point without houses gets the same cabin every time, dry, on land and on water', () => {
  const none = { buildings: [], roads: [], squares: [], water: [], streams: [], green: [], land: [], poi: [], numbers: [], names: [] }, sea = [[-110, -110], [110, -110], [110, 110], [-110, 110]], shore = [[-3, -110], [110, -110], [110, 110], [-3, 110]], road = { kind: 'minor', sub: '', line: [[-100, 0], [100, 2]] };
  for (let i = 0; i < 12; i++) for (const [name, extra] of [['land', {}], ['sea', { water: [sea] }], ['two tiles of sea', { water: [sea.map(([x, y]) => [Math.min(x, 0), y]), sea.map(([x, y]) => [Math.max(x, 0), y])] }], ['road', { roads: [road] }], ['shore', { water: [shore.map(([x, y]) => [x + 6, y])] }]]) {
    const data = { ...none, ...extra, lat: 40 + i * 1.37, lon: -30 + i * 7.1 }, plan = makePlan(data), h = plan.home;
    assert.ok(isEmpty(data) && plan.invented && h.invented, name); assert.equal(plan.solids.length, 1);
    assert.ok(h.ring.every(([x, z]) => !plan.wet(x, z)) && !plan.wet(plan.tree.x, plan.tree.z) && plan.tree.r >= 0.9, `${name}: cabin and tree stand dry`);
    if (name === 'sea') assert.ok(plan.wet(45, 0) && plan.trees.length > 2, `${plan.trees.length} trees`);
    if (name === 'road') assert.ok(distToRing(h.cx, h.cz, h.ring) < plan.nearRoad(h.cx, h.cz).d, 'the road is free');
    assert.deepEqual(makePlan(data).trees, plan.trees);
  }
  const box = (x, z, r) => ({ ring: [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]], holes: [], h: 8, min: 0 }), d = { ...none, lat: 50, lon: 10 };
  assert.ok(!isEmpty({ ...d, buildings: [box(20, 0, 5)] }) && isEmpty({ ...d, buildings: [box(70, 0, 5)] }) && isEmpty({ ...d, buildings: [box(20, 0, 2)] }) && !isEmpty({ ...d, buildings: [box(0, 0, 2)] }));
  assert.ok(!isEmpty({ ...d, buildings: [0, 1, 2, 3].map((i) => box(Math.cos(i * 1.57) * 60, Math.sin(i * 1.57) * 60, 6)) }), 'a big square between houses is not empty');
});
