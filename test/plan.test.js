import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FLOOR_R, splitFront, chooseRoof, estimateHeight, glassTop, heightUnknown, hiddenTwins, makePlan, softHeight, stackUp } from '../src/plan.js';
import { area, covered, distToRing, inRing, shareOf } from '../src/geo.js';
import { PLACES } from '../src/places.js';

test('height estimate grows with the footprint and stays sane', () => {
  assert.ok(heightUnknown(5) && heightUnknown(null) && !heightUnknown(7));
  for (let a = 1; a < 20000; a *= 1.3) for (const d of [0, 0.3, 0.6]) for (const r of [0, 0.5, 1]) {
    const h = estimateHeight(a, d, r);
    assert.ok(h >= 2 && h <= 18, `${a} ${h}`);
  }
  assert.ok(estimateHeight(15, 0.1, 0.5) < estimateHeight(80, 0.1, 0.5));
  assert.ok(estimateHeight(80, 0.1, 0.5) < estimateHeight(200, 0.1, 0.5));
  assert.equal(softHeight(12, 90), 12);
  assert.ok(softHeight(300, 80) <= 80);
});

test('an island in a lake is dry land', () => {
  const lake = [[-99, -99], [99, -99], [99, 99], [-99, 99]], island = [[-50, -50], [-50, 50], [50, 50], [50, -50]];
  assert.ok(area(lake) > 0 && area(island) < 0);
  assert.ok(!covered(0, 0, [lake, island]) && covered(70, 0, [lake, island]) && !covered(200, 0, [lake, island]));
});

test('a long front is divided without gaps', () => {
  const house = { area: 900, eave: 12 };
  for (let l = 1; l < 120; l += 1.7) {
    const parts = splitFront(l, house, Math.random);
    assert.equal(parts[0].from, 0); assert.equal(parts.at(-1).to, l);
    parts.forEach((p, i) => { assert.ok(p.to - p.from > (parts.length > 1 ? 4 : 0)); if (i) assert.equal(p.from, parts[i - 1].to); });
    assert.ok(parts.length > 1 === l >= 15);
  }
  assert.equal(splitFront(60, { ...house, church: true }, Math.random).length, 1);
});

test('roof choice', () => {
  const style = { hip: 0.2 }, base = { footprint: 120, depth: 4, height: 9, holes: 0, part: false, church: false, style, r: 0.5 };
  assert.equal(chooseRoof(base), 'gable');
  assert.equal(chooseRoof({ ...base, r: 0.9 }), 'hip');
  assert.equal(chooseRoof({ ...base, holes: 1 }), 'flat');
  assert.equal(chooseRoof({ ...base, depth: 0 }), 'flat');
  assert.equal(chooseRoof({ ...base, footprint: 5000, depth: 20 }), 'flat');
  assert.equal(chooseRoof({ ...base, church: true, footprint: 1900, depth: 9 }), 'gable');
});

test('an outline without height on top of the same house is dropped', () => {
  const sq = (x, z, s) => [[x, z], [x + s, z], [x + s, z + s], [x, z + s]];
  const b = (ring, h) => ({ ring, holes: [], h, min: 0, colour: '' });
  const data = { lat: 50, lon: 9, buildings: [b(sq(0, 0, 12), 9), b(sq(0.4, 0.3, 11.5), 5), b(sq(30, 0, 9), 5)], roads: [], squares: [], water: [], streams: [], green: [], land: [], numbers: [], poi: [], names: [] };
  assert.equal(makePlan(data).buildings.length, 2);
  assert.ok(makePlan({ ...data, buildings: [] }).invented);
});

test('a house that fills its block still gets a free tree', () => {
  const b = (ring, h, min = 0) => ({ ring, holes: [], h, min, colour: '' }), box = (x, z, w, d) => [[x, z], [x + w, z], [x + w, z + d], [x, z + d]];
  const around = [b(box(-10, -10, 20, 20), 40), b(box(-31, -31, 62, 20.9), 12), b(box(-31, 10.1, 62, 20.9), 12), b(box(-31, -10, 20.9, 20), 12), b(box(10.1, -10, 20.9, 20), 12)];
  const plan = makePlan({ lat: 48, lon: 11, buildings: [...around, b(box(-4, -4, 8, 8), 60, 40)], roads: [], squares: [], water: [], streams: [], green: [], land: [], numbers: [], poi: [], names: [] });
  assert.ok(!plan.solids.some((o) => inRing(plan.tree.x, plan.tree.z, o.ring)));
  const upper = plan.buildings.find((o) => o.base), under = plan.home;
  assert.ok(upper.base <= under.eave + under.rise + 0.6 && upper.total > upper.base + 1, 'the upper part stands on the lower one');
});

for (const p of PLACES) test(`ready-made place ${p.id}`, () => {
  const data = JSON.parse(readFileSync(new URL(`../places/${p.id}.json`, import.meta.url)));
  const plan = makePlan(data);
  assert.ok(plan.buildings.length >= 5);
  for (const b of plan.buildings) {
    for (const [x, z] of b.ring) {
      assert.ok(Math.hypot(x, z) < FLOOR_R, 'inside the floor');
      assert.ok(b.eave < glassTop(Math.hypot(x, z)), 'below the glass');
    }
    assert.ok(Number.isFinite(b.eave + b.rise) && b.eave > 1.5);
    if (b.tower?.top) assert.ok(b.tower.top < glassTop(Math.hypot(b.tower.x, b.tower.z)));
  }
  for (const o of [plan.tree, ...plan.lamps, ...plan.cars, ...plan.trees, ...plan.snowmen, ...plan.people]) assert.ok(!plan.solids.some((b) => inRing(o.x, o.z, b.ring)), 'nothing stands in a wall');
  for (const b of plan.solids) if (b.door) assert.ok(Math.abs(plan.landAt(b.door.x + b.door.nx, b.door.z + b.door.nz) - b.lift) < 1.2, 'the door meets the ground');
  const again = makePlan(JSON.parse(JSON.stringify(data)));
  const flat = (list) => JSON.stringify(list, (key, v) => (key === 'root' ? undefined : v));
  assert.equal(flat(again.buildings), flat(plan.buildings));
});

test('a house that is twice in the map is built once, at every scale', () => {
  const pair = [{"h":5,"min":0,"ring":[[-1.1,-29.2],[24.3,-15.7],[27.9,-22.1],[35.5,-20.1],[33.1,-14.5],[40.2,-11.7],[19.9,39.2],[13.2,41.6],[7.2,40],[-26.2,13],[-42.1,-2.6],[-22.2,-40]],"holes":[]},{"h":33,"min":0,"ring":[[-22.6,-40.4],[24.3,-15.7],[28.3,-23.2],[35.5,-20.1],[33.1,-14.5],[40.2,-11.7],[19.1,34.1],[17.2,38],[14.4,40.8],[11.6,41.6],[9.2,41.2],[7.2,40],[-26.6,13.4],[-26.2,13],[-42.1,-2.6],[-38.2,-10.1],[-39,-10.5],[-37,-14.9],[-37.8,-15.3],[-31.4,-27.2],[-30.6,-26.8],[-28.2,-31.6],[-27.4,-31.2]],"holes":[[[13.2,22.1],[25.9,-5.7],[19.9,-8.5],[7.2,15.8],[9.2,17.3],[8,19.7]],[[0,13.8],[4,6.2],[-15.1,-4.1],[-19.9,4.2],[-15.9,7],[-14.3,5],[-4.7,10.2],[-5.5,10.6]],[[10.4,-5.3],[13.6,-11.7],[-5.9,-22.1],[-9.1,-15.7]]]}];
  for (const k of [0.1, 0.57, 0.71, 1.28, 9]) {
    const list = pair.map((b) => ({ ...b, ring: b.ring.map((p) => p.map((v) => v * k)), holes: b.holes.map((h) => h.map((p) => p.map((v) => v * k))) }));
    assert.deepEqual([...hiddenTwins(list)].map((b) => b.h), [5]);
  }
  const box = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], block = { h: 20, min: 0, ring: box(0, 0, 60, 60), holes: [box(10, 10, 50, 50).reverse()] };
  assert.equal(hiddenTwins([block, { h: 5, min: 0, ring: box(20, 20, 30, 30), holes: [] }]).size, 0, 'a house in the courtyard stays');
  assert.equal(hiddenTwins([block, { h: 5, min: 0, ring: box(50, 0, 80, 60), holes: [] }]).size, 0, 'a neighbour stays');
});

test('the blocks of a tower keep their shape and nothing hangs in the air', () => {
  const box = (r) => [[-r, -r], [r, -r], [r, r], [-r, r]], part = (r, base, total, limit) => ({ ring: box(r), holes: [], area: 4 * r * r, base, total, limit });
  const tower = [part(30, 0, 12, 40), part(20, 12, 80, 48), part(10, 80, 200, 60)];
  stackUp(tower);
  for (const b of tower) assert.ok(b.total <= b.limit + 1e-9 && b.root === tower[0]);
  assert.ok(Math.abs(tower[1].base - tower[0].total) < 1e-9 && Math.abs(tower[2].total / tower[1].total - 2.5) < 1e-9);
  const twin = [part(30, 0, 12, 40), { ...part(8, 0, 20, 40), ring: box(8).map(([x, y]) => [x + 22, y + 22]) }]; stackUp(twin);
  assert.ok(Math.max(...twin[1].ring.map((p) => p[0])) < 29.95 && twin[0].ring[1][0] === 30, 'no two walls in one place');
  const mushroom = [part(6, 0, 20, 60), part(20, 20, 40, 60)];
  stackUp(mushroom); assert.equal(mushroom[1].base, 0);
  for (const p of PLACES) { const plan = makePlan(JSON.parse(readFileSync(new URL(`../places/${p.id}.json`, import.meta.url))));
    for (const b of plan.buildings) if (b.base) assert.ok(shareOf(b.ring, (x, z) => plan.buildings.some((o) => o !== b && o.base < b.base && o.total > b.base - 0.7 && inRing(x, z, o.ring)), 40) >= 0.85, p.id); }
});

test('a block that fills the yard of a tower is not the home, the whole building is', () => {
  const ring = (x, z) => [[-x, -z], [x, -z], [x, z], [-x, z]], yard = ring(15, 15), house = (more) => ({ holes: [], height: null, min: 0, ...more });
  const data = { lat: 40, lon: -74, buildings: [house({ ring: ring(50, 30), holes: [[...yard].reverse()], height: 30 }), house({ ring: yard, height: 40 }), house({ ring: ring(25, 20), min: 30, height: 90 })], roads: [], names: [], streams: [], squares: [], green: [], land: [], water: [], poi: [], numbers: [] };
  assert.ok(makePlan(data).home.area > 5000);

  // What cannot be a home never stops the globe: the cabin takes its place.
  const box = (x0, z0, w, d) => [[x0, z0], [x0 + w, z0], [x0 + w, z0 + d], [x0, z0 + d]];
  for (const rings of [[box(-1, -1, 2, 2)], [box(-7, -1, 14, 200)], [box(75, -40, 90, 80), box(-165, -40, 90, 80), box(-40, 75, 80, 90), box(-40, -165, 80, 90)], [box(-2.4, -2.4, 4.8, 4.8)]]) assert.ok(makePlan({ ...data, buildings: rings.map((r) => house({ ring: r })) }).home, JSON.stringify(rings[0]));
});

test('the tree never stands in a house or in water, also without a good place', () => {
  const none = { lat: 50, lon: 9, roads: [], squares: [], water: [], streams: [], green: [], land: [], poi: [], numbers: [], names: [] }, box = (x, z, w, d) => ({ ring: [[x, z], [x + w, z], [x + w, z + d], [x, z + d]], holes: [], h: 9, min: 0, colour: '' });
  for (const gap of [1.4, 2, 2.6, 4]) {
    const buildings = []; for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) buildings.push(box(i * (9 + gap) - 4.5, j * (9 + gap) - 4.5, 9, 9));
    const plan = makePlan({ ...none, buildings }), { tree } = plan;
    assert.ok(plan.clearance(tree.x, tree.z) > 0 && !plan.wet(tree.x, tree.z), `${gap}: ${tree.x} ${tree.z}`);
  }
  const far = 110, water = (m) => [[[-far, -far], [far, -far], [far, -5 - m], [-far, -5 - m]], [[-far, 5 + m], [far, 5 + m], [far, far], [-far, far]], [[-far, -5 - m], [-5 - m, -5 - m], [-5 - m, 5 + m], [-far, 5 + m]], [[5 + m, -5 - m], [far, -5 - m], [far, 5 + m], [5 + m, 5 + m]]];
  for (const m of [0.7, 1, 1.4, 2]) { const plan = makePlan({ ...none, buildings: [box(-5, -5, 10, 10)], water: water(m) }), { tree } = plan; assert.ok(plan.clearance(tree.x, tree.z) > 0 && !plan.wet(tree.x, tree.z), `a pier with ${m}: ${tree.x} ${tree.z}`); }
});
