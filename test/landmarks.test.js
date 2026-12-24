import test from 'node:test';
import assert from 'node:assert/strict';
import { MAJOR, landmarkOf, rankOf } from '../src/landmarks.js';
import { findRows, houseType, makePlan } from '../src/plan.js';

const box = (x, z, w, d) => [[x, z], [x + w, z], [x + w, z + d], [x, z + d]];

test('a place of worship is a church only if the map says so', () => {
  const at = (sub, name) => landmarkOf({ kind: 'place_of_worship', sub, name });
  assert.deepEqual(['christian', 'muslim', 'jewish', 'buddhist', 'hindu'].map((s) => at(s, 'Church Street')), ['church', 'mosque', 'synagogue', 'temple', 'temple']);
  assert.equal(at('place_of_worship', 'St. Marien Kirche'), 'church'); assert.equal(at(undefined, 'Hall of silence'), 'temple');
  assert.equal(landmarkOf({ kind: 'railway', sub: 'station' }), 'station'); assert.equal(landmarkOf({ kind: 'school', sub: 'kindergarten' }), 'kindergarten');
  assert.equal(landmarkOf({ kind: 'attraction', name: 'Old Mill' }), null); assert.equal(landmarkOf({ kind: 'unknown' }), null);
  assert.ok(rankOf('church') < rankOf('school') && rankOf('bakery') === MAJOR.size && !MAJOR.has('bakery'));
});

test('a sight is a church only if its name ends with a church word', () => {
  const at = (name) => landmarkOf({ kind: 'attraction', name });
  for (const n of ['Frauenkirche', 'Kölner Dom', "St Paul's Cathedral", 'Oude Kerk', 'Stille-Nacht-Kapelle', 'Holy Trinity Church']) assert.equal(at(n), 'church', n);
  for (const n of ['Churchill War Rooms', 'Westminster Bridge', 'Picasso-Haus Münster', 'Kerkstraat Mural', 'Freedom', 'Wisdom', 'Church Street Market']) assert.notEqual(at(n), 'church', n);
});

test('the steeple goes to the house that holds the point', () => {
  const house = (ring) => ({ ring, holes: [], h: 9, min: 0, colour: '' }), poi = (at) => [{ kind: 'place_of_worship', sub: 'christian', name: 'Kapelle', at }];
  const data = (at) => ({ lat: 50, lon: 9, buildings: [house(box(-6, -6, 12, 12)), house(box(25, 20, 7, 7)), house(box(33, 14, 20, 24))], roads: [], squares: [], water: [], streams: [], green: [], land: [], numbers: [], names: [], poi: poi(at) });
  assert.ok(makePlan(data([28, 24])).marks[0].b.cx < 32, 'a small chapel beside a large house'); assert.ok(makePlan(data([32.6, 34])).marks[0].b.cx > 33, 'a point outside goes to a house near it');
});

test('only a church gets a church tower', () => {
  for (const [sub, tower] of [['christian', true], ['muslim', false], ['jewish', false], ['buddhist', false], ['place_of_worship', false]]) for (const h of [9, 16, 30]) {
    const house = (ring) => ({ ring, holes: [], h, min: 0, colour: '' });
    const data = { lat: 50, lon: 9, buildings: [house(box(-6, -6, 12, 12)), house(box(25, 20, 16, 30))], roads: [], squares: [], water: [], streams: [], green: [], land: [], numbers: [], names: [], poi: [{ kind: 'place_of_worship', sub, name: 'House of prayer', at: [33, 35] }] };
    const { buildings, marks } = makePlan(data);
    assert.equal(marks.length, 1); assert.equal(buildings.some((b) => b.church || b.steeple || b.tower), tower, `${sub} ${h}`);
  }
});

test('every size of house has one type', () => {
  assert.deepEqual([[20, 5, true], [100, 40, false], [2000, 8, true], [400, 15, false], [120, 8, true], [120, 8, false]].map((a) => houseType(...a)), ['shed', 'tower', 'hall', 'block', 'detached', 'row']);
  for (let size = 1; size < 9000; size *= 1.3) for (let h = 2; h < 200; h *= 1.3) for (const free of [true, false]) assert.ok(['shed', 'tower', 'hall', 'block', 'detached', 'row'].includes(houseType(size, h, free)));
});

test('three like houses side by side are a terrace, two are not', () => {
  const house = (i, size = 80, h = 8) => ({ ring: box(i * 8, 0, 8, 10), size, h, min: 0 });
  const three = [0, 1, 2].map((i) => house(i)), a = findRows(three);
  assert.ok(three.every((b) => a.rowOf(b) === a.rowOf(three[0]) && a.rowOf(b)) && a.free.size === 0);
  const two = [house(0), house(1)], b = findRows(two); assert.ok(two.every((o) => !b.rowOf(o)) && b.free.size === 0);
  const mixed = [house(0), house(1, 80, 14), house(2)], c = findRows(mixed); assert.ok(mixed.every((o) => !c.rowOf(o)));
  const apart = [house(0), house(2), house(4)], d = findRows(apart); assert.ok(apart.every((o) => !d.rowOf(o)) && d.free.size === 3);
});
