import { PbfReader } from '../vendor/pbf/index.js';
import { VectorTile } from '../vendor/vector-tile/index.js';
import { townOf, unproject } from './where.js';
import { MAJOR, landmarkOf } from './landmarks.js';
import { cleanText } from './hash.js';
import { EXTENT, area, clipLineRect, clipRect, inRing, metresPerUnit, nearestOnSegment, project, stitch, tilesFor } from './geo.js';

const TILEJSON = 'https://tiles.openfreemap.org/planet';
const DATA_RADIUS = 320, SIGN_RADIUS = 1500;
const GROUNDS = new Set(['pitch', 'track', 'playground', 'school', 'kindergarten', 'cemetery', 'stadium', 'railway']);
// The map asks only for the houses around a tap.
export const TAP_RADIUS = 110;

export class ServiceError extends Error {}

export function limited(signal, ms) {
  const c = new AbortController(), stop = () => c.abort(signal.reason);
  if (signal?.aborted) stop();
  signal?.addEventListener('abort', stop, { once: true });
  setTimeout(() => c.abort(new Error('timeout')), ms);
  return c.signal;
}

export async function get(url, signal, kind) {
  let res, body;
  try {
    res = await fetch(url, { signal: limited(signal, 15000), referrerPolicy: 'no-referrer' });
    if (res.ok) body = res.status === 204 ? new ArrayBuffer(0) : await res[kind]();
  } catch (e) {
    if (signal?.aborted) throw signal.reason;
    throw new ServiceError(e.message);
  }
  if (!res.ok) throw new ServiceError(`HTTP ${res.status}`);
  return body;
}

let source;
const kept = new Map(), ROOM = 24e6;
let weight = 0;
// The bytes of a tile. The last ones stay in memory, so the map and the globe load nothing twice.
export async function tileAt({ z, x, y }, signal) {
  const key = `${z}/${x}/${y}`;
  let data = kept.get(key);
  if (data) kept.delete(key);
  else {
    const { url } = await tileSource(signal);
    data = new Uint8Array(await get(url.replace('{z}', z).replace('{x}', x).replace('{y}', y), signal, 'arrayBuffer'));
    try { layersOf(data); } catch { throw new ServiceError('unreadable tile'); }
    if (kept.has(key)) return data;
    weight += data.length;
  }
  kept.set(key, data);
  for (const [k, d] of kept) { if (weight < ROOM || k === key) break; kept.delete(k); weight -= d.length; }
  return data;
}
export const layersOf = (data) => (data.length ? new VectorTile(new PbfReader(data)).layers : {});

async function tileSource(signal) {
  if (source) return source;
  const json = await get(TILEJSON, signal, 'json');
  const url = json.tiles?.[0];
  if (typeof url !== 'string' || !url.startsWith('https://')) throw new ServiceError('no tile address');
  return (source = { url, zoom: Math.min(14, json.maxzoom ?? 14) });
}

export async function loadPlace(lat, lon, signal, radius = DATA_RADIUS) {
  const { zoom } = await tileSource(signal);
  const wanted = tilesFor(lat, lon, radius, zoom);
  const tiles = await Promise.all(wanted.map(async (t) => ({ ...t, data: await tileAt(t, signal) })));
  return decode(tiles, lat, lon, zoom, radius);
}

// Tiles are small in the far north and south, so fewer of a rougher map cover the same ground.
export function townTiles(lat, lon) { for (let z = 11; ; z--) { const list = tilesFor(lat, lon, 5000, z); if (list.length <= 9 || !z) return list; } }

// The name of the town at a point, or nothing if that is not clear or not known now.
export async function nearTown(lat, lon, signal) {
  try {
    const labels = [];
    await Promise.all(townTiles(lat, lon).map(async (t) => {
      const layer = layersOf(await tileAt(t, signal)).place;
      for (let i = 0; i < (layer?.length ?? 0); i++) {
        const f = layer.feature(i), [[p]] = f.loadGeometry(), n = 2 ** t.z;
        labels.push({ name: String(f.properties.name ?? ''), kind: f.properties.class, ...unproject((t.x + p.x / layer.extent) / n, (t.y + p.y / layer.extent) / n) });
      }
    }));
    return townOf(labels, { lat, lon });
  } catch (e) { if (signal?.aborted) throw signal.reason; return ''; }
}

// The names of the map are foreign text: they get the same limits as the text of a link. tunnels are lines too.
// The names of tunnels stay out, because the map gives them without this fact: such a line lies on a tunnel and on no open road.
export function tidy(data, tunnels = []) {
  const near = (lines, [x, z]) => lines.some((l) => l.some((p, i) => i && nearestOnSegment(x, z, l[i - 1], p).d < 3)), roads = data.roads.map((r) => r.line);
  const deep = ({ line }) => { const all = line.flatMap((p, i) => (i ? [0.25, 0.5, 0.75].map((t) => [line[i - 1][0] + (p[0] - line[i - 1][0]) * t, line[i - 1][1] + (p[1] - line[i - 1][1]) * t]) : [])); return all.filter((p) => near(tunnels, p) && !near(roads, p)).length * 2 > all.length; };
  // A house number can be a long list, so only the parts are measured later.
  const named = (list) => list.map((o) => (o.name === undefined ? o : { ...o, name: cleanText(o.name, LONGEST) }));
  return { ...data, names: named(data.names).filter((o) => o.name && !(tunnels.length && deep(o))), streams: named(data.streams), poi: named(data.poi), beyond: named(data.beyond ?? []), numbers: data.numbers.map((o) => ({ ...o, n: cleanText(o.n, 400) })) };
}
const LONGEST = 60;

// Result: metres around the centre, x to the east, second coordinate to the south.
function decode(tiles, lat, lon, zoom, radius) {
  const [cx, cy] = project(lat, lon, zoom);
  const ox = Math.floor(cx), oy = Math.floor(cy);
  const m = metresPerUnit(lat, zoom);
  const px = (cx - ox) * EXTENT, py = (cy - oy) * EXTENT;
  const local = ([x, y]) => [Math.round((x - px) * m * 100) / 100, Math.round((y - py) * m * 100) / 100];
  const R = radius / m;
  const near = (r) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of r) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return x1 > px - R && x0 < px + R && y1 > py - R && y0 < py + R;
  };
  const seamsX = [...new Set(tiles.flatMap((t) => [(t.wx - ox) * EXTENT, (t.wx - ox + 1) * EXTENT]))];
  const seamsY = [...new Set(tiles.flatMap((t) => [(t.y - oy) * EXTENT, (t.y - oy + 1) * EXTENT]))];
  const out = { v: 2, lat, lon, buildings: [], roads: [], squares: [], water: [], streams: [], green: [], land: [], poi: [], beyond: [], numbers: [], names: [] };
  const groups = new Map(), tunnels = [];

  for (const t of tiles) {
    const layers = layersOf(t.data);
    const x0 = (t.wx - ox) * EXTENT, y0 = (t.y - oy) * EXTENT, x1 = x0 + EXTENT, y1 = y0 + EXTENT;
    const each = (name, fn) => {
      const layer = layers[name];
      if (!layer) return;
      const k = EXTENT / layer.extent;
      for (let i = 0; i < layer.length; i++) {
        const f = layer.feature(i);
        fn(f.properties, f.type, () => f.loadGeometry().map((r) => r.map((p) => [p.x * k + x0, p.y * k + y0])));
      }
    };
    const open = (r) => (r.length > 1 && r[0][0] === r.at(-1)[0] && r[0][1] === r.at(-1)[1] ? r.slice(0, -1) : r);
    const polys = (geom) => {
      const res = [];
      for (const raw of geom()) {
        if (!near(raw)) continue;
        const r = clipRect(open(raw), x0, y0, x1, y1);
        if (r.length) res.push(r);
      }
      return res;
    };
    const lines = (geom) => geom().filter(near).flatMap((r) => clipLineRect(r, x0, y0, x1, y1)).filter(near);
    const box = [[px - R, py - R], [px + R, py - R], [px + R, py + R], [px - R, py + R]];
    const cropped = (geom) => polys(geom).map((r) => clipRect(r, box[0][0], box[0][1], box[2][0], box[2][1])).filter((r) => r.length).map((r) => r.map(local));
    const point = (geom, fn, reach = R) => {
      for (const [p] of geom()) if (p[0] >= x0 && p[0] < x1 && p[1] >= y0 && p[1] < y1 && Math.hypot(p[0] - px, p[1] - py) < reach) fn(local(p));
    };

    each('building', (p, type, geom) => {
      if (type !== 3 || p.hide_3d) return;
      const key = [p.render_height ?? '', p.render_min_height ?? '', p.colour ?? ''].join('|');
      if (!groups.has(key)) groups.set(key, { p, rings: [] });
      groups.get(key).rings.push(...polys(geom));
    });
    each('transportation', (p, type, geom) => {
      if (p.brunnel === 'tunnel' && type === 2) for (const l of lines(geom)) tunnels.push(l.map(local));
      if (p.brunnel === 'tunnel' || p.indoor) return;
      if (type === 3) out.squares.push(...cropped(geom).map((ring) => ({ kind: p.subclass || p.class, ring })));
      else if (type === 2) for (const l of lines(geom)) out.roads.push({ kind: p.class, sub: p.subclass || p.service || '', bridge: p.brunnel === 'bridge', line: l.map(local) });
    });
    each('transportation_name', (p, type, geom) => {
      // A ferry line or a cable car has a name too, but nobody lives there.
      if (type === 2 && p.name && !/^(ferry|aerialway)$/.test(p.class)) for (const l of lines(geom)) out.names.push({ name: p.name, kind: p.class, line: l.map(local) });
    });
    each('water', (p, type, geom) => { if (type === 3 && p.brunnel !== 'tunnel') out.water.push(...cropped(geom)); });
    each('waterway', (p, type, geom) => {
      if (type === 2 && p.brunnel !== 'tunnel') for (const l of lines(geom)) out.streams.push({ kind: p.class, ...(p.name && { name: p.name }), line: l.map(local) });
    });
    each('landcover', (p, type, geom) => { if (type === 3) out.green.push(...cropped(geom).map((ring) => ({ kind: p.class, sub: p.subclass || '', ring }))); });
    each('landuse', (p, type, geom) => { if (type === 3 && GROUNDS.has(p.class)) out.land.push(...cropped(geom).map((ring) => ({ kind: p.class, ring }))); });
    each('poi', (p, type, geom) => {
      const o = { kind: p.class, sub: p.subclass || '', name: p.name || '' };
      point(geom, (at) => out.poi.push({ ...o, at }));
      // Named landmarks outside the globe, for the signpost. A nearer one can lie in a tile that is not loaded.
      if (o.name && MAJOR.has(landmarkOf(o))) point(geom, (at) => { if (Math.hypot(...at) >= radius) out.beyond.push({ ...o, at }); }, SIGN_RADIUS / m);
    });
    each('housenumber', (p, type, geom) => point(geom, (at) => out.numbers.push({ n: p.housenumber, at })));
  }

  for (const { p, rings } of groups.values()) {
    const joined = stitch(rings, seamsX, seamsY).filter(near).map((r) => r.map(local));
    const outer = joined.filter((r) => area(r) > 0).map((ring) => ({
      ring, holes: [], h: p.render_height ?? null, min: p.render_min_height || 0, colour: p.colour || '',
    }));
    for (const h of joined) if (area(h) < 0) outer.filter((b) => inRing(...h[0], b.ring)).sort((a, b) => area(a.ring) - area(b.ring))[0]?.holes.push(h);
    out.buildings.push(...outer);
  }
  const key = (b) => b.ring[0].join() + b.ring.length;
  out.buildings.sort((a, b) => (key(a) < key(b) ? -1 : 1));
  return tidy(out, tunnels);
}
