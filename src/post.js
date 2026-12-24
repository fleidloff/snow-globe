// Draws the picture in steps: scene, glass and haze, depth of field, bloom, colour.
import * as THREE from '../vendor/three/three.module.js';
import { NOISE, U } from './materials.js';
import { GLASS_R, GLASS_Y, UNIT } from './plan.js';

const METER = 'varying vec2 vUv; varying float vExp; uniform sampler2D tMeter; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); float s=0.; for(int y=0;y<6;y++) for(int x=0;x<6;x++){ vec3 c=texture2D(tMeter,(vec2(x,y)+.5)/6.).rgb; s+=max(c.r,max(c.g,c.b)); } vExp=1./(1.+max(0.,s/36.-.06)*1.15); }';
const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const pass = (fragmentShader, uniforms, defines = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false });
const u = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: v }]));

const GLASS = /* glsl */ `
varying vec2 vUv; uniform sampler2D tScene,tDepth,tRaw; uniform mat4 uInvP,uCam,uVP; uniform vec3 uEye,uCandle; uniform float uNearZ,uFarZ,uInside,uStorm,uFocus,uAperture,uTime,uSky,uYaw,uWhite,uCandleLight,uHush;
const vec3 C=vec3(0.,${GLASS_Y.toFixed(1)},0.); const float R=${GLASS_R.toFixed(1)};
${NOISE}
// What thick clean glass mirrors: a soft window, the fire and the lamp behind the viewer, without hard edges.
vec3 mirror(vec3 d){
  vec3 c=vec3(.012,.012,.02);
  float w=smoothstep(.05,-.75,d.z); vec2 q=d.xy/max(-d.z,.35)-vec2(0.,.55);
  float win=smoothstep(1.35,.55,abs(q.x))*smoothstep(1.,.35,abs(q.y)); win*=1.-.3*exp(-q.x*q.x*70.);
  c+=mix(vec3(.16,.25,.46),vec3(.3,.42,.7),smoothstep(-.4,.8,q.y))*win*w;
  vec2 f=d.xy/max(d.z,.2); float front=smoothstep(.1,.4,d.z);
  c+=vec3(1.,.45,.15)*exp(-5.*dot((f-vec2(-1.15,-.1))*vec2(1.,1.4),(f-vec2(-1.15,-.1))*vec2(1.,1.4)))*1.7*front;
  c+=vec3(1.,.68,.4)*exp(-9.*dot(f-vec2(1.3,.9),f-vec2(1.3,.9)))*1.6*front;
  return c;
}
float viewZ(vec2 uv){ float d=texture2D(tDepth,uv).r; return uNearZ*uFarZ/(uFarZ-d*(uFarZ-uNearZ)); }
vec3 sky(vec3 d){ float c=cos(uYaw),s=sin(uYaw); d=vec3(d.x*c-d.z*s,d.y,d.x*s+d.z*c);
  float y=clamp(d.y,-.1,1.); vec3 k=mix(vec3(.075,.125,.29),vec3(.008,.018,.07),pow(smoothstep(-.05,.85,y),.62));
  k+=vec3(.3,.13,.11)*exp(-pow((y-.0)*6.5,2.))*pow(max(0.,dot(normalize(d.xz+1e-4),vec2(.8,-.6))),2.)*.7;
  vec2 g=vec2(atan(d.z,d.x)*26.,asin(clamp(d.y,-1.,1.))*28.); vec2 id=floor(g); float r=h21(id); vec2 o=vec2(fract(r*17.),fract(r*41.))*.7+.15;
  float st=smoothstep(.09,.0,length((fract(g)-o)*vec2(cos(asin(clamp(d.y,-1.,1.))),1.)))*step(.76,r); k+=vec3(.75,.85,1.)*st*(.35+1.3*fract(r*7.))*(.75+.25*sin(uTime*(1.+r*3.)+r*50.))*smoothstep(.08,.35,y);
  return k; }
void main(){
  vec4 v4=uInvP*vec4(vUv*2.-1.,1.,1.); vec3 vd=normalize(v4.xyz/v4.w); vec3 d=normalize(mat3(uCam)*vd); float cosv=-vd.z;
  float z=viewZ(vUv), dist=z/cosv; vec3 oc=uEye-C; float b=dot(oc,d), c=dot(oc,oc)-R*R, disc=b*b-c; vec3 col=texture2D(tScene,vUv).rgb; float flake=1.-texture2D(tRaw,vUv).a;
  float px=fwidth(vUv.y)*2.;
  if(disc>0.){
    float s=sqrt(disc), t0=-b-s, t1=-b+s; bool in0=t0<0.; if(t1>0. && dist>max(t0,0.)){
      vec3 n=normalize(uEye+d*max(t0,0.)-C); float mu=in0?1.:clamp(-dot(n,d),0.,1.), rho=sqrt(max(0.,1.-mu*mu)); vec2 uv=vUv;
      if(!in0){ vec4 cc=uVP*vec4(C,1.); vec2 cuv=cc.xy/cc.w*.5+.5; float foot=smoothstep(-.4,-.12,n.y); float e=smoothstep(.7,1.,rho)*foot; uv=mix(cuv,vUv,1.-.05*e*e-.1*smoothstep(.95,1.,rho)*foot);
        float z2=viewZ(uv); if(z2/cosv>t0){ col=vec3(texture2D(tScene,mix(uv,cuv,.0016*e)).r,texture2D(tScene,uv).g,texture2D(tScene,mix(uv,cuv,-.0016*e)).b); z=z2; dist=z/cosv; flake=1.-texture2D(tRaw,uv).a; } }
      float a=max(t0,0.), L=min(dist,t1)-a; vec3 ex=(uEye+d*t1-C)/R; bool back=dist>t1-1.5;
      if(back){ vec3 k=sky(normalize(ex+vec3(0.,.42,0.))); col=mix(col*vec3(.8,.88,1.),k,uSky)*(1.-.8*uHush); }
      float my=clamp(((uEye+d*(a+L*.5)).y)/${(GLASS_R * 1.07).toFixed(1)},0.,1.); vec3 hz=mix(vec3(.085,.135,.29),vec3(.02,.036,.11),my);
      float cloud=fbm((uEye+d*(a+L*.35)).xz*.035+uTime*.12)*1.2; float dens=(.0011+uStorm*.019*(.3+cloud))*mix(${(56 / GLASS_R).toFixed(3)},1.,uInside);
      col=mix(col,mix(hz,vec3(.5,.6,.84)*(.45+.75*cloud)*(in0?1.:.3-.24*uHush),min(1.,uStorm*.8)),1.-exp(-max(L,0.)*dens));
      if(!in0){
        if(back) col=mix(col,vec3(.42,.5,.74),clamp(flake*(1.+.9*min(1.,uStorm)),0.,1.)*(.3+.6*min(1.,uStorm))*(1.-.6*uHush));
        // The wall of the glass: light bends out of sight near the silhouette, then a thin bright edge.
        float wall=smoothstep(.93,.985,rho)*(1.-smoothstep(.988,1.,rho)); col*=mix(vec3(1.),vec3(.4,.5,.62),wall*.8);
        vec3 rf=reflect(d,n); float F=.03+.97*pow(1.-mu,5.); col+=mirror(rf)*min(F*1.5+.02,.75);
        vec3 n2=normalize(uEye+d*t1-C); vec3 r2=reflect(d,-n2); float F2=.03*(1.-uInside); col+=mirror(normalize(vec3(r2.x,-r2.y*.6,r2.z)))*F2;
        vec3 tc=normalize(uCandle-(uEye+d*t0)); float sp=max(0.,dot(rf,tc)); col+=vec3(1.,.6,.26)*(pow(sp,1800.)*12.+pow(sp,90.)*.07)*uCandleLight;
        float inner=exp(-pow((rho-.957)*95.,2.)), rim=smoothstep(.982,.997,rho); vec3 side=mix(vec3(.2,.3,.52),vec3(1.,.5,.18)*uCandleLight,smoothstep(-.35,-.95,n.x));
        col+=side*(inner*.16+rim*.42)*(.35+.65*smoothstep(-.5,.7,n.y));
        float aa=smoothstep(0.,1.,disc/(2.*sqrt(max(c,1.))*sqrt(max(disc,0.))*px*1.+1e-3)); col=mix(texture2D(tScene,vUv).rgb,col,clamp(aa*1.5,0.,1.));
      }
    }
  }
  col=mix(col,vec3(.62,.72,.95)*(.8+.5*fbm(vUv*6.+uTime*.4)),uWhite);
  gl_FragColor=vec4(min(col,vec3(24.)),1.);
}`;

// Blur amount for each pixel. The globe and its base stay sharp when seen from outside.
const PREP = /* glsl */ `
varying vec2 vUv; uniform sampler2D tScene,tDepth; uniform mat4 uInvP,uCam; uniform vec3 uEye; uniform float uNearZ,uFarZ,uInside,uFocus,uAperture;
void main(){ float dd=texture2D(tDepth,vUv).r, z=uNearZ*uFarZ/(uFarZ-dd*(uFarZ-uNearZ)); vec4 v4=uInvP*vec4(vUv*2.-1.,1.,1.); vec3 v=normalize(v4.xyz/v4.w); vec3 p=uEye+mat3(uCam)*v*(z/-v.z);
  float c=abs(1./uFocus-1./max(z,1.))*uAperture; if(uInside<.5) c=max(c,.35*smoothstep(-150.,-400.,p.z/${UNIT.toFixed(4)}))*smoothstep(100.,135.,length(p.xz)/${UNIT.toFixed(4)}); else c=min(c*smoothstep(0.,.05,c),.2);
  gl_FragColor=vec4(min(texture2D(tScene,vUv).rgb,vec3(24.)),clamp(c,0.,1.)); }`;

export class Post {
  constructor(renderer) {
    this.renderer = renderer; this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    this.glass = pass(GLASS, { ...u({ tScene: null, tRaw: null, tDepth: null, uInvP: new THREE.Matrix4(), uCam: new THREE.Matrix4(), uVP: new THREE.Matrix4(), uEye: new THREE.Vector3(), uCandle: new THREE.Vector3(), uNearZ: 1, uFarZ: 1, uInside: 0, uStorm: 0, uFocus: 300, uAperture: 0, uSky: 0.3, uYaw: 0, uWhite: 0, uCandleLight: 1, uHush: 0 }), uTime: U.uTime });
    this.prep = pass(PREP, this.glass.uniforms);
    this.dof = pass(/* glsl */ `varying vec2 vUv; uniform sampler2D tIn; uniform vec2 uPx; uniform float uMax;
      void main(){ vec4 c=texture2D(tIn,vUv); if(c.a<.012){ gl_FragColor=c; return; } float R=c.a;
        for(int i=0;i<12;i++){ float a=float(i)*2.39996, r=float(i+1)/12.; float o=texture2D(tIn,vUv+vec2(cos(a),sin(a))*r*uMax*uPx).a; if(o>r*.8) R=max(R,o); }
                float turn=6.2832*fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))); vec3 sum=vec3(0.); float w=0., far=0.;
        for(int i=0;i<TAPS;i++){ float r=sqrt((float(i)+.5)/float(TAPS)); float a=float(i)*2.39996+turn; vec4 s=texture2D(tIn,vUv+vec2(cos(a),sin(a))*r*R*uMax*uPx);
          float k=smoothstep(r*R-.06,r*R+.02,s.a+.012); vec3 q=min(s.rgb,vec3(5.)); k*=1.+dot(q,vec3(.33))*.3; sum+=q*k; w+=k; far+=step(.03,s.a); }
        gl_FragColor=vec4(sum/max(w,1e-3),max(c.a,R*far/float(TAPS))); }`, u({ tIn: null, uPx: new THREE.Vector2(), uMax: 16 }), { TAPS: 48 });
    this.mix = pass(`varying vec2 vUv; uniform sampler2D tIn,tBlur; uniform vec2 uPx; void main(){ vec4 a=texture2D(tIn,vUv), b=vec4(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) b+=texture2D(tBlur,vUv+vec2(x,y)*uPx*1.4)*(x==0?2.:1.)*(y==0?2.:1.)/16.;
      gl_FragColor=vec4(mix(a.rgb,b.rgb,smoothstep(.015,.09,max(a.a,b.a*.8))),1.); }`, u({ tIn: null, tBlur: null, uPx: new THREE.Vector2() }));
    this.bright = pass('varying vec2 vUv; uniform sampler2D tIn; uniform vec2 uPx; void main(){ vec3 s=vec3(0.); float w=0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec3 c=texture2D(tIn,vUv+vec2(x,y)*uPx).rgb; float l=max(c.r,max(c.g,c.b)); float k=1./(1.+l); s+=c*smoothstep(1.05,2.4,l)*k; w+=k; } gl_FragColor=vec4(s/w,1.); }', u({ tIn: null, uPx: new THREE.Vector2() }));
    this.down = pass('varying vec2 vUv; uniform sampler2D tIn; uniform vec2 uPx; void main(){ vec3 s=texture2D(tIn,vUv).rgb*4.; s+=texture2D(tIn,vUv+uPx*vec2(1.,1.)).rgb+texture2D(tIn,vUv+uPx*vec2(-1.,1.)).rgb+texture2D(tIn,vUv+uPx*vec2(1.,-1.)).rgb+texture2D(tIn,vUv+uPx*vec2(-1.,-1.)).rgb; gl_FragColor=vec4(s/8.,1.); }', u({ tIn: null, uPx: new THREE.Vector2() }));
    this.up = pass('varying vec2 vUv; uniform sampler2D tIn; uniform vec2 uPx; void main(){ vec3 s=vec3(0.); s+=texture2D(tIn,vUv+uPx*vec2(-2.,0.)).rgb+texture2D(tIn,vUv+uPx*vec2(2.,0.)).rgb+texture2D(tIn,vUv+uPx*vec2(0.,2.)).rgb+texture2D(tIn,vUv+uPx*vec2(0.,-2.)).rgb; s+=2.*(texture2D(tIn,vUv+uPx).rgb+texture2D(tIn,vUv-uPx).rgb+texture2D(tIn,vUv+uPx*vec2(1.,-1.)).rgb+texture2D(tIn,vUv+uPx*vec2(-1.,1.)).rgb); gl_FragColor=vec4(s/12.*.82,1.); }', u({ tIn: null, uPx: new THREE.Vector2() }));
    this.up.blending = THREE.AdditiveBlending; this.up.transparent = true;
    this.final = pass(/* glsl */ `varying vec2 vUv; varying float vExp; uniform sampler2D tIn,tBloom; uniform float uBloom,uSeed,uAspect,uFade;
      vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
      float n(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+uSeed)*43758.5453); }
      void main(){ vec3 c=texture2D(tIn,vUv).rgb+texture2D(tBloom,vUv).rgb*uBloom; vec2 q=(vUv-.5)*vec2(min(uAspect,1.4),1.); c*=1.-.62*smoothstep(.3,.95,length(q)); c*=1.18*vExp; float top=max(c.r,max(c.g,c.b)); c*=top>.75?(.75+1.15*(1.-exp(-(top-.75)/1.15)))/top:1.; c=aces(c);
        float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(c,c*vec3(.93,.98,1.08),(1.-l)*.5); c=mix(vec3(l),c,1.08); c=pow(max(c,0.),vec3(1./2.2)); c+=(n(gl_FragCoord.xy)-.5)*.014; gl_FragColor=vec4(c*uFade,1.); }`, u({ tIn: null, tBloom: null, tMeter: null, uBloom: 0.42, uSeed: 0, uAspect: 1, uFade: 1 }));
    this.final.vertexShader = METER;
  }

  size(w, h, samples, dof) {
    if (this.w === w && this.h === h && this.samples === samples && this.useDof === dof) return;
    this.free();
    Object.assign(this, { w, h, samples, useDof: dof });
    const T = (x, y, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, x | 0), Math.max(1, y | 0), { type: THREE.HalfFloatType, depthBuffer: false, ...o });
    this.rtScene = T(w, h, { samples, depthBuffer: true, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    this.rtGlass = T(w, h); this.rtMix = T(w, h); this.rtDof = T(w / 2, h / 2);
    this.mips = Array.from({ length: 6 }, (_, i) => T(w / 2 ** (i + 1), h / 2 ** (i + 1)));
  }

  free() { for (const r of [this.rtScene, this.rtGlass, this.rtMix, this.rtDof, ...(this.mips ?? [])]) { r?.depthTexture?.dispose(); r?.dispose(); } }

  draw(mat, target, clear = true) { const auto = this.renderer.autoClear; this.renderer.autoClear = clear; this.quad.material = mat; this.renderer.setRenderTarget(target); this.renderer.render(this.scene, this.cam); this.renderer.autoClear = auto; }

  render(scene, camera, s) {
    const { renderer, glass } = this, g = glass.uniforms;
    renderer.setRenderTarget(this.rtScene); renderer.render(scene, camera);
    g.tScene.value = this.rtScene.texture; g.tDepth.value = this.rtScene.depthTexture; g.uInvP.value.copy(camera.projectionMatrixInverse); g.uCam.value.copy(camera.matrixWorld); g.uVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    g.uEye.value.copy(camera.position); g.uNearZ.value = camera.near; g.uFarZ.value = camera.far;
    for (const [k, v] of Object.entries(s)) if (g[k]) g[k].value = v;
    let out = this.rtScene;
    if (this.useDof) {
      this.draw(this.prep, this.rtGlass);
      const d = this.dof.uniforms; d.tIn.value = this.rtGlass.texture; d.uPx.value.set(1 / this.w, 1 / this.h); d.uMax.value = this.h * 0.024; this.draw(this.dof, this.rtDof);
      this.mix.uniforms.tIn.value = this.rtGlass.texture; this.mix.uniforms.tBlur.value = this.rtDof.texture; this.mix.uniforms.uPx.value.set(2 / this.w, 2 / this.h); this.draw(this.mix, this.rtMix); out = this.rtMix;
    }
    // The depth blur wipes the flakes in front of the window away, so their cover comes from the sharp picture.
    g.tRaw.value = this.rtScene.texture; g.tScene.value = out.texture; this.draw(glass, this.rtGlass); out = this.rtGlass;
    const m = this.mips, step = (mat, from, to, clear) => { mat.uniforms.tIn.value = from.texture; mat.uniforms.uPx.value.set(1 / from.width, 1 / from.height); this.draw(mat, to, clear); };
    step(this.bright, out, m[0], true);
    for (let i = 1; i < m.length; i++) step(this.down, m[i - 1], m[i], true);
    for (let i = m.length - 1; i > 0; i--) step(this.up, m[i], m[i - 1], false);
    const f = this.final.uniforms; f.tIn.value = out.texture; f.tBloom.value = m[0].texture; f.tMeter.value = m[5].texture; f.uSeed.value = (s.t ?? 0) % 10; f.uAspect.value = this.w / this.h; f.uFade.value = s.uFade ?? 1;
    this.draw(this.final, null);
  }
}
