import test from 'node:test';
import assert from 'node:assert/strict';
import { makePlan } from '../src/plan.js';
import { ownWay } from '../src/journey.js';
import { roundWay, seekWay } from '../src/santa.js';
import { project } from '../src/view.js';
import { GLASS_R, GLASS_Y } from '../src/plan.js';
import { Town } from '../src/town.js';
import { CameraMan } from '../src/camera.js';
import { readFileSync, readdirSync } from 'node:fs';
import { t } from '../src/i18n.js';
import { SHAPES, checkFilm, checkSanta, drain } from './places/checks.js';
import { describe, plateScene, plateTime, retryAfter, sceneTime, writeTime } from '../src/film.js';

test('the plate is dark first, then lit, and every letter is there before the camera leaves', () => {
  for (let n = 1; n <= 230; n++) {
    let before = plateScene(0, n);
    assert.ok(before.candle === 0 && before.written === 0 && before.room < 0.1);
    for (let t = 0; t < 14; t += 0.05) { const s = plateScene(t, n); assert.ok(s.written >= before.written && s.room >= before.room && s.written <= 2 && s.candle < 1.8); before = s; }
    assert.ok(plateScene(plateTime(n), n).written > 1.6);
    assert.ok(plateTime(n) < 12 && writeTime(n) >= 1.5);
  }
});

test('the wait between two tries grows to two minutes', () => {
  const waits = Array.from({ length: 12 }, (_, i) => retryAfter(i));
  assert.equal(waits[0], 9); assert.equal(waits.at(-1), 120);
  waits.reduce((a, b) => { assert.ok(b >= a && b <= a * 2); return b; });
});

const none = { lat: 50, lon: 9, buildings: [], roads: [], squares: [], water: [], streams: [], green: [], land: [], poi: [], numbers: [], names: [] };
const box = (x, z, w, d, h = 8) => ({ ring: [[x, z], [x + w, z], [x + w, z + d], [x, z + d]], holes: [], h, min: 0, colour: '' });
const rows = Array.from({ length: 13 }, (_, i) => i * 14 - 84).flatMap((x) => [box(x - 5, -5, 10, 10), box(x - 5, 21, 10, 10)]), line = [[-90, 13], [90, 13]], street = { kind: 'minor', sub: '', line }, named = { name: 'Weg', kind: 'minor', line };

for (const aspect of SHAPES) {
  const at = aspect < 1 ? 'phone' : 'laptop', all = (name, data, look) => test(`film on a ${at}: ${name}`, () => { const plan = makePlan({ ...none, ...data }); look(plan, checkFilm(plan, aspect)); });
  all('along the own street', { buildings: rows, roads: [street], names: [named] }, (plan, { film }) => {
    assert.ok(film.street && plan.own.name === 'Weg');
    const way = ownWay(plan), a = film.path(film.marks.street + 3).pos; assert.ok(way.length > 50 && Math.min(...way.map((p) => Math.hypot(p[0] - a[0], p[1] - a[2]))) < 3, 'the camera is over the street');
  });
  all('a street without a name', { buildings: rows, roads: [street] }, (plan, { film }) => assert.ok(film.street && !plan.own));
  all('no street at all', { buildings: rows }, (plan, { film, shot }) => assert.ok(!film.street && shot.subject));
  all('a very short street', { buildings: rows, roads: [{ ...street, line: [[-6, 13], [6, 13]] }], names: [{ ...named, line: [[-6, 13], [6, 13]] }] }, (plan, { film }) => assert.ok(!film.street));
  all('a house far from its street', { buildings: [box(-5, -5, 10, 10), box(40, 20, 10, 10), box(-50, 20, 10, 10)], roads: [{ ...street, line: [[-90, 38], [90, 38]] }], names: [{ ...named, line: [[-90, 38], [90, 38]] }] }, (plan, { film }) => assert.ok(film.street));
  all('a giant house', { buildings: [box(-22, -22, 44, 34, 90), ...rows.slice(0, 6)], roads: [{ ...street, line: [[-90, 22], [90, 22]] }], names: [{ ...named, line: [[-90, 22], [90, 22]] }] }, () => {});
  const lane = Array.from({ length: 13 }, (_, i) => i * 14 - 84).flatMap((x) => [box(x - 7, -9, 14, 10, 18), box(x - 7, 3.5, 14, 10, 18)]), narrow = { ...street, line: [[-90, 2.2], [90, 2.2]] };
  all('a lane so narrow that roofs hide it', { buildings: lane, roads: [narrow], names: [{ ...named, line: narrow.line }] }, (plan, { film }) => assert.ok(ownWay(plan) && !film.street, 'straight to the door'));
  test(`the sleigh crosses the free sky of the last picture on a ${at}, and before a cut it is seen as well`, () => {
    const plan = makePlan({ ...none, buildings: rows, roads: [street], names: [named] }), { shot } = checkFilm(plan, aspect), flat = () => 0, air = { tops: flat, walls: flat };
    checkSanta(plan, aspect, flat, () => shot); checkSanta(plan, aspect, flat, (s) => (s > 9 ? null : shot));
    assert.ok(drain(seekWay(() => shot, aspect, air, 1)).sky > 0.95);
    assert.equal(drain(seekWay(() => shot, aspect, { tops: () => 90, walls: flat }, 1)), null, 'towers everywhere'); assert.equal(drain(seekWay(() => shot, aspect, { tops: flat, walls: () => 90 }, 1)), null, 'nothing can be seen');
    assert.equal(drain(seekWay((s) => (s > 3 ? null : shot), aspect, air, 1)), null, 'the cut comes too soon');
  });
  test(`the camera knows its views ahead on a ${at}`, () => {
    const plan = makePlan({ ...none, buildings: rows, roads: [street], names: [named] }), { film, shot, end } = checkFilm(plan, aspect), houses = (x, z) => (rows.some((b) => Math.abs(x - b.ring[0][0] - 5) < 5 && Math.abs(z - b.ring[0][1] - 5) < 5) ? 11 : 0);
    const m = new CameraMan(false); m.resize(390, 390 / aspect); m.town = { plan, film, last: shot, best: end, shape: aspect, heightAt: houses, blocked: () => false }; m.stand(shot); const shots = m.shots(); assert.ok(shots.length);
    const at = (tour, secs, off = 0.06) => { m.stand(shot); m.from = null; m.yaw = m.nearYaw; m.pitch = 0.135; m.zoom = 0.94; m.lift = 0; m.near = 1; m.white = 0; m.queue = []; m.tour = tour; m.update(0, 0, true); const v = m.ahead(secs); for (let i = 0; i < secs * 60; i++) m.update(1 / 60, 0, true); const p = m.pos.clone().applyAxisAngle({ x: 0, y: 1, z: 0 }, -m.yaw).toArray(); assert.ok(Math.hypot(...p.map((c, i) => c - v.pos[i])) < off * Math.max(1, Math.hypot(...p) / 20), `${tour?.kind}: ${p} is not ${v.pos}`); };
    at({ kind: 'film', t: 5 + film.marks.door + 0.5, dur: 5 + film.dur }, 6, 0.2); at({ kind: 'film', t: 5 + film.marks.last + 3, dur: 5 + film.dur }, 10, 0.2); at({ kind: 'rest', t: 2, dur: 20, yaw: m.nearYaw }, 9);
    for (const s of shots) { at({ kind: 'shot', t: 1, dur: s.dur, shot: s }, 8); assert.equal(m.ahead(s.dur), null); }
    m.tour = { kind: 'out' }; assert.equal(m.ahead(1), null);
    m.tour = { kind: 'film', t: 5 + film.dur }; assert.ok(m.ahead(19)); assert.equal(m.ahead(21), null, 'the first shot of the tour has begun');
    m.tour = null; m.want = { yaw: m.yaw, pitch: m.pitch, zoom: m.zoom }; assert.ok(m.settled); m.zoomBy(-0.3); assert.ok(!m.settled);
    // The tour does not fly to the door when the camera is there already.
    m.stand(end); m.tour = m.from = null; m.yaw = m.want.yaw = m.nearYaw; m.pitch = m.want.pitch = 0.135; m.zoom = m.want.zoom = 0.94; m.update(0, 0, true); m.startTour(); assert.equal(m.tour.kind, 'rest');
  });
  test(`a touch in any shot moves the camera softly on a ${at}`, () => {
    const plan = makePlan({ ...none, buildings: rows, roads: [street], names: [named] }), { film, shot, end } = checkFilm(plan, aspect), houses = (x, z) => (rows.some((b) => Math.abs(x - b.ring[0][0] - 5) < 5 && Math.abs(z - b.ring[0][1] - 5) < 5) ? 11 : 0);
    const { street: a, door, last } = film.marks, local = (m) => m.pos.clone().applyAxisAngle({ x: 0, y: 1, z: 0 }, -m.yaw);
    for (const when of [2, 5 + 1, 5 + 3.4, 5 + a + 1, 5 + (a + door) / 2, 5 + door + 1, 5 + (door + last) / 2, 5 + last + 2, 5 + film.dur - 0.3]) {
      const m = new CameraMan(false); m.resize(390, 390 / aspect); m.town = { plan, film, last: shot, best: end, shape: aspect, heightAt: houses, blocked: () => false }; m.stand(shot); m.tour = { kind: 'film', t: when, dur: 99 };
      for (let i = 0; i < 3; i++) m.update(1 / 60, 0, true);
      let p = local(m), fov = m.camera.fov; const steps = []; m.touch(); assert.equal(m.tour, null);
      for (let i = 0; i < 120; i++) { m.update(1 / 60, 0, true); const q = local(m); steps.push(q.distanceTo(p)); assert.ok(Math.abs(m.camera.fov - fov) < 1, `${when.toFixed(1)}: the lens jumps ${(m.camera.fov - fov).toFixed(1)}`); p = q; fov = m.camera.fov; }
      const all = steps.reduce((s, v) => s + v, 0), most = Math.max(...steps); assert.ok(most < Math.max(1, all * 0.04), `${when.toFixed(1)}: ${most.toFixed(1)} of ${all.toFixed(1)} units in one frame`);
    }
  });
  all('an invented cabin', {}, (plan, { film }) => assert.ok(plan.invented && !plan.own && !plan.number && !film.street && plan.signs.length === 0));
}

test('with reduced motion the train, the walkers and the lights stand still', () => {
  const still = Object.getOwnPropertyDescriptor(Town.prototype, 'still').get, town = { track: [[-50, 0], [50, 0]], get still() { return still.call(this); } };
  assert.equal(sceneTime(true, 5, town), sceneTime(true, 900, town)); assert.ok(sceneTime(true, 5, town) > 0, 'the train is inside');
  assert.equal(sceneTime(true, 5, { still: still.call({}) }), 0); assert.equal(sceneTime(false, 5, town), 5);
});

test('the hidden text holds the names and the number at the door', () => {
  const text = describe(t, ['Weg', 'Sankt Anna'], '12a'); for (const part of ['Weg', 'Sankt Anna', '12a']) assert.ok(text.includes(part), text);
  assert.ok(!/undefined|\d/.test(describe(t, ['Weg'], undefined))); assert.equal(describe(t, [], ''), '');
});

test('the sleigh leaves the sky as soon as reduced motion is switched on', () => {
  for (const [calm, seen] of [[false, true], [true, false]]) { const town = { plan: { walkers: [] }, walkers: [], santa: { visible: true, setMatrixAt() {}, instanceMatrix: {} }, santaRun: { t0: 1, ...roundWay(0, 1) }, santaSeek: null }; Town.prototype.update.call(town, 5, calm); assert.equal(town.santa.visible, seen); assert.equal(!!town.santaRun, seen); }
});

test('the page loads every part of the app ahead', () => {
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8'); for (const f of readdirSync(new URL('../src/', import.meta.url))) assert.ok(page.includes(`"src/${f}"`) || page.includes(`./src/${f}`), f);
});
