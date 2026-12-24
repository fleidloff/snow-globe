// The flat winter map: a Christmas card of the real streets, to choose a house or any point on earth.
import { $ } from './ui.js';
import { t, lang } from './i18n.js';
import { EXTENT, area, inRing, metresPerUnit, project, rng } from './geo.js';
import { TAP_RADIUS, layersOf, loadPlace, tileAt } from './tiles.js';
import { isEmpty } from './plan.js';
import { addressOf, metresPerPixel, panBy, pickHouse, tidyView, tilesIn, toPlace, toScreen, unproject, viewAt, wayTo, zoomAt, zoomFor } from './where.js';

// Metres per pixel up to which a tap can mean one house.
const CLOSE = 2, PAPERS = 60, LINES = 6, WORLD = { z: 0, x: 0, y: 0 };
const INK = { paper: '#f8f5ee', water: '#a9c8da', wood: '#d3e2d2', grass: '#e6eddc', town: '#efe5d8', road: '#ffffff', edge: '#cdbfae', big: '#f3d9a4', bigEdge: '#c79a56', path: '#c9b8a2', rail: '#a79d99', border: '#b5474a', text: '#3a2b25', soft: '#7a675b', sea: '#33627d', shade: '#cfc6c0', wall: '#6f2f27', gold: '#ffc84f' };
const HOUSES = ['#c4574a', '#d78a4c', '#a9443f', '#cf7058'];
const ROADS = { motorway: 3, trunk: 3, primary: 2, secondary: 2, tertiary: 1, minor: 0, service: 0, busway: 0, pedestrian: 0, living_street: 0 }, METRES = [6, 8, 11, 14];
const PLACE = { country: 1, state: 3, province: 3, city: 2, town: 4, village: 5, suburb: 6, hamlet: 7, island: 5, quarter: 7, neighbourhood: 8, isolated_dwelling: 9 };
const label = (p) => String(p[`name:${lang}`] || p[`name_${lang}`] || p['name:latin'] || p.name || '').slice(0, 60);

const add = (path, r, close) => { r.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y))); if (close) path.closePath(); };
const paper = () => ({ water: new Path2D(), wood: new Path2D(), grass: new Path2D(), town: new Path2D(), rivers: new Path2D(), roads: METRES.map(() => new Path2D()), paths: new Path2D(), rail: new Path2D(), borders: new Path2D(), states: new Path2D(), houses: HOUSES.map(() => new Path2D()), firs: [], names: [], streets: [], numbers: [] });
const firsIn = (p, rings, unit) => {
  for (const r of rings) {
    if (p.firs.length > 900 || area(r) <= 0) continue;
    const xs = r.map((q) => q[0]), ys = r.map((q) => q[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, rand = rng(Math.round(x0 * 7 + y0 * 13) >>> 0);
    for (let i = Math.min(260, (w * h) / (24 / unit) ** 2); i > 0; i--) { const x = x0 + rand() * w, y = y0 + rand() * h; if (inRing(x, y, r) && !rings.some((q) => area(q) < 0 && inRing(x, y, q))) p.firs.push([x, y, 0.8 + rand() * 0.6]); }
  }
};
// The longest straight part of a street carries its name.
const straight = (line) => {
  let best = null;
  for (let i = 0; i < line.length - 1; i++) {
    const a = Math.atan2(line[i + 1][1] - line[i][1], line[i + 1][0] - line[i][0]); let j = i + 1;
    while (j < line.length - 1 && Math.abs(Math.sin(Math.atan2(line[j + 1][1] - line[j][1], line[j + 1][0] - line[j][0]) - a)) < 0.2) j++;
    const [p, q] = [line[i], line[j]], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (!best || l > best.l) best = { l, x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2, a: Math.atan2(q[1] - p[1], q[0] - p[0]) };
  }
  return best;
};

function readTile(data, tile) {
  const out = paper(), layers = layersOf(data), n = 2 ** tile.z, unit = metresPerUnit(unproject(0, (tile.y + 0.5) / n).lat, tile.z);
  const each = (name, fn) => { const l = layers[name]; if (l) for (let i = 0; i < l.length; i++) { const f = l.feature(i), k = EXTENT / l.extent; fn(f.properties, f.type, () => f.loadGeometry().map((r) => r.map((p) => [p.x * k, p.y * k]))); } };
  const own = ([x, y]) => x >= 0 && y >= 0 && x < EXTENT && y < EXTENT;
  each('landcover', (p, type, geom) => { if (type !== 3) return; const g = geom(); if (p.class === 'wood') { for (const r of g) add(out.wood, r, true); if (tile.z === 14) firsIn(out, g, unit); } else if (p.class === 'grass' || p.class === 'wetland') for (const r of g) add(out.grass, r, true); });
  each('landuse', (p, type, geom) => { if (type === 3 && ['residential', 'suburb', 'quarter', 'neighbourhood', 'commercial', 'retail', 'industrial'].includes(p.class)) for (const r of geom()) add(out.town, r, true); });
  each('water', (p, type, geom) => { if (type === 3 && p.brunnel !== 'tunnel') for (const r of geom()) add(out.water, r, true); });
  each('waterway', (p, type, geom) => { if (type === 2 && p.brunnel !== 'tunnel') for (const r of geom()) add(out.rivers, r); });
  each('boundary', (p, type, geom) => { if (type === 2 && p.maritime !== 1 && p.admin_level <= 4) for (const r of geom()) add(p.admin_level <= 2 ? out.borders : out.states, r); });
  each('transportation', (p, type, geom) => {
    if (type !== 2 || p.brunnel === 'tunnel') return;
    const rank = p.class === 'path' && p.subclass === 'pedestrian' ? 0 : ROADS[p.class], to = rank !== undefined ? out.roads[rank] : p.class === 'rail' ? out.rail : p.class === 'path' || p.class === 'track' ? out.paths : null;
    if (to) for (const r of geom()) add(to, r);
  });
  each('building', (p, type, geom) => { if (type === 3 && !(p.render_min_height > 1)) { let to; for (const r of geom()) { if (!to || area(r) > 0) to = out.houses[Math.abs(Math.round(r[0][0] * 0.7 + r[0][1] * 1.3)) % HOUSES.length]; add(to, r, true); } } });
  each('transportation_name', (p, type, geom) => { if (type === 2 && p.name) for (const r of geom()) { const s = straight(r); if (s && own([s.x, s.y])) out.streets.push({ ...s, name: String(p.name), rank: ROADS[p.class] ?? 0 }); } });
  each('housenumber', (p, type, geom) => { const q = geom()[0][0]; if (own(q)) out.numbers.push({ x: q[0], y: q[1], name: String(p.housenumber) }); });
  each('place', (p, type, geom) => {
    const q = geom()[0][0], name = label(p), kind = PLACE[p.class];
    // The world tile keeps its names one world too far to the east.
    if (tile.z === 0) q[0] = ((q[0] % EXTENT) + EXTENT) % EXTENT;
    if (name && kind !== undefined && own(q)) out.names.push({ x: q[0], y: q[1], name, kind, cls: p.class, rank: p.rank ?? 20, ...unproject((tile.x + q[0] / EXTENT) / n, (tile.y + q[1] / EXTENT) / n) });
  });
  each('water_name', (p, type, geom) => { const g = geom(), q = type === 2 ? g[0][g[0].length >> 1] : g[0][0], name = label(p); if (name && own(q)) out.names.push({ x: q[0], y: q[1], name, kind: 2.5, cls: 'water', rank: 5 }); });
  return { paper: out, x: tile.x / n, y: tile.y / n, per: 1 / n / EXTENT, unit, z: tile.z };
}

// What the globe already knows, drawn while the map service is silent.
function readData(data) {
  const out = paper(), rings = (l, to) => { for (const r of l) add(to, r, true); }, unit = 1, [x, y] = project(data.lat, data.lon, 0);
  rings(data.water, out.water); rings(data.green.filter((g) => g.kind !== 'wood').map((g) => g.ring), out.grass); const wood = data.green.filter((g) => g.kind === 'wood').map((g) => g.ring); rings(wood, out.wood); firsIn(out, wood, unit);
  for (const s of data.streams) add(out.rivers, s.line);
  for (const r of data.roads) { const rank = r.kind === 'path' && r.sub === 'pedestrian' ? 0 : ROADS[r.kind]; add(rank !== undefined ? out.roads[rank] : r.kind === 'rail' ? out.rail : out.paths, r.line); }
  data.buildings.forEach((b, i) => { if (!(b.min > 1)) rings([b.ring, ...b.holes], out.houses[i % HOUSES.length]); });
  for (const s of data.names) { const l = straight(s.line); if (l) out.streets.push({ ...l, name: s.name, rank: 0 }); }
  for (const h of data.numbers) out.numbers.push({ x: h.at[0], y: h.at[1], name: h.n });
  return { paper: out, x, y, per: 1 / (metresPerUnit(data.lat, 0) * EXTENT), unit, z: 14 };
}

export function makeMap({ done, closed, calm }) {
  const box = $('map'), canvas = $('chart'), g = canvas.getContext('2d'), papers = new Map(), loading = new Map(), failed = new Map();
  let view = viewAt(0, 0, 2), w = 1, h = 1, start = null, moves = false, known = null, choice = null, turn = 0, job = null, due = 0, wantLater = 0, sayLater = 0, glide = null, opener = null, wantedZ = -1, keys = false;
  const isOpen = () => !box.hidden, middle = () => toPlace(view, w, h, w / 2, h / 2), scaleNow = () => metresPerPixel(middle().lat, view.z), close = () => scaleNow() <= CLOSE;
  const keyOf = (q) => `${q.z}/${q.x}/${q.y}`;
  const tell = (text) => { if ($('mapSay').textContent !== text) $('mapSay').textContent = text; };
  const draw = () => { due ||= requestAnimationFrame(paint); };

  function size() {
    if (!isOpen()) return;
    const r = Math.min(2, devicePixelRatio); w = innerWidth; h = innerHeight; canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); view = tidyView(view, w, h); moved(true);
  }

  // Only the tiles of this view are loaded, a few at a time. A zoom loads when it comes to rest.
  function want() {
    if (!isOpen()) return;
    // The small tile of the whole world is always there, so a fast zoom out never ends in white.
    const list = [...tilesIn(view, w, h), WORLD], wanted = new Set(list.map(keyOf)); wantedZ = list[0]?.z;
    for (const [k, c] of loading) if (!wanted.has(k)) { c.abort(); loading.delete(k); }
    for (const q of list) {
      const k = keyOf(q);
      if (loading.size >= LINES) break;
      if (papers.has(k) || loading.has(k) || performance.now() - (failed.get(k) ?? -1e9) < 8000) continue;
      const c = new AbortController(); loading.set(k, c);
      tileAt(q, c.signal).then((d) => readTile(d, q)).then((d) => { if (c.signal.aborted) return; papers.set(k, d); failed.delete(k); }, () => { if (!c.signal.aborted) { failed.set(k, performance.now()); setTimeout(want, 8200); } }).finally(() => { if (loading.get(k) === c) loading.delete(k); if (!c.signal.aborted) { want(); draw(); note(); } });
    }
  }
  function moved(now) {
    draw(); clearTimeout(wantLater);
    const z = Math.max(0, Math.min(14, Math.floor(view.z)));
    if (now || z === wantedZ) want(); else wantLater = setTimeout(want, 160);
    $('mapIn').disabled = false; note();
    if (keys) { clearTimeout(sayLater); sayLater = setTimeout(aim, 280); }
  }

  // A missing tile looks like empty land, so the map says when one is missing in this view.
  function note() { const text = tilesIn(view, w, h).some((q) => failed.has(keyOf(q)) && !papers.has(keyOf(q))) ? t.mapSilent : ''; if ($('mapNote').textContent !== text) $('mapNote').textContent = text; }
  const hint = () => { if (!choice) tell(close() ? t.mapTap : t.mapFar); };
  // With the keyboard, the house below the cross is the choice.
  function aim() {
    if (!isOpen()) return;
    const m = middle();
    if (close()) { pick(m.lat, m.lon); return; }
    clear(); const near = [...visible()].flatMap(([, s]) => s.paper.names).filter((q) => q.lat !== undefined).map((q) => ({ q, d: wayTo(m, q).metres })).sort((a, b) => a.d - b.d)[0];
    tell(near ? t.mapNear(near.q.name) : t.mapFar);
  }
  function clear() { turn++; job?.abort(); choice = null; $('mapOk').disabled = true; $('mapOk').textContent = t.showHouse; draw(); }

  async function pick(lat, lon, found) {
    clear(); const mine = turn; job = new AbortController();
    choice = { lat, lon }; tell(t.searching); draw();
    let data, own = false;
    try { data = await loadPlace(lat, lon, job.signal, TAP_RADIUS); } catch (e) {
      if (mine !== turn || job.signal.aborted) return;
      if (known && wayTo(known, { lat, lon }).metres < 90) { data = shift(known, lat, lon); own = true; } else { clear(); tell(t.mapDown); return; }
    }
    if (mine !== turn) return;
    const house = pickHouse(data, 0, 0, keys ? 0 : Math.min(8, 9 * scaleNow())), [px, py] = project(lat, lon, 0), per = 1 / (metresPerUnit(lat, 0) * EXTENT), at = house ? unproject(px + house.at[0] * per, py + house.at[1] * per) : { lat, lon };
    const a = house && addressOf(data, house), way = start && wayTo(start, at), far = !way ? '' : way.metres >= 1 ? t.way(way.metres, t.sides[way.side]) : t.mapHere;
    choice = { ...at, ring: house && [house.ring, ...house.holes].map((r) => r.map(([x, y]) => [px + x * per, py + y * per])), found, text: a?.text ?? '', ...(own && { data: shift(known, at.lat, at.lon) }) };
    $('mapOk').disabled = false; $('mapOk').textContent = house ? t.showHouse : t.showPoint;
    tell(house ? (a.number ? [t.mapNumber(a.number), a.street].filter(Boolean).join(', ') : [t.mapHouse, far].filter(Boolean).join(', ')) : isEmpty(data) ? t.mapEmpty : [t.mapNoHouse, far].filter(Boolean).join(', ')); draw();
  }
  function shift(d, lat, lon) {
    const m = metresPerUnit(d.lat, 0) * EXTENT, [ax, ay] = project(d.lat, d.lon, 0), [bx, by] = project(lat, lon, 0), p = ([x, y]) => [x - (bx - ax) * m, y - (by - ay) * m], ring = (l) => ({ ...l, ring: l.ring.map(p) }), line = (l) => ({ ...l, line: l.line.map(p) }), at = (l) => ({ ...l, at: p(l.at) });
    return { ...d, lat, lon, buildings: d.buildings.map((b) => ({ ...ring(b), holes: b.holes.map((r) => r.map(p)) })), roads: d.roads.map(line), names: d.names.map(line), streams: d.streams.map(line), squares: d.squares.map(ring), green: d.green.map(ring), water: d.water.map((r) => r.map(p)), poi: d.poi.map(at), numbers: d.numbers.map(at) };
  }

  // Which drawings show a tile: itself, or a rougher one from before, or finer ones.
  function visible() {
    const out = new Map();
    for (const q of tilesIn(view, w, h)) {
      const k = `${q.z}/${q.x}/${q.y}`, turnOver = Math.floor(q.wx / 2 ** q.z), full = papers.get(k);
      const put = (s, key) => out.set(`${key}@${turnOver}@${q.wx}@${q.y}`, { ...s, x: s.x + turnOver, clip: [q.wx / 2 ** q.z, q.y / 2 ** q.z, 1 / 2 ** q.z], key });
      if (full) { papers.delete(k); papers.set(k, full); put(full, k); continue; }
      for (let up = 1; up <= Math.min(q.z, 6); up++) { const kk = `${q.z - up}/${q.x >> up}/${q.y >> up}`, s = papers.get(kk); if (s) { put(s, kk); break; } }
      if (q.z >= 13 && known) out.set('known' + turnOver, { ...knownPaper, x: knownPaper.x + turnOver, key: 'known' });
      for (const [kk, s] of papers) if (s.z > q.z && s.z < q.z + 3 && Math.floor(s.x * 2 ** q.z + 1e-9) === q.x && Math.floor(s.y * 2 ** q.z + 1e-9) === q.y) put(s, kk);
    }
    for (const [k] of papers) { if (papers.size <= PAPERS) break; if (k === '0/0/0') continue; if (![...out.values()].some((s) => s.key === k)) papers.delete(k); else break; }
    return out;
  }
  let knownPaper = null;

  function paint(now) {
    due = 0;
    if (!isOpen()) return;
    if (glide) { const k = Math.min(1, (now - glide.t) / glide.ms), e = k * k * (3 - 2 * k); view = tidyView(glide.at(e), w, h); if (k >= 1) { glide = null; moved(true); if (!choice) hint(); } else draw(); }
    const r = canvas.width / w, s = 512 * 2 ** view.z, mpp = scaleNow(), list = [...visible().values()], z = view.z;
    g.setTransform(r, 0, 0, r, 0, 0); g.fillStyle = INK.paper; g.fillRect(0, 0, w, h); g.lineJoin = g.lineCap = 'round';
    const sx = (x) => w / 2 + (x - view.x) * s, sy = (y) => h / 2 + (y - view.y) * s;
    const inTile = (q, fn) => {
      g.save(); g.setTransform(r, 0, 0, r, 0, 0);
      if (q.clip) { const [x, y, d] = q.clip, a = Math.floor(sx(x) * r) / r, b = Math.floor(sy(y) * r) / r; g.beginPath(); g.rect(a, b, Math.ceil((sx(x + d) - a) * r) / r, Math.ceil((sy(y + d) - b) * r) / r); g.clip(); }
      const k = s * q.per; g.translate(sx(q.x), sy(q.y)); g.scale(k, k); fn(1 / k, q.paper); g.restore();
    };
    const all = (fn) => { for (const q of list) inTile(q, fn); };
    const line = (path, px, color, dash, width) => { g.strokeStyle = color; g.lineWidth = width * px; g.setLineDash(dash.map((d) => d * px)); g.stroke(path); };
    all((px, p) => {
      g.fillStyle = INK.town; g.fill(p.town); g.fillStyle = INK.grass; g.fill(p.grass); g.fillStyle = INK.wood; g.fill(p.wood);
      line(p.rivers, px, INK.water, [], Math.min(5, Math.max(0.8, 2.6 / mpp))); g.fillStyle = INK.water; g.fill(p.water); if (z > 8) line(p.water, px, '#86adc4', [], 0.9);
      if (z > 4.5) line(p.states, px, '#d9a5a0', [2, 4], 1); line(p.borders, px, INK.border, [7, 4], 1.3);
      if (mpp < 6) line(p.paths, px, INK.path, [3, 4], 1.2); if (z > 9) { line(p.rail, px, INK.rail, [], 2.4); line(p.rail, px, INK.paper, [5, 5], 1.1); }
    });
    const wide = METRES.map((m, i) => Math.max(z > 13 ? [1.6, 2.4, 3, 3.6][i] : [0.5, 0.8, 1.2, 1.7][i] + Math.max(0, z - 8) * 0.12, m / mpp));
    all((px, p) => METRES.forEach((_, i) => line(p.roads[i], px, i > 1 ? INK.bigEdge : INK.edge, [], wide[i] + (z > 11 ? 1.8 : 0.6))));
    all((px, p) => METRES.forEach((_, i) => line(p.roads[i], px, i > 1 ? INK.big : INK.road, [], wide[i])));
    if (mpp < 7) all((px, p) => {
      g.save(); g.translate(1.6 * px, 2 * px); g.fillStyle = INK.shade; for (const b of p.houses) g.fill(b, 'evenodd'); g.restore();
      p.houses.forEach((b, i) => { g.fillStyle = HOUSES[i]; g.fill(b, 'evenodd'); if (mpp < 2.2) line(b, px, INK.wall, [], 0.9); });
    });
    if (mpp < 3) for (const q of list) { const k = s * q.per, u = 9 / mpp; for (const [x, y, m] of q.paper.firs) fir(sx(q.x) + x * k, sy(q.y) + y * k, Math.max(5, u * m), '#7fa389', '#dfeadf'); }
    if (choice) drawChoice(sx, sy);
    if (start) { const [x, y] = toScreen(view, w, h, start.lat, start.lon); lit(x, y); }
    names(list, sx, sy, s, mpp);
    if (keys) { g.strokeStyle = '#8f1f24'; g.lineWidth = 2; g.beginPath(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(w / 2 + a * 6, h / 2 + b * 6); g.lineTo(w / 2 + a * 20, h / 2 + b * 20); } g.stroke(); }
  }
  function fir(x, y, m, color, snow) {
    if (x < -20 || y < -20 || x > w + 20 || y > h + 20) return;
    g.fillStyle = color; g.beginPath(); g.moveTo(x, y - m); g.lineTo(x + m * 0.5, y + m * 0.35); g.lineTo(x - m * 0.5, y + m * 0.35); g.fill();
    g.fillStyle = snow; g.beginPath(); g.moveTo(x, y - m); g.lineTo(x + m * 0.2, y - m * 0.46); g.lineTo(x - m * 0.2, y - m * 0.46); g.fill();
  }
  const star = (x, y, m) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5 - Math.PI / 2, q = i % 2 ? m * 0.45 : m; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); g.fill(); };
  function lit(x, y) {
    const glow = g.createRadialGradient(x, y - 8, 2, x, y - 8, 34); glow.addColorStop(0, 'rgba(255,196,80,.75)'); glow.addColorStop(1, 'rgba(255,196,80,0)'); g.fillStyle = glow; g.fillRect(x - 40, y - 48, 80, 80);
    g.lineWidth = 3; g.strokeStyle = '#fff'; g.fillStyle = '#23573a'; g.beginPath(); for (const [i, a, b] of [[0, 9, 0], [1, 12, 9], [2, 15, 18]]) { g.moveTo(x, y - 27 + b * 0.75); g.lineTo(x + a * 0.8, y - 13 + b * 0.8); g.lineTo(x - a * 0.8, y - 13 + b * 0.8); g.closePath(); } g.stroke(); g.fill();
    for (const [a, b, c] of [[-3, -12, '#ffd15c'], [4, -7, '#ff6d5c'], [-6, -2, '#ffd15c'], [2, 0, '#fff0b0'], [8, -1, '#ffd15c']]) { g.fillStyle = c; g.beginPath(); g.arc(x + a, y + b, 1.7, 0, 7); g.fill(); }
    g.fillStyle = INK.gold; star(x, y - 28, 6);
  }
  function drawChoice(sx, sy) {
    const [cx, cy] = toScreen(view, w, h, choice.lat, choice.lon), off = Math.round(view.x - project(choice.lat, choice.lon, 0)[0]);
    if (choice.ring) { g.beginPath(); for (const ring of choice.ring) { ring.forEach(([x, y], i) => (i ? g.lineTo(sx(x + off), sy(y)) : g.moveTo(sx(x + off), sy(y)))); g.closePath(); } g.save(); g.shadowColor = 'rgba(255,176,40,.95)'; g.shadowBlur = 26; g.fillStyle = INK.gold; g.fill('evenodd'); g.fill('evenodd'); g.restore(); g.strokeStyle = '#8f1f24'; g.lineWidth = 2.4; g.stroke(); }
    g.fillStyle = '#8f1f24'; g.beginPath(); g.moveTo(cx, cy); g.quadraticCurveTo(cx - 13, cy - 16, cx - 13, cy - 25); g.arc(cx, cy - 25, 13, Math.PI, 0); g.quadraticCurveTo(cx + 13, cy - 16, cx, cy); g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.stroke(); g.fill(); g.fillStyle = INK.gold; star(cx, cy - 25, 8);
  }

  function names(list, sx, sy, s, mpp) {
    const taken = [], free = (x, y, a, b) => { if (taken.some((q) => x - a < q[2] && x + a > q[0] && y - b < q[3] && y + b > q[1])) return false; taken.push([x - a, y - b, x + a, y + b]); return true; };
    if (start) { const [x, y] = toScreen(view, w, h, start.lat, start.lon); free(x, y - 10, 16, 24); }
    if (choice) { const [x, y] = toScreen(view, w, h, choice.lat, choice.lon); free(x, y - 20, 15, 20); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const write = (text, x, y, color, halo = 4) => { g.lineWidth = halo; g.strokeStyle = 'rgba(248,245,238,.92)'; g.strokeText(text, x, y); g.fillStyle = color; g.fillText(text, x, y); };
    const at = (q, o) => [sx(q.x) + o.x * s * q.per, sy(q.y) + o.y * s * q.per], seen = [], z = view.z;
    const most = z < 3 ? 2 : z < 5 ? 2.6 : z < 7 ? 3 : z < 10 ? 4 : z < 12 ? 5 : z < 14.5 ? 7 : 9;
    const spots = list.flatMap((q) => q.paper.names.map((o) => ({ o, p: at(q, o) }))).filter(({ o, p }) => o.kind <= most && !(z >= 5.5 && o.kind < 2 && o.cls !== 'water') && !(z > 13.5 && o.kind === 2) && p[0] > -60 && p[0] < w + 60 && p[1] > 0 && p[1] < h).sort((a, b) => a.o.kind - b.o.kind || a.o.rank - b.o.rank);
    let n = 0;
    for (const { o, p } of spots) {
      if (n > (w < 600 ? 26 : 60)) break;
      const water = o.cls === 'water', px = water ? 16 : [20, 18, 18, 14, 16, 15, 15, 14, 13, 13][o.kind], text = o.kind < 2 ? o.name.toUpperCase() : o.name;
      g.font = `${water ? 'italic 500' : '600'} ${px}px "EB Garamond", Georgia, serif`; const l = g.measureText(text).width / 2;
      if (seen.some((q) => q[0] === text && Math.hypot(q[1] - p[0], q[2] - p[1]) < 220) || !free(...p, l + 6, px * 0.62)) continue;
      seen.push([text, ...p]); n++; write(text, ...p, water ? INK.sea : o.kind < 2 || o.kind === 3 ? '#8f1f24' : INK.text);
    }
    if (mpp < 4.5) {
      g.font = '600 15px "EB Garamond", Georgia, serif';
      const streets = list.flatMap((q) => q.paper.streets.map((o) => ({ o, p: at(q, o), l: o.l * s * q.per }))).filter(({ p }) => p[0] > 0 && p[0] < w && p[1] > 0 && p[1] < h).sort((a, b) => b.o.rank - a.o.rank || b.l - a.l);
      for (const { o, p, l } of streets) {
        const half = g.measureText(o.name).width / 2, c = Math.abs(Math.cos(o.a)), d = Math.abs(Math.sin(o.a));
        if (half * 2 > l * 1.25 || seen.some((q) => q[0] === o.name && Math.hypot(q[1] - p[0], q[2] - p[1]) < 260) || !free(...p, half * c + 8 * d + 3, half * d + 8 * c + 2)) continue;
        seen.push([o.name, ...p]); g.save(); g.translate(...p); g.rotate(Math.cos(o.a) < 0 ? o.a + Math.PI : o.a); write(o.name, 0, 0, INK.text); g.restore();
      }
    }
    if (mpp < 0.85) { g.font = '600 13px "EB Garamond", Georgia, serif'; for (const q of list) for (const o of q.paper.numbers) { const p = at(q, o); if (p[0] < 0 || p[1] < 0 || p[0] > w || p[1] > h || !free(...p, g.measureText(o.name).width / 2 + 1, 7)) continue; write(o.name, ...p, '#2b1512', 3); } }
  }

  const fly = (to, ms = 420) => { const from = view; if (calm()) { view = tidyView(to, w, h); moved(true); hint(); return; } glide = { t: performance.now(), ms, at: (e) => ({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, z: from.z + (to.z - from.z) * e }) }; draw(); };
  // The buttons zoom to the choice while it is in the picture.
  const zoomStep = (dz) => {
    const p = choice && toScreen(view, w, h, choice.lat, choice.lon), [px, py] = p && p[0] > 0 && p[0] < w && p[1] > 0 && p[1] < h ? p : [w / 2, h / 2];
    const from = glide ? glide.at(1) : view; fly(zoomAt(from, w, h, px, py, dz), 260); if (!keys && !choice) hint(); };
  // Far out a tap is only a direction: the map goes closer first.
  function tap(px, py) {
    glide = null; const p = toPlace(view, w, h, px, py);
    if (close()) { pick(p.lat, p.lon); return; }
    const [x, y] = project(p.lat, p.lon, 0), z = Math.min(view.z + 3.2, zoomFor(p.lat, 600, Math.min(w, h))); clear();
    fly({ x: x - Math.round(x - view.x), y, z }, 700); tell(z >= zoomFor(p.lat, CLOSE, 1) ? t.mapTap : t.mapFar);
  }

  const held = new Map(); let pinch = null, way = 0;
  canvas.addEventListener('pointerdown', (e) => { if (e.button || e.ctrlKey) return; try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } if (!held.size) way = 0; else way = 99; held.set(e.pointerId, e); pinch = null; glide = null; keys = false; draw(); });
  canvas.addEventListener('pointermove', (e) => {
    const o = held.get(e.pointerId);
    if (!o) return;
    held.set(e.pointerId, e); way += Math.hypot(e.clientX - o.clientX, e.clientY - o.clientY);
    if (held.size === 1) { if (way > 6) { view = panBy(view, w, h, e.clientX - o.clientX, e.clientY - o.clientY); moved(); } } else if (held.size === 2) {
      const [a, b] = [...held.values()], next = { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2, d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) };
      if (pinch) { view = zoomAt(panBy(view, w, h, next.x - pinch.x, next.y - pinch.y), w, h, next.x, next.y, Math.log2(next.d / Math.max(1, pinch.d))); moved(); if (!choice) hint(); } pinch = next;
    }
  });
  canvas.addEventListener('pointerup', (e) => { if (held.has(e.pointerId) && held.size === 1 && way <= 6) tap(e.clientX, e.clientY); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(n, (e) => { held.delete(e.pointerId); pinch = null; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); glide = null; view = zoomAt(view, w, h, e.clientX, e.clientY, -Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode ? 30 : 1))) * (e.ctrlKey ? 0.012 : 0.0035)); moved(); if (!choice) hint(); }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const d = e.shiftKey ? 220 : 60, pan = { ArrowLeft: [d, 0], ArrowRight: [-d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] }[e.key];
    if (!pan && !['+', '=', '-', 'Enter', ' '].includes(e.key)) return;
    e.preventDefault(); const first = !keys; keys = true;
    if (pan) { glide = null; clear(); view = panBy(view, w, h, ...pan); moved(); } else if (e.key === 'Enter' || e.key === ' ') { if (!close()) tap(w / 2, h / 2); else if (first || !choice) aim(); else confirm(); } else zoomStep(e.key === '-' ? -1 : 1);
  });
  canvas.addEventListener('focus', () => { if (canvas.matches(':focus-visible')) { keys = true; draw(); } });
  canvas.addEventListener('blur', () => { keys = false; draw(); });
  $('mapIn').addEventListener('click', () => zoomStep(1)); $('mapOut').addEventListener('click', () => zoomStep(-1));
  $('mapOk').addEventListener('click', () => confirm()); $('mapNo').addEventListener('click', () => shut());
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen() && !e.defaultPrevented) { e.preventDefault(); shut(); } });
  addEventListener('resize', size);

  function confirm() {
    if (!choice || $('mapOk').disabled) return;
    const { lat, lon, data, text, found } = choice;
    shut(); done({ lat, lon, data, street: found?.street ?? (text || undefined), city: found?.city }, moves);
  }

  const others = ['view', 'tools', 'music', 'hint'];
  function shut() {
    if (!isOpen()) return;
    box.hidden = true; document.body.classList.remove('mapping'); for (const id of others) $(id).inert = false;
    clear(); glide = null; clearTimeout(wantLater); clearTimeout(sayLater); for (const c of loading.values()) c.abort(); loading.clear(); held.clear(); keys = false;
    opener?.focus({ preventScroll: true }); closed();
  }
  // place: the globe of now. wide: opened from the address field, to travel. Otherwise the globe moves to the right house, and its text goes along.
  function open(place, data, { wide, from }) {
    opener = from; start = place && { lat: place.lat, lon: place.lon }; moves = !wide && !!place; known = data ?? null; knownPaper = known && readData(known); failed.clear();
    box.hidden = false; document.body.classList.add('mapping'); for (const id of others) $(id).inert = true;
    w = innerWidth; h = innerHeight; const at = place ?? { lat: 50, lon: 10 }; view = viewAt(at.lat, at.lon, place ? zoomFor(at.lat, wide ? 4000 : 600, Math.min(w, h)) : 3); wantedZ = -1; clear(); size(); hint();
    canvas.focus({ preventScroll: true });
  }
  // A found address: the map goes there, and its house is the choice.
  function goTo(p) { moves = false; glide = null; view = viewAt(p.lat, p.lon, zoomFor(p.lat, 600, Math.min(w, h))); moved(true); canvas.focus({ preventScroll: true }); pick(p.lat, p.lon, p); }
  return { open, shut, goTo, isOpen, state: () => ({ view, choice, papers: papers.size, loading: loading.size, mpp: scaleNow() }) };
}
