import * as THREE from 'three'
import { NOISE, shared } from './materials'
import type { Point } from './types'

export type Vec = [number, number, number]

/** How a face is finished. The colour comes from the vertex; this picks the pattern drawn over it. */
export const LOOK = {
  plain: 0, stone: 1, paver: 2, hedge: 3, cast: 4, glow: 5, bloom: 6, lawn: 7, slab: 8, tile: 9, sheet: 10, stripe: 11, earth: 12, grid: 13, tuft: 14,
} as const
export type Look = keyof typeof LOOK

export const TAU = Math.PI * 2
/** For water: a still surface, or one with rings spreading from the middle where a fountain falls in. */
export const STILL: Look = 'plain'
export const SPLASHING: Look = 'stone'
const UP: Vec = [0, 1, 0]
const DOWN: Vec = [0, -1, 0]

const calm = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const PATTERNS = /* glsl */ `
  vec2 q=vPlan;vec3 p=vWorld;vec3 c=diffuseColor.rgb;float k=vLook;float hard=1.;vec3 sheen=vec3(0.);
  float fw=fwidth(q.x)+fwidth(q.y);
  float speck=mix(hash21(floor(q*37.)),.5,smoothstep(.25,.9,fw*37.));
  if(k<.5){c*=.95+.1*speck;}
  else if(k<1.5){vec2 s=q/vec2(1.2,.6);s.x+=.5*mod(floor(s.y),2.);float h=tone(s,fw);
    c*=(.9+.2*h)*(.9+.2*speck)*(.92+.16*fbm(p.xz*.3));c*=1.-.3*seam(s,vec2(.008,.016));}
  else if(k<2.5){vec2 s=q/vec2(.24,.12);s.x+=.5*mod(floor(s.y),2.);float h=tone(s,fw*4.);
    c*=(.82+.36*h)*(.93+.14*speck)*(.88+.24*fbm(p.xz*.22));c*=1.-.32*seam(s,vec2(.02,.04));hard=.7;}
  else if(k<3.5){float a=noise2(p.xz*23.+p.y*11.3),b=noise2(vec2(p.x+p.z,p.y)*27.+7.),g=noise2(p.xz*6.+p.y*4.);
    float fine=1.-smoothstep(.015,.09,fw);float leaf=mix(.5,a*b*2.,fine);
    c*=(.62+.5*leaf)*(.86+.28*g);c+=vec3(.03,.035,0.)*smoothstep(.55,.9,b)*fine;c*=(.9+.2*fbm(p.xz*.6))*(.8+.2*max(vUp,0.));hard=.25;
    // Leaves seen from underneath catch the daylight coming up off the ground.
    sheen=vec3(.05,.085,.025)*max(-vUp,0.)*(1.-uNight);}
  else if(k<4.5){c*=(.9+.14*fbm(vec2(q.x*2.6,q.y*.22)))*(.93+.14*speck);
    c*=1.-.16*seam(q/vec2(40.,3.1),vec2(.0002,.004));}
  else if(k<5.5){hard=0.;}
  else if(k<6.5){float a=noise2(p.xz*5.+p.y*3.1),b=noise2(vec2(p.x-p.z,p.y)*9.+3.),d=fbm(p.xz*.9+p.y*.7);
    float fine=1.-smoothstep(.03,.2,fw+fwidth(p.y));
    // Ragged gaps between the clusters, so the dark leaves behind show through and the outline is never a clean curve.
    if(noise2(p.xz*6.5+p.y*4.3)*noise2(vec2(p.z-p.x,p.y)*5.7+9.)*2.<.3*fine)discard;
    vec3 petal=c*(.5+1.*mix(.5,a*b*2.2,fine));petal=mix(petal,vec3(.95,.55,.85),smoothstep(.6,.8,b)*.4*fine);
    c=mix(petal,vec3(.12,.26,.07)*(.6+.8*a),smoothstep(.6,.7,d)*.75);c*=(.78+.44*d)*(.5+.5*smoothstep(-.8,.35,vUp));hard=.2;}
  else if(k<7.5){c*=.76+.3*noise2(p.xz*9.)+.2*fbm(p.xz*.3);hard=.15;}
  else if(k<8.5){vec2 s=q/.9;float h=tone(s,fw);c*=(.93+.14*h)*(.92+.16*speck)*(.92+.16*fbm(p.xz*.25));c*=1.-.26*seam(s,vec2(.012));}
  else if(k<9.5){vec2 s=q/.6;float h=tone(s,fw);c*=(.9+.2*h)*(.96+.08*speck);c*=1.-.34*seam(s,vec2(.014));}
  else if(k<10.5){c*=.84+.16*mix(abs(sin(q.x*10.47)),.64,smoothstep(.05,.2,fw));hard=.6;}
  else if(k<11.5){float a=fwidth(q.x);float band=smoothstep(.5-a,.5+a,abs(fract(q.x)-.5)*2.);c=mix(c,vec3(.022,.02,.018),band)*(.9+.2*speck);}
  else if(k<12.5){c*=.66+.5*noise2(p.xz*6.)+.24*hash21(floor(p.xz*23.));hard=.3;}
  else if(k<13.5){vec2 s=q/3.;float h=tone(s,fw);float j=seam(s,vec2(.075));
    c*=(.94+.12*h)*(.92+.16*speck);c=mix(c,vec3(.17,.17,.165)*(.85+.3*speck),j);}
  else{vec2 l=fract(q)-.5;float d=length(l)*2.,n=noise2(q*4.3)*.6+noise2(q*9.1+5.)*.4;
    // A card cut to a ragged cluster: petals or leaves, depending on its colour.
    if(n*(1.3-d*d)<.36)discard;c*=.62+.8*noise2(q*13.+2.);c=mix(c,c*1.2+.04,step(.6,n))*(1.-.5*uNight);hard=.2;}
  float wet=uWet*hard;c*=1.-.34*wet;
  if(vUp>.8&&hard>.5){vec3 v=normalize(cameraPosition-p);sheen=uSky*wet*.55*(.03+.97*pow(1.-max(v.y,0.),4.5));}
  diffuseColor.rgb=c;`

const HELPERS = /* glsl */ `
  float tone(vec2 s,float fw){return mix(hash21(floor(s)),.5,smoothstep(.15,.6,fw));}
  float seam(vec2 s,vec2 w){vec2 f=abs(fract(s)-.5),a=fwidth(s);vec2 e=smoothstep(.5-w-a,.5-w+a,f);
    return max(e.x,e.y)*(1.-smoothstep(.12,.4,max(a.x,a.y)));}`

/**
 * Lamplight baked into the landmark material instead of real lights: a ring of lamps `z` metres out from x, y
 * and one glow in the middle, `w` strong. Worked out per corner, so it costs nothing per pixel.
 */
export const lit = { value: new THREE.Vector4(0, 0, 0, 0) }
/** The same for one place lit from below: x, y, how far the light reaches, and how strong. */
export const litSpot = { value: new THREE.Vector4(0, 0, 1, 0) }
/** And for something tall floodlit from its foot, so that it does not stand black against the stars: x, y, reach, strength. */
export const litTall = { value: new THREE.Vector4(0, 0, 1, 0) }

/** Warm patches on the ground under lamps, all one draw, gone by day. Each spot is x, z and radius. */
export function lightPools(parent: THREE.Object3D, name: string, spots: [number, number, number][], y = 0.1) {
  const [position, uv] = [[] as number[], [] as number[]]
  for (const [x, z, r] of spots) for (const [u, v] of [[-1, -1], [-1, 1], [1, 1], [-1, -1], [1, 1], [1, -1]]) {
    position.push(x + u * r, y, z + v * r)
    uv.push(u, v)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uNight: shared.night },
    // By day every corner is thrown off the screen, so nothing is filled.
    vertexShader: 'uniform float uNight;varying vec2 vUv;void main(){vUv=uv;gl_Position=uNight>.03?projectionMatrix*modelViewMatrix*vec4(position,1.):vec4(2.,2.,2.,1.);}',
    fragmentShader: `uniform float uNight;varying vec2 vUv;void main(){float a=max(1.-length(vUv),0.);
      gl_FragColor=vec4(vec3(1.,.62,.26)*a*a*uNight*.28,1.);
      #include <colorspace_fragment>
    }`,
  }))
  mesh.name = name
  mesh.matrixAutoUpdate = false
  parent.add(mesh)
  return mesh
}

let solid: THREE.MeshLambertMaterial | null = null
let wet: THREE.MeshLambertMaterial | null = null
/** A world that is starting makes its own, so that the last one can be put away at any time without taking them along. */
export function freshMatter() {
  solid = wet = null
}

/** One material for everything solid on a landmark: stone, paving, hedges, flowers, paint. */
export function matter() {
  if (solid) return solid
  const material = new THREE.MeshLambertMaterial({ vertexColors: true })
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uWet: shared.wet, uNight: shared.night, uSky: shared.sky, uLit: lit, uLitSpot: litSpot, uLitTall: litTall })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float look;attribute vec2 plan;uniform vec4 uLit,uLitSpot,uLitTall;uniform float uNight;varying float vLook,vUp,vLamp;varying vec2 vPlan;varying vec3 vWorld;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
        vWorld=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
        #else
        vWorld=(modelMatrix*vec4(position,1.)).xyz;
        #endif
        vLook=look;vPlan=plan;vUp=normal.y;
        float lr=length(vWorld.xz-uLit.xy),lo=(lr-uLit.z)/4.;
        vec2 ls=(vWorld.xz-uLitSpot.xy)/uLitSpot.z;
        vec2 lt=(vWorld.xz-uLitTall.xy)/uLitTall.z;
        vLamp=((exp(-lo*lo)+.8*exp(-lr*lr/40.))*smoothstep(8.,4.,vWorld.y)*uLit.w+exp(-dot(ls,ls))*uLitSpot.w+exp(-dot(lt,lt))*uLitTall.w*(1.-.5*clamp(vWorld.y/30.,0.,1.)))*uNight;
        #ifdef USE_INSTANCING
        vPlan+=mod(floor(instanceMatrix[3].xz*3.),64.);
        #endif`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vLook,vUp,vLamp;varying vec2 vPlan;varying vec3 vWorld;uniform float uWet,uNight;uniform vec3 uSky;${NOISE}${HELPERS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${PATTERNS}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance+=sheen+diffuseColor.rgb*vec3(1.,.74,.45)*vLamp;if(abs(vLook-5.)<.5)totalEmissiveRadiance+=diffuseColor.rgb*(.12+2.4*uNight);`)
  }
  material.customProgramCacheKey = () => 'landmark-matter'
  material.addEventListener('dispose', () => {
    if (solid === material) solid = null
  })
  return (solid = material)
}

/** Pool water: drifting ripples, sky on the surface at a low angle, the bottom's colour looking straight down. */
export function pond() {
  if (wet) return wet
  const material = new THREE.MeshLambertMaterial({ vertexColors: true })
  const pace = { value: calm() ? 0.25 : 1 }
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uTime: shared.time, uNight: shared.night, uSky: shared.sky, uSun: shared.sun, uRain: shared.rain, uPace: pace })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float look;attribute vec2 plan;varying float vLook;varying vec2 vPlan;varying vec3 vWorld;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld=(modelMatrix*vec4(position,1.)).xyz;vLook=look;vPlan=plan;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vLook;varying vec2 vPlan;varying vec3 vWorld;uniform float uTime,uNight,uRain,uPace;uniform vec3 uSky,uSun;${NOISE}
        // Height of the surface: two layers of drifting ripples, and rings spreading from the middle where a fountain falls in.
        float swell(vec2 q,float t,float k){float r=length(q);
          return noise2(q*1.9+vec2(t*.35,t*.22))+.55*noise2(q*4.3-vec2(t*.3,-t*.41))+k*.45*sin(r*6.5-t*5.5)*exp(-r*.3);}
        float drops(vec2 q,float t){vec2 i=floor(q),f=fract(q)-.5;float h=hash21(i),age=fract(t*.8+h);
          float d=length(f-(vec2(hash21(i+3.),hash21(i+7.))-.5)*.5);return smoothstep(.04,0.,abs(d-age*.42))*(1.-age);}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 q=vPlan;float t=uTime*uPace,e=.06;float h0=swell(q,t,vLook);
        vec3 wn=normalize(vec3((h0-swell(q+vec2(e,0.),t,vLook))*.9,1.,(h0-swell(q+vec2(0.,e),t,vLook))*.9));
        vec3 wv=normalize(cameraPosition-vWorld);float fres=.03+.97*pow(1.-max(dot(wv,wn),0.),4.);
        vec3 c=diffuseColor.rgb;
        // Bright threads of light on the floor of a shallow pool.
        float web=pow(.5+.5*sin((noise2(q*2.3+t*.2)+noise2(q*3.1-t*.17))*9.),5.);
        c=mix(c,c*1.7+.04,web*.5*vLook*(1.-uNight));c*=.82+.3*h0;
        vec3 sheen=uSky*fres*mix(.5,1.15,vLook)+vec3(1.,.92,.75)*pow(max(dot(reflect(-wv,wn),uSun),0.),150.)*2.6*(1.-uNight)+uSky*drops(q*1.8,uTime)*uRain*.6;
        diffuseColor.rgb=c*(1.-.7*fres);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=sheen;')
  }
  material.customProgramCacheKey = () => 'landmark-pond'
  material.addEventListener('dispose', () => {
    if (wet === material) wet = null
  })
  return (wet = material)
}

/** Falling water, as dots thrown out from a ring. All the motion is in the shader. */
export function spray(amount: number, at: Vec, start: number, speed: number, lift: number, fall: number, size: number) {
  const count = Math.round(amount * (lod.light ? 0.4 : 1))
  const seeds = new Float32Array(count * 3).map(() => Math.random())
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(seeds, 3))
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), speed * fall + lift + start + 3)
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uTime: shared.time, uNight: shared.night, uPace: { value: calm() ? 0.3 : 1 } },
    vertexShader: `uniform float uTime,uPace;varying float vFade;void main(){
      float life=${fall.toFixed(2)},t=fract(position.x+uTime*uPace/life)*life,a=position.y*6.2832,v=${speed.toFixed(2)}*(.84+.32*position.z);
      vec3 p=vec3(cos(a)*(${start.toFixed(2)}+v*t),${lift.toFixed(2)}*t-4.9*t*t,sin(a)*(${start.toFixed(2)}+v*t));vFade=.8-.4*t/life;
      vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=${size.toFixed(1)}*(.6+position.z)*300./-m.z;}`,
    fragmentShader: `uniform float uNight;varying float vFade;void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;
      gl_FragColor=vec4(vec3(.9,.96,1.)*(1.-.55*uNight),vFade*(1.-d*1.6));}`,
  }))
  points.position.fromArray(at)
  return points
}

const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: Vec): Vec => {
  const length = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / length, a[1] / length, a[2] / length]
}

/** Set by each landmark before it builds: on a weak device curves are coarser and the trimmings are left out. */
export const lod = { light: false }
/** True when the world is being built for a weak device. `asked` wins when the caller knows. */
export const isLight = (asked?: boolean) => (lod.light = asked ?? shared.nearTrees.value < 60)

/** Arc steps fine enough to look round at this radius. */
const arcSteps = (radius: number, span: number) =>
  Math.max(2, Math.ceil((Math.abs(span) / TAU) * (lod.light ? Math.min(40, 12 + radius) : Math.min(128, 24 + radius * 3.2))))

/** Collects faces in world space and turns them into one mesh: one draw call however many shapes went in. */
export class Mould {
  private position: number[] = []
  private normal: number[] = []
  private colour: number[] = []
  private plan: number[] = []
  private look: number[] = []
  private tint = new THREE.Color()
  private kind = 0

  get triangles() {
    return this.position.length / 9
  }

  private use(colour: THREE.ColorRepresentation, look: Look) {
    this.tint.set(colour)
    this.kind = LOOK[look]
  }

  private point(p: Vec, n: Vec, u: number, v: number) {
    this.position.push(p[0], p[1], p[2])
    this.normal.push(n[0], n[1], n[2])
    this.colour.push(this.tint.r, this.tint.g, this.tint.b)
    this.plan.push(u, v)
    this.look.push(this.kind)
  }

  /** A four-sided face, corners anticlockwise seen from outside, with its own normals and pattern coordinates (metres). */
  private face(corners: Vec[], normals: Vec[], plans: Point[]) {
    for (const i of [0, 1, 2, 0, 2, 3]) this.point(corners[i], normals[i], plans[i][0], plans[i][1])
  }

  /** A flat face. The pattern runs from `a` to `b` and from `a` to `d`. */
  quad(a: Vec, b: Vec, c: Vec, d: Vec, colour: THREE.ColorRepresentation, look: Look, u0 = 0, v0 = 0) {
    this.use(colour, look)
    const n = unit(cross(sub(b, a), sub(d, a)))
    const [u, v] = [Math.hypot(...sub(b, a)), Math.hypot(...sub(d, a))]
    this.face([a, b, c, d], [n, n, n, n], [[u0, v0], [u0 + u, v0], [u0 + u, v0 + v], [u0, v0 + v]])
  }

  /** A flat face given in any order, turned to face the way `towards` points. */
  sheet(a: Vec, b: Vec, c: Vec, d: Vec, towards: Vec, colour: THREE.ColorRepresentation, look: Look) {
    const n = cross(sub(b, a), sub(d, a))
    if (n[0] * towards[0] + n[1] * towards[1] + n[2] * towards[2] < 0) this.quad(a, d, c, b, colour, look)
    else this.quad(a, b, c, d, colour, look)
  }

  /** Any three.js geometry, baked in place. Patterns are laid flat on level faces and upright on walls. */
  add(source: THREE.BufferGeometry, colour: THREE.ColorRepresentation, look: Look, matrix?: THREE.Matrix4) {
    this.use(colour, look)
    const geometry = source.index ? source.toNonIndexed() : source
    if (matrix) geometry.applyMatrix4(matrix)
    const p = geometry.getAttribute('position')
    const n = geometry.getAttribute('normal')
    for (let i = 0; i < p.count; i++) {
      const [x, y, z, nx, ny, nz] = [p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)]
      const flat = Math.hypot(nx, nz)
      const level = Math.abs(ny) > 0.7 || flat < 0.001
      this.point([x, y, z], [nx, ny, nz], level ? x : (x * nz - z * nx) / flat, level ? z : y)
    }
    if (geometry !== source) geometry.dispose()
    source.dispose()
  }

  /** `y` is the underside; `w` runs along local x and `d` along local z before the turn. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, colour: THREE.ColorRepresentation, look: Look = 'plain', yaw = 0) {
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)]
    const at = (a: number, b: number, up: number): Vec => [x + (a * cos + b * sin) / 2, y + up, z + (-a * sin + b * cos) / 2]
    const [p, q, r, s] = [[-w, -d], [w, -d], [w, d], [-w, d]]
    this.quad(at(s[0], s[1], h), at(r[0], r[1], h), at(q[0], q[1], h), at(p[0], p[1], h), colour, look)
    const sides = [[s, r], [r, q], [q, p], [p, s]]
    for (const [a, b] of sides) this.quad(at(a[0], a[1], 0), at(b[0], b[1], 0), at(b[0], b[1], h), at(a[0], a[1], h), colour, look)
  }

  /** A straight square bar between two points. */
  bar(from: Vec, to: Vec, thickness: number, colour: THREE.ColorRepresentation, look: Look = 'plain', depth = thickness) {
    const a = new THREE.Vector3(...from)
    const b = new THREE.Vector3(...to)
    const matrix = new THREE.Matrix4().compose(
      a.clone().add(b).multiplyScalar(0.5),
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()),
      new THREE.Vector3(1, 1, 1))
    this.add(new THREE.BoxGeometry(thickness, a.distanceTo(b), depth), colour, look, matrix)
  }

  /** A round bar between two points, optionally tapering. */
  tube(from: Vec, to: Vec, radius: number, colour: THREE.ColorRepresentation, look: Look = 'plain', sides = 8, taper = 1) {
    const a = new THREE.Vector3(...from)
    const b = new THREE.Vector3(...to)
    const matrix = new THREE.Matrix4().compose(
      a.clone().add(b).multiplyScalar(0.5),
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()),
      new THREE.Vector3(1, 1, 1))
    this.add(new THREE.CylinderGeometry(radius * taper, radius, a.distanceTo(b), sides, 1), colour, look, matrix)
  }

  ball(x: number, y: number, z: number, radius: number, colour: THREE.ColorRepresentation, look: Look = 'plain', squash = 1, detail = 1) {
    this.add(new THREE.IcosahedronGeometry(1, detail), colour, look, new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(radius, radius * squash, radius)))
  }

  /** A lumpy mass, for flowers and shrubs: a rough ball stretched to `rx`, `ry`, `rz`. */
  blob(x: number, y: number, z: number, rx: number, ry: number, rz: number, colour: THREE.ColorRepresentation, look: Look, seed: number, soft = false) {
    const geometry = new THREE.IcosahedronGeometry(1, lod.light ? 0 : 1)
    const [least, swing, own] = soft ? [0.92, 0.16, 0.1] : [0.78, 0.44, 0.5]
    const p = geometry.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const [px, py, pz] = [p.getX(i), p.getY(i), p.getZ(i)]
      const bump = least + swing * ((Math.sin(px * 12.9 + py * 78.2 + pz * 37.7 + seed) * 43758.5453) % 1 + 1) % 1
      p.setXYZ(i, px * bump, py * bump, pz * bump)
    }
    geometry.computeVertexNormals()
    const n = geometry.getAttribute('normal')
    for (let i = 0; i < p.count; i++) n.setXYZ(i, n.getX(i) * own + p.getX(i) * (1 - own), n.getY(i) * own + p.getY(i) * (1 - own), n.getZ(i) * own + p.getZ(i) * (1 - own))
    this.add(geometry, colour, look, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, seed, 0)), new THREE.Vector3(rx, ry, rz)))
  }

  /** A small cluster of petals or leaves: three crossed cards with ragged edges, all lit as if they faced `out`. */
  tuft(x: number, y: number, z: number, size: number, colour: THREE.ColorRepresentation, seed: number, out: Vec = UP) {
    this.use(colour, 'tuft')
    const half = size / 2
    const cell = Math.floor(seed * 7.3) % 40
    for (let card = 0; card < 3; card++) {
      const angle = seed + card * 1.07
      const [ax, az] = [Math.cos(angle) * half, Math.sin(angle) * half]
      // Two leaning cards and one lying nearly flat, so the cluster shows from above and from the side.
      const [ux, uy, uz] = card < 2 ? [-az * 0.7, half * 0.7, ax * 0.7] : [-az, half * 0.15, ax]
      const corners: Vec[] = [[x - ax - ux, y - uy, z - az - uz], [x + ax - ux, y - uy, z + az - uz], [x + ax + ux, y + uy, z + az + uz], [x - ax + ux, y + uy, z - az + uz]]
      const plans: Point[] = [[cell + card * 40, 0], [cell + card * 40 + 1, 0], [cell + card * 40 + 1, 1], [cell + card * 40, 1]]
      this.face(corners, [out, out, out, out], plans)
      this.face([corners[0], corners[3], corners[2], corners[1]], [out, out, out, out], [plans[0], plans[3], plans[2], plans[1]])
    }
  }

  /** A shape turned on a lathe: `profile` is radius and height, bottom to top. */
  lathe(profile: Point[], x: number, y: number, z: number, colour: THREE.ColorRepresentation, look: Look = 'plain', sides = 32) {
    this.add(new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), sides), colour, look, new THREE.Matrix4().makeTranslation(x, y, z))
  }

  /** A level band of a circle, facing up. The pattern follows the curve. `drop` lowers the outer edge; `under` makes it a ceiling. */
  ring(cx: number, cz: number, inner: number, outer: number, y: number, colour: THREE.ColorRepresentation, look: Look, from = 0, to = TAU, drop = 0, under = false) {
    this.use(colour, look)
    const steps = arcSteps(outer, to - from)
    const mid = (inner + outer) / 2
    for (let i = 0; i < steps; i++) {
      const [a, b] = [from + ((to - from) * i) / steps, from + ((to - from) * (i + 1)) / steps]
      const at = (angle: number, r: number): Vec => [cx + Math.cos(angle) * r, r === outer ? y - drop : y, cz + Math.sin(angle) * r]
      if (under) this.face([at(a, inner), at(a, outer), at(b, outer), at(b, inner)], [DOWN, DOWN, DOWN, DOWN], [[a * mid, inner], [a * mid, outer], [b * mid, outer], [b * mid, inner]])
      else this.face([at(a, inner), at(b, inner), at(b, outer), at(a, outer)], [UP, UP, UP, UP], [[a * mid, inner], [b * mid, inner], [b * mid, outer], [a * mid, outer]])
    }
  }

  /** An upright curved wall. `facing` is 1 to look outwards, -1 to look in at the centre. */
  wall(cx: number, cz: number, radius: number, y0: number, y1: number, colour: THREE.ColorRepresentation, look: Look, from = 0, to = TAU, facing = 1) {
    this.use(colour, look)
    const steps = arcSteps(radius, to - from)
    for (let i = 0; i < steps; i++) {
      let [a, b] = [from + ((to - from) * i) / steps, from + ((to - from) * (i + 1)) / steps]
      if (facing > 0) [a, b] = [b, a]
      const at = (angle: number, y: number): Vec => [cx + Math.cos(angle) * radius, y, cz + Math.sin(angle) * radius]
      const out = (angle: number): Vec => [Math.cos(angle) * facing, 0, Math.sin(angle) * facing]
      this.face([at(a, y0), at(b, y0), at(b, y1), at(a, y1)], [out(a), out(b), out(b), out(a)], [[a * radius, y0], [b * radius, y0], [b * radius, y1], [a * radius, y1]])
    }
  }

  /** A solid curved block: top, both faces and, for part of a circle, its two ends. */
  arc(cx: number, cz: number, inner: number, outer: number, y0: number, y1: number, colour: THREE.ColorRepresentation, look: Look, from = 0, to = TAU) {
    this.ring(cx, cz, inner, outer, y1, colour, look, from, to)
    this.wall(cx, cz, outer, y0, y1, colour, look, from, to, 1)
    this.wall(cx, cz, inner, y0, y1, colour, look, from, to, -1)
    if (Math.abs(to - from) > TAU - 0.001) return
    const end = (angle: number, flip: boolean) => {
      const at = (r: number, y: number): Vec => [cx + Math.cos(angle) * r, y, cz + Math.sin(angle) * r]
      const [a, b] = flip ? [inner, outer] : [outer, inner]
      this.quad(at(a, y0), at(b, y0), at(b, y1), at(a, y1), colour, look)
    }
    end(from, false)
    end(to, true)
  }

  /** A level face of any outline, facing up. */
  flat(outline: Point[], y: number, colour: THREE.ColorRepresentation, look: Look, turn = 0) {
    this.use(colour, look)
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
    const points = outline.map(([x, z]) => new THREE.Vector2(x, z))
    for (const triangle of THREE.ShapeUtils.triangulateShape(points, [])) {
      const [a, b, c] = triangle.map(i => outline[i])
      const up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0
      for (const [x, z] of up ? [a, b, c] : [a, c, b]) this.point([x, y, z], UP, x * cos + z * sin, z * cos - x * sin)
    }
  }

  /** An outline pulled up into a block with a lid. */
  prism(outline: Point[], y0: number, y1: number, colour: THREE.ColorRepresentation, look: Look, lid: [THREE.ColorRepresentation, Look] = [colour, look]) {
    this.flat(outline, y1, lid[0], lid[1])
    let area = 0
    outline.forEach(([x, z], i) => {
      const [nx, nz] = outline[(i + 1) % outline.length]
      area += x * nz - nx * z
    })
    let walked = 0
    outline.forEach((a, i) => {
      const b = outline[(i + 1) % outline.length]
      const [from, to] = area > 0 ? [b, a] : [a, b]
      this.quad([from[0], y0, from[1]], [to[0], y0, to[1]], [to[0], y1, to[1]], [from[0], y1, from[1]], colour, look, walked, y0)
      walked += Math.hypot(b[0] - a[0], b[1] - a[1])
    })
  }

  /**
   * A cross-section dragged along a line: hedges, kerbs, rails. `section` is sideways offset and height, left to right over the top.
   * `round` blends the light across the section so it reads as one curved surface.
   */
  strip(line: Vec[], section: Point[], colour: THREE.ColorRepresentation, look: Look, round = true, closed = false) {
    this.use(colour, look)
    const count = line.length
    const sides: Point[] = line.map((_, i) => {
      const before = line[closed ? (i - 1 + count) % count : Math.max(0, i - 1)]
      const after = line[closed ? (i + 1) % count : Math.min(count - 1, i + 1)]
      const here = line[i]
      const turn = (a: Vec, b: Vec): Point => {
        const length = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1
        return [-(b[2] - a[2]) / length, (b[0] - a[0]) / length]
      }
      const [m, n] = [before === here ? turn(here, after) : turn(before, here), after === here ? turn(before, here) : turn(here, after)]
      const [sx, sz] = [m[0] + n[0], m[1] + n[1]]
      const length = Math.hypot(sx, sz) || 1
      const mitre = Math.min(2.2, 1 / Math.max(0.3, (sx * m[0] + sz * m[1]) / length))
      return [(sx / length) * mitre, (sz / length) * mitre]
    })
    // Normals in the plane of the section: sideways and up.
    const lean: Point[] = section.map((_, k) => {
      const edge = (a: Point, b: Point): Point => {
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
        return [(b[1] - a[1]) / length, -(b[0] - a[0]) / length]
      }
      const before = k > 0 ? edge(section[k - 1], section[k]) : edge(section[0], section[1])
      const after = k < section.length - 1 ? edge(section[k], section[k + 1]) : before
      const length = Math.hypot(before[0] + after[0], before[1] + after[1]) || 1
      return [-(before[0] + after[0]) / length, -(before[1] + after[1]) / length]
    })
    const across = [0]
    for (let k = 1; k < section.length; k++) across.push(across[k - 1] + Math.hypot(section[k][0] - section[k - 1][0], section[k][1] - section[k - 1][1]))
    const at = (i: number, k: number): Vec => [line[i][0] + sides[i][0] * section[k][0], line[i][1] + section[k][1], line[i][2] + sides[i][1] * section[k][0]]
    const out = (i: number, n: Point): Vec => unit([sides[i][0] * n[0], n[1], sides[i][1] * n[0]])
    let walked = 0
    for (let i = 0; i < (closed ? count : count - 1); i++) {
      const j = (i + 1) % count
      const length = Math.hypot(line[j][0] - line[i][0], line[j][2] - line[i][2])
      for (let k = 0; k < section.length - 1; k++) {
        const corners = [at(i, k), at(i, k + 1), at(j, k + 1), at(j, k)]
        const plans: Point[] = [[walked, across[k]], [walked, across[k + 1]], [walked + length, across[k + 1]], [walked + length, across[k]]]
        if (round) this.face(corners, [out(i, lean[k]), out(i, lean[k + 1]), out(j, lean[k + 1]), out(j, lean[k])], plans)
        else {
          const n = unit(cross(sub(corners[1], corners[0]), sub(corners[3], corners[0])))
          this.face(corners, [n, n, n, n], plans)
        }
      }
      walked += length
    }
    if (closed) return
    // Close the two ends with a fan.
    for (const [i, flip] of [[0, false], [count - 1, true]] as const) {
      const middle: Vec = [line[i][0], line[i][1] + section.reduce((sum, s) => sum + s[1], 0) / section.length, line[i][2]]
      const other = line[i === 0 ? 1 : count - 2]
      const n = unit([line[i][0] - other[0], 0, line[i][2] - other[2]])
      for (let k = 0; k < section.length - 1; k++) {
        const [a, b] = flip ? [at(i, k), at(i, k + 1)] : [at(i, k + 1), at(i, k)]
        this.point(middle, n, 0, 0)
        this.point(a, n, 0.3, 0)
        this.point(b, n, 0, 0.3)
      }
    }
  }

  /** Everything collected so far as one geometry, leaving the mould empty. */
  geometry() {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colour, 3))
    geometry.setAttribute('plan', new THREE.Float32BufferAttribute(this.plan, 2))
    geometry.setAttribute('look', new THREE.Float32BufferAttribute(this.look, 1))
    geometry.computeBoundingSphere()
    this.position = []
    this.normal = []
    this.colour = []
    this.plan = []
    this.look = []
    return geometry
  }

  build(parent: THREE.Object3D, name: string, shadow = true, material: THREE.Material = matter()) {
    const mesh = new THREE.Mesh(this.geometry(), material)
    mesh.name = name
    mesh.castShadow = shadow && !lod.light
    mesh.receiveShadow = true
    mesh.matrixAutoUpdate = false
    parent.add(mesh)
    return mesh
  }
}

/** Many clusters drawn as one instanced mesh: the same look as `Mould.tuft`, and far quicker to make by the thousand. */
export class Tufts {
  private list: { at: Vec; size: number; colour: THREE.ColorRepresentation; seed: number }[] = []

  add(x: number, y: number, z: number, size: number, colour: THREE.ColorRepresentation, seed: number) {
    this.list.push({ at: [x, y, z], size, colour, seed })
  }

  build(parent: THREE.Object3D, name: string) {
    const one = new Mould()
    one.tuft(0, 0, 0, 1, '#ffffff', 0.4)
    const mesh = new THREE.InstancedMesh(one.geometry(), matter(), this.list.length)
    const [matrix, turn, at, size, shade, up] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Color(), new THREE.Vector3(0, 1, 0)]
    this.list.forEach((tuft, i) => {
      mesh.setMatrixAt(i, matrix.compose(at.fromArray(tuft.at), turn.setFromAxisAngle(up, tuft.seed), size.setScalar(tuft.size)))
      mesh.setColorAt(i, shade.set(tuft.colour))
    })
    mesh.computeBoundingSphere()
    mesh.name = name
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.matrixAutoUpdate = false
    parent.add(mesh)
    this.list = []
    return mesh
  }
}

/** A clipped hedge section, flat on top with the corners just taken off, `width` across and `height` tall, standing on y = 0 of the line it follows. */
export const hedgeSection = (width: number, height: number): Point[] => {
  const [w, h] = [width / 2, height]
  return [[-w * 0.94, 0], [-w, h * 0.86], [-w * 0.86, h], [w * 0.86, h], [w, h * 0.86], [w * 0.94, 0]]
}

/** A square-edged section: kerbs, copings, low walls. */
export const blockSection = (width: number, height: number): Point[] => [[-width / 2, 0], [-width / 2, height], [width / 2, height], [width / 2, 0]]

/** Points along part of a circle, at ground level unless `y` says otherwise. */
export function arcLine(cx: number, cz: number, radius: number, from: number, to: number, y = 0): Vec[] {
  const steps = arcSteps(radius, to - from)
  return Array.from({ length: steps + 1 }, (_, i): Vec => {
    const angle = from + ((to - from) * i) / steps
    return [cx + Math.cos(angle) * radius, y, cz + Math.sin(angle) * radius]
  })
}

/** The footprint of a curved band, for marking it solid on the ground. */
export function arcRing(cx: number, cz: number, inner: number, outer: number, from: number, to: number): Point[] {
  const flat = (line: Vec[]) => line.map(([x, , z]): Point => [x, z])
  return [...flat(arcLine(cx, cz, outer, from, to)), ...flat(arcLine(cx, cz, inner, to, from))]
}
