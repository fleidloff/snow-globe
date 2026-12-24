// Which names stand in the globe, in which order, and where. Pure: no picture, no page.
import { nearestOnSegment } from './geo.js';
import { MAJOR, rankOf } from './landmarks.js';

export const MAX_SIGNS = 15, SPACE = 30, OUTSIDE = 3;
export const isMain = (kind) => /^(motorway|trunk|primary|secondary|tertiary)/.test(kind ?? '');

const gapTo = (line, p) => { let d = Infinity; for (let i = 1; i < line.length; i++) d = Math.min(d, nearestOnSegment(p.x, p.z, line[i - 1], line[i]).d); return d; };

// The names in the order in which they are placed: the own street, the best landmark, the main road, the water, then all others by distance.
export function inOrder({ streets, waters, marks }, hub) {
  const group = (list) => { const by = new Map(); for (const o of list) if (o.name) { if (!by.has(o.name)) by.set(o.name, { ...o, lines: [], d: Infinity }); const g = by.get(o.name), d = gapTo(o.line, hub); g.lines.push(o.line); if (isMain(o.kind)) g.kind = o.kind; g.d = Math.min(g.d, d); } return [...by.values()].sort((a, b) => a.d - b.d); };
  const ways = group(streets).map((o) => ({ ...o, type: 'street' })), wet = group(waters).map((o) => ({ ...o, type: 'water' }));
  const seen = new Set(), named = marks.filter((m) => m.name && !seen.has(m.name) && seen.add(m.name)).map((m) => ({ ...m, d: Math.hypot(m.x - hub.x, m.z - hub.z) }));
  const best = named.filter((m) => MAJOR.has(m.type)).sort((a, b) => rankOf(a.type) * 14 + a.d - rankOf(b.type) * 14 - b.d)[0], own = ways[0], main = ways.find((w) => w !== own && isMain(w.kind));
  const lead = best && { ...best, lead: true }, first = [own, lead, main, wet[0]].filter(Boolean), small = (o) => (o.type === 'street' || o.type === 'water' || MAJOR.has(o.type) ? 0 : 1000);
  return [...first, ...[...ways, ...wet, ...named].filter((o) => !first.includes(o) && o !== best).sort((a, b) => a.d + small(a) - b.d - small(b))];
}

// spots(name) gives the places { x, z } for a name, the best first. It may leave out what is not apart from the other signs. open(x, z) is true where nothing else stands.
export function placeSigns(list, spots, open = () => true) {
  const out = [];
  // The names that matter most may stand closer together.
  for (const [i, o] of list.entries()) {
    if (out.length >= MAX_SIGNS) break;
    const apart = (x, z, slack = 0) => out.every((s) => Math.hypot(s.x - x, s.z - z) >= (i < 4 ? SPACE / 2 : SPACE) - slack);
    for (const p of spots(o, apart)) if (apart(p.x, p.z) && open(p.x, p.z)) { out.push({ name: o.name, type: o.type, ...p }); break; }
  }
  // The landmark by which one knows the place always has its name. Without room for a post it is only a label outside.
  const lead = list.find((o) => o.lead);
  if (lead && !out.some((s) => s.name === lead.name)) { out.splice(1, 0, { name: lead.name, type: lead.type, x: lead.x, z: lead.z, a: 0, bare: true }); out.length = Math.min(out.length, MAX_SIGNS); }
  return out;
}

// A landmark outside the globe, for a signpost. The text gives its direction and distance and never says that it is the nearest one.
export function signpost(beyond) {
  const list = beyond.filter((p) => p.name).map((p) => ({ name: p.name, type: p.type, d: Math.hypot(...p.at), a: Math.atan2(p.at[0], p.at[1]) })).sort((p, q) => p.d + rankOf(p.type) * 15 - q.d - rankOf(q.type) * 15);
  const p = list[0];
  return p && { ...p, metres: Math.round(p.d / 10) * 10 };
}

// Small places such as a bakery have a sign inside, but no label over the still globe.
export const isKnown = (s) => s.post || s.type === 'street' || s.type === 'water' || MAJOR.has(s.type);

// Where a label can stand, seen from its foot: straight above, then higher, then to the side.
const RISE = [30, 52, 78, 108, 140], ASIDE = [0, 0.4, -0.4, 0.8, -0.8], PLACES = [...RISE, -34, -62, -90].flatMap((up) => ASIDE.map((side) => [side, up])), ABOVE = RISE.length * ASIDE.length, LONG = 165;

// The labels of the still picture, in their order. Each stays whole inside the circle of the glass and hits no other one.
// A box is { x, y, w, h, last }: its foot, its size, and the place it had before, so that a label does not jump while the globe turns. Pixels, y down.
export function fitLabels(boxes, { circle, blocked = [], most = OUTSIDE }) {
  const apart = (a, b) => Math.abs(a.cx - b.cx) * 2 >= a.w + b.w || Math.abs(a.cy - b.cy) * 2 >= a.h + b.h;
  const spots = (b, any = b.far) => {
    if (!any && Math.hypot(b.x - circle.x, b.y - circle.y) > circle.r * 1.15) return [];
    const order = PLACES.map((_, k) => k).slice(0, any ? undefined : ABOVE), low = Math.min(circle.r * 0.94 - b.h, Math.sqrt(Math.max(0, circle.r ** 2 - (b.w / 2) ** 2)) - b.h / 2 - 1);
    if (b.last !== undefined && (any || b.last < ABOVE)) order.unshift(b.last);
    return order.flatMap((place) => {
      const [side, up] = PLACES[place], cy = any ? Math.max(circle.y - low, Math.min(circle.y + low, b.y - up - b.h / 2)) : b.y - up - b.h / 2, room = circle.r ** 2 - (Math.abs(cy - circle.y) + b.h / 2) ** 2, reach = Math.min(circle.wide ?? Infinity, Math.sqrt(Math.max(0, room))) - b.w / 2;
      if (reach < 0) return [];
      const cx = Math.max(circle.x - reach, Math.min(circle.x + reach, b.x + side * b.w)), spot = { ...b, cx, cy, place };
      return (!any && Math.hypot(cx - b.x, cy - b.y) > LONG) || !blocked.every((o) => apart(o, spot)) ? [] : [spot];
    });
  };
  // far: this name is always shown. If its place is outside the picture, it stands at the edge on that side.
  // It and the first name look for their places together, so neither pushes the other out.
  const [first] = boxes, lead = boxes.find((b) => b.far), out = [];
  if (lead && lead !== first && most > 1) {
    const B = spots(lead); let best = Infinity;
    for (const any of [false, true]) if (!out.length) spots(first, any).forEach((a, i) => B.forEach((b, j) => { if (i + j < best && apart(a, b)) { best = i + j; out.splice(0, 2, a, b); } }));
    if (!out.length && B.length) out.push(B[0]);
  }
  for (const b of boxes) {
    if (out.length >= most) break;
    const spot = !out.some((o) => o.i === b.i && o.x === b.x && o.y === b.y) && spots(b).find((s) => out.every((o) => apart(o, s)));
    if (spot) out.push(spot);
  }
  return out;
}

// The number at the door: the one that the visitor searched for, in the writing of the map, else the one of the map inside the outline.
export function numberFor(numbers, asked) {
  const same = (n) => String(n).toLowerCase().replace(/\s/g, '');
  // One house can hold a list such as "3300;3302". A number that is cut would be a wrong one, so a long one is left out.
  const all = [...numbers].sort((a, b) => Math.hypot(...a.at) - Math.hypot(...b.at)).flatMap((o) => String(o.n).split(/[;,]/)).map((n) => n.trim()).filter((n) => n && n.length <= 8);
  const typed = String(asked ?? '').length > 8 ? '' : String(asked ?? '');
  return all.find((n) => same(n) === same(typed)) ?? (typed || (all[0] ?? ''));
}
