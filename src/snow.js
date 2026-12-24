// Snow flakes simulated on the graphics card: position and speed live in two textures.
import * as THREE from '../vendor/three/three.module.js';
import { U, SPAN } from './materials.js';
import { GLASS_R, GLASS_Y } from './plan.js';

const SIM = /* glsl */ `
precision highp float; precision highp sampler2D;
layout(location=0) out vec4 oPos; layout(location=1) out vec4 oVel;
uniform sampler2D tPos,tVel,tTop; uniform float dt,time,energy,spin,rise,half16,wide; uniform vec3 push; in vec2 vUv;
const float R=${GLASS_R.toFixed(1)}; const vec3 C=vec3(0.,${GLASS_Y.toFixed(1)},0.);
float h(vec2 p){ p=fract(p*vec2(443.897,441.423)); p+=dot(p,p.yx+19.19); return fract((p.x+p.y)*p.x); }
vec3 flow(vec3 p,float t){ return vec3(sin(p.y*1.7+t)+cos(p.z*1.3-t*.7),sin(p.z*1.9+t*.8)+cos(p.x*1.5+t*.6),sin(p.x*1.6-t*.9)+cos(p.y*1.4+t*.5)); }
void main(){
  vec4 a=texture(tPos,vUv), b=texture(tVel,vUv); vec3 p=a.xyz, v=b.xyz; float rest=a.w, seed=b.w;
  float n1=h(vUv+fract(time*.37)), n2=h(vUv.yx+fract(time*.71)), n3=h(vUv*1.7+fract(time*.13));
  float loose=smoothstep(.02,.2,energy);
  if(rest>0.){
    rest-=dt;
    if(energy>.12 && n1<energy*dt*14.){ rest=0.; v=vec3(n2-.5,.9+n3,n1*30.-.5)*vec3(26.,30.,26.)*energy; p.y+=.6; }
    else if(rest<=0.){ float an=n1*6.2832, ra=sqrt(n2)*.93; float y=.25+.7*n3; float m=sqrt(max(0.,1.-y*y))*R*.97; p=C+vec3(cos(an)*ra*m,y*R*.96,sin(an)*ra*m); v=vec3(0.); }
  } else {
    vec3 q=(p-C)/R; float r2=dot(q.xz,q.xz);
    vec3 w=flow(q*1.6+seed*1.7,time*.12)*.9+flow(q*4.3+seed*3.,time*.25)*.45; w.y-=2.6+seed*2.4;
    vec3 s=vec3(-q.z,0.,q.x)*(46.+26.*sin(time*.5+q.y*2.));
    s+=vec3(-q.x*q.y*1.3,1.05-2.1*r2,-q.z*q.y*1.3)*30.;
    s+=flow(q*2.7+seed*5.,time*1.1)*15.+flow(q*6.1+4.,time*1.9)*8.;
    w+=s*energy; w+=vec3(q.z,0.,-q.x)*spin*42.;
    v+=(w-v)*min(1.,dt*(1.3+seed*1.2)); v+=push*dt*(.6+seed);
    p+=v*dt*wide;
    if(n1<energy*dt*.55){ float an=n2*6.2832, ra=sqrt(n3)*.95, y=h(vUv*3.1+fract(time*.53))*1.35-.4; float m=sqrt(max(0.,1.-y*y))*R*.96; p=C+vec3(cos(an)*ra*m,y*R*.96,sin(an)*ra*m); }
    vec3 o=p-C; float d=length(o); if(d>R-1.2){ vec3 n=o/d; p=C+n*(R-1.2); v-=n*max(0.,dot(v,n))*1.25; }
    float top=texture(tTop,p.xz/${SPAN.toFixed(1)}+.5).r*rise;
    if(p.y<top+.12){ if(p.y<top-2.2){ vec2 dir=normalize(p.xz+.001); v.xz-=dir*2.; p.y+=1.2; v.y=max(v.y,2.); } else if(energy<.1){ rest=.6+n1*5.; p.y=top+.1; v=vec3(0.); } else { float an=n2*6.2832, ra=sqrt(n3)*.95, y=h(vUv*3.1+fract(time*.53))*1.1-.1; float m=sqrt(max(0.,1.-y*y))*R*.96; p=C+vec3(cos(an)*ra*m,y*R*.96,sin(an)*ra*m); } }
  }
  p+=(vec3(n1,n2,n3)-.5)*half16*.06;
  oPos=vec4(p,rest); oVel=vec4(v,seed);
}`;

export class Snow {
  constructor(renderer, side) {
    this.renderer = renderer; this.side = side; this.energy = 0; this.push = new THREE.Vector3();
    const float = renderer.extensions.has('EXT_color_buffer_float');
    const type = float ? THREE.FloatType : THREE.HalfFloatType;
    const rt = () => new THREE.WebGLRenderTarget(side, side, { count: 2, type, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, format: THREE.RGBAFormat });
    this.a = rt(); this.b = rt();
    const n = side * side, pos = new Float32Array(n * 4), vel = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const y = Math.random() * 1.45 - 0.45, m = Math.sqrt(Math.max(0, 1 - y * y)) * Math.sqrt(Math.random()) * 0.96, a = Math.random() * 6.283;
      pos.set([Math.cos(a) * m * GLASS_R, GLASS_Y + y * GLASS_R * 0.96, Math.sin(a) * m * GLASS_R, 0], i * 4); vel.set([0, 0, 0, Math.random()], i * 4);
    }
    const seedTex = (d) => { const t = new THREE.DataTexture(d, side, side, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
    this.first = [seedTex(pos), seedTex(vel)];
    const none = new THREE.DataTexture(new Float32Array(1), 1, 1, THREE.RedFormat, THREE.FloatType); none.needsUpdate = true;
    this.sim = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, vertexShader: 'out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: SIM.replace(/precision highp.*\n/, 'precision highp sampler2D;\n'),
      uniforms: { tPos: { value: this.first[0] }, tVel: { value: this.first[1] }, tTop: { value: none }, dt: { value: 0 }, time: { value: 0 }, energy: { value: 0 }, spin: { value: 0 }, rise: { value: 0 }, push: { value: this.push }, wide: { value: 1 }, half16: { value: float ? 0 : 1 } },
    });
    this.scene = new THREE.Scene(); this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.sim); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const g = new THREE.BufferGeometry(), ref = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) ref.set([((i % side) + 0.5) / side, (Math.floor(i / side) + 0.5) / side, Math.random()], i * 3);
    g.setAttribute('position', new THREE.BufferAttribute(ref, 3));
    this.material = new THREE.ShaderMaterial({
      // The flakes leave their cover in the alpha channel, so that the glass can show them in front of its fog.
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, uniforms: { ...U, tPos: { value: null }, uPx: { value: 1600 }, uNear: { value: 1 }, uFly: { value: 0 } },
      vertexShader: `uniform sampler2D tPos,uLightMap; uniform float uPx,uLights,uNear,uFly; varying vec3 vC; varying float vA;
        void main(){ vec4 d=texture2D(tPos,position.xy); float s=position.z; vec4 mv=modelViewMatrix*vec4(d.xyz,1.); float z=-mv.z; float size=mix(.2,.62,s*s*s)*mix(.62,${(GLASS_R / 56).toFixed(2)},uNear)*(1.+uFly*mix(.7,1.5,uNear));
          gl_Position=projectionMatrix*mv; float px=uPx*size/max(z,.1); gl_PointSize=clamp(px,1.25,34.); vA=min(1.,px/1.25)*smoothstep(1.2,5.,z)*min(1.,.55+.45*s+uFly*.4)*(d.w>0.?.2*smoothstep(0.,1.5,d.w):1.)*mix(1.,mix(.5,.26,min(1.,uFly*3.))*smoothstep(.1,.7,fract(s*7.3)),uNear)*mix(smoothstep(.45,.6,fract(s*11.7)),1.,uNear);
          vec3 l=texture2D(uLightMap,d.xz/${SPAN.toFixed(1)}+.5).rgb; vC=vec3(.5,.62,.92)*(.72+uFly*.75*(1.-uNear))+l*l*vec3(2.6,2.2,1.9)*exp(-max(0.,d.y-1.)*.2)*uLights; }`,
      fragmentShader: 'varying vec3 vC; varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.25,d)*vA; if(a<.01) discard; gl_FragColor=vec4(vC,a); }',
    });
    this.points = new THREE.Points(g, this.material); this.points.frustumCulled = false; this.points.renderOrder = 5;

    // At street level the globe's own flakes are too far apart, so a small box of flakes moves with the camera.
    const near = new THREE.BufferGeometry(), at = new Float32Array(side * 160 * 3).map(() => Math.random());
    near.setAttribute('position', new THREE.BufferAttribute(at, 3));
    this.close = new THREE.Points(near, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uShift: { value: new THREE.Vector3() }, uPx: this.material.uniforms.uPx, uNear: this.material.uniforms.uNear, uFly: this.material.uniforms.uFly, uTime: U.uTime },
      vertexShader: `uniform vec3 uShift; uniform float uPx,uNear,uFly,uTime; varying float vA;
        void main(){ const float B=44.; vec3 q=position*B+uShift; q.xz+=sin(uTime*(.5+position.yx)+position.zy*40.)*(.5+uFly);
          vec3 r=mod(q-cameraPosition+B*.5,B)-B*.5; vec4 mv=viewMatrix*vec4(cameraPosition+r,1.); float z=-mv.z, s=fract(position.x*91.7);
          gl_Position=projectionMatrix*mv; float px=uPx*mix(.05,.12,s)*(1.+uFly*.7)/max(z,.1); gl_PointSize=clamp(px,1.25,22.);
          vA=(1.-uNear)*min(1.,px/1.25)*smoothstep(1.5,4.,z)*smoothstep(B*.5,B*.36,length(r))*step(fract(position.z*57.3),.3+uFly)*.85; }`,
      fragmentShader: 'varying float vA; void main(){ float a=smoothstep(1.,.2,length(gl_PointCoord-.5)*2.)*vA; if(a<.01) discard; gl_FragColor=vec4(.62,.7,.92,a); }',
    }));
    this.close.frustumCulled = false; this.close.renderOrder = 6;
  }

  shake(power, x = 0, z = 0) { this.energy = Math.min(1.25, Math.max(this.energy, power)); this.push.set(x, 0, z).multiplyScalar(60 * power); }

  step(dt, t, spin, calm) {
    const u = this.sim.uniforms;
    this.energy *= Math.exp(-dt * 0.3); if (this.energy < 0.015) this.energy = 0;
    this.material.uniforms.uFly.value = calm ? 0 : Math.min(1, this.energy * 1.3);
    const e = calm ? 0 : this.energy;
    this.close.visible = this.material.uniforms.uNear.value < 0.99;
    this.close.material.uniforms.uShift.value.add(new THREE.Vector3(0.5 + e * 11 * Math.sin(t * 0.7), -1.5 - e * (2 + 5 * Math.sin(t * 1.1)), e * 11 * Math.cos(t * 0.7)).multiplyScalar(dt));
    this.push.multiplyScalar(Math.exp(-dt * 3.5));
    // From outside the flakes keep their speed in the picture, whatever the size of the glass.
    u.wide.value = 1 + (GLASS_R / 56 - 1) * this.material.uniforms.uNear.value;
    u.dt.value = Math.min(dt, 0.04); u.time.value = t % 1000; u.energy.value = calm ? Math.min(this.energy, 0.16) : this.energy; u.spin.value = calm ? 0 : Math.max(-1.6, Math.min(1.6, spin)); u.rise.value = U.uRise.value;
    this.renderer.setRenderTarget(this.b); this.renderer.render(this.scene, this.camera); this.renderer.setRenderTarget(null);
    [this.a, this.b] = [this.b, this.a];
    u.tPos.value = this.material.uniforms.tPos.value = this.a.textures[0]; u.tVel.value = this.a.textures[1];
    if (this.first) { this.first.forEach((x) => x.dispose()); this.first = null; }
  }
}
