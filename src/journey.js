// The film for a shared link, after the plate: over the streets, down along the own street, to the door, and to the last picture.
// Pure: no renderer. Points are [x, y, z] in the town, a view is { pos, look, fov }.
import { FLOOR_R, GLASS_R, GLASS_Y, along } from './plan.js';
import { inRing } from './geo.js';
import { MAJOR } from './landmarks.js';
import { isMain } from './signs.js';
import { seekWay, skyline } from './santa.js';
import { joined } from './train.js';
import { SHIFT, SWAY, crowded, foreground, hidden, isTall, lens, missing, roomTop, signPosts, spin } from './view.js';

const smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const mix = (a, b, t) => a + (b - a) * t, mixed = (a, b, t) => a.map((v, i) => mix(v, b[i], t)), turned = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const FOV = 46, inGlass = (p) => Math.hypot(p[0], p[1] - GLASS_Y, p[2]) < GLASS_R * 0.88 && Math.hypot(p[0], p[2]) < FLOOR_R - 3;

// The height below which a camera would touch something: houses, towers, trees, lamps, strings of lights, people.
export function course(plan, houses) {
  const more = signPosts(plan);
  for (const b of plan.solids) if (b.tower) more.push([b.tower.x, b.tower.z, b.tower.small ? 2.5 : b.tower.s, b.tower.small ? b.lift + b.eave + b.rise + 8 : b.lift + b.tower.top + 4]);
  for (const m of plan.marks) if (m.b && /school|townhall|mosque/.test(m.type)) more.push([m.b.cx, m.b.cz, 3.4, m.b.lift + m.b.eave + m.b.rise + 6]);
  more.push([plan.tree.x, plan.tree.z, plan.tree.r + 0.6, plan.landAt(plan.tree.x, plan.tree.z) + plan.tree.h + 1.4]);
  for (const o of [...plan.people, ...plan.snowmen]) more.push([o.x, o.z, 0.8, plan.landAt(o.x, o.z) + 2.4]);
  for (const g of plan.garlands) for (let i = 0; i <= 8; i++) { const t = i / 8; more.push([mix(g.a[0], g.b[0], t), mix(g.a[2], g.b[2], t), 1.4, Math.max(g.a[1], g.b[1]) + 0.3]); }
  return crowded(plan, houses, more);
}

// True where the film cannot stop: something is in the way, or too near on one side.
export function noRoom(plan, houses, blocked) { const top = course(plan, houses); return (x, y, z) => blocked(x, y, z) || roomTop(top, x, z) > y; }

// From high above, with north at the top, as far as the shape of the screen needs.
export function highView(plan, aspect) {
  const { hub, lead } = plan, far = lead ? Math.hypot(lead.x - hub.x, lead.z - hub.z) : 0, to = far ? Math.min(0.45, 22 / far) : 0, half = Math.tan((lens(FOV, aspect) * Math.PI) / 360), look = [mix(hub.x * 0.8, lead?.x ?? 0, to), plan.landAt(hub.x, hub.z), mix(hub.z * 0.8, lead?.z ?? 0, to)];
  for (let dist = Math.max(80, 50 / (half * Math.min(1, aspect))); ; dist *= 0.96) { const pos = [look[0], look[1] + Math.sin(1.08) * dist, look[2] + Math.cos(1.08) * dist]; if (inGlass(pos) || dist < 50) return { pos, look, fov: FOV }; }
}

// The own street from its longer side to the point nearest to the door, one point for each unit. Null if it is too short for a flight.
export function ownWay(plan) {
  const { door, own, roads, nearRoad } = plan, R = FLOOR_R - 9;
  const lines = own ? own.lines : (nearRoad(door.x, door.z, roads.filter((r) => !r.rail && !r.foot)).road ? [nearRoad(door.x, door.z, roads.filter((r) => !r.rail && !r.foot)).road.line] : []);
  let best = null;
  for (const line of joined(lines.map((l) => ({ line: l })))) {
    const pts = []; along(line, 1, 0, (x, z) => pts.push([x, z]));
    pts.forEach((p, i) => { const d = Math.hypot(p[0] - door.x, p[1] - door.z); if (Math.hypot(...p) < R && (!best || d < best.d)) best = { d, i, pts }; });
  }
  if (!best || best.d > 45) return null;
  const { pts, i } = best, reach = (s) => { let k = i; while (pts[k + s] && Math.hypot(...pts[k + s]) < R && Math.abs(k - i) < 75) k += s; return k; };
  const a = reach(-1), b = reach(1), way = i - a >= b - i ? pts.slice(a, i + 1) : pts.slice(i, b + 1).reverse();
  if (way.length < 25) return null;
  return way.map((_, k) => { let x = 0, z = 0, n = 0; const w = Math.min(6, k, way.length - 1 - k); for (let q = -w; q <= w; q++) { x += way[k + q][0]; z += way[k + q][1]; n++; } return [x / n, z / n]; });
}

// What the last picture can show behind the house, the best first.
export function subjectsOf(plan) {
  const { home, hub, marks, lead, rails, roads, green, solids, landAt, wet, own, door } = plan, list = [];
  const far = (x, z) => Math.hypot(x - hub.x, z - hub.z), put = (kind, spots, n) => list.push(...spots.filter((s) => far(s.x, s.z) > 14 && Math.hypot(s.x, s.z) < FLOOR_R - 6).sort((a, b) => far(a.x, a.z) - far(b.x, b.z)).slice(0, n).map((s) => ({ kind, ...s, y: s.y ?? landAt(s.x, s.z) + 0.6 })));
  const top = (b) => b.lift + (b.tower?.top ? b.tower.top * 0.8 : (b.eave + b.rise) * 0.85), named = marks.filter((m) => m.name && MAJOR.has(m.type) && m.b !== home).map((m) => ({ x: m.b?.tower?.x ?? m.b?.cx ?? m.x, z: m.b?.tower?.z ?? m.b?.cz ?? m.z, y: m.b && top(m.b), b: m.b, name: m.name }));
  put('landmark', named.filter((m) => m.name === lead?.name), 1); put('landmark', named.filter((m) => m.name !== lead?.name), 2);
  const water = [];
  for (let i = 0; i < 24; i++) for (let r = 16; r < 90; r += 4) { const a = (i / 24) * 2 * Math.PI, x = hub.x + Math.cos(a) * r, z = hub.z + Math.sin(a) * r; if (wet(x, z) && wet(x + Math.cos(a) * 3, z + Math.sin(a) * 3)) { water.push({ x: x + Math.cos(a) * 2, z: z + Math.sin(a) * 2 }); break; } }
  put('water', water, 3);
  const points = (lines, step) => { const out = []; for (const r of lines) along(r.line, step, step / 2, (x, z) => out.push({ x, z })); return out; };
  put('rail', [...marks.filter((m) => m.type === 'station').map((m) => ({ x: m.x, z: m.z })), ...points(rails, 12)], 3);
  const big = roads.filter((r) => isMain(r.kind) && !r.foot && !r.rail), cross = big.flatMap((r) => r.line.filter((p, i) => far(...p) < 80 && ((i && i < r.line.length - 1 && Math.abs(turned(Math.atan2(p[1] - r.line[i - 1][1], p[0] - r.line[i - 1][0]) - Math.atan2(r.line[i + 1][1] - p[1], r.line[i + 1][0] - p[0]))) > 0.35) || roads.some((q) => q !== r && !q.foot && !q.rail && q.line.some((s) => Math.hypot(s[0] - p[0], s[1] - p[1]) < 1))))).map(([x, z]) => ({ x, z }));
  put('road', cross, 3);
  put('wood', green.filter((g) => ['wood', 'park'].includes(g.kind)).flatMap((g) => { const n = g.ring.length, x = g.ring.reduce((s, p) => s + p[0], 0) / n, z = g.ring.reduce((s, p) => s + p[1], 0) / n; return inRing(x, z, g.ring) ? [{ x, z, y: landAt(x, z) + 3 }] : []; }), 2);
  put('high', solids.filter((b) => b.root !== home.root && b !== home && far(b.cx, b.cz) < 90).sort((a, b) => b.total - a.total).slice(0, 2).map((b) => ({ x: b.cx, z: b.cz, y: top(b), b })), 2);
  const street = (own?.lines ?? [plan.street].filter(Boolean)).flatMap((line) => points([{ line }], 8));
  put('street', street.filter((p) => far(p.x, p.z) > 22 && far(p.x, p.z) < 60), 3);
  put('street', [0, 1, 2].map((i) => ({ x: door.x + Math.cos(i * 2.094) * 24, z: door.z + Math.sin(i * 2.094) * 24 })), 3);
  // Nothing of all this can be seen from here: the front of the house alone.
  for (const a of [0, 0.5, -0.5, 1, -1]) { const f = Math.atan2(-door.nx, -door.nz) + a; list.push({ kind: 'house', x: home.cx + Math.sin(f) * 30, z: home.cz + Math.cos(f) * 30, y: home.lift + home.eave }); }
  return list;
}

// The part of the house that has to be in the last picture: its front with the door, and the roof above it.
export function housePoints({ home, door }) {
  const top = home.lift + Math.min(home.eave, 30), deep = Math.min(5, home.reach * 0.5), side = Math.min(5, home.reach * 0.6);
  return { middle: [door.x - door.nx * deep, home.lift + Math.min(home.eave + home.rise, 26) * 0.55, door.z - door.nz * deep], front: [-side, 0, side].map((s) => [door.x - door.nz * s + door.nx * 0.6, top, door.z + door.nx * s + door.nz * 0.6]), door: [door.x + door.nx * 0.9, home.lift + 2.6, door.z + door.nz * 0.9] };
}

// What the picture shows, as parts of it: the own house, and roofs of all houses. A roof or a wall alone is no picture.
export function shares({ home, landAt }, view, aspect, houses) {
  const d = view.look.map((v, i) => v - view.pos[i]), a = Math.atan2(d[0], d[2]), p = Math.atan2(d[1], Math.hypot(d[0], d[2])), t = Math.tan((lens(view.fov, aspect) * Math.PI) / 360), shift = isTall(aspect) ? SHIFT * 2 : 0;
  let own = 0, roof = 0, near = 0;
  for (const x of [-0.85, -0.5, -0.17, 0.17, 0.5, 0.85]) for (const y of [-0.9, -0.6, -0.3, 0, 0.3, 0.6]) {
    const [, up, z] = [0, Math.sin(p) + Math.cos(p) * (y - shift) * t, Math.cos(p) - Math.sin(p) * (y - shift) * t], sx = -Math.cos(a) * x * t * aspect + Math.sin(a) * z, sz = Math.sin(a) * x * t * aspect + Math.cos(a) * z;
    for (let s = 3; s < 110; s += 2) { const q = [view.pos[0] + sx * s, view.pos[1] + up * s, view.pos[2] + sz * s]; if (Math.hypot(q[0], q[2]) > FLOOR_R || q[1] < 0) break; const top = houses(q[0], q[2]); if (top > q[1]) { if (inRing(q[0], q[2], home.ring)) own++; if (top - q[1] < 2 && top > landAt(q[0], q[2]) + 2.5) { roof++; if (s < 26) near++; } break; } }
  }
  return { own: own / 36, roof: roof / 36, near: near / 36 };
}

// Above this horizon the last picture has no sky for the sleigh.
const SKY = 0.74;

// The last picture: the camera stands opposite the subject, with the own house between them. It goes to the next subject if the house or the subject would be hidden.
// alone: only the house, for one that is built in on all sides and has no door of its own.
export function* seekLast(plan, aspect, houses, blocked, alone = false) {
  const heightAt = course(plan, houses), H = housePoints(plan), t = Math.tan((lens(FOV, aspect) * Math.PI) / 360), shift = isTall(aspect) ? SHIFT * 2 : 0, tall = Math.min(34, plan.home.eave + plan.home.rise), LOW = isTall(aspect) ? 0.26 : 0.36;
  let spare = null; const air = { tops: heightAt, walls: skyline(plan, houses) };
  const subjects = subjectsOf(plan).filter((s) => !alone || s.kind === 'house');
  for (const [n, s] of subjects.entries()) {
    let best = null;
    const back = Math.atan2(H.middle[0] - s.x, H.middle[2] - s.z), size = Math.hypot(s.x - H.middle[0], s.z - H.middle[2]);
    // Along the own street the house stands beside the view, not in the middle of it.
    for (const off of [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8, ...(s.kind === 'street' ? [1.2, -1.2, 1.6, -1.6] : [])]) { yield; for (const dist of [17, 24, 33, 45, 58]) for (const up of [9, 12, 16, 22, 30, 42]) {
      const a = back + off, pos = [H.middle[0] + Math.sin(a) * dist, 0, H.middle[2] + Math.cos(a) * dist]; pos[1] = plan.landAt(pos[0], pos[2]) + up;
      if (!inGlass(pos)) continue;
      let cost = (s.kind === 'house' ? 8 : 0) + Math.abs(off) * 2 + Math.max(0, up - 18) * 0.35 + Math.abs(dist - 22) * 0.12;
      if (best && cost >= best.cost) continue;
      const to = (p) => [Math.atan2(p[0] - pos[0], p[2] - pos[2]), Math.atan2(p[1] - pos[1], Math.hypot(p[0] - pos[0], p[2] - pos[2]))], [hh, hp] = to(H.middle), [sh] = to([s.x, s.y, s.z]);
      // The house stands in the lower third, and the subject behind it, on the other side of the middle.
      const heading = hh + Math.max(-0.5, Math.min(0.5, turned(sh - hh) * 0.55)), pitch = hp + Math.atan((LOW + shift) * t), far = Math.min(60, dist + size * 0.5);
      const view = { pos, look: [pos[0] + Math.sin(heading) * Math.cos(pitch) * far, pos[1] + Math.sin(pitch) * far, pos[2] + Math.cos(heading) * Math.cos(pitch) * far], fov: FOV };
      // This picture stays on the screen, so it needs streets and not only sky.
      const sky = shift - Math.tan(pitch) / t; cost += Math.max(0, 0.42 - sky) * 22 + Math.max(0, sky - 0.66) * 60;
      if (best && cost >= best.cost) continue;
      const must = s.kind !== 'house', gone = missing(view, aspect, [H.middle]);
      if (must && (gone || missing(view, aspect, [[s.x, s.y, s.z]]))) continue;
      cost += gone * 60 + missing(view, aspect, H.front) * 14;
      const wide = (Math.max(tall, plan.home.reach * 0.7) / dist) / (2 * t); cost += Math.max(0, 0.13 - wide) * 60 + Math.max(0, wide - 0.5) * 30;
      if (best && cost >= best.cost) continue;
      if (blocked(...pos)) { if (must) continue; cost += 90; }
      const clear = [H.middle[0], plan.home.lift + tall + 0.8, H.middle[2]], seen = (pos[0] - plan.door.x) * plan.door.nx + (pos[2] - plan.door.z) * plan.door.nz < 2 ? 0 : H.front.filter((p) => !hidden(houses, pos, p, 0.1)).length;
      if (hidden(heightAt, pos, clear, 0)) cost += 30;
      cost += seen ? 0 : 9; if (!hidden(heightAt, pos, H.door, 0.1) && missing(view, aspect, [H.door]) === 0) cost -= 9;
      if (best && cost >= best.cost) continue;
      if (must && hidden(houses, pos, [s.x, s.y + 0.6, s.z], 0)) continue;
      if (best && cost >= best.cost) continue;
      const { own, roof } = shares(plan, view, aspect, houses); let bad = Math.max(0, own - 0.28) * 70 + Math.max(0, roof - 0.3) * 50;
      if (best && cost + bad >= best.cost) continue;
      for (const sway of [0, SWAY, -SWAY]) { const d = spin([pos[0] - view.look[0], 0, pos[2] - view.look[2]], sway), eye = [view.look[0] + d[0], pos[1], view.look[2] + d[2]], f = foreground({ ...view, pos: eye }, aspect, heightAt, plan.landAt, dist * 0.6); bad += f.near * 2 + f.rim * 4 + (blocked(...eye) || heightAt(eye[0], eye[2]) + 1 > eye[1] ? 20 : 0); }
      cost += bad;
      if (!best || cost < best.cost) best = { cost, sky, roof, subject: { kind: s.kind, name: s.name, at: [s.x, s.y, s.z] }, front: seen > 0, ...view };
    } }
    // A view without a way for the sleigh waits too.
    if (best) { const it = seekWay(() => best, aspect, air, 1); let r; do { r = it.next(); yield; } while (!r.done && !r.value); if (!r.value) best.cost += 14; best.sleigh = !!r.value; }
    // A landmark or water is worth a view with a small fault, a road is not. A view of the bare roof waits for something better.
    if (best?.front && best.sleigh && best.sky < SKY && best.roof < 0.4 && best.cost < (/landmark|water/.test(s.kind) ? 13 : 7)) return best;
    if (best && (!spare || best.cost + n * 0.3 < spare.cost)) spare = { ...best, cost: best.cost + n * 0.3 };
  }
  return spare;
}

function showsStreet(plan, aspect, houses, way, path, marks) {
  let seen = 0, looks = 0, near = 0, n = 0;
  for (let t = marks.street + 2.8; t < marks.door; t += 0.4, n++) {
    const view = path(t), ahead = way.filter((_, i) => i % 3 === 0).map(([x, z]) => [x, plan.landAt(x, z) + 1, z]).filter((p) => missing(view, aspect, [p]) === 0);
    // Near the end the camera has passed the street, which says nothing.
    if (ahead.length) { seen += ahead.filter((p) => !hidden(houses, view.pos, p, 0)).length / ahead.length; looks++; } near += shares(plan, view, aspect, houses).near;
  }
  return seen >= looks * 0.5 && near <= n * 0.3;
}

const STEP = 0.1;
export const NAMES = 3.6;

// The whole way as one function of time, with the times at which its shots begin.
// hold: the seconds in front of the door. A way over a high roof needs more of them to come down.
// glide: straight to the door, also where there is a street.
export function journey(plan, aspect, houses, doorView, last, hold = 1.7, glide = false) {
  const heightAt = course(plan, houses), high = highView(plan, aspect), way = glide ? null : ownWay(plan), { door, home, landAt } = plan, raw = [];
  let aim = null;
  const add = (pos, target, fov = FOV) => {
    const d = pos.map((v, i) => target[i] - v), flat = Math.hypot(d[0], d[2]), a = Math.atan2(d[0], d[2]);
    // The camera turns the short way, also over north.
    aim = aim === null ? a : aim + turned(a - aim); raw.push([...pos, aim, Math.atan2(d[1], flat), fov, Math.hypot(...d)]);
  };
  const shot = (secs, fn) => { const from = raw.length * STEP, n = Math.max(1, Math.round(secs / STEP)); for (let i = 1; i <= n; i++) fn(i / n, i * STEP); return from; };
  const toDoor = [door.x, home.lift + 2.4, door.z], marks = { names: 0 };
  add(high.pos, high.look);
  shot(NAMES, (k) => add([high.pos[0], high.pos[1] - 5 * k * k, high.pos[2] - 3 * k * k], high.look));
  const above = raw.at(-1), eye = above.slice(0, 3), fly = 7;
  // down: from high above to the first point of the street, or straight to the door. The camera turns with its direction, not with a point, so it never flips.
  const down = (secs, to, ahead, by) => { const a = Math.atan2(ahead[0] - to[0], ahead[2] - to[2]), p = Math.atan2(ahead[1] - to[1], Math.hypot(ahead[0] - to[0], ahead[2] - to[2])), h0 = above[3], turn = turned(a - h0); return shot(secs, (k) => { const u = smooth(k), v = smooth(k * 0.94), pos = by ? to.map((q, i) => eye[i] * (1 - u) ** 2 + by[i] * 2 * u * (1 - u) + q * u * u) : [mix(eye[0], to[0], v), mix(eye[1], to[1], 1 - (1 - v) ** 1.35), mix(eye[2], to[2], v)]; aim = h0 + turn * u; raw.push([...pos, aim, mix(above[4], p, u ** 1.4), FOV, mix(above[6], 15, u)]); }); };
  if (way) {
    const at = (s) => { const i = Math.max(0, Math.min(way.length - 1, s)), k = Math.floor(i), q = way[Math.min(way.length - 1, k + 1)], p = [mix(way[k][0], q[0], i - k), mix(way[k][1], q[1], i - k)]; return p; };
    // Between walls close together there is nothing to see, so the camera goes above their roofs and looks down into the lane.
    const beside = (r) => way.map(([x, z]) => Math.max(...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => houses(x + Math.cos(i * 0.785) * r, z + Math.sin(i * 0.785) * r) - landAt(x, z)))), tight = beside(4).filter((h) => h > 5).length > way.length * 0.4, over = tight ? Math.min(30, Math.max(...beside(6)) + 5) : fly;
    const eyeAt = (s) => { const [x, z] = at(s); return [x, landAt(x, z) + over, z]; }, ahead = tight ? 42 : 15, view = (s) => { const [x, z] = at(s + ahead), over = Math.max(0, s + ahead - way.length + 1) / ahead; return mixed([x, landAt(x, z) + 3.5, z], toDoor, smooth(over)); };
    const stop = Math.max(10, way.length - 12);
    marks.street = down(2.8, eyeAt(0), view(0));
    shot(Math.max(3, Math.min(5.6, stop / 11)), (k) => { const s = stop * (1 - (1 - k) ** 1.25) * smooth(k * 1.6 + 0.12) ; add(eyeAt(s), view(s)); });
    const a = raw.at(-1).slice(0, 3), b = eyeAt(way.length - 1), target = view(stop);
    marks.door = shot(2.4, (k) => { const u = smooth(k), v = 1 - u; add([0, 1, 2].map((i) => a[i] * v * v + b[i] * 2 * u * v + doorView.pos[i] * u * u), mixed(target, doorView.look, u), mix(FOV, doorView.fov, u)); });
  } else { const back = [0, 1, 2].map((i) => doorView.pos[i] - doorView.look[i]), l = Math.hypot(back[0], back[2]) || 1, front = [doorView.pos[0] + (back[0] / l) * 26, doorView.pos[1] + 14, doorView.pos[2] + (back[2] / l) * 26]; marks.street = down(3.4, doorView.pos, doorView.look, front); marks.door = marks.street + 2.4; }
  const near = mixed(doorView.pos, doorView.look, 0.07);
  shot(hold, (k) => add(mixed(doorView.pos, near, smooth(k)), doorView.look, doorView.fov));
  // Around the house and up, always with a look at it. A way over the roof would show nothing.
  const c = [home.cx, home.cz], a0 = Math.atan2(near[0] - c[0], near[2] - c[1]), r0 = Math.hypot(near[0] - c[0], near[2] - c[1]), a1 = a0 + turned(Math.atan2(last.pos[0] - c[0], last.pos[2] - c[1]) - a0), r1 = Math.hypot(last.pos[0] - c[0], last.pos[2] - c[1]), H = housePoints(plan).middle;
  marks.last = shot(4.6 + Math.abs(a1 - a0) * 0.9, (k) => { const u = smooth(k), a = mix(a0, a1, u), r = mix(r0, r1, u) + Math.sin(u * Math.PI) * 3; add([c[0] + Math.sin(a) * r, mix(near[1], last.pos[1], smooth(k * 1.3)), c[1] + Math.cos(a) * r], u < 0.5 ? mixed(doorView.look, H, smooth(u * 2)) : mixed(H, last.look, smooth(u * 2 - 1)), mix(doorView.fov, last.fov, u)); });
  shot(1.3, () => add(last.pos, last.look, last.fov));

  const even = (list, w, get, set) => { const old = list.map(get); list.forEach((o, i) => { const r = Math.min(w, i, list.length - 1 - i); let s = 0; for (let q = -r; q <= r; q++) s += old[i + q]; set(o, s / (2 * r + 1)); }); };
  for (let pass = 0; pass < 2; pass++) for (let c = 0; c < 7; c++) even(raw, 5, (o) => o[c], (o, v) => { o[c] = v; });
  // Over everything that stands in the way: the camera rises before it and sinks behind it.
  const need = raw.map(([x, , z]) => roomTop(heightAt, x, z));
  const rise = raw.map((o, i) => { let up = Math.max(0, need[i] - o[1]); for (let q = Math.max(0, i - 24); q < Math.min(raw.length, i + 25); q++) { const lack = need[q] - raw[q][1]; if (lack > 0) up = Math.max(up, lack * smooth(1.15 - Math.abs(q - i) / 22)); } return [up]; });
  for (let pass = 0; pass < 2; pass++) even(rise, 4, (o) => o[0], (o, v) => { o[0] = v; });
  raw.forEach((o, i) => { const u = Math.max(rise[i][0], need[i] - o[1], 0), stay = smooth((raw.length - 1 - i) / 9); o[1] += u * stay; });

  const path = (time) => {
    const i = Math.max(0, Math.min(raw.length - 1.001, time / STEP)), k = Math.floor(i), o = raw[k].map((v, c) => mix(v, raw[k + 1][c], i - k)), [x, y, z, a, p, fov, d] = o;
    return { pos: [x, y, z], look: [x + Math.sin(a) * Math.cos(p) * d, y + Math.sin(p) * d, z + Math.cos(a) * Math.cos(p) * d], fov };
  };
  // In a very narrow lane the roofs hide the street, so a flight along it would show only them.
  if (way && !showsStreet(plan, aspect, houses, way, path, marks)) return journey(plan, aspect, houses, doorView, last, hold, true);
  if (hold < 2 && path(marks.last - 0.6).pos[1] > doorView.pos[1] + 1.5) return journey(plan, aspect, houses, doorView, last, 4.2, glide);
  return { path, marks, high, dur: (raw.length - 1) * STEP, street: !!way };
}
