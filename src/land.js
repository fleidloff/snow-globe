// The snow hill in the globe. Each house stands on its own flat terrace, so doors meet the ground.
import { gapTo } from './geo.js';

const smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

export function makeLand(solids, floor, height) {
  const size = floor * 2.2, n = Math.round(size / 0.7) + 1, step = size / (n - 1), grid = new Float32Array(n * n);
  const sum = new Float32Array(n * n), total = new Float32Array(n * n), most = new Float32Array(n * n);
  const hill = (x, z) => height * (0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, Math.hypot(x, z) / floor)));
  for (const b of solids) b.lift = b.door ? hill(b.door.x, b.door.z) : hill(b.cx, b.cz);
  for (const b of solids) b.lift = b.root?.lift ?? b.lift;
  const cell = (v) => Math.max(0, Math.min(n - 1, (v + size / 2) / step));
  for (const b of solids) {
    const xs = b.ring.map((p) => p[0]), zs = b.ring.map((p) => p[1]);
    for (let j = Math.ceil(cell(Math.min(...zs) - 4.5)); j <= cell(Math.max(...zs) + 4.5); j++) for (let i = Math.ceil(cell(Math.min(...xs) - 4.5)); i <= cell(Math.max(...xs) + 4.5); i++) {
      const x = i * step - size / 2, z = j * step - size / 2, o = j * n + i;
      const w = 1 - smooth((gapTo(x, z, b.ring) - 1.2) / 3.3);
      const way = b.door ? 1 - smooth((Math.hypot(b.door.x + b.door.nx - x, b.door.z + b.door.nz - z) - 1) / 2) : 0, k = w ** 3 + way * 6;
      sum[o] += b.lift * k; total[o] += k; most[o] = Math.max(most[o], w, way);
    }
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = j * n + i, h = hill(i * step - size / 2, j * step - size / 2); grid[o] = total[o] ? h * (1 - most[o]) + (sum[o] / total[o]) * most[o] : h; }
  return (x, z) => {
    const u = Math.max(0, Math.min(n - 1.001, (x + size / 2) / step)), v = Math.max(0, Math.min(n - 1.001, (z + size / 2) / step));
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * n + i;
    return (grid[o] * (1 - a) + grid[o + 1] * a) * (1 - b) + (grid[o + n] * (1 - a) + grid[o + n + 1] * a) * b;
  };
}
