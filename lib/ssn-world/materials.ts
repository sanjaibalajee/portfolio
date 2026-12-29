import * as THREE from 'three'

/** Uniforms every material can read, updated once a frame. */
export const shared = {
  time: { value: 0 },
  night: { value: 0 },
  /** The share of hostel rooms with the lamp on after dark, and how far that falls by three in the morning. */
  awake: { value: 0.6 },
  owls: { value: 0.1 },
  nearTrees: { value: 70 },
  /** Past this, trees are drawn as simple blobs. */
  farTrees: { value: 300 },
  /** How far out the fine parts of buildings are drawn: sunshades, pipes, sills. They sink back into the wall as they near it. */
  detail: { value: 230 },
  /** Where the player's shoulders are, and how much (0 to 1) a tree between them and the camera should be seen through. */
  clearTo: { value: new THREE.Vector4() },
  rain: { value: 0 },
  wet: { value: 0 },
  /** x and z are the direction, y is unused, and the length is the strength (about 0 to 1.5). */
  wind: { value: new THREE.Vector3(0.3, 0, 0.1) },
  /** The sky near the horizon, for anything that reflects it. */
  sky: { value: new THREE.Color('#c9d3dc') },
  /** Unit vector towards the sun or moon. */
  sun: { value: new THREE.Vector3(0.48, 0.74, 0.46) },
  /** Painted by the ground: red is shade and leaf litter, green is bare earth, blue is land outside the fence. */
  tint: { value: null as THREE.Texture | null },
  area: { value: new THREE.Vector4(0, 0, 1, 1) },
}

export const NOISE = /* glsl */ `
float hash21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*noise2(p);p=p*2.03+17.;a*=.5;}return v;}`

/** Fine speckle that fades to its average before it can shimmer in the distance. */
const GRAIN = 'float grain(vec2 p,float s){return mix(hash21(floor(p*s)),.5,smoothstep(.25,.9,(fwidth(p.x)+fwidth(p.y))*s));}'

/** A painted line `w` wide at `x`, softened so it never breaks into dots far away. */
const LINE = `float stripe(float x,float at,float w){float a=fwidth(x)*.8;return 1.-smoothstep(w*.5-a,w*.5+a,abs(x-at));}
float dashes(float y,float on,float period){float a=fwidth(y)/period;float f=fract(y/period);return smoothstep(0.,a,f)*(1.-smoothstep(on/period-a,on/period,f))*(1.-smoothstep(.2,.6,a));}
float rings(vec2 p,float t){vec2 i=floor(p),f=fract(p)-.5;float h=hash21(i),age=fract(t*.8+h);
  float d=length(f-(vec2(hash21(i+3.),hash21(i+7.))-.5)*.5);return smoothstep(.035,0.,abs(d-age*.42))*(1.-age);}`

/** Dust and broken edges where a road meets the verge. `half` is half the road's width in metres. */
const VERGE = (half: number) => `float e=l.x<0.?0.:smoothstep(${(1 - 0.75 / half).toFixed(3)},1.,l.x+(fbm(p*.8)-.45)*${(0.9 / half).toFixed(3)});
  c=mix(c,vec3(.44,.33,.23)*(.8+.3*d),e*.8);`

/**
 * Each surface sets its colour `c` from the ground position `p` and lane position `l`
 * (x is 0 on a road's centre line and 1 at its edge, y is metres along it; x is -1 off the roads).
 * `hard` is how much it shines when wet and `flat` how readily puddles stand on it.
 */
const SURFACES = {
  grass: { hard: 0.12, flat: 0.5, glsl: `float a=fbm(p*.045),b=fbm(p*.9),d=noise2(p*9.);
    vec3 c=mix(vec3(.13,.2,.05),vec3(.25,.31,.09),a);c=mix(c,vec3(.4,.34,.17),smoothstep(.56,.76,fbm(p*.021+9.))*.75);
    c*=.72+.4*b+.2*d;
    vec2 tq=(p-uArea.xy)/uArea.zw;vec4 t=texture2D(uTint,tq);
    float beyond=step(0.,max(max(-tq.x,tq.x-1.),max(-tq.y,tq.y-1.)));
    // Under the trees: worn red earth, then a scatter of fallen leaves.
    float bare=smoothstep(.25,.8,t.g+(b-.5)*.5);
    c=mix(c,mix(vec3(.47,.25,.14),vec3(.58,.36,.2),b)*(.82+.3*d),bare*.9);
    float litter=smoothstep(.35,.95,t.r+(noise2(p*2.3)-.5)*.7);
    c=mix(c,mix(vec3(.36,.24,.1),vec3(.56,.42,.14),hash21(floor(p*7.)))*(.7+.5*d),litter*step(.55,hash21(floor(p*7.)+3.))*.8);
    c*=1.-.25*t.r;
    // Outside the fence: fields in strips, some green, some fallow.
    float away=max(t.b,beyond);
    vec2 fq=mat2(.94,.34,-.34,.94)*p/vec2(64.,38.);fq.x+=.37*floor(fq.y);vec2 fi=floor(fq),ff=abs(fract(fq)-.5);
    float fh=hash21(fi);vec3 field=fh<.4?mix(vec3(.2,.3,.08),vec3(.33,.4,.12),fbm(p*.2)):fh<.7?mix(vec3(.43,.33,.2),vec3(.52,.42,.27),fbm(p*.15)):mix(vec3(.3,.31,.12),vec3(.45,.42,.2),a);
    field*=.8+.3*d*b;field=mix(field,vec3(.3,.27,.14),smoothstep(.46,.49,max(ff.x,ff.y)));
    c=mix(c,field,away*smoothstep(.3,.5,fbm(p*.006+4.)+beyond*.3));` },
  lawn: { hard: 0.1, flat: 0.3, glsl: `float a=fbm(p*.12),d=noise2(p*11.);vec3 c=mix(vec3(.17,.31,.06),vec3(.28,.42,.1),a);c*=.78+.34*d;
    c*=.94+.06*step(.5,fract((p.x+p.y)/5.));
    vec4 t=texture2D(uTint,(p-uArea.xy)/uArea.zw);c=mix(c,vec3(.42,.3,.13)*(.7+.5*d),smoothstep(.5,1.,t.r+(d-.5)*.6)*step(.6,hash21(floor(p*6.)))*.6);c*=1.-.2*t.r;` },
  asphalt: { hard: 1, flat: 1, glsl: `float a=fbm(p*.25),d=grain(p,31.);vec3 c=mix(vec3(.2,.19,.185),vec3(.3,.275,.25),a);c*=.86+.22*d;
    c*=1.-.14*smoothstep(.5,.7,fbm(p*.07+2.));${VERGE(3)}` },
  /** The main road in from the gate: a centre line and edge lines. */
  road: { hard: 1, flat: 0.8, glsl: `float a=fbm(p*.25),d=grain(p,31.);vec3 c=mix(vec3(.19,.185,.18),vec3(.28,.26,.24),a);c*=.86+.22*d;
    float wear=.55+.45*fbm(p*1.3);
    float m=l.x<0.?0.:max(stripe(l.x,0.,.03)*dashes(l.y,3.,7.5),stripe(l.x,.9,.03));
    c=mix(c,vec3(.8,.79,.72),m*wear);${VERGE(4)}` },
  highway: { hard: 1, flat: 0.6, glsl: `float d=grain(p,31.);vec3 c=vec3(.15,.15,.16)*(.86+.2*d+.2*fbm(p*.2));
    float m=l.x<0.?0.:max(stripe(l.x,.34,.024)*dashes(l.y,3.,9.),stripe(l.x,.93,.03));
    c=mix(c,vec3(.78,.78,.72),m*(.6+.4*fbm(p*1.1)));` },
  dirt: { hard: 0.4, flat: 1, glsl: `float a=fbm(p*.08),d=noise2(p*7.);vec3 c=mix(vec3(.5,.33,.2),vec3(.66,.49,.33),a);c*=.86+.22*d;
    c=mix(c,vec3(.5,.26,.14)*(.85+.3*d),smoothstep(.45,.75,fbm(p*.05+31.))*.6);` },
  concrete: { hard: 0.75, flat: 0.7, glsl: `float a=fbm(p*.3),d=grain(p,23.);vec3 c=mix(vec3(.5,.49,.46),vec3(.64,.62,.58),a)*(.9+.14*d);
    vec2 g=abs(fract(p/3.)-.5);float joint=l.x<0.?step(.492,max(g.x,g.y)):max(step(.48,abs(fract(l.y/1.6)-.5)),step(.93,l.x));
    c*=mix(1.,.72,joint*(1.-smoothstep(.1,.5,fwidth(p.x)+fwidth(p.y))));
    c=mix(c,vec3(.3,.32,.2),smoothstep(.6,.8,fbm(p*.5+11.))*.25);` },
  /** Big stone slabs with grass in the joints, as on the garden walks. */
  slabs: { hard: 0.8, flat: 0.5, glsl: `vec2 q=p/vec2(1.9,1.25);q.x+=.5*mod(floor(q.y),2.);vec2 f=abs(fract(q)-.5);float h=hash21(floor(q)),d=grain(p,27.);
    vec3 c=mix(vec3(.66,.58,.46),vec3(.76,.69,.56),h)*(.88+.18*d);
    c=mix(c,vec3(.24,.36,.1)*(.8+.4*d),step(.47,max(f.x,f.y*.96)));` },
  /** Interlocking blocks in tan and pink, as at the gate. */
  pavers: { hard: 0.7, flat: 0.5, glsl: `vec2 q=p/vec2(.22,.11);q.x+=.5*mod(floor(q.y),2.);vec2 f=abs(fract(q)-.5);float h=hash21(floor(q)),d=grain(p,29.);
    vec2 big=floor(p/2.2);float pink=mod(big.x+big.y,2.);
    vec3 c=mix(mix(vec3(.66,.56,.4),vec3(.74,.64,.46),h),mix(vec3(.62,.4,.34),vec3(.7,.47,.4),h),pink)*(.9+.14*d);
    c*=mix(1.,.8,step(.45,max(f.x,f.y))*(1.-smoothstep(.02,.12,fwidth(p.x)+fwidth(p.y))));` },
  brick: { hard: 0.6, flat: 0.5, glsl: `vec2 q=p*vec2(2.2,4.4);q.x+=.5*mod(floor(q.y),2.);vec2 f=abs(fract(q)-.5);float h=hash21(floor(q));
    vec3 c=mix(vec3(.55,.25,.2),vec3(.68,.36,.28),h);c*=mix(1.,mix(.66,1.,step(f.x,.46)*step(f.y,.42)),1.-smoothstep(.05,.3,fwidth(p.x)+fwidth(p.y)));` },
  track: { hard: 0.5, flat: 0.5, glsl: `float d=grain(p,18.);vec3 c=vec3(.5,.24,.16)*(.82+.24*d+.2*fbm(p*.2));` },
  turf: { hard: 0.1, flat: 0.4, glsl: `float s=step(.5,fract(p.x/11.));vec3 c=mix(vec3(.2,.32,.08),vec3(.25,.37,.1),s);c*=.76+.3*noise2(p*9.)+.2*fbm(p*.1);
    c=mix(c,vec3(.42,.37,.2),smoothstep(.62,.8,fbm(p*.04+5.))*.5);` },
  court: { hard: 0.9, flat: 0.6, glsl: `vec3 c=vec3(.13,.29,.45)*(.9+.16*fbm(p*.6));` },
  clay: { hard: 0.5, flat: 0.6, glsl: `vec3 c=vec3(.6,.32,.2)*(.86+.2*fbm(p*.7)+.1*noise2(p*14.));` },
  granite: { hard: 0.9, flat: 0.5, glsl: `float d=grain(p,34.);float a=fbm(p*.7);vec3 c=mix(vec3(.45,.43,.4),vec3(.58,.55,.51),a)*(.86+.22*d);` },
  paint: { hard: 0.8, flat: 0.3, glsl: `vec3 c=vec3(.8,.79,.75)*(.74+.3*noise2(p*6.));` },
  yellow: { hard: 0.8, flat: 0.3, glsl: `vec3 c=vec3(.82,.62,.12)*(.74+.3*noise2(p*6.));` },
  water: { hard: 0, flat: 0, glsl: `vec2 w=p*.35+vec2(uTime*.12,uTime*.07)+uWind.xz*uTime*.1;float n=fbm(w)+.5*noise2(p*1.7-uTime*.3);
    float weed=smoothstep(.5,.62,fbm(p*.017+3.)+.12*fbm(p*.2));
    vec3 c=mix(vec3(.04,.1,.12),vec3(.1,.2,.22),smoothstep(.5,1.,n));
    vec3 wv=normalize(cameraPosition-vWorld);vec3 wn=normalize(vec3((noise2(p*.9+uTime*.5)-.5)*.22,1.,(noise2(p*1.1-uTime*.4)-.5)*.22));
    float wf=.04+.96*pow(1.-max(dot(wv,wn),0.),4.);
    sheen=(uSky*1.3*wf*.85+vec3(1.,.9,.7)*pow(max(dot(reflect(-wv,wn),uSun),0.),140.)*2.5*(1.-uNight)+uSky*rings(p*1.6,uTime)*uRain*.5)*(1.-weed*.85);
    c*=1.-wf*.7;c=mix(c,vec3(.13,.24,.05)*(.7+.6*noise2(p*2.)),weed*.9);` },
}
export type Surface = keyof typeof SURFACES

const cache = new Map<string, THREE.MeshLambertMaterial>()

/** Darkens a hard surface as it gets wet, then lets it reflect the sky, the sun and falling drops. */
const wetness = (hard: number, flat: number) => `{
    float wet=uWet*${hard.toFixed(2)};
    float puddle=smoothstep(.3,.85,uWet)*smoothstep(.5,.66,fbm(p*.11+7.)+fbm(p*.9)*.1)*${flat.toFixed(2)};
    c*=1.-.42*wet-.25*puddle;
    vec3 v=normalize(cameraPosition-vWorld);
    vec3 n=normalize(vec3((noise2(p*2.7+uTime*.7)-.5)*.1*(1.-puddle*.6),1.,(noise2(p*3.1-uTime*.6)-.5)*.1*(1.-puddle*.6)));
    float shine=wet*(.14+.86*puddle);
    sheen=uSky*1.3*shine*(.03+.97*pow(1.-max(dot(v,n),0.),4.5))
      +vec3(1.,.9,.72)*pow(max(dot(reflect(-v,n),uSun),0.),110.)*shine*3.*(1.-uNight)
      +uSky*rings(p*2.3,uTime)*uRain*puddle*.7;
  }`

/** Ground is coloured in the shader from world position, so nothing is stretched or blurry up close. */
export function surface(kind: Surface, painted = false) {
  const key = `${kind}-${painted}`
  let material = cache.get(key)
  if (material) return material
  const { hard, flat, glsl } = SURFACES[kind]
  // Painted layers are drawn in order straight onto the flat ground, so they never fight over depth.
  material = new THREE.MeshLambertMaterial({ depthTest: !painted, depthWrite: !painted })
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      uTime: shared.time, uWet: shared.wet, uRain: shared.rain, uNight: shared.night, uSky: shared.sky, uSun: shared.sun,
      uWind: shared.wind, uTint: shared.tint, uArea: shared.area,
    })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorld;varying vec2 vLane;${painted ? 'attribute vec2 lane;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvWorld=(modelMatrix*vec4(position,1.)).xyz;vLane=${painted ? 'lane' : 'vec2(-1.,0.)'};`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWorld;varying vec2 vLane;uniform float uTime,uWet,uRain,uNight;uniform vec3 uSky,uSun,uWind;uniform sampler2D uTint;uniform vec4 uArea;
        ${NOISE}${GRAIN}${LINE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 p=vWorld.xz,l=vLane;vec3 sheen=vec3(0.);${glsl}${hard > 0 ? wetness(hard, flat) : ''}diffuseColor.rgb=c;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=sheen;')
  }
  material.customProgramCacheKey = () => `ground-${key}`
  cache.set(key, material)
  return material
}

type FoliageOptions = { map: THREE.Texture; lod?: 'near' | 'far' | 'blob'; sway?: number }

/** Leaf cards. Lit from the canopy's shape rather than each card's own face, so clumps read as volume. */
export function foliage({ map, lod, sway = 0.12 }: FoliageOptions) {
  const material = new THREE.MeshLambertMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true })
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uTime: shared.time, uNear: shared.nearTrees, uFar: shared.farTrees, uNight: shared.night, uWind: shared.wind, uWet: shared.wet })
    const cull = {
      near: 'if(dist>uNear)transformed*=0.;', far: 'if(dist<=uNear||dist>uFar)transformed*=0.;', blob: 'if(dist<=uFar)transformed*=0.;', none: '',
    }[lod ?? 'none']
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime,uNear,uFar;uniform vec3 uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 root=instanceMatrix[3].xyz;float dist=distance(root,cameraPosition);
        float power=length(uWind.xz);float bend=max(0.,position.y-1.)*${sway.toFixed(3)}*(.05+.2*power);
        // A slow lean with the wind, gusts that roll across the campus, and a flutter on top.
        float gust=.5+.5*sin(uTime*.7+dot(root.xz,uWind.xz)*.05);
        transformed.xz+=uWind.xz*bend*(.6+1.6*gust);
        transformed.x+=sin(uTime*1.7+root.x*.3+position.y*.7+position.z*2.)*bend*.6;
        transformed.z+=cos(uTime*1.4+root.z*.3+position.x*2.)*bend*.6;${cull}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight,uWet;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;')
      // Leaves let some light through, so the shaded side never goes black.
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.05,1.,.6)*mix(.2,.05,uNight);')
      .replace('#include <map_fragment>', `#ifdef USE_MAP
        vec4 leaf=texture2D(map,vMapUv);
        // Mipmaps thin leaves out with distance; hand some of that coverage back.
        vec2 span=fwidth(vMapUv)*256.;leaf.a*=1.+max(0.,log2(max(span.x,span.y)))*.16;
        // A card seen edge-on is a thin spike: let it go.
        vec3 face=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
        if(vMapUv.x>.03)leaf.a*=smoothstep(.1,.34,abs(dot(face,normalize(vViewPosition))));
        leaf.rgb*=1.-.22*uWet;diffuseColor*=leaf;
      #endif`)
  }
  material.customProgramCacheKey = () => `foliage-${lod}-${sway}`
  return material
}

export function forgetMaterials() {
  for (const material of cache.values()) material.dispose()
  cache.clear()
}
