import * as THREE from '../vendor/three/three.module.js';
import { mergeGeometries } from '../vendor/three/BufferGeometryUtils.js';
import { rng } from './geo.js';

const C = new THREE.Color();

// Every part has: position, normal, color, tint (0/1 takes the instance colour), glow, limb (+1/-1 swings while walking).
export function part(geo, color, { at = [0, 0, 0], rot = [0, 0, 0], scale = 1, tint = 0, glow = 0, limb = 0 } = {}) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  const s = Array.isArray(scale) ? scale : [scale, scale, scale];
  g.scale(...s); g.rotateX(rot[0]); g.rotateY(rot[1]); g.rotateZ(rot[2]); g.translate(...at);
  const n = g.attributes.position.count;
  C.set(color);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([C.r, C.g, C.b], i * 3);
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', g.attributes.position);
  out.setAttribute('normal', g.attributes.normal);
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  for (const [k, v] of [['tint', tint], ['glow', glow], ['limb', limb]]) out.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n).fill(v), 1));
  return out;
}
// Light from inside: brightest at one point, weaker with the distance. Each flat face differs a little, so the folds stay visible.
export function lit(geo, [cx, cy, cz], near, far, reach, fold = 0.35) {
  const p = geo.attributes.position, n = geo.attributes.normal, g = geo.attributes.glow, c = geo.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const t = Math.min(1, Math.hypot(p.getX(i) - cx, p.getY(i) - cy, p.getZ(i) - cz) / reach), face = 1 + fold * (n.getX(i) * 0.5 + n.getY(i) * 0.62 + n.getZ(i) * 0.6);
    g.setX(i, (near + (far - near) * t ** 0.7) * face); c.setXYZ(i, c.getX(i), c.getY(i) * (1 - 0.42 * t), c.getZ(i) * (1 - 0.6 * t));
  }
  return geo;
}
// A folded paper star: 26 hollow points around a round body, as they hang in German windows and streets.
export function foldedStar(r, color, near, far) {
  const list = [], up = new THREE.Vector3(0, 1, 0);
  for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) {
    const n = Math.abs(x) + Math.abs(y) + Math.abs(z);
    if (!n) continue;
    const h = r * [0.78, 0.68, 0.58][n - 1], cone = new THREE.ConeGeometry(r * 0.21, h, n === 3 ? 3 : 4, 3).toNonIndexed();
    cone.translate(0, h / 2 + r * 0.22, 0); cone.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, new THREE.Vector3(x, y, z).normalize())); cone.computeVertexNormals();
    list.push(lit(part(cone, color), [0, 0, 0], near, far, r));
  }
  return join(list);
}
export const join = (list) => mergeGeometries(list);
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n);
const ball = (r, w = 10, h = 7) => new THREE.SphereGeometry(r, w, h);
const lathe = (pts, n = 12) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(...p)), n);

function fromTris(tris) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tris.flat()), 3));
  g.computeVertexNormals();
  return g;
}

export function bareTree(seed) {
  const rand = rng(seed), list = [];
  const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
  const grow = (p, dir, len, rad, depth) => {
    const g = cyl(rad * 0.62, rad, len, depth > 2 ? 6 : 4);
    g.translate(0, len / 2, 0); g.applyQuaternion(q.setFromUnitVectors(up, dir)); g.translate(p.x, p.y, p.z);
    list.push(part(g, '#33251d'));
    if (depth === 0) return;
    const end = p.clone().addScaledVector(dir, len * 0.96), n = depth > 2 ? 4 : 3;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + rand() * 1.4, s = 0.42 + rand() * 0.42;
      grow(end, new THREE.Vector3(dir.x + Math.cos(a) * s, dir.y * 0.92 + 0.14, dir.z + Math.sin(a) * s).normalize(), len * (0.6 + rand() * 0.16), rad * 0.6, depth - 1);
    }
  };
  grow(new THREE.Vector3(), up.clone(), 1.7, 0.17, 4);
  return join(list);
}

export function snowman() {
  const w = '#eef3fb';
  return join([
    part(ball(0.62, 14, 10), w, { at: [0, 0.5, 0], scale: [1, 0.92, 1] }), part(ball(0.44, 14, 10), w, { at: [0, 1.28, 0] }), part(ball(0.3, 14, 10), w, { at: [0, 1.86, 0] }),
    part(new THREE.ConeGeometry(0.055, 0.36, 7), '#e8761c', { at: [0, 1.86, 0.42], rot: [Math.PI / 2, 0, 0] }),
    ...[-1, 1].map((s) => part(ball(0.036, 6, 5), '#0c0c0e', { at: [s * 0.1, 1.95, 0.27] })), ...[0, 1, 2].map((i) => part(ball(0.042, 6, 5), '#0c0c0e', { at: [0, 1.12 + i * 0.16, 0.43 - Math.abs(i - 1) * 0.02] })),
    part(cyl(0.3, 0.3, 0.04, 14), '#15151a', { at: [0, 2.1, 0] }), part(cyl(0.19, 0.2, 0.34, 14), '#15151a', { at: [0, 2.27, 0] }), part(cyl(0.205, 0.205, 0.07, 14), '#b3202a', { at: [0, 2.16, 0] }),
    part(new THREE.TorusGeometry(0.29, 0.075, 7, 16), '#b3202a', { at: [0, 1.6, 0], rot: [Math.PI / 2, 0, 0] }), part(box(0.13, 0.5, 0.05), '#b3202a', { at: [0.17, 1.36, 0.37], rot: [-0.25, 0, 0.1] }),
    ...[-1, 1].map((s) => part(cyl(0.018, 0.028, 0.85, 5), '#3a2417', { at: [s * 0.72, 1.52, 0], rot: [0, 0, s * -1.05] })),
  ]);
}

// Three people: 0 in a short coat with a cap, 1 in a long coat with hair and a raised hand, 2 a child in a snow suit.
export function person(kind = 0) {
  const skin = '#dba583', dark = ['#23242e', '#3a2a2c', '#7a2a30'][kind], knit = ['#c22a30', '#e6dcc6', '#e0a52c'][kind], boot = ['#2a1b13', '#3b2114', '#1d2430'][kind], hair = ['#3a261a', '#7a4a26', '#4a2f1c'][kind];
  const coat = [[[0, 0.62], [0.25, 0.62], [0.262, 0.66], [0.235, 0.9], [0.22, 1.02], [0.232, 1.2], [0.225, 1.34], [0.15, 1.45], [0, 1.47]], [[0, 0.34], [0.33, 0.34], [0.34, 0.38], [0.27, 0.72], [0.185, 1.0], [0.2, 1.2], [0.195, 1.34], [0.13, 1.45], [0, 1.47]], [[0, 0.42], [0.2, 0.44], [0.27, 0.6], [0.29, 0.9], [0.27, 1.18], [0.2, 1.38], [0, 1.46]]][kind];
  const limb = (from, to, r0, r1, color, o) => { const d = new THREE.Vector3(...to).sub(new THREE.Vector3(...from)), g = new THREE.CapsuleGeometry(1, 1, 4, 9); g.scale(1, 1 / 3, 1); g.translate(0, 0.5, 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const r = r0 + (r1 - r0) * p.getY(i); p.setX(i, p.getX(i) * r); p.setZ(i, p.getZ(i) * r); p.setY(i, p.getY(i) * d.length()); } g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate(...from); return part(g, color, o); };
  const list = [part(lathe(coat, 16), '#fff', { tint: 1, scale: [1, 1, 0.82] })];
  for (const s of [-1, 1]) {
    list.push(limb([s * 0.1, 0.1, 0], [s * 0.1, 0.72, 0], 0.075, 0.1, dark, { limb: s }), part(ball(0.09, 9, 6), boot, { at: [s * 0.1, 0.055, 0.045], scale: [0.85, 0.7, 1.55], limb: s }), part(cyl(0.085, 0.08, 0.16, 9), boot, { at: [s * 0.1, 0.15, 0], limb: s }));
    const up = (kind === 1 && s === 1) || (kind === 2), elbow = up ? [s * 0.42, 1.34, 0.06] : [s * 0.31, 1.06, -0.01], hand = up ? [s * 0.46, 1.68, 0.12] : kind ? [s * 0.13, 1.04, 0.24] : [s * 0.27, 0.86, 0.13], o = { tint: 1, limb: up ? (s > 0 ? 4 : 0) : s * 2 };
    list.push(limb([s * 0.2, 1.33, 0], elbow, 0.078, 0.066, '#fff', o), limb(elbow, hand, 0.066, 0.056, '#fff', o), part(ball(0.062, 8, 6), knit, { at: hand, limb: o.limb }), part(cyl(0.07, 0.07, 0.05, 9), '#efe7da', { at: hand.map((v, i) => v + (elbow[i] - v) * 0.22), limb: o.limb }));
  }
  if (kind === 1) list.push(part(new THREE.TorusGeometry(0.33, 0.035, 6, 18), '#efe7da', { at: [0, 0.37, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 1] }), part(cyl(0.192, 0.192, 0.05, 14), '#2a1b13', { at: [0, 1.0, 0], scale: [1, 1, 0.84] }));
  else for (let i = 0; i < 3; i++) list.push(part(ball(0.018, 6, 4), '#e8dcc0', { at: [0, 0.86 + i * 0.16, 0.2 - (kind ? -0.03 : i * 0.004)] }));
  list.push(part(new THREE.TorusGeometry(0.125, 0.055, 8, 16), knit, { at: [0, 1.46, 0.01], rot: [Math.PI / 2 - 0.15, 0, 0] }), part(new THREE.TorusGeometry(0.115, 0.045, 8, 16), knit, { at: [0, 1.53, 0], rot: [Math.PI / 2, 0, 0] }), part(box(0.085, 0.42, 0.035), knit, { at: [0.08, 1.24, 0.215], rot: [0.05, 0, 0.06] }), part(box(0.08, 0.3, 0.035), knit, { at: [0.0, 1.3, 0.225], rot: [0.05, 0, -0.1] }));
  const h = { limb: 3 }, y = 1.68, k = kind === 2 ? 1.16 : 1, H = (x, dy, z) => [x * k, y + dy * k, z * k];
  list.push(part(ball(0.135 * k, 14, 10), skin, { at: H(0, 0, 0), scale: [0.93, 1.08, 0.96], ...h }), part(ball(0.024, 6, 5), '#d08f70', { at: H(0, -0.012, 0.135), ...h }), part(ball(0.142 * k, 12, 8), hair, { at: H(0, 0.018, -0.028), scale: [0.97, 1.05, 0.93], ...h }));
  for (const s of [-1, 1]) list.push(part(ball(0.014 * k, 6, 5), '#1b1311', { at: H(s * 0.047, 0.026, 0.121), ...h }), part(ball(0.03 * k, 7, 5), '#e07f6a', { at: H(s * 0.068, -0.035, 0.103), scale: [1, 0.8, 0.5], ...h }));
  if (kind === 1) list.push(part(ball(0.13, 10, 8), hair, { at: H(0, -0.09, -0.07), scale: [1.05, 1.3, 0.75], ...h }));
  list.push(part(new THREE.SphereGeometry(0.152 * k, 14, 7, 0, 6.2832, 0, 1.62), knit, { at: H(0, 0.052, -0.012), scale: [1, 1.05, 1], ...h }), part(new THREE.TorusGeometry(0.146 * k, 0.026, 7, 18), ['#8d1c22', '#cfc3a8', '#c4851a'][kind], { at: H(0, 0.056, -0.012), rot: [Math.PI / 2, 0, 0], ...h }), part(ball(0.05 * k, 8, 6), '#f3ead8', { at: H(0, 0.235, -0.012), ...h }));
  return join(list);
}

export const sledge = () => join([
  ...[-1, 1].map((s) => part(box(0.05, 0.05, 1.15), '#8a5a30', { at: [s * 0.22, 0.05, 0] })), ...[-1, 1].map((s) => part(new THREE.TorusGeometry(0.15, 0.026, 5, 8, 2.4), '#8a5a30', { at: [s * 0.22, 0.2, 0.57], rot: [0, Math.PI / 2, 0] })),
  ...[-2, -1, 0, 1, 2].map((i) => part(box(0.56, 0.035, 0.12), '#b07a44', { at: [0, 0.27, i * 0.2] })), ...[-0.3, 0.3].map((z) => part(box(0.46, 0.2, 0.04), '#8a5a30', { at: [0, 0.16, z] })),
  part(lathe([[0, 0.28], [0.21, 0.28], [0.19, 0.6], [0.1, 0.82], [0, 0.83]], 9), '#2c6aa0', { at: [0, 0, -0.12] }), part(ball(0.13, 9, 7), '#d9a37f', { at: [0, 0.95, -0.12] }), part(ball(0.142, 9, 6), '#d8a11f', { at: [0, 1.0, -0.13] }), part(ball(0.045, 5, 4), '#fff', { at: [0, 1.15, -0.13] }),
  part(cyl(0.075, 0.07, 0.5, 6), '#20242e', { at: [0.09, 0.34, 0.18], rot: [1.5, 0, 0] }), part(cyl(0.075, 0.07, 0.5, 6), '#20242e', { at: [-0.09, 0.34, 0.18], rot: [1.5, 0, 0] }),
  part(cyl(0.012, 0.012, 1.5, 4), '#5b4632', { at: [0, 0.5, 1.28], rot: [1.22, 0, 0] }),
]);

export function car() {
  const body = new THREE.Shape(), top = new THREE.Shape();
  body.moveTo(-2, 0.34); body.lineTo(-2.02, 0.72); body.quadraticCurveTo(-1.98, 0.92, -1.6, 0.94); body.lineTo(1.05, 0.96); body.quadraticCurveTo(1.95, 0.9, 2.03, 0.68); body.lineTo(2.03, 0.34); body.closePath();
  top.moveTo(-1.72, 0.92); top.quadraticCurveTo(-1.5, 1.44, -1.05, 1.47); top.lineTo(0.15, 1.47); top.quadraticCurveTo(0.6, 1.42, 1.12, 0.94); top.closePath();
  const ext = (s, d, b) => { const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: 5 }); g.translate(0, 0, -d / 2); g.rotateY(-Math.PI / 2); return g; };
  const cap = new THREE.Shape(); cap.moveTo(-1.62, 1.1); cap.quadraticCurveTo(-1.5, 1.68, -1.0, 1.72); cap.lineTo(0.12, 1.72); cap.quadraticCurveTo(0.5, 1.64, 0.62, 1.36); cap.lineTo(0.1, 1.45); cap.lineTo(-1.1, 1.45); cap.closePath();
  const hood = new THREE.Shape(); hood.moveTo(0.95, 0.95); hood.quadraticCurveTo(1.05, 1.13, 1.4, 1.09); hood.quadraticCurveTo(1.95, 1.0, 1.98, 0.8); hood.lineTo(1.4, 0.9); hood.closePath();
  return join([
    part(ext(body, 1.5, 0.09), '#fff', { tint: 1 }), part(ext(top, 1.24, 0.08), '#0d131c'), part(ext(cap, 1.28, 0.08), '#e9f0fa'), part(ext(hood, 1.36, 0.06), '#e9f0fa'),
    ...[-1.25, 1.25].flatMap((z) => [-0.78, 0.78].map((x) => part(cyl(0.33, 0.33, 0.2, 14), '#0b0b0d', { at: [x, 0.33, z], rot: [0, 0, Math.PI / 2] }))),
    ...[-0.55, 0.55].map((x) => part(box(0.3, 0.13, 0.05), '#dfe6ee', { at: [x, 0.7, 2.1] })), ...[-0.55, 0.55].map((x) => part(box(0.3, 0.13, 0.05), '#7a0f12', { at: [x, 0.7, -2.1] })),
  ]);
}

export const lamp = () => join([
  part(lathe([[0, 0], [0.2, 0], [0.2, 0.12], [0.1, 0.3], [0.065, 0.42], [0.052, 1.6], [0.075, 1.66], [0.045, 1.72], [0.04, 3.7], [0.1, 3.78], [0, 3.8]], 8), '#15191d'),
  part(box(0.62, 0.035, 0.035), '#15191d', { at: [0, 3.35, 0] }), lit(part(new THREE.CylinderGeometry(0.2, 0.12, 0.46, 6, 5), '#ffb45e', { at: [0, 4.05, 0] }), [0, 3.98, 0], 6.5, 1.5, 0.3, 0.2), part(ball(0.05, 7, 5), '#ffe2a8', { at: [0, 3.98, 0], glow: 6 }),
  ...[0, 1, 2, 3, 4, 5].map((i) => part(box(0.022, 0.48, 0.022), '#15191d', { at: [Math.cos((i * Math.PI) / 3) * 0.17, 4.05, Math.sin((i * Math.PI) / 3) * 0.17], rot: [0, 0, 0] })),
  part(new THREE.ConeGeometry(0.29, 0.24, 6), '#15191d', { at: [0, 4.4, 0] }), part(ball(0.21, 8, 5), '#eef3fb', { at: [0, 4.44, 0], scale: [1.1, 0.55, 1.1] }), part(ball(0.045, 6, 4), '#15191d', { at: [0, 4.6, 0] }),
]);

export function stall() {
  const wood = '#6b4125', dark = '#452815';
  const planks = (w, h, d, at) => part(box(w, h, d), wood, { at });
  return join([
    planks(2.7, 0.95, 0.09, [0, 0.48, 1]), planks(2.7, 2.3, 0.09, [0, 1.15, -1]), planks(0.09, 2.3, 2, [-1.31, 1.15, 0]), planks(0.09, 2.3, 2, [1.31, 1.15, 0]),
    part(box(3, 0.09, 0.55), '#8a5a34', { at: [0, 0.98, 1.12] }), ...[-1.3, 1.3].map((x) => part(box(0.13, 2.35, 0.13), dark, { at: [x, 1.17, 1.02] })),
    lit(part(new THREE.BoxGeometry(2.5, 1.2, 0.03, 12, 6, 1), '#ffb868', { at: [0, 1.6, -0.93] }), [0, 2.1, -0.9], 1.9, 0.3, 1.5, 0), lit(part(new THREE.BoxGeometry(2.5, 0.04, 1.8, 10, 1, 6), '#e79a4c', { at: [0, 2.24, 0] }), [0, 2.24, 0.5], 1.5, 0.25, 1.5, 0), ...[0, 1].map((i) => part(box(2.4, 0.05, 0.3), dark, { at: [0, 1.32 + i * 0.44, -0.8] })), ...Array.from({ length: 14 }, (_, i) => part(ball(0.085, 6, 5), ['#b32a22', '#d6b04a', '#39613c', '#e6dcc8'][i % 4], { at: [-1.02 + (i % 7) * 0.34, 1.43 + Math.floor(i / 7) * 0.44, -0.78] })),
    ...[-1, 1].map((s) => part(box(1.86, 0.08, 2.9), '#fff', { at: [s * 0.79, 2.72, 0.1], rot: [0, 0, s * -0.56], tint: 1 })), ...[-1, 1].map((s) => part(box(1.84, 0.2, 2.86), '#edf3fc', { at: [s * 0.8, 2.87, 0.1], rot: [0, 0, s * -0.56] })),
    part(box(2.9, 0.26, 0.04), '#fff', { at: [0, 2.16, 1.36], tint: 1 }),
    ...[-2, -1, 0, 1, 2].map((i) => part(ball(0.13, 7, 5), ['#c2321f', '#e0a12a', '#7d3b1e', '#d9d2c0', '#2f6b3a'][i + 2], { at: [i * 0.48, 1.12, 1.12] })), ...[-1.5, -0.5, 0.5, 1.5].map((i) => part(new THREE.ConeGeometry(0.1, 0.2, 6), '#caa15c', { at: [i * 0.48, 1.12, 0.98] })),
    ...[-0.9, 0, 0.9].map((x) => part(ball(0.11, 8, 6), '#ffdf9a', { at: [x, 1.98, 0.7], glow: 4 })), foldedStar(0.3, '#ffc76a', 3.4, 0.9).translate(0, 3.42, 1.42),
  ]);
}

export function pyramid() {
  const list = [], wood = '#a8713d';
  for (let i = 0; i < 3; i++) {
    const r = 1.55 - i * 0.42, y = 0.9 + i * 1.35;
    list.push(part(cyl(r, r, 0.12, 20), wood, { at: [0, y, 0] }), part(cyl(r * 1.02, r * 1.02, 0.05, 20), '#c8362c', { at: [0, y - 0.05, 0] }));
    for (let k = 0; k < 8 - i * 2; k++) {
      const a = (k / (8 - i * 2)) * 6.283, x = Math.cos(a) * r * 0.76, z = Math.sin(a) * r * 0.76;
      list.push(part(new THREE.ConeGeometry(0.13, 0.55, 7), ['#b3262a', '#28527d', '#e3dcc8', '#2f6b3a'][k % 4], { at: [x, y + 0.33, z] }), part(ball(0.09, 7, 5), '#e2b38c', { at: [x, y + 0.68, z] }));
    }
  }
  list.push(part(cyl(0.07, 0.07, 5.2, 6), wood, { at: [0, 2.6, 0] }));
  for (let k = 0; k < 12; k++) { const a = (k / 12) * 6.283; list.push(part(box(1.75, 0.03, 0.42), '#c79358', { at: [Math.cos(a) * 1.05, 5.15, -Math.sin(a) * 1.05], rot: [0.5, 0, 0] })); const g = list.at(-1); g.translate(-Math.cos(a) * 1.05, 0, Math.sin(a) * 1.05); g.rotateY(a); g.translate(Math.cos(a) * 1.05, 0, -Math.sin(a) * 1.05); }
  return join(list);
}
export const pyramidFrame = () => join([
  part(cyl(1.9, 2, 0.75, 6), '#5b3a22', { at: [0, 0.37, 0] }), ...[0, 1, 2, 3, 4, 5].flatMap((i) => { const a = (i * Math.PI) / 3; return [part(cyl(0.05, 0.05, 4.2, 5), '#7b4d2b', { at: [Math.cos(a) * 1.45, 2.8, Math.sin(a) * 1.45], rot: [0, 0, 0] }), part(cyl(0.06, 0.06, 0.36, 7), '#f4e6c8', { at: [Math.cos(a) * 1.8, 0.94, Math.sin(a) * 1.8] }), part(ball(0.075, 6, 5), '#ffc15c', { at: [Math.cos(a) * 1.8, 1.2, Math.sin(a) * 1.8], scale: [1, 1.8, 1], glow: 6 })]; }),
]);

export const cat = () => {
  const f = '#15110f';
  return join([
    part(lathe([[0, 0], [0.16, 0.02], [0.17, 0.14], [0.11, 0.32], [0.07, 0.42], [0, 0.44]], 10), f), part(ball(0.1, 9, 7), f, { at: [0, 0.48, 0.03] }), ...[-1, 1].map((s) => part(new THREE.ConeGeometry(0.036, 0.09, 4), f, { at: [s * 0.055, 0.58, 0.02] })),
    ...[-1, 1].map((s) => part(ball(0.014, 5, 4), '#ffd34d', { at: [s * 0.036, 0.5, 0.122], glow: 1.6 })), part(new THREE.TorusGeometry(0.17, 0.028, 5, 10, 3.2), f, { at: [0.13, 0.05, 0.05], rot: [Math.PI / 2, 0, 0.6] }), ...[-1, 1].map((s) => part(cyl(0.03, 0.035, 0.24, 5), f, { at: [s * 0.05, 0.1, 0.13] })), part(ball(0.035, 6, 5), '#e8e2da', { at: [0, 0.33, 0.1] }),
  ]);
};

export function sleigh() {
  const red = '#a3161c', gold = '#d9a53a', list = [];
  const side = new THREE.Shape();
  side.moveTo(-1.5, 0.55); side.quadraticCurveTo(-1.75, 1.7, -1.35, 1.95); side.quadraticCurveTo(-0.95, 1.5, -0.5, 1.12); side.quadraticCurveTo(0.4, 0.98, 0.85, 1.15); side.quadraticCurveTo(1.25, 1.5, 1.5, 1.42); side.quadraticCurveTo(1.45, 0.65, 0.95, 0.5); side.closePath();
  const g = new THREE.ExtrudeGeometry(side, { depth: 1.15, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1, curveSegments: 6 });
  g.translate(0, 0, -0.575); g.rotateY(-Math.PI / 2);
  list.push(part(g, red));
  for (const s of [-1, 1]) {
    list.push(part(box(0.06, 0.06, 3), gold, { at: [s * 0.5, 0.18, 0] }), part(new THREE.TorusGeometry(0.4, 0.035, 5, 10, 2.5), gold, { at: [s * 0.5, 0.58, 1.48], rot: [0, Math.PI / 2, 0] }));
    for (const z of [-0.8, 0.5]) list.push(part(cyl(0.03, 0.03, 0.42, 5), gold, { at: [s * 0.5, 0.36, z] }));
    list.push(part(cyl(0.012, 0.012, 8.6, 4), '#6d4a22', { at: [s * 0.42, 1.0, 5.4], rot: [Math.PI / 2, 0, 0] }));
  }
  list.push(part(ball(0.62, 10, 8), '#6e4a2a', { at: [0, 1.65, -0.85], scale: [0.8, 0.95, 0.7] }), part(cyl(0.12, 0.2, 0.22, 8), '#6e4a2a', { at: [0, 2.25, -0.85] }), part(box(0.34, 0.34, 0.34), '#2b6b3b', { at: [0.32, 1.85, -0.5], rot: [0.2, 0.4, 0] }), part(box(0.28, 0.28, 0.28), '#d6b24a', { at: [-0.34, 1.9, -0.55], rot: [0, 0.7, 0.1] }));
  list.push(part(lathe([[0, 0.9], [0.4, 0.95], [0.44, 1.3], [0.3, 1.72], [0, 1.8]], 11), '#b5161d', { at: [0, 0.1, 0.2] }), part(cyl(0.45, 0.45, 0.09, 11), '#15110f', { at: [0, 1.35, 0.2] }), part(ball(0.2, 10, 8), '#e2ab88', { at: [0, 2.05, 0.24] }), part(ball(0.21, 9, 7), '#f4f2ee', { at: [0, 1.92, 0.34], scale: [0.95, 1, 0.62] }), part(new THREE.TorusGeometry(0.19, 0.06, 6, 12), '#f4f2ee', { at: [0, 2.17, 0.22], rot: [Math.PI / 2, 0, 0] }), part(new THREE.ConeGeometry(0.19, 0.46, 9), '#b5161d', { at: [0, 2.4, 0.16], rot: [-0.35, 0, 0] }), part(ball(0.075, 6, 5), '#f4f2ee', { at: [0, 2.6, 0.05] }), ...[-1, 1].map((s) => part(new THREE.CapsuleGeometry(0.1, 0.5, 3, 7), '#b5161d', { at: [s * 0.4, 1.62, 0.5], rot: [-1, 0, s * 0.2] })));
  list.push(part(ball(0.11, 8, 6), '#ffc872', { at: [0.62, 1.45, 1.2], glow: 7 }), part(ball(0.11, 8, 6), '#ffc872', { at: [-0.62, 1.45, 1.2], glow: 7 }));
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) list.push(...deer(s * 0.62, 3.3 + i * 2.35, i === 2 && s === 1));
  return join(list);
}
function deer(x, z, rudolph) {
  const f = '#7a4e2e', o = (at) => [at[0] + x, at[1] + 0.35, at[2] + z];
  return [
    part(new THREE.CapsuleGeometry(0.23, 0.72, 4, 9), f, { at: o([0, 0.98, 0]), rot: [Math.PI / 2, 0, 0] }), part(cyl(0.1, 0.16, 0.62, 7), f, { at: o([0, 1.32, 0.6]), rot: [0.5, 0, 0] }), part(new THREE.CapsuleGeometry(0.095, 0.24, 3, 7), f, { at: o([0, 1.62, 0.86]), rot: [1.25, 0, 0] }), part(ball(0.05, 6, 5), rudolph ? '#ff3a22' : '#1c1210', { at: o([0, 1.58, 1.06]), glow: rudolph ? 9 : 0 }),
    ...[-1, 1].flatMap((s) => [part(cyl(0.014, 0.026, 0.55, 4), '#c9ad84', { at: o([s * 0.17, 1.98, 0.7]), rot: [-0.35, 0, s * -0.5] }), part(cyl(0.01, 0.016, 0.3, 4), '#c9ad84', { at: o([s * 0.25, 2.05, 0.82]), rot: [0.9, 0, s * -0.3] }), part(cyl(0.01, 0.016, 0.26, 4), '#c9ad84', { at: o([s * 0.33, 2.2, 0.62]), rot: [-0.9, 0, s * -0.7] })]),
    ...[[-1, 0.38, 0.55], [1, 0.38, -0.5], [-1, -0.38, -0.5], [1, -0.38, 0.6]].map(([s, dz, r]) => part(cyl(0.032, 0.055, 0.82, 5), '#5f3b22', { at: o([s * 0.13, 0.52, dz + r * -0.32]), rot: [r, 0, 0] })), part(ball(0.07, 6, 5), '#efe7da', { at: o([0, 1.12, -0.62]) }), part(new THREE.TorusGeometry(0.2, 0.03, 5, 10), '#b5161d', { at: o([0, 1.2, 0.45]), rot: [0.6, 0, 0] }),
  ];
}

// A low wall of field stones with a round cap of snow.
export function stoneWall(l) {
  const rand = rng(8), list = [];
  for (let row = 0; row < 3; row++) for (let x = -l / 2 + (row % 2) * 0.2; x < l / 2 - 0.1;) {
    const w = Math.min(0.34 + rand() * 0.34, l / 2 - x), g = new THREE.SphereGeometry(1, 9, 7), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, ...[p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.sign(v) * Math.abs(v) ** 0.55 * (0.96 + 0.08 * Math.sin(i * 7.3 + x * 5))));
    g.computeVertexNormals();
    const c = 0.3 + rand() * 0.2; list.push(part(g, new THREE.Color(c * 1.03, c * 0.98, c * 0.93), { at: [x + w / 2, 0.15 + row * 0.29, (rand() - 0.5) * 0.05], scale: [w / 2, 0.155, 0.23] })); x += w + 0.015;
  }
  const cap = new THREE.CapsuleGeometry(0.24, l - 0.3, 5, 12, 12); cap.rotateZ(Math.PI / 2); const p = cap.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (0.62 + 0.14 * Math.sin(p.getX(i) * 2.3)));
  cap.computeVertexNormals();
  const drift = new THREE.CapsuleGeometry(0.5, l - 0.5, 6, 14, 14); drift.rotateZ(Math.PI / 2); drift.scale(1.04, 0.42, 1); const d = drift.attributes.position;
  for (let i = 0; i < d.count; i++) d.setY(i, d.getY(i) * (0.85 + 0.3 * Math.sin(d.getX(i) * 1.9 + 1)) - 0.06);
  drift.computeVertexNormals(); list.push(part(drift, '#cfd9ea'));
  list.push(part(cap, '#dfe7f4', { at: [0, 0.93, 0] }));
  return join(list);
}

// Far trees. Each tier of a fir is a star whose tips hang down like branches, with a smaller star of snow on it.
// The upward part of the normals decides how much snow the material puts on a face: none on the green, all on the white.
const tier = (r, h, y, color, up, turn, n = 7) => {
  const pos = [], nor = [], at = (i) => { const a = turn + (i * Math.PI) / n, out = i % 2 ? 0.62 : 1; return [Math.cos(a) * r * out, y + (i % 2 ? h * 0.2 : 0), Math.sin(a) * r * out]; };
  for (let i = 0; i < 2 * n; i++) for (const p of [[0, y + h, 0], at(i + 1), at(i)]) { pos.push(...p); const l = Math.hypot(p[0], p[2]) || 1, s = Math.sqrt(1 - up * up) / l; nor.push(p[0] * s, up, p[2] * s); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return part(g, color);
};
export const farFir = () => join([[1.5, 1.7, 0.4, '#16301f'], [1.22, 1.6, 1.25, '#1a3826'], [0.92, 1.5, 2.1, '#1f402c'], [0.6, 1.5, 2.95, '#244a33']].flatMap(([r, h, y, c], i) => [tier(r, h, y, c, 0.12, i * 0.7), tier(r * 0.8, h * 0.8, y + h * 0.24, '#a9bdd2', 0.62, i * 0.7 + 0.22, 5)]));
export const farTree = () => join([part(new THREE.CylinderGeometry(0.1, 0.17, 2, 4, 1, true), '#2b2019', { at: [0, 1, 0] }), part(new THREE.IcosahedronGeometry(1.25, 1), '#5f5a6a', { at: [0, 2.7, 0], scale: [1, 1.05, 1] })]);

export const chimney = () => join([part(box(0.72, 8, 0.72), '#fff', { at: [0, -4, 0], tint: 1 }), part(box(0.9, 0.14, 0.9), '#5a4a42', { at: [0, 0, 0] }), part(box(0.46, 0.1, 0.46), '#0c0a0a', { at: [0, 0.07, 0] }), ...[[0, 0.34], [0, -0.34], [0.34, 0], [-0.34, 0]].map(([x, z]) => part(box(x ? 0.26 : 0.94, 0.13, x ? 0.94 : 0.26), '#edf3fc', { at: [x, 0.13, z] }))]);

export const windowFrame = () => {
  const w = '#fff', t = { tint: 1 };
  return join([
    ...[-1, 1].map((k) => part(box(0.13, 1.16, 0.2), '#d9d2c6', { at: [k * 0.565, 0, 0.06] })), part(box(1.38, 0.15, 0.24), '#d9d2c6', { at: [0, 0.6, 0.07] }), part(box(1.32, 0.05, 0.3), '#e4ebf6', { at: [0, 0.695, 0.09] }),
    ...[-1, 1].map((k) => part(box(0.055, 1.04, 0.07), w, { at: [k * 0.475, 0, 0.04], ...t })), ...[-1, 1].map((k) => part(box(1, 0.055, 0.07), w, { at: [0, k * 0.49, 0.04], ...t })),
    part(box(0.06, 1, 0.07), w, { at: [0, 0, 0.045], ...t }), part(box(0.96, 0.04, 0.06), w, { at: [0, 0.2, 0.045], ...t }), part(box(1.42, 0.08, 0.32), '#b9b2a8', { at: [0, -0.58, 0.12] }), part(new THREE.CapsuleGeometry(0.075, 1.12, 3, 8), '#e6edf8', { at: [0, -0.525, 0.15], rot: [0, 0, Math.PI / 2], scale: [1, 1, 1.75] }),
  ]);
};
const pointed = (w, h, spring = 0.62) => { const s = new THREE.Shape(), y = -h + 2 * h * spring; s.moveTo(-w, -h); s.lineTo(-w, y); s.quadraticCurveTo(-w * 0.92, h * 0.78, 0, h); s.quadraticCurveTo(w * 0.92, h * 0.78, w, y); s.lineTo(w, -h); s.closePath(); return s; };
const unitUV = (g) => { const p = g.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) uv.set([p.getX(i) + 0.5, p.getY(i) + 0.5], i * 2); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g; };
export const lancetPane = () => unitUV(new THREE.ShapeGeometry(pointed(0.5, 0.5), 8));
export const lancetFrame = () => {
  const o = pointed(0.66, 0.545); o.holes.push(new THREE.Path(pointed(0.49, 0.495).getPoints(8)));
  const g = new THREE.ExtrudeGeometry(o, { depth: 0.26, bevelEnabled: false, curveSegments: 8 });
  return join([part(g, '#fff', { tint: 1, at: [0, 0, -0.02] }), part(box(0.07, 0.9, 0.1), '#fff', { tint: 1, at: [0, -0.04, 0.06] }), part(box(1.4, 0.03, 0.42), '#fff', { tint: 1, at: [0, -0.55, 0.13] }), part(box(1.36, 0.035, 0.4), '#e6edf8', { at: [0, -0.52, 0.14] })]);
};
export const rosePane = () => unitUV(new THREE.CircleGeometry(0.5, 28));
export const roseFrame = () => join([part(new THREE.TorusGeometry(0.53, 0.055, 7, 32), '#fff', { tint: 1, at: [0, 0, 0.05] }), ...[0, 1, 2, 3, 4, 5].map((i) => part(box(0.02, 1, 0.07), '#fff', { tint: 1, at: [0, 0, 0.05], rot: [0, 0, (i * Math.PI) / 6] }))]);
export const buttress = () => join([part(box(0.95, 0.66, 1.1), '#fff', { tint: 1, at: [0, 0.33, 0.55] }), part(box(0.8, 0.3, 0.72), '#fff', { tint: 1, at: [0, 0.8, 0.36] }), part(box(1.0, 0.035, 0.62), '#e6edf8', { at: [0, 0.672, 0.86], rot: [0.09, 0, 0] }), part(box(0.86, 0.03, 0.84), '#e6edf8', { at: [0, 0.96, 0.36], rot: [0.05, 0, 0] })]);
export const ledge = () => join([part(box(1, 0.2, 0.3), '#fff', { tint: 1, at: [0, 0, 0.1] }), part(box(1, 0.1, 0.18), '#fff', { tint: 1, at: [0, -0.14, 0.05] }), part(box(1, 0.09, 0.32), '#e6edf8', { at: [0, 0.14, 0.11] })]);
export const balcony = () => join([part(box(1.9, 0.12, 0.85), '#8d877e', { at: [0, 0, 0.42] }), part(box(1.86, 0.09, 0.8), '#e6edf8', { at: [0, 0.1, 0.42] }), ...[0.95].map((y) => part(box(1.9, 0.05, 0.05), '#fff', { tint: 1, at: [0, y, 0.82] })), ...Array.from({ length: 11 }, (_, i) => part(box(0.025, 0.9, 0.025), '#fff', { tint: 1, at: [-0.92 + i * 0.184, 0.5, 0.82] })), ...[-1, 1].map((s) => part(box(0.04, 0.05, 0.8), '#fff', { tint: 1, at: [s * 0.93, 0.95, 0.42] })), part(cyl(0.05, 0.05, 1.86, 6), '#e6edf8', { at: [0, 0.99, 0.82], rot: [0, 0, Math.PI / 2] })]);
export const dormer = () => {
  const face = new THREE.Shape([[-0.85, -0.9], [0.85, -0.9], [0.85, 0.75], [0, 1.45], [-0.85, 0.75]].map((p) => new THREE.Vector2(...p)));
  const g = new THREE.ExtrudeGeometry(face, { depth: 2.6, bevelEnabled: false }); g.translate(0, 0, -2.6);
  return join([part(g, '#fff', { tint: 1 }), ...[-1, 1].map((s) => part(box(1.24, 0.07, 2.9), '#3a2417', { at: [s * 0.5, 1.12, -1.2], rot: [0, 0, s * -0.69] })), ...[-1, 1].map((s) => part(box(1.26, 0.2, 2.94), '#e6edf8', { at: [s * 0.51, 1.27, -1.2], rot: [0, 0, s * -0.69] }))]);
};
export const shutters = () => join([-1, 1].flatMap((s) => [part(box(0.46, 1.06, 0.05), '#fff', { at: [s * 0.82, 0, 0.05], tint: 1 }), ...[-0.3, 0, 0.3].map((y) => part(box(0.34, 0.2, 0.02), '#fff', { at: [s * 0.82, y, 0.085], tint: 1 }))]));

export const door = () => join([
  part(box(1.08, 2.1, 0.08), '#fff', { at: [0, 1.15, 0.03], tint: 1 }), ...[-1, 1].map((s) => part(box(0.14, 2.3, 0.18), '#d8d2c6', { at: [s * 0.6, 1.2, 0.05] })), part(box(1.34, 0.16, 0.18), '#d8d2c6', { at: [0, 2.34, 0.05] }),
  ...[-0.24, 0.24].map((x) => lit(part(new THREE.BoxGeometry(0.34, 0.6, 0.03, 3, 6, 1), '#ffc074', { at: [x, 1.72, 0.08] }), [x, 1.58, 0.08], 2.1, 0.45, 0.42, 0)), part(box(0.34, 0.62, 0.03), '#fff', { at: [0.24, 0.72, 0.08], tint: 1 }), part(box(0.34, 0.62, 0.03), '#fff', { at: [-0.24, 0.72, 0.08], tint: 1 }), part(ball(0.045, 6, 5), '#d9a53a', { at: [0.42, 1.18, 0.12] }),
  part(box(1.7, 0.16, 0.8), '#77736f', { at: [0, 0.08, 0.4] }), part(box(1.85, 0.07, 0.85), '#4b2f1d', { at: [0, 2.66, 0.38], rot: [0.22, 0, 0] }), part(box(1.88, 0.2, 0.86), '#edf3fc', { at: [0, 2.79, 0.38], rot: [0.22, 0, 0] }),
]);
export function wreath() {
  const list = [part(new THREE.TorusGeometry(0.27, 0.09, 7, 18), '#1f4a2a')], rand = rng(5);
  for (let i = 0; i < 46; i++) { const a = rand() * 6.283, r = 0.27 + (rand() - 0.5) * 0.14; list.push(part(new THREE.ConeGeometry(0.03, 0.16, 4), rand() < 0.5 ? '#2a5c35' : '#183b21', { at: [Math.cos(a) * r, Math.sin(a) * r, 0.05 + rand() * 0.05], rot: [rand(), 0, a + (rand() - 0.5)] })); }
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283 + 0.3; list.push(part(ball(0.036, 6, 5), '#c81f26', { at: [Math.cos(a) * 0.27, Math.sin(a) * 0.27, 0.11] })); }
  list.push(...[-1, 1].map((s) => part(ball(0.1, 7, 5), '#c81f26', { at: [s * 0.09, -0.28, 0.11], scale: [1, 0.62, 0.45], rot: [0, 0, s * 0.4] })), ...[-1, 1].map((s) => part(box(0.07, 0.24, 0.02), '#c81f26', { at: [s * 0.06, -0.43, 0.11], rot: [0, 0, s * 0.22] })));
  return join(list);
}
export const icicle = () => { const g = new THREE.ConeGeometry(0.055, 1, 5); g.rotateX(Math.PI); g.translate(0, -0.5, 0); return g; };
export { box, cyl, ball, lathe, fromTris };
