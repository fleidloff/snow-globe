// Straight skeleton of a simple polygon with positive area (see geo.area).
// Returns one face per edge: [[x, y, t], ...] where t is the distance from the edge, or null if it fails.
import { area } from './geo.js';

const EPS = 1e-6;

export function skeleton(ring) {
  try {
    const faces = solve(ring);
    const sum = faces.reduce((s, f) => s + area(f), 0);
    const whole = area(ring);
    return Math.abs(sum - whole) < whole * 0.01 && faces.every((f) => area(f) > 0) ? faces : null;
  } catch {
    return null;
  }
}

function solve(ring) {
  const n = ring.length;
  const E = ring.map((p, i) => {
    const q = ring[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const d = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    return { d, n: [-d[1], d[0]], c: -d[1] * p[0] + d[0] * p[1] };
  });
  const arcs = E.map(() => []);
  const vertex = (a, b, p, t) => {
    const A = E[a], B = E[b];
    const det = A.n[0] * B.n[1] - A.n[1] * B.n[0], dot = A.d[0] * B.d[0] + A.d[1] * B.d[1];
    if (Math.abs(det) < 1e-5) return { a, b, p, t, v: dot > 0 ? A.n : null, reflex: false };
    return { a, b, p, t, v: [(B.n[1] - A.n[1]) / det, (A.n[0] - B.n[0]) / det], reflex: det < 0 };
  };
  const at = (v, t) => (v.v ? [v.p[0] + v.v[0] * (t - v.t), v.p[1] + v.v[1] * (t - v.t)] : v.p);
  const arc = (v, p, t) => {
    if (Math.hypot(v.p[0] - p[0], v.p[1] - p[1]) < EPS) return;
    const s = [[...v.p, v.t], [...p, t]];
    arcs[v.a].push(s); arcs[v.b].push(s);
  };

  let loops = [ring.map((p, i) => vertex((i + n - 1) % n, i, p, 0))];
  let now = 0;
  for (let guard = 0; loops.length; guard++) {
    if (guard > n * 6) throw new Error('no end');
    let ev = null;
    const offer = (e) => { if (!ev || e.t < ev.t - EPS) ev = e; };
    for (const L of loops) for (let k = 0; k < L.length; k++) {
      const V = L[k], W = L[(k + 1) % L.length], e = E[V.b];
      const pv = at(V, now), pw = at(W, now);
      const len = (pw[0] - pv[0]) * e.d[0] + (pw[1] - pv[1]) * e.d[1];
      if (len < 1e-4) { offer({ t: now, L, k }); continue; }
      if (!V.v) {
        const prev = at(L[(k + L.length - 1) % L.length], now);
        const back = Math.hypot(prev[0] - pv[0], prev[1] - pv[1]);
        offer(back < len ? { t: now, L, k: (k + L.length - 1) % L.length, to: prev } : { t: now, L, k, to: pw });
        continue;
      }
      if (W.v) {
        const rate = (W.v[0] - V.v[0]) * e.d[0] + (W.v[1] - V.v[1]) * e.d[1];
        if (rate < -EPS) offer({ t: now + len / -rate, L, k });
      }
      if (!V.reflex) continue;
      for (let j = 0; j < L.length; j++) {
        const S = L[j], T = L[(j + 1) % L.length], q = E[S.b];
        if (S.b === V.a || S.b === V.b || !S.v || !T.v) continue;
        const speed = q.n[0] * V.v[0] + q.n[1] * V.v[1] - 1;
        const gap = q.n[0] * pv[0] + q.n[1] * pv[1] - q.c - now;
        if (speed > -EPS || gap < -1e-4) continue;
        const t = now + Math.max(0, gap) / -speed;
        const p = at(V, t), s = at(S, t), u = at(T, t);
        const f = (p[0] - s[0]) * q.d[0] + (p[1] - s[1]) * q.d[1];
        const g = (u[0] - p[0]) * q.d[0] + (u[1] - p[1]) * q.d[1];
        if (f > 1e-4 && g > 1e-4) offer({ t, L, split: k, j });
      }
    }
    if (!ev) throw new Error('no event');
    now = Math.max(now, ev.t);
    const { L } = ev;
    loops = loops.filter((x) => x !== L);
    const next = [];
    if (ev.split !== undefined) {
      const V = L[ev.split], S = L[ev.j], p = at(V, now);
      arc(V, p, now);
      const walk = (from, to) => { const r = []; for (let i = from; ; i = (i + 1) % L.length) { r.push(L[i]); if (i === to) return r; } };
      next.push([vertex(S.b, V.b, p, now), ...walk((ev.split + 1) % L.length, ev.j)]);
      next.push([vertex(V.a, S.b, p, now), ...walk((ev.j + 1) % L.length, (ev.split + L.length - 1) % L.length)]);
    } else {
      const V = L[ev.k], W = L[(ev.k + 1) % L.length];
      const p = ev.to ?? at(V, now);
      arc(V, p, now); arc(W, p, now);
      const rest = L.filter((x) => x !== V && x !== W);
      if (rest.length) next.push([vertex(V.a, W.b, p, now), ...rotate(rest, L, (ev.k + 2) % L.length)]);
    }
    for (const M of next) {
      if (M.length > 2) loops.push(M);
      else if (M.length === 2) {
        const p = at(M[1], now);
        const mid = at(M[0], now);
        arc(M[1], p, now); arc({ ...M[0] }, mid, now);
        arc({ a: M[0].a, b: M[0].b, p: mid, t: now }, p, now);
      }
    }
  }
  return arcs.map((list, i) => chain(list, ring[i], ring[(i + 1) % n]));
}

function rotate(rest, L, start) {
  const i = rest.indexOf(L[start]);
  return i < 0 ? rest : [...rest.slice(i), ...rest.slice(0, i)];
}

function chain(list, a, b) {
  const face = [[...a, 0], [...b, 0]], left = list.slice();
  const same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 2e-3;
  for (let cur = face[1]; !same(cur, a);) {
    const i = left.findIndex(([p, q]) => same(p, cur) || same(q, cur));
    if (i < 0) throw new Error('open face');
    const [p, q] = left.splice(i, 1)[0];
    cur = same(p, cur) ? q : p;
    if (!same(cur, a)) face.push(cur);
  }
  return face;
}
