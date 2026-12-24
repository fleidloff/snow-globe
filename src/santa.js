// The way of the sleigh. It belongs to the view of the camera, so that a visitor sees it.
// Pure: no renderer. Points are [x, y, z] in the town, a view is { pos, look, fov }.
import { FLOOR_R, GLASS_R, GLASS_Y } from './plan.js';
import { ROOM, crowded, hidden, lens, pointAt, project, spin } from './view.js';

// size: for each unit of distance, so it is always about a third of a phone picture long.
const STEPS = 30, SIZE = 0.015, REACH = 9.8, far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
export const FLIGHT = 15;

// Free of the buttons and of the upper edge.
export const inPicture = ([x, y, z]) => z > 8 && Math.abs(x) < 1 && y < 0.86 && y > -0.55;

// Houses, towers and trees hide the sleigh. A lamp or a string of lights does not.
export const skyline = (plan, houses) => crowded({ ...plan, lamps: [], cars: [], market: null }, houses, [[plan.tree.x, plan.tree.z, plan.tree.r * 0.6, plan.landAt(plan.tree.x, plan.tree.z) + plan.tree.h + 1], ...plan.solids.filter((b) => b.tower && !b.tower.small).map((b) => [b.tower.x, b.tower.z, b.tower.s * 0.5, b.lift + b.tower.top])]);

// From outside it flies over the whole town, from one side of the glass to the other.
export function roundWay(yaw, side) {
  const wide = GLASS_R / 56;
  return { size: 1.55 * wide, slow: true, secs: FLIGHT, at: (g) => spin([(g - 0.5) * 88, 33 + 10 * Math.sin(g * Math.PI) + Math.sin(g * 22) * 0.7, side * (14 - 24 * Math.sin(g * Math.PI))], -yaw).map((v) => v * wide) };
}

// The way across the picture, before the free sky if there is some, else over the roofs or the street. Null if nothing is free.
// ahead gives the view some seconds from now, or null after a cut. least: the seconds that the whole team has to be seen in one piece. sky: the part of them before the sky.
// tops: what it must not touch. walls: what hides it. Each step yields the best way so far.
export function* seekWay(ahead, aspect, { tops, walls }, side, { secs = FLIGHT, least = 4, sky: want = 0 } = {}) {
  // It is gone before a cut, so it flies faster then.
  while (secs > 7 && !ahead(secs)) secs--;
  const need = Math.ceil((least / secs) * STEPS), views = Array.from({ length: STEPS + 1 }, (_, i) => ahead((i / STEPS) * secs)), base = views[Math.round(STEPS * 0.45)];
  if (!views.every(Boolean)) return null;
  const above = (p) => ROOM.every(([a, b]) => Math.hypot(p[0] + a, p[2] + b) > FLOOR_R || tops(p[0] + a, p[2] + b) + 1 < p[1]);
  // The first reindeer. It hangs lower where the way sinks.
  const first = (at, g, size) => { const p = at(g), n = at(g + 0.01), k = (REACH * size) / far(p, n); return p.map((v, i) => v + (n[i] - v) * k); };
  const clear = (at, size) => { const long = far(at(0), at(1)); for (let g = 0; g <= 1; g += 1.5 / long) if (!above(at(g)) || !above(first(at, g, size))) return false; return true; };
  const free = (v, p) => !hidden(walls, v.pos, p, 0), open = (v, p) => { const [x, y, z] = project(v, aspect, p); return z > 0 && Math.abs(x) < 1 && Math.abs(y) < 1 && free(v, p); };
  const team = (REACH * SIZE) / (Math.tan((lens(base.fov, aspect) * Math.PI) / 360) * aspect), edge = 1.12;
  let best = null;
  // From edge to edge. In a narrow gap it comes out behind one roof and goes behind another.
  for (const [from, to] of [[-edge - team, edge], ...[[1.6, 0], [1.6, -0.45], [1.6, 0.45], [1.1, 0], [1.1, -0.5], [1.1, 0.5]].map(([wide, mid]) => [mid - wide / 2 - team / 2, mid + wide / 2 - team / 2])]) {
    if (best) return best;
    for (const y of [0.6, 0.48, 0.7, 0.36, 0.76, 0.24, 0.12, 0, -0.14, -0.28]) for (const away of [85, 70, 57, 46, 36, 28, 21]) for (const s of [side, -side]) {
      yield best;
      const size = away * SIZE, at = (g) => pointAt(base, aspect, s * (from + g * (to - from)), y + (0.05 + 0.02 * Math.sin(g * 22)) * Math.sin(g * Math.PI), away), way = views.map((_, i) => at(i / STEPS));
      if (!way.every((p, i) => (i < 3 || i > STEPS - 3 || Math.hypot(p[0], p[1] - GLASS_Y, p[2]) < GLASS_R * 0.95) && above(p))) continue;
      const tips = way.map((_, i) => first(at, i / STEPS, size)), shows = (i) => [way[i], tips[i]].every((p) => inPicture(project(views[i], aspect, p)) && free(views[i], p));
      // Each piece that is long enough holds one of these moments.
      let some = false; for (let i = need - 1; i <= STEPS && !some; i += need) some = shows(i);
      // It never appears or goes in the open.
      if (!some || [0, 1, STEPS - 1, STEPS].some((i) => open(views[i], way[i]) || open(views[i], tips[i]))) continue;
      let run = 0, seen = 0, blue = 0;
      for (const [i, p] of way.entries()) {
        if (!shows(i)) { run = 0; continue; }
        seen = Math.max(seen, ++run); if (!hidden(walls, p, p.map((c, k) => c + (c - views[i].pos[k]) * (190 / away)), 0)) blue++;
      }
      const sky = Math.min(1, blue / (seen || 1)); seen *= secs / STEPS;
      const score = Math.min(8, seen) + 6 * sky;
      if (seen >= least && sky >= want && (!best || score > best.score) && clear(at, size)) best = { at, size, secs, seen, sky, score };
      if (best && best.score > (s === side ? 11.5 : 10.5)) return best;
    }
  }
  // Slower, if the view stays that long.
  return !best && secs === FLIGHT && ahead(19) ? yield* seekWay(ahead, aspect, { tops, walls }, side, { secs: 19, least, sky: want }) : best;
}

// How much of the upper picture is free sky, from 0 to 1.
export function skyShare(view, aspect, walls) {
  let n = 0; const rays = [-0.6, 0, 0.6].flatMap((x) => [0.5, 0.75].map((y) => [x, y]));
  for (const [x, y] of rays) if (!hidden(walls, view.pos, pointAt(view, aspect, x, y, 90), 0)) n++;
  return n / rays.length;
}
