// Landmarks as small models. One unit is one metre, the wall is at z = 0 and the street at +z.
import * as THREE from '../vendor/three/three.module.js';
import { ball, box, cyl, join, lathe, part } from './parts.js';

const SNOW = '#e6edf8', WOOD = '#4a2f1d', GOLD = '#d9a53a', STONE = '#cfc6b4', IRON = '#23282e';
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i)).flat();
const clock = (r, at, rot = [0, 0, 0]) => [part(cyl(r, r, 0.14, 22), '#f6e9c6', { at, rot: [Math.PI / 2 + rot[0], rot[1], 0], glow: 0.9 }), part(new THREE.TorusGeometry(r, 0.09 * r + 0.03, 5, 22), GOLD, { at: [at[0] + Math.sin(rot[1]) * 0.06, at[1], at[2] + Math.cos(rot[1]) * 0.06], rot }), ...[[0, 0.36, 0.72, 0], [0.2, 0.12, 0.5, -1.05]].map(([x, y, l, a]) => part(box(0.1 * r, l * r, 0.05).rotateZ(a), '#17120f', { at: [at[0] + x * r * Math.cos(rot[1]) + Math.sin(rot[1]) * 0.1, at[1] + y * r, at[2] - x * r * Math.sin(rot[1]) + Math.cos(rot[1]) * 0.1], rot }))];
const flag = (x, h, z, colour) => [part(cyl(0.06, 0.08, h, 6), '#c9ccd0', { at: [x, h / 2, z] }), part(ball(0.13, 7, 5), GOLD, { at: [x, h, z] }), part(box(1.7, 1.05, 0.05), colour, { at: [x + 0.9, h - 0.75, z] })];

// A little tower on the roof with a clock on each side. One finds the house by it from far away.
export const turret = () => join([part(box(2.6, 2.8, 2.6), '#e8dfca', { at: [0, 1.2, 0] }), part(box(3, 0.25, 3), STONE, { at: [0, 2.6, 0] }), ...[0, 1, 2, 3].flatMap((k) => clock(0.95, [Math.sin(k * 1.5708) * 1.32, 1.4, Math.cos(k * 1.5708) * 1.32], [0, k * 1.5708, 0])), part(new THREE.ConeGeometry(2, 3.4, 4), '#3d6257', { at: [0, 4.4, 0], rot: [0, 0.785, 0] }), part(new THREE.ConeGeometry(1.25, 1.6, 4), SNOW, { at: [0, 5.35, 0], rot: [0, 0.785, 0] }), part(ball(0.24, 8, 6), GOLD, { at: [0, 6.2, 0] })]);

export const school = () => join([
  part(box(4.6, 0.35, 2.4), STONE, { at: [0, 0.17, 1.2] }), ...[-1.9, 1.9].map((x) => part(cyl(0.17, 0.2, 3.4, 9), '#efe6d2', { at: [x, 1.9, 2] })), part(box(5, 0.35, 2.7), STONE, { at: [0, 3.7, 1.2] }), part(box(5, 0.2, 2.7), SNOW, { at: [0, 3.95, 1.2] }),
  part(box(2.2, 2.5, 0.12), '#7c1f22', { at: [0, 1.6, 0.08] }), ...[-0.55, 0.55].map((x) => part(box(0.72, 1.3, 0.06), '#ffcf84', { at: [x, 1.9, 0.17], glow: 1.5 })), ...clock(0.8, [0, 5.4, 0.12]), ...flag(3.6, 7.4, 2, '#2f5d8a'),
  part(box(2.6, 0.14, 0.5), WOOD, { at: [-4.4, 0.55, 2.2] }), part(box(2.6, 0.08, 0.5), SNOW, { at: [-4.4, 0.66, 2.2] }), ...[-5.4, -3.4].map((x) => part(box(0.12, 0.5, 0.4), IRON, { at: [x, 0.25, 2.2] })),
]);

export const townhall = () => join([
  part(box(6.4, 0.3, 1.7), STONE, { at: [0, 4, 0.85] }), ...many(9, (i) => part(cyl(0.09, 0.13, 0.85, 6), '#efe6d2', { at: [-3 + i * 0.75, 4.55, 1.55] })), part(box(6.4, 0.16, 0.3), STONE, { at: [0, 5.05, 1.55] }), part(box(6.4, 0.1, 0.34), SNOW, { at: [0, 5.18, 1.55] }),
  ...many(13, (i) => part(ball(0.1, 6, 5), '#ffd27a', { at: [-3 + i * 0.5, 3.75 - 0.22 * Math.sin((i % 4) * 0.785), 1.74], glow: 3 })), ...many(9, (i) => part(ball(0.24, 6, 4), '#1f4a30', { at: [-3 + i * 0.75, 3.9, 1.66] })),
  ...[-2.9, 2.9].map((x) => part(cyl(0.22, 0.26, 3.9, 9), '#efe6d2', { at: [x, 1.95, 1.4] })), part(box(2.4, 2.9, 0.12), '#5b1f1c', { at: [0, 1.5, 0.08] }), ...[-0.6, 0.6].map((x) => part(box(0.8, 1.5, 0.06), '#ffcf84', { at: [x, 1.9, 0.17], glow: 1.4 })),
  ...clock(1.15, [0, 7.4, 0.14]), ...[[-4.2, '#a3262a'], [4.2, '#e8c14a']].map(([x, c]) => part(box(0.95, 3.6, 0.06), c, { at: [x, 5.2, 0.3] })),
]);

export const fire = () => join([
  ...many(3, (i) => { const x = (i - 1) * 4; return [part(box(3.3, 3.5, 0.16), '#c4151b', { at: [x, 1.75, 0.08] }), ...[-1, 0, 1].map((k) => part(box(0.8, 0.6, 0.06), '#ffd38c', { at: [x + k * 0.98, 2.6, 0.19], glow: 1.8 })), ...[0.55, 1.15, 1.75].map((y) => part(box(3.2, 0.06, 0.05), '#7a0d11', { at: [x, y, 0.18] })), part(box(3.7, 0.3, 0.5), '#ece6da', { at: [x, 3.75, 0.2] }), part(box(3.7, 0.14, 0.6), SNOW, { at: [x, 3.96, 0.22] }), part(ball(0.2, 8, 6), '#ff3a22', { at: [x, 4.35, 0.3], glow: 3.2 })]; }),
  // The engine waits outside.
  part(box(2.1, 1.7, 4.6), '#c4151b', { at: [7.2, 1.35, 3] }), part(box(2.1, 0.7, 1.3), '#1a2230', { at: [7.2, 1.75, 5] }), part(box(2.14, 0.2, 4.64), '#f0ece4', { at: [7.2, 1, 3] }), part(box(0.6, 0.12, 4.4), '#c9ccd0', { at: [7.2, 2.45, 2.9] }), part(box(2, 0.1, 1.2), SNOW, { at: [7.2, 2.28, 4.7] }), part(box(1.4, 0.2, 0.3), '#3f7dff', { at: [7.2, 2.4, 4.9], glow: 2.6 }),
  ...[1.6, 4.4].flatMap((z) => [-1, 1].map((s) => part(cyl(0.45, 0.45, 0.3, 10), '#15171a', { at: [7.2 + s, 0.45, z], rot: [0, 0, Math.PI / 2] }))),
]);

const trolley = (x, z) => [part(box(0.55, 0.42, 0.85), '#aab4bf', { at: [x, 0.78, z] }), ...[-0.2, 0.2].flatMap((a) => [-0.28, 0.28].map((c) => part(box(0.06, 0.6, 0.06), '#59626c', { at: [x + a, 0.3, z + c] }))), part(box(0.46, 0.34, 0.76), '#59626c', { at: [x, 0.86, z] }), part(box(0.6, 0.06, 0.08), '#c4151b', { at: [x, 1.08, z - 0.46] }), part(box(0.4, 0.08, 0.7), '#59626c', { at: [x, 0.22, z] }), part(box(0.5, 0.05, 0.7), SNOW, { at: [x, 1.02, z] })];
export const supermarket = () => join([
  part(box(9, 2.7, 0.1), '#ffc77e', { at: [0, 1.55, 0.06], glow: 1.05 }), ...many(7, (i) => part(box(0.12, 2.8, 0.16), IRON, { at: [-4.5 + i * 1.5, 1.5, 0.1] })), part(box(9.2, 0.14, 0.18), IRON, { at: [0, 2.1, 0.1] }),
  ...many(12, (i) => part(box(0.5, 0.4 + (i % 3) * 0.14, 0.05), ['#c4532b', '#4c8a4a', '#e0b23c', '#a02c36'][i % 4], { at: [-4 + i * 0.73, 0.6, 0.15], glow: 0.9 })),
  part(box(9.4, 0.95, 0.35), '#a3262a', { at: [0, 3.5, 0.2] }), part(box(9.5, 0.16, 0.5), SNOW, { at: [0, 4.05, 0.24] }), ...many(16, (i) => part(ball(0.09, 6, 5), '#ffd27a', { at: [-4.4 + i * 0.587, 2.98, 0.42], glow: 3.2 })), part(box(9.4, 0.1, 1.5), '#7c1f22', { at: [0, 3.05, 0.75] }), part(box(9.4, 0.09, 1.5), SNOW, { at: [0, 3.14, 0.75] }),
  ...many(4, (i) => trolley(5.6 + i * 0.15, 1 + i * 0.62)), ...[-5.6, -6.6].flatMap((x, i) => [part(new THREE.ConeGeometry(0.55, 1.7, 7), '#1c3a29', { at: [x, 0.85, 1 + i * 0.5] }), part(new THREE.ConeGeometry(0.3, 0.6, 7), SNOW, { at: [x, 1.45, 1 + i * 0.5] })]),
]);

export const station = () => join([
  part(box(17, 0.5, 4), '#8d877e', { at: [0, 0.25, 0] }), part(box(17, 0.08, 4), SNOW, { at: [0, 0.54, 0] }), part(box(17, 0.06, 0.25), '#f2efe6', { at: [0, 0.6, 1.7] }),
  ...many(5, (i) => [part(cyl(0.12, 0.16, 3.6, 7), '#2f4d3a', { at: [-7 + i * 3.5, 2.3, 0] }), part(box(0.14, 0.14, 3.4), '#2f4d3a', { at: [-7 + i * 3.5, 3.9, 0] }), part(ball(0.2, 8, 6), '#ffd38c', { at: [-7 + i * 3.5, 3.45, 1], glow: 3.4 })]),
  ...[-1, 1].flatMap((s) => [part(box(17, 0.14, 2.5), '#3a3f49', { at: [0, 4.25, s * 1.15], rot: [s * 0.16, 0, 0] }), part(box(17, 0.24, 2.5), SNOW, { at: [0, 4.42, s * 1.15], rot: [s * 0.16, 0, 0] })]),
  ...clock(0.75, [0, 3.1, 0.12]), ...clock(0.75, [0, 3.1, -0.12], [0, Math.PI, 0]), ...[-3.6, 3.6].flatMap((x) => [part(box(2.4, 0.12, 0.6), WOOD, { at: [x, 1, 0] }), part(box(2.4, 0.5, 0.1), WOOD, { at: [x, 1.35, -0.3] }), ...[-1, 1].map((s) => part(box(0.1, 0.5, 0.5), IRON, { at: [x + s, 0.75, 0] }))]),
]);

export const wagon = () => join([
  part(box(2.7, 2.5, 13), '#a3262a', { at: [0, 2, 0] }), part(box(2.74, 0.35, 13.04), '#f0e6cf', { at: [0, 1.25, 0] }), part(box(2.5, 0.35, 12.7), '#3a3f49', { at: [0, 3.4, 0] }), part(box(2.4, 0.2, 12.6), SNOW, { at: [0, 3.65, 0] }), part(box(2.2, 0.5, 12), '#17191d', { at: [0, 0.6, 0] }), ...[-4.4, 4.4].flatMap((z) => [-0.75, 0.75].flatMap((x) => [-0.9, 0.9].map((d) => part(cyl(0.42, 0.42, 0.18, 10), '#2b2f33', { at: [x, 0.42, z + d], rot: [0, 0, Math.PI / 2] })))),
  ...many(7, (i) => [-1, 1].map((s) => part(box(0.05, 0.95, 1.25), '#ffd38c', { at: [s * 1.37, 2.35, -5.1 + i * 1.7], glow: 2.2 }))), ...[-1, 1].flatMap((s) => [part(box(1.9, 0.95, 0.05), '#ffd9a0', { at: [0, 2.5, s * 6.52], glow: 1.3 }), ...[-0.8, 0.8].map((x) => part(ball(0.16, 6, 5), '#fff0c8', { at: [x, 1.2, s * 6.5], glow: 3.4 }))]),
]);

export const playground = () => join([
  ...[-1.9, 1.9].flatMap((x) => [-1, 1].map((s) => part(cyl(0.07, 0.07, 3, 6), '#c4532b', { at: [x, 1.4, s * 0.55], rot: [-s * 0.38, 0, 0] }))), part(cyl(0.08, 0.08, 4, 6), '#c4532b', { at: [0, 2.8, 0], rot: [0, 0, Math.PI / 2] }), part(box(4, 0.08, 0.16), SNOW, { at: [0, 2.91, 0] }),
  ...[-0.8, 0.8].flatMap((x) => [...[-0.25, 0.25].map((d) => part(box(0.03, 2, 0.03), IRON, { at: [x + d, 1.8, 0] })), part(box(0.62, 0.07, 0.3), WOOD, { at: [x, 0.8, 0] }), part(box(0.62, 0.08, 0.3), SNOW, { at: [x, 0.87, 0] })]),
  part(box(1.1, 0.12, 1.1), '#2f5d8a', { at: [4.4, 2.1, -0.4] }), ...[-0.5, 0.5].flatMap((x) => [-0.5, 0.5].map((z) => part(cyl(0.07, 0.07, 3, 6), '#e0b23c', { at: [4.4 + x, 1.5, -0.4 + z] }))), part(new THREE.ConeGeometry(1.05, 0.9, 4), '#a3262a', { at: [4.4, 3.4, -0.4], rot: [0, 0.785, 0] }), part(new THREE.ConeGeometry(0.7, 0.55, 4), SNOW, { at: [4.4, 3.62, -0.4], rot: [0, 0.785, 0] }),
  part(box(0.8, 0.1, 3.3), '#e0b23c', { at: [4.4, 1.15, 1.6], rot: [0.62, 0, 0] }), part(box(0.6, 0.08, 3.2), SNOW, { at: [4.4, 1.22, 1.62], rot: [0.62, 0, 0] }), ...many(5, (i) => part(box(0.8, 0.07, 0.07), WOOD, { at: [4.4, 0.35 + i * 0.4, -1] })),
]);

export const goal = () => join([...[-1.9, 1.9].map((x) => part(cyl(0.07, 0.07, 2, 6), '#f4f6fa', { at: [x, 1, 0] })), part(cyl(0.07, 0.07, 3.9, 6), '#f4f6fa', { at: [0, 2, 0], rot: [0, 0, Math.PI / 2] }), part(box(3.9, 0.07, 0.16), SNOW, { at: [0, 2.1, 0] }), ...many(9, (i) => part(box(0.02, 2.2, 0.02), '#b9c4d6', { at: [-1.8 + i * 0.45, 1, 0.45], rot: [-0.42, 0, 0] })), ...many(4, (i) => part(box(3.8, 0.02, 0.02), '#b9c4d6', { at: [0, 0.3 + i * 0.5, 0.75 - i * 0.2] }))]);
export const hoop = () => join([part(cyl(0.1, 0.12, 3.4, 7), IRON, { at: [0, 1.7, 0.7] }), part(box(0.1, 0.1, 0.9), IRON, { at: [0, 3.2, 0.3] }), part(box(1.8, 1.1, 0.08), '#f4f6fa', { at: [0, 3.4, -0.1] }), part(box(0.6, 0.45, 0.1), '#c4151b', { at: [0, 3.25, -0.11] }), part(new THREE.TorusGeometry(0.27, 0.035, 5, 12), '#e06a1c', { at: [0, 3, -0.45], rot: [Math.PI / 2, 0, 0] }), part(box(1.8, 0.1, 0.16), SNOW, { at: [0, 4, -0.1] })]);

// Houses of prayer. None of them has a church tower. The roof is at y = 0 for the dome.
export const dome = () => join([part(cyl(1.05, 1.1, 0.7, 16), '#e8dfca', { at: [0, 0.35, 0] }), ...many(8, (i) => part(box(0.2, 0.4, 0.05), '#ffcf84', { at: [Math.sin(i * 0.785) * 1.07, 0.38, Math.cos(i * 0.785) * 1.07], rot: [0, i * 0.785, 0], glow: 1.8 })), part(lathe([[1.08, 0.7], [1.06, 1], [0.92, 1.35], [0.62, 1.68], [0.26, 1.88], [0, 1.96]], 18), '#3f7f78'), part(lathe([[0.7, 1.64], [0.5, 1.8], [0.26, 1.93], [0, 2]], 18), SNOW), part(cyl(0.03, 0.03, 0.5, 5), GOLD, { at: [0, 2.2, 0] }), part(new THREE.TorusGeometry(0.16, 0.04, 5, 14, 4.6), GOLD, { at: [0, 2.6, 0], rot: [0, 0, 2.4] })]);
export const gate = () => join([...[-1.7, 1.7].flatMap((x) => [part(cyl(0.2, 0.24, 4, 9), '#a8321f', { at: [x, 2, 0] }), part(cyl(0.3, 0.3, 0.4, 9), IRON, { at: [x, 0.2, 0] })]), part(box(4.3, 0.28, 0.3), '#a8321f', { at: [0, 3.2, 0] }), part(box(5.2, 0.34, 0.45), '#a8321f', { at: [0, 4.1, 0] }), part(box(5.5, 0.18, 0.6), IRON, { at: [0, 4.36, 0] }), part(box(5.5, 0.16, 0.6), SNOW, { at: [0, 4.52, 0] }), part(box(0.5, 0.7, 0.14), IRON, { at: [0, 3.64, 0] }), ...[-1.1, 1.1].map((x) => part(ball(0.28, 9, 7), '#ff9a48', { at: [x, 2.7, 0], glow: 2.2, scale: [1, 1.2, 1] }))]);
const triangle = (a) => many(3, (i) => { const t = a + (i * 2 * Math.PI) / 3; return part(box(1.5, 0.12, 0.08), GOLD, { at: [Math.sin(t) * 0.43, 5 + Math.cos(t) * 0.43, 0.2], rot: [0, 0, -t], glow: 0.9 }); });
export const synagogue = () => join([part(cyl(1.15, 1.15, 0.12, 26), '#ffcf84', { at: [0, 5, 0.08], rot: [Math.PI / 2, 0, 0], glow: 1.3 }), part(new THREE.TorusGeometry(1.18, 0.12, 6, 28), STONE, { at: [0, 5, 0.12] }), ...triangle(0), ...triangle(Math.PI), part(box(2.4, 2.8, 0.12), WOOD, { at: [0, 1.4, 0.08] }), part(new THREE.CylinderGeometry(1.2, 1.2, 0.12, 20, 1, false, 0, Math.PI), WOOD, { at: [0, 2.8, 0.08], rot: [Math.PI / 2, 0, Math.PI / 2] })]);

export const signPost = () => join([part(cyl(0.07, 0.09, 3.3, 7), '#2b2f33', { at: [0, 1.65, 0] }), part(ball(0.14, 7, 5), SNOW, { at: [0, 3.36, 0], scale: [1, 0.7, 1] })]);

export const FRONTS = { school, townhall, fire, supermarket, synagogue };
