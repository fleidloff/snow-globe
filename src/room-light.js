// The room around the globe as a function of direction. Used for the glass reflections and for the light on the materials.
export const roomGLSL = /* glsl */ `
float rbox(vec2 p, vec2 c, vec2 h, float s){ vec2 d=abs(p-c)-h; return smoothstep(s,-s,max(d.x,d.y)); }
vec3 roomLight(vec3 d){
  vec3 wall=mix(vec3(.018,.011,.008),vec3(.05,.03,.02),smoothstep(-.4,.9,d.y));
  vec3 c=wall;
  if(d.y<-.02) c=mix(c,vec3(.05,.026,.014),smoothstep(-.02,-.2,d.y));
  if(d.z<-.12){
    vec2 q=d.xy/-d.z; vec2 a=q-vec2(0.,.62);
    float pane=rbox(a,vec2(-.62,.42),vec2(.55,.52),.02)+rbox(a,vec2(.62,.42),vec2(.55,.52),.02)+rbox(a,vec2(-.62,-.52),vec2(.55,.34),.02)+rbox(a,vec2(.62,-.52),vec2(.55,.34),.02);
    c=mix(c,mix(vec3(.2,.3,.52),vec3(.07,.13,.32),smoothstep(-.4,1.4,q.y))*2.1,clamp(pane,0.,1.));
  }
  if(d.z>.1){
    vec2 q=d.xy/d.z;
    float fire=exp(-9.*dot((q-vec2(-1.15,-.18))*vec2(1.,1.5),(q-vec2(-1.15,-.18))*vec2(1.,1.5)));
    c+=vec3(1.,.42,.12)*fire*3.2*step(-.42,q.y);
    vec2 l=(q-vec2(1.35,.95))*vec2(1.,1.2); c+=vec3(1.,.66,.36)*exp(-dot(l,l)*16.)*3.;
    for(int i=0;i<9;i++){ float f=float(i); vec2 t=q-vec2(.72+.045*f*sin(f*2.4),-.42+.12*f); c+=mix(vec3(1.,.62,.26),vec3(1.,.25,.12),step(2.5,mod(f,4.)))*exp(-dot(t,t)*420.)*1.8; }
  }
  return c;
}
`;
