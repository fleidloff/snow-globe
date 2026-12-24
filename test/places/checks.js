// Checks that run for each ready-made place. They are slow, so the test files beside this one share them out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { area, distToRing, inRing, metresPerUnit, project } from '../../src/geo.js';
import { decodePlace, encodePlace, roundPlace } from '../../src/hash.js';
import { FLOOR_R, GLASS_R, GLASS_Y, UNIT, makePlan } from '../../src/plan.js';
import { STEEP, crowded, doorPoints, flight, foreground, hidden, missing, project as seenAt, seekView, spin } from '../../src/view.js';
import { course, housePoints, journey, noRoom, seekLast } from '../../src/journey.js';
import { roundWay, seekWay, skyline } from '../../src/santa.js';
import { pickHouse, unproject } from '../../src/where.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);

const pointAt = (data, x, z) => { const m = metresPerUnit(data.lat, 0) * 4096, [px, py] = project(data.lat, data.lon, 0); return unproject(px + x / m, py + z / m); };
const moveTo = (data, to) => {
  const m = metresPerUnit(data.lat, 0) * 4096, [ax, ay] = project(data.lat, data.lon, 0), [bx, by] = project(to.lat, to.lon, 0), dx = (bx - ax) * m, dz = (by - ay) * m, p = ([x, z]) => [x - dx, z - dz], l = (r) => r.map(p);
  return { ...data, lat: to.lat, lon: to.lon, buildings: data.buildings.map((b) => ({ ...b, ring: l(b.ring), holes: b.holes.map(l) })), roads: data.roads.map((r) => ({ ...r, line: l(r.line) })), squares: data.squares.map((s) => ({ ...s, ring: l(s.ring) })), water: data.water.map(l), streams: data.streams.map((s) => ({ ...s, line: l(s.line) })), green: data.green.map((g) => ({ ...g, ring: l(g.ring) })), poi: data.poi.map((q) => ({ ...q, at: p(q.at) })), names: data.names.map((n) => ({ ...n, line: l(n.line) })) };
};

// The houses of a large town are shared out to several files, because node runs files side by side. Part k of n takes every n-th house.
export const chosenHouses = (id, k = 0, n = 1) => test(`every house chosen in ${id} is the home behind its link${n > 1 ? `, part ${k + 1} of ${n}` : ''}`, () => {
  const data = JSON.parse(readFileSync(new URL(`../../places/${id}.json`, import.meta.url)));
  let seen = 0;
  for (const [i, b] of data.buildings.entries()) {
    if (i % n !== k) continue;
    if (b.min > 1 || area(b.ring) < 12 || b.ring.some((p) => Math.hypot(...p) > 95)) continue;
    const tap = b.ring.reduce((s, p) => [s[0] + p[0] / b.ring.length, s[1] + p[1] / b.ring.length], [0, 0]), chosen = pickHouse(data, ...tap);
    if (!chosen) continue;
    const link = decodePlace(encodePlace(roundPlace(pointAt(data, ...chosen.at)))), moved = moveTo(data, link), again = pickHouse(moved), home = makePlan(moved).home;
    assert.ok(again, 'a house is at the new middle'); near(area(again.ring), area(chosen.ring), 0.01);
    assert.ok(inRing(0, 0, home.ring), `the home holds the middle, ${tap}`);
    if (!home.cut) assert.ok(Math.abs(home.area / area(chosen.ring) - 1) < 0.12, `home ${home.area} chosen ${area(chosen.ring)} at ${tap}`);
    seen++;
  }
  assert.ok(seen > 5, `${seen} houses`);
});

const move = (v, dx, dz) => (Array.isArray(v) ? (v.length === 2 && v.every(Number.isFinite) ? [v[0] + dx, v[1] + dz] : v.map((x) => move(x, dx, dz))) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, move(x, dx, dz)])) : v);

export const lights = (id) => test(`strings of lights and the tree stay out of the houses around ${id}`, () => {
  const data = JSON.parse(readFileSync(new URL(`../../places/${id}.json`, import.meta.url)));
  for (let dx = -40; dx <= 40; dx += 20) for (let dz = -40; dz <= 40; dz += 20) {
    const plan = makePlan(move(data, dx, dz)), where = `${id} ${dx} ${dz}`;
    if (!plan) continue;
    const { tree, door } = plan, side = Math.abs((tree.x - door.x) * door.nz - (tree.z - door.z) * door.nx), street = plan.nearRoad(tree.x, tree.z, plan.roads.filter((r) => !r.foot && !r.rail));
    assert.ok(plan.clearance(tree.x, tree.z) > 0.3 && !plan.wet(tree.x, tree.z) && plan.offRails(tree.x, tree.z, 1.6), `${where}: the tree`);
    assert.ok(tree.r <= 1.6 && tree.h <= 6.6 && side >= 4.99, `${where}: the tree is ${tree.r} wide, ${tree.h} high, ${side} beside the door`);
    assert.ok(!street.road || street.d > street.road.width / 2, `${where}: the tree stands on a road`);
    for (const g of plan.garlands) {
      for (const [x, y, z] of [g.a, g.b]) {
        const lamp = plan.lamps.some((l) => Math.hypot(l.x - x, l.z - z) < 0.05 && Math.abs(plan.landAt(l.x, l.z) + 4.3 - y) < 0.05);
        const wall = plan.solids.some((b) => !b.base && distToRing(x, z, b.ring) < 0.05 && y > b.lift + 2.5 && y < b.lift + b.eave);
        assert.ok(lamp || wall, `${where}: a string ends in the air`);
      }
      for (let t = 0.05; t < 0.96; t += 0.05) assert.ok(!plan.solids.some((b) => { const x = g.a[0] + (g.b[0] - g.a[0]) * t, z = g.a[2] + (g.b[2] - g.a[2]) * t; return inRing(x, z, b.ring) && distToRing(x, z, b.ring) > 0.05; }), `${where}: a string in a house`);
    }
  }
});

export const drain = (it) => { let r; do r = it.next(); while (!r.done); return r.value; };
const PHONE = 390 / 844, SCREENS = [PHONE, 1.6];
const roofs = (plan) => { const seen = new Map(), top = roofAt(plan); return (x, z) => { const i = Math.round(x * 2), j = Math.round(z * 2), k = i * 4096 + j; if (!seen.has(k)) seen.set(k, top(i / 2, j / 2)); return seen.get(k); }; };
const roofAt = (plan) => (x, z) => plan.solids.reduce((h, b) => (inRing(x, z, b.ring) && !b.holes.some((q) => inRing(x, z, q)) ? Math.max(h, b.lift + b.eave + b.rise * 0.6) : h), plan.landAt(x, z));

// The whole film after the plate: free of walls, roofs and trees, with the door in its shot and the house and its subject in the last picture.
export function checkFilm(plan, aspect, heightAt = roofs(plan)) {
  const blocked = noRoom(plan, heightAt, (x, y, z) => heightAt(x, z) + 0.6 > y), end = drain(seekView(plan, aspect, heightAt, blocked));
  const shot = drain(seekLast(plan, aspect, heightAt, blocked)), film = journey(plan, aspect, heightAt, end, shot), top = course(plan, heightAt), H = housePoints(plan);
  assert.ok(film.marks.names === 0 && film.marks.street > 3 && film.marks.door > film.marks.street && film.marks.last > film.marks.door && film.dur > film.marks.last + 4 && film.dur < 34, JSON.stringify(film.marks));
  let before = null;
  for (let t = 0; t <= film.dur; t += 0.05) {
    const { pos: [x, y, z], look } = film.path(t), turn = Math.atan2(look[0] - x, look[2] - z);
    assert.ok(Math.hypot(x, z) > FLOOR_R || top(x, z) < y, `the camera is in something at ${t.toFixed(2)}`);
    assert.ok(Math.hypot(x, y - GLASS_Y, z) < GLASS_R * 0.93, `the camera is in the glass at ${t.toFixed(2)}`);
    if (before) assert.ok(Math.hypot(x - before.x, y - before.y, z - before.z) < 6 && Math.abs(Math.atan2(Math.sin(turn - before.turn), Math.cos(turn - before.turn))) < 0.2, `a jump at ${t.toFixed(2)}`);
    before = { x, y, z, turn };
  }
  film.path(film.dur).pos.forEach((v, i) => assert.ok(Math.abs(v - shot.pos[i]) < 0.02, 'the way ends in the last picture'));
  const front = film.path((film.marks.door + 2.4 + film.marks.last) / 2);
  assert.ok(missing(front, aspect, doorPoints(plan)) < 0.1 && !hidden(crowded(plan, heightAt), front.pos, H.door, 0.1), 'the door is seen in its shot');
  const [, up] = seenAt(shot, aspect, H.middle); assert.ok(missing(shot, aspect, [H.middle]) === 0 && up < 0, 'the house is low in the last picture');
  assert.equal(missing(shot, aspect, [shot.subject.at]), 0, `the ${shot.subject.kind} is in the last picture`);
  if (shot.subject.kind !== 'house') assert.ok(!hidden(heightAt, shot.pos, [shot.subject.at[0], shot.subject.at[1] + 0.6, shot.subject.at[2]], 0), `nothing hides the ${shot.subject.kind}`);
  checkSanta(plan, aspect, heightAt, (s) => film.path(film.marks.last + 3 + s));
  return { film, shot, end };
}

// The sleigh is seen for 4 seconds in one piece, before the houses or over them, and no part of it is in a house. ahead gives the view some seconds from now.
export function checkSanta(plan, aspect, heightAt, ahead) {
  const air = { tops: course(plan, heightAt), walls: skyline(plan, heightAt) };
  for (const side of [1, -1]) {
    const way = drain(seekWay(ahead, aspect, air, side)); assert.ok(way, 'the sleigh finds a way');
    let run = 0, most = 0, before = null;
    for (let t = 0; t <= way.secs; t += 0.1) {
      const p = way.at(t / way.secs), n = way.at(t / way.secs + 0.01), l = Math.hypot(...n.map((v, i) => v - p[i])), view = ahead(t), q = view && seenAt(view, aspect, p);
      for (let s = -1.6; s < 9.8; s += 0.6) { const [x, y, z] = p.map((v, i) => v + ((n[i] - v) / l) * s * way.size); assert.ok(Math.hypot(x, z) > FLOOR_R || y > heightAt(x, z) + 0.2, `the sleigh is in a house at ${t.toFixed(1)}`); }
      if (before) assert.ok(Math.hypot(...p.map((v, i) => v - before[i])) < 4, 'it does not jump'); before = p;
      run = q && q[2] > 0 && Math.abs(q[0]) < 0.9 && q[1] > -0.7 && q[1] < 0.9 && !hidden(heightAt, view.pos, p, 0) ? run + 0.1 : 0; most = Math.max(most, run);
    }
    assert.ok(most >= 3.95, `the sleigh is seen for ${most.toFixed(1)} s`);
    const wide = (11.3 * way.size) / Math.hypot(...way.at(0.5).map((v, i) => v - ahead(way.secs / 2).pos[i])); assert.ok(wide > 0.12 && wide < 0.24, `it is ${wide.toFixed(2)} long for its distance`);
  }
}

// From outside it flies inside the glass, over the town, from one side of the picture to the other.
export function checkRound(heightAt) {
  for (const yaw of [0, 1.3, 3.4, 5]) for (const side of [1, -1]) { const { at } = roundWay(yaw, side), room = (g) => spin(at(g), yaw);
    for (let g = 0; g <= 1; g += 0.02) { const [x, y, z] = at(g); assert.ok(Math.hypot(x, y - GLASS_Y, z) < GLASS_R * 0.93 && y > heightAt(x, z) + 3, `${yaw} ${g}`); }
    assert.ok(room(0)[0] < -90 && room(1)[0] > 90 && Math.abs(room(0.5)[2]) < 40); }
}

export const SHAPES = SCREENS;

export const flights = (id) => { for (const aspect of SCREENS) test(`flight and end view of ${id} on a ${aspect < 1 ? 'phone' : 'laptop'}`, () => {
  const plan = makePlan(JSON.parse(readFileSync(new URL(`../../places/${id}.json`, import.meta.url)))), heightAt = roofs(plan);
  const blocked = noRoom(plan, heightAt, (x, y, z) => heightAt(x, z) + 0.6 > y), end = drain(seekView(plan, aspect, heightAt, blocked));
  assert.ok(missing(end, aspect, doorPoints(plan)) < 0.1, 'the door is whole');
  const { door } = plan; assert.ok(!hidden(crowded(plan, heightAt), end.pos, [door.x + door.nx * 0.9, plan.home.lift + 2.6, door.z + door.nz * 0.9], 0.1), 'nothing hides the door');
  const { near, rim } = foreground(end, aspect, heightAt, plan.landAt, 8); assert.deepEqual([near, rim], [0, 0], 'the foreground is free');
  assert.ok(Math.hypot(end.pos[0], end.pos[1] - GLASS_Y, end.pos[2]) < GLASS_R * 0.93, 'the camera is far inside the glass, so the wooden rim stays out');
  const far = Math.max(1, 1 / Math.min(1, aspect * 1.02)) * 505 * UNIT, start = { pos: [0, 12 + far * 0.24, far * 0.97], look: [0, 12, 0], fov: 26 }, turn = -Math.atan2(end.pos[0] - end.look[0], end.pos[2] - end.look[2]);
  const way = flight(plan, aspect, heightAt, start, end, turn + 0.6, turn), last = way.path(1);
  assert.ok(way.steepest <= STEEP + 0.03, `slope ${way.steepest}`); assert.equal(way.low, 0, 'no roof is touched');
  spin(last.pos, -last.yaw).forEach((v, i) => assert.ok(Math.abs(v - end.pos[i]) < 1e-6));
  way.path(0).pos.forEach((v, i) => assert.ok(Math.abs(v - start.pos[i]) < 1e-9));
  checkFilm(plan, aspect, heightAt); checkRound(heightAt);
}); };
