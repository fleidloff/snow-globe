// Turns map data into a town: which house gets which roof, where the tree, lamps, people and market stand.
// Pure and seeded by position, so the same address always gives the same globe.
import { area, boxOf, centroid, clipConvex, covered, distToRing, inRing, mostOf, nearestOnSegment, orientedBox, rng, seedAt, shareOf, tidy } from './geo.js';
import { skeleton } from './skeleton.js';
import { makeLand } from './land.js';
import { cutLine, makeWarp } from './warp.js';
import { FRONT_WIDTH, MAJOR, landmarkOf } from './landmarks.js';
import { inOrder, numberFor, placeSigns, signpost } from './signs.js';

// The room and its lights are modelled for a glass of radius 85.
export const GLASS_R = 130, UNIT = GLASS_R / 85, FLOOR_R = 78 * UNIT, GLASS_Y = 33 * UNIT, HILL = 6.5;
// Within NEAR units of the front door everything has its full detail. MOST is the number of houses that a phone can draw.
export const NEAR = 62, MOST = 450;
export const glassTop = (r) => GLASS_Y + Math.sqrt(Math.max(0, GLASS_R * GLASS_R - r * r));

const REGIONS = [
  ['dutch', 50.7, 53.7, 2.5, 7.1], ['british', 49.9, 61, -11, 1.9], ['alpine', 45.8, 48.1, 6.8, 16.5],
  ['german', 47.3, 54.9, 6, 19], ['nordic', 54.5, 72, 4, 32], ['france', 42, 51, -5, 8.3], ['south', 34, 47, -10, 30], ['america', 24, 72, -170, -52],
];
const STYLE = {
  dutch: { walls: ['#74463a', '#83503f', '#5a3a32', '#8f6250', '#c9b79a', '#46403d', '#8a6655', '#b8a68c'], brick: 0.8, timber: 0, step: 0.6, slope: [1.1, 1.5], hip: 0.1 },
  british: { walls: ['#8a4b3a', '#9c5b45', '#b59a78', '#d8cdb8', '#74402f'], brick: 0.75, timber: 0.06, step: 0, slope: [0.8, 1.05], hip: 0.2 },
  alpine: { walls: ['#e9dfc8', '#e6c98f', '#d9a679', '#cfd4c0', '#e8d9c0', '#c98f6b', '#bfc9d2'], brick: 0, timber: 0.05, step: 0, slope: [0.55, 0.8], hip: 0.25, wood: 0.4 },
  german: { walls: ['#e8d8b4', '#d9a566', '#c97b5a', '#e3c8a0', '#a9b7a0', '#d8bfa8', '#cf9f6f', '#b9c2c9'], brick: 0.06, timber: 0.42, step: 0.05, slope: [1.05, 1.4], hip: 0.12 },
  nordic: { walls: ['#a3392c', '#d8b25a', '#e6dcc4', '#5f7f8c', '#c77f4a', '#8d9d7a', '#d9b9a4'], brick: 0.1, timber: 0, step: 0.08, slope: [0.9, 1.25], hip: 0.2, wood: 0.5 },
  france: { walls: ['#e6dac2', '#d9c39d', '#cfb795', '#e0cfc0', '#b9c0bd'], brick: 0.1, timber: 0.15, step: 0, slope: [0.8, 1.1], hip: 0.45 },
  south: { walls: ['#dba274', '#e6c08a', '#d98f6b', '#ead7b4', '#c9765a'], brick: 0.05, timber: 0, step: 0, slope: [0.45, 0.6], hip: 0.4 },
  america: { walls: ['#8b4636', '#6f3a30', '#b9a58a', '#d9d2c2', '#8a9aa3', '#a86d4d'], brick: 0.5, timber: 0, step: 0, slope: [0.6, 0.9], hip: 0.3, wood: 0.4, flat: 0.25 },
  other: { walls: ['#d8c8a8', '#c9a27c', '#b98a6a', '#d9d2c4', '#a8b0ac'], brick: 0.2, timber: 0, step: 0, slope: [0.6, 0.9], hip: 0.35 },
};
const regionOf = (lat, lon) => REGIONS.find(([, a, b, c, d]) => lat >= a && lat <= b && lon >= c && lon <= d)?.[0] ?? 'other';

const WIDTH = { motorway: 14, trunk: 11, primary: 9, secondary: 8, tertiary: 7, minor: 5.4, busway: 6, service: 3.4, track: 2.6, raceway: 6, path: 1.9, rail: 2.6, transit: 2.6 };
const PEOPLE_ONLY = new Set(['pedestrian', 'footway', 'steps', 'path', 'cycleway', 'platform', 'corridor', 'bridleway']);

// The tile schema writes 5 m when it knows neither height nor floors.
export const heightUnknown = (h) => h === null || h === undefined || h === 5;

export function estimateHeight(footprint, density, r) {
  const base = footprint < 28 ? 2.5 : footprint < 60 ? 3.4 : footprint < 110 ? 6.2 : footprint < 420 ? 7.6 : footprint < 1500 ? 9 : 8;
  const town = footprint < 60 ? density * 5 : Math.max(0, density - 0.12) * 22;
  return base * (0.88 + r * 0.26) + Math.min(6, town);
}

export function softHeight(h, limit) {
  const v = h > 26 ? 26 + (h - 26) * 0.45 : h;
  return Math.max(2.2, Math.min(v, limit));
}

// A long front looks like several houses side by side. Short fronts and halls stay whole.
export function splitFront(length, { area: size, eave, church, base }, r) {
  const n = church || base || eave < 5 || size < 220 || length < 15 ? 1 : Math.max(2, Math.round(length / (8 + r() * 3.5))), cuts = [0];
  for (let i = 1; i < n; i++) cuts.push(((i + (r() - 0.5) * 0.36) / n) * length);
  return cuts.map((from, i) => ({ from, to: cuts[i + 1] ?? length }));
}

export function chooseRoof({ footprint, depth, height, holes, part, church, style, r }) {
  if (!depth || holes || part) return 'flat';
  if (church) return depth > 16 ? 'flat' : 'gable';
  if (depth > 13 || height > 24 || footprint > 1500) return 'flat';
  if (r < (style.flat ?? 0)) return 'flat';
  return r > 1 - style.hip ? 'hip' : 'gable';
}

// Outlines without a height that lie under outlines with a height: the same house, twice in the map.
export function hiddenTwins(list) {
  const tall = list.filter((b) => !heightUnknown(b.h) && !b.min);
  return new Set(list.filter((b) => {
    if (!heightUnknown(b.h) || b.min) return false;
    const over = tall.filter((o) => reaches(o.ring, b.ring));
    const under = (x, y) => over.filter((o) => inRing(x, y, o.ring));
    return over.length > 0 && mostOf(b.ring, (x, y) => under(x, y).length > 0, 24, 0.9) && shareOf(b.ring, (x, y) => under(x, y).every((o) => o.holes.some((h) => inRing(x, y, h)))) < 0.5;
  }));
}

// What a house is, from its size in metres. free: no wall in common with another house.
export function houseType(size, height, free) {
  if (size < 30) return 'shed';
  if (height > 24) return 'tower';
  if (size > 1500) return 'hall';
  if (size > 220 && height >= 9) return 'block';
  return free ? 'detached' : 'row';
}

// Terraces: at least three houses side by side with nearly the same size and height. They get one colour, one roof and one eave.
export function findRows(list) {
  const row = new Map(), top = (b) => (row.get(b) === b ? b : (row.set(b, top(row.get(b))), row.get(b)));
  for (const b of list) row.set(b, b);
  const touches = (a, b) => a.ring.filter((p) => boxGap(...p, b.ring) < 0.4 && distToRing(...p, b.ring) < 0.4).length;
  const like = (a, b) => Math.max(a.size, b.size) < 1.4 * Math.min(a.size, b.size) && (heightUnknown(a.h) ? heightUnknown(b.h) : Math.abs(a.h - b.h) < 1.6);
  const all = list.filter((b) => !(b.min > 1) && b.size > 30), free = new Set(list), sorted = [...all].sort((a, b) => boxOf(a.ring)[0] - boxOf(b.ring)[0]);
  sorted.forEach((a, i) => {
    for (let k = i + 1; k < sorted.length; k++) {
      const b = sorted[k], p = boxOf(a.ring), q = boxOf(b.ring);
      if (q[0] > p[1] + 0.4) break;
      if (q[2] > p[3] + 0.4 || p[2] > q[3] + 0.4 || touches(a, b) + touches(b, a) < 2) continue;
      free.delete(a); free.delete(b);
      if (a.size < 260 && b.size < 260 && like(a, b)) row.set(top(a), top(b));
    }
  });
  const count = new Map();
  for (const b of all) count.set(top(b), (count.get(top(b)) ?? 0) + 1);
  return { free, rowOf: (b) => (count.get(top(b)) > 2 ? top(b) : null) };
}

const reaches = (a, b) => { const p = boxOf(a), q = boxOf(b); return p[0] < q[1] && q[0] < p[1] && p[2] < q[3] && q[2] < p[3]; };
const boxGap = (x, z, l) => { const b = boxOf(l); return Math.hypot(Math.max(0, b[0] - x, x - b[1]), Math.max(0, b[2] - z, z - b[3])); };

// A tower is often drawn as several blocks. They shrink together, so its shape stays, and no block hangs over nothing.
export function stackUp(list) {
  // A block inside a bigger one becomes a hair smaller, so two walls never lie in the same place and flicker.
  const inner = list.filter((b) => list.some((o) => o !== b && (o.area > b.area || (b.base > 0 && !o.base)) && reaches(o.ring, b.ring) && mostOf(b.ring, (x, z) => inRing(x, z, o.ring), 12, 0.85)));
  for (const b of inner) { const c = centroid(b.ring), s = 1 - 0.1 / Math.max(7, ...b.ring.map((q) => Math.hypot(q[0] - c[0], q[1] - c[1]))); b.ring = b.ring.map((q) => [c[0] + (q[0] - c[0]) * s, c[1] + (q[1] - c[1]) * s]); }
  for (const b of list) b.root = b;
  const root = (b) => (b.root === b ? b : (b.root = root(b.root)));
  const parts = list.filter((b) => b.base > 0);
  for (const p of parts) for (const o of list) if (o !== p && root(o) !== root(p) && reaches(o.ring, p.ring) && shareOf(p.ring, (x, z) => inRing(x, z, o.ring), 12) > 0.2) root(o).root = root(p);
  const groups = new Map();
  for (const b of list) { const g = root(b); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(b); }
  for (const g of groups.values()) {
    const f = Math.min(1, ...g.map((b) => b.limit / b.total)), first = g.reduce((m, b) => (b.base < m.base || (b.base === m.base && b.area > m.area) ? b : m));
    for (const b of g) { b.root = first; b.total *= f; b.base *= f; }
    first.top = Math.max(...g.map((b) => b.total));
    for (const p of g.filter((b) => b.base > 0).sort((a, b) => a.base - b.base)) {
      const others = g.filter((o) => o !== p && reaches(o.ring, p.ring));
      const held = (y) => mostOf(p.ring, (x, z) => others.some((o) => o.base < y && o.total > y - 0.6 && inRing(x, z, o.ring)), 24, 0.85);
      p.base = [p.base, ...others.map((o) => o.total).filter((y) => y < p.base).sort((a, b) => b - a)].find(held) ?? 0;
    }
  }
}

// The largest house at a point. A courtyard is no house.
export const houseAt = (list, x, z) => list.filter((b) => inRing(x, z, b.ring) && !b.holes.some((h) => inRing(x, z, h))).sort((a, b) => b.area - a.area)[0];

// True if the map shows no house that belongs to this point.
export function isEmpty(data) {
  const far = data.buildings.filter((b) => !(b.min > 1)).map((b) => (inRing(0, 0, b.ring) ? 0 : area(b.ring) > 24 ? distToRing(0, 0, b.ring) : Infinity));
  return !far.some((d) => d < 45) && far.filter((d) => d < 85).length < 4;
}

// How many metres the globe shows. A thin area needs more of them before one can recognise it.
export function radiusFor(data) {
  const houses = data.buildings.filter((b) => !(b.min > 1) && area(b.ring) > 20 && Math.hypot(...centroid(b.ring)) < 220).length;
  const streets = new Set(data.names.filter((n) => nearLine(n.line, { x: 0, z: 0 }) < 220).map((n) => n.name)).size;
  return houses < 25 || streets < 2 ? 300 : 220;
}

// A point without houses gets one invented cabin. On water it stands on a small island.
export function withCabin(data, needed = isEmpty(data)) {
  if (!needed) return data;
  const r = rng(seedAt(data.lat * 5e4, data.lon * 5e4, 11)), wet = (x, z) => covered(x, z, data.water), sea = wet(0, 0);
  const roads = data.roads.filter((o) => !['ferry', 'aerialway'].includes(o.kind)), toRoad = (x, z) => Math.min(...roads.flatMap((o) => o.line.slice(1).map((q, i) => nearestOnSegment(x, z, o.line[i], q).d)), 999);
  const spots = sea ? [] : Array.from({ length: 73 }, (_, i) => { const d = i ? 3 + Math.floor((i - 1) / 12) * 3.5 : 0, a = i * 0.5236; return [Math.cos(a) * d, Math.sin(a) * d]; });
  const [cx, cz] = spots.find(([x, z]) => toRoad(x, z) > 9 && ![...Array(8).keys()].some((i) => wet(x + Math.cos(i * 0.785) * 11, z + Math.sin(i * 0.785) * 11))) ?? [0, 0];
  const turn = r() * Math.PI, [ux, uz] = [Math.cos(turn), Math.sin(turn)], ring = [[-5.2, -3.7], [5.2, -3.7], [5.2, 3.7], [-5.2, 3.7]].map(([a, b]) => [cx + a * ux - b * uz, cz + a * uz + b * ux]);
  const wave = [r() * 6.3, r() * 6.3], island = sea && Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * 2 * Math.PI, d = 21 + 2.6 * Math.sin(a * 2 + wave[0]) + 1.7 * Math.sin(a * 3 + wave[1]); return [Math.cos(a) * d, Math.sin(a) * d]; });
  return { ...data, invented: true, island: island || null, buildings: [...data.buildings.filter((b) => !inRing(cx, cz, b.ring) && distToRing(cx, cz, b.ring) > 8), { ring, holes: [], h: 5.2, min: 0, colour: '#8a5a35', invented: true }] };
}

export function makePlan(source) { const it = planning(source); let r; do r = it.next(); while (!r.done); return r.value; }

// A generator, so that the page stays responsive while a dense town is planned.
export function* planning(source, cabin) {
  const data = withCabin(source, cabin), warp = makeWarp(FLOOR_R, radiusFor(data));
  const ringOf = (l) => cutLine(l, true).map(warp.point), lineOf = (l) => cutLine(l).map(warp.point);
  const region = regionOf(data.lat, data.lon), style = STYLE[region];
  const seed = seedAt(data.lat * 5e4, data.lon * 5e4);
  const rand = rng(seed);

  const buildings = [];
  const rim = Array.from({ length: 64 }, (_, i) => [Math.cos((i / 32) * Math.PI) * (FLOOR_R - 3), Math.sin((i / 32) * Math.PI) * (FLOOR_R - 3)]);
  const raw = data.buildings.map((b) => { const mid = centroid(b.ring); return { ...b, mid, size: area(b.ring), metres: b.ring, ring: tidy(ringOf(b.ring), 0.22 * warp.slope(Math.hypot(...mid))), holes: b.holes.map(ringOf) }; }).filter((b) => b.ring.length > 2 && b.size > 5);
  const density = Math.min(0.6, raw.reduce((sum, b) => sum + (Math.hypot(...b.mid) < 90 ? b.size : 0), 0) / (Math.PI * 90 * 90));

  // An outline without a height often lies on top of the same house with a height.
  const doubled = hiddenTwins(raw), { free: alone, rowOf } = findRows(raw.map((b) => (b.flat = { ...b, ring: b.metres, h: b.h, of: b })));
  for (const b of raw) {
    if (doubled.has(b)) continue;
    const full = area(b.ring);
    let ring = b.ring, cut = false;
    if (ring.some((p) => Math.hypot(...p) > FLOOR_R - 3)) {
      ring = tidy(clipConvex(ring, rim), 0.05);
      if (ring.length < 3 || area(ring) < Math.min(full * 0.55, 420)) continue;
      cut = true;
    }
    const [cx, cz] = centroid(ring), a = (b.size * area(ring)) / full;
    const s = seedAt(...b.mid, seed), r = rng(s), slope = warp.slope(warp.back(Math.hypot(cx, cz)));
    const limit = glassTop(Math.max(...ring.map((p) => Math.hypot(...p)))) - 5 - HILL;
    const known = !heightUnknown(b.h);
    const squat = slope < 1 ? 1 - 0.36 * (1 - slope) * Math.min(1, density / 0.35) : 1, size = (h) => softHeight(h * squat * (slope + 1) / 2, Infinity), row = rowOf(b.flat)?.of, like = row ?? b, tall = known ? like.h : estimateHeight(row ? row.size : a, density, row ? rng(seedAt(...row.mid, seed))() : r()), type = b.invented ? 'detached' : houseType(a, tall, alone.has(b.flat)), total = size(type === 'shed' && !known ? Math.min(tall, 2.6) : tall);
    buildings.push({ ring, metres: b.metres, type, row: row && seedAt(...row.mid, seed), holes: cut ? [] : b.holes, cut, area: a, cx, cz, reach: Math.max(...ring.map((p) => Math.hypot(p[0] - cx, p[1] - cz))), seed: s, total, limit, invented: b.invented, base: b.min > 1 ? Math.max(0, Math.min(size(b.min), total - 1)) : 0, colour: b.colour, r });
  }

  // Too many houses: the smallest ones far from the address go first.
  const extra = new Set(buildings.filter((b) => Math.hypot(b.cx, b.cz) > NEAR).sort((a, b) => a.area - b.area).slice(0, Math.max(0, buildings.length - MOST)));
  if (extra.size) buildings.splice(0, Infinity, ...buildings.filter((b) => !extra.has(b)));
  yield;

  stackUp(buildings);
  yield;
  const solids = buildings.filter((b) => !b.base);
  // Only huts and cut-off halls near the address: nothing of them can be the home, so the cabin joins them.
  const close = solids.filter((b) => b.area > 24 && distToRing(0, 0, b.ring) < warp.out(85));
  if (!close.length && !solids.some((b) => inRing(0, 0, b.ring))) return yield* planning(source, true);
  const inside = (x, z) => solids.find((b) => Math.hypot(b.cx - x, b.cz - z) <= b.reach && inRing(x, z, b.ring));
  const clearance = (x, z) => {
    let d = Infinity;
    for (const b of solids) {
      if (Math.hypot(b.cx - x, b.cz - z) - b.reach > Math.min(d, 24)) continue;
      if (inRing(x, z, b.ring)) return 0;
      d = Math.min(d, distToRing(x, z, b.ring));
    }
    return d;
  };

  const water = data.water.map(ringOf);
  const island = data.island && ringOf(data.island);
  const wet = (x, z) => covered(x, z, water) && !(island && inRing(x, z, island));
  const roads = data.roads.filter((r) => !['ferry', 'aerialway', 'pier'].includes(r.kind)).map((r) => {
    const foot = r.kind === 'path' || PEOPLE_ONLY.has(r.sub);
    const w = r.sub === 'pedestrian' ? 4.2 : WIDTH[r.kind.replace('_construction', '')] ?? 4;
    return { line: lineOf(r.line), width: w, foot, rail: r.kind === 'rail' || r.kind === 'transit', bridge: r.bridge, kind: r.kind, sub: r.sub };
  });
  const squares = data.squares.map((s) => ({ kind: s.kind, ring: ringOf(s.ring) })).filter((s) => Math.abs(area(s.ring)) > 20);
  const streams = data.streams.map((s) => ({ line: lineOf(s.line), width: s.kind === 'river' || s.kind === 'canal' ? 6.4 : 3.4 }));
  const green = data.green.map((g) => ({ ...g, ring: ringOf(g.ring) }));
  const land = data.land.map((g) => ({ ...g, ring: ringOf(g.ring) }));
  const pitches = land.filter((g) => g.kind === 'pitch' && area(g.ring) > 14).map((g) => ({ ...g, box: orientedBox(g.ring) }));
  const walkable = roads.filter((r) => !r.rail), rails = roads.filter((r) => r.rail && !/construction/.test(r.kind));
  const nearRoad = (x, z, list = walkable) => {
    let best = { d: Infinity };
    for (const r of list) if (boxGap(x, z, r.line) < best.d) for (let i = 1; i < r.line.length; i++) {
      const p = nearestOnSegment(x, z, r.line[i - 1], r.line[i]);
      if (p.d < best.d) best = { ...p, road: r, dir: norm(r.line[i][0] - r.line[i - 1][0], r.line[i][1] - r.line[i - 1][1]) };
    }
    return best;
  };

  // Each landmark belongs to the house that holds its point or stands right beside it. A school can also be the largest house of its ground.
  const marks = [], schools = land.filter((g) => g.kind === 'school');
  for (const p of data.poi) {
    const type = landmarkOf(p), [x, z] = warp.point(p.at);
    if (!type || Math.hypot(x, z) > FLOOR_R - 5 || marks.some((m) => m.type === type && ((p.name && m.name === p.name) || Math.hypot(m.x - x, m.z - z) < 3))) continue;
// The house that holds the point wins, also a small chapel beside a large house. Only a point outside all houses goes to one near it.
    const holds = solids.filter((b) => !b.invented && boxGap(x, z, b.ring) === 0 && inRing(x, z, b.ring)), near = (holds.length ? holds : solids.filter((b) => b.area > 35 && !b.invented && boxGap(x, z, b.ring) < 5 && distToRing(x, z, b.ring) < 5)).sort((a, b) => b.area - a.area)[0];
    const yard = type === 'school' && schools.find((g) => inRing(x, z, g.ring)), b = near ?? (yard ? solids.filter((o) => inRing(o.cx, o.cz, yard.ring)).sort((a, c) => c.area - a.area)[0] : undefined);
    if (type === 'church' && b && b.area < 12000) b.church = b.steeple = true;
    if (b) b.mark ??= type;
    marks.push({ type, sub: p.sub, name: p.name, x, z, b });
  }
  for (const c of solids.filter((b) => b.steeple && b.colour)) for (const b of solids) if (!b.church && b.colour === c.colour && b.ring.some((p) => inRing(...p, c.ring) || distToRing(...p, c.ring) < 1)) b.church = true;
  // A tower block in the middle belongs to the building around it.
  const block = houseAt(solids, 0, 0), around = block && block.root !== block && inRing(0, 0, block.root.ring) ? block.root : block;
  const home = solids.find((b) => b.invented) ?? around ?? solids.find((b) => inRing(0, 0, b.ring)) ??
    // A shed next to the address is not the house.
    close.map((b) => ({ b, d: distToRing(0, 0, b.ring) + (b.area < 60 ? 14 : 0) })).sort((a, b) => a.d - b.d)[0]?.b;
  home.home = true;
  // All detail lies around the front door, because the middle of a large hall can be far from its street.
  home.door = frontDoor(home);
  home.number = data.invented ? '' : numberFor(data.numbers.filter((n) => inRing(...n.at, home.metres)), data.number);
  const hub = home.door ?? { x: home.cx, z: home.cz };
  // Far houses are walls, roof and lit windows. A church keeps its detail, because one knows a place by it.
  for (const b of buildings) b.far = !b.church && !b.root.church && b.root !== home.root && distToRing(hub.x, hub.z, b.root.ring) > NEAR - 8;

  for (const m of marks) if (m.b && (m.front = m.b.door ?? frontDoor(m.b, true))) { const p = m.b.ring[m.front.edge], q = m.b.ring[(m.front.edge + 1) % m.b.ring.length]; Object.assign(m.front, { mid: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], wall: Math.hypot(q[0] - p[0], q[1] - p[1]) }); }
  for (const p of data.poi) {
    if (!['shop', 'cafe', 'restaurant', 'bakery', 'grocery', 'bar', 'clothing_store', 'ice_cream', 'fast_food'].includes(p.kind)) continue;
    const b = inside(...warp.point(p.at));
    if (b && !b.church) b.shop = true;
  }

  const homeDist = (b) => Math.hypot(b.cx - home.cx, b.cz - home.cz);
  const far = Math.max(...buildings.map(homeDist), 1);
  let done = 0;
  for (const b of buildings) {
    if (++done % 40 === 0) yield;
    // Houses of a terrace throw the same dice.
    const r = b.row ? rng(b.row) : b.r;
    b.delay = b.root === home.root ? 0 : 0.08 + 0.92 * (homeDist(b.root) / far);
    const faces = b.holes.length || b.base ? null : skeleton(b.ring);
    const depth = faces ? Math.max(...faces.flat().map((p) => p[2])) : 0;
    const type = chooseRoof({ footprint: b.area, depth, height: b.total, holes: b.holes.length, part: b.base > 0, church: b.church, style, r: r() });
    const slope = style.slope[0] + r() * (style.slope[1] - style.slope[0]);
    b.style = b.church ? 'plaster' : pick(r(), [['timber', b.area < 420 && b.total < 17 ? style.timber : 0], ['brick', style.brick], ['wood', b.area < 260 && b.total < 10 ? style.wood ?? 0 : 0]], 'plaster');
    if (b.invented) b.style = 'wood';
    b.wall = b.colour || style.walls[Math.floor(r() * style.walls.length)];
    if (b.church && !b.colour) b.wall = region === 'dutch' || region === 'british' ? '#a88f74' : '#e8dfca';
    if (b.style === 'timber') b.wall = ['#eadfc6', '#e8cf9e', '#dcae7c', '#e9e2d2', '#d99b78'][Math.floor(r() * 5)];
    if (type === 'flat') Object.assign(b, { roof: 'flat', eave: b.total, rise: 0 });
    else {
      const cap = b.church ? 13 : Math.min(8.5, b.total * 0.62 + 0.8);
      const rise = Math.min(depth * (b.church ? 1.35 : slope), cap);
      const eave = Math.max(b.area < 30 ? 2.1 : 2.6, b.total - rise * (b.church ? 0.2 : 0.6));
      Object.assign(b, { roof: type, faces, eave, rise, slope: rise / depth, step: type === 'gable' && !b.church && r() < style.step && depth < 4.6 });
    }
    b.palette = style.walls;
    if (b !== home) b.door = frontDoor(b);
  }

  function frontDoor(b, always) {
    if (!always && (b.far || (b.area < 26 && b !== home))) return null;
    let best = null;
    b.ring.forEach((p, i) => {
      const q = b.ring[(i + 1) % b.ring.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l < 2.2 || (b.cut && Math.hypot(...p) > FLOOR_R - 4 && Math.hypot(...q) > FLOOR_R - 4)) return;
      const n = [(q[1] - p[1]) / l, -(q[0] - p[0]) / l];
      const t = l < 6 ? 0.5 : 0.3 + b.r() * 0.4;
      const x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t;
      if (solids.some((o) => o !== b && Math.hypot(o.cx - x, o.cz - z) < o.reach + 1.6 && inRing(x + n[0] * 1.6, z + n[1] * 1.6, o.ring))) return;
      const road = nearRoad(x + n[0] * 2, z + n[1] * 2);
      const facing = road.d < Infinity ? ((road.x - x) * n[0] + (road.y - z) * n[1]) / (Math.hypot(road.x - x, road.y - z) + 0.1) : 0;
      // The tree and the visitor need room, so the door of the home looks at the most open side.
      const open = b !== home ? 0 : [4, 8, 13, 19].reduce((sum, d) => { const px = x + n[0] * d, pz = z + n[1] * d; return sum + (Math.hypot(px, pz) > FLOOR_R - 6 || wet(px, pz) ? 0 : Math.min(clearance(px, pz), 7)); }, 0);
      // A small yard with houses on the other side is no front.
      const shut = b === home && [6, 9, 12].some((d) => solids.some((o) => o !== b && Math.hypot(o.cx - x, o.cz - z) < o.reach + d && inRing(x + n[0] * d, z + n[1] * d, o.ring))) ? 14 : 0;
      const score = road.d * (road.road?.foot ? 1.3 : 1) - facing * 8 - Math.min(l, 12) * 0.4 - open * 1.1 + shut;
      if (!best || score < best.score) best = { score, x, z, nx: n[0], nz: n[1], edge: i, t };
    });
    return best;
  }

  const taken = [];
  const free = (x, z, r) => Math.hypot(x, z) + r < FLOOR_R - 2.5 && taken.every((t) => Math.hypot(t[0] - x, t[1] - z) > t[2] + r) && clearance(x, z) > r && offRails(x, z, r);
  // Nothing stands on a track.
  const offRails = (x, z, r) => !rails.length || nearRoad(x, z, rails).d > r + 2;
  const take = (x, z, r) => taken.push([x, z, r]);

  const door = home.door ?? openSpot();
  // A house without a free wall: the nearest open place to it.
  function openSpot() {
    let best = null;
    for (let x = home.cx - NEAR; x < home.cx + NEAR; x += 1.5) for (let z = home.cz - NEAR; z < home.cz + NEAR; z += 1.5) {
      const c = clearance(x, z);
      if (c < 1.6 || Math.hypot(x, z) > FLOOR_R - 9 || wet(x, z)) continue;
      const score = distToRing(x, z, home.ring) - Math.min(c, 4) * 2;
      if (!best || score < best.score) best = { score, x, z };
    }
    if (!best) return { x: home.cx, z: home.cz, nx: 0, nz: 1 };
    const [nx, nz] = norm(best.x - home.cx, best.z - home.cz);
    return { x: best.x - nx * 3, z: best.z - nz * 3, nx, nz };
  }
  // The tree stands beside the front door, never before it and never on a road or a rail.
  const spotFor = (x, z) => {
    if (Math.hypot(x, z) > FLOOR_R - 8 || wet(x, z)) return 0;
    const c = clearance(x, z);
    if (c < 0.5) return 0;
    const road = nearRoad(x, z, streets);
    return offRails(x, z, 1.6) ? Math.min(1.6, c * 0.86, road.d - (road.road?.width ?? 0) / 2 - 0.2) : 0;
  };
  const streets = walkable.filter((r) => !r.foot);
  let tree = null;
  const tryTree = (out, side, score, least = 0.9) => {
    if (tree && score <= tree.score) return;
    const x = door.x + door.nx * out - door.nz * side, z = door.z + door.nz * out + door.nx * side, r = spotFor(x, z);
    if (r > least && (!tree || score + r * 6 > tree.score)) tree = { x, z, r, score: score + r * 6 };
  };
  for (let out = 1.5; out <= 14; out += 0.8) for (let side = 5; side <= 14; side += 0.8) for (const s of [1, -1]) tryTree(out, side * s, -Math.abs(out - 3) * 0.5 - side * 0.45);
  // Without room beside the door it takes the nearest free place.
  if (!tree) for (let out = -NEAR; out < NEAR; out += 1.5) for (let side = -NEAR; side < NEAR; side += 1.5) if (Math.abs(side) >= 5 && Math.hypot(out, side) < 30) tryTree(out, side, -Math.hypot(out, side));
  // On a pier or in a very dense place it is a small tree. A small one near the door is better than a large one far away.
  if (!tree) for (let out = -NEAR; out < NEAR; out += 1) for (let side = -NEAR; side < NEAR; side += 1) if (Math.hypot(out, side) > 2.5) tryTree(out, side, -Math.hypot(out, side), 0.35);
  tree ??= { x: door.x + door.nx * 2 - door.nz * 5, z: door.z + door.nz * 2 + door.nx * 5, r: 0.9 };
  tree.h = tree.r * 3.1 + 1.6;
  take(tree.x, tree.z, tree.r + 0.4);
  take(door.x + door.nx, door.z + door.nz, 1.1);

  yield;
  const market = findMarket();
  function findMarket() {
    const spots = data.poi.filter((p) => p.sub === 'marketplace').map((p) => warp.point(p.at));
    const real = squares.filter((s) => s.kind === 'pedestrian' && area(s.ring) > 260);
    if (!spots.length && !real.length) return null;
    let best = null;
    for (let x = hub.x - 42; x <= hub.x + 42; x += 2) for (let z = hub.z - 42; z <= hub.z + 42; z += 2) {
      if (Math.hypot(x - hub.x, z - hub.z) > 42 || Math.hypot(x, z) > FLOOR_R - 8) continue;
      if (!(real.some((s) => inRing(x, z, s.ring)) && covered(x, z, squares.map((s) => s.ring))) && !spots.some((s) => Math.hypot(s[0] - x, s[1] - z) < 22)) continue;
      if (wet(x, z)) continue;
      const c = Math.min(clearance(x, z), 17);
      if (c < 7.5) continue;
      const score = c - Math.hypot(x - tree.x, z - tree.z) * 0.12;
      if (!best || score > best.score) best = { x, z, c, score };
    }
    if (!best) return null;
    const m = { x: best.x, z: best.z, r: Math.min(12, best.c - 2.2), stalls: [], centre: null };
    if (Math.hypot(m.x - tree.x, m.z - tree.z) > tree.r + 3.4) { m.centre = true; take(m.x, m.z, 2.4); }
    for (const [r, off] of [[m.r, 0], [m.r + 8, 0.4]]) {
      const n = Math.floor((2 * Math.PI * r) / 5.4), turn = rand() * 6.28 + off;
      for (let i = 0; i < n && m.stalls.length < 16; i++) {
        const a = turn + (i / n) * 2 * Math.PI, x = m.x + Math.cos(a) * r, z = m.z + Math.sin(a) * r;
        if (rand() < 0.1 || wet(x, z) || !free(x, z, 1.75)) continue;
        take(x, z, 1.75);
        m.stalls.push({ x, z, a: Math.atan2(-Math.cos(a), -Math.sin(a)) + (r > m.r ? 0 : 0), seed: rand() });
      }
    }
    return m.stalls.length > 2 ? m : null;
  }

  yield;
  // Names: beside a street, beside the front of a landmark, on the bank of a water. Never in a wall and never in the picture of the door.
  const inView = (x, z) => { const out = (x - door.x) * door.nx + (z - door.z) * door.nz, side = Math.abs((x - door.x) * door.nz - (z - door.z) * door.nx); return out > -1 && out < 26 && side < 5 + out * 0.3; };
  const open = (x, z) => Math.hypot(x, z) < FLOOR_R - 6 && !inView(x, z) && !wet(x, z) && free(x, z, 0.45);
  function* spots(o, apart) {
    if (o.lines) {
      const list = [];
      for (const line of o.lines) along(line, 4, 1, (x, z, dx, dz) => list.push({ x, z, dx, dz, far: Math.abs(Math.hypot(x - hub.x, z - hub.z) - 17) }));
      for (const { x, z, dx, dz } of list.sort((p, q) => p.far - q.far)) { if (!apart(x, z, 8)) continue; const w = (nearRoad(x, z).road?.width ?? 4) / 2 + (o.type === 'water' ? 2.4 : 0.9); for (const s of [1, -1]) yield { x: x - dz * w * s, z: z + dx * w * s, a: Math.atan2(-dz * s, dx * s) }; }
    } else { const f = o.front, [nx, nz] = f ? [f.nx, f.nz] : norm(hub.x - o.x, hub.z - o.z), wide = f && o.b !== home ? Math.min(FRONT_WIDTH[o.type] ?? 0, f.wall) : 0, [x0, z0] = wide ? f.mid : [f?.x ?? o.x, f?.z ?? o.z]; for (const out of [1.8, 3.2, 5]) for (const side of wide ? [wide / 2 + 2.6, -wide / 2 - 2.6, wide / 2 + 5, -wide / 2 - 5] : [2.6, -2.6, 0, 5, -5]) yield { x: x0 + nx * out - nz * side, z: z0 + nz * out + nx * side, a: Math.atan2(nx, nz) }; }
  }
  const named = data.names.map((n) => ({ ...n, line: lineOf(n.line) })), order = inOrder({ streets: named, waters: data.streams.filter((s) => s.name).map((s) => ({ ...s, line: lineOf(s.line) })), marks }, hub), signs = placeSigns(order, spots, open);
  const post = !marks.some((m) => m.name && MAJOR.has(m.type)) && signpost([...(data.beyond ?? []), ...data.poi.filter((p) => Math.hypot(...warp.point(p.at)) > FLOOR_R - 5)].map((p) => ({ ...p, type: landmarkOf(p) })).filter((p) => MAJOR.has(p.type)));
  if (post) for (let r = 26; r < 46 && !signs.some((s) => s.post); r += 2) for (const turn of [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8, 1.2, -1.2]) {
    const a = post.a + turn, x = hub.x + Math.sin(a) * r, z = hub.z + Math.cos(a) * r;
    if (!open(x, z) || signs.some((s) => Math.hypot(s.x - x, s.z - z) < 8)) continue;
    if (signs.length > 14) signs.pop();
    signs.splice(1, 0, { name: post.name, type: post.type, metres: post.metres, x, z, a: post.a, post: true }); break;
  }
  for (const s of signs) { s.lead = !!s.post || order.some((o) => o.lead && o.name === s.name); if (!s.bare) take(s.x, s.z, 0.7); }

  const nearHome = (x, z) => Math.hypot(x - hub.x, z - hub.z) < NEAR;
  const lamps = [];
  for (const road of [...walkable].sort((a, b) => nearLine(a.line, door) - nearLine(b.line, door))) {
    if (road.sub === 'steps' || road.kind === 'track') continue;
    along(road.line, 15, 4, (x, z, dx, dz, i) => {
      for (const s of i % 2 ? [1, -1] : [-1, 1]) {
        const o = road.width / 2 + 0.7, lx = x - dz * o * s, lz = z + dx * o * s;
        if (lamps.length < 34 && nearHome(lx, lz) && free(lx, lz, 0.45) && !wet(lx, lz) && lamps.every((l) => Math.hypot(l.x - lx, l.z - lz) > 11)) {
          take(lx, lz, 0.5);
          lamps.push({ x: lx, z: lz, a: Math.atan2(dz * s, -dx * s) });
          return;
        }
      }
    });
  }

  const garlands = [];
  // A string needs a free way: not through the big tree and not across a front door.
  const hang = (ends) => {
    const [p, q] = ends, long = Math.hypot(q.x - p.x, q.z - p.z);
    for (let d = 0.3; d < long - 0.3; d += 0.3) { const x = p.x + ((q.x - p.x) * d) / long, z = p.z + ((q.z - p.z) * d) / long; if (inside(x, z)) return false; }
    const near = (x, z) => nearLine([[p.x, p.z], [q.x, q.z]], { x, z });
    return near(tree.x, tree.z) > tree.r + 0.6 && near(door.x + door.nx * 3, door.z + door.nz * 3) > 3 && solids.every((b) => !b.door || ends.every((e) => Math.hypot(e.x - b.door.x, e.z - b.door.z) > 1.9));
  };
  const cast = (x, z, dx, dz) => {
    let best = null;
    for (const b of solids) if (!b.base) for (let i = 0; i < b.ring.length; i++) {
      const p = b.ring[i], q = b.ring[(i + 1) % b.ring.length], ex = q[0] - p[0], ez = q[1] - p[1];
      const det = dx * ez - dz * ex;
      if (Math.abs(det) < 1e-6) continue;
      const t = ((p[0] - x) * ez - (p[1] - z) * ex) / det, u = ((p[0] - x) * dz - (p[1] - z) * dx) / det;
      if (t > 0.5 && t < 12 && u > 0.05 && u < 0.95 && (!best || t < best.t)) best = { t, b };
    }
    return best;
  };
  for (const road of walkable) along(road.line, 11, 5, (x, z, dx, dz) => {
    if (garlands.length > 15 || Math.hypot(x - hub.x, z - hub.z) > 44 || garlands.some((g) => Math.hypot(g.mx - x, g.mz - z) < 9)) return;
    const l = cast(x, z, -dz, dx), r = cast(x, z, dz, -dx);
    if (!l || !r || Math.min(l.b.eave, r.b.eave) < 3.6) return;
    const ends = [{ x: x - dz * l.t, z: z + dx * l.t, wall: l.b }, { x: x + dz * r.t, z: z - dx * r.t, wall: r.b }];
    if (hang(ends)) garlands.push({ mx: x, mz: z, ends, star: garlands.length % 2 === 0 });
  });
  if (garlands.length < 3) for (const l of lamps) {
    const o = lamps.filter((p) => p !== l && Math.hypot(p.x - l.x, p.z - l.z) < 21).sort((p, q) => Math.hypot(p.x - l.x, p.z - l.z) - Math.hypot(q.x - l.x, q.z - l.z))[0];
    if (!o || garlands.length > 9) continue;
    const mx = (l.x + o.x) / 2, mz = (l.z + o.z) / 2;
    if (clearance(mx, mz) < 1 || !hang([l, o]) || garlands.some((g) => Math.hypot(g.mx - mx, g.mz - mz) < 3)) continue;
    garlands.push({ mx, mz, ends: [{ x: l.x, z: l.z }, { x: o.x, z: o.z }], star: false });
  }

  const cars = [];
  for (const road of walkable) {
    if (road.foot || !['minor', 'tertiary', 'service', 'secondary'].includes(road.kind)) continue;
    along(road.line, 6.2, 3, (x, z, dx, dz) => {
      if (cars.length > 17 || !nearHome(x, z) || rand() > 0.42) return;
      const s = rand() < 0.5 ? 1 : -1, o = Math.max(1.3, road.width / 2 - 0.4), cx = x - dz * o * s, cz = z + dx * o * s;
      if (!free(cx, cz, 1.7) || wet(cx, cz) || Math.hypot(cx - tree.x, cz - tree.z) < tree.r + 5) return;
      take(cx, cz, 2.1);
      cars.push({ x: cx, z: cz, a: Math.atan2(dx, dz) + (rand() - 0.5) * 0.06 + (s > 0 ? Math.PI : 0), seed: rand() });
    });
  }

  yield;
  // Trees near the door have branches. Far ones are simple, so there can be many: whole woods, and rows along the paths of a park.
  const trees = [], away = [], CAP = 90, WOODS = 900;
  const bare = [...pitches, ...land.filter((g) => g.kind === 'track'), ...green.filter((g) => ['farmland', 'sand', 'rock'].includes(g.kind))];
  const plant = (x, z, fir, kind = 'garden') => { const d = Math.hypot(x - hub.x, z - hub.z); if (d < 26 + rand() * 14) { if (trees.length <= CAP) grow(x, z, fir, 1); } else away.push({ x, z, fir, kind, key: rand() * ({ garden: 1, wood: 0.4 }[kind] ?? 0.6) }); };
  const farGrow = ({ x, z, fir, kind }) => {
    const size = (1 + warp.slope(warp.back(Math.hypot(x, z)))) / 2, s = (kind === 'hedge' ? 0.34 + rand() * 0.2 : fir ? 0.8 + rand() * 0.7 : 0.75 + rand() * 0.4) * size * (kind === 'wood' ? 1.35 : 1);
    if (Math.hypot(x, z) > FLOOR_R - 3 || wet(x, z) || clearance(x, z) < (kind === 'wood' ? 0.7 : 1.4) * s) return;
    if (kind !== 'hedge' && bare.some((g) => inRing(x, z, g.ring))) return;
    const road = nearRoad(x, z); if (road.d < (road.road?.width ?? 0) * size * 0.5 + (kind === 'row' ? 0.2 : 0.8 * s) || !offRails(x, z, s)) return;
    trees.push({ x, z, s, fir, far: true, hedge: kind === 'hedge', a: rand() * 6.28, kind: 0 });
  };
  const grow = (x, z, fir, size) => {
    const s = (fir ? 0.75 + rand() * 0.75 : 0.8 + rand() * 0.5) * size, r = 1.5 * s;
    if (wet(x, z) || !free(x, z, r) || Math.hypot(x - tree.x, z - tree.z) < tree.r + 7) return;
    const road = nearRoad(x, z);
    if (road.d < (road.road?.width ?? 0) / 2 + r * 0.7 || covered(x, z, squares.map((q) => q.ring))) return;
    if (Math.hypot(x - door.x, z - door.z) < 9 && (x - door.x) * door.nx + (z - door.z) * door.nz > 0) return;
    take(x, z, r * 0.8);
    trees.push({ x, z, s, fir, a: rand() * 6.28, kind: Math.floor(rand() * 3) });
  };
  const meadow = green.map((g) => g.ring);
  for (const g of green) {
    if (area(g.ring) < 0) continue;
    const a = Math.abs(area(g.ring)), wood = g.kind === 'wood';
    if (g.kind === 'farmland' || ['meadow', 'allotments'].includes(g.sub)) along([...g.ring, g.ring[0]], 3.2, rand() * 3, (x, z) => { if (rand() < 0.6) plant(x + rand() - 0.5, z + rand() - 0.5, false, 'hedge'); });
    if (['farmland', 'sand', 'rock'].includes(g.kind)) continue;
    const n = Math.min(1500, a / (wood ? 5.5 : 90));
    const xs = g.ring.map((p) => p[0]), zs = g.ring.map((p) => p[1]);
    const x0 = Math.max(-FLOOR_R, Math.min(...xs)), x1 = Math.min(FLOOR_R, Math.max(...xs)), z0 = Math.max(-FLOOR_R, Math.min(...zs)), z1 = Math.min(FLOOR_R, Math.max(...zs));
    for (let i = 0; i < n; i++) {
      const x = x0 + rand() * (x1 - x0), z = z0 + rand() * (z1 - z0);
      if (inRing(x, z, g.ring) && covered(x, z, meadow)) plant(x, z, wood ? rand() < 0.86 : rand() < 0.4, wood ? 'wood' : 'garden');
    }
  }
  for (const r of walkable) if (r.foot) along(r.line, 4.6, 2, (x, z, dx, dz) => { if (covered(x, z, meadow)) for (const s of [-1, 1]) plant(x - dz * s * 1.9, z + dx * s * 1.9, false, 'row'); });
  for (let i = 0; i < 520; i++) {
    const a = rand() * 6.283, r = Math.sqrt(rand()) * (i % 4 ? FLOOR_R : NEAR), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (rand() < 0.35 + 0.5 * (r / FLOOR_R) && clearance(x, z) > 2.5) plant(x, z, rand() < 0.72);
  }

  yield;
  // Far trees are spread over all woods and gardens, whatever order the map gives them in.
  const all = trees.length + WOODS;
  away.sort((p, q) => p.key - q.key);
  for (const [i, t] of away.entries()) { if (trees.length >= all) break; farGrow(t); if (i % 150 === 149) yield; }
  yield;

  const snowmen = [];
  for (let i = 0; i < 400 && snowmen.length < 4; i++) {
    const near = snowmen.length === 0, a = rand() * 6.283, r = near ? 3.5 + rand() * 12 : rand() * 38;
    const x = (near ? tree.x : hub.x) + Math.cos(a) * r, z = (near ? tree.z : hub.z) + Math.sin(a) * r;
    if (wet(x, z) || !free(x, z, 1.1)) continue;
    const road = nearRoad(x, z);
    if (road.d < (road.road?.width ?? 0) / 2 + 0.6) continue;
    take(x, z, 1.1);
    snowmen.push({ x, z, a: Math.atan2(road.x - x, road.y - z) || 0, s: 0.8 + rand() * 0.35 });
  }

  let wall = null;
  for (const b of [home, ...solids.filter((x) => x !== home).sort((p, q) => homeDist(p) - homeDist(q))].slice(0, 14)) {
    if (!b.door || wall) continue;
    const d = b.door;
    for (const side of [-1, 1]) for (const out of [2.2, 3, 4]) {
      const x = d.x + d.nx * out - d.nz * side * 4.4, z = d.z + d.nz * out + d.nx * side * 4.4;
      if (wall || wet(x, z)) continue;
      if ([-1.9, 0, 1.9].every((q) => free(x - d.nz * q, z + d.nx * q, 0.45))) wall = { x, z, a: Math.atan2(d.nx, d.nz), l: 4.4 };
    }
  }
  if (wall) take(wall.x, wall.z, 2.3);

  const long = walkable.map((r) => ({ r, l: lineLength(trim(r.line, hub)), d: nearLine(r.line, door) })).filter((o) => o.l > 9);
  const routes = long.sort((a, b) => a.d - a.l * 0.25 - (b.d - b.l * 0.25)).slice(0, 14).map((o) => trim(o.r.line, hub)).filter((l) => l.length > 1 && !l.some((p) => clearance(...p) < 0.35));
  const walkers = [];
  routes.forEach((line, i) => {
    const total = lineLength(line);
    for (let q = 0; q < (i < 3 ? 3 : 1) && walkers.length < 20; q++) walkers.push({ line, off: (rand() - 0.5) * 1.6, at: rand() * total, speed: (0.7 + rand() * 0.5) * (rand() < 0.5 ? 1 : -1), seed: rand(), sledge: walkers.length === 1 || walkers.length === 9 });
  });
  const people = [];
  const stand = (cx, cz, r0, r1, n) => {
    for (let i = 0, got = 0; i < n * 8 && got < n; i++) {
      const a = rand() * 6.283, r = r0 + rand() * (r1 - r0), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (wet(x, z) || !free(x, z, 0.35)) continue;
      take(x, z, 0.35);
      people.push({ x, z, a: Math.atan2(cx - x, cz - z) + (rand() - 0.5) * 0.7, s: rand() < 0.35 ? 0.66 : 0.95 + rand() * 0.1, seed: rand() });
      got++;
    }
  };
  stand(tree.x, tree.z, tree.r + 0.9, tree.r + 3.4, 6);
  if (market) stand(market.x, market.z, 3, market.r - 1.9, 16);
  for (const s of snowmen) stand(s.x, s.z, 1.5, 2.2, 1);

  for (const b of solids) if (b.steeple) b.tower = placeTower(b);
  function placeTower(b) {
    const o = orientedBox(b.ring);
    if (b.area < 75 || o.short < 4) return { x: b.cx, z: b.cz, small: true, s: Math.min(1.3, o.short * 0.13), a: 0 };
    const s = Math.min(8, Math.max(3, o.short * 0.42));
    let best = null;
    for (const e of [-1, 1]) {
      const x = o.cx + o.ux * e * (o.long / 2 - s * 0.55), z = o.cy + o.uy * e * (o.long / 2 - s * 0.55);
      const ok = inRing(x, z, b.ring) ? 100 : 0, r = Math.hypot(x, z);
      const score = ok - r * 0.1 + (x * o.ux < 0 ? 1 : 0);
      if (!best || score > best.score) best = { x, z, score, ok };
    }
    if (!best.ok) { best.x = b.cx; best.z = b.cz; }
    const room = glassTop(Math.hypot(best.x, best.z) + s) - 5 - HILL;
    const top = Math.min(room, Math.max(b.eave + b.rise + s * 2.4, b.total * 1.25, 17));
    return { x: best.x, z: best.z, s, a: Math.atan2(o.ux, o.uy), top, onion: region === 'alpine' || (region === 'german' && data.lat < 48.9), h: top * 0.62 };
  }

  yield;
  const pond = [0, 12, 24, 34].some((r) => Array.from({ length: 12 }, (_, i) => i / 1.91).some((a) => wet(Math.cos(a) * r, Math.sin(a) * r)));
  // A low village gets a higher hill, so that it still fills the glass.
  const highest = Math.max(...solids.map((b) => b.total));
  const landAt = makeLand(solids, FLOOR_R, pond ? HILL * 0.4 : Math.max(HILL, Math.min(12.5, 29 - highest)));
  for (const b of buildings) b.lift = b.root.lift ?? (inside(b.cx, b.cz) ?? home).lift;

  // Each end of a string has its own height: a wall of a house on its terrace, or the top of a lamp.
  for (const g of garlands) [g.a, g.b] = g.ends.map(({ x, z, wall: b }) => [x, b ? b.lift + Math.min(6.6, b.eave - 0.4) : landAt(x, z) + 4.3, z]);
  if (wall) wall.low = Math.min(...[-2, 0, 2].map((q) => landAt(wall.x + Math.cos(wall.a) * q, wall.z - Math.sin(wall.a) * q))) - landAt(wall.x, wall.z);

  // How far one looks down from outside. Between close houses the streets show only from higher up.
  const tilt = 0.46 + 0.26 * Math.min(1, Math.max(0, (density - 0.15) / 0.25));

  return {
    landAt, offRails, seed, tilt, land, pitches, marks, signs, number: home.number, rails, region, warp, density, buildings, solids, home, hub, door, tree, market, lamps, garlands, cars, trees, snowmen, wall, routes, walkers, people,
    roads, squares, water, island, streams, green, clearance, wet, nearRoad,
    // The street of the visitor, with all its pieces in the map.
    own: order[0]?.type === 'street' ? order[0] : null, lead: order.find((o) => o.lead) ?? null,
    street: routes[0] ?? null, invented: !!data.invented,
  };
}

const norm = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
const pick = (r, list, other) => { for (const [v, p] of list) { if (r < p) return v; r -= p; } return other; };
const nearLine = (line, p) => { let d = Infinity; for (let i = 1; i < line.length; i++) d = Math.min(d, nearestOnSegment(p.x, p.z, line[i - 1], line[i]).d); return d; };
export const lineLength = (l) => { let s = 0; for (let i = 1; i < l.length; i++) s += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); return s; };

// The longest piece of a street that lies around the front door.
function trim(line, hub) {
  let best = [], cur = [];
  const flush = () => { if (cur.length > 1 && lineLength(cur) > lineLength(best)) best = cur; cur = []; };
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
    for (let q = i === 1 ? 0 : 1; q <= n; q++) {
      const p = [a[0] + ((b[0] - a[0]) * q) / n, a[1] + ((b[1] - a[1]) * q) / n];
      if (Math.hypot(p[0] - hub.x, p[1] - hub.z) < NEAR - 12 && Math.hypot(...p) < FLOOR_R - 5) cur.push(p); else flush();
    }
  }
  flush();
  return best;
}

export function along(line, step, start, fn) {
  let next = start, done = 0, i = 0;
  for (let s = 1; s < line.length; s++) {
    const [a, b] = [line[s - 1], line[s]], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!l) continue;
    const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
    for (; next <= done + l; next += step) fn(a[0] + dx * (next - done), a[1] + dz * (next - done), dx, dz, i++);
    done += l;
  }
}
