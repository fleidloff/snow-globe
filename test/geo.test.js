import test from 'node:test';
import assert from 'node:assert/strict';
import { area, clipLineRect, clipRect, inRing, metresPerUnit, project, stitch, tilesFor } from '../src/geo.js';
import { skeleton } from '../src/skeleton.js';

test('projection matches known tile numbers and scale', () => {
  assert.deepEqual(project(0, 0, 1), [1, 1]);
  const [x, y] = project(47.9455609, 12.9364225, 14).map(Math.floor);
  assert.deepEqual([x, y], [8780, 5699]);
  assert.ok(Math.abs(metresPerUnit(60, 14) * 2 - metresPerUnit(0, 14)) < 1e-9);
});

test('tile choice covers every edge the circle touches', () => {
  const lon = (8780 / 2 ** 14) * 360 - 180;
  assert.equal(tilesFor(47.94, lon, 150, 14).length, 2);
  assert.equal(tilesFor(47.94, lon + 0.011, 150, 14).length, 1);
  assert.deepEqual(new Set(tilesFor(0, 0, 150, 14).map((t) => `${t.x},${t.y}`)).size, 4);
  const line = tilesFor(0.005, 180, 150, 14).map((t) => t.x).sort((a, b) => a - b);
  assert.deepEqual(line, [0, 2 ** 14 - 1]);
});

const cut = (ring, buffer = 64) => {
  const out = [];
  for (const [x, y] of [[-1, -1], [0, -1], [-1, 0], [0, 0]].map((v) => v.map((n) => n * 4096))) {
    const seen = clipRect(ring, x - buffer, y - buffer, x + 4096 + buffer, y + 4096 + buffer).map((p) => p.map(Math.round));
    const own = seen.length ? clipRect(seen, x, y, x + 4096, y + 4096) : [];
    if (own.length) out.push(own);
  }
  return out;
};
const seams = [-4096, 0, 4096];

test('a building over a tile corner becomes one whole ring', () => {
  const ring = [[-300, -200], [280, -170], [260, 240], [-310, 190]];
  const got = stitch(cut(ring), seams, seams);
  assert.equal(got.length, 1);
  assert.ok(Math.abs(area(got[0]) / area(ring) - 1) < 0.01);
});

test('a U-shaped building and a courtyard survive the seam', () => {
  const u = [[-100, 0], [100, 0], [100, 50], [-40, 50], [-40, 90], [100, 90], [100, 150], [-100, 150]].map(([x, y]) => [x, y + 500]);
  const got = stitch(cut(u), seams, seams);
  assert.equal(got.length, 1);
  assert.ok(Math.abs(area(got[0]) - area(u)) < 1);
  const outer = [[-90, 300], [90, 300], [90, 480], [-90, 480]], hole = [[-30, 340], [-30, 440], [30, 440], [30, 340]];
  const both = stitch([...cut(outer), ...cut(hole)], seams, seams);
  assert.deepEqual(both.map((r) => Math.sign(area(r))).sort(), [-1, 1]);
});

test('a building that only sits in the buffer appears once', () => {
  assert.equal(stitch(cut([[5, 5], [40, 5], [40, 40], [5, 40]]), seams, seams).length, 1);
});

test('a line is cut at the tile and keeps its bends', () => {
  assert.deepEqual(clipLineRect([[-5, 5], [5, 5], [5, 20]], 0, 0, 10, 10), [[[0, 5], [5, 5], [5, 10]]]);
  assert.equal(clipLineRect([[1, 1], [20, 1], [20, 5], [1, 5]], 0, 0, 10, 10).length, 2);
});

test('skeleton roofs cover the whole footprint', () => {
  const shapes = {
    rect: [[0, 0], [12, 0], [12, 8], [0, 8]],
    square: [[0, 0], [8, 0], [8, 8], [0, 8]],
    L: [[0, 0], [20, 0], [20, 8], [9, 8], [9, 18], [0, 18]],
    T: [[0, 0], [20, 0], [20, 6], [13, 6], [13, 16], [7, 16], [7, 6], [0, 6]],
    U: [[0, 0], [24, 0], [24, 16], [17, 16], [17, 7], [7, 7], [7, 16], [0, 16]],
    plus: [[4, 0], [8, 0], [8, 4], [12, 4], [12, 8], [8, 8], [8, 12], [4, 12], [4, 8], [0, 8], [0, 4], [4, 4]],
    odd: [[0, 0], [14.2, 1.1], [13.1, 9.3], [6.2, 8.4], [5.9, 14.7], [-0.8, 13.9]],
    octagon: Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4) * 4, Math.sin((i * Math.PI) / 4) * 4]),
  };
  for (const [name, r] of Object.entries(shapes)) {
    const f = skeleton(r);
    assert.ok(f, name);
    assert.equal(f.length, r.length, name);
  }
  assert.ok(Math.abs(Math.max(...skeleton(shapes.rect).flat().map((p) => p[2])) - 4) < 1e-6);
  assert.ok(inRing(4, 4, shapes.rect));
});
