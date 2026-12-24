export const EXTENT = 4096;
const WORLD = 40075016.68;

export function project(lat, lon, z) {
  const n = 2 ** z;
  const s = Math.asinh(Math.tan((lat * Math.PI) / 180));
  return [((lon + 180) / 360) * n, ((1 - s / Math.PI) / 2) * n];
}

export const metresPerUnit = (lat, z) => (WORLD * Math.cos((lat * Math.PI) / 180)) / 2 ** z / EXTENT;

export function tilesFor(lat, lon, radius, z) {
  const n = 2 ** z;
  const [x, y] = project(lat, lon, z);
  const d = radius / (metresPerUnit(lat, z) * EXTENT);
  const out = [];
  for (let ty = Math.floor(y - d); ty <= Math.floor(y + d); ty++) {
    if (ty < 0 || ty >= n) continue;
    for (let tx = Math.floor(x - d); tx <= Math.floor(x + d); tx++) out.push({ x: ((tx % n) + n) % n, y: ty, wx: tx, z });
  }
  return out;
}

export function area(r) {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
}

export function centroid(r) {
  let a = 0, x = 0, y = 0;
  const [ox, oy] = r[0];
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const ax = r[j][0] - ox, ay = r[j][1] - oy, bx = r[i][0] - ox, by = r[i][1] - oy;
    const c = ax * by - bx * ay;
    a += c; x += (ax + bx) * c; y += (ay + by) * c;
  }
  return Math.abs(a) < 1e-9 ? [ox, oy] : [ox + x / (3 * a), oy + y / (3 * a)];
}

export function inRing(x, y, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, ay] = r[i], [bx, by] = r[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) c = !c;
  }
  return c;
}

// The box around a ring or a line: x from, x to, y from, y to. It is kept, so a ring must not change afterwards.
const boxes = new WeakMap();
export function boxOf(l) {
  let b = boxes.get(l);
  if (!b) {
    b = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [x, y] of l) { b[0] = Math.min(b[0], x); b[1] = Math.max(b[1], x); b[2] = Math.min(b[2], y); b[3] = Math.max(b[3], y); }
    boxes.set(l, b);
  }
  return b;
}
const inBox = (x, y, [x0, x1, y0, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1;

// Rings as the map tiles give them: islands and holes run the other way round and have a negative area.
export const covered = (x, y, rings) => rings.reduce((n, r) => (inBox(x, y, boxOf(r)) && inRing(x, y, r) ? n + Math.sign(area(r)) : n), 0) > 0;

// The share of a ring for which test(x, y) is true, on a grid that grows with the ring. It gives the same answer at every scale.
export function shareOf(ring, test, n = 24) {
  const all = gridIn(ring, n);
  return all.length ? all.filter((p) => test(...p)).length / all.length : 0;
}

// The same question with a limit. It stops as soon as the answer is clear.
export function mostOf(ring, test, n, least) {
  if (!grids.has(ring)) grids.set(ring, new Map());
  const kept = grids.get(ring), all = kept.get(n) ?? gridIn(ring, n);
  kept.set(n, all);
  let miss = (1 - least) * all.length + 1e-9;
  return all.length > 0 && all.every((p) => test(...p) || --miss >= 0);
}
const grids = new WeakMap();

function gridIn(ring, n) {
  const [x0, x1, y0, y1] = boxOf(ring), all = [];
  for (let j = 0; j < n; j++) {
    const y = y0 + ((j + 0.5) / n) * (y1 - y0), cuts = [];
    for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) { const [ax, ay] = ring[i], [bx, by] = ring[k]; if (ay > y !== by > y) cuts.push(((bx - ax) * (y - ay)) / (by - ay) + ax); }
    for (let i = 0; i < n; i++) { const x = x0 + ((i + 0.5) / n) * (x1 - x0); let c = false; for (const at of cuts) if (x < at) c = !c; if (c) all.push([x, y]); }
  }
  return all;
}

export function nearestOnSegment(x, y, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l)) : 0;
  const px = a[0] + dx * t, py = a[1] + dy * t;
  return { x: px, y: py, t, d: Math.hypot(x - px, y - py) };
}

export function distToRing(x, y, r) {
  let d = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) d = Math.min(d, nearestOnSegment(x, y, r[j], r[i]).d);
  return d;
}

// The distance to a ring, and 0 inside it. One pass and no objects, because the land asks for it a hundred thousand times.
export function gapTo(x, y, r) {
  let d = Infinity, inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const ax = r[j][0] - x, ay = r[j][1] - y, dx = r[i][0] - x - ax, dy = r[i][1] - y - ay, l = dx * dx + dy * dy;
    if (ay > 0 !== ay + dy > 0 && 0 < ax - (dx * ay) / dy) inside = !inside;
    const t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0, px = ax + dx * t, py = ay + dy * t;
    d = Math.min(d, px * px + py * py);
  }
  return inside ? 0 : Math.sqrt(d);
}

function clipHalf(r, axis, at, keepBelow) {
  const out = [];
  const inside = (p) => (keepBelow ? p[axis] <= at : p[axis] >= at);
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[j], b = r[i];
    if (inside(a) !== inside(b)) {
      const t = (at - a[axis]) / (b[axis] - a[axis]);
      const o = a[1 - axis] + (b[1 - axis] - a[1 - axis]) * t;
      out.push(axis ? [o, at] : [at, o]);
    }
    if (inside(b)) out.push(b);
  }
  return out;
}

export function clipRect(r, x0, y0, x1, y1) {
  let o = clipHalf(r, 0, x0, false);
  if (o.length) o = clipHalf(o, 0, x1, true);
  if (o.length) o = clipHalf(o, 1, y0, false);
  if (o.length) o = clipHalf(o, 1, y1, true);
  return o.length > 2 ? o : [];
}

export function clipConvex(r, clip) {
  let out = r;
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length];
    const side = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const next = [];
    for (let k = 0, j = out.length - 1; k < out.length; j = k++) {
      const p = out[j], q = out[k], sp = side(p), sq = side(q);
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
      if (sq >= 0) next.push(q);
    }
    out = next;
  }
  return out;
}

export function clipLineRect(line, x0, y0, x1, y1) {
  const out = [];
  let cur = null;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    const d = [b[0] - a[0], b[1] - a[1]];
    let t0 = 0, t1 = 1;
    for (const [p, q] of [[-d[0], a[0] - x0], [d[0], x1 - a[0]], [-d[1], a[1] - y0], [d[1], y1 - a[1]]]) {
      if (p === 0) { if (q < 0) t1 = -1; }
      else if (p < 0) t0 = Math.max(t0, q / p);
      else t1 = Math.min(t1, q / p);
    }
    if (t0 >= t1) { cur = null; continue; }
    const at = (t) => (t === 0 ? a : t === 1 ? b : [a[0] + d[0] * t, a[1] + d[1] * t]);
    if (!cur || t0 > 0) out.push((cur = [at(t0)]));
    cur.push(at(t1));
    if (t1 < 1) cur = null;
  }
  return out;
}

// Tiles repeat a buffer strip of their neighbours. Each ring is first clipped to its own tile,
// then the pieces are joined: edges that run along a seam in opposite directions cancel out.
// Rounding differs by a unit or two between tiles, so points on a seam are clustered first.
export function stitch(rings, seamsX, seamsY, tol = 3) {
  const keep = [], touching = [];
  const onSeam = (a, b) => {
    if (a[0] === b[0] && seamsX.includes(a[0])) return 0;
    if (a[1] === b[1] && seamsY.includes(a[1])) return 1;
    return -1;
  };
  for (const r of rings) {
    let hit = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (onSeam(r[j], r[i]) >= 0) hit = true;
    (hit ? touching : keep).push(r);
  }
  if (!touching.length) return keep;

  const clusters = new Map();
  const seamKey = (axis, at) => `${axis}:${at}`;
  const add = (axis, at, v) => {
    const k = seamKey(axis, at);
    if (!clusters.has(k)) clusters.set(k, [...(axis ? seamsX : seamsY)]);
    clusters.get(k).push(v);
  };
  for (const r of touching) for (const p of r) {
    if (seamsX.includes(p[0])) add(0, p[0], p[1]);
    if (seamsY.includes(p[1])) add(1, p[1], p[0]);
  }
  for (const [k, v] of clusters) {
    const fixed = k[0] === '0' ? seamsY : seamsX;
    v.sort((a, b) => a - b);
    const groups = [];
    for (const x of v) {
      const g = groups.at(-1);
      if (g && x - g.rep <= tol) { if (fixed.includes(x)) g.rep = x; g.max = x; }
      else groups.push({ rep: x, min: x, max: x });
    }
    clusters.set(k, groups);
  }
  const snapTo = (axis, at, v) => clusters.get(seamKey(axis, at)).find((g) => v >= g.min && v <= g.max).rep;
  const snap = (p) => {
    const x = seamsX.includes(p[0]), y = seamsY.includes(p[1]);
    if (x && y) return p;
    if (x) return [p[0], snapTo(0, p[0], p[1])];
    if (y) return [snapTo(1, p[1], p[0]), p[1]];
    return p;
  };

  const edges = [], cover = new Map();
  for (const ring of touching) {
    const r = ring.map(snap);
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[j], b = r[i];
      if (a[0] === b[0] && a[1] === b[1]) continue;
      const axis = onSeam(a, b);
      if (axis < 0) { edges.push([a, b]); continue; }
      const k = seamKey(axis, a[axis]);
      if (!cover.has(k)) cover.set(k, { axis, at: a[axis], net: new Map() });
      const reps = [...new Set(clusters.get(k).map((g) => g.rep))].sort((m, n) => m - n);
      const from = a[1 - axis], to = b[1 - axis], lo = Math.min(from, to), hi = Math.max(from, to);
      const net = cover.get(k).net;
      for (let q = 1; q < reps.length; q++) {
        if (reps[q - 1] < lo || reps[q] > hi) continue;
        const key = `${reps[q - 1]}|${reps[q]}`;
        net.set(key, (net.get(key) || 0) + (to > from ? 1 : -1));
      }
    }
  }
  for (const { axis, at, net } of cover.values()) for (const [key, n] of net) {
    if (!n) continue;
    const [lo, hi] = key.split('|').map(Number);
    const p = axis ? [lo, at] : [at, lo], q = axis ? [hi, at] : [at, hi];
    edges.push(n > 0 ? [p, q] : [q, p]);
  }

  const from = new Map();
  edges.forEach((e) => {
    const k = e[0].join();
    if (!from.has(k)) from.set(k, []);
    from.get(k).push(e);
  });
  for (const list of from.values()) while (list.length) {
    const ring = [];
    let e = list.pop();
    const start = e[0].join();
    for (;;) {
      ring.push(e[0]);
      const k = e[1].join();
      if (k === start) break;
      const next = from.get(k);
      if (!next?.length) break;
      e = next.pop();
    }
    const clean = tidy(ring, 0.01);
    if (clean.length > 2 && Math.abs(area(clean)) > 1) keep.push(clean);
  }
  return keep;
}

// Drops repeated points, spikes and points on a straight line (within tol).
export function tidy(ring, tol) {
  const r = ring.slice();
  for (let i = 0; i < r.length && r.length > 2;) {
    const a = r[(i + r.length - 1) % r.length], b = r[i], c = r[(i + 1) % r.length];
    const ac = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const off = ac < 1e-6 ? 0 : Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / ac;
    if (off <= tol || Math.hypot(b[0] - a[0], b[1] - a[1]) < tol) { r.splice(i, 1); i = Math.max(0, i - 2); } else i++;
  }
  return r;
}

export function orientedBox(ring) {
  let best = null;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const dx = ring[i][0] - ring[j][0], dy = ring[i][1] - ring[j][1], l = Math.hypot(dx, dy);
    if (l < 1e-6) continue;
    const ux = dx / l, uy = dy / l;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, y] of ring) {
      const a = x * ux + y * uy, b = -x * uy + y * ux;
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b);
    }
    const s = (a1 - a0) * (b1 - b0);
    if (best && s >= best.area) continue;
    const ca = (a0 + a1) / 2, cb = (b0 + b1) / 2;
    const long = a1 - a0 >= b1 - b0;
    best = {
      area: s, cx: ca * ux - cb * uy, cy: ca * uy + cb * ux,
      ux: long ? ux : -uy, uy: long ? uy : ux,
      long: Math.max(a1 - a0, b1 - b0), short: Math.min(a1 - a0, b1 - b0),
    };
  }
  return best;
}

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedAt(x, y, salt = 0) {
  let h = 2166136261 ^ salt;
  for (const v of [Math.round(x * 2), Math.round(y * 2)]) {
    h = Math.imul(h ^ (v & 0xffff), 16777619);
    h = Math.imul(h ^ (v >> 16), 16777619);
  }
  h ^= h >>> 13;
  return Math.imul(h, 0x5bd1e995) >>> 0;
}
