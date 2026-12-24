// Everything outside the glass: the wooden base with the brass plate, the sill, the candle, fir twigs, the window.
import * as THREE from '../vendor/three/three.module.js';
import * as P from './parts.js';
import { NOISE, U, roomGLSL } from './materials.js';
import { rng } from './geo.js';
import { UNIT } from './plan.js';
import { PLATE, plateRows } from './plate.js';
import { Cards, SPRIG, sprigTexture } from './fir.js';

const SILL_Y = -46;

export function makeEnvironment(renderer) {
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying vec3 d; ${roomGLSL} void main(){ gl_FragColor=vec4(roomLight(normalize(d)),1.); }` });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), mat);
  scene.add(mesh);
  const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(scene, 0.01);
  pm.dispose(); mat.dispose(); mesh.geometry.dispose();
  return rt.texture;
}

function wood(params, scale, dark, light) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3, ...params });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vO;\n${NOISE}`).replace('#include <color_fragment>', `
      vec3 q=vO*vec3(${scale.join()}); float w=fbm(q.xz*.6+q.y)*3.2; float ring=.5+.5*sin((q.y*5.+w*4.+fbm(q.xy*2.)*3.)*2.4);
      float fine=vnoise(vec2(q.x*2.+q.z*2.,q.y*34.)); diffuseColor.rgb=mix(vec3(${dark}),vec3(${light}),ring*.62+fine*.3); diffuseColor.rgb*=.8+.35*fbm(q.xz*3.+q.y*2.);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor*=.8+.5*ring;');
  };
  m.customProgramCacheKey = () => 'wood' + scale.join() + dark;
  return m;
}

export class Room {
  constructor(env) {
    this.group = new THREE.Group(); this.group.scale.setScalar(UNIT);
    const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); this.group.add(m); return m; };
    const walnut = wood({ envMap: env, envMapIntensity: 1.15 }, [0.012, 0.03, 0.012], '.05,.018,.008', '.2,.082,.034');
    const curve = [[76, 1.5], [80.5, 4.6], [83.5, 4.4], [85.5, 2], [85.8, -1], [84, -3.4], [82.6, -5], [83.4, -6.4], [86, -7.4], [88, -9], [94.5, -31], [97, -33], [99.5, -35], [101.5, -38], [101.5, -41], [99, -43.5], [97, -44], [97, -46], [0, -46]];
    add(P.lathe(curve.reverse(), 128), walnut);
    const brass = new THREE.MeshStandardMaterial({ color: 0xc08a3a, metalness: 1, roughness: 0.3, envMap: env, envMapIntensity: 2.2 });
    const band = (r, y, t) => { const g = new THREE.TorusGeometry(r, t, 10, 160); g.rotateX(Math.PI / 2); add(g, brass, 0, y, 0); };
    band(82.9, -5.6, 0.75); band(96, -32.3, 0.6);

    this.engraving = { uBlank: { value: null }, uOrder: { value: null }, uWritten: { value: 2 } };
    const sheet = (w, color) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: w / 3 }), t = new THREE.CanvasTexture(c); if (color) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
    this.map = sheet(1536, true); this.blank = sheet(1536, true); this.bumpMap = sheet(1536); this.order = sheet(768); this.order.generateMipmaps = false; this.order.minFilter = this.order.magFilter = THREE.NearestFilter;
    this.engraving.uBlank.value = this.blank; this.engraving.uOrder.value = this.order;
    const arc = 0.63, plate = new THREE.CylinderGeometry(89.1, 94.9, 19.4, 64, 1, true, -arc / 2, arc);
    const brassPlate = new THREE.MeshStandardMaterial({ map: this.map, bumpMap: this.bumpMap, bumpScale: 2.6, metalness: 0.8, roughness: 0.42, envMap: env, envMapIntensity: 2.1 });
    // Letters appear in their order. A fresh letter glows for a moment.
    brassPlate.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.engraving);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uBlank,uOrder; uniform float uWritten; float gCut,gHot;')
        .replace('#include <map_fragment>', 'float ord=texture2D(uOrder,vMapUv).r; float age=uWritten-ord; gCut=ord<.003?1.:smoothstep(0.,.02,age); vec4 full=texture2D(map,vMapUv), bare=texture2D(uBlank,vMapUv); gHot=ord<.003?0.:smoothstep(0.,.015,age)*exp(-max(age,0.)*16.)*smoothstep(.05,.3,dot(bare.rgb-full.rgb,vec3(.5))); diffuseColor*=mix(bare,full,gCut);')
        .replace('#include <normal_fragment_maps>', 'normal=perturbNormalArb(-vViewPosition,normal,dHdxy_fwd()*gCut,faceDirection);')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vec3(3.4,1.5,.4)*gHot;');
    };
    this.plate = add(plate, brassPlate, 0, -20.4, 0);

    const oak = wood({ envMap: env, envMapIntensity: 0.6, roughness: 0.55, clearcoat: 0.15 }, [0.004, 0.02, 0.03], '.075,.036,.017', '.19,.1,.05');
    const top = new THREE.BoxGeometry(1500, 14, 1000); top.translate(0, -7, 0);
    this.sill = add(top, oak, 0, SILL_Y, 240);
    const ao = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 u; void main(){ u=uv-.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 u; void main(){ float d=length(u)*2.; gl_FragColor=vec4(0.,0.,0.,.88*smoothstep(1.,.62,d)); }' });
    const disc = new THREE.PlaneGeometry(300, 300); disc.rotateX(-Math.PI / 2); add(disc, ao, 0, SILL_Y + 0.3, 0);

    const frame = new THREE.MeshStandardMaterial({ color: 0x6d5f50, roughness: 0.6, envMap: env, envMapIntensity: 0.5 });
    for (const [x, y, w, h] of [[-172, 190, 15, 560], [172, 190, 15, 560], [-470, 190, 26, 560], [470, 190, 26, 560], [0, 236, 940, 13], [0, -38, 960, 24]]) add(new THREE.BoxGeometry(w, h, 18), frame, x, y, -262);
    add(new THREE.PlaneGeometry(900, 900), frame, -930, 190, -262); add(new THREE.PlaneGeometry(900, 900), frame, 930, 190, -262);
    this.outside = new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime }, vertexShader: 'varying vec2 q; void main(){ q=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 q; uniform float uTime; ${NOISE}
      void main(){ vec2 p=q/400.; float y=p.y+.32;
        vec3 c=mix(vec3(.17,.25,.46),vec3(.035,.07,.2),smoothstep(-.1,1.1,y)); c+=vec3(.34,.17,.12)*exp(-pow((y-.02)*5.,2.))*.6;
        float hill=.1+.07*vnoise(vec2(p.x*2.2,1.))+.03*vnoise(vec2(p.x*7.,4.)); c=mix(c,vec3(.07,.11,.22),smoothstep(hill+.02,hill-.02,y)); float h2=-.02+.05*vnoise(vec2(p.x*3.+5.,2.)); c=mix(c,vec3(.13,.19,.33),smoothstep(h2+.02,h2-.02,y));
        for(int i=0;i<26;i++){ float f=float(i); vec2 o=vec2(h21(vec2(f,1.))*3.2-1.6,-.36+.3*h21(vec2(f,2.))*h21(vec2(f,5.))+.02); float r=.018+.034*h21(vec2(f,3.)); float d=length(p-o); float k=smoothstep(r,r*.86,d)*(.55+.45*smoothstep(r*.4,r,d)); vec3 w=mix(vec3(1.,.42,.12),vec3(1.,.62,.3),h21(vec2(f,4.))); if(i%9==4) w=vec3(1.,.2,.12); c+=w*k*(.5+.7*h21(vec2(f,6.))); }
        for(int L=0;L<3;L++){ float s=5.+float(L)*4.; vec2 g=p*s+vec2(sin(uTime*.2+float(L))*.4,uTime*(.35+.1*float(L))); vec2 id=floor(g); vec2 f=fract(g)-.5; float r=h21(id+float(L)*17.); f+=vec2(r-.5,fract(r*7.)-.5)*.6; c+=vec3(.45,.55,.8)*smoothstep(.1,.02,length(f))*step(.45,r)*.2; }
        gl_FragColor=vec4(c*.4,1.); }`,
    });
    add(new THREE.PlaneGeometry(1700, 1200), this.outside, 0, 150, -520);

    this.light = new THREE.Group(); this.twigs = new THREE.Group(); this.group.add(this.light, this.twigs);
    this.candle((...a) => { const m = add(...a); this.light.add(m); return m; }, brass, 0, 0);
    this.greens(env, 0, 0);
    this.warm = new THREE.PointLight(0xff9440, 1, 0, 1.25); this.light.add(this.warm);
  }

  // An upright screen has no room beside the globe, so the candle and the twigs stand in front of it.
  arrange(tall, candle) {
    this.light.position.set(tall ? -74 : -142, 0, tall ? 205 : -46); this.warm.position.set(0, 52, 16); this.tall = tall;
    this.twigs.position.set(tall ? 44 : 128, 0, tall ? 215 : 66);
    candle.set(this.light.position.x, 44, tall ? -46 : this.light.position.z).multiplyScalar(UNIT);
  }

  candle(add, brass, x, z) {
    const wax = this.wax = new THREE.MeshPhysicalMaterial({ color: 0xf0dfc0, roughness: 0.5, emissive: 0xff8a34, emissiveIntensity: 0.5 });
    wax.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvY=position.y;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vY;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance*=exp(-max(0.,72.-vY)*.045)*1.6+.03;');
    };
    add(P.lathe([[0, 0], [15, 0], [15, 66], [14.4, 71], [13, 72.4], [11, 70], [6, 67.5], [0, 67]], 40), wax, x, SILL_Y + 4, z);
    add(P.lathe([[0, 0], [30, 0], [31, 2], [30, 4], [19, 3.4], [17, 6], [16.4, 9], [15.4, 9], [15.4, 3], [0, 3]], 48), brass, x, SILL_Y, z);
    add(P.cyl(0.5, 0.6, 8, 6), new THREE.MeshBasicMaterial({ color: 0x120a06 }), x, SILL_Y + 74, z);
    this.flame = new THREE.ShaderMaterial({
      transparent: true, uniforms: { uTime: U.uTime },
      vertexShader: 'varying vec2 u; void main(){ u=uv; vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.); c.xy+=position.xy; gl_Position=projectionMatrix*c; }',
      fragmentShader: `varying vec2 u; uniform float uTime; void main(){ vec2 p=(u-vec2(.5,.12))*vec2(2.,1.25); float t=uTime; p.x+=(sin(t*5.3+p.y*4.)*.05+sin(t*9.1+p.y*7.)*.025)*p.y;
        float w=.17*sqrt(max(0.,p.y+.05))*(1.-p.y*1.03)*5.2; float f=smoothstep(w,w*.3,abs(p.x))*step(-.05,p.y)*step(p.y,.97); vec3 c=mix(vec3(1.,.42,.07),vec3(1.,.86,.5),smoothstep(.0,.6,f*(1.-p.y*.6)));
        c=mix(c,vec3(.12,.25,1.),smoothstep(.14,-.02,p.y)*.7); if(f<.04) discard; gl_FragColor=vec4(c*(.4+f)*5.,f); }`,
    });
    this.flameMesh = add(new THREE.PlaneGeometry(24, 29), this.flame, x, SILL_Y + 87, z);
  }

  greens(env, x, z) {
    const rand = rng(12), cards = new Cards();
    for (const [a, l, ox, oz, up] of [[2.75, 98, 60, -8, 0.02], [3.05, 84, 66, 22, 0.05], [2.4, 72, 58, -30, 0.08], [3.5, 66, 70, 40, 0.02], [0.35, 74, 40, -4, 0.06], [-0.5, 62, 46, -22, 0.1], [2.95, 58, 24, 6, 0.16]])
      for (let k = 0; k < 3; k++) cards.branch({ x: x + ox, y: SILL_Y + 7 + k * 3 + rand() * 3, z: z + oz, a: a + (k - 1) * 0.14, len: l * (1 - k * 0.12), droop: -l * up * (1 + k), w: l * 0.36, seg: 5, shade: 0.7 + k * 0.2, roll: (k - 1) * 0.35, snow: false, round: 0.3 });
    const g0 = cards.build(), needles = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide, alphaToCoverage: true, envMap: env, envMapIntensity: 0.7 });
    needles.onBeforeCompile = (s) => {
      s.uniforms.uSprig = { value: sprigTexture() };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 card,color; varying vec3 vCard; varying float vShade;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCard=card; vShade=color.r;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vShade; ${SPRIG}`).replace('#include <color_fragment>', 'vec3 sp=sprig(0.,false); float cv=clamp((sp.x-.42)/max(fwidth(sp.x),.12)+.5,0.,1.); if(cv<.3) discard; diffuseColor=vec4(mix(vec3(.03,.1,.05),vec3(.17,.4,.18),clamp(sp.y,0.,1.))*vShade,cv);');
    };
    const add = (g, m) => this.twigs.add(new THREE.Mesh(g, m));
    add(g0, needles);
    const red = new THREE.MeshPhysicalMaterial({ color: 0x9c0f14, roughness: 0.12, metalness: 0.55, clearcoat: 1, envMap: env, envMapIntensity: 1.6 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xc99333, roughness: 0.26, metalness: 1, envMap: env, envMapIntensity: 2 });
    for (const [dx, dz, r, m] of [[6, 22, 15, red], [38, 34, 10, gold]]) { const g = P.ball(r, 40, 28); g.translate(x + dx, SILL_Y + r, z + dz); add(g, m); const c = P.cyl(r * 0.18, r * 0.2, r * 0.3, 16); c.rotateX(0.5); c.translate(x + dx, SILL_Y + r * 2.05, z + dz + r * 0.45); add(c, gold); }
    const cone = [];
    for (let i = 0; i < 90; i++) { const t = i / 90, a = i * 2.4, r = 9.5 * Math.sin(Math.PI * (0.14 + t * 0.84)); const g = new THREE.ConeGeometry(3.1 * (1 - t * 0.5), 5.4, 4); g.rotateX(1.9); g.translate(0, 0, r * 0.62); g.rotateY(a); g.translate(0, t * 28, 0); cone.push(P.part(g, i % 3 ? '#5a3820' : '#7a5230')); }
    const cg = P.join(cone); cg.rotateZ(1.35); cg.rotateY(0.8); cg.translate(x + 74, SILL_Y + 9, z + 34); add(cg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  }

  engrave([street, place, greeting]) {
    const { w: W, h: H } = PLATE, g = this.map.image.getContext('2d'), b = this.bumpMap.image.getContext('2d'), o = this.order.image.getContext('2d'), rand = rng(3);
    const base = g.createLinearGradient(0, 0, W, H); base.addColorStop(0, '#c6ab74'); base.addColorStop(0.45, '#e2cb97'); base.addColorStop(1, '#b89a62');
    g.fillStyle = base; g.fillRect(0, 0, W, H); b.fillStyle = '#808080'; b.fillRect(0, 0, W, H); o.fillStyle = '#000'; o.fillRect(0, 0, W, H);
    for (let i = 0; i < 1100; i++) { g.fillStyle = `rgba(${rand() < 0.5 ? '70,50,20' : '255,244,214'},${rand() * 0.075})`; g.fillRect(rand() * W * 0.5, rand() * H, W * (0.4 + rand()), 1); }
    for (let i = 0; i < 46; i++) { const x = rand() * W, y = rand() < 0.5 ? rand() * 26 : H - rand() * 26, r = 30 + rand() * 80, s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, 'rgba(62,46,24,.26)'); s.addColorStop(1, 'rgba(62,46,24,0)'); g.fillStyle = s; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    const cut = (draw) => { g.save(); g.translate(0, 2.6); g.fillStyle = g.strokeStyle = 'rgba(255,248,224,.85)'; draw(g); g.restore(); g.fillStyle = g.strokeStyle = '#33230f'; draw(g); b.fillStyle = b.strokeStyle = '#000'; draw(b); };
    cut((c) => { c.lineWidth = 5; c.strokeRect(26, 26, W - 52, H - 52); c.lineWidth = 2; c.strokeRect(39, 39, W - 78, H - 78); });
    for (const x of [70, W - 70]) for (const y of [70, H - 70]) { const s = g.createRadialGradient(x - 4, y - 5, 1, x, y, 15); s.addColorStop(0, '#fff3cf'); s.addColorStop(1, '#77592a'); g.fillStyle = s; g.beginPath(); g.arc(x, y, 15, 0, 7); g.fill(); g.strokeStyle = '#33230f'; g.lineWidth = 4; g.beginPath(); g.moveTo(x - 9, y - 6); g.lineTo(x + 9, y + 6); g.stroke(); }
    this.blank.image.getContext('2d').drawImage(this.map.image, 0, 0);

    const face = (px, italic) => `${italic ? 'italic 500' : '600'} ${px}px "EB Garamond", Georgia, serif`;
    const rows = plateRows([street, place, greeting], (text, italic) => { g.font = face(100, italic); return g.measureText(text).width / 100; });
    if (street && !greeting) cut((c) => { c.lineWidth = 3; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(W / 2 + s * 30, 282); c.lineTo(W / 2 + s * 240, 282); c.stroke(); } c.beginPath(); for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3 + 0.52; c.moveTo(W / 2, 282); c.lineTo(W / 2 + Math.cos(a) * 17, 282 + Math.sin(a) * 17); } c.stroke(); });
    const total = rows.reduce((n, r) => n + r.text.length, 0);
    let count = 0;
    for (const r of rows) {
      cut((c) => { c.textAlign = 'left'; c.textBaseline = 'middle'; c.font = face(r.px, r.italic); c.fillText(r.text, W / 2 - g.measureText(r.text).width / 2, r.y); });
      g.font = face(r.px, r.italic);
      const x0 = W / 2 - g.measureText(r.text).width / 2, over = r.px * 0.1;
      [...r.text].forEach((_, i) => { const x = x0 + g.measureText(r.text.slice(0, i)).width, v = Math.round((++count / total) * 250) + 4; o.fillStyle = `rgb(${v},${v},${v})`; o.fillRect((x - over) / 2, (r.y - r.px * 0.62) / 2, W, (r.px * 1.24) / 2); });
    }
    this.letters = total;
    for (const m of [this.map, this.blank, this.bumpMap, this.order]) m.needsUpdate = true;
  }

  update(t, candle = 1, hush = 0) {
    const f = 1 + 0.05 * Math.sin(t * 7.3) + 0.04 * Math.sin(t * 13.7 + 1) + 0.05 * Math.sin(t * 3.1);
    // While the plate fills the screen, the light comes from the same side on every screen.
    if (this.tall) this.warm.position.set(-68 * hush, 52, 16 + (-235 - 16) * hush);
    this.warm.intensity = (this.tall ? 270 + 210 * hush : 480) * UNIT ** 1.25 * f * candle; this.wax.emissiveIntensity = 0.5 * candle; this.flameMesh.scale.setScalar(Math.max(0.001, Math.min(1.35, candle)));
  }
}
