// The scale of the globe: near the address one metre is one unit. From CORE on the scale falls, and after BEND more metres it stays, so that the whole neighbourhood fits.
const CORE = 45, BEND = 60;

export function makeWarp(floor, radius) {
  const d = (floor - CORE - BEND / 2) / (radius - CORE - BEND / 2), q = (1 - d) / (2 * BEND), edge = CORE + BEND, high = CORE + ((1 + d) / 2) * BEND;
  const out = (r) => (r <= CORE ? r : r <= edge ? r - q * (r - CORE) ** 2 : high + d * (r - edge));
  const back = (u) => (u <= CORE ? u : u >= high ? edge + (u - high) / d : CORE + (1 - Math.sqrt(1 - 4 * q * (u - CORE))) / (2 * q));
  const slope = (r) => (r <= CORE ? 1 : r <= edge ? 1 - 2 * q * (r - CORE) : d);
  const moved = (f) => ([x, z]) => { const r = Math.hypot(x, z); return r <= CORE ? [x, z] : [(x * f(r)) / r, (z * f(r)) / r]; };
  return { radius, out, back, slope, point: moved(out), metres: moved(back) };
}

// A straight line becomes a curve in the outer part, so it gets a point every few metres there.
export function cutLine(line, closed = false) {
  const all = closed ? [...line, line[0]] : line, res = [all[0]];
  for (let i = 1; i < all.length; i++) {
    const a = all[i - 1], b = all[i], n = Math.max(Math.hypot(...a), Math.hypot(...b)) <= CORE ? 1 : Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 8) || 1;
    for (let k = 1; k <= n; k++) res.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return closed ? res.slice(0, -1) : res;
}
