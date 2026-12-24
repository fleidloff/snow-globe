// Rebuilds the borders of the countries that have an own word for Christmas: node tools/make-countries.mjs
import { writeFile } from 'node:fs/promises';
import { SCALE, WORDS, pack } from '../src/country.js';

const METRES = { fine: 60, coarse: 600, overseas: 6000 }, DEG = 111200;
const european = ([lat, lon]) => lat > 27 && lon > -35 && lon < 45;
const query = `[out:json][timeout:170];rel["ISO3166-1"~"^(${Object.keys(WORDS).join('|')})$"]["admin_level"="2"]["boundary"="administrative"];out geom;`;
const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'User-Agent': 'country-outline-script/1' }, body: new URLSearchParams({ data: query }) });
if (!res.ok) throw new Error(`HTTP ${res.status}`);

// A border between two countries is one way in both of them.
const ways = new Map();
for (const { tags, members } of (await res.json()).elements) for (const m of members) {
  if (m.type !== 'way' || !/^(outer|inner)?$/.test(m.role)) continue;
  if (!ways.has(m.ref)) ways.set(m.ref, { codes: new Set(), line: m.geometry.map((p) => [p.lat, p.lon]) });
  ways.get(m.ref).codes.add(tags['ISO3166-1']);
}
const missing = Object.keys(WORDS).filter((c) => ![...ways.values()].some((w) => w.codes.has(c)));
if (missing.length) throw new Error(`No border for ${missing}`);

const ends = new Map(), arcs = new Set();
const key = (p) => p.join(), tie = (a) => { for (const p of [a.line[0], a.line.at(-1)]) ends.set(key(p), (ends.get(key(p)) ?? new Set()).add(a)); arcs.add(a); };
for (const { codes, line } of ways.values()) tie({ codes: [...codes].sort().join(' '), line });
// Lines that only follow each other become one line.
for (const [k, set] of ends) {
  const [a, b] = set;
  if (set.size !== 2 || a.codes !== b.codes) continue;
  if (key(a.line.at(-1)) !== k) a.line.reverse();
  if (key(b.line[0]) !== k) b.line.reverse();
  if (key(a.line.at(-1)) !== k || key(b.line[0]) !== k) continue;
  for (const p of b.line.slice(1)) a.line.push(p);
  arcs.delete(b); set.clear(); const far = ends.get(key(a.line.at(-1))); far?.delete(b); far?.add(a);
}

function thin(line, metres) {
  const keep = new Set([0, line.length - 1]), todo = [[0, line.length - 1]];
  while (todo.length) {
    const [i, j] = todo.pop(), [la, lo] = line[i], k = Math.cos((la * Math.PI) / 180), bx = (line[j][1] - lo) * k, by = line[j][0] - la, n = bx * bx + by * by;
    let far = metres / DEG, at = 0;
    for (let q = i + 1; q < j; q++) {
      const x = (line[q][1] - lo) * k, y = line[q][0] - la, t = n ? Math.max(0, Math.min(1, (x * bx + y * by) / n)) : 0, d = Math.hypot(x - t * bx, y - t * by);
      if (d > far) { far = d; at = q; }
    }
    if (at) { keep.add(at); todo.push([i, at], [at, j]); }
  }
  return line.filter((_, i) => keep.has(i));
}

const out = [];
for (const { codes, line } of arcs) {
  const points = thin(line, codes.includes('DE') ? METRES.fine : european(line[0]) ? METRES.coarse : METRES.overseas).map((p) => p.map((v) => Math.round(v * SCALE)));
  if (points.length > 3 || key(points[0]) !== key(points.at(-1))) out.push([codes, pack(points)]);
}
const json = JSON.stringify(out.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1)));
await writeFile(new URL('../places/countries.json', import.meta.url), json);
console.log(out.length, 'lines', json.length, 'bytes');
