/** One triangle that covers the screen. */
export const VERTEX = /* glsl */ `
varying vec2 vUv;
void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`

const HEAD = /* glsl */ `
precision highp float;
varying vec2 vUv;
const vec3 LUMA=vec3(.2126,.7152,.0722);
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}`

/** Depth as metres in front of the camera. `uLens` is near, far, and the half-width and half-height of the view at one metre. */
const DEPTH = /* glsl */ `
uniform sampler2D tDepth;uniform vec4 uLens;
float metres(float d){return uLens.x*uLens.y/(uLens.y-d*(uLens.y-uLens.x));}
float farAt(vec2 uv){return metres(texture2D(tDepth,uv).x);}
vec3 placeAt(vec2 uv,float z){return vec3((uv*2.-1.)*uLens.zw*z,-z);}`

/**
 * The scene arrives as three.js would have put it on screen: through its film curve and in screen colours. `light`
 * undoes both, giving back the light a pixel stood for, so that glow and shade can be worked as light; `film` and
 * `screen` are the same two steps forwards again. A pixel that goes there and back unchanged comes out as it went in.
 */
const FILM = /* glsl */ `
const mat3 IN=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777);
const mat3 OUT=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
const mat3 UN_IN=mat3(1.764741,-.147028,-.036337,-.675778,1.160252,-.162436,-.088963,-.013224,1.198773);
const mat3 UN_OUT=mat3(.643038,.059269,.005962,.311187,.931436,.063929,.045775,.009295,.930118);
vec3 screen(vec3 c){return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
vec3 unscreen(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}
vec3 film(vec3 c){
  vec3 v=IN*c;
  return clamp(OUT*((v*(v+.0245786)-.000090537)/(v*(.983729*v+.432951)+.238081)),0.,1.);
}
// top is the brightest the picture is taken to have been: full white on screen could have been any light at all.
vec3 light(vec3 seen,float top){
  vec3 y=clamp(UN_OUT*unscreen(seen),0.,top),a=.983729*y-1.,b=.432951*y-.0245786;
  return UN_IN*((-b-sqrt(max(b*b-4.*a*(.238081*y+.000090537),0.)))/(2.*a));
}`

/**
 * Contact shade at half size: how much of the sky each point is hidden from by what stands within a metre or so.
 * Red is the shade (1 is open), green the distance, kept for the blur and for fitting it back to full size.
 */
export const SHADE = /* glsl */ `${HEAD}${DEPTH}
uniform vec2 uTexel;uniform float uReach,uSpan,uDark;uniform int uTaps;
void main(){
  float z=farAt(vUv);
  if(z>uSpan){gl_FragColor=vec4(1.,z,0.,1.);return;}
  vec3 p=placeAt(vUv,z);
  // The surface's facing, from whichever neighbour on each side is on the same surface.
  vec2 dx=vec2(uTexel.x,0.),dy=vec2(0.,uTexel.y);
  float zl=farAt(vUv-dx),zr=farAt(vUv+dx),zd=farAt(vUv-dy),zu=farAt(vUv+dy);
  vec3 ax=abs(zl-z)<abs(zr-z)?p-placeAt(vUv-dx,zl):placeAt(vUv+dx,zr)-p;
  vec3 ay=abs(zd-z)<abs(zu-z)?p-placeAt(vUv-dy,zd):placeAt(vUv+dy,zu)-p;
  vec3 n=normalize(cross(ax,ay));
  // Up close the search is held to a part of the screen, and counts as that much smaller a reach.
  float wide=min(uReach/(z*uLens.w*2.),.12),reach=wide*z*uLens.w*2.,r2=reach*reach;
  float turn=ign(gl_FragCoord.xy)*6.2831853,sum=0.;
  for(int i=0;i<uTaps;i++){
    float a=(float(i)+.5)/float(uTaps),at=turn+a*6.2831853*2.618;
    vec2 uv=vUv+vec2(cos(at)*uLens.w/uLens.z,sin(at))*sqrt(a)*wide;
    vec3 v=placeAt(uv,farAt(uv))-p;float vv=dot(v,v),f=max(1.-vv/r2,0.);
    // How high the neighbour stands above this surface, as a slope: a gentle swell hides no sky, a wall beside the point does.
    sum+=f*f*max((dot(v,n)-.008*z-.004)*inversesqrt(vv+1e-4)-.07,0.);
  }
  float open=max(0.,1.-sum*uDark/float(uTaps));
  gl_FragColor=vec4(mix(open,1.,smoothstep(uSpan*.55,uSpan,z)),z,0.,1.);
}`

/** Smooths the shade along one axis without letting it leak across an edge. */
export const SOFTEN = /* glsl */ `${HEAD}
uniform sampler2D tMap;uniform vec2 uStep;
void main(){
  vec2 c=texture2D(tMap,vUv).rg;float sum=c.r*.25,w=.25;
  for(int i=-3;i<=3;i++){if(i==0)continue;
    vec2 s=texture2D(tMap,vUv+uStep*float(i)).rg;
    float k=(.22-.04*abs(float(i)))*max(0.,1.-abs(s.g-c.g)/(.03*c.g+.02)*.5);
    sum+=s.r*k;w+=k;}
  gl_FragColor=vec4(sum/w,c.g,0.,1.);
}`

/**
 * What glows: the part of the picture brighter than film can hold, at half size. Four soft taps, each weighed down
 * by its own brightness so one glinting pixel cannot make the whole glow flicker.
 */
export const BRIGHT = /* glsl */ `${HEAD}${FILM}
uniform sampler2D tMap;uniform vec2 uTexel,uGlow;
vec4 tap(vec2 o){
  vec3 c=max(light(texture2D(tMap,vUv+o*uTexel).rgb,.975),0.);
  float b=max(c.r,max(c.g,c.b)),soft=clamp(b-uGlow.x+uGlow.y,0.,2.*uGlow.y);
  c*=max(soft*soft/(4.*uGlow.y+1e-4),b-uGlow.x)/max(b,1e-4);
  return vec4(c,1.)/(1.+dot(c,LUMA));
}
void main(){
  vec4 c=tap(vec2(-1.,-1.))+tap(vec2(1.,-1.))+tap(vec2(-1.,1.))+tap(vec2(1.,1.));
  gl_FragColor=vec4(c.rgb/c.w,1.);
}`

/** Halves a picture, softly. */
export const SHRINK = /* glsl */ `${HEAD}
uniform sampler2D tMap;uniform vec2 uTexel;
void main(){
  vec3 c=texture2D(tMap,vUv).rgb*4.;
  c+=texture2D(tMap,vUv+uTexel).rgb+texture2D(tMap,vUv-uTexel).rgb;
  c+=texture2D(tMap,vUv+uTexel*vec2(1.,-1.)).rgb+texture2D(tMap,vUv-uTexel*vec2(1.,-1.)).rgb;
  gl_FragColor=vec4(c*.125,1.);
}`

/** Doubles a picture, softly. Drawn additively onto the next size up, so the glow gathers every width. */
export const GROW = /* glsl */ `${HEAD}
uniform sampler2D tMap;uniform vec2 uTexel;uniform float uGain;
void main(){
  vec2 t=uTexel;
  vec3 c=texture2D(tMap,vUv+vec2(-t.x*2.,0.)).rgb+texture2D(tMap,vUv+vec2(t.x*2.,0.)).rgb
    +texture2D(tMap,vUv+vec2(0.,t.y*2.)).rgb+texture2D(tMap,vUv+vec2(0.,-t.y*2.)).rgb;
  c+=(texture2D(tMap,vUv+vec2(-t.x,t.y)).rgb+texture2D(tMap,vUv+t).rgb
    +texture2D(tMap,vUv+vec2(t.x,-t.y)).rgb+texture2D(tMap,vUv-t).rgb)*2.;
  gl_FragColor=vec4(c*uGain/12.,1.);
}`

/** Where the sky shows near the sun, at quarter size: the light that shafts are drawn from. */
export const GAPS = /* glsl */ `${HEAD}${DEPTH}${FILM}
uniform sampler2D tMap;uniform vec3 uSun;uniform vec2 uTexel;
void main(){
  float z=farAt(vUv);
  vec3 ray=normalize(vec3((vUv*2.-1.)*uLens.zw,-1.));
  float near=pow(max(dot(ray,uSun),0.),5.);
  vec3 c=texture2D(tMap,vUv+uTexel).rgb+texture2D(tMap,vUv-uTexel).rgb+texture2D(tMap,vUv+uTexel*vec2(1.,-1.)).rgb+texture2D(tMap,vUv-uTexel*vec2(1.,-1.)).rgb;
  gl_FragColor=vec4(clamp(light(c*.25,.975),0.,3.)*step(3000.,z)*near,1.);
}`

/** Smears a picture towards the sun's place on screen. Twice over, the second in finer steps, gives long clean shafts. */
export const STREAK = /* glsl */ `${HEAD}
uniform sampler2D tMap;uniform vec2 uSunAt;uniform float uStride;
void main(){
  vec2 step=(uSunAt-vUv)*uStride;vec3 c=vec3(0.);float w=0.,k=1.;
  for(int i=0;i<8;i++){c+=texture2D(tMap,vUv+step*float(i)).rgb*k;w+=k;k*=.9;}
  gl_FragColor=vec4(c/w,1.);
}`

/**
 * Puts the picture together: contact shade under things, the glow and the shafts added as light, then the film
 * curve again and the grade for the hour. `uMix` is how much shade, glow and shafts go in. Leaves brightness in
 * alpha for the smoothing pass that follows.
 */
export const DEVELOP = /* glsl */ `${HEAD}${DEPTH}${FILM}
uniform sampler2D tMap,tShade,tGlow,tShafts;
uniform vec2 uShadeSize;
uniform vec3 uMix,uBalance,uShadeTint,uLift,uToe,uGrade;uniform float uFog;
void main(){
  vec3 c=light(texture2D(tMap,vUv).rgb,.999);
  if(uMix.x>0.){
    float z=farAt(vUv);
    // Fit the half-size shade back to full size, trusting only the neighbours that lie at this pixel's distance.
    vec2 f=vUv*uShadeSize-.5,i=floor(f),w=f-i;float sum=0.,all=0.;
    for(int k=0;k<4;k++){
      vec2 o=vec2(float(k-k/2*2),float(k/2));
      vec2 s=texture2D(tShade,(i+o+.5)/uShadeSize).rg;
      float weight=(o.x>.5?w.x:1.-w.x)*(o.y>.5?w.y:1.-w.y)/(.02+abs(s.g-z)/z);
      sum+=s.r*weight;all+=weight;
    }
    float open=sum/max(all,1e-5);
    // Shade belongs to skylight, not to the sun: it fades where the surface is sunlit, and in the haze.
    float keep=uMix.x*exp(-uFog*uFog*z*z)*(1.-.55*smoothstep(.8,2.7,dot(c,LUMA)));
    c*=mix(vec3(1.),mix(uShadeTint,vec3(1.),open),keep);
  }
  if(uMix.y>0.)c+=texture2D(tGlow,vUv).rgb*uMix.y;
  if(uMix.z>0.)c+=texture2D(tShafts,vUv).rgb*uMix.z;
  // The corners get a touch less light, as through a lens; then film, and the picture is in screen colours.
  vec2 q=vUv-.5;
  c=screen(film(c*uBalance*(1.-uGrade.z*dot(q,q)*2.)));
  // The grade, done on the picture as the eye sees it so small numbers stay small: colour up or down, a little
  // more weight between dark and light, and a tint into the shadows.
  float l=dot(c,LUMA),deep=(1.-l)*(1.-l);
  c=mix(vec3(l),c,uGrade.x);
  c=mix(c,c*c*(3.-2.*c),uGrade.y);
  c=clamp(c*mix(vec3(1.),uToe,deep)+uLift*deep,0.,1.);
  gl_FragColor=vec4(c,dot(c,vec3(.299,.587,.114)));
}`

/**
 * Smooths the jagged edges that are left (leaves, glints, bright things against dark), then gives fine detail
 * a little bite back where there is no edge to disturb.
 */
export const FINISH = /* glsl */ `${HEAD}
uniform sampler2D tMap;uniform vec2 uTexel;uniform float uBite,uTime;
void main(){
  vec4 m=texture2D(tMap,vUv);
  vec4 nw=texture2D(tMap,vUv+vec2(-1.,1.)*uTexel),ne=texture2D(tMap,vUv+uTexel);
  vec4 sw=texture2D(tMap,vUv-uTexel),se=texture2D(tMap,vUv+vec2(1.,-1.)*uTexel);
  float lo=min(m.a,min(min(nw.a,ne.a),min(sw.a,se.a))),hi=max(m.a,max(max(nw.a,ne.a),max(sw.a,se.a)));
  vec3 c=m.rgb;
  float span=hi-lo;
  if(span>max(.035,hi*.14)){
    vec2 dir=vec2(-((nw.a+ne.a)-(sw.a+se.a)),(nw.a+sw.a)-(ne.a+se.a));
    float trim=max((nw.a+ne.a+sw.a+se.a)*.03125,.0078125);
    dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+trim),-8.,8.)*uTexel;
    vec4 a=.5*(texture2D(tMap,vUv+dir*(1./3.-.5))+texture2D(tMap,vUv+dir*(2./3.-.5)));
    vec4 b=a*.5+.25*(texture2D(tMap,vUv-dir*.5)+texture2D(tMap,vUv+dir*.5));
    c=(b.a<lo||b.a>hi)?a.rgb:b.rgb;
  }else{
    vec3 around=(nw.rgb+ne.rgb+sw.rgb+se.rgb)*.25;
    vec3 low=min(m.rgb,min(min(nw.rgb,ne.rgb),min(sw.rgb,se.rgb))),high=max(m.rgb,max(max(nw.rgb,ne.rgb),max(sw.rgb,se.rgb)));
    c=clamp(m.rgb+(m.rgb-around)*uBite*(1.-smoothstep(.02,.035,span)*.6),low,high);
  }
  c+=(ign(gl_FragCoord.xy+uTime)-.5)/255.;
  gl_FragColor=vec4(c,1.);
}`
