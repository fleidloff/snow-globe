// The way of the train. Pure: no picture, no page.
import { FLOOR_R, along, lineLength } from './plan.js';
import { distToRing, inRing, nearestOnSegment } from './geo.js';

const meets = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.6, INSIDE = FLOOR_R - 4;

// The map cuts a railway into many pieces. This joins those that meet.
export function joined(rails) {
  const left = rails.map((r) => r.line).filter((l) => l.length > 1).sort((a, b) => lineLength(b) - lineLength(a)), out = [];
  while (left.length) {
    let line = left.shift();
    for (let hit = true; hit;) {
      hit = false;
      for (const [i, l] of left.entries()) {
        const next = meets(line.at(-1), l[0]) ? [...line, ...l.slice(1)] : meets(line.at(-1), l.at(-1)) ? [...line, ...l.slice(0, -1).reverse()] : meets(line[0], l.at(-1)) ? [...l.slice(0, -1), ...line] : meets(line[0], l[0]) ? [...l.slice(1).reverse(), ...line] : null;
        if (next) { line = next; left.splice(i, 1); hit = true; break; }
      }
    }
    out.push(line);
  }
  return out;
}

// The tracks inside the globe, the longest first. A track that leaves the globe and comes back is two tracks.
export function tracksOf(rails) {
  const out = [];
  for (const line of joined(rails)) {
    let run = [];
    for (const p of line) if (Math.hypot(...p) < INSIDE) run.push(p); else { out.push(run); run = []; }
    out.push(run);
  }
  return out.filter((l) => l.length > 1).sort((a, b) => lineLength(b) - lineLength(a));
}

const gap = (line, x, z) => { let d = Infinity; for (let i = 1; i < line.length; i++) d = Math.min(d, nearestOnSegment(x, z, line[i - 1], line[i]).d); return d; };

// The points of a track can lie far apart, so this looks at the way between them too.
function isOpen(plan, line) {
  let open = true;
  along(line, 1.5, 0, (x, z) => { open &&= !plan.wet(x, z) && plan.solids.every((b) => Math.hypot(b.cx - x, b.cz - z) > b.reach + 1.6 || (!inRing(x, z, b.ring) && distToRing(x, z, b.ring) > 1.6)); });
  return open;
}

// A train comes from the edge of the globe and leaves at the edge. Its whole way is dry and keeps clear of the front door, of people and of everything that stands. No such way: no train.
export function trainTrack(plan, platform = null) {
  const { door, tree, market } = plan, rails = plan.rails.filter((r) => r.kind === 'rail' || r.sub === 'tram' || r.sub === 'light_rail');
  const things = [{ ...door, r: 24 }, { ...tree, r: tree.r + 3 }, ...(market ? [{ x: market.x, z: market.z, r: market.r + 4 }, ...market.stalls.map((s) => ({ ...s, r: 4 }))] : []), ...[...plan.people, ...plan.snowmen, ...plan.cars].map((o) => ({ x: o.x, z: o.z, r: 4.5 })), ...[...plan.lamps, ...plan.signs.filter((s) => !s.bare)].map((o) => ({ x: o.x, z: o.z, r: 1.8 })), ...plan.trees.map((t) => ({ x: t.x, z: t.z, r: 1.2 + 0.7 * t.s })), ...(plan.wall ? [{ x: plan.wall.x, z: plan.wall.z, r: 4 }] : [])];
  const ways = plan.walkers.map((w) => w.line);
  return tracksOf(rails).find((line) => lineLength(line) > 45 && [line[0], line.at(-1)].every((p) => Math.hypot(...p) > INSIDE - 10) && things.every((o) => gap(line, o.x, o.z) > o.r) &&
    ways.every((way) => way.every((p) => gap(line, ...p) > 4)) && isOpen(plan, line) &&
    (!platform || gap(line, platform.x, platform.z) > platform.r)) ?? null;
}

// The platform of the station stands beside a track, as near to the station as there is room for it. Between close tracks there is none.
export function platformFor(plan) {
  const s = plan.marks.find((m) => m.type === 'station');
  let best = null;
  if (s) for (const r of plan.rails) along(r.line, 4, 2, (x, z, dx, dz) => {
    const far = Math.hypot(x - s.x, z - s.z), k = 0.55 + 0.45 * plan.warp.slope(plan.warp.back(Math.hypot(x, z)));
    if (far > 60 || (best && far > best.far)) return;
    for (const side of [1, -1]) for (const out of [4.2, 5.5]) {
      const at = (t) => [x - dz * side * out * k + dx * t * k, z + dx * side * out * k + dz * t * k], [px, pz] = at(0);
      if (Math.hypot(px, pz) > FLOOR_R - 12 || (best && far >= best.far) || ![-8, -4, 0, 4, 8].every((t) => { const q = at(t); return plan.clearance(...q) > 2.2 * k && plan.nearRoad(...q, plan.rails).d > 3.4 * k && plan.nearRoad(...q).d > 3 * k && !plan.wet(...q); })) continue;
      best = { x: px, z: pz, a: Math.atan2(-dz, dx), k, far, r: 3.4 * k };
    }
  });
  return best;
}
