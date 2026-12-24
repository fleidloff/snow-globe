// Camera arithmetic without a renderer: what is in the picture, what stands in the way, and which way leads there.
// Points are [x, y, z]. A view is { pos, look, fov } with the height angle in degrees.
import { FLOOR_R, GLASS_R, GLASS_Y } from './plan.js';

const smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mixed = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
export const spin = ([x, y, z], a) => [x * Math.cos(a) + z * Math.sin(a), y, z * Math.cos(a) - x * Math.sin(a)];

// Tall screens get a wider lens, and the picture moves up a little to leave room for the controls.
export const isTall = (aspect) => aspect < 0.8;
export const lens = (fov, aspect, inside = 1) => (isTall(aspect) ? fov + (Math.min(62, fov * 1.25) - fov) * inside : fov);
export const SHIFT = 0.07;
// How far the globe turns to and fro at the end view.
export const SWAY = 0.07;

function axes({ pos, look, fov }, aspect) {
  const f = unit(sub(look, pos)), r = unit([-f[2], 0, f[0]]), u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], t = Math.tan((lens(fov, aspect) * Math.PI) / 360);
  return { f, r, u, t, up: isTall(aspect) ? SHIFT * 2 : 0 };
}

// Where a point is in the picture: -1 to 1 from left to right and from bottom to top, and its distance.
export function project(view, aspect, p) {
  const { f, r, u, t, up } = axes(view, aspect), d = sub(p, view.pos), z = dot(d, f);
  return z > 0.1 ? [dot(d, r) / (z * t * aspect), dot(d, u) / (z * t) + up, z] : [9, 9, z];
}

// The point at x and y of the picture, this far away.
export function pointAt(view, aspect, x, y, far) { const { f, r, u, t, up } = axes(view, aspect); return view.pos.map((v, i) => v + (f[i] + r[i] * x * t * aspect + u[i] * (y - up) * t) * far); }

export const treePoints = ({ tree: t, landAt }) => { const y = landAt(t.x, t.z); return [[t.x, y + t.h + 1.3, t.z], ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => [t.x + Math.cos(i * 0.785) * t.r, y + 0.5, t.z + Math.sin(i * 0.785) * t.r])]; };
export const doorPoints = ({ door: d, home }) => [-0.85, 0.85].flatMap((s) => [0, 2.9].map((y) => [d.x - d.nz * s, (home.lift ?? 0) + y, d.z + d.nx * s]));

const EDGE = 0.93;
const beyond = ([x, y, z]) => (z <= 0.1 ? 4 : Math.max(0, Math.abs(x) - EDGE) + Math.max(0, Math.abs(y) - EDGE));
export const missing = (view, aspect, points) => points.reduce((n, p) => n + Math.min(4, beyond(project(view, aspect, p))), 0);
// Whole, or not in the picture at all. Something cut off by the edge is neither.
export function cutOff(view, aspect, points) {
  const at = points.map((p) => project(view, aspect, p)), seen = at.filter(([x, y, z]) => z > 0.1 && Math.abs(x) < 1 && Math.abs(y) < 1).length;
  return seen > 0 && seen < points.length;
}

// Houses and everything that stands in the street, as heights on a grid of one unit. more is a list of further things: [x, z, radius, top].
export function crowded(plan, heightAt, more = []) {
  const n = 2 * Math.ceil(FLOOR_R) + 1, half = (n - 1) / 2, top = new Float32Array(n * n);
  const stamp = (o, r, h) => { const y = plan.landAt(o.x, o.z) + h; for (let i = Math.round(o.x - r); i <= o.x + r; i++) for (let j = Math.round(o.z - r); j <= o.z + r; j++) if (Math.abs(i) <= half && Math.abs(j) <= half) { const q = (j + half) * n + i + half; top[q] = Math.max(top[q], y); } };
  for (const t of plan.trees) { stamp(t, 1.4 * t.s, 3 * t.s); stamp(t, 0.5, 5.2 * t.s); }
  for (const l of plan.lamps) stamp(l, 0.5, 4.6);
  for (const c of plan.cars) stamp(c, 1.5, 1.8);
  for (const m of plan.market?.stalls ?? []) stamp(m, 1.9, 3.5);
  if (plan.market?.centre) stamp(plan.market, 2.6, 8);
  for (const [x, z, r, y] of more) stamp({ x, z }, r, y - plan.landAt(x, z));
  return (x, z) => { const i = Math.round(x) + half, j = Math.round(z) + half; return Math.max(heightAt(x, z), i < 0 || j < 0 || i >= n || j >= n ? 0 : top[j * n + i]); };
}

// The boards on posts, for crowded.
export const signPosts = ({ signs, landAt }) => signs.filter((s) => !s.bare).map((s) => [s.x, s.z, 1.6, landAt(s.x, s.z) + 3.5]);

// The room that a moving camera needs around it.
export const ROOM = [[0, 0], [1.4, 0], [-1.4, 0], [0, 1.4], [0, -1.4], [1, 1], [-1, 1], [1, -1], [-1, -1]];
export const roomTop = (heightAt, x, z) => Math.max(...ROOM.map(([i, j]) => (Math.hypot(x + i, z + j) < FLOOR_R ? heightAt(x + i, z + j) : 0))) + 0.7;

export function hidden(heightAt, from, to, gap = 0.4) {
  const n = Math.max(6, Math.ceil(Math.hypot(...sub(to, from)) / 0.8));
  for (let i = 0; i < n; i++) { const p = mixed(from, to, (i / n) * 0.96); if (Math.hypot(p[0], p[2]) < FLOOR_R && heightAt(p[0], p[2]) + gap > p[1]) return true; }
  return false;
}

// How much of the lower half of the picture is no good: a wall or roof right in front, or the edge of the ground.
export function foreground(view, aspect, heightAt, landAt, far, rows = [-0.98, -0.8, -0.58, -0.3]) {
  const { f, r, u, t, up } = axes(view, aspect);
  let near = 0, rim = 0;
  for (const x of [-0.95, -0.6, -0.3, 0, 0.3, 0.6, 0.95]) for (const y of rows) {
    const d = f.map((v, i) => v + r[i] * x * t * aspect + u[i] * (y - up) * t);
    for (let s = 0.8; s < 90; s += 0.8) {
      const q = view.pos.map((v, i) => v + d[i] * s), land = landAt(q[0], q[2]);
      if (Math.hypot(q[0], q[2]) > FLOOR_R - 1) { if (y < -0.6 && q[1] < 12) rim++; break; }
      const h = heightAt(q[0], q[2]);
      if (h > q[1]) { if (h > land + 1.5 && s < far) near++; break; }
    }
  }
  return { near, rim };
}

// The view at the door: the own house with its door and its number, a free line to them, no roof in front, no edge of the ground.
// It works in small steps, so that the page goes on while it searches.
export function* seekView(plan, aspect, houses, blocked) {
  // Nobody stands in front of the door in this picture.
  const heightAt = crowded(plan, houses, [...[...plan.people, ...plan.snowmen].map((o) => [o.x, o.z, 0.9, plan.landAt(o.x, o.z) + 2.3]), ...signPosts(plan)]);
  const { tree, door, market, landAt } = plan, tp = treePoints(plan), dp = doorPoints(plan), base = plan.home.lift ?? 0, side = Math.sign((tree.x - door.x) * door.nz - (tree.z - door.z) * door.nx) || 1;
  const mid = [door.x + door.nz * (0.6 + side * 0.9), base + 3.1, door.z - door.nx * (0.6 + side * 0.9)], face = Math.atan2(door.nx, door.nz), plaque = [door.x + door.nz * 1.25 + door.nx * 0.3, base + 2.05, door.z - door.nx * 1.25 + door.nz * 0.3];
  const big = [...(market?.stalls ?? []).map((o) => ({ ...o, r: 1.8, h: 3.4 })), ...(market?.centre ? [{ ...market, r: 2.6, h: 9 }] : [])].map((o) => { const y = landAt(o.x, o.z); return { ...o, at: [-1, 1].flatMap((i) => [-1, 1].flatMap((j) => [0, o.h].map((h) => [o.x + i * o.r, y + h, o.z + j * o.r]))) }; });
  let best = null;
  for (const fov of [42, 47, 52]) for (let off = -1.3; off <= 1.3; off += 0.1, yield) for (const lift of [0.03, 0.09, 0.16, 0.24, 0.34, 0.46, 0.6]) for (let dist = 7.5; dist < 34; dist *= 1.13) {
    const a = face + off, pos = [mid[0] + Math.sin(a) * Math.cos(lift) * dist, mid[1] + Math.sin(lift) * dist, mid[2] + Math.cos(a) * Math.cos(lift) * dist], view = { pos, look: mid, fov };
    if (Math.hypot(pos[0], pos[1] - GLASS_Y, pos[2]) > GLASS_R * 0.88 || Math.hypot(pos[0], pos[2]) > FLOOR_R - 2) continue;
    if (pos[1] < landAt(pos[0], pos[2]) + 1.9) pos[1] = landAt(pos[0], pos[2]) + 1.9;
    // How much of the height of the picture the door takes.
    const size = (project(view, aspect, [door.x, base + 2.9, door.z])[1] - project(view, aspect, [door.x, base, door.z])[1]) / 2;
    let cost = Math.abs(Math.abs(off) - 0.3) * 2.4 + lift * 8 + (fov - 42) * 0.12 + Math.max(0, 0.13 - size) * 90 + Math.max(0, size - 0.19) * 70;
    if (best && cost >= best.cost) continue;
    cost += missing(view, aspect, dp) * 25 + missing(view, aspect, [plaque]) * 40 + Math.min(1, missing(view, aspect, tp)) * 2;
    const dx = pos[0] - door.x, dz = pos[2] - door.z, flat = Math.hypot(dx, dz);
    cost += Math.max(0, 0.6 - (door.nx * dx + door.nz * dz) / flat) * 45;
    const angle = Math.atan2(tree.x - pos[0], tree.z - pos[2]) - Math.atan2(-dx, -dz), turn = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))), toTree = Math.hypot(tree.x - pos[0], tree.z - pos[2]);
    if (toTree < flat + 1 && turn < Math.atan2(tree.r + 1.2, toTree)) cost += 45;
    if (best && cost >= best.cost) continue;
    if (blocked(...pos)) cost += 90;
    for (const y of [0.5, 1.5, 2.6]) if (hidden(heightAt, pos, [door.x + door.nx * 0.9, base + y, door.z + door.nz * 0.9], 0.1)) cost += 16;
    if (hidden(heightAt, pos, [plaque[0] + door.nx * 0.6, plaque[1], plaque[2] + door.nz * 0.6], 0.1)) cost += 5;
    if (best && cost >= best.cost) continue;
    for (const o of big) if (Math.hypot(o.x - pos[0], o.z - pos[2]) < flat && cutOff(view, aspect, o.at)) cost += 6;
    if (best && cost >= best.cost) continue;
    for (const l of plan.lamps) { const q = [l.x, landAt(l.x, l.z) + 4.2, l.z], [x, y, z] = project(view, aspect, q); if (z > 0.1 && z < flat * 0.7 && Math.abs(x) < 1.05 && Math.abs(y) < 1.05) cost += 5; }
    if (best && cost >= best.cost) continue;
    // The picture sways a little at rest, and has to stay free then too.
    let near = 0, rim = 0;
    for (const sway of [0, SWAY, -SWAY]) {
      const d = spin(sub(pos, mid), sway), eye = [mid[0] + d[0], pos[1], mid[2] + d[2]], f = foreground({ pos: eye, look: mid, fov }, aspect, heightAt, landAt, flat * 0.7);
      near += f.near; rim += f.rim; cost += f.near * (sway ? 2 : 4) + f.rim * (sway ? 2 : 5) + (sway && blocked(...eye) ? 20 : 0);
      if (best && cost >= best.cost) break;
    }
    if (!best || cost < best.cost) best = { cost, near, rim, ...view };
  }
  return best;
}

// The distance and the opening of the lens that keep all these points sharp.
export function focusFor(pos, points) {
  const z = points.map((p) => Math.hypot(...sub(p, pos))), near = Math.min(...z), far = Math.max(...z), focus = 2 / (1 / near + 1 / far);
  return { focus, aperture: Math.min(3.2, 0.016 / Math.max(1e-4, 1 / near - 1 / focus)) };
}

// The highest slope at which a flight still shows houses and not only roofs.
export const STEEP = 0.72;

// From the view outside to the end view. The globe turns below the camera during the first part.
export function flight(plan, aspect, houses, start, end, yaw0, yaw1) {
  const heightAt = crowded(plan, houses);
  const back = unit([end.pos[0] - end.look[0], 0, end.pos[2] - end.look[2]]), tree = [plan.tree.x, plan.landAt(plan.tree.x, plan.tree.z) + plan.tree.h * 0.6, plan.tree.z];
  const B = spin(end.pos, yaw1), L = spin(end.look, yaw1);
  const at = (C) => (k) => {
    const u = 1 - (1 - smooth(k)) ** 1.7, v = 1 - u, yaw = yaw0 + (yaw1 - yaw0) * smooth(k * 1.6);
    return { yaw, pos: [0, 1, 2].map((i) => start.pos[i] * v * v + C[i] * 2 * u * v + B[i] * u * u), look: mixed(start.look, L, smooth(k * 1.5)), fov: start.fov + (end.fov - start.fov) * smooth(k) };
  };
  const local = (v) => ({ pos: spin(v.pos, -v.yaw), look: spin(v.look, -v.yaw), fov: v.fov }), ways = [];
  for (const away of [5, 12, 20, 32, 48]) for (const high of [2, 6, 11, 17, 24, 32, 42]) for (const side of [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1]) {
    const d = spin(back, side), path = at(spin([end.pos[0] + d[0] * away, end.pos[1] + high, end.pos[2] + d[2] * away], yaw1));
    let cost = high * 0.06 + Math.abs(side) * 1.5, steepest = 0, low = 0;
    for (let i = 1; i <= 40; i++) {
      const { pos: p, look: q } = local(path(i / 40)), slope = Math.atan2(p[1] - q[1], Math.hypot(p[0] - q[0], p[2] - q[2]));
      steepest = Math.max(steepest, slope); cost += Math.max(0, slope - STEEP + 0.12) * 12;
      if (Math.hypot(p[0], p[2]) > FLOOR_R || i === 40) continue;
      const room = p[1] - heightAt(p[0], p[2]);
      if (room < 1) { cost += 14; low++; } else if (i % 2 && hidden(houses, p, tree, 0)) cost += 3;
      // A roof just below the camera fills the picture.
      cost += Math.max(0, 6 - p[1] + houses(p[0], p[2])) * (p[1] > houses(p[0], p[2]) && houses(p[0], p[2]) > plan.landAt(p[0], p[2]) + 2 ? 0.7 : 0);
    }
    ways.push({ cost, steepest, low, path });
  }
  // The long look at the foreground only for the ways that can still win.
  let best = null;
  for (const way of ways.sort((a, b) => a.cost - b.cost)) {
    if (best && way.cost >= best.cost) break;
    for (let i = 13; i < 40 && (!best || way.cost < best.cost); i += 2) {
      const v = local(way.path(i / 40));
      if (Math.hypot(v.pos[0], v.pos[2]) < FLOOR_R) way.cost += foreground(v, aspect, heightAt, plan.landAt, Math.hypot(...sub(tree, v.pos)) * 0.6, [-0.95, -0.4, 0.3, 0.9]).near * 0.9;
    }
    if (!best || way.cost < best.cost) best = way;
  }
  return best;
}
