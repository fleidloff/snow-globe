import * as THREE from '../vendor/three/three.module.js';
import * as P from './parts.js';
import { fir } from './fir.js';
import { U, SPAN, makeMaterials } from './materials.js';
import { paintMaps } from './maps.js';
import { FLOOR_R, GLASS_R, GLASS_Y, along, lineLength, splitFront } from './plan.js';
import { inRing, orientedBox, rng } from './geo.js';
import { seekView } from './view.js';
import { course, journey, noRoom, seekLast } from './journey.js';
import { roundWay, seekWay, skyline } from './santa.js';
import * as L from './models.js';
import { Boards } from './boards.js';
import { FRONT_WIDTH, MAJOR } from './landmarks.js';
import { joined, platformFor, trainTrack } from './train.js';

const { ShapeUtils, Vector2, Color, Matrix4, Vector3, Quaternion, Euler } = THREE;
const srgb = (c) => { const k = new Color(); k.setStyle(/^#[0-9a-f]{3,8}$|^[a-z]+$/i.test(c) ? c : '#cbb89a', THREE.SRGBColorSpace); return k; };
const GRID = 640;

class Mesh3 {
  constructor(extra) { this.lift = 0; this.a = { position: [], normal: [], ...Object.fromEntries(extra.map(([n]) => [n, []])) }; this.size = { position: 3, normal: 3, ...Object.fromEntries(extra) }; }
  v(p, n, extra) { this.a.position.push(p[0], p[1] + this.lift, p[2]); this.a.normal.push(...n); for (const k in extra) { const e = extra[k]; Array.isArray(e) ? this.a[k].push(...e) : this.a[k].push(e); } }
  build() {
    const g = new THREE.BufferGeometry();
    for (const k in this.a) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(this.a[k]), this.size[k]));
    return g;
  }
}

class Instances {
  constructor(landAt) { this.landAt = landAt; this.lift = null; this.sets = new Map(); this.m = new Matrix4(); this.q = new Quaternion(); this.e = new Euler(); }
  add(key, x, y, z, { a = 0, rx = 0, rz = 0, s = 1, color = '#ffffff', rise = 0.95, walk = [0, 0], pane = null, phase = 0, on = 0.1 + phase * 0.55 } = {}) {
    if (!this.sets.has(key)) this.sets.set(key, { m: [], iColor: [], rise: [], walk: [], pane: [], phase: [] });
    const o = this.sets.get(key), sc = Array.isArray(s) ? s : [s, s, s];
    this.m.compose(new Vector3(x, y + (this.lift ?? this.landAt(x, z)), z), this.q.setFromEuler(this.e.set(rx, a, rz, 'YXZ')), new Vector3(...sc));
    o.m.push(...this.m.elements);
    const c = color.isColor ? color : srgb(color);
    o.iColor.push(c.r, c.g, c.b); o.rise.push(rise); o.walk.push(...walk); o.phase.push(on);
    if (pane) o.pane.push(...pane);
  }
  mesh(key, geo, mat, { cast = true, receive = true, depth, need = ['rise', 'iColor', 'walk'] } = {}) {
    const o = this.sets.get(key);
    if (!o) return null;
    const n = o.rise.length, g = geo.clone();
    for (const k of need) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(o[k]), o[k].length / n));
    const mesh = new THREE.InstancedMesh(g, mat, n);
    mesh.instanceMatrix.array.set(o.m);
    mesh.frustumCulled = false; mesh.castShadow = cast; mesh.receiveShadow = receive;
    if (depth) mesh.customDepthMaterial = depth;
    return mesh;
  }
}

const COATS = ['#8e2a2c', '#27466b', '#355c3c', '#6b4a2e', '#3b3642', '#a8772c', '#5a2f55', '#24555c', '#b9ad9a'];
const DOORS = ['#5b1f1c', '#22432f', '#263c58', '#4a2d1a', '#6e4a22', '#30343c'];
const PAINT = ['#2f3b4d', '#7c1f22', '#8b8f94', '#1c1e22', '#c9ccd0', '#2e4a3a', '#a4672b', '#38506a'];
const WARM = new Color(2.7, 1.38, 0.52), RED = new Color(3.0, 0.3, 0.12), GOLD = new Color(3.2, 1.9, 0.6), BLUE = new Color(0.35, 0.8, 2.8), GREEN = new Color(0.35, 1.9, 0.4);

export class Town {
  constructor(plan, detail) {
    this.plan = plan; this.detail = detail; this.group = new THREE.Group(); this.disposables = [];
    this.M = makeMaterials(); this.lights = []; this.I = new Instances(plan.landAt); this.smokeAt = []; this.breath = []; this.top = Float32Array.from({ length: GRID * GRID }, (_, i) => plan.landAt(((i % GRID) + 0.5 - GRID / 2) * (SPAN / GRID), (Math.floor(i / GRID) + 0.5 - GRID / 2) * (SPAN / GRID)));
    this.single = [[], []];
    this.wall = new Mesh3([['color', 3], ['aWall', 4], ['eave', 1], ['rise', 1]]);
    this.roof = new Mesh3([['color', 3], ['rise', 1]]);
    this.snow = new Mesh3([['thick', 1], ['color', 3], ['rise', 1]]);
    this.rand = rng(plan.seed + 77);
  }

  // A generator, so that the page stays responsive while a large town is built.
  *build() {
    const { plan, I, M } = this;
    this.windows = [];
    let i = 0;
    for (const b of plan.buildings) { this.setLift(b.lift); this.building(b); if (++i % 12 === 0) yield; }
    this.setLift(null);
    yield;
    this.placeWindows();
    this.landmarks();
    this.props();
    yield;
    this.maps = paintMaps(plan, this.lights, this.detail > 0);
    yield;
    this.ground(); this.railway();
    const add = (geo, mat, depth, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; m.customDepthMaterial = depth; this.group.add(m); };
    add(this.wall.build(), M.wall, M.shadow);
    add(this.roof.build(), M.roof, M.shadow);
    add(this.snow.build(), M.snow, M.snowShadow);
    // All towers and clocks are one mesh for each material.
    this.single.forEach((list, snowy) => { if (list.length) { add(P.join(list), snowy ? M.prop : M.clean, M.shadow); for (const g of list) g.dispose(); } });
    yield;
    const fine = this.detail > 0;
    const firOf = (s) => fir(s, fine ? {} : { tiers: 9, per: 7, seg: 2 });
    const prop = (key, geo, mat = M.prop, opt = {}) => { const m = I.mesh(key, geo, mat, { depth: M.shadow, ...opt }); if (m) this.group.add(m); geo.dispose(); return m; };
    for (let k = 0; k < 3; k++) { prop('fir' + k, firOf(k + 11), M.tree, { depth: M.firShadow }); if (k < 2) prop('bare' + k, P.bareTree(k + 3)); }
    yield;
    prop('farFir', P.farFir()); prop('farTree', P.farTree());
    prop('frame', P.windowFrame(), M.prop, { cast: false }); prop('shutter', P.shutters(), M.prop, { cast: false });
    for (const [k, g] of [['pane', new THREE.PlaneGeometry(1, 1)], ['lancetPane', P.lancetPane()], ['rosePane', P.rosePane()]]) prop(k, g, M.pane, { cast: false, need: ['rise', 'pane'] });
    prop('lancetFrame', P.lancetFrame()); prop('roseFrame', P.roseFrame()); prop('buttress', P.buttress()); prop('ledge', P.ledge(), M.clean); prop('dormer', P.dormer()); prop('balcony', P.balcony()); prop('pipe', P.join([P.part(P.cyl(0.07, 0.07, 1, 7), '#fff', { at: [0, 0.5, 0], tint: 1 })]));
    if (plan.wall) prop('stoneWall', P.stoneWall(plan.wall.l), M.clean);
    prop('door', P.door()); prop('wreath', P.wreath(), M.clean, { cast: false }); prop('chimney', P.chimney()); prop('icicle', P.icicle(), M.ice, { cast: false, need: ['rise'] });
    prop('lamp', P.lamp(), M.clean); prop('car', P.car()); prop('snowman', P.snowman(), M.clean); prop('stall', P.stall(), M.clean); prop('cat', P.cat(), M.clean);
    for (const k of [0, 1, 2]) prop('person' + k, P.person(k), M.clean); prop('box', P.join([P.part(P.box(1, 1, 1), '#fff', { tint: 1 })]), M.prop);
    prop('gift', P.join([P.part(P.box(1, 1, 1), '#fff', { tint: 1 }), P.part(P.box(1.02, 1.02, 0.18), '#e6c15a'), P.part(P.box(0.18, 1.02, 1.02), '#e6c15a'), P.part(new THREE.TorusGeometry(0.16, 0.05, 5, 9), '#e6c15a', { at: [-0.12, 0.6, 0], rot: [0, 0.4, 0] }), P.part(new THREE.TorusGeometry(0.16, 0.05, 5, 9), '#e6c15a', { at: [0.12, 0.6, 0], rot: [0, -0.4, 0] })]), M.clean);
    this.walkers = [0, 1].map((k) => prop('walker' + k, P.person(k), M.clean)); this.sledges = prop('sledge', P.sledge(), M.clean);
    prop('bauble', P.join([P.part(P.ball(1, 12, 9), '#fff', { tint: 1 }), P.part(P.cyl(0.22, 0.22, 0.4, 6), '#d9b45a', { at: [0, 1.05, 0] })]), M.bauble, { cast: false });
    prop('bulb', new THREE.IcosahedronGeometry(1, fine ? 1 : 0), M.bulb, { cast: false, receive: false, need: ['rise', 'iColor', 'phase'] });
    if (plan.market?.centre) { prop('pyrFrame', P.pyramidFrame(), M.clean); this.pyramid = prop('pyramid', P.pyramid(), M.clean); }
    const t = plan.tree;
    prop('hero', fir(5, { h: t.h, r: t.r, tiers: fine ? 17 : 13, per: fine ? 15 : 11, seg: fine ? 4 : 3 }), M.hero, { depth: M.firShadow });
    prop('star', P.foldedStar(0.72, '#ffd67a', 4.6, 1.2), M.clean, { cast: false });
    prop('paperStar', P.join([P.foldedStar(0.62, '#ff9a48', 3.6, 0.55), P.part(P.cyl(0.018, 0.018, 0.5, 5), '#0c1410', { at: [0, 0.75, 0] }), P.part(P.cyl(0.05, 0.07, 0.1, 6), '#1a1512', { at: [0, 0.56, 0] })]), M.clean, { cast: false });
    for (const [k, make] of Object.entries(L.FRONTS)) prop(k, make(), M.clean);
    for (const k of ['turret', 'station', 'playground', 'goal', 'hoop', 'dome', 'gate', 'signPost']) prop(k, L[k](), M.clean);
    this.wagons = prop('wagon', L.wagon(), M.clean);
    this.boards = new Boards(plan.signs, this.plaque, plan.landAt); this.group.add(this.boards.group);
    this.santa = prop('santa', P.sleigh(), M.clean); this.santa.visible = false;
    this.smoke(); this.breathing();
    this.topTexture = new THREE.DataTexture(this.top, GRID, GRID, THREE.RedFormat, THREE.FloatType);
    this.topTexture.needsUpdate = true;
  }

  setLift(y) { this.I.lift = y; for (const m of [this.wall, this.roof, this.snow]) m.lift = y ?? 0; }

  building(b) {
    const { I, rand } = this, r = rng(b.seed + 9), n = b.ring.length, rise = b.delay * 0.95;
    const wallC = srgb(b.wall).lerp(new Color(0.5, 0.44, 0.36), b.colour ? 0.38 : 0.16), col = [wallC.r, wallC.g, wallC.b];
    const sid = b.church ? 4 : { plaster: 0, brick: 1, timber: 2, wood: 3 }[b.style], seed = r();
    const roofC = srgb(['#5a2c22', '#4a2620', '#38302f', '#6b3a28', '#2f3138'][Math.floor(r() * 5)]);
    const rc = [roofC.r, roofC.g, roofC.b], wood = [0.055, 0.032, 0.02];
    const flat = b.roof === 'flat', topY = flat ? b.eave + 0.35 : b.eave;
    const wallV = (p, nn, u, eave, c = col, id = sid, sd = seed) => this.wall.v(p, nn, { color: c, aWall: [u, p[1], id, sd], eave, rise });
    const E = b.ring.map((p, i) => { const q = b.ring[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]); return { p, q, l, d: [(q[0] - p[0]) / l, (q[1] - p[1]) / l], n: [(q[1] - p[1]) / l, -(q[0] - p[0]) / l] }; });
    for (const e of E) e.parts = splitFront(e.l, b, r).map((p, i) => {
      if (!i) return { ...p, col, sid, seed };
      const c = srgb(b.palette[Math.floor(r() * b.palette.length)]).lerp(new Color(0.5, 0.44, 0.36), 0.2);
      return { ...p, col: [c.r, c.g, c.b], sid: r() < 0.3 ? 1 : 0, seed: r() };
    });
    let u = 0;
    const quadWall = (ring, k) => {
      ring.forEach((p0, i) => {
        const q0 = ring[(i + 1) % ring.length], l = Math.hypot(q0[0] - p0[0], q0[1] - p0[1]);
        if (l < 1e-3) return;
        const dx = (q0[0] - p0[0]) / l, dz = (q0[1] - p0[1]) / l, nn = [dz, 0, -dx], y0 = b.base || -3.2;
        for (const s of k === 0 ? E[i].parts : [{ from: 0, to: l, col, sid, seed }]) {
          const p = [p0[0] + dx * s.from, p0[1] + dz * s.from], q = [p0[0] + dx * s.to, p0[1] + dz * s.to];
          const a = [q[0], y0, q[1]], c = [p[0], y0, p[1]], d = [p[0], topY, p[1]], e = [q[0], topY, q[1]];
          for (const [v, uu] of [[a, u + s.to], [c, u + s.from], [d, u + s.from], [a, u + s.to], [d, u + s.from], [e, u + s.to]]) wallV(v, nn, uu, topY, s.col, s.sid, s.seed);
        }
        u += l;
      });
    };
    [b.ring, ...b.holes].forEach(quadWall);

    if (flat) this.flatRoof(b, topY, rise, rc);
    else this.pitchedRoof(b, E, rise, rc, wood, col, sid, seed, r);
    this.raster(b);

    if (b.far) { this.farWindows(b, E, rise, r); return; }
    if (!b.base && b.area > 45 && !b.tower && (!flat || r() < 0.4)) {
      const peak = b.faces ? b.faces.flat().reduce((m, p) => (p[2] > m[2] ? p : m)) : [b.cx, b.cz, 0];
      for (let k = 0; k < (b.area > 170 ? 2 : 1); k++) {
        const f = 0.15 + r() * 0.35, e = E[Math.floor(r() * n)], x = peak[0] + (((e.p[0] + e.q[0]) / 2) - peak[0]) * f, z = peak[1] + (((e.p[1] + e.q[1]) / 2) - peak[1]) * f;
        if (!inRing(x, z, b.ring)) continue;
        const y0 = b.eave + b.rise * (1 - f) * 0.7 - 0.6, h = b.eave + b.rise + 0.9 - y0;
        I.add('chimney', x, y0 + h, z, { s: 0.95, a: Math.atan2(E[0].d[0], E[0].d[1]), color: b.style === 'brick' ? b.wall : '#7a4335', rise });
        if (r() < 0.75 && this.smokeAt.length < (this.detail > 0 ? 24 : 10)) this.smokeAt.push([x, b.lift + y0 + h * 1.1, z, rise]);
      }
    }
    if (b.door) {
      const d = b.door, a = Math.atan2(d.nx, d.nz), s = b.home ? 1.18 : 1;
      I.add('door', d.x, 0.02, d.z, { a, s, color: b.home ? '#8c1c1f' : DOORS[Math.floor(r() * 6)], rise });
      if (b.home || r() < 0.72) I.add('wreath', d.x + d.nx * 0.1, 1.42 * s, d.z + d.nz * 0.1, { a, s: b.home ? 1.45 : 1.05, rise });
      const lx = d.x - d.nz * 0.95 * s + d.nx * 0.25, lz = d.z + d.nx * 0.95 * s + d.nz * 0.25;
      I.add('bulb', lx, 2.2 * s, lz, { s: 0.11, color: WARM, rise, on: b.home ? 0.72 : 0.1 + r() * 0.4 });
      this.lights.push({ x: d.x + d.nx * 1.4, z: d.z + d.nz * 1.4, r: b.home ? 7 : 5, i: b.home ? 0.6 : 0.5 });
      if (b.home) for (const q of [-1, 1]) { I.add('fir1', d.x + d.nz * q * 1.75 + d.nx * 0.8, 0, d.z - d.nx * q * 1.75 + d.nz * 0.8, { s: 0.36, rise }); for (let k = 0; k < 12; k++) { const t = k / 12, an = k * 2.4; I.add('bulb', d.x + d.nz * q * 1.75 + d.nx * 0.8 + Math.cos(an) * 0.52 * (1 - t), 0.35 + t * 1.3, d.z - d.nx * q * 1.75 + d.nz * 0.8 + Math.sin(an) * 0.52 * (1 - t), { s: 0.035, color: WARM, rise, phase: t }); } }
    }
    const strung = !b.church && !b.base && (b.home || r() < 0.34), cols = r() < 0.7 ? [WARM] : [RED, GOLD, GREEN, BLUE];
    const beside = this.plan.buildings.filter((o) => o !== b && Math.hypot(o.cx - b.cx, o.cz - b.cz) < o.reach + b.reach + 3);
    for (const e of E) {
      const outside = (t, y, d = 0.8) => { const x = e.p[0] + e.d[0] * e.l * t + e.n[0] * d, z = e.p[1] + e.d[1] * e.l * t + e.n[1] * d; return Math.hypot(x, z) < FLOOR_R - 1.6 && !beside.some((o) => o.eave > y && o.base < y && Math.hypot(o.cx - x, o.cz - z) < o.reach + 1 && inRing(x, z, o.ring)); };
      const gabled = e.gable;
      if (!gabled && e.l > 1.2) {
        for (let s = 0.2; s < e.l; s += 0.16 + r() * 0.42) if (r() < 0.55 && outside(s / e.l, b.eave - 1)) { const o = flat ? 0.06 : 0.36; I.add('icicle', e.p[0] + e.d[0] * s + e.n[0] * o, topY - (flat ? 0.02 : 0.34 * (b.slope ?? 1)) - 0.05, e.p[1] + e.d[1] * s + e.n[1] * o, { s: [1, 0.18 + r() * r() * 0.95, 1], rise }); }
        if (strung) for (let s = 0.25; s < e.l; s += 0.55) if (outside(s / e.l, b.eave - 0.5)) I.add('bulb', e.p[0] + e.d[0] * s + e.n[0] * 0.42, topY - 0.36 * (b.slope ?? 1) - 0.1 - Math.abs(Math.sin(s * 1.6)) * 0.14, e.p[1] + e.d[1] * s + e.n[1] * 0.42, { s: 0.052, color: cols[Math.floor(s / 0.55) % cols.length], rise, phase: 0.2 + r() * 0.4 });
      }
      const a = Math.atan2(e.n[0], e.n[1]);
      const stone = b.church ? srgb(b.wall).lerp(new Color(0.62, 0.56, 0.46), 0.55) : null;
      const place = (key, t, y, o, more) => I.add(key, e.p[0] + e.d[0] * e.l * t + e.n[0] * o, y, e.p[1] + e.d[1] * e.l * t + e.n[1] * o, { a, rise, ...more });
      if (b.church) {
        const c = Math.floor((e.l - 0.6) / 4.1), h = Math.min(9, b.eave * 0.62);
        if (b.base) { const tall = Math.min(9, (b.eave - b.base) * 0.6); if (tall > 1.4) for (let k = 0; k < c; k++) if (outside((k + 0.5) / c, (b.base + b.eave) / 2)) this.window(e, (k + 0.5) / c, (b.base + b.eave) / 2, a, [1.5, tall], 4, rise, 1.15, stone, b); continue; }
        if (e.l > 1.4) { place('ledge', 0.5, topY - 0.16, 0, { s: [e.l + 0.3, 1.5, 1.2], color: stone }); place('ledge', 0.5, 1.15, 0, { s: [e.l + 0.2, 1.1, 0.9], color: stone }); }
        if (gabled && e.l > 5) this.window(e, 0.5, b.eave * 0.98, a, [Math.min(5, e.l * 0.4), Math.min(5, e.l * 0.4)], 6, rise, 1.2, stone, b, 1);
        const low = gabled && e.l > 5 ? b.eave * 0.42 : h;
        if (h > 1.4) for (let k = 0; k < Math.max(c, e.l > 2 ? 1 : 0); k++) { const t = (k + 0.5) / Math.max(c, 1); if (b.door?.edge === E.indexOf(e) && Math.abs((b.door.t - t) * e.l) < 2.4) continue; if (outside(t, 2)) this.window(e, t, b.eave * 0.18 + 0.9 + low / 2, a, [Math.min(1.5, e.l * 0.5), low], 4, rise, 1.15, stone, b); }
        if (c > 1) for (let k = 0; k <= c; k++) { const t = Math.min(1 - 0.55 / e.l, Math.max(0.55 / e.l, k / c)); if (outside(t, 1, 1.4) && !(b.home && b.door?.edge === E.indexOf(e) && Math.abs((b.door.t - t) * e.l) < 2.6)) place('buttress', t, 0, 0, { s: [1, b.eave * 0.84, 1.15], color: srgb(b.wall).lerp(new Color(0.5, 0.44, 0.36), 0.38) }); }
        continue;
      }
      if (e.l > 2.4 && b.area > 40) {
        if (!b.base && b.eave > 5.2 && b.style !== 'timber' && b.style !== 'wood') for (const p of e.parts) if (outside((p.from + p.to) / 2 / e.l, 3)) place('ledge', (p.from + p.to) / 2 / e.l, 3.12, 0, { s: [p.to - p.from, 0.7, 0.55], color: '#cfc6b6' });
        if (!gabled && b.style !== 'timber') place('ledge', 0.5, topY - (flat ? 0.12 : 0.3), 0, { s: [e.l + 0.1, 1, flat ? 1.1 : 0.7], color: '#cfc6b6' });
      }
      for (const p of b.base ? [] : e.parts.slice(1)) if (outside(p.from / e.l, 2, 0.3)) place('pipe', p.from / e.l, 0, 0.12, { s: [1, topY - 0.3, 1], color: '#4b4f52' });
      if (b.type === 'shed') continue;
      const trims = b.style === 'timber' ? ['#5a3b26'] : ['#efe9dc', '#e4dccb', '#5a3b26', '#dfe5e6'];
      e.parts.forEach((part, pi) => {
        const wide = part.to - part.from, grow = b.root.top > 26 ? 1.5 : 1, gap = (2.15 + ((part.seed * 7.3) % 1) * 0.75) * grow, count = Math.floor((wide - 0.35) / gap);
        if (count < 1) return;
        const trim = trims[Math.floor(part.seed * 53) % trims.length], sh = grow === 1 && part.sid !== 1 && b.shutter !== false && (part.seed * 3.7) % 1 > 0.5 && gap > 2.35, size = [(0.92 + ((part.seed * 11.1) % 1) * 0.24) * grow, (1.22 + ((part.seed * 5.9) % 1) * 0.42) * grow];
        const shutterC = ['#2f4d3a', '#6b2622', '#3c5468', '#6a4a2c'][Math.floor(part.seed * 37) % 4], shop = b.shop || (pi > 0 && b.eave > 8 && (part.seed * 17.7) % 1 > 0.62);
        const bay = b.eave > 7.5 && count > 2 && (part.seed * 23.3) % 1 > 0.6 ? Math.floor(count / 2) : -1;
        for (let y = b.base ? b.base + 1.3 * grow : 1.78, fl = b.base ? 1 : 0; y + 0.95 * grow < b.eave + (b.base ? 0.4 : 0); y += fl ? 2.9 * grow : 2.9 * (grow + 1) / 2, fl++) for (let k = 0; k < count; k++) {
          const t = (part.from + ((k + 0.5) / count) * wide) / e.l;
          if (fl === 0 && b.door?.edge === E.indexOf(e) && Math.abs((b.door.t - t) * e.l) < 1.75) continue;
          if (!outside(t, y)) continue;
          if (shop && fl === 0) { this.window(e, t, 1.55, a, [Math.min(1.9, wide / count - 0.4), 1.85], 5, rise, 1.1, '#4b2f1d', b); continue; }
          if (k === bay && fl > 0) place('balcony', t, y - 0.86, 0, { color: '#2b2f33' });
          const q = r(), lit = q < 0.62 || b.home ? 1 : 0;
          this.window(e, t, y, a, size, !lit ? 0 : r() < 0.5 ? 0 : r() < 0.52 ? 1 : r() < 0.62 ? 2 : 3, rise, lit ? 0.55 + r() * 0.5 : 0, trim, b, fl);
          if (sh) I.add('shutter', e.p[0] + e.d[0] * e.l * t, y, e.p[1] + e.d[1] * e.l * t, { a, s: [size[0], size[1] * 0.95, 1], color: shutterC, rise });
        }
      });
      if (!gabled && b.faces && b.rise > 2.7 && b.slope > 0.6 && e.l > 5.5 && b.area > 70) {
        const n2 = Math.max(1, Math.floor((e.l - 3) / 4.6)), d = 1.15 / b.slope;
        if (seed > 0.35) for (let k = 0; k < n2; k++) { const t = 0.5 + (k - (n2 - 1) / 2) * (4.6 / e.l); if (!outside(t, b.eave)) continue; const y = b.eave + d * b.slope + 0.55; place('dormer', t, y, -d, { color: wallC }); this.window({ ...e, p: [e.p[0] - e.n[0] * (d - 0.02), e.p[1] - e.n[1] * (d - 0.02)] }, t, y + 0.02, a, [0.86, 1.05], r() < 0.3 ? 2 : 0, rise, r() < 0.75 ? 0.9 : 0, trims[0], b); }
      }
      if (gabled && b.rise > 2.3 && outside(0.5, b.eave)) { this.window(e, 0.5, b.eave + b.rise * 0.33, a, [0.85, 1], r() < 0.5 ? 2 : 0, rise, r() < 0.7 ? 0.95 : 0, trims[0], b); }
    }
    if (b.tower) this.tower(b, rise, rand);
  }

  // The landmarks of the map get a model, more light, and a sign.
  landmarks() {
    const { plan, I } = this, size = (x, z) => 0.55 + 0.45 * plan.warp.slope(plan.warp.back(Math.hypot(x, z))), done = new Set();
    const put = (key, x, z, a, s, lift = null, y = 0) => { I.lift = lift; I.add(key, x, y, z, { a, s, rise: 0.9 }); I.lift = null; };
    for (const m of plan.marks) {
      const { b, front: f, type } = m, k = size(m.x, m.z);
      if (f && MAJOR.has(type)) this.lights.push({ x: f.x + f.nx * 2, z: f.z + f.nz * 2, r: 10, i: 0.75 });
      if (type === 'playground' && !b && !plan.wet(m.x, m.z) && plan.clearance(m.x, m.z) > 3 && plan.offRails(m.x, m.z, 5 * k) && Math.hypot(m.x, m.z) < FLOOR_R - 8) { put('playground', m.x, m.z, m.x, k); this.lights.push({ x: m.x, z: m.z, r: 6, i: 0.4 }); }
      if (!b || !f || done.has(b)) continue;
      const a = Math.atan2(f.nx, f.nz), roof = b.eave + b.rise, o = orientedBox(b.ring);
      if (L.FRONTS[type] && b !== plan.home) {
        done.add(b);
        // In the middle of the wall, and not higher than the house.
        put(type, f.mid[0] + f.nx * 0.05, f.mid[1] + f.nz * 0.05, a, Math.min(k, f.wall / FRONT_WIDTH[type], b.eave / 3.6), b.lift);
      }
      if ((type === 'school' || type === 'townhall') && inRing(o.cx, o.cy, b.ring)) put('turret', o.cx, o.cy, Math.atan2(o.ux, o.uy), type === 'school' ? 0.75 : 1.15, b.lift, b.faces ? roof - 1 : roof);
      // A room of prayer in a tall block of flats has no dome.
      if (type === 'mosque' && b.eave < 12) { done.add(b); const at = inRing(o.cx, o.cy, b.ring) ? [o.cx, o.cy] : [b.cx, b.cz], s = Math.min(3.4, Math.max(1.3, o.short * 0.3)); put('dome', ...at, 0, s, b.lift, b.faces ? roof - 0.6 * s : roof); }
      if (type === 'temple' && /buddh|shinto/.test(m.sub)) { done.add(b); const out = 4 * k; if (plan.clearance(f.x + f.nx * out, f.z + f.nz * out) > 1 && plan.offRails(f.x + f.nx * out, f.z + f.nz * out, 3 * k)) put('gate', f.x + f.nx * out, f.z + f.nz * out, a, k); }
    }
    for (const p of plan.pitches) {
      const { cx, cy, ux, uy, long, short } = p.box, sub = plan.marks.find((m) => m.type === 'pitch' && inRing(m.x, m.z, p.ring))?.sub ?? '', key = /basketball|multi/.test(sub) ? 'hoop' : /soccer/.test(sub) ? 'goal' : null;
      if (key && short > 4) for (const e of [-1, 1]) if (plan.offRails(cx + ux * e * long * 0.46, cy + uy * e * long * 0.46, 3)) put(key, cx + ux * e * long * 0.46, cy + uy * e * long * 0.46, Math.atan2(ux * e, uy * e), size(cx, cy));
    }
    const p = this.platform = platformFor(plan);
    if (p) { put('station', p.x, p.z, p.a, p.k); this.lights.push({ x: p.x, z: p.z, r: 11, i: 0.9 }); }
    for (const q of plan.signs) if (!q.bare) I.add('signPost', q.x, 0, q.z, { rise: 0.9 });
    const d = plan.door, h = plan.home;
    if (plan.number && h.door) this.plaque = { text: plan.number, x: d.x + d.nz * 1.25 + d.nx * 0.09, y: (h.lift ?? 0) + 2.05, z: d.z - d.nx * 1.25 + d.nz * 0.09, a: Math.atan2(d.nx, d.nz) };
  }

  // A dark band of sleepers with bright rails. Many far tracks side by side would melt into grey, so only those with room between them shine.
  railway() {
    const { plan } = this, pos = [], shining = [], at = (x, z) => [x, Math.max(0, this.groundAt(x, z)) + 0.09, z];
    for (const [n, line] of joined(plan.rails).entries()) for (let i = 1; i < line.length; i++) {
      const p = line[i - 1], q = line[i], l = Math.hypot(q[0] - p[0], q[1] - p[1]), far = plan.warp.slope(plan.warp.back(Math.hypot(...p)));
      if (l < 1e-3 || Math.max(Math.hypot(...p), Math.hypot(...q)) > FLOOR_R) continue;
      const nx = -(q[1] - p[1]) / l, nz = (q[0] - p[0]) / l;
      if (far <= 0.75) { if (shining.some((o) => o.n !== n && Math.hypot(o.x - p[0], o.z - p[1]) < 9 * far + 4)) continue; shining.push({ n, x: p[0], z: p[1] }); }
      for (const [off, w] of far > 0.75 ? [[-0.72, 0.08], [0.72, 0.08]] : [[0, 0.21]]) {
        const [a, b, c, d] = [[p, off - w], [p, off + w], [q, off + w], [q, off - w]].map(([o, s]) => at(o[0] + nx * s, o[1] + nz * s)); pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      }
    }
    if (pos.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, this.M.rail); m.frustumCulled = false; this.group.add(m); }
  }

  // One plane of light for each window. The frames would be too small to see.
  farWindows(b, E, rise, r) {
    if (b.type === 'shed') return;
    const grow = b.root.top > 26 ? 1.5 : 1, hall = b.type === 'hall' && b.eave < 7;
    for (const e of E) { const n = Math.floor(e.l / (hall ? 6 : 2.7 * grow)); for (let y = b.base + 1.7; y < b.eave - 0.5; y += hall ? 99 : 2.7 * grow) for (let k = 0; k < n; k++) if (r() < 0.8) this.windows.push({ far: true, x: e.p[0] + (e.d[0] * e.l * (k + 0.5)) / n, z: e.p[1] + (e.d[1] * e.l * (k + 0.5)) / n, nx: e.n[0], nz: e.n[1], y, a: Math.atan2(e.n[0], e.n[1]), size: [1.05 * grow, 1.4 * grow], kind: 0, rise, lit: 0.8 + r() * 0.6, floor: 1, lift: this.I.lift }); }
  }

  window(e, t, y, a, size, kind, rise, lit, trim, b, floor = 1) {
    this.windows.push({ x: e.p[0] + e.d[0] * e.l * t, z: e.p[1] + e.d[1] * e.l * t, nx: e.n[0], nz: e.n[1], y, a, size, kind, rise, lit, trim, floor, home: b.home, lift: this.I.lift });
  }

  placeWindows() {
    const { I, rand } = this, max = this.detail > 0 ? 5200 : 2200, framed = this.detail > 0 ? max : 560, far = this.windows.filter((w) => w.far);
    const list = this.windows.filter((w) => !w.far).concat(far.filter((_, i) => i % Math.ceil(far.length / (max * 2.4)) === 0)).map((w) => ({ w, d: Math.hypot(w.x - this.plan.door.x, w.z - this.plan.door.z) })).sort((p, q) => !!p.w.far - !!q.w.far || p.d - q.d);
    const near = list.length - list.filter((o) => o.w.far).length; list.splice(max, Math.max(0, near - max));
    for (const [i, { w, d }] of list.entries()) {
      I.lift = w.lift;
      const shape = w.kind === 4 ? 'lancet' : w.kind === 6 ? 'rose' : '';
      if (!w.far && (i < framed || shape)) I.add(shape ? shape + 'Frame' : 'frame', w.x, w.y, w.z, { a: w.a, s: [w.size[0], w.size[1], 1], color: w.trim, rise: w.rise });
      const at = w.home ? 0.64 + rand() * 0.07 : 0.04 + (1 - Math.min(1, d / 60)) * 0.42 + rand() * 0.13;
      I.add(shape ? shape + 'Pane' : 'pane', w.x + w.nx * 0.035, w.y, w.z + w.nz * 0.035, { a: w.a, s: [w.size[0], w.size[1], 1], rise: w.rise, pane: [rand(), at, w.kind, w.lit] });
      if (w.lit && (w.floor === 0 || w.kind > 3)) this.lights.push({ x: w.x + w.nx * 1.3, z: w.z + w.nz * 1.3, r: w.kind === 5 ? 4.6 : 3.2, i: w.kind === 5 ? 0.5 : 0.27, c: w.kind === 2 ? [255, 110, 50] : undefined });
    }
    I.lift = null;
  }

  flatRoof(b, y, rise, rc) {
    const all = [b.ring, ...b.holes];
    const tri = ShapeUtils.triangulateShape(b.ring.map((p) => new Vector2(...p)), b.holes.map((h) => h.map((p) => new Vector2(...p))));
    const pts = all.flat();
    for (const t of tri) {
      const [p, q, s] = t.map((i) => pts[i]);
      const up = (q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0]) < 0 ? [p, q, s] : [p, s, q];
      for (const v of up) { this.roof.v([v[0], y - 0.05, v[1]], [0, 1, 0], { color: rc, rise }); this.snow.v([v[0], y, v[1]], [0, 1, 0], { thick: 0.42, color: rc, rise }); }
    }
    for (const ring of all) this.skirt(ring.map((p) => [p[0], y - 0.04, p[1]]), 0.42, rise, true, rc);
  }

  skirt(pts, thick, rise, closed, rc = [0.2, 0.15, 0.14]) {
    const n = pts.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const p = pts[i], q = pts[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[2] - p[2]);
      if (l < 1e-3) continue;
      const nn = [(q[2] - p[2]) / l, 0, -(q[0] - p[0]) / l], o = 0.07;
      const P0 = [p[0] + nn[0] * o, p[1] - 0.05, p[2] + nn[2] * o], Q0 = [q[0] + nn[0] * o, q[1] - 0.05, q[2] + nn[2] * o];
      const low = [nn[0], -0.2, nn[2]], hi = [nn[0] * 0.6, 0.8, nn[2] * 0.6];
      for (const [v, t, m] of [[Q0, 0, low], [P0, 0, low], [p, thick, hi], [Q0, 0, low], [p, thick, hi], [q, thick, hi]]) this.snow.v(v, m, { thick: t, color: rc, rise });
    }
  }

  pitchedRoof(b, E, rise, rc, wood, col, sid, seed, r) {
    const n = E.length, { faces, eave, slope } = b, over = 0.34;
    const same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 5e-3;
    const dot = (p, q) => Math.abs(p.d[0] * q.d[0] + p.d[1] * q.d[1]);
    if (b.roof === 'gable') for (let i = 0; i < n; i++) {
      const prev = (i + n - 1) % n, next = (i + 1) % n;
      if (faces[i].length !== 3 || E[i].l > (b.church ? 22 : 15) || E[prev].gable || E[next].gable || dot(E[i], E[prev]) > 0.3 || dot(E[i], E[next]) > 0.3) continue;
      const apex = faces[i][2];
      E[i].gable = { apex, mid: [(E[i].p[0] + E[i].q[0]) / 2, (E[i].p[1] + E[i].q[1]) / 2, apex[2]] };
    }
    const corner = (i) => {
      const a = E[(i + n - 1) % n], c = E[i], k = 1 + a.n[0] * c.n[0] + a.n[1] * c.n[1], f = over / Math.max(k, 0.45);
      return [c.p[0] + (a.n[0] + c.n[0]) * f, eave - over * slope, c.p[1] + (a.n[1] + c.n[1]) * f];
    };
    const tip = (g, e) => [g.mid[0] + e.n[0] * over, eave + g.mid[2] * slope, g.mid[1] + e.n[1] * over];
    b.roofTris = [];
    faces.forEach((f, i) => {
      if (E[i].gable) return;
      const A = E[(i + 1) % n], B = E[(i + n - 1) % n], pts = [corner(i), corner((i + 1) % n)];
      for (const s of f.slice(2)) {
        const ga = A.gable && same(A.gable.apex, s), gb = B.gable && same(B.gable.apex, s);
        const shared = faces.filter((o) => o.slice(2).some((q) => same(q, s))).length > 3;
        const own = [s[0], eave + s[2] * slope, s[1]];
        if (ga) pts.push(tip(A.gable, A));
        if ((!ga && !gb) || (shared && ga !== gb)) pts.push(own);
        if (gb) pts.push(tip(B.gable, B));
      }
      const out = E[i].n, L = Math.hypot(slope, 1), fn = [(out[0] * slope) / L, 1 / L, (out[1] * slope) / L];
      const d = E[i].d, flat2 = pts.map((p) => new Vector2(p[0] * d[0] + p[2] * d[1], p[0] * out[0] + p[2] * out[1]));
      const tri = ShapeUtils.triangulateShape(flat2, []);
      for (const t of tri) {
        const [p, q, s] = t.map((k) => pts[k]);
        const up = (q[0] - p[0]) * (s[2] - p[2]) - (q[2] - p[2]) * (s[0] - p[0]) < 0 ? t : [t[0], t[2], t[1]];
        b.roofTris.push(up.map((k) => pts[k]));
        for (const k of up) {
          this.roof.v([pts[k][0], pts[k][1] + 0.03, pts[k][2]], fn, { color: rc, rise });
          const low = k < 2, m = low ? [fn[0] + out[0] * 0.55, fn[1], fn[2] + out[1] * 0.55] : [fn[0] * 0.45, fn[1] + 0.35, fn[2] * 0.45], ml = Math.hypot(...m);
          this.snow.v([pts[k][0], pts[k][1] + 0.06, pts[k][2]], m.map((v) => v / ml), { thick: 0.36, color: rc, rise });
        }
      }
      this.skirt([pts[0], pts[1]], 0.36, rise, false, rc);
      const side = (p, q, e) => { const nn = [e.n[0], 0, e.n[1]], lo = 0.2; for (const [v, t] of [[p, 0], [q, 0], [q, 1], [p, 0], [q, 1], [p, 1]]) { this.snow.v([v[0] + nn[0] * 0.04, v[1] + 0.02, v[2] + nn[2] * 0.04], nn, { thick: t ? 0.36 : 0, color: rc, rise }); this.roof.v([v[0] + nn[0] * 0.02, v[1] + (t ? 0.05 : -lo), v[2] + nn[2] * 0.02], nn, { color: wood, rise }); } };
      if (A.gable) side(pts[1], pts[2], A);
      if (B.gable) side(pts.at(-1), pts[0], B);
      const w = [[E[i].p[0], eave - 0.02, E[i].p[1]], [E[i].q[0], eave - 0.02, E[i].q[1]]];
      const lo = (p) => [p[0], p[1] - 0.13, p[2]];
      for (const v of [w[0], w[1], lo(pts[1]), w[0], lo(pts[1]), lo(pts[0])]) this.roof.v(v, [0, -1, 0], { color: wood, rise });
      for (const v of [lo(pts[1]), lo(pts[0]), pts[0], lo(pts[1]), pts[0], pts[1]]) this.roof.v(v, [out[0], 0, out[1]], { color: wood, rise });
    });
    for (const e of E) {
      if (!e.gable) continue;
      const nn = [e.n[0], 0, e.n[1]], top = [e.gable.mid[0], eave + e.gable.mid[2] * slope, e.gable.mid[1]];
      const wallV = (p, u) => this.wall.v(p, nn, { color: col, aWall: [u, p[1], sid, seed], eave: eave + b.rise + 1, rise });
      wallV([e.q[0], eave, e.q[1]], e.l); wallV([e.p[0], eave, e.p[1]], 0); wallV(top, e.l / 2);
      if (b.step) this.stepGable(b, e, rise, col, sid, seed, nn);
    }
  }

  stepGable(b, e, rise, col, sid, seed, nn) {
    const steps = 4, half = e.l / 2 + 0.05, H = b.rise + 0.7, d = 0.36;
    for (let i = 0; i < steps; i++) {
      const w = half * (1 - i / (steps + 0.6)), y0 = b.eave + (H * i) / steps - (i ? 0 : 0.3), y1 = b.eave + (H * (i + 1)) / steps;
      const at = (u, y, o) => [e.p[0] + e.d[0] * (e.l / 2 + u) + e.n[0] * o, y, e.p[1] + e.d[1] * (e.l / 2 + u) + e.n[1] * o];
      const quad = (pts, m) => [0, 1, 2, 0, 2, 3].forEach((k) => this.wall.v(pts[k], m, { color: col, aWall: [pts[k][0] + pts[k][2], pts[k][1], sid === 2 ? 0 : sid, seed], eave: b.eave + H + 1, rise }));
      quad([at(w, y0, d), at(-w, y0, d), at(-w, y1, d), at(w, y1, d)], nn); quad([at(-w, y0, -0.05), at(w, y0, -0.05), at(w, y1, -0.05), at(-w, y1, -0.05)], nn.map((v) => -v));
      for (const s of [-1, 1]) { const m = [e.d[0] * s, 0, e.d[1] * s], q = [at(w * s, y0, d), at(w * s, y0, -0.05), at(w * s, y1, -0.05), at(w * s, y1, d)]; quad(s > 0 ? [q[1], q[0], q[3], q[2]] : q, m); }
      const cap = [at(-w - 0.06, y1, d + 0.06), at(w + 0.06, y1, d + 0.06), at(w + 0.06, y1, -0.1), at(-w - 0.06, y1, -0.1)];
      for (const k of [0, 2, 1, 0, 3, 2]) this.snow.v(cap[k], [0, 1, 0], { thick: 0.26, color: col, rise });
      this.skirt(cap.slice().reverse().map((p) => [p[0], p[1], p[2]]), 0.26, rise, true); this.skirt(cap, 0.26, rise, true);
    }
  }

  tower(b, rise, rand) {
    const T = b.tower, { I } = this, stone = srgb(b.wall), col = [stone.r, stone.g, stone.b];
    if (T.small) {
      const y = b.eave + b.rise - 0.3, s = T.s;
      const cup = P.lathe([[0, 0], [1.0, 0], [0.9, 0.5], [0.62, 0.7], [0.62, 1.9], [0.95, 2.0], [0.9, 2.5], [0.45, 3.1], [0.16, 3.4], [0.05, 4.4], [0, 4.45]], 8);
      this.custom(P.join([P.part(cup, '#d9d2c2', { at: [T.x, y, T.z], scale: s }), P.part(P.box(0.08 * s, 1.1 * s, 0.08 * s), '#d9a53a', { at: [T.x, y + 4.8 * s, T.z] }), P.part(P.box(0.6 * s, 0.08 * s, 0.08 * s), '#d9a53a', { at: [T.x, y + 4.95 * s, T.z] })]), rise);
      for (let k = 0; k < 4; k++) I.add('bulb', T.x + Math.cos(k * 1.57 + 0.4) * 0.66 * s, y + 1.35 * s, T.z + Math.sin(k * 1.57 + 0.4) * 0.66 * s, { s: 0.13 * s, color: WARM, rise, phase: 0.3 });
      this.bell = { x: T.x, y: y + s, z: T.z };
      return;
    }
    const { s, h, top, a } = T, hs = s / 2, ca = Math.cos(a), sa = Math.sin(a);
    const at = (x, y, z) => [T.x + x * ca + z * sa, y, T.z - x * sa + z * ca];
    const dirs = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    dirs.forEach(([nx, nz], k) => {
      const nn = [nx * ca + nz * sa, 0, -nx * sa + nz * ca], tx = nz, tz = -nx;
      const c = (u, y) => at(nx * hs + tx * u, y, nz * hs + tz * u);
      for (const [u, y] of [[-hs, -1], [hs, -1], [hs, h], [-hs, -1], [hs, h], [-hs, h]]) this.wall.v(c(u, y), nn, { color: col, aWall: [u + k * s, y, b.style === 'brick' || b.wall === '#a88f74' ? 1 : 0, 0.3], eave: h, rise });
      const face = Math.atan2(nn[0], nn[2]);
      const w = c(0, h - s * 0.62), v = c(0, h * 0.55);
      if (v[1] > b.eave) this.windows.push({ x: v[0], y: v[1], z: v[2], nx: nn[0], nz: nn[2], a: face, size: [s * 0.2, s * 0.5], kind: 0, rise, lit: 0.9, trim: '#8d8577', floor: 1, lift: b.lift });
      this.windows.push({ x: w[0], y: w[1], z: w[2], nx: nn[0], nz: nn[2], a: face, size: [s * 0.32, s * 0.62], kind: 0, rise, lit: 1.3, trim: '#8d8577', floor: 1, lift: b.lift });
      const q = c(0, h - s * 1.42), clock = P.join([P.part(P.cyl(s * 0.24, s * 0.24, 0.12, 24), '#f3e7c8', { rot: [Math.PI / 2, 0, 0], glow: 0.55 }), P.part(new THREE.TorusGeometry(s * 0.24, 0.06, 5, 24), '#2a211a'), P.part(P.box(0.07, s * 0.19, 0.05), '#17120f', { at: [0, s * 0.08, 0.08] }), P.part(P.box(0.07, s * 0.13, 0.05), '#17120f', { at: [-s * 0.045, s * 0.04, 0.08], rot: [0, 0, 0.9] })]);
      if (q[1] > b.eave + 1) { clock.rotateY(face); clock.translate(q[0] + nn[0] * 0.05, q[1], q[2] + nn[2] * 0.05); this.custom(clock, rise); } else clock.dispose();
    });
    const cor = P.box(s + 0.7, 0.4, s + 0.7); cor.rotateY(a); cor.translate(T.x, h, T.z);
    const list = [P.part(cor, '#cfc6b4')], H = top - h, copper = '#3d6257';
    if (T.onion) {
      const o = P.lathe([[hs * 1.3, 0], [hs * 1.2, H * 0.05], [hs * 0.75, H * 0.12], [hs * 0.72, H * 0.17], [hs * 1.12, H * 0.27], [hs * 1.16, H * 0.36], [hs * 0.8, H * 0.48], [hs * 0.36, H * 0.58], [hs * 0.3, H * 0.66], [hs * 0.36, H * 0.7], [hs * 0.12, H * 0.8], [0.05, H * 0.95], [0, H]], 16);
      list.push(P.part(o, copper, { at: [T.x, h, T.z] }));
    } else {
      const c = new THREE.ConeGeometry(hs * 1.38, H, 8); c.rotateY(a + 0.39);
      list.push(P.part(c, '#3a3f49', { at: [T.x, h + H / 2, T.z] }));
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const p = at(x * hs * 0.92, h + 0.8, z * hs * 0.92); list.push(P.part(new THREE.ConeGeometry(s * 0.13, s * 0.7, 6), '#3a3f49', { at: p })); }
    }
    list.push(P.part(P.ball(0.24, 9, 7), '#d9a53a', { at: [T.x, top + 0.1, T.z] }), P.part(P.box(0.1, 1.7, 0.1), '#d9a53a', { at: [T.x, top + 0.9, T.z] }), P.part(P.box(0.8, 0.1, 0.1), '#d9a53a', { at: [T.x, top + 1.15, T.z] }));
    this.custom(P.join(list), rise, true);
    this.stamp(T.x, T.z, hs, b.lift + h + H * 0.35);
    this.bell = { x: T.x, y: h - s * 0.6, z: T.z };
  }

  custom(geo, rise, snowy = false) {
    geo.translate(0, this.I.lift ?? 0, 0);
    const n = geo.attributes.position.count;
    geo.setAttribute('rise', new THREE.BufferAttribute(new Float32Array(n).fill(rise), 1));
    geo.setAttribute('iColor', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); geo.setAttribute('walk', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    this.single[+snowy].push(geo);
  }

  stamp(x, z, r, y) {
    const g = SPAN / GRID;
    for (let j = Math.floor((z - r) / g + GRID / 2); j <= (z + r) / g + GRID / 2; j++) for (let i = Math.floor((x - r) / g + GRID / 2); i <= (x + r) / g + GRID / 2; i++) if (i >= 0 && j >= 0 && i < GRID && j < GRID) this.top[j * GRID + i] = Math.max(this.top[j * GRID + i], y);
  }

  raster(b) {
    const g = SPAN / GRID, xs = b.ring.map((p) => p[0]), zs = b.ring.map((p) => p[1]);
    const tris = b.roofTris ?? [];
    for (let j = Math.floor(Math.min(...zs) / g + GRID / 2); j <= Math.max(...zs) / g + GRID / 2; j++) for (let i = Math.floor(Math.min(...xs) / g + GRID / 2); i <= Math.max(...xs) / g + GRID / 2; i++) {
      const x = (i + 0.5 - GRID / 2) * g, z = (j + 0.5 - GRID / 2) * g;
      if (i < 0 || j < 0 || i >= GRID || j >= GRID || !inRing(x, z, b.ring) || b.holes.some((h) => inRing(x, z, h))) continue;
      let y = b.eave + 0.4; const lift = b.lift;
      for (const [p, q, s] of tris) {
        const det = (q[2] - s[2]) * (p[0] - s[0]) + (s[0] - q[0]) * (p[2] - s[2]);
        const u = ((q[2] - s[2]) * (x - s[0]) + (s[0] - q[0]) * (z - s[2])) / det, v = ((s[2] - p[2]) * (x - s[0]) + (p[0] - s[0]) * (z - s[2])) / det;
        if (u >= -0.01 && v >= -0.01 && u + v <= 1.01) { y = u * p[1] + v * q[1] + (1 - u - v) * s[1] + 0.35; break; }
      }
      this.top[j * GRID + i] = Math.max(this.top[j * GRID + i], y + lift);
    }
  }

  // True if a camera at this point would stand inside a stall, a tree, a car or a person.
  blocked(x, y, z) {
    const { plan } = this, up = y - plan.landAt(x, z), near = (o, r, h) => up < h && Math.hypot(o.x - x, o.z - z) < r;
    return this.heightAt(x, z) + 0.6 > y || near(plan.tree, plan.tree.r + 1.2, plan.tree.h) || plan.trees.some((t) => near(t, 1.9 * t.s, 5.5 * t.s)) || plan.cars.some((c) => near(c, 2.6, 2.2)) || plan.lamps.some((l) => near(l, 0.9, 5)) ||
      [...plan.people, ...plan.snowmen].some((p) => near(p, 1.3, 2.4)) || !!plan.market?.stalls.some((s) => near(s, 2.7, 3.9)) || (!!plan.market?.centre && near(plan.market, 3, 6)) || (!!plan.wall && near(plan.wall, 2.6, 2));
  }

  // The view at the door. With a film also its last picture and the whole way.
  *findView(aspect, film = !!this.film) {
    const houses = (x, z) => this.heightAt(x, z), blocked = noRoom(this.plan, houses, (x, y, z) => this.blocked(x, y, z));
    this.shape = aspect; this.best = yield* this.plan.home.door ? seekView(this.plan, aspect, houses, blocked) : seekLast(this.plan, aspect, houses, blocked, true);
    if (!film) return;
    this.last = yield* seekLast(this.plan, aspect, houses, blocked); yield;
    this.film = journey(this.plan, aspect, houses, this.best, this.last);
  }

  heightAt(x, z) {
    const g = SPAN / GRID, i = Math.floor(x / g + GRID / 2), j = Math.floor(z / g + GRID / 2);
    return i < 0 || j < 0 || i >= GRID || j >= GRID ? 0 : this.top[j * GRID + i];
  }

  props() {
    const { plan, I, rand } = this;
    const light = (x, z, r, i, c) => this.lights.push({ x, z, r, i, c });
    for (const t of plan.trees) I.add(t.far ? (t.fir ? 'farFir' : 'farTree') : t.fir ? 'fir' + t.kind : 'bare' + (t.kind % 2), t.x, 0, t.z, { a: t.a, s: t.hedge ? [t.s * 1.5, t.s * 0.75, t.s * 1.5] : t.s, rise: 0.3 + 0.6 * rand() });
    plan.trees.filter((t) => t.fir && !t.far).slice(0, 7).forEach((t) => { I.lift = plan.landAt(t.x, t.z); for (let k = 0; k < 34; k++) { const f = k / 34, an = k * 2.4; I.add('bulb', t.x + Math.cos(an) * 1.6 * t.s * (1 - f), (0.7 + f * 4.3) * t.s, t.z + Math.sin(an) * 1.6 * t.s * (1 - f), { s: 0.05, color: WARM, phase: rand() }); } I.lift = null; light(t.x, t.z, 5, 0.3); });
    for (const l of plan.lamps) { I.add('lamp', l.x, 0, l.z, { a: l.a, rise: 0.85 }); light(l.x, l.z, 11.5, 0.8); }
    for (const c of plan.cars) I.add('car', c.x, 0, c.z, { a: c.a, s: 0.95 + c.seed * 0.08, color: PAINT[Math.floor(c.seed * 8)], rise: 0.8 });
    for (const s of plan.snowmen) I.add('snowman', s.x, -0.05, s.z, { a: s.a, s: s.s });
    for (const p of plan.people) {
      const kind = p.s < 0.8 ? 2 : p.seed * 7 % 1 < 0.5 ? 0 : 1, y = plan.landAt(p.x, p.z);
      I.add('person' + kind, p.x, 0, p.z, { a: p.a, s: p.s, color: COATS[Math.floor(p.seed * 9)], walk: [0, 0.1 + p.seed] });
      this.breath.push([p.x, y + 1.64 * p.s, p.z, Math.sin(p.a), Math.cos(p.a), p.seed]);
    }
    plan.walkers.forEach((w, i) => { I.add('walker' + (i % 2), 0, 0, 0, { color: COATS[Math.floor(w.seed * 9)], walk: [6.2 * Math.abs(w.speed), w.seed * 9] }); if (w.sledge) I.add('sledge', 0, 0, 0); });

    for (const g of plan.garlands) {
      I.lift = 0;
      const n = Math.max(6, Math.round(Math.hypot(g.b[0] - g.a[0], g.b[2] - g.a[2]) / 0.5)), sag = 0.075 * n * 0.5;
      const at = (t) => [g.a[0] + (g.b[0] - g.a[0]) * t, g.a[1] - sag * 4 * t * (1 - t) * 0.6, g.a[2] + (g.b[2] - g.a[2]) * t];
      for (let i = 0; i <= n; i++) {
        const p = at(i / n), q = at(Math.min(1, (i + 1) / n));
        I.add('bulb', p[0], p[1] - 0.08, p[2], { s: 0.075, color: WARM, rise: 0.8, phase: rand() * 0.7 });
        if (i < n) { const l = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); I.add('box', (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2, { a: Math.atan2(q[0] - p[0], q[2] - p[2]), rx: -Math.asin((q[1] - p[1]) / l), s: [0.025, 0.025, l], color: '#0c1410', rise: 0.8 }); }
      }
      if (g.star) { const m = at(0.5); I.add('paperStar', m[0], m[1] - 1, m[2], { a: Math.atan2(g.b[2] - g.a[2], -(g.b[0] - g.a[0])), rise: 0.8 }); }
      light(g.mx, g.mz, 7.5, 0.42);
    }
    I.lift = plan.landAt(plan.tree.x, plan.tree.z);

    const t = plan.tree;
    I.add('hero', t.x, 0, t.z, { rise: 0.02 });
    I.add('star', t.x, t.h + 0.45, t.z, { rise: 0.02, s: 0.55 + t.r * 0.18, walk: [-0.95, 0], a: Math.atan2(plan.door.nx, plan.door.nz) });
    const N = Math.round(60 + t.r * 62);
    for (let i = 0; i < N; i++) {
      const f = ((i + 0.5) / N) ** 0.8 * 0.95, a = i * 2.39996, r = (t.r * (1 - f) ** 0.86 + 0.13) * 1.0, y = 0.72 + (t.h - 1) * f ** 0.95 - r * 0.32;
      I.add('bulb', t.x + Math.cos(a) * r, Math.max(0.5, y) + 0.16, t.z + Math.sin(a) * r, { s: [0.05, 0.085, 0.05], color: WARM, rise: 0.02, on: 0.76 + f * 0.17 });
      if (i % 2) { const a2 = a + 0.5; I.add('bauble', t.x + Math.cos(a2) * r * 0.97, Math.max(0.45, y) - 0.12, t.z + Math.sin(a2) * r * 0.97, { s: 0.1 + rand() * 0.05, color: ['#c0161c', '#d9a326', '#c0161c', '#e8e4da'][i % 4], rise: 0.02 }); }
    }
    for (let i = 0; i < 9; i++) { const a = rand() * 6.28, r = t.r * (0.55 + rand() * 0.4), s = 0.4 + rand() * 0.4; I.add('gift', t.x + Math.cos(a) * r, s / 2 - 0.03, t.z + Math.sin(a) * r, { a: rand() * 3, s, color: ['#9e1b22', '#1f4f34', '#27456e', '#efe6d2'][i % 4], rise: 0.05 }); }
    light(t.x, t.z, 9 + t.r * 3.5, 0.8);
    I.lift = null;

    if (plan.wall) {
      const w = plan.wall; I.lift = plan.landAt(w.x, w.z);
      I.add('stoneWall', w.x, w.low, w.z, { a: w.a });
      I.add('cat', w.x + Math.cos(w.a) * 0.8, 1.03 + w.low, w.z - Math.sin(w.a) * 0.8, { a: w.a, s: 1.25 });
      I.lift = null;
    }
    const mk = plan.market;
    if (mk) {
      mk.stalls.forEach((s, i) => {
        I.add('stall', s.x, 0, s.z, { a: s.a, color: ['#a3262a', '#2f5d3c', '#b98a2c', '#7a2230'][Math.floor(s.seed * 4)], rise: 0.5 + 0.3 * s.seed });
        light(s.x + Math.sin(s.a) * 2.2, s.z + Math.cos(s.a) * 2.2, 6.5, 0.85);
        const o = mk.stalls[(i + 1) % mk.stalls.length], l = Math.hypot(o.x - s.x, o.z - s.z);
        if (l < 9) for (let k = 0; k <= 14; k++) { const f = k / 14; I.add('bulb', s.x + (o.x - s.x) * f, 3.4 - 1.1 * 4 * f * (1 - f) * 0.5, s.z + (o.z - s.z) * f, { s: 0.06, color: WARM, rise: 0.8, phase: rand() * 0.6 }); }
      });
      if (mk.centre) { I.add('pyrFrame', mk.x, 0, mk.z, { rise: 0.5 }); I.add('pyramid', mk.x, 0, mk.z, { rise: 0.5 }); light(mk.x, mk.z, 9, 0.8); }
    }
    this.track = trainTrack(plan, this.platform);
    if (this.track) for (let i = 0; i < 3; i++) I.add('wagon', 0, 0, 0, { rise: 0.9 });
    I.add('santa', 0, 0, 0, { rise: 0 });
  }

  ground() {
    const { maps, plan } = this, soft = (x, z, c) => { let s = 0; for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) s += maps.maskAt(x + i * 0.6, z + j * 0.6, c); return s / 25; }, n = this.detail > 0 ? 300 : 180, { x: cx, z: cz } = plan.hub;
    // The net is fine near the home and coarse at the edge.
    const line = (i, c) => { const t = (2 * i) / n - 1, u = 0.42 * t + 0.58 * t ** 3; return c + u * (u < 0 ? SPAN / 2 + c : SPAN / 2 - c); }, step = line(n, 0) - line(n - 1, 0);
    const h = (x, z) => {
      const r = Math.hypot(x, z), road = soft(x, z, 0), wet = soft(x, z, 1) * (1 - Math.min(1, road * 2));
      const hills = (Math.sin(x * 0.21 + 1.3) * Math.cos(z * 0.17) + Math.sin(x * 0.09 - z * 0.13)) * 0.13 + 0.12;
      const bank = Math.max(0, (r - FLOOR_R + 5) / 5) ** 2 * 1.7 * (1 - wet * 0.6);
      return Math.max(-0.05, hills * (1 - road)) * (1 - wet) - wet * 0.95 + bank + plan.landAt(x, z);
    };
    this.groundAt = h;
    const pos = [], idx = [], id = new Int32Array((n + 1) * (n + 1)).fill(-1);
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      let x = line(i, cx), z = line(j, cz);
      const r = Math.hypot(x, z);
      if (r > FLOOR_R + 1.8 + step) continue;
      if (r > FLOOR_R + 1.8) { x *= (FLOOR_R + 1.8) / r; z *= (FLOOR_R + 1.8) / r; }
      id[j * (n + 1) + i] = pos.length / 3;
      pos.push(x, h(x, z), z);
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = id[j * (n + 1) + i], b = id[j * (n + 1) + i + 1], c = id[(j + 1) * (n + 1) + i], d = id[(j + 1) * (n + 1) + i + 1]; if (Math.min(a, b, c, d) >= 0) idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, this.M.ground); m.receiveShadow = true; m.frustumCulled = false;
    this.group.add(m);
  }

  smoke() {
    if (!this.smokeAt.length) return;
    const pos = [], seed = [], rise = [];
    for (const [x, y, z, r] of this.smokeAt) for (let i = 0; i < 16; i++) { pos.push(x, y, z); seed.push(i / 16 + this.rand() * 0.04, this.rand()); rise.push(r); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('seed', new THREE.BufferAttribute(new Float32Array(seed), 2)); g.setAttribute('rise', new THREE.BufferAttribute(new Float32Array(rise), 1));
    const m = new THREE.Points(g, this.M.smoke); m.frustumCulled = false; m.renderOrder = 3;
    this.group.add(m);
  }

  breathing() {
    if (!this.breath.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.breath.flatMap((b) => b.slice(0, 3))), 3)); g.setAttribute('way', new THREE.BufferAttribute(new Float32Array(this.breath.flatMap((b) => b.slice(3))), 3));
    const m = new THREE.Points(g, this.M.breath); m.frustumCulled = false; m.renderOrder = 4;
    this.group.add(m);
  }

  // Makes this town the one the shared shaders read from.
  activate() {
    U.uHome.value.set(this.plan.hub.x, this.plan.hub.z); U.uLightMap.value = this.maps.light; U.uMask.value = this.maps.mask; U.uRelief.value = this.maps.relief; U.uAO.value = this.maps.ao;
  }

  startSanta(t, yaw) { if (!this.santaRun) this.santaRun = { t0: t, ...roundWay(yaw, this.rand() < 0.5 ? 1 : -1) }; }

  // Seeks a way for the views ahead, a little in each frame, so the sleigh starts lead seconds later. found(way) gets null if there is none. After too long it takes the best so far.
  seekSanta(t, ahead, { lead = 1, ...want }, found) {
    const town = this, houses = (x, z) => this.heightAt(x, z), side = this.rand() < 0.5 ? 1 : -1;
    const it = (function* () { if (!town.air) { const tops = course(town.plan, houses); yield; town.air = { tops, walls: skyline(town.plan, houses) }; yield; } return yield* seekWay((s) => ahead(s + lead), town.shape, town.air, side, want); })();
    this.santaSeek = { it, found, t0: t + lead };
  }
  seekOn(t) {
    const end = performance.now() + 4, { it, found, t0 } = this.santaSeek; let r;
    do r = it.next(); while (!r.done && performance.now() < end);
    if (!r.done && t < t0) return;
    this.santaSeek = null; const way = r.value ?? null; if (way) this.santaRun = { t0, ...way }; found(way);
  }

  // The moment that a visitor with reduced motion sees all the time: the train is in the middle of its way.
  get still() { return this.track ? (34 + lineLength(this.track) / 2) / 5 : 0; }

  update(t, calm = false) {
    const m = new Matrix4(), q = new Quaternion(), p = new Vector3(), s = new Vector3(), e = new Euler();
    let si = 0;
    this.plan.walkers.forEach((w, i) => {
      const L = lineLength(w.line), u = (((w.at + t * w.speed * 0.8) % (2 * L)) + 2 * L) % (2 * L), back = u > L, d = back ? 2 * L - u : u;
      const dir = (w.speed > 0) !== back ? 1 : -1;
      const f = pointOn(w.line, d), k = 0.86 + w.seed * 0.2, ox = -f.dz * w.off, oz = f.dx * w.off, a = Math.atan2(f.dx * dir, f.dz * dir);
      m.compose(p.set(f.x + ox, this.plan.landAt(f.x + ox, f.z + oz) + 0.02, f.z + oz), q.setFromEuler(e.set(0, a, 0)), s.setScalar(k));
      this.walkers[i % 2].setMatrixAt(i >> 1, m);
      if (w.sledge) { const b = pointOn(w.line, Math.max(0, Math.min(L, d - dir * 1.95))); m.compose(p.set(b.x + ox, this.plan.landAt(b.x + ox, b.z + oz) + 0.02, b.z + oz), q.setFromEuler(e.set(0, a, 0)), s.setScalar(1)); this.sledges.setMatrixAt(si++, m); }
    });
    for (const w of this.walkers) if (w) w.instanceMatrix.needsUpdate = true;
    if (this.sledges) this.sledges.instanceMatrix.needsUpdate = true;
    if (this.track) {
      const L = lineLength(this.track), far = 34, u = ((t * 5) % (2 * (L + 2 * far))) - far, back = u > L + far, head = back ? 2 * L + far * 2 - u - far : u;
      for (let i = 0, d = head; i < 3; i++) {
        // It grows out of the edge of the globe, and goes back into it.
        const f = pointOn(this.track, Math.max(0, Math.min(L, d))), k = 0.45 + 0.35 * this.plan.warp.slope(this.plan.warp.back(Math.hypot(f.x, f.z))), on = Math.max(0.0001, Math.min(1, d / 6, (L - d) / 6));
        m.compose(p.set(f.x, this.plan.landAt(f.x, f.z) + 0.1, f.z), q.setFromEuler(e.set(0, Math.atan2(f.dx, f.dz), 0)), s.setScalar(k * on)); this.wagons.setMatrixAt(i, m);
        d -= (back ? -1 : 1) * 13.6 * k;
      }
      this.wagons.instanceMatrix.needsUpdate = true;
    }
    if (this.pyramid) { m.compose(p.set(this.plan.market.x, this.plan.landAt(this.plan.market.x, this.plan.market.z), this.plan.market.z), q.setFromEuler(e.set(0, t * 0.5, 0)), s.setScalar(1)); this.pyramid.setMatrixAt(0, m); this.pyramid.instanceMatrix.needsUpdate = true; }
    if (calm) this.santaRun = this.santaSeek = null; else if (this.santaSeek) this.seekOn(t);
    const run = this.santaRun?.t0 <= t ? this.santaRun : null;
    this.santa.visible = !!run;
    if (run) {
      const f = (t - run.t0) / run.secs;
      if (f >= 1) { this.santaRun = null; this.santa.visible = false; return; }
      const at = (g) => new Vector3(...run.at(g));
      const c = at(f), n = at(f + 0.01).sub(c).normalize(), soon = run.slow ? 9 : 27, size = run.size * Math.min(1, f * soon, (1 - f) * soon);
      m.compose(c, q.setFromEuler(e.set(-Math.asin(n.y), Math.atan2(n.x, n.z), Math.sin(f * 18) * 0.06, 'YXZ')), s.setScalar(Math.max(0.001, size)));
      this.santa.setMatrixAt(0, m); this.santa.instanceMatrix.needsUpdate = true;
      this.santaAt = c;
    }
  }

  dispose() {
    this.group.traverse((o) => { o.geometry?.dispose(); o.isInstancedMesh && o.dispose(); });
    Object.values(this.M).forEach((m) => m.dispose()); this.boards?.dispose();
    if (this.maps) for (const k of ['mask', 'relief', 'ao', 'light']) this.maps[k].dispose();
    this.topTexture?.dispose();
    this.group.removeFromParent();
  }
}

export function pointOn(line, d) {
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d <= l || i === line.length - 1) { const t = l ? Math.min(1, d / l) : 0; return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, dx: (b[0] - a[0]) / (l || 1), dz: (b[1] - a[1]) / (l || 1) }; }
    d -= l;
  }
}
export { GRID, GLASS_R, GLASS_Y, along, orientedBox };
