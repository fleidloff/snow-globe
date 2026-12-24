import * as THREE from '../vendor/three/three.module.js';
import { FLOOR_R, GLASS_R, GLASS_Y, UNIT, lineLength } from './plan.js';
import { pointOn } from './town.js';
import { SHIFT, SWAY, cutOff, doorPoints, flight, focusFor, hidden, isTall, lens, missing, project, spin, treePoints } from './view.js';
import { NAMES, course } from './journey.js';
import { seekWay, skyShare, skyline } from './santa.js';

const smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const mix = (a, b, t) => a + (b - a) * t;
const RISE = 5, REST = 20;
const Y = new THREE.Vector3(0, 1, 0), V = (p) => new THREE.Vector3(...p), REST_PITCH = 0.135;

export class CameraMan {
  constructor(calm) {
    this.calm = calm; this.tilt = 0.24; this.camera = new THREE.PerspectiveCamera(26, 1, 1, 4600 * UNIT);
    this.yaw = 0; this.pitch = 0.2; this.zoom = 0; this.want = { yaw: 0, pitch: 0.2, zoom: 0 }; this.spin = 0; this.lift = 0; this.near = 1; this.idle = 0; this.tour = null; this.white = 0; this.hush = 0;
    this.pos = new THREE.Vector3(0, 80, 400); this.look = new THREE.Vector3(0, 30, 0); this.fov = 26; this.focus = 400;
  }

  setTown(town) {
    this.town = town; this.idle = 0; this.atLast = false;
    const d = town.plan.door;
    this.homeYaw = -Math.atan2(d.nx, d.nz); this.findView();
    this.tilt = town.plan.tilt;
    this.want = { yaw: this.homeYaw + 0.35, pitch: this.tilt, zoom: 0 };
    if (this.tour?.kind === 'plate' && town.film) { this.pitch = this.tilt; this.yaw = this.want.yaw - 0.5; this.zoom = 0; this.yaw = 0; this.stand(town.last); this.tour = { kind: 'film', t: 0, dur: RISE + town.film.dur }; return; }
    this.tour = null;
    this.yaw = this.want.yaw - (this.calm ? 0 : 1.1); this.zoom = 0;
  }

  // The end view belongs to one shape of screen, so a turned phone gets a new one.
  findView() {
    const t = this.town, near = Math.abs(this.camera.aspect / t.shape - 1) < 0.12;
    this.search = near ? null : t.findView(this.camera.aspect, !!t.film && (/film|plate/.test(this.tour?.kind) || this.atLast));
    this.stand(this.atLast && t.last ? t.last : t.best);
  }

  // A turned screen gets its new view after some frames, so the page never stops for it.
  searchOn() {
    const end = performance.now() + 7; let r;
    do r = this.search.next(); while (!r.done && performance.now() < end);
    if (r.done) { this.search = null; this.stand(this.atLast ? this.town.last : this.town.best); }
  }

  // The fixed view that the camera takes when it is near: the one at the door, or the last picture of the film.
  stand(view) { this.best = view; this.atLast = view === this.town.last; this.nearYaw = -Math.atan2(view.pos[0] - view.look[0], view.pos[2] - view.look[2]); }

  // The time of the film since the names, or nothing.
  get filmed() { return this.tour?.kind === 'film' ? this.tour.t - RISE : undefined; }
  // Up to five names come one after the other, and go when the camera leaves.
  get names() { const t = this.filmed; return t === undefined ? undefined : t > NAMES ? 0 : Math.max(0, Math.min(5, Math.floor((t + 0.9) / 0.6))); }

  // True when the camera has come to the place where the visitor sent it.
  get settled() { const w = this.want; return Math.abs(w.zoom - this.zoom) < 0.01 && Math.abs(w.yaw - this.yaw) < 0.03 && Math.abs(w.pitch - this.pitch) < 0.01; }

  // The view in the town some seconds from now. Null while the camera flies in or out, and after the next cut.
  ahead(s) {
    const T = this.tour, rest = (t, yaw) => { const { pos, look, fov } = this.best, d = spin(pos.map((v, i) => v - look[i]), this.nearYaw - yaw - Math.sin(t * 0.22) * SWAY); return { pos: d.map((v, i) => v + look[i]), look, fov }; };
    if (T?.kind === 'film') { const f = this.filmed + s, { path, dur } = this.town.film; return f < 0 || f > dur + REST ? null : f < dur ? path(f) : rest(f - dur, this.nearYaw); }
    if (T?.kind === 'rest') return T.t + s > T.dur ? null : rest(T.t + s, T.yaw);
    if (T?.kind === 'shot') { const k = (T.t + s) / T.dur; return k > 1 ? null : { pos: T.shot.at(k).toArray(), look: T.shot.look(k).toArray(), fov: T.shot.fov }; }
    return T || this.from ? null : { pos: spin(this.pos.toArray(), -this.yaw), look: spin(this.look.toArray(), -this.yaw), fov: this.fov };
  }

  home() {
    if (!this.town) return new THREE.Vector3(0, 5, 0);
    const { tree: h, door: d, landAt } = this.town.plan, x = (h.x + d.x) / 2, z = (h.z + d.z) / 2; return new THREE.Vector3(x, 5 + landAt(x, z), z);
  }

  resize(w, h) { const aspect = w / h; this.w = w; this.h = h; this.camera.aspect = aspect; if (this.town && Math.abs(aspect / this.town.shape - 1) > 0.12) this.findView(); this.far = Math.max(1, 1 / Math.min(1, aspect * 1.02)) * 505 * UNIT; }

  startFilm() { this.tour = { kind: 'plate', t: 0, dur: Infinity }; this.want = { yaw: 0, pitch: 0.24, zoom: 0 }; this.yaw = this.zoom = 0; this.pitch = 0.24; }

  // The brass plate, as large as the screen allows.
  plateView(t) {
    const fov = 30, half = Math.tan((fov * Math.PI) / 360), near = Math.max((60 * UNIT * 0.56) / (half * this.camera.aspect), (23 * UNIT * 0.9) / half);
    const look = new THREE.Vector3(0, -20.4 * UNIT, 92 * UNIT), slow = 1 + 0.16 * Math.exp(-t * 0.3);
    return { pos: new THREE.Vector3(Math.sin(t * 0.16) * near * 0.05, near * 0.13 * slow, near * slow).add(look), look, fov };
  }

  touch() {
    this.idle = 0;
    if (!this.tour) return;
    const film = this.tour.kind === 'film', inside = film ? this.filmed > NAMES : this.tour.kind === 'shot' || (this.tour.kind !== 'orbit' && this.zoom > 0.6);
    this.tour = null; this.white = 0; this.blend = 0; this.from = { pos: this.pos.clone(), look: this.look.clone(), fov: this.fov, wide: this.wide }; const yaw = this.yaw;
    if (inside) { this.want.zoom = this.zoom = 0.94; if (this.atLast) this.want.yaw = this.yaw = this.nearYaw + Math.round((this.yaw - this.nearYaw) / 6.2832) * 6.2832; this.want.pitch = this.pitch = REST_PITCH; } else if (film) this.want.zoom = this.zoom = 0;
    // The globe turns to the last picture at once, so the camera turns with it and stays where it is in the town.
    for (const p of [this.from.pos, this.from.look]) p.applyAxisAngle(Y, this.yaw - yaw);
  }

  drag(dx, dy) { this.want.yaw += dx * mix(0.0062, 0.0046, this.zoom); this.want.pitch = Math.max(-0.02, Math.min(1.25, this.want.pitch + dy * 0.0042)); }
  zoomBy(d) { if (this.town) this.want.zoom = Math.max(0, Math.min(1, this.want.zoom + d)); }

  frame(view) {
    const s = smooth(view.zoom), home = this.home();
    const target = home.clone().applyAxisAngle(Y, view.yaw).lerp(new THREE.Vector3(0, 19 * UNIT, 0), 1 - s);
    const dist = Math.exp(mix(Math.log(this.far), Math.log(24), view.zoom ** 0.9)), fov = mix(26, 42, s);
    return { target, fov, floor: home.y - 5, place: (p, k) => new THREE.Vector3(0, Math.sin(p), Math.cos(p)).multiplyScalar(dist * k).add(target) };
  }

  free(view) {
    const { target, fov, floor, place } = this.frame(view);
    let lift = 0, near = 1;
    const foot = target.clone().setY(target.y - 3.2);
    if (view.zoom > 0.35 && this.town) {
      const ways = [1, 0.75, 0.55, 0.4].flatMap((k) => [0, 0.08, 0.16, 0.26, 0.38, 0.5].map((l) => [l, k])), open = (p, q) => this.clear(p, q, view.yaw);
      [lift, near] = ways.find(([l, k]) => { const p = place(view.pitch + l, k); return open(p, target) && open(p, foot); }) ?? ways.find(([l, k]) => { const p = place(view.pitch + l, k); return open(p, p); }) ?? [0.5, 1];
    }
    this.lift += (lift - this.lift) * 0.07; this.near += (near - this.near) * 0.07;
    const pos = place(Math.min(1.45, view.pitch + this.lift), this.near); pos.y = Math.max(pos.y, floor * smooth(view.zoom * 2 - 1) + 1.9);
    if (!this.town || view.zoom < 0.7) return { pos, look: target, fov };
    // Close to the end view the camera stands exactly there, and a small turn goes around the tree and the door.
    const turn = Math.atan2(Math.sin(view.yaw - this.nearYaw), Math.cos(view.yaw - this.nearYaw)), w = smooth((view.zoom - 0.7) / 0.2) * (1 - smooth((Math.hypot(turn, (view.pitch - REST_PITCH) * 1.3) - 0.16) / 0.4));
    const look = V(this.best.look).applyAxisAngle(Y, view.yaw), arm = V(this.best.pos).sub(V(this.best.look)).applyAxisAngle(Y, this.nearYaw), out = arm.applyAxisAngle(V([arm.z, 0, -arm.x]).normalize(), REST_PITCH - view.pitch).add(look);
    return { pos: pos.lerp(out, w), look: target.lerp(look, w), fov: mix(fov, this.best.fov, w) };
  }

  clear(pos, target, yaw) {
    const a = pos.clone().applyAxisAngle(Y, -yaw), b = target.clone().applyAxisAngle(Y, -yaw), n = 18;
    for (const [x, z] of [[1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]]) if (this.town.heightAt(a.x + x, a.z + z) > a.y) return false;
    if (a.distanceTo(b) < 1) return true;
    for (let i = 0; i <= n; i++) { const t = (i / n) * 0.86, x = mix(a.x, b.x, t), z = mix(a.z, b.z, t); if (this.town.heightAt(x, z) + 0.8 > mix(a.y, b.y, t)) return false; }
    return true;
  }

  // The shots of the tour belong to a town and a shape of screen. They are sought in small steps, so the picture never stops for them.
  shots() { if (!this.tours()) { this.town.tour.hurry = true; this.seekTour(Infinity); } return [...this.town.tour.list]; }
  tours() { const T = this.town.tour; if (T && Math.abs(this.camera.aspect / T.aspect - 1) < 0.12) return T.list; this.town.tour = { aspect: this.camera.aspect, it: this.planShots(), list: null }; return null; }
  seekTour(ms) { const T = this.town.tour, end = performance.now() + ms; let r; do r = T.it.next(); while (!r.done && performance.now() < end); if (r.done) T.list = r.value; return T.list; }

  *planShots() {
    const { plan } = this.town, t = plan.tree, d = plan.door, list = [];
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const ok = (p) => !this.town.blocked(p.x, p.y, p.z) && Math.hypot(p.x, p.z) < FLOOR_R - 3;
    // Nothing large may stand right in front of the camera.
    const stars = plan.garlands.filter((g) => g.star).map((g) => V(g.mx, (g.a[1] + g.b[1]) / 2 - 1.2, g.mz));
    const seen = (p, q) => {
      const f = q.clone().sub(p), side = V(-f.z, 0, f.x).normalize(), far = Math.min(f.length() * 0.7, 14); f.normalize();
      if (Math.hypot(p.x - t.x, p.z - t.z) < t.r + 5) return false;
      return stars.every((s) => s.distanceTo(p) > 5) && [-0.35, 0, 0.35].every((x) => { const d = f.clone().addScaledVector(side, x); for (let s = 1; s < far; s++) if (this.town.heightAt(p.x + d.x * s, p.z + d.z * s) > p.y + d.y * s) return false; return true; });
    };
    const tree = treePoints(plan), door = doorPoints(plan), aspect = this.camera.aspect, whole = (p, q, fov) => ![tree, door].some((o) => cutOff({ pos: p.toArray(), look: q.toArray(), fov }, aspect, o));
    const up = (f) => (k) => { const p = f(k); p.y += plan.landAt(p.x, p.z); return p; };
    const add = (dur, at, look, fov = 46) => { at = up(at); look = up(look); if (Array.from({ length: 21 }, (_, i) => i / 20).every((k) => ok(at(k))) && [0.05, 0.35, 0.65, 0.95].every((k) => seen(at(k), look(k)) && whole(at(k), look(k), fov))) list.push({ kind: 'shot', dur, at, look, fov }); };
    const line = plan.street;
    if (line && lineLength(line) > 16) {
      const L = lineLength(line), len = Math.min(L - 10, 46), start = Math.max(0, L / 2 - len / 2), away = ((p) => Math.hypot(p.x - t.x, p.z - t.z));
      const flip = away(pointOn(line, start)) < away(pointOn(line, start + len)), D = (k) => (flip ? start + len - k * len : start + k * len);
      for (const y of [2.4, 4.4, 7]) for (const side of [0, 0.9, -0.9, 1.7, -1.7, 3, -3]) if (!list.length) add(15, (k) => { const p = pointOn(line, D(k * 0.8)); return V(p.x - p.dz * side, y + Math.sin(k * 2) * 0.5, p.z + p.dx * side); }, (k) => { const p = pointOn(line, D(Math.min(1, k * 0.8 + 0.3))); return V(p.x, 4.4 - k, p.z).lerp(V(t.x, t.h * 0.5, t.z), smooth(k * 1.4 - 0.3) * 0.75); }, 50);
    }
    // As far away as the whole tree needs.
    const half = Math.tan((lens(44, aspect) * Math.PI) / 360), room = t.r + Math.max((t.h + 2) * 0.62 / half, (t.r * 1.2) / (half * aspect));
    // The angle with the most sky, for the sleigh. The tree can stand low in the picture, but over the buttons.
    const a0 = Math.atan2(d.nx, d.nz), ground = plan.landAt(t.x, t.z), houses = (x, z) => this.town.heightAt(x, z), air = (this.town.air ??= { tops: course(plan, houses), walls: skyline(plan, houses) }), { walls } = air, turns = [0.6, -0.6, 1, -1, 0.3, -0.3, 1.5, -1.5, 2.2, -2.2, 3];
    const spots = [];
    for (const [i, [up, far]] of [[0, 1], [2.4, 1], [0, 1.3], [5, 1.15]].entries()) for (const [j, turn] of turns.entries()) { yield; for (const high of [0.95, 0.7, 0.48]) {
      const at = (k) => { const a = a0 + turn - Math.sign(turn) * k * 0.22, r = room * far * (1.12 - 0.12 * k); return V(t.x + Math.sin(a) * r, 1.8 + up + k * 1.6, t.z + Math.cos(a) * r); }, look = (k) => V(t.x, t.h * (high + 0.04 * k), t.z);
      const p = at(0.4), pos = [p.x, p.y + plan.landAt(p.x, p.z), p.z], view = { pos, look: [t.x, look(0.4).y + ground, t.z], fov: 44 };
      if (project(view, aspect, [t.x, ground, t.z])[1] < -0.62 && high > 0.5) continue;
      const near = (t.r + 0.6) / Math.hypot(pos[0] - t.x, pos[2] - t.z), front = [t.x, ground + t.h * 0.6, t.z].map((v, c) => v + (pos[c] - v) * near);
      spots.push({ at, look, cost: -2 * skyShare(view, aspect, walls) + (hidden(walls, pos, front, 0) ? 3 : 0) + i * 0.1 + j * 0.02 });
    } }
    spots.sort((p, q) => p.cost - q.cost);
    // The first good angle at which the sleigh really passes, if there is time to try.
    let chosen = null, tries = 0;
    for (const { at, look } of spots) {
      yield; const n = list.length; add(13, at, look, 44); if (list.length === n) continue;
      const s = list.pop(), way = seekWay((sec) => (sec + 1.2 > s.dur ? null : { pos: s.at((sec + 1.2) / s.dur).toArray(), look: s.look((sec + 1.2) / s.dur).toArray(), fov: 44 }), aspect, air, 1); let q = null;
      chosen ??= s; while (!this.town.tour?.hurry && !(q = way.next()).done && !q.value) yield;
      if (q?.value) { chosen = s; break; }
      if (this.town.tour?.hurry || ++tries > 11) break;
    }
    if (chosen) list.push(Object.assign(chosen, { tree: true }));
    yield; const m = plan.market;
    if (m) for (const a0 of [0, 0.8, 1.6, 2.4, 3.2, 4, 4.8, 5.6]) { const n = list.length; add(12, (k) => V(m.x + Math.sin(a0 + k * 0.9) * (m.r + 1.5 - k * 3), 4.4 + k * k * 5, m.z + Math.cos(a0 + k * 0.9) * (m.r + 1.5 - k * 3)), (k) => V(m.x - Math.sin(a0) * 5, 1.8, m.z - Math.cos(a0) * 5), 50); if (list.length > n) break; }
    const c = plan.solids.find((b) => b.tower && !b.tower.small);
    if (c) for (let a0 = 0; a0 < 6.2; a0 += 0.7) { const n = list.length, T = c.tower; add(11, (k) => V(T.x + Math.sin(a0 + k * 0.35) * 40, 8 + k * 10, T.z + Math.cos(a0 + k * 0.35) * 40), (k) => V(T.x, T.h * (0.55 + 0.3 * k), T.z), 46); if (list.length > n) break; }
    return list;
  }

  startTour() {
    // Already at the door: no flight to the same place.
    if (!this.from && this.best === this.town.best && this.zoom > 0.9 && this.pos.distanceTo(V(spin(this.best.pos, this.nearYaw))) < 1.5) this.tour = { kind: 'rest', t: 0, dur: 2.5, yaw: this.yaw }; else this.fly(10, 2.5);
    this.queue = this.shots();
  }

  // Into the globe on a planned way. rest is the time at the end view, and 0 leaves the camera to the visitor.
  fly(dur, rest = 0) {
    this.stand(this.town.best);
    const from = { yaw: this.yaw, pitch: this.pitch, zoom: this.zoom }, turnTo = this.nearYaw + Math.round((this.yaw - this.nearYaw) / 6.2832) * 6.2832;
    if (this.calm) { Object.assign(this, { yaw: turnTo, pitch: REST_PITCH, zoom: 0.94, tour: null, from: null }); this.want = { yaw: turnTo, pitch: REST_PITCH, zoom: 0.94 }; return; }
    this.from = null; this.tour = { kind: 'in', t: 0, dur, rest, from, way: this.way({ pos: this.pos, look: this.look, fov: this.fov }, this.yaw, turnTo) };
  }

  way(start, yaw0, yaw1) {
    const t = this.town, best = flight(t.plan, this.camera.aspect, (x, z) => t.heightAt(x, z), { pos: start.pos.toArray(), look: start.look.toArray(), fov: start.fov }, this.best, yaw0, yaw1);
    this.flown = best; return best.path;
  }

  update(dt, t, busy) {
    this.idle += dt; let eased = 1;
    if (this.search) this.searchOn(); else if (this.town && !busy && !this.calm && this.town.best && !this.tours()) this.seekTour(2);
    if (this.town && !busy && !this.calm && !this.tour && this.idle > 9 && document.visibilityState === 'visible') this.startTour();
    const before = this.yaw;
    let view;
    this.white = Math.max(0, this.white - dt / 0.9);
    const T = this.tour;
    this.hush = T?.kind === 'plate' ? 1 : T?.kind === 'film' ? 1 - smooth(T.t / 3) : Math.max(0, this.hush - dt);
    if (T) {
      T.t += dt;
      const k = T.t / T.dur, e = smooth(k);
      if (T.kind === 'plate') view = this.plateView(this.calm ? 20 : T.t);
      else if (T.kind === 'film') {
        const { path, marks, dur } = this.town.film, f = T.t - RISE, r = smooth(T.t / RISE), turn = Math.atan2(Math.sin(this.nearYaw), Math.cos(this.nearYaw));
        this.yaw = turn * smooth((f - marks.street) / (marks.last - marks.street)); this.pitch = REST_PITCH; this.zoom = 0.94 * smooth(T.t / RISE * 1.1);
        const v = path(Math.max(0, f)); view = { pos: V(spin(v.pos, this.yaw)), look: V(spin(v.look, this.yaw)), fov: v.fov };
        if (r < 1) {
          // From the plate back until the whole globe is in the picture, then over it and through the glass.
          const p = this.plateView(20), far = V([0, Math.sin(0.62), Math.cos(0.62)]).multiplyScalar(this.far * 0.95), q = 1 - r;
          view.pos = p.pos.multiplyScalar(q * q).add(far.multiplyScalar(2 * r * q)).add(view.pos.multiplyScalar(r * r)); view.look = p.look.lerp(view.look, smooth(T.t / RISE * 1.7)); view.fov = mix(p.fov, view.fov, r);
        }
        if (f >= dur) { this.tour = { kind: 'rest', t: 0, dur: REST, yaw: this.yaw }; this.queue = this.shots(); this.lift = 0; this.near = 1; }
      }
      else if (T.kind === 'rest') { this.yaw = T.yaw + Math.sin(T.t * 0.22) * SWAY; view = this.free(this); if (k > 1) this.next(); }
      else if (T.kind === 'in') {
        const v = T.way(Math.min(1, k)); view = { pos: V(v.pos), look: V(v.look), fov: v.fov }; this.yaw = v.yaw; this.pitch = mix(T.from.pitch, REST_PITCH, e); this.zoom = mix(T.from.zoom, 0.94, smooth(k) ** 1.15);
        if (k >= 1) { this.tour = T.rest ? { kind: 'rest', t: 0, dur: T.rest, yaw: this.yaw } : null; this.lift = 0; this.near = 1; }
      }
      else if (T.kind === 'out') { const v = T.way(Math.max(0, 1 - k)); view = { pos: V(v.pos), look: V(v.look), fov: v.fov }; this.yaw = v.yaw; this.pitch = this.tilt; this.zoom = mix(0.94, 0, smooth(k)); if (k > 1) this.tour = { kind: 'orbit', t: 0, dur: 24 }; }
      else if (T.kind === 'orbit') { this.yaw += dt * 0.1; view = this.free(this); if (k > 1) this.startTour(); }
      else { const q = T.shot, g = Math.min(1, k); view = { pos: q.at(g).applyAxisAngle(Y, this.yaw), look: q.look(g).applyAxisAngle(Y, this.yaw), fov: q.fov }; if (T.dur - T.t < 0.55) this.white = Math.min(1, this.white + dt * 3); if (k >= 1) this.next(); }
      this.want = { yaw: this.yaw, pitch: this.pitch, zoom: this.zoom };
    } else {
      if (!this.calm && this.idle > 2.5) this.want.yaw += dt * 0.045 * (1 - this.zoom);
      const f = 1 - Math.exp(-dt * 5.5);
      this.yaw += (this.want.yaw - this.yaw) * (this.idle > 2.5 ? 1 - Math.exp(-dt * 1.6) : f); this.pitch += (this.want.pitch - this.pitch) * f; this.zoom += (this.want.zoom - this.zoom) * f * 0.6;
      view = this.free(this);
      if (this.from) { this.blend += dt / 1.4; const e = eased = smooth(this.blend); this.wide0 = this.from.wide; const arc = Math.sin(Math.PI * e) * Math.min(25, this.from.pos.distanceTo(view.pos) * 0.4) * smooth(this.zoom * 2 - 1); view.pos = this.from.pos.clone().lerp(view.pos, e); view.pos.y += arc; view.look = this.from.look.clone().lerp(view.look, e); view.fov = mix(this.from.fov, view.fov, e); if (this.blend >= 1) this.from = null; }
    }
    this.pos.copy(view.pos); this.look.copy(view.look); this.fov = view.fov;
    const c = this.camera; c.position.copy(this.pos); c.lookAt(this.look);
    // On a tall screen the lens is wider inside. After a touch it changes softly.
    this.wide = mix(this.wide0 ?? 0, smooth(this.zoom / 0.9), eased); c.fov = lens(this.fov, c.aspect, this.wide);
    const out = this.pos.distanceTo(new THREE.Vector3(0, GLASS_Y, 0)); this.inside = 1 - smooth((out - GLASS_R * 0.93) / (GLASS_R * 0.35));
    c.setViewOffset(this.w, this.h, 0, isTall(c.aspect) ? this.h * SHIFT * this.inside : 0, this.w, this.h);
    c.near = out > GLASS_R * 1.4 ? 20 * UNIT : 0.4; c.updateProjectionMatrix(); c.updateMatrixWorld();
    // 1 near the ground, 0 high above it: there the streets shine as they do from outside, and the shadows reach over the whole floor.
    this.close = this.inside * (1 - smooth((this.pos.y - 18) / 34)); this.low = this.inside * (1 - smooth((this.pos.y - 50) / 20)); this.focus = this.pos.distanceTo(this.look); this.aperture = 3.2;
    if (this.inside > 0.5 && this.town) {
      const at = V(this.pos.toArray()).applyAxisAngle(Y, -this.yaw).toArray(), seen = { pos: at, look: V(this.look.toArray()).applyAxisAngle(Y, -this.yaw).toArray(), fov: this.fov };
      const list = [treePoints(this.town.plan), doorPoints(this.town.plan), ...(this.best.subject ? [[this.best.subject.at]] : [])].filter((o) => missing(seen, c.aspect, o) < 0.2).flat();
      if (list.length) Object.assign(this, focusFor(at, list));
      // Along the street everything is sharp up to its end.
      const film = this.filmed !== undefined && this.town.film; if (film?.street) { const { street, door } = film.marks, w = smooth((this.filmed - street) / 1.6) * (1 - smooth((this.filmed - door) / 2)); this.focus = mix(this.focus, 30, w); this.aperture = mix(this.aperture, 0.4, w); }
    }
    this.spin = dt > 0 ? (this.yaw - before) / dt : 0;
  }

  next() {
    const s = this.queue.shift();
    this.white = Math.max(this.white, this.tour.kind === 'rest' && !this.atLast ? 0 : 1);
    if (s) { this.tour = { kind: 'shot', t: 0, dur: s.dur, shot: s }; this.white = 1; } else { this.stand(this.town.best); this.yaw = this.nearYaw; this.lift = 0; this.near = 1; const yaw = this.yaw + 0.9; this.tour = { kind: 'out', t: 0, dur: 11, way: this.way(this.free({ yaw, pitch: this.tilt, zoom: 0 }), yaw, this.yaw) }; }
  }
}
