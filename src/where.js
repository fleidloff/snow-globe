// Pure helpers for "which place is meant": typed coordinates, the view of the map, and the house at a point.
import { area, centroid, distToRing, inRing, nearestOnSegment, project } from './geo.js';
import { hiddenTwins, houseAt } from './plan.js';

const WORLD = 40075016.68, TILE = 512, RAD = Math.PI / 180;
export const MAX_ZOOM = 18.6;
// A link holds no place beyond this latitude, so the map ends there too.
const MAX_LAT = 85, TOP = project(MAX_LAT, 0, 0)[1], inWorld = (y) => Math.max(TOP, Math.min(1 - TOP, y));

// "52.51628, 13.37770", "(52,5 13,4)", "52.5° N, 13.4° E", 52°30'58.6"N 13°22'39.7"E, N 52° 30.976 E 13° 22.662.
// Gives null for any other text, and 'range' for coordinates that are not on the map.
export function readPoint(text) {
  const plain = String(text).trim().toUpperCase().replace(/[−–]/g, '-').replace(/º/g, '°').replace(/^[([]\s*(.*?)\s*[)\]]$/, '$1')
    .replace(/(?<![\d.,])(\d{1,3})\s*°\s*(\d{1,2}(?:[.,]\d+)?)(?:\s*['′’]\s*(?:(\d{1,2}(?:[.,]\d+)?)\s*(?:["″”]|''))?|(?![\d.,]|\s*°))/g, (_, ...p) => {
      const [d, m, s] = p.slice(0, 3).map((v) => Number((v ?? '0').replace(',', '.')));
      return `${m < 60 && s < 60 ? (d + m / 60 + s / 3600).toFixed(7) : 999}°`;
    });
  // The letter stands before both numbers or behind both.
  const read = (before, behind) => { const one = String.raw`(${before})\s*([+-]?\d{1,3}(?:[.,]\d+)?)\s*(°)?\s*(${behind})`; return new RegExp(String.raw`^${one}(?:\s*[,;]\s+|\s*;\s*|\s+|(?<=[°NSEWO]),|(?<=\.\d+),(?=\s*[+-]?\d+\.))${one}$`).exec(plain); };
  const m = read('', '[NSEWO]?') ?? read('[NSEWO]', '');
  if (!m) return null;
  const side = [m[1] || m[4], m[5] || m[8]].map((s) => s.replace('O', 'E')), raw = [m[2], m[6]], marked = side[0] || side[1] || m[3] || m[7];
  if (!side[0] !== !side[1]) return null;
  if (!marked && !raw.every((v) => /[.,]\d/.test(v))) return null;
  let v = raw.map((x) => Number(x.replace(',', '.')));
  if (side[0]) {
    if (/[NS]/.test(side[0]) === /[NS]/.test(side[1])) return null;
    if (v.some((x) => x < 0)) return 'range';
    v = v.map((x, i) => (/[SW]/.test(side[i]) ? -x : x));
    if (/[EW]/.test(side[0])) v.reverse();
  }
  return Math.abs(v[0]) <= MAX_LAT && Math.abs(v[1]) <= 180 ? { lat: v[0] + 0, lon: v[1] + 0 } : 'range';
}

// A position inside other text: a map link, "geo:…", "lat … lon …", or words around it. Gives the same as readPoint.
export function findPoint(text) {
  let plain = String(text); try { plain = decodeURIComponent(plain); } catch { /* not an encoded text */ }
  plain = plain.replace(/[−–]/g, '-');
  const whole = readPoint(plain);
  if (whole) return whole;
  const N = String.raw`([+-]?\d{1,3}(?:[.,]\d+)?)`, find = (a, b) => new RegExp(a + N + b + N, 'iu').exec(plain)?.slice(1), point = ([lat, lon]) => readPoint([lat, lon].map((v) => (/[.,]/.test(v) ? v.replace(',', '.') : `${v}.0`)).join(', '));
  // The pin of a map link comes before the middle of its map.
  const lat = String.raw`(?<!\p{L})(?:m?lat|latitude|breite|breitengrad)`, lon = String.raw`(?<!\p{L})(?:m?lon|lng|long|longitude|länge|längengrad)`, gap = String.raw`[^\p{L}\d+-]*`;
  const pin = find('!3d', '!4d') ?? find(lat + gap, String.raw`[^\p{L}\d]*` + lon + gap), turned = pin ? null : find(lon + gap, String.raw`[^\p{L}\d]*` + lat + gap);
  if (pin || turned) return point(pin ?? turned.reverse());
  plain = lettered(plain);
  // Degrees, minutes and seconds without their signs, with a letter behind or before each group: "52 30 58 N 13 22 39 E".
  const parts = String.raw`(\d{1,3})[\s°:-]+(\d{1,2}(?:[.,]\d+)?)(?:[\s'′’:-]+(\d{1,2}(?:[.,]\d+)?))?["″”'′’]*`, side = String.raw`(?<!\p{L})([NSEWO])(?!\p{L})`;
  for (const [form, at] of [[String.raw`(?<![\d.,])${parts}\s*${side}`, 4], [String.raw`${side}\s*${parts}(?![\d.,])`, 1]]) {
    const groups = [...plain.matchAll(new RegExp(form, 'giu'))].slice(0, 2).map((m) => { const [d, a, b] = m.slice(1).filter((_, k) => k !== at - 1); return `${d}°${a}'${b ? `${b}"` : ''}${m[at]}`; });
    const p = groups.length === 2 && readPoint(groups.join(' ')); if (p) return p;
  }
  // Between other words two numbers count only with decimals or degree signs: "300 S 50 E" and "5, 2º B" are addresses.
  for (const run of plain.match(/(?:[\d\s.,;:+\-−–°º'′’"″”()]|(?<!\p{L})[NSEWO](?!\p{L}))+/giu) ?? []) {
    if (Math.max(...[/\d[.,]\d/g, /\d\s*°|\d°/g].map((r) => run.match(r)?.length ?? 0)) < 2) continue;
    const p = readPoint(run.replace(/^[\s,;:.]+|[\s,;:.]+$/g, '')); if (p) return p;
  }
  // Two numbers with decimals, whatever stands between them. A letter, or x before the first, says which is which.
  const two = decimals(plain).slice(0, 2);
  if (two.length < 2) return null;
  const before = two.map((m) => plain.slice(0, m.index)), after = two.map((m) => plain.slice(m.index + m[0].length)), v = two.map((m) => m[0].replace(',', '.'));
  // Behind whole degrees they are minutes. Without letters nobody knows which is which.
  if (before.every((w) => /\d\s*°?\s+$/.test(w)) || before.some((w) => /°\s*$/.test(w))) return null;
  const pre = before.map((w) => /(?<!\p{L})([NSEWO])[\s:=]*$/iu.exec(w)?.[1].toUpperCase()), post = after.map((w) => /^\s*°?\s*([NSEWO])(?!\p{L})/iu.exec(w)?.[1].toUpperCase());
  const sides = [pre, post].find((l) => l[0] && l[1]);
  if (sides) return readPoint(v.map((n, k) => `${n}° ${sides[k]}`).join(', '));
  // One letter alone. Between the numbers it can belong to both, "O" can be east or west, and an unknown word behind a degree sign can mean south.
  if ((post[0] && pre[1]) || (pre[0] && post[0]) || after.some((w) => /^\s*°\s*(?!(?:[NSEWO]|und|and|lat|latitude|lon|lng|longitude|breite|länge)(?!\p{L}))\p{L}/iu.test(w))) return null;
  const k = pre[0] || post[0] ? 0 : 1, letter = pre[k] || post[k];
  if (letter) {
    if (letter === 'O' || v[k] < 0) return null;
    const p = [/[SW]/.test(letter) ? `-${v[k].replace('+', '')}` : v[k], v[1 - k]]; return point(/[NS]/.test(letter) ? p : p.reverse());
  }
  const LAT = String.raw`(?:y|lat|latitude|breite|breitengrad)`, LON = String.raw`(?:x|lon|lng|long|longitude|länge|längengrad)`;
  const ends = (w, name) => new RegExp(String.raw`(?<!\p{L})${name}[\s:=]*$`, 'iu').test(w), starts = (w, name) => new RegExp(String.raw`^\s*°?\s*${name}(?!\p{L})(?![\s:=]*[+-]?\d)`, 'iu').test(w);
  return point(ends(before[0], LON) || (!ends(before[0], LAT) && (starts(after[0], LON) || starts(after[1], LAT))) ? v.reverse() : v);
}

// "nördliche Breite", "Nord" and "north" as N, "Grad" as °, and so on.
const lettered = (text) => text.replace(/(?<!\p{L})(n[oö]rd|north|s[uü]d|south|[oö]st|east|west)(?:lich(?:e[rn]?)?|ern|l?\.)?(?:\s*(?:breite|länge|br\.|lg?\.|latitude|longitude))?(?!\p{L})|(?<!\p{L})[nsöow]\.\s*(?:breite|länge|br\.?|lg?\.?)(?!\p{L})/giu, (w) => ({ n: 'N', s: 'S', o: 'E', ö: 'E', e: 'E', w: 'W' })[w[0].toLowerCase()])
  .replace(/(\d)\s*(?:grad|degrees?|deg)(?!\p{L})/giu, '$1°').replace(/(\d)\s*(?:minuten?|minutes?|min)(?!\p{L})/giu, "$1'").replace(/(\d)\s*(?:sekunden?|seconds?|sec|sek)(?!\p{L})/giu, '$1"');
const decimals = (text) => [...text.matchAll(/(?<!\d)[+-]?\d{1,3}[.,]\d{2,}(?!\d)/g)];

// A link with or without https, "geo:", and a plus code. They are never sent.
const LINK = /:\/\/|\/\/\S|https?:|geo:|www\.|(?<![\p{L}\d.-])(?:[\p{L}\d-]+\.)+(?:[a-z]{2}|com|org|net|app|info|link|page|maps|goog)(?::\d+)?[/?#]/iu;
const PLUS = /(?<![\p{L}\d])(?=[\p{L}\d]*\d)(?=\d*[a-z])[2-9cfghjmpqrvwx]{4,8}0{0,4}\+|(?<![\p{L}\d])(?=\d*[a-z])(?=[a-z]*\d)[2-9cfghjmpqrvwx]{8}(?![\p{L}\d])/iu;

// Text that holds a position, with or without other words. It never goes to the address search.
// "Hauptstr. 12,10115 Berlin", "MG Road 12,560001 Bangalore", "Apt 5 12 10 W Main St" and "1º de Maio" are addresses.
export function holdsPoint(text) {
  const plain = lettered(String(text));
  return isNumbers(text) || LINK.test(text) || PLUS.test(text) || !!findPoint(text)
    || /(?<!\d\.\d{0,2})\d\.\d{3}|(?<!\d)\d{1,3},\d{7,}|\d[.,]\d+\s*°|\d°\s*(?:\d+\s*['′’]|\d+[.,]\d|[NSEWO](?!\p{L}))|@-?\d/iu.test(plain)
    || /(?<![\d.,])\d{1,3}[\s:-]+\d{1,2}[\s:-]+\d{1,2}(?:[.,]\d+)?\s*[NSEWO](?!\p{L})(?!\s+\p{L}(?!.*(?<!\d)\d{1,3}[\s:-]+\d{1,2}(?!\d)))|(?<!\p{L})[NSEWO]\s*\d{1,3}[\s:-]+\d{1,2}[\s:-]+\d{1,2}(?!\d)|(?<!\d)\d{6,7}(?:\.\d+)?\s*[NSEWO](?!\p{L})/iu.test(plain)
    || /(?<!\p{L})(?:lat|lon|lng|latitude|longitude)[\s:=]*[+-]?\d|(?<!\p{L})(?:breite|länge)[\s:=]*[+-]?\d{1,3}(?:[.,]\d{1,3}(?!\d)|\s*°)/iu.test(text);
}

// Text that can still become a position while the visitor types. It gets no suggestions, and is sent only with Enter.
export const maybePoint = (text) => holdsPoint(text) || /\d[.,]\d{2}|\d\s*°|(?<![\d.,])\d{1,3}[\s:-]+\d{1,2}[\s:-]+\d|(?<![\p{L}\d])(?=\d*[a-z])(?=[a-z]*\d)[2-9cfghjmpqrvwx]{7}(?![\p{L}\d])/iu.test(lettered(String(text)));

// Text that can only be a position, whole or half typed.
export const isNumbers = (text) => /^[\d\s.,;:+\-−–°º'′’"″”()[\]NSEWO]+$/i.test(text) && /\d[.,]\d|[°º]|^\d{1,3}[.,]$|^[([+\-−–].*\d/.test(text.trim());

// A view of the map is { x, y, z }: the middle in parts of the world, and the zoom.
export const metresPerPixel = (lat, z) => (WORLD * Math.cos(lat * RAD)) / (TILE * 2 ** z);
export const zoomFor = (lat, metres, pixels) => Math.log2((WORLD * Math.cos(lat * RAD) * pixels) / (TILE * metres));
export function unproject(x, y) { return { lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RAD, lon: (((x % 1) + 1) % 1) * 360 - 180 }; }
export const viewAt = (lat, lon, z) => { const [x, y] = project(lat, lon, 0); return { x, y, z }; };
export function toScreen(v, w, h, lat, lon) {
  const [x, y] = project(lat, lon, 0), s = TILE * 2 ** v.z;
  return [w / 2 + (x - v.x - Math.round(x - v.x)) * s, h / 2 + (y - v.y) * s];
}
export function toPlace(v, w, h, px, py) { const s = TILE * 2 ** v.z; return unproject(v.x + (px - w / 2) / s, inWorld(v.y + (py - h / 2) / s)); }
export function tidyView(v, w, h) {
  const low = Math.log2(Math.min(w, h) / TILE);
  return { x: ((v.x % 1) + 1) % 1, y: inWorld(v.y), z: Math.max(low, Math.min(MAX_ZOOM, v.z)) };
}
export const panBy = (v, w, h, dx, dy) => { const s = TILE * 2 ** v.z; return tidyView({ x: v.x - dx / s, y: v.y - dy / s, z: v.z }, w, h); };
// The place under (px, py) stays where it is.
export function zoomAt(v, w, h, px, py, dz) {
  const z = tidyView({ ...v, z: v.z + dz }, w, h).z, a = TILE * 2 ** v.z, b = TILE * 2 ** z;
  return tidyView({ x: v.x + (px - w / 2) * (1 / a - 1 / b), y: v.y + (py - h / 2) * (1 / a - 1 / b), z }, w, h);
}
// The tiles of a view, the middle first.
export function tilesIn(v, w, h) {
  const z = Math.max(0, Math.min(14, Math.floor(v.z))), n = 2 ** z, s = TILE * 2 ** (v.z - z), cx = v.x * n, cy = v.y * n, out = [];
  for (let ty = Math.max(0, Math.floor(cy - h / 2 / s)); ty <= Math.min(n - 1, Math.floor(cy + h / 2 / s)); ty++)
    for (let wx = Math.floor(cx - w / 2 / s); wx <= Math.floor(cx + w / 2 / s); wx++) out.push({ z, x: ((wx % n) + n) % n, y: ty, wx, far: Math.hypot(wx + 0.5 - cx, ty + 0.5 - cy) });
  return out.sort((a, b) => a.far - b.far);
}

export function wayTo(from, to) {
  const dy = (to.lat - from.lat) * 111195, dl = ((to.lon - from.lon + 540) % 360) - 180, dx = dl * 111195 * Math.cos(((from.lat + to.lat) / 2) * RAD);
  return { metres: Math.hypot(dx, dy), side: ((Math.round(Math.atan2(dx, dy) / (Math.PI / 4)) % 8) + 8) % 8 };
}

// All below works on the data around a point: metres, the point is [0, 0].
const outlines = (data) => { const l = data.buildings.filter((b) => !(b.min > 1) && area(b.ring) > 5).map((b) => ({ ...b, area: area(b.ring) })), twins = hiddenTwins(l); return l.filter((b) => !twins.has(b)); };

// The house at a point, and a place well inside it that belongs to no other house.
// A finger is not exact: with a reach, a wall that close counts too.
export function pickHouse(data, x = 0, z = 0, reach = 0) {
  const all = outlines(data), b = houseAt(all, x, z) ?? all.map((o) => ({ o, d: Math.min(...[o.ring, ...o.holes].map((r) => distToRing(x, z, r))) })).filter((q) => q.d < reach).sort((p, q) => p.d - q.d)[0]?.o;
  if (!b) return null;
  const xs = b.ring.map((p) => p[0]), zs = b.ring.map((p) => p[1]), x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0, d = Math.max(...zs) - z0, n = 24;
  let best = { at: [x, z], room: 0 };
  for (const p of [centroid(b.ring), ...Array.from({ length: n * n }, (_, i) => [x0 + (((i % n) + 0.5) / n) * w, z0 + ((Math.floor(i / n) + 0.5) / n) * d])]) {
    if (houseAt(all, ...p) !== b) continue;
    const room = Math.min(...[b.ring, ...b.holes].map((r) => distToRing(...p, r)));
    if (room > best.room + 0.01) best = { at: p, room };
  }
  return { ring: b.ring, holes: b.holes, at: best.at };
}

const nearNames = (data, x, z) => {
  const near = new Map();
  for (const n of data.names) for (let i = 1; i < n.line.length; i++) { const d = nearestOnSegment(x, z, n.line[i - 1], n.line[i]).d; if (d < (near.get(n.name) ?? 90)) near.set(n.name, d); }
  return [...near].sort((a, b) => a[1] - b[1]);
};
export const nearestName = (data, x = 0, z = 0) => nearNames(data, x, z)[0]?.[0] ?? '';

// Street and number of a house. A number at a corner says nothing about its street, so it is left out there.
export function addressOf(data, house) {
  const inside = data.numbers.filter((n) => inRing(...n.at, house.ring)), number = inside.sort((a, b) => Math.hypot(a.at[0] - house.at[0], a.at[1] - house.at[1]) - Math.hypot(b.at[0] - house.at[0], b.at[1] - house.at[1]))[0];
  const [first, second] = nearNames(data, ...(number?.at ?? house.at)), sure = first && (!second || second[1] > first[1] * 1.4);
  return { number: number?.n ?? '', street: first?.[0] ?? '', text: first ? [first[0], sure && number?.n].filter(Boolean).join(' ') : '' };
}

const REACH = { city: 9000, town: 4500, village: 2500, hamlet: 900 };
// The town a point clearly belongs to: the nearest name, measured by the size of the place.
export function townOf(labels, at) {
  const list = labels.filter((l) => REACH[l.kind]).map((l) => ({ name: l.name, d: wayTo(at, l).metres / REACH[l.kind] })).sort((a, b) => a.d - b.d);
  return list[0]?.d < 1 ? list[0].name : '';
}
