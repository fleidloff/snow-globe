// The name signs: boards on posts inside the globe, and up to three labels over the still globe.
import * as THREE from '../vendor/three/three.module.js';
import { halves } from './plate.js';
import { FLOOR_R, GLASS_R, GLASS_Y } from './plan.js';
import { fitLabels, isKnown } from './signs.js';
import { U } from './materials.js';
import { t } from './i18n.js';

const SLOT = [512, 128], LOOK = { street: ['#17304f', '#f6ecd2', '#c9a86a'], water: ['#2a6078', '#f4f7f2', '#a9d3dc'], other: ['#f1e4c4', '#3b2414', '#a8772c'] };
// The font of the app has no Greek and no Cyrillic. The Japanese fonts have both, but with letters as wide as a sign, so they come last.
const FACE = '"EB Garamond", "Noto Serif", Georgia, "Times New Roman", "Hiragino Mincho ProN", serif';

function paint(texts) {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 1024;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const width = (s, px) => { g.font = `600 ${px}px ${FACE}`; return g.measureText(s).width; };
  const slots = texts.map(({ text, type }, i) => {
    const x = (i % 2) * SLOT[0], y = (i >> 1) * SLOT[1], room = SLOT[0] - 44, one = Math.min(80, (80 * room) / width(text, 80));
    // A long name goes on two lines. It is never cut.
    const pair = one < 60 && halves(text).map((p) => ({ p, px: Math.min(54, (54 * room) / Math.max(width(p[0], 54), width(p[1], 54))) })).sort((a, b) => b.px - a.px)[0], two = pair && pair.px > one * 0.8;
    const px = two ? pair.px : one, lines = two ? pair.p : [text], w = Math.min(SLOT[0] - 4, Math.max(...lines.map((s) => width(s, px))) + 40), [back, ink, rim] = LOOK[type] ?? LOOK.other;
    g.fillStyle = back; g.beginPath(); g.roundRect(x + (SLOT[0] - w) / 2, y + 3, w, SLOT[1] - 6, 14); g.fill();
    g.strokeStyle = rim; g.lineWidth = 4; g.beginPath(); g.roundRect(x + (SLOT[0] - w) / 2 + 7, y + 10, w - 14, SLOT[1] - 20, 9); g.stroke();
    g.fillStyle = ink; g.font = `600 ${px}px ${FACE}`;
    lines.forEach((s, k) => g.fillText(s, x + SLOT[0] / 2, y + 66 + (two ? (k - 0.5) * 50 : 0)));
    return { uv: [(x + (SLOT[0] - w) / 2) / 1024, 1 - (y + SLOT[1]) / 1024, w / 1024, SLOT[1] / 1024], wide: w / SLOT[1], two };
  });
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter;
  return { map, slots };
}

const material = (map, label) => new THREE.ShaderMaterial({
  transparent: true, side: THREE.DoubleSide, depthFunc: label ? THREE.AlwaysDepth : THREE.LessEqualDepth, uniforms: { ...U, uMap: { value: map } },
  vertexShader: 'attribute vec4 slot; attribute float seen; varying vec2 vUv; varying float vSeen,vStem; void main(){ vUv=slot.xy+uv*slot.zw; vStem=step(slot.z,0.); vSeen=seen; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D uMap; uniform float uLights; varying vec2 vUv; varying float vSeen,vStem; void main(){ vec4 c=mix(texture2D(uMap,vUv),vec4(.9,.72,.4,.8),vStem); c.a*=vSeen; if(c.a<.03) discard; gl_FragColor=vec4(c.rgb*(${label ? '.35+.5*uLights' : '.12+.55*uLights'}),c.a); }`,
});

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), TURN = 0.61;
// The part of the glass, from its middle, in which a text is not bent.
const CLEAR = 0.88;
const near = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Boards {
  // signs stand on posts. plaque is the number at the door: { text, x, y, z, a }.
  constructor(signs, plaque, landAt) {
    this.signs = signs; this.plaque = plaque; this.group = new THREE.Group();
    const texts = signs.map((s) => ({ text: s.post ? `${s.name} · ${s.metres} m ${t.sides[Math.round(12 - s.a / (Math.PI / 4)) % 8]}` : s.name, type: s.type }));
    if (plaque) texts.push({ text: plaque.text, type: 'other' });
    this.texts = texts.slice(0, signs.length).map((s) => s.text);
    const { map, slots } = paint(texts); this.map = map; this.slots = slots;
    this.at = signs.map((s) => new THREE.Vector3(s.x, landAt(s.x, s.z), s.z));
    // Outside, the label of a landmark beyond the edge stands at the edge, on the side where it is.
    this.feet = signs.map((s, i) => { if (!s.post) return this.at[i]; const x = Math.sin(s.a) * (FLOOR_R - 4), z = Math.cos(s.a) * (FLOOR_R - 4); return new THREE.Vector3(x, landAt(x, z), z); }); this.shown = signs.map(() => 0);
    // The own street first, then the best landmark, a main road or a water.
    this.first = signs.map((s, i) => i).filter((i) => isKnown(signs[i])).slice(0, 8); this.last = new Map(); this.shift = new Map();
    const make = (n, label) => { const g = new THREE.PlaneGeometry(1, 1), m = new THREE.InstancedMesh(g, material(map, label), n); g.setAttribute('slot', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); g.setAttribute('seen', new THREE.InstancedBufferAttribute(new Float32Array(n).fill(1), 1)); m.frustumCulled = false; m.renderOrder = label ? 6 : 2; this.group.add(m); return m; };
    this.boards = make(Math.max(1, texts.length), false); slots.forEach((s, i) => this.boards.geometry.attributes.slot.setXYZW(i, ...s.uv));
    this.labels = make(Math.max(1, this.first.length * 2), true); this.first.forEach((i, k) => this.labels.geometry.attributes.slot.setXYZW(this.first.length + k, ...slots[i].uv));
    if (!texts.length) this.boards.visible = false;
    if (!this.first.length) this.labels.visible = false;
  }

  // camera: the camera of the scene. yaw: the turn of the globe. home: a point that stays free.
  // names: how many names the film shows from above now, or nothing outside the film.
  update({ camera, yaw, inside, height, aspect, home, names }) {
    const eye = camera.position.clone().applyAxisAngle(Y, -yaw), up = U.uRise.value > 0.9 ? 1 : 0.0001;
    this.signs.forEach((s, i) => {
      if (s.bare) { this.boards.setMatrixAt(i, M.makeScale(0, 0, 0)); return; }
      const { wide, two } = this.slots[i], h = two ? 1.25 : 0.95, p = this.at[i], to = Math.atan2(eye.x - p.x, eye.z - p.z);
      if (s.post) { const a = s.a - Math.PI / 2, face = Math.abs(near(to - a)) < Math.PI / 2 ? a : a + Math.PI, w = wide * h; M.compose(new THREE.Vector3(p.x + Math.sin(s.a) * (w / 2 + 0.1), p.y + 2.9, p.z + Math.cos(s.a) * (w / 2 + 0.1)), Q.setFromAxisAngle(Y, face), new THREE.Vector3(w, h, 1).multiplyScalar(up)); }
      else { const face = Math.abs(near(to - s.a)) < Math.PI / 2 ? s.a : s.a + Math.PI, a = face + Math.max(-TURN, Math.min(TURN, near(to - face))); M.compose(new THREE.Vector3(p.x + Math.sin(a) * 0.12, p.y + 2.75, p.z + Math.cos(a) * 0.12), Q.setFromAxisAngle(Y, a), new THREE.Vector3(wide * h, h, 1).multiplyScalar(up)); }
      this.boards.setMatrixAt(i, M);
    });
    const q = this.plaque;
    if (q) { const s = this.slots.at(-1); M.compose(new THREE.Vector3(q.x, q.y, q.z), Q.setFromAxisAngle(Y, q.a), new THREE.Vector3(Math.max(0.62, s.wide * 0.52), 0.52, 1).multiplyScalar(up)); this.boards.setMatrixAt(this.signs.length, M); }
    this.boards.instanceMatrix.needsUpdate = true;

    const film = names !== undefined, show = film ? Math.min(1, names) : U.uLights.value > 0.8 ? 1 - Math.min(1, inside * 4) : 0;
    this.labels.visible = this.first.length > 0 && (show > 0 || this.shown.some((v) => v > 0.02));
    // The names that one can read now, for the text of the page. Inside, those are the boards.
    this.names = show || U.uLights.value <= 0.8 ? [] : this.texts;
    if (!this.labels.visible) return;
    // The labels lie in a plane through the middle of the glass, facing the camera, and are measured there in css pixels.
    const toCamera = camera.matrixWorldInverse.clone().multiply(M.makeRotationY(yaw)), base = toCamera.clone().invert(), middle = new THREE.Vector3(0, GLASS_Y, 0).applyMatrix4(toCamera), far = film ? 60 : -middle.z;
    const unit = (2 * Math.tan((camera.fov * Math.PI) / 360) * far) / height, flat = (p) => { const v = p.clone().applyMatrix4(toCamera), k = far / -v.z / unit; return { x: v.x * k, y: -v.y * k }; };
    // Near the edge the glass bends what is behind it, so the text keeps away from there.
    const circle = film ? { x: 0, y: 0, r: height * 0.42, wide: (height * aspect) / 2 - 6 } : { ...flat(new THREE.Vector3(0, GLASS_Y, 0)), r: (CLEAR * GLASS_R * far) / Math.sqrt(Math.max(1, middle.lengthSq() - GLASS_R ** 2)) / unit };
    if (!film) circle.r = Math.min(circle.r, (height * aspect) / 2 - 6);
    const boxes = this.first.map((i, k) => { const { wide, two } = this.slots[i], h = two ? 38 : 27; return { i, k, far: this.signs[i].lead, ...flat(this.feet[i]), w: wide * h + 6, h: h + 4, last: this.last.get(i) }; });
    const c = flat(home), fit = fitLabels(film ? boxes.slice(0, names) : boxes, { circle, most: film ? 5 : undefined, blocked: [{ cx: c.x, cy: c.y, w: 40, h: 44 }] });
    this.last = new Map(fit.map((b) => [b.i, b.place]));
    if (show) this.names = fit.map((b) => this.signs[b.i].name);
    const seen = this.labels.geometry.attributes.seen, n = this.first.length;
    const lay = (at, x, y, turn, w, h) => this.labels.setMatrixAt(at, M.compose(new THREE.Vector3(x * unit, -y * unit, -far), Q.setFromAxisAngle(Z, turn), new THREE.Vector3(w * unit, h * unit, 1)).premultiply(base));
    for (const b of boxes) {
      const hit = fit.find((o) => o.i === b.i), v = this.shown[b.i] + ((show && hit ? 1 : 0) - this.shown[b.i]) * 0.12; this.shown[b.i] = v;
      // A new place is reached softly, and at once if the label was not to be seen.
      const s = this.shift.get(b.i) ?? { x: 0, y: -40 }; if (hit) { const e = v < 0.15 ? 1 : 0.12; s.x += (hit.cx - b.x - s.x) * e; s.y += (hit.cy - b.y - s.y) * e; } this.shift.set(b.i, s);
      const foot = s.y + b.h / 2 - 2, long = Math.hypot(s.x, foot);
      seen.setX(b.k, v * 0.8); seen.setX(n + b.k, v);
      lay(b.k, b.x + s.x / 2, b.y + foot / 2, Math.atan2(-s.x, -foot), 1.2, long); lay(n + b.k, b.x + s.x, b.y + s.y, 0, b.w - 6, b.h - 4);
    }
    seen.needsUpdate = true; this.labels.instanceMatrix.needsUpdate = true;
  }

  dispose() { this.map.dispose(); for (const m of [this.boards, this.labels]) { m.geometry.dispose(); m.material.dispose(); m.dispose(); } }
}
