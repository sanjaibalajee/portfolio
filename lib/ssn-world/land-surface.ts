import * as THREE from 'three'
import { SOILS, type Land } from './land-data'
import { NOISE, shared } from './materials'
import { skylight } from './sky'

/**
 * How much of each soil is at each spot, as two small pictures the ground shader blends between.
 * First: dry grass, bare earth, sand, paving. Second: scrub, water. Whatever is left over is grass.
 */
function soilMaps(land: Land) {
  const size = land.columns * land.rows
  const [first, second] = [new Uint8Array(size * 4), new Uint8Array(size * 2)]
  for (let i = 0; i < size; i++) {
    const at = land.soil[i] - 1
    if (at >= 4) second[i * 2 + at - 4] = 255
    else if (at >= 0) first[i * 4 + at] = 255
  }
  return [first, second].map((data, i) => {
    const map = new THREE.DataTexture(data, land.columns, land.rows, i ? THREE.RGFormat : THREE.RGBAFormat)
    map.unpackAlignment = 1
    map.magFilter = map.minFilter = THREE.LinearFilter
    map.needsUpdate = true
    return map
  })
}

const SOIL = /* glsl */ `
  vec2 p=vWorld.xz;vec3 sheen=vec3(0.);
  float span=fwidth(p.x)+fwidth(p.y);
  // Fine grain goes back to its average before it can shimmer in the distance.
  float far=smoothstep(.04,.16,span),farther=smoothstep(.25,1.1,span);
  float a=fbm(p*.045),b=mix(fbm(p*.9),.5,farther),d=mix(noise2(p*9.),.5,far),g=mix(hash21(floor(p*34.)),.5,smoothstep(.012,.05,span));
  vec2 bend=vec2(fbm(p*.17+5.),fbm(p*.17+40.))-.5;
  vec2 sq=(p+bend*6.-uSoilArea.xy)/uSoilArea.zw;
  float beyond=uSoilOn<.5?1.:step(0.,max(max(-sq.x,sq.x-1.),max(-sq.y,sq.y-1.)));
  vec4 sa=texture2D(uSoilA,sq),sb=texture2D(uSoilB,sq);
  // Past the edge of the survey: rough country, dry in patches.
  sa=mix(sa,vec4(smoothstep(.5,.7,fbm(p*.021+9.)),0.,0.,0.),beyond);sb=mix(sb,vec4(smoothstep(.45,.6,fbm(p*.013+3.)),0.,0.,0.),beyond);
  float ragged=(b-.5)*.55+(d-.5)*.2;
  float dry=smoothstep(.36,.64,sa.r+ragged),bare=smoothstep(.36,.64,sa.g+ragged),sand=smoothstep(.36,.64,sa.b+ragged);
  float paved=smoothstep(.42,.58,sa.a+ragged*.5),scrub=smoothstep(.36,.64,sb.r+ragged),pond=smoothstep(.4,.6,sb.g+ragged*.3);

  vec4 t=texture2D(uTint,(p-uArea.xy)/uArea.zw);
  float shade=t.r;
  // Grass: tussocks and thin patches, greener where trees keep the sun off.
  vec3 c=mix(vec3(.15,.22,.05),vec3(.27,.33,.09),a);
  c=mix(c,vec3(.36,.36,.13),smoothstep(.55,.8,fbm(p*.11+21.))*.5);
  c*=.7+.42*b+.2*d;c*=.9+.2*g;
  vec3 straw=mix(vec3(.4,.34,.15),vec3(.56,.47,.23),a)*(.74+.36*b+.18*d)*(.88+.24*g);
  straw=mix(straw,vec3(.24,.28,.08)*(.8+.4*d),smoothstep(.5,.75,fbm(p*.33+8.))*.45);
  vec3 earth=mix(vec3(.46,.25,.14),vec3(.6,.38,.22),b)*(.8+.3*d);
  earth=mix(earth,vec3(.66,.5,.36),smoothstep(.5,.8,fbm(p*.06+31.))*.5);
  // Pebbles, and the odd tuft that hangs on.
  float pebble=step(.93,hash21(floor(p*11.)))*(1.-far);
  earth=mix(earth,vec3(.6,.56,.5)*(.7+.5*g),pebble*.7);
  earth=mix(earth,vec3(.2,.27,.08),smoothstep(.68,.8,fbm(p*.7+13.))*.5*(1.-farther));
  vec3 pale=mix(vec3(.6,.48,.33),vec3(.75,.64,.46),a)*(.84+.2*b+.12*d);
  pale*=1.-.12*smoothstep(.4,.6,noise2(vec2(p.x*.3+bend.x*4.,p.y*2.6)))*(1.-farther);
  vec3 hard=mix(vec3(.36,.34,.31),vec3(.5,.47,.42),fbm(p*.3))*(.84+.22*g+.1*d);
  hard=mix(hard,vec3(.5,.4,.29),smoothstep(.5,.75,fbm(p*.4+17.))*.45);
  float crack=(1.-smoothstep(0.,.02,abs(fbm(p*.6+50.)-.5)))*(1.-far);
  hard*=1.-.35*crack;
  vec3 rough=mix(vec3(.1,.16,.045),vec3(.2,.26,.08),a)*(.66+.5*b+.24*d);
  rough=mix(rough,earth*.85,smoothstep(.52,.74,fbm(p*.3+3.))*.55);
  rough=mix(rough,straw*.8,smoothstep(.6,.8,fbm(p*.5+61.))*.4);

  c=mix(c,straw,dry);c=mix(c,rough,scrub);c=mix(c,earth,bare);c=mix(c,pale,sand);
  // Paths people have worn where nobody laid one.
  float worn=(1.-smoothstep(.004,.02,abs(fbm(p*.016+70.)-.5)))*smoothstep(.45,.6,fbm(p*.007+11.))*(1.-paved)*(1.-beyond);
  c=mix(c,earth*1.06,worn*.8);
  // Under the trees: thin grass, red earth showing, then a scatter of fallen leaves.
  float under=smoothstep(.3,.85,shade+(b-.5)*.5);
  c=mix(c,earth*.9,under*.55*(1.-paved));
  float trodden=smoothstep(.25,.8,t.g+(b-.5)*.5);
  c=mix(c,earth,trodden*.9);
  c=mix(c,hard,paved);
  float litterCell=hash21(floor(p*7.)+floor(p.yx*3.)*.37);
  float litter=smoothstep(.3,.9,shade+(noise2(p*2.3)-.5)*.7)*step(.62,litterCell)*(1.-far);
  c=mix(c,mix(vec3(.34,.22,.09),vec3(.58,.43,.14),hash21(floor(p*7.)+9.))*(.7+.5*d),litter*.85);
  c=mix(c,vec3(.33,.25,.12)*(.8+.3*b),smoothstep(.4,1.,shade)*.3*far);
  c*=1.-.22*shade;

  float soft=1.-max(paved,max(bare,sand)*.7);
  float hardness=mix(.9,.2,soft),level=mix(1.,.35,soft);
  float wet=uWet*hardness,standing=max(uWet,uPuddle);
  float puddle=smoothstep(.3,.85,standing)*smoothstep(.5,.66,fbm(p*.11+7.)+fbm(p*.9)*.1)*level*(1.-farther*.6);
  c*=1.-.3*uWet-.2*wet-.3*puddle;
  vec3 v=normalize(cameraPosition-vWorld);
  vec3 n=normalize(vec3((noise2(p*2.7+uTime*.7)-.5)*.1*(1.-puddle*.6),1.,(noise2(p*3.1-uTime*.6)-.5)*.1*(1.-puddle*.6)));
  float shine=wet*.12+puddle*.9;
  sheen=uSky*1.3*shine*(.03+.97*pow(1.-max(dot(v,n),0.),4.5))
    +vec3(1.,.9,.72)*pow(max(dot(reflect(-v,n),uSun),0.),110.)*shine*3.*(1.-uNight)
    +uSky*rings(p*2.3,uTime)*uRain*puddle*.7;
  // Standing water the survey found: dark, weedy at the edges.
  vec3 deep=mix(vec3(.04,.09,.08),vec3(.09,.16,.13),fbm(p*.3+uTime*.05));
  float weed=smoothstep(.45,.6,fbm(p*.05+3.)+.15*b);
  deep=mix(deep,vec3(.13,.24,.05)*(.7+.6*d),weed*.9);
  float glance=.04+.96*pow(1.-max(dot(v,vec3(0.,1.,0.)),0.),4.);
  sheen=mix(sheen,uSky*1.2*glance*(1.-weed*.85),pond);
  c=mix(c,deep*(1.-glance*.6),pond);
  diffuseColor.rgb=c;`

/** The same ground for slow machines: the soils and the shade, with one small speckle texture standing in for all the noise. */
const PLAIN_SOIL = /* glsl */ `
  vec2 p=vWorld.xz;vec3 sheen=vec3(0.);
  float a=texture2D(uGrain,p*.0043).r,b=texture2D(uGrain,p*.031).r,d=texture2D(uGrain,p*.37).r;
  vec2 sq=(p+(vec2(b,a)-.5)*5.-uSoilArea.xy)/uSoilArea.zw;
  float beyond=uSoilOn<.5?1.:step(0.,max(max(-sq.x,sq.x-1.),max(-sq.y,sq.y-1.)));
  vec4 sa=mix(texture2D(uSoilA,sq),vec4(step(.55,a),0.,0.,0.),beyond);vec2 sb=mix(texture2D(uSoilB,sq).rg,vec2(step(.5,b),0.),beyond);
  float ragged=(b-.5)*.5;
  float shade=texture2D(uTint,(p-uArea.xy)/uArea.zw).r;
  float tone=.72+.5*d;
  vec3 earth=mix(vec3(.46,.25,.14),vec3(.6,.38,.22),b)*tone;
  vec3 c=mix(vec3(.15,.22,.05),vec3(.27,.33,.09),a)*tone;
  c=mix(c,mix(vec3(.4,.34,.15),vec3(.56,.47,.23),a)*tone,smoothstep(.36,.64,sa.r+ragged));
  c=mix(c,mix(vec3(.1,.16,.045),vec3(.24,.26,.1),b)*tone,smoothstep(.36,.64,sb.r+ragged));
  c=mix(c,earth,smoothstep(.36,.64,sa.g+ragged));
  c=mix(c,mix(vec3(.6,.48,.33),vec3(.75,.64,.46),a)*tone,smoothstep(.36,.64,sa.b+ragged));
  float paved=smoothstep(.42,.58,sa.a+ragged*.5);
  c=mix(c,earth*.9,shade*.5*(1.-paved));
  c=mix(c,mix(vec3(.36,.34,.31),vec3(.5,.47,.42),b)*tone,paved);
  c=mix(c,vec3(.34,.24,.1)*tone,shade*step(.7,d)*.7);
  c=mix(c,vec3(.06,.12,.09),smoothstep(.4,.6,sb.g));
  c*=(1.-.25*shade)*(1.-.35*uWet);
  diffuseColor.rgb=c;`

function grain() {
  const data = new Uint8Array(64 * 64)
  let state = 9
  for (let i = 0; i < data.length; i++) {
    state = (state * 1103515245 + 12345) & 0x7fffffff
    data[i] = state >> 23
  }
  const map = new THREE.DataTexture(data, 64, 64, THREE.RedFormat)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

const RINGS = `float rings(vec2 p,float t){vec2 i=floor(p),f=fract(p)-.5;float h=hash21(i),age=fract(t*.8+h);
  float d=length(f-(vec2(hash21(i+3.),hash21(i+7.))-.5)*.5);return smoothstep(.035,0.,abs(d-age*.42))*(1.-age);}`

/** The open ground: every soil the survey found, blended at the edges, with wear, litter, damp and puddles. */
export function soilSurface(land: Land | null, plain = false) {
  const material = new THREE.MeshLambertMaterial({ depthTest: false, depthWrite: false })
  const blank = () => {
    const map = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat)
    map.needsUpdate = true
    return map
  }
  const [soilA, soilB] = land ? soilMaps(land) : [blank(), blank()]
  const speckle = plain ? grain() : null
  // Kept on the material itself so that clearing the scene finds and frees them.
  Object.assign(material, { soilA, soilB, speckle })
  const area = land ? new THREE.Vector4(land.x, land.z, land.columns * land.cell, land.rows * land.cell) : new THREE.Vector4(0, 0, 1, 1)
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      uTime: shared.time, uWet: shared.wet, uRain: shared.rain, uNight: shared.night, uSky: shared.sky, uSun: shared.sun,
      uTint: shared.tint, uArea: shared.area, uPuddle: skylight.puddle,
      uSoilA: { value: soilA }, uSoilB: { value: soilB }, uSoilArea: { value: area }, uSoilOn: { value: land ? 1 : 0 }, uGrain: { value: speckle },
    })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld=(modelMatrix*vec4(position,1.)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWorld;uniform float uTime,uWet,uRain,uNight,uPuddle,uSoilOn;uniform vec3 uSky,uSun;
        uniform sampler2D uTint,uSoilA,uSoilB,uGrain;uniform vec4 uArea,uSoilArea;
        ${plain ? '' : NOISE + RINGS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${plain ? PLAIN_SOIL : SOIL}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=sheen;')
  }
  material.customProgramCacheKey = () => `land-soil-${plain}`
  return material
}

/** How tall the wild grass stands on each soil, 0 to 1. */
export const SWARD: Record<(typeof SOILS)[number], number> = { grass: 0.55, dry: 0.5, bare: 0, sand: 0, paved: 0, scrub: 0.95, water: 0 }

/**
 * Things laid along a line. As in materials.ts, each sets `c` from the ground position `p` and the lane position `l`
 * (x is 0 on the centre line and 1 at the edge, y is metres along).
 */
const LAID = {
  /** The campus walks: small grey blocks with a dull red band near each edge and a pale kerb stone. */
  walk: { hard: 0.7, glsl: `vec2 q=vec2(l.y,l.x*1.8)/vec2(.2,.1);q.x+=.5*mod(floor(q.y),2.);vec2 f=abs(fract(q)-.5);float h=hash21(floor(q)),d=noise2(p*9.);
    vec3 c=mix(vec3(.25,.26,.3),vec3(.35,.36,.4),h)*(.86+.22*d);
    float band=smoothstep(.55,.58,l.x)*(1.-smoothstep(.8,.83,l.x));
    c=mix(c,mix(vec3(.34,.16,.14),vec3(.44,.23,.2),h)*(.86+.22*d),band);
    c*=mix(1.,.76,step(.44,max(f.x,f.y))*(1.-smoothstep(.015,.08,fwidth(p.x)+fwidth(p.y))));
    c=mix(c,vec3(.56,.55,.5)*(.9+.15*d),step(.93,l.x));
    c=mix(c,vec3(.22,.25,.12),smoothstep(.6,.8,fbm(p*.6+4.))*.3);
    c=mix(c,vec3(.4,.3,.2),smoothstep(.55,.8,fbm(p*.25+19.))*.25);` },
  /** Cover slabs over the storm drain beside a road, each with its lifting slot. */
  drain: { hard: 0.6, glsl: `float n=floor(l.y/1.2),s=fract(l.y/1.2),d=noise2(p*8.);
    vec3 c=vec3(.47,.46,.43)*(.82+.26*hash21(vec2(n,3.)))*(.88+.18*d);
    float fine=1.-smoothstep(.03,.2,fwidth(p.x)+fwidth(p.y));
    c*=mix(1.,.5,max(step(.47,abs(s-.5)),step(.9,l.x))*fine);
    c*=mix(1.,.3,step(abs(s-.5),.09)*step(l.x,.22)*fine);
    c=mix(c,vec3(.36,.27,.18),smoothstep(.5,.75,fbm(p*.5+2.))*.35);` },
}
export type Laid = keyof typeof LAID
export const isLaid = (kind: string): kind is Laid => kind in LAID

const laid = new Map<Laid, THREE.MeshLambertMaterial>()

export function laidSurface(kind: Laid) {
  const ready = laid.get(kind)
  if (ready) return ready
  const { hard, glsl } = LAID[kind]
  const material = new THREE.MeshLambertMaterial({ depthTest: false, depthWrite: false })
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uTime: shared.time, uWet: shared.wet, uRain: shared.rain, uNight: shared.night, uSky: shared.sky, uSun: shared.sun, uPuddle: skylight.puddle })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;varying vec2 vLane;attribute vec2 lane;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld=(modelMatrix*vec4(position,1.)).xyz;vLane=lane;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWorld;varying vec2 vLane;uniform float uTime,uWet,uRain,uNight,uPuddle;uniform vec3 uSky,uSun;
        ${NOISE}${RINGS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 p=vWorld.xz,l=vLane;${glsl}
        float wet=uWet*${hard.toFixed(2)};
        float puddle=smoothstep(.3,.85,max(uWet,uPuddle))*smoothstep(.5,.66,fbm(p*.11+7.)+fbm(p*.9)*.1)*.5;
        c*=1.-.42*wet-.25*puddle;
        vec3 v=normalize(cameraPosition-vWorld);
        float shine=wet*(.14+.86*puddle);
        vec3 sheen=uSky*1.3*shine*(.03+.97*pow(1.-max(v.y,0.),4.5))+uSky*rings(p*2.3,uTime)*uRain*puddle*.7;
        diffuseColor.rgb=c;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=sheen;')
  }
  material.customProgramCacheKey = () => `land-laid-${kind}`
  laid.set(kind, material)
  // The scene frees it when the world is cleared; forget ours so the next world makes a new one.
  material.addEventListener('dispose', () => laid.delete(kind))
  return material
}

/** For slow machines: two tones for each surface, and which simple markings it carries. */
const FLAT: Record<string, [THREE.ColorRepresentation, THREE.ColorRepresentation, number?]> = {
  grass: ['#6f8a3c', '#88a049'], lawn: ['#6d9a3a', '#86b048', 4], turf: ['#74a040', '#86ae48', 4], asphalt: ['#7d7a76', '#928c84', 1],
  road: ['#7a7875', '#8f8983', 1], highway: ['#6e6e70', '#7c7c7e', 2], dirt: ['#b89a78', '#cfb492'], concrete: ['#b9b6ae', '#cdc9c0'],
  slabs: ['#cdbfa6', '#d9cdb6'], pavers: ['#c9b796', '#cfa392'], brick: ['#b9776a', '#c98a7a'], track: ['#b9806c', '#c48a74'],
  court: ['#5f90b6', '#6a9abd'], clay: ['#c7906f', '#d19a78'], granite: ['#aeaba5', '#c0bcb5'], paint: ['#e3e2dd', '#eeede8'],
  yellow: ['#e6c95a', '#ecd26a'], walk: ['#888a96', '#9a9ca6', 3], drain: ['#aaa8a2', '#bab7b0'],
}

/** The colours and marking of a surface on slow machines: r, g, b for each tone, then the marking. */
export function flatLook(kind: string) {
  const [a, b, mark = 0] = FLAT[kind] ?? FLAT.concrete
  const [first, second] = [new THREE.Color(a), new THREE.Color(b)]
  return { colour: [(first.r + second.r) / 2, (first.g + second.g) / 2, (first.b + second.b) / 2], mark }
}

/**
 * Everything laid on the ground, in one material, for slow machines: a colour at each corner, a speckle,
 * and the few markings that matter (road edges, lane dashes, the red bands on walks, mowing stripes).
 */
export function flatSurface() {
  const material = new THREE.MeshLambertMaterial({ depthTest: false, depthWrite: false, vertexColors: true })
  const speckle = grain()
  Object.assign(material, { speckle })
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uWet: shared.wet, uGrain: { value: speckle } })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;varying vec3 vLane;attribute vec3 lane;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld=(modelMatrix*vec4(position,1.)).xyz;vLane=lane;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;varying vec3 vLane;uniform float uWet;uniform sampler2D uGrain;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 p=vWorld.xz;float b=texture2D(uGrain,p*.031).r,d=texture2D(uGrain,p*.37).r,mark=vLane.z;
        vec3 c=diffuseColor.rgb*(.84+.32*d)*(.92+.16*b);
        if(vLane.x>=0.){
          if(mark>.5&&mark<1.5)c=mix(c,vec3(.44,.33,.23),smoothstep(.78,1.,vLane.x+(b-.5)*.2)*.7);
          else if(mark<2.5)c=mix(c,vec3(.78),max(step(abs(vLane.x-.34),.02)*step(fract(vLane.y/9.),.33),step(abs(vLane.x-.93),.02)));
          else if(mark<3.5)c=mix(mix(c,vec3(.3,.15,.13),step(.56,vLane.x)*step(vLane.x,.82)),vec3(.56,.55,.5),step(.93,vLane.x));
        }else if(mark>3.5)c*=.95+.07*step(.5,fract((p.x+p.y)/5.));
        diffuseColor.rgb=c*(1.-.35*uWet);`)
  }
  material.customProgramCacheKey = () => 'land-flat'
  return material
}
