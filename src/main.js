import * as THREE from '../vendor/three/three.module.js';
import { $, label, name, say, setupSearch } from './ui.js';
import { t, lang } from './i18n.js';
import { PLACES } from './places.js';
import { makeMap } from './map.js';
import { nearestName } from './where.js';
import { countryAt, plateForYou, plateWord } from './country.js';
import { cleanText, decodePlace, encodePlace, movedPlace, roundPlace, LIMITS } from './hash.js';
import { ServiceError, get, loadPlace, nearTown, tidy } from './tiles.js';
import { FLOOR_R, NEAR, UNIT, planning } from './plan.js';
import { U, turn } from './materials.js';
import { Town } from './town.js';
import { Room, makeEnvironment } from './room.js';
import { Snow } from './snow.js';
import { Post } from './post.js';
import { CameraMan } from './camera.js';
import { Sound } from './sound.js';
import { Quality, pictureSize } from './quality.js';
import { WRITE_AT, plateScene, plateTime, retryAfter, describe, sceneTime } from './film.js';

label();
const canvas = $('view');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); } catch { $('dawn').classList.add('gone'); say(t.noWebGL, { hold: 0, fixed: true, final: true }); $('tools').hidden = $('search').hidden = true; }
if (renderer) start();

function start() {
  const calmQuery = matchMedia('(prefers-reduced-motion: reduce)');
  let calm = calmQuery.matches;
  const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
  const LEVELS = [
    { ratio: 0.75, samples: 0, dof: false, every: 4 }, { ratio: 1, samples: 0, dof: false, every: 3 }, { ratio: 1, samples: 4, dof: true, every: 2 }, { ratio: 1.35, samples: 4, dof: true, every: 1 }, { ratio: 1.75, samples: 4, dof: true, every: 1 },
  ];
  const quality = new Quality(phone ? 3 : devicePixelRatio > 1 ? 4 : 3);
  let level = quality.level;
  const detail = phone ? 0 : 1;

  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene(), env = makeEnvironment(renderer), globe = new THREE.Group(), man = new CameraMan(calm);
  scene.environment = env; scene.environmentIntensity = 0.42; scene.background = new THREE.Color(0x050409);
  const room = new Room(env); scene.add(room.group, globe);
  const moon = new THREE.DirectionalLight(0x8fb0ff, 1.4); moon.position.set(-95, 125, -80).multiplyScalar(UNIT); moon.castShadow = true;
  moon.shadow.mapSize.setScalar(phone ? 1024 : 2560); moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.12; moon.shadow.radius = 2.5;
  Object.assign(moon.shadow.camera, { near: 10, far: 340 * UNIT });
  const fill = new THREE.DirectionalLight(0xffb27a, 0.16); fill.position.set(60, 60, 150);
  scene.add(moon, moon.target, fill, new THREE.HemisphereLight(0x5677c4, 0x27355c, 0.7));
  const heroLight = new THREE.PointLight(0xffa04a, 0, 34, 1.7);
  const snow = new Snow(renderer, phone ? 128 : 256); globe.add(snow.points, heroLight); scene.add(snow.close);
  const post = new Post(renderer), sound = new Sound();

  let town = null, place = null, job = 0, abort = null, loading = false, cover = 1, storm = 1, arrival = null, time = 0, bellAt = 0, santaAt = 0, doorSeen = false, frame = 0, shadowDue = true, film = null, retry = 0, tries = 0, mapData = null, told = true, waiting = '';
  const fonts = Promise.all(['600 40px "EB Garamond"', 'italic 500 40px "EB Garamond"'].map((f) => document.fonts?.load(f))).catch(() => {});
  const lettered = new Set();
  const map = makeMap({ calm: () => calm, closed: () => { if (film && !town && waiting) wait(waiting); }, done: (p, moves) => {
    say(''); open(movedPlace(place, p, moves), { ask: 'text' });
  } });

  const engrave = () => {
    if (film?.asking) return;
    const eve = `${plateWord(place.country)} ${place.year}`, text = place.street !== undefined ? [place.street, [place.city, eve].filter(Boolean).join(' · '), place.greeting] : [plateForYou(place.country), eve, place.greeting], face = '600 40px "EB Garamond"', all = text.join('');
    // Letters such as ż are in a font file of their own.
    if (document.fonts?.check(face, all) === false && !lettered.has(all)) { lettered.add(all); document.fonts.load(face, all).then(() => engrave(), () => {}); }
    room.engrave(text); $('plateView').getContext('2d').drawImage(room.map.image, 0, 0, 768, 256); if (!$('card').open) readOut(text);
  };
  const readOut = ([street, where, greeting]) => { const text = [greeting, street, where].filter(Boolean).join('. '); if ($('plate').textContent !== text) $('plate').textContent = text; };
  const entitle = () => { document.title = [place.street || place.greeting, t.title].filter(Boolean).join(' · '); };
  // A quiet offer after an own search. A touch or some seconds take it away.
  let hintAt = 0, hintKind = '';
  function showHint(kind) { hintKind = kind; $('hint').textContent = kind === 'house' ? t.notYours : t.ownText; $('hint').hidden = false; clearTimeout(hintAt); hintAt = setTimeout(hideHint, 10000); }
  function hideHint() { clearTimeout(hintAt); $('hint').hidden = true; }
  const FIELDS = { line: 'street', town: 'city', greeting: 'greeting' }, edited = new Set(), wrote = (p, f) => { p.own = [...new Set([...(p.own ?? []), FIELDS[f]])]; };
  const thisYear = () => new Date().getFullYear();
  const nextFrame = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });

  async function dataFor(p, signal) {
    const ready = PLACES.find((q) => Math.abs(q.lat - p.lat) < 2e-5 && Math.abs(q.lon - p.lon) < 2e-5);
    if (ready) try { return tidy(await get(new URL(`../places/${ready.id}.json`, import.meta.url), signal, 'json')); } catch (e) { if (signal.aborted) throw e; }
    return loadPlace(p.lat, p.lon, signal);
  }

  // The borders are loaded only for a place that does not bring its country. Without them the plate has its general words.
  let borders = null;
  async function countryOf(p) {
    if (p.country) return p.country;
    try { return countryAt(p.lat, p.lon, await (borders ??= get(new URL('../places/countries.json', import.meta.url), undefined, 'json'))); } catch { borders = null; }
  }

  function cancel() {
    job++; abort?.abort(); loading = false; clearTimeout(retry); retry = 0;
    if (arrival && !arrival.swapped) { arrival.next.dispose(); arrival = null; }
  }

  async function open(p, { remember = true, quiet = false, first = false, ask = '' } = {}) {
    p = roundPlace(p); cancel(); edited.clear(); waiting = '';
    const mine = job; abort = new AbortController();
    const { signal } = abort, before = location.hash, { data: given, ...asked } = p, stale = () => mine !== job;
    p = asked;
    loading = true; let next = null;
    if (town && !quiet) { say(t.building(p.street || p.city || '…'), { hold: 0 }); snow.shake(calm ? 0.1 : 0.55); }
    const land = countryOf(p);
    try {
      const data = await dataFor(p, signal).catch((e) => { if (given && e instanceof ServiceError) return given; throw e; });
      const city = p.city ?? await nearTown(p.lat, p.lon, signal), country = await land;
      if (stale()) return false;
      const target = { ...p, country, street: p.street ?? cleanText(nearestName(data), LIMITS.street), city: cleanText(city, LIMITS.city), greeting: p.greeting || '', year: p.year ?? thisYear() };
      const steps = planning({ ...data, number: p.number }); let made;
      while (!(made = steps.next()).done) { await nextFrame(); if (stale()) return false; }
      await Promise.race([fonts, new Promise((r) => setTimeout(r, 2500))]);
      next = new Town(made.value, detail);
      for (const _ of next.build()) { await nextFrame(); if (stale()) { next.dispose(); return false; } }
      for (const _ of next.findView(man.camera.aspect, !!film)) { await nextFrame(); if (stale()) { next.dispose(); return false; } }
      for (const [k, v] of [['bauble', 2.4], ['pane', 1.2], ['ice', 1.6]]) { next.M[k].envMap = env; next.M[k].envMapIntensity = v; }
      await renderer.compileAsync(next.group, man.camera, scene);
      if (stale()) { next.dispose(); return false; }
      arrival = { next, data, place: target, t: 0, swapped: !town && !film, remember, quiet, ask, hash: before };
      next = null;
      if (arrival.swapped) swap();
      return true;
    } catch (e) {
      if (stale() || signal.aborted) { next?.dispose(); return false; }
      next?.dispose();
      const down = e instanceof ServiceError || e instanceof SyntaxError;
      if (first) wait(down ? t.waitMap : t.failed); else say(down ? t.mapDown : t.failed, { hold: 8000 });
      if (down || !first) again();
      if (!(e instanceof ServiceError)) console.error(e);
      return false;
    } finally { if (!stale()) loading = false; }
  }

  // A shared globe that cannot be built: the plate stays readable, the glass stays full of snow, and no other street takes its place.
  // A hidden tab asks nothing. It tries again as soon as it is seen.
  const attempt = () => { if (film && !document.hidden) open(film.place, { remember: false, first: true }); };
  function again() { if (film) retry = setTimeout(attempt, retryAfter(tries++) * 1000); }
  function wait(text) { waiting = text; say(text, { hold: 0 }); wake(); }

  function swap() {
    const a = arrival, first = !town;
    // What the visitor wrote while this globe was loading goes with it.
    for (const f of edited) { a.place[FIELDS[f]] = place[FIELDS[f]]; wrote(a.place, f); }
    const own = edited.size > 0; edited.clear();
    town?.dispose(); town = a.next; told = !town.plan.invented; mapData = a.data; place = a.place; a.swapped = true; a.t = 0;
    globe.add(town.group); town.activate(); const tr = town.plan.tree; heroLight.position.set(tr.x, tr.h * 0.5 + town.plan.landAt(tr.x, tr.z), tr.z); snow.sim.uniforms.tTop.value = town.topTexture;
    U.uRise.value = 0; U.uLights.value = 0; cover = 0.7; storm = 1; const shown = film; if (film) { a.film = true; a.t = 0; film = null; say(''); } room.engraving.uWritten.value = 2; man.setTown(town);
    // The link of this globe, before an open text window changes it.
    const link = a.remember || own ? encodePlace(place) : a.hash;
    if (location.hash !== link) history[a.remember ? 'pushState' : 'replaceState'](null, '', link || location.pathname + location.search);
    if ($('card').open) { fillCard(); refreshCard(); } else engrave();
    entitle(); hideHint();
    if (!first && !shown && !a.quiet) say(t.done(place.street), { hold: 2500 });
    snow.shake(calm ? 0.1 : 1); bellAt = time + 13; santaAt = time + (shown ? 0 : 3); doorSeen = false; shadowDue = true;
    name('enter', t.inside); $('enter').setAttribute('aria-pressed', 'false');
  }

  function shake(power = 1, x = 0, z = 0) {
    snow.shake(calm ? 0.14 : power, x, z); sound.gust(power); man.idle = 0;
    if (!calm && navigator.vibrate && phone) navigator.vibrate(30);
  }

  let last = 0, slow = [], lastRatio = 0;
  function resize() {
    const w = innerWidth, h = innerHeight, r = Math.min(devicePixelRatio, LEVELS[level].ratio);
    renderer.setPixelRatio(r); renderer.setSize(w, h, false); man.resize(w, h); room.arrange(w / h < 0.8, post.glass.uniforms.uCandle.value);
    post.size(Math.round(w * r), Math.round(h * r), LEVELS[level].samples, LEVELS[level].dof); lastRatio = r;
  }

  let raf = 0;
  const loop = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); };
  function tick(now) {
    if (document.hidden) { last = 0; return; }
    loop();
    if (map.isOpen()) { last = 0; return; }
    const raw = last ? (now - last) / 1000 : 0.016; last = now;
    const dt = Math.min(raw, 0.05);
    time += dt; frame++;
    step(dt);
    draw();
    if (!loading && !arrival && raw < 0.5) {
      slow.push(raw);
      if (slow.length >= 45) { slow.sort((a, b) => a - b); const mid = slow[22]; slow = []; stats.ms = mid * 1000; if (quality.next(mid) !== level) { level = quality.level; resize(); draw(); } }
    } else slow = [];
  }

  // From outside the shadows cover the whole floor. Inside they cover the houses near the home, and are sharp there.
  function aimMoon() {
    const away = Math.hypot(man.pos.x, man.pos.z) - 45, i = (man.close ?? 0) * Math.max(0, Math.min(1, 1 - away / 25)), r = FLOOR_R * 1.16 + (NEAR - FLOOR_R * 1.16) * i, { x: cx, z: cz } = town.plan.hub, c = moon.shadow.camera;
    moon.target.position.set(cx * i, 0, cz * i).applyAxisAngle(globe.up, man.yaw); moon.position.set(-95, 125, -80).multiplyScalar(UNIT).add(moon.target.position);
    Object.assign(c, { left: -r, right: r, top: r, bottom: -r }); c.updateProjectionMatrix();
  }

  let candle = 1, dim = 0;
  function step(dt) {
    const now = sceneTime(calm, time, town);
    U.uTime.value = now;
    if (film) {
      const ready = arrival && !arrival.swapped;
      if (!film.asking || film.t < WRITE_AT) film.t += dt;
      const s = calm ? { candle: 1, room: Math.min(1, film.t / 1.2), written: 2 } : plateScene(film.t, room.letters), leave = calm ? 4.5 : plateTime(room.letters);
      candle = s.candle; dim = s.room; room.engraving.uWritten.value = film.asking ? 0 : s.written;
      if (ready && !film.asking && film.t > leave) film.out = (film.out ?? 0) + dt;
      if (calm && film.out) dim = Math.max(0, 1 - film.out / 0.9);
      if (film.out && (!calm || film.out > 0.9)) { swap(); if (calm) { U.uRise.value = U.uLights.value = cover = 1; storm = 0; snow.energy = 0; arrival = null; man.tour = null; man.yaw = man.want.yaw; } }
    } else { candle += (1 - candle) * Math.min(1, dt * 4); dim = Math.min(1, dim + dt / 1.2); }
    if (arrival) {
      const a = arrival; a.t += dt;
      if (!a.swapped) { if (!film) { storm = Math.min(1.6, storm + dt * 2.2); if (storm > 1.45) swap(); } }
      else {
        const k = calm ? 0.45 : 1, [rise, lights] = a.film ? [0, 1.2] : [0.5, 2.4];
        U.uRise.value = Math.min(1, Math.max(0, a.t - rise) / (4.6 * k)); U.uLights.value = Math.min(1, Math.max(0, a.t - lights) / (6.5 * k)); shadowDue = true;
        if (U.uLights.value >= 1) { arrival = null; if (a.ask && !a.film) setTimeout(() => { if (town === a.next && !arrival) showHint(a.ask); }, town.plan.invented ? 7400 : 300); }
      }
    }
    // During the film for a friend this line waits until the camera rests.
    if (!told && !arrival && !loading && (!man.tour || man.tour.kind === 'rest')) { told = true; say(t.cabin, { hold: 7000 }); }
    const swirl = Math.min(1, snow.energy);
    const target = !town ? 1 : calm ? 0 : swirl * swirl * 0.95;
    if (!arrival || arrival.swapped) storm += (target - storm) * Math.min(1, dt * (target > storm ? 5 : 0.9));
    if (swirl > 0.25 && !calm) cover = Math.max(0.3, cover - dt * swirl * 0.3); else cover = Math.min(1, cover + dt / 12);
    U.uSnow.value = cover; U.uGlow.value = 2.3 - 1.3 * (man.close ?? 0); U.uPool.value = 1 - (man.low ?? 0);
    // The tour waits until the sleigh has crossed the picture.
    const passing = town && !man.tour && man.inside > 0.5 && (town.santaRun || town.santaSeek); man.update(dt, time, loading || !!arrival || $('card').open || !$('panel').hidden || !!passing);
    if (!town) { renderer.shadowMap.needsUpdate = true; room.update(time, candle, man.hush); snow.shake(calm ? 0.1 : 0.8); snow.step(dt, time, 0, calm); return; }
    globe.rotation.y = man.yaw; globe.updateMatrixWorld(); turn.value.copy(globe.matrixWorld);
    snow.step(dt, time, man.tour ? 0 : man.spin * 0.45, calm);
    if (!calm) callSanta();
    if (time > bellAt) { if (town.bell) sound.bells(5); bellAt = time + 70; }
    town.update(now, calm); room.update(time, candle, man.hush);
    const { tree } = town.plan; town.boards.update({ camera: man.camera, yaw: man.yaw, inside: man.inside ?? 0, height: innerHeight, aspect: man.camera.aspect, names: man.names, home: man.home().clone().setX(tree.x).setZ(tree.z) });
    const spoken = describe(t, town.boards.names, town.plaque?.text); if ($('names').textContent !== spoken) $('names').textContent = spoken;
    heroLight.intensity = 12 * town.plan.tree.r * Math.max(0, Math.min(1, (U.uLights.value - 0.76) * 5)) * (1 + 0.04 * Math.sin(time * 6));
    if (frame % LEVELS[level].every === 0 || shadowDue) { aimMoon(); renderer.shadowMap.needsUpdate = true; shadowDue = false; }
    const inside = man.zoom > 0.6 || (man.tour && man.inside > 0.5);
    if (inside !== wasInside) { wasInside = inside; santaAt = Math.min(santaAt, time + 4); name('enter', inside ? t.outside : t.inside); $('enter').setAttribute('aria-pressed', String(inside)); }
  }
  let wasInside = false;

  // The sleigh comes at the door if there is free sky, in the last picture, and then again and again where the camera stays.
  let seekFor = null;
  function callSanta() {
    const f = man.filmed, marks = town.film?.marks;
    // A way that is still sought for another view is no use.
    const T = man.tour, stays = /film|rest/.test(T?.kind) ? man.best : T ?? (man.idle > 0.3 && man.best);
    if (town.santaSeek && seekFor !== stays) { town.santaSeek = null; santaAt = time + 1; }
    if (town.santaRun || town.santaSeek) return;
    seekFor = stays;
    if (f !== undefined && f < marks.last + 0.8) { if (!doorSeen && f > marks.door + 0.5) { doorSeen = true; town.seekSanta(time, (s) => man.ahead(s), { secs: 8, least: 2.5, sky: 0.7 }, () => {}); } return; }
    // A shot of the tour is short, so the sleigh starts with it or not at all.
    const shot = man.tour?.kind === 'shot'; if (shot && man.tour.t > 0.5) return;
    if (time < santaAt - (shot ? 12 : 0) || man.tour?.kind === 'plate' || /^(in|out)$/.test(man.tour?.kind) || man.from) return;
    // From outside only if the view stays long enough.
    if (man.inside < 0.5) { if (man.tour ? man.tour.dur - man.tour.t < 7 : man.idle > 4) return; town.startSanta(time, man.yaw); santaAt = time + 35; return; }
    if (!man.tour && (man.idle < 0.6 || !man.settled)) return;
    santaAt = time + 5; town.seekSanta(time, (s) => man.ahead(s), f < marks?.last + 2 ? { lead: 2.4 } : {}, (way) => { santaAt = time + (way ? 35 : 5); });
  }

  let drawn = false;
  function draw(ratio = lastRatio) {
    const px = (innerHeight * ratio) / (2 * Math.tan((man.camera.fov * Math.PI) / 360)), i = man.inside ?? 0;
    snow.material.uniforms.uPx.value = px; snow.material.uniforms.uNear.value = 1 - i; if (town) town.M.smoke.uniforms.uPx.value = px;
    room.group.visible = i < 0.999;
    post.render(scene, man.camera, { uInside: i, uStorm: storm * (1 - i * 0.55), uFocus: Math.max(5, man.focus), uAperture: i > 0.5 ? man.aperture : 620 * UNIT, uSky: 0.62 + 0.36 * i, uYaw: man.yaw, uWhite: man.white ** 1.5, t: time, uFade: dim, uCandleLight: candle, uHush: man.hush });
    if (!drawn) { drawn = true; $('dawn').classList.add('gone'); }
  }

  // Pointer, wheel, keys, motion
  const held = new Map(); let pinch = 0, swing = 0, swingSign = 0, swingAt = 0;
  canvas.addEventListener('pointerdown', (e) => { try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } held.set(e.pointerId, e); pinch = 0; swing = 0; canvas.classList.add('held'); hand(); });
  canvas.addEventListener('pointermove', (e) => {
    const o = held.get(e.pointerId);
    if (!o) return;
    const dx = e.clientX - o.clientX, dy = e.clientY - o.clientY;
    held.set(e.pointerId, e); man.idle = 0;
    if (held.size === 1) {
      man.drag(dx, dy);
      const s = Math.sign(dx), v = Math.abs(dx) / Math.max(4, e.timeStamp - o.timeStamp);
      if (e.timeStamp - swingAt > 700) swing = 0;
      if (s && v > 1.1 && s !== swingSign) { swingSign = s; swingAt = e.timeStamp; if (++swing > 2) { shake(1, s * 0.6); swing = 0; } }
    } else if (held.size === 2) { const [a, b] = [...held.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (pinch) man.zoomBy((d - pinch) * 0.0032); pinch = d; }
  });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(n, (e) => { held.delete(e.pointerId); pinch = 0; if (!held.size) canvas.classList.remove('held'); });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); hand(); if (!town) return; man.zoomBy(-Math.max(-90, Math.min(90, e.deltaY * (e.deltaMode ? 30 : 1))) * 0.0014); }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || (!town && !film)) return;
    const act = { ArrowLeft: () => man.drag(-26, 0), ArrowRight: () => man.drag(26, 0), ArrowUp: () => man.drag(0, 22), ArrowDown: () => man.drag(0, -22), '+': () => man.zoomBy(0.08), '=': () => man.zoomBy(0.08), '-': () => man.zoomBy(-0.08), s: () => shake(), ' ': () => shake(), Enter: enter, m: toggleSound }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!act) return;
    e.preventDefault(); if (e.key !== 'Enter' && e.key.toLowerCase() !== 'm') hand(); act();
  });

  // A touch ends the film at once. What still has to grow and light up goes on, and the camera belongs to the visitor.
  function hand() {
    hideHint();
    if (film) { film.t = Math.max(film.t, calm ? 4.5 : plateTime(room.letters)); if (calm) return; }
    man.touch();
  }

  // The controls step aside when nobody uses them.
  let quietAt = 0;
  function wake() { document.body.classList.remove('quiet'); clearTimeout(quietAt); quietAt = setTimeout(hush, 5000); }
  function hush() { if (map.isOpen() || $('card').open || !$('panel').hidden || $('message').classList.contains('show')) return wake(); document.body.classList.add('quiet'); }
  for (const n of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'focusin']) addEventListener(n, wake, { passive: true });

  let motion = false, bump = 0, bumpAt = 0;
  const onMotion = (e) => { const a = e.accelerationIncludingGravity; if (!a) return; const f = Math.hypot(a.x || 0, a.y || 0, a.z || 0); if (Math.abs(f - 9.81) > 9) { if (e.timeStamp - bumpAt > 600) bump = 0; bumpAt = e.timeStamp; if (++bump > 2) { bump = 0; if (town) { man.touch(); shake(1, a.x > 0 ? 0.5 : -0.5); } } } };
  function askMotion() {
    if (motion || !phone || !window.DeviceMotionEvent) return;
    motion = true;
    const ok = () => { addEventListener('devicemotion', onMotion); say(t.motion, { hold: 3500 }); };
    if (DeviceMotionEvent.requestPermission) DeviceMotionEvent.requestPermission().then((r) => { if (r === 'granted') ok(); }).catch(() => { motion = false; }); else ok();
  }

  function enter() { if (!town) return; const go = !wasInside; man.touch(); if (go) man.fly(4.5); else { man.want.zoom = 0; man.want.pitch = man.tilt; } }
  async function toggleSound() { $('music').hidden = true; const on = await sound.toggle(); $('sound').setAttribute('aria-pressed', String(on)); name('sound', on ? t.soundOff : t.soundOn); if (on && town?.bell) bellAt = time + 6; }
  $('shake').addEventListener('click', () => { if (!town) return; askMotion(); man.touch(); shake(); });
  $('enter').addEventListener('click', enter);
  $('sound').addEventListener('click', toggleSound); $('music').addEventListener('click', toggleSound);

  $('photo').addEventListener('click', () => {
    if (!town) return;
    const w = innerWidth, h = innerHeight, gl = renderer.getContext(), full = LEVELS[level];
    const size = pictureSize(w, h, lastRatio, { budget: phone ? 110e6 : 420e6, side: Math.min(renderer.capabilities.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)), samples: phone ? full.samples : 4 }), r = size.ratio;
    const back = () => { resize(); draw(); };
    while (gl.getError() && !gl.isContextLost());
    renderer.setPixelRatio(r); renderer.setSize(w, h, false); post.size(Math.round(w * r), Math.round(h * r), size.samples, full.dof || !phone); draw(r);
    if (gl.isContextLost() || gl.getError()) { back(); say(t.photoFail); return; }
    canvas.toBlob((blob) => {
      if (!blob) { say(t.photoFail); return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${lang === 'de' ? 'schneekugel' : 'snow-globe'}-${place.street.normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'street'}.png`;
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); say(t.saved);
    });
    back();
  });

  const linkNow = () => new URL(encodePlace(place), location.href).href;
  const refreshCard = () => { place.street = cleanText($('line').value, LIMITS.street); place.city = cleanText($('town').value, LIMITS.city); entitle(); place.greeting = cleanText($('greeting').value, LIMITS.greeting); engrave(); $('link').value = linkNow(); history.replaceState(null, '', encodePlace(place)); };
  const fillCard = () => { for (const f in FIELDS) $(f).value = place[FIELDS[f]]; };
  const write = (field) => { if (!town) return; hideHint(); man.touch(); man.want.zoom = 0; fillCard(); $('link').value = linkNow(); $('card').showModal(); $(field).focus(); $(field).select(); };
  $('share').addEventListener('click', () => write('greeting'));
  const chart = (from, wide) => { hideHint(); if (film && !town) say(''); map.open(town ? place : null, mapData, { wide, from }); };
  $('house').addEventListener('click', () => { if (town) chart($('house'), false); }); $('pick').addEventListener('click', () => { if (!map.isOpen()) chart($('pick'), true); });
  $('hint').addEventListener('click', () => { if (hintKind === 'house') chart($('house'), false); else write('line'); });
  for (const n in FIELDS) $(n).addEventListener('input', () => { wrote(place, n); if (loading || arrival) edited.add(n); refreshCard(); });
  for (const n in FIELDS) $(n).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('cardSend').click(); } });
  $('link').addEventListener('focus', () => $('link').select());
  $('cardSend').addEventListener('click', async () => {
    refreshCard();
    const url = linkNow();
    if (navigator.share) { try { await navigator.share({ title: t.shareText(place.street), text: place.greeting || t.shareText(place.street), url }); $('card').close(); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); $('card').close(); say(t.copied); } catch { $('link').focus(); $('link').select(); $('privacy').textContent = t.copyFail; }
  });
  $('card').addEventListener('close', () => { engrave(); $('privacy').textContent = t.privacy; man.idle = 0; });

  setupSearch((p) => { if (map.isOpen()) map.goTo({ lat: p.lat, lon: p.lon, street: p.street, city: p.city }); else open({ lat: p.lat, lon: p.lon, street: p.street, city: p.city, country: p.country, number: p.number, greeting: place?.greeting }, { ask: p.id ? '' : p.street === undefined ? 'text' : 'house' }); });
  const home = () => ({ ...PLACES[0] });
  const fromHash = async () => {
    const p = decodePlace(location.hash);
    waiting = ''; map.shut();
    if (town && place && p && encodePlace({ ...p, country: p.country ?? place.country }) === encodePlace(place)) { cancel(); say(''); return; }
    if (p) p.year ??= thisYear();
    if (p && !town) { say(''); tries = 0; place = { ...p }; const shown = film = { t: 0, place: p, asking: true }; if (!p.country) room.engrave(['', '', '']); countryOf(p).then((c) => { shown.asking = false; if (film === shown) { place.country = p.country = c; engrave(); } }); man.startFilm(); hush(); $('music').hidden = false; setTimeout(() => { $('music').hidden = true; }, 40000); }
    if (p) { await open(p, { remember: false, first: !town }); return; }
    film = null; wake();
    await open(home(), { remember: false, quiet: location.hash.length > 1 }); if (location.hash.length > 1) say(t.badLink, { hold: 7000 });
  };
  addEventListener('hashchange', fromHash);
  calmQuery.addEventListener('change', (e) => { calm = man.calm = e.matches; if (calm) man.touch(); });
  document.addEventListener('visibilitychange', () => { sound.pause(document.hidden); if (!document.hidden) { last = 0; loop(); if (retry) attempt(); } });
  addEventListener('resize', () => { resize(); });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); say(t.lost, { hold: 0, fixed: true, final: true }); });
  canvas.addEventListener('webglcontextrestored', () => location.reload());

  const stats = { get level() { return level; }, get info() { return renderer.info.render; }, ms: 0, man, get town() { return town; }, get arrival() { return arrival; }, map, get place() { return place; }, snow, get storm() { return storm; }, get job() { return { loading, job }; } };
  if (new URLSearchParams(location.search).has('debug')) window.globe = stats;
  resize(); wake();
  fonts.then(() => { if (place) engrave(); });
  fromHash(); loop();
}
