import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FLOOR_R, along, makePlan } from '../src/plan.js';
import { distToRing, inRing, nearestOnSegment } from '../src/geo.js';
import { joined, platformFor, trainTrack, tracksOf } from '../src/train.js';
import { PLACES } from '../src/places.js';

const box = (x, z, w, d) => [[x, z], [x + w, z], [x + w, z + d], [x, z + d]], house = (ring, h = 8) => ({ ring, holes: [], h, min: 0, colour: '' });
const rail = (line) => ({ kind: 'rail', sub: 'rail', rail: true, bridge: false, line });
const town = (z, more = {}) => ({ lat: 50, lon: 9, buildings: [house(box(-6, -6, 12, 12))], roads: [rail([[-300, z], [0, z], [300, z]])], squares: [], water: [], streams: [], green: [{ kind: 'wood', ring: box(-300, -300, 600, 600) }], land: [], numbers: [], names: [], poi: [], ...more });
const gap = (line, x, z) => Math.min(...line.slice(1).map((p, i) => nearestOnSegment(x, z, line[i], p).d));

test('pieces of a railway become one track, and a track that leaves the globe is two', () => {
  const pieces = [{ line: [[0, 0], [40, 0]] }, { line: [[80, 0], [40, 0]] }, { line: [[-40, 0], [0, 0]] }];
  assert.equal(tracksOf(pieces).length, 1); assert.deepEqual(tracksOf(pieces)[0].map((p) => p[0]).sort((a, b) => a - b), [-40, 0, 40, 80]);
  assert.equal(joined([{ line: [[-140, -90], [60, -90]] }, { line: [[60, -90], [140, -90]] }]).length, 1);
  assert.equal(tracksOf([{ line: [[-80, 60], [-20, 60], [0, 160], [20, 60], [80, 60]] }]).length, 2);
});

test('nothing stands on a track, and a train drives only where its whole way is free', () => {
  let trains = 0;
  for (const z of [-90, -70, -55, -40, -20, -9, 9, 20, 40, 55, 70, 90]) {
    const plan = makePlan(town(z)), track = trainTrack(plan);
    for (const o of [...plan.trees, ...plan.lamps, ...plan.signs, ...plan.cars, ...plan.snowmen]) assert.ok(plan.nearRoad(o.x, o.z, plan.rails).d > 1, `something stands on the track ${z}`);
    if (!track) continue;
    trains++;
    for (const p of [track[0], track.at(-1)]) assert.ok(Math.hypot(...p) > FLOOR_R - 14, 'from edge to edge');
    assert.ok(gap(track, plan.door.x, plan.door.z) > 24);
    for (const o of plan.people) assert.ok(gap(track, o.x, o.z) > 4.5);
  }
  assert.ok(trains > 3);
  assert.ok(!trainTrack(makePlan(town(9))), 'not at the door');
  assert.ok(trainTrack(makePlan(town(-70))) && !trainTrack(makePlan(town(-70, { water: [box(20, -90, 25, 40)] }))), 'not over water');
  const between = (more) => trainTrack({ ...makePlan(town(-70)), rails: [{ ...rail([[-110, 30], [-30, 30], [30, 30], [110, 30]]) }], people: [], snowmen: [], cars: [], lamps: [], signs: [], trees: [], walkers: [], garlands: [], wall: null, market: null, door: { x: 0, z: -40 }, tree: { x: 0, z: -40, r: 3 }, solids: [], wet: () => false, ...more });
  assert.ok(between({}) && !between({ wet: (x) => Math.abs(x) < 8 }) && !between({ solids: [{ cx: 0, cz: 30, reach: 10, ring: box(-8, 25, 16, 10) }] }), 'also between two points of the track');
  const flat = makePlan(town(-70)); assert.ok(!flat.offRails(25, -70, 5) && flat.offRails(25, -40, 5));
  assert.ok(!trainTrack(makePlan(town(-70, { buildings: [house(box(-6, -6, 12, 12)), house(box(20, -80, 20, 20))] }))), 'not through a house');
});

test('the platform stands beside the track and is free', () => {
  const plan = makePlan(town(-70, { poi: [{ kind: 'railway', sub: 'station', name: 'Halt', at: [0, -64] }] })), p = platformFor(plan);
  assert.ok(p && plan.nearRoad(p.x, p.z, plan.rails).d > p.r && trainTrack(plan, p));
  assert.equal(platformFor(makePlan(town(-70))), null, 'no station, no platform');
});

for (const p of PLACES) test(`the train of ${p.id}`, () => {
  const plan = makePlan(JSON.parse(readFileSync(new URL(`../places/${p.id}.json`, import.meta.url)))), track = trainTrack(plan, platformFor(plan));
  for (const o of [...plan.trees, ...plan.snowmen]) assert.ok(!plan.rails.length || plan.nearRoad(o.x, o.z, plan.rails).d > 1);
  if (track) along(track, 1.5, 0, (x, z) => assert.ok(!plan.wet(x, z) && plan.solids.every((b) => !inRing(x, z, b.ring) && distToRing(x, z, b.ring) > 1.5)));
});
