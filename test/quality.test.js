import test from 'node:test';
import assert from 'node:assert/strict';
import { Quality, pictureSize } from '../src/quality.js';

const run = (first, time) => { const q = new Quality(first), seen = []; for (let i = 0; i < 12; i++) seen.push(q.next(time(q.level))); return seen; };

test('a fast device keeps its quality', () => assert.ok(run(4, () => 0.0167).every((l) => l === 4)));
test('a slow device stops at the first smooth level', () => assert.equal(run(4, (l) => (l > 1 ? 0.04 : 0.016)).at(-1), 1));
test('a device with a 30 fps cap gets its first level back', () => assert.equal(run(3, () => 0.0333).at(-1), 3));
test('a very slow device that gains from the lowest level stays there', () => assert.equal(run(3, (l) => 0.03 + l * 0.02).at(-1), 0));

test('a saved picture stays inside the memory of the device', () => {
  for (const [w, h] of [[390, 844], [844, 390], [768, 1024], [1440, 900], [3840, 2160]]) for (const ratio of [0.75, 1, 1.35, 1.75]) for (const budget of [110e6, 420e6]) for (const side of [4096, 16384]) for (const samples of [0, 4]) {
    const p = pictureSize(w, h, ratio, { budget, side, samples });
    assert.ok(w * h * p.ratio ** 2 * (40 + 12 * p.samples) <= budget * 1.001 && Math.max(w, h) * p.ratio <= side + 1 && p.samples <= samples && p.ratio > 0.3);
  }
  assert.ok(pictureSize(1440, 900, 1.35, { budget: 420e6, side: 16384, samples: 4 }).ratio > 1.6);
});
