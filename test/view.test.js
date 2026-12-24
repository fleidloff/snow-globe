import test from 'node:test';
import assert from 'node:assert/strict';
import { makePlan } from '../src/plan.js';
import { cutOff, focusFor, hidden, missing, project, seekView } from '../src/view.js';

test('points land where the camera sees them', () => {
  const view = { pos: [0, 0, 10], look: [0, 0, 0], fov: 90 };
  assert.deepEqual(project(view, 1, [0, 0, 0]).map(Math.round), [0, 0, 10]);
  const [x, y] = project(view, 1, [10, 10, 0]); assert.ok(Math.abs(x - 1) < 1e-9 && Math.abs(y - 1) < 1e-9);
  assert.ok(cutOff(view, 1, [[0, 0, 0], [30, 0, 0]]) && !cutOff(view, 1, [[0, 0, 0]]) && !cutOff(view, 1, [[30, 0, 0]]));
  assert.ok(missing(view, 1, [[0, 0, 20]]) > 1);
});

test('tree and door are both sharp', () => {
  for (const [a, b] of [[8, 30], [12, 14], [10, 10]]) { const { focus, aperture } = focusFor([0, 0, 0], [[0, 0, a], [0, 0, b]]); for (const z of [a, b]) assert.ok(Math.abs(1 / focus - 1 / z) * aperture < 0.0161); }
});

test('the view at the door shows the door and its number, and a person in the way moves the camera', () => {
  const none = { lat: 50, lon: 9, buildings: [], roads: [], squares: [], water: [], streams: [], green: [], land: [], poi: [], numbers: [], names: [] };
  const plan = makePlan({ ...none, buildings: [{ ring: [[-6, -5], [6, -5], [6, 5], [-6, 5]], holes: [], h: 8, min: 0, colour: '' }] }), { door, home } = plan;
  const walls = (x, z) => (Math.abs(x) < 6 && Math.abs(z) < 5 ? 12 : plan.landAt(x, z)), seek = (people) => { const it = seekView({ ...plan, people, snowmen: [] }, 390 / 844, walls, () => false); let r; do r = it.next(); while (!r.done); return r.value; };
  const free = seek([]), at = (v, y) => project(v, 390 / 844, [door.x, home.lift + y, door.z])[1], size = (at(free, 2.9) - at(free, 0)) / 2;
  assert.ok(size > 0.12 && size < 0.2, `the door takes ${size} of the height`);
  assert.equal(missing(free, 390 / 844, [[door.x + door.nz * 1.25, home.lift + 2.05, door.z - door.nx * 1.25]]), 0, 'the number is in the picture');
  const to = [door.x + door.nx * 0.9, home.lift + 0.5, door.z + door.nz * 0.9], k = 0.25, man = { x: to[0] + (free.pos[0] - to[0]) * k, z: to[2] + (free.pos[2] - to[2]) * k };
  const body = (x, z) => (Math.hypot(x - man.x, z - man.z) < 0.7 ? plan.landAt(x, z) + 2 : 0);
  assert.ok(hidden(body, free.pos, to, 0), 'the person stands in the way of the first view'); assert.ok(!hidden(body, seek([man]).pos, to, 0), 'the new view is free');
});
