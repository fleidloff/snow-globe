// Spruce trees: branches are curved cards with a drawn sprig of fine needles, and pads of snow that lie on top.
import * as THREE from '../vendor/three/three.module.js';
import { rng } from './geo.js';
import { part, cyl, join } from './parts.js';

const N = 512;
let sprig;

// Red: brightness of the needles. Green: height of the snow. Blue: coverage.
export function sprigTexture() {
  if (sprig) return sprig;
  const pad = () => { const c = Object.assign(document.createElement('canvas'), { width: N, height: N }), g = c.getContext('2d', { willReadFrequently: true }); g.lineCap = 'round'; return g; };
  const g = pad(), s = pad(), rand = rng(41);
  g.fillStyle = s.fillStyle = '#000'; g.fillRect(0, 0, N, N); s.fillRect(0, 0, N, N);
  const shoot = (x, y, a, len, order) => {
    const at = (t) => [x + Math.cos(a) * len * t, y + Math.sin(a) * len * t + (order ? 0.1 * len * t * t : 0)];
    const count = Math.round(len / 1.5);
    for (let i = 0; i < count; i++) {
      const t = i / count, [px, py] = at(t);
      for (const side of [-1, 1]) {
        const na = a + side * (0.62 + rand() * 0.5) * (1 - t * 0.45), l = (15 + rand() * 9) * (1 - t * 0.35);
        g.strokeStyle = `rgb(${70 + rand() * 185},0,255)`; g.lineWidth = 1.3 + rand() * 0.9;
        g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(na) * l, py + Math.sin(na) * l); g.stroke();
      }
    }
    g.strokeStyle = 'rgb(36,0,255)'; g.lineWidth = order ? 2.5 : 6; g.beginPath(); g.moveTo(x, y); g.lineTo(...at(1)); g.stroke();
    s.globalCompositeOperation = 'lighten';
    for (let t = 0.05; t < 0.97; t += 7 / len) {
      if (rand() < 0.16) continue;
      const [px, py] = at(t), r = (order ? 17 : 24) * (1 - t * 0.4) * (0.7 + rand() * 0.6), h = 130 + rand() * 125;
      const f = s.createRadialGradient(px, py, 0, px, py, r); f.addColorStop(0, `rgb(${h},${h},${h})`); f.addColorStop(0.6, `rgb(${h * 0.7},${h * 0.7},${h * 0.7})`); f.addColorStop(1, '#000');
      s.fillStyle = f; s.fillRect(px - r, py - r, 2 * r, 2 * r);
    }
  };
  shoot(N / 2, 4, Math.PI / 2, N - 34, 0);
  for (let i = 0; i < 9; i++) for (const side of [-1, 1]) {
    const t = 0.05 + i * 0.1 + (side > 0 ? 0.045 : 0), y = 4 + t * (N - 30), len = Math.min(N * 0.44, (1 - t) * N * 0.52 + 20) * (i ? 1 : 0.8);
    shoot(N / 2, y, Math.PI / 2 - side * (0.92 - t * 0.2), len, 1);
  }
  const a = g.getImageData(0, 0, N, N), b = s.getImageData(0, 0, N, N).data;
  for (let i = 0; i < a.data.length; i += 4) a.data[i + 1] = b[i];
  sprig = new THREE.DataTexture(new Uint8Array(a.data.buffer), N, N);
  Object.assign(sprig, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 8, needsUpdate: true });
  return sprig;
}

export class Cards {
  constructor() { this.position = []; this.normal = []; this.color = []; this.card = []; }

  // One branch: starts at the trunk, bends down with its weight and lifts its tip.
  branch({ x = 0, y, z = 0, a, len, droop, w, seg, shade, roll = 0, snow = true, tip = 0.45, round = 0.55 }) {
    const ca = Math.cos(a), sa = Math.sin(a), at = (t, s, up) => {
      const r = len * t, wide = w * s, sag = Math.abs(s) * w * 0.3;
      return [x + ca * r - sa * wide, y - droop * t + tip * droop * t * t - sag * (0.4 + t) + roll * s * w + up, z + sa * r + ca * wide];
    };
    for (let layer = 0; layer < (snow ? 2 : 1); layer++) for (let i = 0; i < seg; i++) for (const s of [-1, 0]) {
      const t0 = i / seg, t1 = (i + 1) / seg, up = layer * (0.035 + len * 0.018);
      const c = [[t0, s], [t1, s], [t1, s + 1], [t0, s + 1]], p = c.map(([t, q]) => at(t, q, up));
      const e = p[1].map((v, k) => v - p[0][k]), f = p[3].map((v, k) => v - p[0][k]);
      const n = [f[1] * e[2] - f[2] * e[1], f[2] * e[0] - f[0] * e[2], f[0] * e[1] - f[1] * e[0]], l = Math.hypot(...n) || 1, sign = n[1] < 0 ? -1 : 1;
      for (const k of sign > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) {
        const [t, q] = c[k], out = [ca - sa * q * 0.8, 0.75, sa + ca * q * 0.8], m = n.map((v, i2) => (v / l) * sign * (1 - round) + out[i2] * round), ml = Math.hypot(...m);
        this.position.push(...p[k]); this.normal.push(...m.map((v) => v / ml)); this.color.push(shade * (0.4 + 0.6 * t), 0, 0); this.card.push(q * 0.5 + 0.5, t, layer);
      }
    }
  }

  build() {
    const g = new THREE.BufferGeometry(), n = this.position.length / 3;
    for (const k of ['position', 'normal', 'color', 'card']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(this[k]), 3));
    for (const k of ['tint', 'glow', 'limb']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n), 1));
    return g;
  }
}

export function fir(seed, { h = 5.2, r = 1.75, tiers = 11, per = 9, seg = 3 } = {}) {
  const rand = rng(seed), cards = new Cards();
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1), y = h * (0.12 + 0.84 * t ** 0.94), len = (r * (1 - t) ** 0.88 + h * 0.035) * 1.04;
    const n = Math.max(4, Math.round(per * (1 - t * 0.45)));
    for (let k = 0; k < n; k++) {
      const a = ((k + (i % 2) * 0.5) / n) * 6.283 + (rand() - 0.5) * 0.35, l = len * (0.86 + rand() * 0.26);
      cards.branch({ y: y + (rand() - 0.5) * h * 0.03, a, len: l, droop: l * (0.5 - 0.62 * t + rand() * 0.16), w: Math.min(l * 0.62, (len * 3.9) / n + 0.1), seg, shade: 0.72 + rand() * 0.45, roll: (rand() - 0.5) * 0.3 });
      if (i < tiers - 2) cards.branch({ y: y + h * 0.035, a: a + 0.35, len: l * 0.62, droop: l * 0.36, w: l * 0.4, seg: Math.max(1, seg - 1), shade: 0.42, snow: false });
    }
  }
  for (let k = 0; k < 3; k++) cards.branch({ y: h * 0.9, a: k * 2.094 + 0.4, len: h * 0.016, droop: -h * 0.115, w: h * 0.02, seg: 1, shade: 1, tip: 0, snow: false });
  const trunk = part(cyl(h * 0.004, h * 0.024, h * 0.95, 6), '#3a2417', { at: [0, h * 0.475, 0] });
  trunk.setAttribute('card', new THREE.BufferAttribute(new Float32Array(trunk.attributes.position.count * 3).fill(-1), 3));
  return join([cards.build(), trunk]);
}

// Reads the sprig: x coverage, y brightness, z snow. Far away the needles thin out in the small copies, so the coverage grows with the distance.
export const SPRIG = /* glsl */ `
uniform sampler2D uSprig; varying vec3 vCard;
vec3 sprig(float amount,bool top){
  if(vCard.z<-.5) return vec3(1.,-1.,0.);
  vec4 s=texture2D(uSprig,vCard.xy); vec2 d=fwidth(vCard.xy)*${N}.; float lod=max(0.,log2(max(d.x,d.y)));
  float cov=s.b*(1.+lod*.32), edge=mix(1.05,.2,amount), snow=top?smoothstep(edge,edge+.16,s.g*(1.+lod*.1)):0.;
  return vec3(vCard.z>.5?snow:max(cov,snow),s.r/max(s.b,.2),snow);
}`;
