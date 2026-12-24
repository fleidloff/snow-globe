// Paints the ground: roads, ice, squares, tracks, soft shadow near walls, and the light of lamps and windows.
import * as THREE from '../vendor/three/three.module.js';
import { DETAIL, SPAN } from './materials.js';
import { along } from './plan.js';
import { area, orientedBox, rng } from './geo.js';

const canvas = (size, fill, span = SPAN, x = 0, z = 0) => {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = fill; g.fillRect(0, 0, size, size);
  const s = size / span; g.setTransform(s, 0, 0, s, size / 2 - x * s, size / 2 - z * s);
  g.lineCap = g.lineJoin = 'round';
  return [c, g];
};
const trace = (g, pts, close) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); if (close) g.closePath(); };
const texture = (c, aniso = 4) => { const t = new THREE.CanvasTexture(c); t.flipY = false; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; };

function blur(src, n, r) {
  let a = src, b = new Float32Array(n * n);
  for (let pass = 0; pass < 2; pass++) {
    for (const [step, line] of [[1, n], [n, 1]]) {
      for (let j = 0; j < n; j++) {
        let s = 0;
        const at = (i) => a[j * line + Math.max(0, Math.min(n - 1, i)) * step];
        for (let i = -r; i <= r; i++) s += at(i);
        for (let i = 0; i < n; i++) { b[j * line + i * step] = s / (2 * r + 1); s += at(i + r + 1) - at(i - r); }
      }
      [a, b] = [b, a === src ? new Float32Array(n * n) : a];
    }
  }
  return a;
}

const isMain = (r) => /^(motorway|trunk|primary|secondary|tertiary)/.test(r.kind);
const glows = (r) => isMain(r) || r.kind.startsWith('minor') || r.kind === 'busway' || r.sub === 'pedestrian';

// Everything of the open land that has no height: fields, parks, pitches, paths and the banks of streams. White is dark.
function paintFields(plan, n) {
  const [c, g] = canvas(n, '#000'), grey = (v) => `rgb(${v},${v},${v})`;
  const area2 = (o, v) => { g.fillStyle = grey(v); trace(g, o.ring, true); g.fill(); }, edge = (o, v, w) => { g.strokeStyle = grey(v); g.lineWidth = w; trace(g, o.ring, true); g.stroke(); };
  for (const o of plan.green) if (area(o.ring) > 0) area2(o, o.kind === 'wood' ? 235 : o.kind === 'farmland' ? 18 : 48);
  for (const o of plan.green) if (o.kind === 'farmland' && area(o.ring) > 0) {
    // Furrows under the snow, along the longer side of the field.
    const b = orientedBox(o.ring), half = Math.hypot(b.long, b.short) / 2; g.save(); trace(g, o.ring, true); g.clip(); g.strokeStyle = grey(66); g.lineWidth = 0.7;
    for (let s = -half; s < half; s += 3.2) { const x = b.cx - b.uy * s, z = b.cy + b.ux * s; trace(g, [[x - b.ux * half, z - b.uy * half], [x + b.ux * half, z + b.uy * half]]); g.stroke(); }
    g.restore(); edge(o, 130, 0.9);
  }
  for (const o of plan.land) if (o.kind === 'cemetery') { area2(o, 70); edge(o, 160, 0.9); }
  for (const s of plan.streams) { trace(g, s.line); g.strokeStyle = grey(170); g.lineWidth = s.width + 2.4; g.stroke(); }
  for (const r of plan.roads) if (r.foot || r.kind === 'track' || r.kind === 'service') { trace(g, r.line); g.strokeStyle = grey(r.foot ? 105 : 80); g.lineWidth = r.foot ? 0.8 : 1.3; g.stroke(); }
  for (const r of plan.rails) { const k = (1 + plan.warp.slope(plan.warp.back(Math.hypot(...r.line[r.line.length >> 1])))) / 2; trace(g, r.line); g.strokeStyle = grey(255); g.lineWidth = 4.4 * k; g.stroke(); }
  for (const p of plan.pitches) {
    area2(p, 120); edge(p, 0, 0.6);
    const { cx, cy, ux, uy, long, short } = p.box; trace(g, [[cx - (uy * short) / 2, cy + (ux * short) / 2], [cx + (uy * short) / 2, cy - (ux * short) / 2]]); g.stroke();
    if (long > 12) { g.beginPath(); g.arc(cx, cy, short * 0.14, 0, 7); g.stroke(); }
  }
  return g.getImageData(0, 0, n, n).data;
}

export function paintMaps(plan, lights, detail) {
  const [maskC, m] = canvas(1024, '#000');
  m.globalCompositeOperation = 'lighter';
  const greenOf = (v) => `rgb(0,${v},0)`;
  // An outline and the holes that follow it are one shape, so islands stay dry.
  const shapes = (rings) => rings.reduce((l, r) => { if (area(r) < 0 && l.length) l.at(-1).push(r); else l.push([r]); return l; }, []);
  const fill = (rings) => { m.beginPath(); for (const r of rings) { r.forEach((p, i) => (i ? m.lineTo(p[0], p[1]) : m.moveTo(p[0], p[1]))); m.closePath(); } m.fill('evenodd'); };
  for (const w of shapes(plan.water)) { m.fillStyle = m.strokeStyle = greenOf(255); fill(w); m.lineWidth = 0.35; m.stroke(); }
  for (const s of plan.streams) { trace(m, s.line); m.strokeStyle = greenOf(255); m.lineWidth = s.width; m.stroke(); }
  if (plan.island) { m.globalCompositeOperation = 'source-over'; m.fillStyle = '#000'; fill([plan.island]); m.globalCompositeOperation = 'lighter'; }
  m.fillStyle = 'rgb(0,0,235)'; for (const s of shapes(plan.squares.map((q) => q.ring))) fill(s);
  if (plan.market) { m.beginPath(); m.arc(plan.market.x, plan.market.z, plan.market.r + 3, 0, 7); m.fillStyle = 'rgb(0,0,170)'; m.fill(); }
  for (const r of plan.roads) {
    if (r.rail) continue;
    trace(m, r.line);
    m.strokeStyle = r.foot ? 'rgb(120,0,60)' : 'rgb(215,0,0)'; m.lineWidth = r.width;
    m.stroke();
    if (!r.foot) { m.strokeStyle = 'rgb(40,0,0)'; m.lineWidth = r.width * 0.6; m.stroke(); }
    if (r.bridge) { m.strokeStyle = 'rgb(255,0,0)'; m.lineWidth = r.width + 1; m.stroke(); }
  }
  const d = plan.door;
  m.strokeStyle = 'rgb(150,0,40)'; m.lineWidth = 1.2;
  for (const b of plan.solids) {
    if (!b.door) continue;
    const p = plan.nearRoad(b.door.x, b.door.z);
    if (p.d < 14 && p.d > 1) { trace(m, [[b.door.x, b.door.z], [p.x, p.y]]); m.stroke(); }
  }

  const size = detail ? 2048 : 1024;
  const { x: cx, z: cz } = plan.hub, [relC, h] = canvas(size, 'rgb(150,150,150)', DETAIL, cx, cz);
  const rand = rng(plan.seed + 5);
  for (let i = 0; i < 2600; i++) {
    const x = cx + (rand() - 0.5) * DETAIL, z = cz + (rand() - 0.5) * DETAIL, r = 0.4 + rand() * 2.6, up = rand() < 0.5;
    const g = h.createRadialGradient(x, z, 0, x, z, r);
    g.addColorStop(0, up ? 'rgba(200,200,200,.2)' : 'rgba(95,95,95,.2)'); g.addColorStop(1, up ? 'rgba(200,200,200,0)' : 'rgba(95,95,95,0)');
    h.fillStyle = g; h.fillRect(x - r, z - r, r * 2, r * 2);
  }
  const track = (line, off, width, tone, wobble) => {
    const pts = [];
    along(line, 1.2, 0, (x, z, dx, dz, i) => { const o = off + Math.sin(i * 0.37 + wobble) * 0.22 + Math.sin(i * 0.11 + wobble * 3) * 0.3; pts.push([x - dz * o, z + dx * o]); });
    if (pts.length < 2) return;
    trace(h, pts); h.lineWidth = width; h.strokeStyle = tone; h.stroke();
  };
  const steps = (line, off, w) => along(line, 0.62, rand(), (x, z, dx, dz, i) => {
    const o = off + (i % 2 ? 0.13 : -0.13) + Math.sin(i * 0.13 + w) * 0.4;
    h.save(); h.translate(x - dz * o, z + dx * o); h.rotate(Math.atan2(dz, dx));
    h.fillStyle = 'rgba(58,58,58,.85)'; h.beginPath(); h.ellipse(0, 0, 0.17, 0.085, 0, 0, 7); h.fill(); h.restore();
  });
  for (const r of plan.roads) {
    if (!r.line.some(([x, z]) => Math.max(Math.abs(x - cx), Math.abs(z - cz)) < DETAIL / 2 + 8)) continue;
    if (r.rail) { for (const s of [-0.72, 0.72]) { trace(h, r.line); track(r.line, s, 0.14, 'rgb(40,40,40)', 0); } along(r.line, 0.7, 0, (x, z, dx, dz) => { trace(h, [[x - dz * 1.2, z + dx * 1.2], [x + dz * 1.2, z - dx * 1.2]]); h.lineWidth = 0.2; h.strokeStyle = 'rgba(90,90,90,.7)'; h.stroke(); }); continue; }
    if (!r.foot) {
      for (let k = 0; k < 3; k++) { const o = (rand() - 0.5) * r.width * 0.5, w = rand() * 9; for (const s of [-0.75, 0.75]) { track(r.line, o + s, 0.36, 'rgba(205,205,205,.5)', w); track(r.line, o + s, 0.2, 'rgba(62,62,62,.85)', w); } }
      for (const s of [-1, 1]) track(r.line, (s * r.width) / 2, 0.55, 'rgba(225,225,225,.6)', s);
    }
    const w = rand() * 9, o = (rand() - 0.5) * r.width * 0.6;
    for (const s of [-0.22, 0.22]) track(r.line, o + s, 0.07, 'rgba(60,60,60,.9)', w);
    for (let k = 0; k < (r.foot ? 3 : 2); k++) steps(r.line, (rand() - 0.5) * r.width * 0.8, rand() * 9);
  }
  for (const b of plan.solids) if (b.door) { const p = plan.nearRoad(b.door.x, b.door.z); if (p.d < 16 && p.d > 1.5) for (let k = 0; k < 2; k++) steps([[b.door.x + b.door.nx, b.door.z + b.door.nz], [p.x, p.y]], 0, rand() * 9); }
  for (const p of plan.people) steps([[p.x, p.z], [plan.tree.x, plan.tree.z].map((v, i) => v + ((i ? p.z : p.x) - v) * 0.4)], 0, rand() * 9);
  steps([[d.x + d.nx, d.z + d.nz], [plan.tree.x, plan.tree.z]], 0, 1);

  const n = 1024, occ = new Float32Array(n * n);
  const [occC, o] = canvas(n, '#000');
  o.fillStyle = '#fff';
  for (const b of plan.solids) { trace(o, b.ring, true); o.fill(); }
  o.fillStyle = 'rgb(150,150,150)';
  for (const t of plan.trees) { o.beginPath(); o.arc(t.x, t.z, t.fir ? t.s * 1.3 : 0.4, 0, 7); o.fill(); }
  for (const t of [...plan.cars.map((c) => ({ ...c, r: 1.7 })), ...(plan.market?.stalls ?? []).map((c) => ({ ...c, r: 1.6 })), { ...plan.tree, r: plan.tree.r * 0.8 }]) { o.beginPath(); o.arc(t.x, t.z, t.r, 0, 7); o.fill(); }
  if (plan.wall) { const w = plan.wall, c = Math.cos(w.a) * w.l * 0.5, s = Math.sin(w.a) * w.l * 0.5; trace(o, [[w.x - c, w.z + s], [w.x + c, w.z - s]]); o.strokeStyle = 'rgb(190,190,190)'; o.lineWidth = 1; o.stroke(); }
  const px = o.getImageData(0, 0, n, n).data;
  for (let i = 0; i < n * n; i++) occ[i] = px[i * 4] / 255;
  const wide = blur(occ, n, 6), tight = blur(occ, n, 1);
  const tone = paintFields(plan, n), aoData = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) aoData.set([255 * (1 - Math.min(0.92, wide[i] * 0.75 + tight[i] * 0.55)), (Math.max(0, plan.landAt(((i % n) / n - 0.5) * SPAN, (Math.floor(i / n) / n - 0.5) * SPAN)) / 16) * 255, tone[i * 4], 255], i * 4);
  const ao = new THREE.DataTexture(aoData, n, n);
  ao.magFilter = ao.minFilter = THREE.LinearFilter; ao.needsUpdate = true;

  const [lightC, l] = canvas(1024, '#000');
  // Every street glows by its class. The brighter value wins, so crossings and double roads do not burn.
  l.globalCompositeOperation = 'lighten';
  // The windows light the snow around each far house.
  for (const b of plan.solids) if (b.far && b.area > 30) for (const [w, v] of [[5, 0.1], [3.4, 0.17], [2, 0.25]]) { l.strokeStyle = `rgb(${255 * v},${178 * v},${84 * v})`; l.lineWidth = w; trace(l, b.ring, true); l.stroke(); }
  for (const [main, [r, g, b], peak, wide] of [[false, [255, 172, 66], 0.62, 1.9], [true, [255, 166, 58], 0.9, 2.3]]) for (let i = 1; i <= 6; i++) {
    for (const o of plan.roads) if (glows(o) && isMain(o) === main) for (let k = 1; k < o.line.length; k++) {
      // Far streets are narrower, like the houses beside them.
      const p = o.line[k - 1], q = o.line[k], x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2, near = (1 + plan.warp.slope(plan.warp.back(Math.hypot(x, z)))) / 2;
      // The lamps light the street of the home already.
      const v = peak * (i / 6) ** 1.6 * Math.min(1, 0.45 + Math.max(0, Math.hypot(x - cx, z - cz) - 15) / 60);
      l.strokeStyle = `rgb(${r * v},${g * v},${b * v})`;
      trace(l, [p, q]); l.lineWidth = o.width * near * (wide - ((wide - 0.6) * (i - 1)) / 5); l.stroke();
    }
  }
  l.globalCompositeOperation = 'lighter';
  for (const { x, z, r, c = [255, 190, 118], i = 1 } of lights) {
    const g = l.createRadialGradient(x, z, 0, x, z, r);
    for (const [s, v] of [[0, 1], [0.18, 0.78], [0.42, 0.4], [0.7, 0.13], [1, 0]]) g.addColorStop(s, `rgba(${c.join()},${v * i})`);
    l.fillStyle = g; l.fillRect(x - r, z - r, 2 * r, 2 * r);
  }

  const maskPixels = m.getImageData(0, 0, 1024, 1024).data;
  return {
    mask: texture(maskC), relief: texture(relC, 8), ao, light: texture(lightC),
    maskAt: (x, z, ch) => { const u = Math.round((x / SPAN + 0.5) * 1024), v = Math.round((z / SPAN + 0.5) * 1024); return u < 0 || v < 0 || u > 1023 || v > 1023 ? 0 : maskPixels[(v * 1024 + u) * 4 + ch] / 255; },
  };
}
