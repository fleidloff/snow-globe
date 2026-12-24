import { PLACES as READY } from '../src/places.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FLOOR_R, makePlan } from '../src/plan.js';
import { inRing } from '../src/geo.js';
import { MAX_SIGNS, OUTSIDE, SPACE, fitLabels, inOrder, isKnown, numberFor, placeSigns, signpost } from '../src/signs.js';
import { PLACES } from '../src/places.js';

const street = (name, z, kind = 'minor') => ({ name, kind, line: [[-50, z], [50, z]] }), hub = { x: 0, z: 0 };
const empty = { lat: 50, lon: 9, buildings: [], roads: [], squares: [], water: [], streams: [], green: [], land: [], numbers: [], poi: [], names: [] };

test('the own street comes first, then the best landmark, the main road and the water', () => {
  const mark = (name, type, x) => ({ name, type, x, z: 0 });
  const list = inOrder({ streets: [street('Far', 40), street('Main', 30, 'primary'), street('Own', 3), street('Own', 60), street('', 1)], waters: [street('Brook', 50)], marks: [mark('Baker', 'bakery', 2), mark('Dom', 'church', 25), mark('School', 'school', 9), mark('', 'church', 1), mark('Dom', 'church', 26)] }, hub);
  assert.deepEqual(list.map((o) => o.name), ['Own', 'Dom', 'Main', 'Brook', 'School', 'Far', 'Baker']);
  assert.equal(list[0].lines.length, 2);
});

test('signs keep their distance and their number', () => {
  const list = Array.from({ length: 60 }, (_, i) => ({ name: `S${i}`, type: 'street' }));
  const spots = function* () { for (let x = -100; x <= 100; x += 5) for (let z = -100; z <= 100; z += 5) yield { x, z, a: 0 }; };
  const out = placeSigns(list, spots, (x) => x > -60);
  assert.equal(out.length, MAX_SIGNS);
  out.forEach((s, i) => { assert.ok(s.x > -60); for (const o of out.slice(0, i)) assert.ok(Math.hypot(s.x - o.x, s.z - o.z) >= (i < 4 ? SPACE / 2 : SPACE)); });
  assert.deepEqual(placeSigns(list, function* () {}), []);
});

test('labels stay whole inside the glass, never overlap, and keep their order', () => {
  const circle = { x: 200, y: 200, r: 150 }, blocked = [{ cx: 200, cy: 230, w: 20, h: 40 }];
  let shown = 0;
  for (let seed = 0; seed < 400; seed++) {
    const at = (k) => ((seed * 37 + k * 101) % 211) / 211, boxes = Array.from({ length: 8 }, (_, k) => ({ id: k, x: 60 + at(k) * 280, y: 160 + at(k + 9) * 170, w: 40 + at(k + 20) * 130, h: k % 3 ? 22 : 40 }));
    const out = fitLabels(boxes, { circle, blocked });
    shown += out.length;
    assert.ok(out.length <= OUTSIDE && out.every((o, i) => !i || o.id > out[i - 1].id));
    for (const [i, o] of out.entries()) {
      for (const x of [-1, 1]) for (const y of [-1, 1]) assert.ok(Math.hypot(o.cx + x * o.w / 2 - circle.x, o.cy + y * o.h / 2 - circle.y) <= circle.r + 1e-6, 'inside the glass');
      for (const q of [...blocked, ...out.slice(0, i)]) assert.ok(Math.abs(q.cx - o.cx) * 2 >= q.w + o.w - 1e-6 || Math.abs(q.cy - o.cy) * 2 >= q.h + o.h - 1e-6, 'no overlap');
    }
  }
  assert.ok(shown > 1000);
  assert.deepEqual(fitLabels([{ x: 200, y: 260, w: 400, h: 20 }], { circle }), [], 'a label wider than the glass is left out');
  const [first] = fitLabels([{ x: 200, y: 300, w: 80, h: 20 }], { circle }), [next] = fitLabels([{ x: 200, y: 300, w: 80, h: 20, last: 6 }], { circle });
  assert.ok(first.place === 0 && next.place === 6, 'a label keeps its place');
});

test('the best landmark keeps its name when no post fits', () => {
  const list = inOrder({ streets: [street('Own', 3), street('Main', 30, 'primary')], waters: [], marks: [{ name: 'Dom', type: 'church', x: 25, z: 0 }] }, hub);
  const out = placeSigns(list, function* (o) { if (o.type === 'street') yield { x: o.lines[0][0][1], z: 0, a: 0 }; }, () => true);
  assert.deepEqual(out.map((s) => [s.name, !!s.bare]), [['Own', false], ['Dom', true], ['Main', false]]);
  const circle = { x: 0, y: 0, r: 300, wide: 180 }, [label] = fitLabels([{ x: 700, y: 900, w: 100, h: 30, far: true }], { circle });
  assert.ok(label.cx + 50 <= 180 && label.cy + 15 <= 300, 'a landmark outside the picture has its name at the edge');
  assert.deepEqual(fitLabels([{ x: 700, y: 900, w: 100, h: 30 }], { circle }), []);
});

test('a landmark behind the edge of the globe is on the signpost, near or far', () => {
  const at = (r, name) => ({ kind: 'school', sub: 'school', name, at: [0, -r] }), roads = [{ kind: 'minor', sub: '', line: [[-80, 6], [80, 6]] }];
  const post = makePlan({ ...empty, roads, poi: [at(300, 'Near school')], beyond: [at(630, 'Far school')] }).signs.find((s) => s.post);
  assert.ok(post && post.name === 'Near school' && post.metres === 300 && post.lead);
  assert.equal(makePlan({ ...empty, roads, poi: [at(300, '')], beyond: [at(630, 'Far school')] }).signs.find((s) => s.post).name, 'Far school');
});

test('a globe without names in the map has no signs', () => {
  assert.deepEqual(makePlan(empty).signs, []);
  assert.equal(signpost([]), undefined); assert.equal(signpost([{ type: 'church', at: [900, 0] }]), undefined);
  assert.equal(signpost([{ name: 'Near museum', type: 'museum', at: [0, 700] }, { name: 'Church', type: 'church', at: [903, 0] }]).metres, 700);
});

test('the number at the door is the searched one, else the one of the map', () => {
  const list = [{ n: '9', at: [5, 0] }, { n: '7 A', at: [9, 0] }];
  assert.equal(numberFor(list, '7a'), '7 A'); assert.equal(numberFor(list, '8'), '8', 'the searched number wins over the map'); assert.equal(numberFor(list), '9'); assert.equal(numberFor(list, '1234567890'), '9');
  assert.equal(numberFor([], '8'), '8'); assert.equal(numberFor([]), '');
  assert.equal(numberFor([{ n: '3300;3302', at: [0, 0] }]), '3300'); assert.equal(numberFor([{ n: '3300; 3302', at: [0, 0] }], '3302'), '3302'); assert.equal(numberFor([{ n: '1234567890', at: [0, 0] }]), '', 'a number is never cut');
  assert.equal(numberFor([{ n: '1234567890', at: [0, 0] }], '12'), '12', 'a map number that is too long does not hide the searched one'); assert.equal(numberFor([], '1234567890'), '');
});

for (const p of PLACES) test(`signs of ${p.id}`, () => {
  const data = JSON.parse(readFileSync(new URL(`../places/${p.id}.json`, import.meta.url))), plan = makePlan(data);
  const names = new Set([...data.names, ...data.streams, ...data.poi, ...(data.beyond ?? [])].map((o) => o.name));
  assert.ok(plan.signs.length > 3 && plan.signs.length <= MAX_SIGNS);
  assert.ok(plan.signs.some(isKnown));
  for (const [i, s] of plan.signs.entries()) {
    assert.ok(names.has(s.name), `${s.name} is in the map`);
    if (s.bare) { assert.ok(s.lead && Math.hypot(s.x, s.z) < FLOOR_R, s.name); continue; }
    assert.ok(Math.hypot(s.x, s.z) < FLOOR_R && !plan.solids.some((b) => inRing(s.x, s.z, b.ring)) && !plan.wet(s.x, s.z), s.name);
    for (const o of plan.signs.slice(0, i)) if (!o.bare) assert.ok(Math.hypot(s.x - o.x, s.z - o.z) >= 8, `${s.name} and ${o.name}`);
  }
});

test('the landmark has its label from every side of the still globe on a phone, and the own street too', () => {
  const circle = { x: 0, y: 0, r: 150 }, blocked = [{ cx: 0, cy: 40, w: 40, h: 44 }];
  for (const w of [90, 170, 230]) for (const d of [20, 90, 170, 260]) for (let a = 0; a < 6.28; a += 0.05) {
    const spot = (far, turn) => ({ x: Math.sin(a + turn) * far, y: 40 + Math.cos(a + turn) * far * 0.35 });
    const out = fitLabels([{ i: 'own', ...spot(12, 0), w: 120, h: 42 }, { i: 'lead', far: true, ...spot(d, 1), w, h: 42 }, { i: 'road', ...spot(80, 3), w: 120, h: 42 }], { circle, blocked }), names = out.map((b) => b.i);
    assert.ok(names.includes('lead') && names.includes('own'), `${w} ${d} ${a.toFixed(2)}: ${names}`);
    for (const b of out) assert.ok(Math.hypot(Math.abs(b.cx) + b.w / 2, Math.abs(b.cy) + b.h / 2) <= circle.r + 1e-6, 'inside the glass');
  }
});

test('the signpost names the near school and not a church far away', () => {
  const at = (name, type, d) => ({ name, type, at: [d, 0] });
  assert.equal(signpost([at('Church house', 'church', 630), at('School', 'school', 213)]).name, 'School');
  assert.equal(signpost([at('Church', 'church', 220), at('School', 'school', 213)]).name, 'Church', 'at about the same distance the better known one wins');
});

test('a number on the plate of a ready-made place is the number at its door', () => {
  for (const p of READY) { const number = /\d+\w*$/.exec(p.street)?.[0]; if (number) assert.equal(makePlan(JSON.parse(readFileSync(new URL(`../places/${p.id}.json`, import.meta.url)))).number, number, p.street); }
});
