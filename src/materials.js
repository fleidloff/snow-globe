import * as THREE from '../vendor/three/three.module.js';
import { roomGLSL } from './room-light.js';
import { SPRIG, sprigTexture } from './fir.js';
import { GLASS_R } from './plan.js';

// The ground pictures cover the whole floor. The fine one with the tracks covers only DETAIL units around the home.
export const SPAN = 2 * GLASS_R, DETAIL = 112;

const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
blank.needsUpdate = true;

export const U = {
  uTime: { value: 0 },
  uRise: { value: 0 },
  uSnow: { value: 1 },
  uLights: { value: 0 },
  uLightMap: { value: blank },
  uMask: { value: blank },
  uRelief: { value: blank },
  uHome: { value: new THREE.Vector2() },
  uAO: { value: blank },
  uSparkle: { value: 1 },
  uGlow: { value: 1 },
  uPool: { value: 0 },
};

const NOISE = /* glsl */ `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ return vnoise(p)*.5+vnoise(p*2.03+7.1)*.25+vnoise(p*4.1+3.7)*.125+vnoise(p*8.3)*.0625; }
`;

const RISE = /* glsl */ `
uniform float uRise;
float riseDrop(float delay){ float e=clamp((uRise*1.3-delay)/.3,0.,1.); e=1.-pow(1.-e,3.); return (1.-e)*${(GLASS_R * 0.93).toFixed(1)}; }
`;

const FRAG_HEAD = /* glsl */ `
uniform float uTime,uSnow,uLights,uSparkle,uGlow,uPool;
uniform vec2 uHome;
uniform sampler2D uLightMap,uAO;
float gLamp;
// 1 for a look from outside the glass, 0 inside.
float outside(){ return clamp((uGlow-1.)/1.3,0.,1.); }
varying vec3 vTown;
varying vec3 vTownN;
${NOISE}
vec3 lampLight(vec3 p, vec3 n){
  vec2 uv=(p.xz+n.xz*.9)/${SPAN.toFixed(1)}+.5;
  vec3 l=texture2D(uLightMap,uv).rgb;
  l=l*l; l*=1.3/(1.+1.05*max(l.r,l.g));
  float up=p.y-texture2D(uAO,p.xz/${SPAN.toFixed(1)}+.5).g*16.;
  float o=outside(); vec2 q=p.xz-uHome; float d=dot(q,q);
  l*=exp(-max(0.,up-1.4)*mix(.27,.17,o))*(.55+.45*clamp(n.y*.6+.6,0.,1.));
  // From outside, the own house stands in the warmest light of the globe.
  l+=vec3(1.,.5,.13)*uPool*(.75*exp(-d/110.)+.22*exp(-d/520.))*exp(-max(0.,up-6.)*.1);
  // The light spreads from the own street outward.
  l*=clamp((uLights*1.4-sqrt(d)/170.)/.4,0.,1.); gLamp=clamp(l.r*1.5,0.,1.)*mix(.3,1.,o);
  return l*uGlow;
}
float glint(vec3 p, vec3 v){
  vec2 q=p.xz*7.+p.y*3.; vec2 c=floor(q); float r=h21(c);
  vec3 m=normalize(vec3(h21(c+3.1)-.5,.55,h21(c+9.7)-.5));
  float s=pow(max(0.,dot(m,normalize(v+vec3(-.3,.75,-.45)))),260.)*smoothstep(9.,26.,length(vViewPosition))*.6;
  float d=length(fract(q)-.5);
  return s*step(.72,r)*smoothstep(.34,.08,d)*uSparkle;
}
`;

// Adds to a MeshStandardMaterial: rising out of the snow, lamp light from a baked map, snow on top faces.
export function town(params, { vertex = '', vertexHead = '', head = '', color = '', emissive = '', snowy = 0, rise = true, uniforms = {}, key = '', soft = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...params });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${rise ? 'attribute float rise;' : ''}\nuniform float uTime,uSnow,uLights;\nvarying vec3 vTown;\nvarying vec3 vTownN;\n${RISE}\n${NOISE}\n${vertexHead}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex}`)
      .replace('#include <project_vertex>', projectChunk(rise))
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = modelMatrix*vec4(vTown,1.);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_HEAD}\n${head}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nvec3 tn=normalize(vTownN);\n${color}\n${snowy ? `{ float up=tn.y+(vnoise(vTown.xz*3.+vTown.y)-.5)*.5; float sn=smoothstep(.42,.72,up)*${snowy.toFixed(2)}*smoothstep(.0,.6,uSnow); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.9,.97),sn); }` : ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*lampLight(vTown,tn);\n${emissive}`)
      // Many lamps close together must not burn the snow to white.
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse*=1.-.86*gLamp; reflectedLight.indirectDiffuse*=1.-.74*gLamp;')
      .replace('#include <opaque_fragment>', soft ? `float gTop=mix(.36,.2,outside()); float lum=max(outgoingLight.r,outgoingLight.g); outgoingLight*=lum>.3?(.3+gTop*(1.-exp(-(lum-.3)/gTop)))/lum:1.;\n#include <opaque_fragment>` : '#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'town' + key + snowy + rise;
  return m;
}

const projectChunk = (rise) => /* glsl */ `
vec4 mvPosition=vec4(transformed,1.);
vec3 tnn=objectNormal;
#ifdef USE_INSTANCING
  mvPosition=instanceMatrix*mvPosition;
  tnn=mat3(instanceMatrix)*tnn;
#endif
${rise ? 'mvPosition.y-=riseDrop(rise);' : ''}
vTown=mvPosition.xyz; vTownN=normalize(tnn);
mvPosition=modelViewMatrix*mvPosition;
gl_Position=projectionMatrix*mvPosition;
`;

function shadowMaterial(vertexHead = '', vertex = '', key = '', head = '', cut = '', uniforms = {}) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, uniforms);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${head}`).replace('#include <clipping_planes_fragment>', cut);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float rise;\nuniform float uTime,uSnow;\n${RISE}\n${NOISE}\n${vertexHead}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex}`)
      .replace('#include <project_vertex>', `vec4 mvPosition=vec4(transformed,1.);
#ifdef USE_INSTANCING
mvPosition=instanceMatrix*mvPosition;
#endif
mvPosition.y-=riseDrop(rise); mvPosition=modelViewMatrix*mvPosition; gl_Position=projectionMatrix*mvPosition;`);
  };
  m.customProgramCacheKey = () => 'depth' + key;
  return m;
}

const WALL_COLOR = /* glsl */ `
{
  float st=floor(vWall.z+.5), sd=vWall.w; vec2 w=vWall.xy;
  float px=max(fwidth(w.x),fwidth(w.y));
  vec3 c=diffuseColor.rgb*.82; gH=0.; if(st==0.){ gH=(vnoise(w*7.)+vnoise(w*17.)*.5)*.006; c*=1.-.22*smoothstep(.5,.85,fbm(vec2(w.x*1.4,w.y*.22)+sd*30.)); }
  c*=.86+.26*fbm(w*.9+sd*40.);
  if(st==1.){
    float row=floor(w.y/.15); vec2 b=vec2(w.x/.44+mod(row,2.)*.5,w.y/.15); vec2 f=fract(b);
    float mortar=max(smoothstep(.1,.02,f.y),smoothstep(.05,.01,f.x));
    float fade=smoothstep(.06,.015,px);
    c*=mix(1.,.8+.38*h21(floor(b)+sd*9.),fade);
    c=mix(c,vec3(.62,.57,.52),mortar*fade*.45); gH=-mortar*fade*.014;
  } else if(st==2.){
    float fl=2.9; float fy=mod(w.y-3.05,fl); float gx=1.45; float cell=floor(w.x/gx); float fx=mod(w.x,gx);
    float bw=.12;
    float beam=max(smoothstep(bw,bw-.03,min(fx,gx-fx)),smoothstep(bw+.03,bw,min(fy,fl-fy)));
    float r=h21(vec2(cell,floor((w.y-3.05)/fl))+sd*17.);
    if(r>.62){ float dir=r>.81?fx:gx-fx; beam=max(beam,smoothstep(bw,bw-.03,abs(dir/gx*fl-fy)*.44)); }
    beam=max(beam,smoothstep(.09,.06,abs(fy-1.0)));
    beam*=step(3.05,w.y); gH=beam*.03;
    c=mix(c,vec3(.115,.062,.036)*(.7+.6*vnoise(w*vec2(9.,2.))),beam);
  } else if(st==4.){
    float row=floor(w.y/.52); vec2 q=vec2(w.x/1.05+h21(vec2(row,sd*7.)),w.y/.52), f=fract(q); float cell=h21(floor(q)+sd*3.);
    float gap=1.-smoothstep(.0,.045,min(min(f.x,1.-f.x)*2.,min(f.y,1.-f.y))); float fade=smoothstep(.16,.03,px);
    c*=mix(1.,.8+.36*cell,fade)*(.86+.24*fbm(w*2.3)); c=mix(c,c*vec3(.8,.9,.86),smoothstep(.55,.8,fbm(vec2(w.x*.7,w.y*.16)+sd*9.))*.6); c=mix(c,vec3(.2,.17,.15),gap*fade*.55); gH=-gap*.03*fade+cell*.012*fade;
  } else if(st==3.){
    float f=fract(w.y/.26); c*=.86+.2*h21(vec2(floor(w.y/.26),floor(w.x/3.+sd*7.)));
    c*=1.-.5*smoothstep(.14,.0,f)*smoothstep(.2,.05,px);
  }
  float plinth=smoothstep(.62,.56,w.y);
  c=mix(c,vec3(.24,.235,.25)*(.7+.5*vnoise(w*vec2(1.6,3.))),plinth*.85);
  float drift=smoothstep(.55,.0,w.y-fbm(vec2(w.x*.8,sd*20.))*1.0);
  c=mix(c,vec3(.84,.89,.97),drift*.9*smoothstep(0.,.5,uSnow));
  c*=mix(.55,1.,smoothstep(0.,2.6,w.y))*.55+.45;
  c*=mix(.62,1.,smoothstep(0.,.55,vEave-w.y));
  diffuseColor.rgb=c;
}`;

const SNOW_VERTEX = `transformed.y+=thick*(.12+.88*uSnow);`;
// A negative walk.x is the moment at which this light goes on.
const PROP_VERTEX = /* glsl */ `
vTint=tint; vICol=iColor; vGlow=glow; if(walk.x<0.) vGlow*=smoothstep(-walk.x,-walk.x+.03,uLights)/max(uLights,.01);
float arm=step(1.5,abs(limb));
if(walk.x>0.&&limb!=0.&&abs(limb)<2.5){ float ph=sin(uTime*walk.x+walk.y+((limb<0.)!=(arm>.5)?3.1416:0.)); transformed.z+=ph*mix(.24*max(0.,.95-position.y),.42*max(0.,1.36-position.y),arm); transformed.y+=max(0.,ph)*.05*step(position.y,.4); }
if(walk.y>0.){
  if(limb>2.5&&limb<3.5){ float r=sin(uTime*.45+walk.y*5.)*sin(uTime*.17+walk.y)*.7, c=cos(r), s=sin(r); transformed.xz=mat2(c,-s,s,c)*transformed.xz; objectNormal.xz=mat2(c,-s,s,c)*objectNormal.xz; }
  if(limb>3.5){ float r=sin(uTime*3.2+walk.y*9.)*.3*smoothstep(-.1,.5,sin(uTime*.5+walk.y*3.)); vec2 q=transformed.xy-vec2(.2,1.32); transformed.xy=vec2(.2,1.32)+mat2(cos(r),sin(r),-sin(r),cos(r))*q; }
  transformed.x+=sin(uTime*1.1+walk.y*7.)*.022*position.y; transformed.y+=sin(uTime*1.9+walk.y*4.)*.006*position.y;
}
`;
const PROP_HEAD = 'attribute float tint,glow,limb; attribute vec3 iColor; attribute vec2 walk; varying float vTint,vGlow; varying vec3 vICol;';

export function makeMaterials() {
  const M = {};
  M.wall = town({ vertexColors: true, roughness: 0.92 }, {
    key: 'wall', vertexHead: 'attribute vec4 aWall; attribute float eave; varying vec4 vWall; varying float vEave;', vertex: 'vWall=aWall; vEave=eave;',
    head: 'varying vec4 vWall; varying float vEave; float gH;', color: WALL_COLOR,
  });
  const wall = M.wall.onBeforeCompile;
  M.wall.onBeforeCompile = (s) => {
    wall(s);
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', 'vec3 dpx=dFdx(-vViewPosition), dpy=dFdy(-vViewPosition), r1=cross(dpy,normal), r2=cross(normal,dpx); float det=dot(dpx,r1); normal=normalize(abs(det)*normal-sign(det)*(dFdx(gH)*r1+dFdy(gH)*r2));');
  };
  M.roof = town({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }, {
    key: 'roof', color: 'diffuseColor.rgb*=.75+.4*vnoise(vTown.xz*4.+vTown.y*6.); diffuseColor.rgb*=.8+.3*step(.18,fract(vTown.y*2.6));',
  });
  M.snow = town({ vertexColors: true, roughness: 0.82 }, { soft: true,
    key: 'snow', vertexHead: 'attribute float thick; varying float vThick;', vertex: 'vThick=thick;' + SNOW_VERTEX, head: 'varying float vThick;',
    color: /* glsl */ `
      float cov=fbm(vTown.xz*vec2(.8,.7)+vTown.y*.9)*.75+fbm(vTown.xz*3.1)*.35; float bare=smoothstep(uSnow*2.1-.1,uSnow*2.1+.5,cov);
      vec3 tile=diffuseColor.rgb*(.75+.5*step(.2,fract(vTown.y*2.6)));
      diffuseColor.rgb=mix(vec3(.815,.86,.945)*(.92+.14*fbm(vTown.xz*1.3)),tile,bare);`,
    emissive: 'totalEmissiveRadiance+=vec3(.75,.85,1.)*glint(vTown,normalize(vViewPosition))*1.6;',
  });
  M.prop = town({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }, {
    key: 'prop', snowy: 0.95, vertexHead: PROP_HEAD, vertex: PROP_VERTEX, head: 'varying float vTint,vGlow; varying vec3 vICol;',
    color: 'diffuseColor.rgb=mix(diffuseColor.rgb,vICol,vTint);', emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*vGlow*uLights;',
  });
  const needles = (snow) => { const m = town({ roughness: 0.82, side: THREE.DoubleSide, alphaToCoverage: true, envMapIntensity: 0.5 }, {
    key: 'fir' + snow, uniforms: { uSprig: { value: sprigTexture() } }, vertexHead: PROP_HEAD + 'attribute vec3 card; varying vec3 vCard; varying float vShade;', vertex: PROP_VERTEX + 'vCard=card; vShade=color.r;', head: `varying float vTint,vGlow,vShade; varying vec3 vICol; ${SPRIG}`,
    color: `vec3 sp=sprig(uSnow*${snow.toFixed(2)},gl_FrontFacing); float cv=clamp((sp.x-.42)/max(fwidth(sp.x),.12)+.5,0.,1.); if(cv<.3) discard;
      vec3 green=mix(vec3(.012,.045,.028),vec3(.06,.155,.075),clamp(sp.y,0.,1.))*vShade*1.25; green=mix(green,green*vec3(1.35,1.1,.7),vnoise(vTown.xz*1.7+vTown.y)*.6);
      diffuseColor=vec4(sp.y<-.5?vec3(.06,.035,.02):mix(green,vec3(.8,.86,.96)*(.62+.38*vShade)*(.8+.2*vnoise(vTown.xz*14.+vTown.y*9.)),sp.z),cv);`,
    emissive: 'totalEmissiveRadiance+=vec3(.75,.85,1.)*glint(vTown,normalize(vViewPosition))*sp.z;',
  }); m.defines = { ...m.defines, USE_COLOR: '' }; return m; };
  M.tree = needles(0.66); M.hero = needles(0.46);
  // The light of the big tree sits between its branches and would burn the needles next to it.
  const hero = M.hero.onBeforeCompile;
  M.hero.onBeforeCompile = (s) => { hero(s); s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse/=1.+4.*max(reflectedLight.directDiffuse.r,reflectedLight.directDiffuse.g); reflectedLight.directSpecular*=.08;'); };
  M.hero.customProgramCacheKey = () => 'hero';
  M.clean = town({ vertexColors: true, roughness: 0.55 }, {
    key: 'clean', snowy: 0.001, vertexHead: PROP_HEAD, vertex: PROP_VERTEX, head: 'varying float vTint,vGlow; varying vec3 vICol;',
    color: 'diffuseColor.rgb=mix(diffuseColor.rgb,vICol,vTint);', emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*vGlow*uLights;',
  });
  M.bauble = town({ vertexColors: true, roughness: 0.18, metalness: 0.75, envMapIntensity: 2.4 }, {
    key: 'bauble', vertexHead: PROP_HEAD, vertex: PROP_VERTEX, head: 'varying float vTint,vGlow; varying vec3 vICol;', color: 'diffuseColor.rgb=mix(diffuseColor.rgb,vICol,vTint);',
  });
  M.ice = town({ color: 0xcfe4f5, roughness: 0.08, transparent: true, opacity: 0.72, envMapIntensity: 1.6 }, { key: 'ice' });
  M.pane = town({ color: 0x0b1220, roughness: 0.12, metalness: 0, envMapIntensity: 1.3 }, {
    key: 'pane', vertexHead: 'attribute vec4 pane; varying vec4 vPane; varying vec2 vP; varying vec3 vLook;', vertex: 'vPane=pane; vP=uv; { mat3 im=mat3(modelViewMatrix)*mat3(instanceMatrix); vec3 e=(modelViewMatrix*instanceMatrix*vec4(position,1.)).xyz; vLook=vec3(dot(e,im[0])/dot(im[0],im[0]),dot(e,im[1])/dot(im[1],im[1]),dot(e,im[2])); }',
    head: /* glsl */ `varying vec4 vPane; varying vec2 vP; varying vec3 vLook;
      float disc(vec2 p,vec2 c,float r){ return smoothstep(r,r*.45,length(p-c)); }
      vec3 room(vec2 p,vec4 q){
        float s=q.x; float kind=q.z;
        vec3 warm=mix(vec3(1.,.55,.2),vec3(1.,.72,.38),fract(s*7.3));
        float g=.45+.75*exp(-3.*length((p-vec2(.3+.4*fract(s*13.),.82))*vec2(1.,1.2)));
        float fold=.86+.14*sin(p.x*46.+s*30.);
        float open=.17+.12*fract(s*5.); float cur=smoothstep(open,open-.03,min(p.x,1.-p.x)+.05*p.y*p.y);
        vec3 c=warm*g; c=mix(c,warm*vec3(.95,.62,.5)*.62*fold,cur*.8);
        if(kind<1.5){
          if(kind>.5){
            float a=0.; for(int i=0;i<7;i++){ float x=.2+float(i)*.1; float y=.2+.2*sqrt(max(0.,1.-pow((x-.5)/.33,2.)));
              a+=disc(p,vec2(x,y+.05),.045)*3.; c=mix(c,vec3(.1,.04,.02),smoothstep(.012,.004,abs(p.x-x))*step(p.y,y)*step(.1,p.y)); }
            float arch=abs(length((p-vec2(.5,.13))*vec2(1.,1.5))-.33); c=mix(c,vec3(.12,.05,.02),smoothstep(.03,.012,arch)*step(.12,p.y));
            c=mix(c,vec3(.12,.05,.02),step(p.y,.13)); c+=vec3(1.,.7,.32)*a;
          }
        } else if(kind<2.5){
          vec2 d=p-vec2(.5,.6); d.y*=1.35; float an=atan(d.y,d.x), r=length(d);
          float star=smoothstep(.02,-.02,r-(.13+.13*pow(abs(cos(an*4.)),2.5)));
          c=mix(c*.65,vec3(1.,.42,.16)*(1.9+.6*cos(an*8.)),star);
        } else if(kind<3.5){
          float w=.34*(1.-p.y/.78); float saw=.045*fract(p.y*7.);
          float t=step(abs(p.x-.5),w-saw)*step(p.y,.78); c=mix(c,vec3(.03,.07,.03),t);
          vec2 q2=floor(p*vec2(9.,11.)); float l=step(.55,h21(q2+s))*disc(fract(p*vec2(9.,11.)),vec2(.5),.38)*t; c+=mix(vec3(1.,.75,.35),vec3(1.,.25,.12),h21(q2+2.))*l*2.4;
        } else if(kind>5.5){
          vec2 d=p-.5; float r=length(d)*2., an=atan(d.y,d.x); float k=floor(an/.5236+.5); float cell=h21(vec2(k,floor(r*3.2))+s*9.); vec3 gl=cell<.36?vec3(.95,.16,.07):cell<.7?vec3(.1,.26,.95):vec3(1.,.68,.2);
          float spoke=smoothstep(.02,.05,abs(fract(an/.5236+.5+.5)-.5)*r*.55), ring=smoothstep(.03,.07,abs(fract(r*3.2)-.5)<.5?min(fract(r*3.2),1.-fract(r*3.2)):0.); c=gl*1.5*spoke*ring+warm*.05; c+=vec3(1.,.8,.5)*smoothstep(.16,.08,r);
        } else if(kind<4.5){
          vec2 q2=vec2(p.x*3.,p.y*6.); float cell=h21(floor(q2)+s*9.); vec3 gl=cell<.33?vec3(.95,.2,.08):cell<.66?vec3(.12,.3,.95):vec3(1.,.66,.16);
          vec2 f=abs(fract(q2)-.5); c=gl*1.25*smoothstep(.5,.42,max(f.x,f.y))+warm*.12; c*=.8+.5*p.y;
        } else {
          c=warm*(.75+.5*p.y); float sh=step(.86,fract(p.y*3.2)); c*=1.-.7*sh; float g2=h21(floor(vec2(p.x*11.,p.y*3.2))+s); c*=.55+.75*g2; c+=vec3(1.,.8,.5)*disc(fract(p*vec2(5.,1.)),vec2(.5,.9),.16)*1.4;
        }
        return c;
      }`,
    emissive: /* glsl */ `
      float on=smoothstep(vPane.y,vPane.y+.02,uLights)*vPane.w; float flick=1.+.05*sin(uTime*(2.+vPane.x*5.)+vPane.x*60.);
      float frost=smoothstep(.75,1.25,fbm(vP*5.+vPane.x*20.)+max(abs(vP.x-.5),abs(vP.y-.5))*1.6);
      totalEmissiveRadiance=mix(totalEmissiveRadiance,vec3(.09,.13,.2),frost*.5);
      vec2 deep=clamp(vP+vLook.xy/max(-vLook.z,.2)*(vPane.z>3.5&&vPane.z<4.5||vPane.z>5.5?0.:.24),.015,.985); float jamb=smoothstep(.0,.09,min(min(vP.x,1.-vP.x),1.-vP.y));
      totalEmissiveRadiance+=room(deep,vPane)*on*flick*1.5*(1.-frost*.35)*(.45+.55*jamb);`,
  });
  M.ground = town({ color: 0xffffff, roughness: 0.88 }, {
    key: 'ground', soft: true, rise: false, uniforms: {}, head: `uniform sampler2D uMask,uRelief; float gIce; vec2 fine(vec2 p){ return (p-uHome)/${DETAIL.toFixed(1)}+.5; } float inFine(vec2 p){ vec2 q=abs(p-uHome); return smoothstep(${(DETAIL / 2 - 1).toFixed(1)},${(DETAIL / 2 - 12).toFixed(1)},max(q.x,q.y)); }`,
    color: /* glsl */ `
      vec2 guv=vTown.xz/${SPAN.toFixed(1)}+.5; vec4 mk=texture2D(uMask,guv); vec3 am=texture2D(uAO,guv).rgb; float ao=am.r; float re=mix(.588,texture2D(uRelief,fine(vTown.xz)).r,inFine(vTown.xz));
      float n1=fbm(vTown.xz*.16), n2=fbm(vTown.xz*2.4);
      gIce=smoothstep(.45,.62,mk.g)*(1.-smoothstep(.35,.6,mk.r));
      float grain=vnoise(vTown.xz*38.)*.5+vnoise(vTown.xz*91.)*.5, near=smoothstep(46.,8.,length(vViewPosition));
      vec3 c=vec3(.82,.87,.96)*(.93+.1*n1)*(1.+(grain-.5)*.16*near);
      float path=clamp(max(mk.r,mk.b*.6),0.,1.);
      c=mix(c,vec3(.68,.73,.83),path*.5);
      vec2 cob=vTown.xz*2.6; cob.x+=.5*mod(floor(cob.y),2.); vec2 cf=abs(fract(cob)-.5); float stone=smoothstep(.5,.36,max(cf.x,cf.y));
      float bare=max(smoothstep(.4,.24,re)*.55,smoothstep(.45,.7,n2+.25*n1)*(1.-uSnow))*path;
      c=mix(c,vec3(.2,.21,.25)*(.6+.6*stone),bare*.75);
      c*=mix(vec3(.52,.6,.78),vec3(1.12,1.1,1.06),smoothstep(.2,.8,re));
      // Fields, pitches, paths and woods, as the map draws them.
      c*=mix(vec3(1.),vec3(.3,.42,.5),am.b*mix(.45,1.,outside()));
      vec3 ice=mix(vec3(.03,.055,.1),vec3(.075,.13,.2),n1); float crack=smoothstep(.012,.0,abs(vnoise(vTown.xz*.16+fbm(vTown.xz*.7)*.5)-.5))*smoothstep(.35,.6,n2);
      ice=mix(ice,vec3(.45,.58,.68),crack*.5); ice=mix(ice,vec3(.82,.88,.95),smoothstep(.42,.62,fbm(vTown.xz*vec2(.22,.4)+4.))*(.12+.4*uSnow)*(1.-.75*outside()));
      c=mix(c,ice,gIce);
      c*=mix(vec3(.24,.3,.44),vec3(1.),ao);
      diffuseColor.rgb=c;`,
    emissive: 'totalEmissiveRadiance+=vec3(.7,.83,1.)*glint(vTown,normalize(vViewPosition))*(1.-gIce)*1.5;',
  });
  const g = M.ground.onBeforeCompile;
  M.ground.onBeforeCompile = (s) => {
    g(s);
    s.fragmentShader = s.fragmentShader
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        { vec2 e=vec2(1./1024.,0.); vec2 q=fine(vTown.xz);
          vec2 d=inFine(vTown.xz)*vec2(texture2D(uRelief,q+e.xy).r-texture2D(uRelief,q-e.xy).r,texture2D(uRelief,q+e.yx).r-texture2D(uRelief,q-e.yx).r);
          vec3 tnm=normalize(normalize(vTownN)+vec3(-d.x,0.,-d.y)*3.2*(1.-gIce)+vec3(vnoise(vTown.xz*19.)-.5,0.,vnoise(vTown.zx*19.+4.)-.5)*.22*(1.-gIce)); normal=normalize((viewMatrix*vec4(mat3(uTurn)*tnm,0.)).xyz); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.34,gIce);')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse/=1.+1.7*max(reflectedLight.directDiffuse.r,reflectedLight.directDiffuse.g);')
      .replace('uniform sampler2D uMask', 'uniform mat4 uTurn; uniform sampler2D uMask');
    s.uniforms.uTurn = turn;
  };
  M.rail = town({ color: 0x9fb0cc, roughness: 0.35, metalness: 0.6 }, { key: 'rail', rise: false, emissive: 'totalEmissiveRadiance+=vec3(.42,.5,.66)*(.25+.5*outside());' });
  M.bulb = new THREE.ShaderMaterial({
    uniforms: { ...U },
    vertexShader: `attribute float rise; attribute vec3 iColor; attribute float phase; varying vec3 vC; varying float vPh; ${RISE}
      void main(){ vC=iColor; vPh=phase; vec4 p=instanceMatrix*vec4(position,1.); p.y-=riseDrop(rise); gl_Position=projectionMatrix*modelViewMatrix*p; }`,
    fragmentShader: `uniform float uTime,uLights; varying vec3 vC; varying float vPh;
      void main(){ float tw=.82+.18*sin(uTime*(1.+fract(vPh*7.)*2.)+vPh*40.); float on=smoothstep(vPh,vPh+.04,uLights); gl_FragColor=vec4(vC*(.06+on*tw),1.); }`,
  });
  M.smoke = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...U, uPx: { value: 900 } },
    vertexShader: `attribute float rise; attribute vec2 seed; uniform float uTime,uPx; varying float vA; varying float vS; ${RISE}
      void main(){ float t=fract(uTime*.045*(.8+.4*seed.y)+seed.x); vec3 p=position; float y=t*8.;
        p.y+=y; p.x+=sin(t*4.+seed.y*6.)*.5*t+t*t*3.; p.z+=cos(t*4.+seed.y*6.)*.4*t+t*.8; p.y-=riseDrop(rise);
        vA=smoothstep(0.,.08,t)*pow(1.-t,1.6)*smoothstep(.55,.9,uRise); vS=seed.y; vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; gl_PointSize=min(uPx*(.7+t*3.6)/-mv.z,260.); }`,
    fragmentShader: `varying float vA; varying float vS; void main(){ vec2 q=gl_PointCoord-.5; float d=length(q)*2.; float a=pow(max(0.,1.-d),1.5)*vA*.2; gl_FragColor=vec4(mix(vec3(.16,.2,.32),vec3(.33,.34,.43),.5+q.y*-.6),a); }`,
  });
  // Breath in the cold: a small cloud that leaves the mouth every few seconds.
  M.breath = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...U, uPx: M.smoke.uniforms.uPx },
    vertexShader: `attribute vec3 way; uniform float uTime,uPx,uRise; varying float vA; void main(){ float t=fract(uTime*.27+way.z)*2.6; vec3 p=position; p.xz+=way.xy*(.16+.5*sqrt(min(t,1.))); p.y+=t*.16; vA=step(t,1.)*smoothstep(0.,.12,t)*(1.-t)*step(.99,uRise);
      vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; gl_PointSize=min(uPx*(.1+.42*t)/-mv.z,90.); vA*=smoothstep(60.,25.,-mv.z); }`,
    fragmentShader: 'varying float vA; void main(){ float a=pow(max(0.,1.-length(gl_PointCoord-.5)*2.),1.4)*vA*.38; if(a<.004) discard; gl_FragColor=vec4(.72,.76,.88,a); }',
  });
  M.shadow = shadowMaterial();
  M.snowShadow = shadowMaterial('attribute float thick;', SNOW_VERTEX, 'snow');
  M.firShadow = shadowMaterial('attribute vec3 card; varying vec3 vCard;', 'vCard=card;', 'fir', SPRIG, 'if(sprig(0.,false).x<.42) discard;', { uSprig: { value: sprigTexture() } });
  return M;
}

export const turn = { value: new THREE.Matrix4() };
export { roomGLSL, NOISE };
