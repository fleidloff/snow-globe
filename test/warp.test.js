import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FLOOR_R, MOST, NEAR, makePlan, radiusFor } from '../src/plan.js';
import { area, distToRing, inRing } from '../src/geo.js';
import { cutLine, makeWarp } from '../src/warp.js';
import { PLACES } from '../src/places.js';

const none = { lat: 50, lon: 10, buildings: [], roads: [], squares: [], water: [], streams: [], green: [], land: [], poi: [], numbers: [], names: [] };
const box = (x, z, r, h = 8) => ({ ring: [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]], holes: [], h, min: 0, colour: '' });
const place = (p) => JSON.parse(readFileSync(new URL(`../places/${p.id}.json`, import.meta.url)));

test('the scale is true near the address, falls without a step and has an exact way back', () => {
  for (const radius of [220, 300]) {
    const w = makeWarp(FLOOR_R, radius); let before = 0;
    assert.ok(Math.abs(w.out(radius) - FLOOR_R) < 1e-9, 'the radius lies on the edge of the floor');
    for (let r = 0; r < radius * 1.5; r += 0.25) {
      const u = w.out(r), s = (w.out(r + 1e-4) - w.out(Math.max(0, r - 1e-4))) / (r ? 2e-4 : 1e-4);
      assert.ok(Math.abs(w.back(u) - r) < 1e-7, `${r} comes back as ${w.back(u)}`);
      assert.ok(Math.abs(s - w.slope(r)) < 1e-4 && w.slope(r) > 0.15 && w.slope(r) <= 1);
      assert.ok(r > 45 || u === r); assert.ok(!r || u > before); before = u;
      const a = r * 7, p = [Math.cos(a) * r, Math.sin(a) * r], q = w.metres(w.point(p)); assert.ok(Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-7);
    }
  }
});

test('a line is cut only where the scale changes, and stays where it was', () => {
  assert.deepEqual(cutLine([[-40, 0], [40, 0]]), [[-40, 0], [40, 0]]);
  const l = cutLine([[-200, 30], [200, 30]]);
  assert.deepEqual([l[0], l.at(-1)], [[-200, 30], [200, 30]]); assert.ok(l.every((p, i) => p[1] === 30 && (!i || (p[0] > l[i - 1][0] && p[0] - l[i - 1][0] <= 8.001))));
  const ring = box(100, 0, 20).ring; assert.ok(Math.abs(area(cutLine(ring, true)) - 1600) < 1e-6);
});

test('a thin area shows 300 m, every other area 220 m', () => {
  const houses = (n, d) => Array.from({ length: n }, (_, i) => box(Math.cos(i) * d, Math.sin(i) * d, 5)), street = (name, z) => ({ name, line: [[-500, z], [500, z]] }), two = [street('A', 10), street('B', 50)];
  const at = (buildings, names) => radiusFor({ ...none, buildings, names });
  assert.equal(at(houses(25, 100), two), 220); assert.equal(at(houses(24, 100), two), 300);
  assert.equal(at([...houses(24, 100), ...houses(50, 230)], two), 300, 'houses outside do not count');
  assert.equal(at([...houses(24, 100), box(9, 9, 2)], two), 300, 'a hut does not count'); assert.equal(at([...houses(24, 100), { ...box(9, 9, 9), min: 5 }], two), 300, 'an upper part does not count');
  assert.equal(at(houses(60, 100), [street('A', 10), street('A', 60), street('B', 230)]), 300, 'one street with two pieces is one');
  assert.equal(at([], []), 300);
});

for (const p of PLACES) test(`no street of ${p.id} runs through a house`, () => {
  const data = place(p), plan = makePlan(data), houses = data.buildings; let seen = 0;
  const gap = (x, z) => Math.min(...houses.map((b) => (inRing(x, z, b.ring) ? 0 : Math.max(0, distToRing(x, z, b.ring)))));
  for (const r of plan.roads) for (let i = 1; i < r.line.length; i++) for (let k = 0; k < 4; k++) {
    const [a, b] = [r.line[i - 1], r.line[i]], x = a[0] + ((b[0] - a[0]) * k) / 4, z = a[1] + ((b[1] - a[1]) * k) / 4;
    if (Math.hypot(x, z) > FLOOR_R - 3) continue;
    seen++;
    const hit = plan.solids.find((o) => Math.hypot(o.cx - x, o.cz - z) < o.reach && inRing(x, z, o.ring) && !o.holes.some((h) => inRing(x, z, h)));
    if (hit) assert.ok(gap(...plan.warp.metres([x, z])) < 0.8, `${x.toFixed(1)} ${z.toFixed(1)}`);
  }
  assert.ok(seen > 200);
});

test('a long wall beside a street keeps its side of the street at every distance', () => {
  for (let d = 0; d < 200; d += 9) for (const radius of [220, 300]) {
    const wall = [[-90, d + 1.5], [90, d + 1.5], [90, d + 14], [-90, d + 14]], names = radius === 220 ? [{ name: 'A', line: [[0, 0], [9, 0]] }, { name: 'B', line: [[0, 0], [9, 0]] }] : [];
    const plan = makePlan({ ...none, names, buildings: [...Array.from({ length: 30 }, (_, i) => box(-60 + (i % 10) * 13, -20 - Math.floor(i / 10) * 14, 4)), { ring: wall, holes: [], h: 9, min: 0, colour: '' }], roads: [{ kind: 'minor', sub: '', line: [[-150, d], [150, d]] }] });
    assert.equal(plan.warp.radius, radius);
    const long = plan.solids.reduce((m, b) => (b.area > m.area ? b : m));
    for (const [x, z] of plan.roads[0].line) assert.ok(!inRing(x, z, long.ring), `${d} m, radius ${radius}`);
  }
});

test('a cabin joins the houses around it', () => {
  const far = Array.from({ length: 40 }, (_, i) => box(Math.cos(i) * (110 + i * 2), Math.sin(i) * (110 + i * 2), 5));
  // Empty ground, only a hut, and a point between huts: the home is the cabin, and the neighbours stay.
  for (const [name, more] of [['empty', []], ['a post on the point', [box(0, 0, 1)]], ['huts', [box(5, 1, 2), box(-9, 4, 2)]], ['four huts', [0, 1, 2, 3].map((i) => box(Math.cos(i * 1.57) * 70, Math.sin(i * 1.57) * 70, 2.3))]]) {
    const plan = makePlan({ ...none, buildings: [...far, ...more] });
    assert.ok(plan.invented && plan.home.invented, name); assert.ok(plan.solids.length > 35, `${name}: ${plan.solids.length} houses`);
    for (const b of plan.solids) if (b !== plan.home) assert.ok(distToRing(b.cx, b.cz, plan.home.ring) > 6, name);
  }
  assert.ok(!makePlan({ ...none, buildings: [...far, box(60, 0, 5), box(-60, 0, 5), box(0, 60, 5), box(0, -60, 5)] }).invented, 'a real house in reach is the home');
});

test('a crowded area keeps its near and its large houses', () => {
  const list = []; for (let x = -210; x <= 210; x += 13) for (let z = -210; z <= 210; z += 13) list.push(box(x, z, 3 + ((x * 7 + z * 13) & 3)));
  const plan = makePlan({ ...none, buildings: list }), all = makePlan({ ...none, buildings: list.filter((b) => Math.hypot(b.ring[0][0], b.ring[0][1]) < 60) });
  assert.equal(plan.buildings.length, MOST);
  assert.equal(plan.buildings.filter((b) => Math.hypot(b.cx, b.cz) < NEAR - 15).length, all.buildings.filter((b) => Math.hypot(b.cx, b.cz) < NEAR - 15).length);
  assert.ok(plan.buildings.every((b) => Math.hypot(b.cx, b.cz) < NEAR + 1 || b.cut || b.area > 60), 'the smallest far ones are gone');
  assert.ok(plan.buildings.some((b) => b.far) && plan.buildings.every((b) => !b.far || !b.door) && !plan.home.far);
});

test('the detail lies around the front door, also at a large hall and at a home far from the point', () => {
  const row = (z, x0 = -90) => Array.from({ length: 13 }, (_, i) => box(x0 + i * 15, z, 5)), street = (z) => ({ kind: 'minor', sub: '', line: [[-200, z], [200, z]] });
  const hall = makePlan({ ...none, buildings: [box(0, 0, 60), ...row(85), ...row(-85)], roads: [street(72), street(-72)] });
  assert.ok(hall.home.area > 10000);
  const pin = makePlan({ ...none, buildings: [...row(47), ...row(76)], roads: [street(60)] });
  for (const [name, p] of [['hall', hall], ['pin', pin]]) {
    const gap = (o) => Math.hypot(o.x - p.door.x, o.z - p.door.z);
    assert.ok(p.buildings.filter((b) => Math.hypot(b.cx - p.door.x, b.cz - p.door.z) < 40).every((b) => !b.far), `${name}: the neighbours`);
    assert.ok(p.lamps.filter((l) => gap(l) < 30).length > 1, `${name}: ${p.lamps.filter((l) => gap(l) < 30).length} lamps`); assert.ok(p.street && p.walkers.length > 2, `${name}: people in the street`);
    assert.ok(gap(p.hub) < 1 && p.lamps.every((l) => gap(l) < NEAR + 1));
  }
});
