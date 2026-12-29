import * as THREE from 'three'
import { random } from './geo'
import { AISLE, COURT, DIM, EAST_LIGHTS, EYE_ON_PLAN, GLASS, HALL, HALL_LIGHTS, LOW, RACKS } from './interior-library-plan'
import { shared } from './materials'
import type { Air } from './stage'

/**
 * The bright side of the library: what grows outside the barred glass, the light it lets in, and what the glass shows
 * after dark. No lamp is added for any of it. The trees are painted once and seen in layers behind the pane, so they
 * shift as you walk; the daylight is a few lines added to the room's own materials.
 */

/** The hall's lights as an even grid, near enough for a reflection or a glow: a corner of it, and its spacing. */
const LIGHTS = { x: -58.1, z: HALL_LIGHTS.rows[0], dx: 2.3, dz: 3.65 }
/** The same for the hanging tubes over the aisle of the stacks. */
export const TUBES = { x: RACKS.from + RACKS.pitch / 2, dx: RACKS.pitch * 2, y: 2.95, z: (AISLE.z0 + AISLE.z1) / 2 }
/** A painted strip of garden: this many metres to a repeat, and this tall. */
const STRIP = { wide: 10, tall: 5 }
/** A number as the shader reads it, in brackets so that taking away a negative one is still a sum. */
const f = (value: number) => `(${value.toFixed(3)})`

export type Brightness = { day: THREE.IUniform<THREE.Color>; lamp: THREE.IUniform<number> }
export const createBrightness = (): Brightness => ({ day: { value: new THREE.Color() }, lamp: { value: 1 } })

const NOON = new THREE.Color('#fff8e8')
const LATE = new THREE.Color('#ffc284')
const GREY = new THREE.Color('#e3ebf0')

/** Sets the colour and strength of daylight at the glass: white at noon, warm late in the day, grey under cloud, nothing at night. */
export function setBrightness({ day, lamp }: Brightness, air: Air, light: { lamps: number; gain: number }) {
  const low = Math.max(THREE.MathUtils.smoothstep(air.hour, 15.2, 17.8), 1 - THREE.MathUtils.smoothstep(air.hour, 6.2, 8))
  const strength = (1 - air.night) ** 1.5 * (1 - 0.45 * air.cloud) * (1 - 0.35 * air.rain)
  day.value.copy(NOON).lerp(LATE, low * (1 - 0.7 * air.cloud)).lerp(GREY, Math.min(1, air.cloud * 0.8 + air.rain * 0.5)).multiplyScalar(strength * light.gain)
  lamp.value = light.lamps * light.gain
}

const SHAPES = /* glsl */ `
  // How much of a soft-edged stretch from a to b a point is in.
  float span(float a,float b,float soft,float at){return smoothstep(a-soft,a+soft,at)*smoothstep(b+soft,b-soft,at);}
  float every(float at,float step){return abs(mod(at+step*.5,step)-step*.5);}
  float fittings(vec2 at,float soft){
    if(at.x>${f(GLASS.x1)})return smoothstep(.7+soft,.7-soft,every(at.x-${f(EAST_LIGHTS.x)},${f(EAST_LIGHTS.dx)}))*smoothstep(.14+soft,.14-soft,every(at.y-${f(EAST_LIGHTS.z)},${f(EAST_LIGHTS.dz)}));
    return smoothstep(.14+soft,.14-soft,every(at.x-${f(LIGHTS.x)},${f(LIGHTS.dx)}))*smoothstep(.7+soft,.7-soft,every(at.y-${f(LIGHTS.z)},${f(LIGHTS.dz)}));
  }
  // How brightly the ceiling glows beside its lights: full at a tube that works, fading between them and along the dead row.
  float glow(vec2 at){
    vec2 off=at.x>${f(GLASS.x1)}
      ?vec2(every(at.y-${f(EAST_LIGHTS.z)},${f(EAST_LIGHTS.dz)}),every(at.x-${f(EAST_LIGHTS.x)},${f(EAST_LIGHTS.dx)}))
      :vec2(every(at.x-${f(LIGHTS.x)},${f(LIGHTS.dx)}),${HALL_LIGHTS.rows.filter((_, row) => row !== HALL_LIGHTS.out).map(z => `abs(at.y-${f(z)})`).reduce((all, each) => `min(${all},${each})`)});
    off=max(off-vec2(.14,.7),0.);
    return 1./(1.+.75*dot(off,off));
  }`

/**
 * Lets daylight from the glass fall across whatever is made of this material: brightest beside it, fading into the room.
 * It works in the plan's own measures, which the parts of the room are built in.
 * `polished` adds what a floor gives back: the glass seen low across the hall, and the tubes in the glossy floor of the stacks.
 */
export function daylit(material: THREE.MeshLambertMaterial, bright: Brightness, polished = false) {
  material.onBeforeCompile = shader => {
    shader.uniforms.uDay = bright.day
    shader.uniforms.uLamp = bright.lamp
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoom;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 standing=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          standing=instanceMatrix*standing;
        #endif
        vRoom=standing.xyz;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRoom;uniform vec3 uDay;uniform float uLamp;${SHAPES}
        // What reaches a point from the nearest bit of glass: least from the side, and falling off with distance.
        float fall(vec2 away,vec2 through,vec3 n){
          float d=max(length(away),.05);
          return (.36+.26*n.y+.6*max(0.,dot(n.xz,away)/d))*smoothstep(0.,.8,dot(away,through)/d)/(1.+.1*d*d);
        }`)
      .replace('#include <opaque_fragment>', `
        vec3 p=vRoom,n=inverseTransformDirection(normal,viewMatrix)*vec3(-1.,1.,-1.);
        float sun=0.;
        if(p.z<${f(HALL.z1 + 0.1)}){
          if(p.z>${f(GLASS.z - 0.05)})sun+=fall(vec2(clamp(p.x,${f(GLASS.x0)},${f(GLASS.x1)})-p.x,${f(GLASS.z)}-p.z),vec2(0.,-1.),n);
          if(p.x>${f(GLASS.x1 - 0.05)})sun+=fall(vec2(${f(GLASS.x1)}-p.x,clamp(p.z,${f(GLASS.turn)},${f(GLASS.z)})-p.z),vec2(-1.,0.),n);
          if(p.x>${f(COURT.x - 0.05)})sun+=.6*fall(vec2(${f(COURT.x)}-p.x,clamp(p.z,${f(COURT.z)},${f(COURT.south)})-p.z),vec2(-1.,0.),n);
          else sun+=.6*fall(vec2(0.,${f(COURT.z)}-p.z),vec2(0.,1.),n);
          // Nobody has put the light on in here, and little of the day gets round the corner.
          if(p.x>${f(HALL.x1 + 0.1)}&&p.x<${f(DIM.x1 + 0.1)}&&p.z>${f(DIM.z0 - 0.1)})sun*=.2;
        }
        outgoingLight+=diffuseColor.rgb*uDay*sun*.8;
        // The lamps' own light, as it washes the ceiling round each tube and the tops of the walls, and leaves the rest dimmer.
        if(n.y<-.5&&p.y>${f(LOW - 0.05)}&&p.z<${f(HALL.z1)}&&!(p.x>${f(HALL.x1 + 0.1)}&&p.x<${f(DIM.x1 + 0.1)}&&p.z>${f(DIM.z0 - 0.1)}))outgoingLight*=.76+.5*glow(p.xz);
        else if(abs(n.y)<.5&&p.z<${f(HALL.z1 + 0.05)})outgoingLight*=.84+.42*glow(p.xz+n.xz*.5)*smoothstep(.3,2.7,p.y);
        ${polished ? `
        vec3 look=normalize(p-${EYE_ON_PLAN}),back=vec3(look.x,max(.02,-look.y),look.z);
        float graze=.02+.6*pow(1.-back.y,3.);
        if(p.z>${f(HALL.z1)}){
          float t=(${f(TUBES.y)}-p.y)/back.y;vec2 q=p.xz+back.xz*t;float soft=.03+.012*t;
          outgoingLight+=vec3(.95,1.,.97)*uLamp*graze*.9*smoothstep(.05+soft,0.,every(q.x-${f(TUBES.x)},${f(TUBES.dx)}))*span(${f(TUBES.z - 0.6)},${f(TUBES.z + 0.6)},soft,q.y);
        }else{
          float t=(3.1-p.y)/back.y;vec2 q=p.xz+back.xz*t;float soft=.16+.05*t;
          outgoingLight+=diffuseColor.rgb*uLamp*graze*.3*fittings(q,soft)*step(t,9.);
          if(back.z<-.02){
            t=(${f(GLASS.z)}-p.z)/back.z;soft=.1+.07*t;
            outgoingLight+=diffuseColor.rgb*uDay*graze*1.3*span(${f(GLASS.x0)},${f(GLASS.x1)},soft,p.x+back.x*t)*span(${f(GLASS.rails[0])},${f(GLASS.rails[3])},soft,p.y+back.y*t);
          }
        }` : ''}
        #include <opaque_fragment>`)
  }
  material.customProgramCacheKey = () => `library-day-${polished}`
  return material
}

const PALM = ['#4f7a26', '#6f9a2e', '#93b63c', '#b9cf54', '#3d6425', '#7fa334']
/** What the sun shines through. */
const LEAF = ['#7f9c36', '#a4bb4a', '#c2d063', '#658630', '#d3dc82']
const BAMBOO = ['#5f8a30', '#86a83c', '#a9bf55', '#4a7229', '#c3cf74']

/** Two strips of garden with nothing behind them: palms and thin trees above, bamboo below. Pauses between plants. */
function* gardenArt(light: boolean): Generator<undefined, THREE.CanvasTexture> {
  const [W, H] = [1024, 512]
  const element = document.createElement('canvas')
  element.width = element.height = light ? W / 2 : W
  const c = element.getContext('2d')!
  c.scale(element.width / W, element.width / W)
  c.lineCap = 'round'
  /** Draws a plant at `x`, and again a strip's length away if it hangs over an end, so that the ends meet. */
  const plant = (top: number, seed: number, x: number, spread: number, draw: (next: () => number, x: number) => void) => {
    c.save()
    c.beginPath()
    c.rect(0, top, W, H)
    c.clip()
    for (const at of [x - W, x, x + W]) {
      if (at + spread < 0 || at - spread > W) continue
      c.save()
      c.translate(0, top)
      draw(random(seed), at)
      c.restore()
    }
    c.restore()
  }
  const stroke = (tint: string, wide: number, x0: number, y0: number, x1: number, y1: number, bend = 0) => {
    c.strokeStyle = tint
    c.lineWidth = wide
    c.beginPath()
    c.moveTo(x0, y0)
    c.quadraticCurveTo((x0 + x1) / 2 + bend, (y0 + y1) / 2 - Math.abs(bend) * 0.5, x1, y1)
    c.stroke()
  }
  const pick = (list: string[], next: () => number) => list[Math.floor(next() * list.length)]
  /** A narrow leaf: wide a third of the way along, and pointed. */
  const blade = (tint: string, x: number, y: number, aim: number, long: number, wide: number) => {
    const [dx, dy] = [Math.cos(aim), Math.sin(aim)]
    const [mx, my] = [x + dx * long * 0.35, y + dy * long * 0.35]
    // The tip gives in to its own weight.
    const [tx, ty] = [x + dx * long, y + dy * long + long * 0.16]
    c.fillStyle = tint
    c.beginPath()
    c.moveTo(x, y)
    c.quadraticCurveTo(mx - dy * wide, my + dx * wide, tx, ty)
    c.quadraticCurveTo(mx + dy * wide, my - dx * wide, x, y)
    c.fill()
  }
  /** A palm frond: a stem that arches over, with leaflets hanging off both sides. */
  const frond = (x: number, y: number, aim: number, long: number, next: () => number) => {
    const [ex, ey] = [x + Math.cos(aim) * long, y + Math.sin(aim) * long + long * 0.42]
    const [bx, by] = [x + Math.cos(aim) * long * 0.62, y + Math.sin(aim) * long * 0.86]
    stroke('#7c8a3a', 2.6, x, y, x + (bx - x) * 0.5, y + (by - y) * 0.6)
    const tint = pick(PALM, next)
    const pairs = 19
    for (let i = 2; i <= pairs; i++) {
      const t = i / pairs
      const [px, py] = [(1 - t) ** 2 * x + 2 * t * (1 - t) * bx + t * t * ex, (1 - t) ** 2 * y + 2 * t * (1 - t) * by + t * t * ey]
      const along = Math.atan2((1 - t) * (by - y) + t * (ey - by), (1 - t) * (bx - x) + t * (ex - bx))
      const size = long * 0.42 * Math.sin(Math.PI * (0.14 + 0.8 * t)) * (0.85 + next() * 0.3)
      for (const side of [-1, 1]) blade(next() < 0.35 ? pick(PALM, next) : tint, px, py, along + side * (0.95 - 0.45 * t), size, 3.4)
    }
  }
  const palm = (i: number) => {
    const at = ((i + 0.35 * random(40 + i)()) / 9) * W
    plant(0, 140 + i, at, 210, (next, x) => {
      const crown = H * (0.2 + next() * 0.36)
      const lean = (next() - 0.5) * 50
      stroke(['#9d917b', '#867a66'][i % 2], 8 + next() * 8, x, H, x + lean, crown, lean * 0.3)
      const fronds = 10
      for (let k = 0; k < fronds; k++) frond(x + lean, crown, -Math.PI * (-0.04 + 1.08 * ((k * 3) % fronds) / (fronds - 1)) + (next() - 0.5) * 0.2, 105 + next() * 60, next)
    })
  }
  /** A thin tree: a pale trunk that forks, and loose leaves the sun comes through. */
  const tree = (i: number) => plant(0, 170 + i, ((i + 0.5) / 9) * W, 190, (next, x) => {
    const crown = H * (0.3 + next() * 0.2)
    const lean = (next() - 0.5) * 50
    stroke('#a3977f', 7 + next() * 4, x, H, x + lean, crown, lean * 0.3)
    for (let k = 0; k < 8; k++) {
      const [bx, by] = [x + lean + (next() - 0.5) * 230, crown - 60 + (next() - 0.5) * 190]
      stroke('#93876f', 2.4, x + lean * (0.7 + k * 0.04), crown + k * 12, bx, by, 14)
      for (let leaf = 0; leaf < 34; leaf++) blade(pick(LEAF, next), bx + (next() - 0.5) * 92, by + (next() - 0.5) * 66, next() * Math.PI * 2, 13 + next() * 11, 5)
    }
  })
  for (const [i, make] of [palm, tree, palm, tree, tree, palm, tree, palm, tree].entries()) {
    make(i)
    yield
  }
  // Low growth along the foot of the strip.
  for (let i = 0; i < 13; i++) {
    plant(0, 90 + i, ((i + 0.5) / 13) * W, 120, (next, x) => {
      const foot = H - 4 - next() * 26
      for (let k = 0; k < 5; k++) frond(x + (next() - 0.5) * 30, foot, -Math.PI * (0.16 + 0.17 * k), 60 + next() * 46, next)
    })
    if (i % 4 === 3) yield
  }
  for (let i = 0; i < 26; i++) {
    plant(H, 200 + i, ((i + 0.6 * random(200 + i)()) / 26) * W, 150, (next, x) => {
      const lean = (next() - 0.5) * 120
      stroke(['#8f9c4d', '#a9ad62', '#74863e'][i % 3], 5 + next() * 4, x, H, x + lean, -20, lean * 0.15)
      for (let node = 1; node < 9; node++) stroke('#5f6b35', 2, x + lean * (node / 9) - 4, H - node * 58, x + lean * (node / 9) + 4, H - node * 58)
      for (let leaf = 0; leaf < 46; leaf++) {
        const up = 0.2 + next() * 0.8
        blade(pick(BAMBOO, next), x + lean * up + (next() - 0.5) * 90, H * (1 - up) + next() * 20, Math.PI * (0.2 + next() * 0.6), 24 + next() * 18, 4)
      }
    })
    if (i % 6 === 5) yield
  }
  const map = new THREE.CanvasTexture(element)
  // Premultiplied, and turned to light by hand in the shader, so that leaf edges stay green instead of going dark.
  map.premultiplyAlpha = true
  map.colorSpace = THREE.NoColorSpace
  map.wrapS = THREE.RepeatWrapping
  map.anisotropy = light ? 1 : 4
  return map
}

/** One mesh for every pane with a garden behind it. */
export function* createGarden(light: boolean, bright: Brightness): Generator<undefined, { mesh: THREE.Mesh; dispose: () => void }> {
  const leaves = yield* gardenArt(light)

  const [sill, middle, upper, top] = GLASS.rails
  /** Corner, length along the wall, which way along and which way out, from what height, and whether it is the court. */
  const sheets: [number, number, number, number, number, number, number, number, number][] = [
    [GLASS.x0, GLASS.z, GLASS.x1 - GLASS.x0, 1, 0, 0, -1, sill, 0],
    [GLASS.x1, GLASS.turn, GLASS.z - GLASS.turn, 0, 1, -1, 0, sill, 0],
    [COURT.x, COURT.z, COURT.south - COURT.z, 0, 1, -1, 0, COURT.sill, 1],
    [COURT.west, COURT.z, COURT.x - COURT.west, 1, 0, 0, 1, COURT.sill, 1],
  ]
  const [position, axis, kind]: number[][] = [[], [], []]
  for (const [x, z, long, ax, az, ox, oz, from, court] of sheets) for (const [s, t] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
    position.push(x + ax * long * s + ox * 0.05, from + (top - from) * t, z + az * long * s + oz * 0.05)
    axis.push(ax, az, ox, oz)
    kind.push(court)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('aAxis', new THREE.Float32BufferAttribute(axis, 4))
  geometry.setAttribute('aCourt', new THREE.Float32BufferAttribute(kind, 1))
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, fog: false,
    uniforms: { uDay: bright.day, uLamp: bright.lamp, uTime: shared.time, uRain: shared.rain, uNight: shared.night, uLeaves: { value: leaves } },
    vertexShader: /* glsl */ `attribute vec4 aAxis;attribute float aCourt;varying vec3 vAt;varying vec4 vAxis;varying float vCourt;
      void main(){vAt=position;vAxis=aAxis;vCourt=aCourt;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: /* glsl */ `uniform vec3 uDay;uniform float uLamp,uTime,uRain,uNight;uniform sampler2D uLeaves;
      varying vec3 vAt;varying vec4 vAxis;varying float vCourt;${SHAPES}
      float hash(float x){return fract(sin(x*127.1)*43758.5453);}
      // One layer of garden, standing on the ground some way behind the glass. Leaves stir a little, more so higher up and in rain.
      vec4 leaves(vec2 at,float scale,float shift,float haze,float blur){
        at.x+=sin(uTime*(.7+.5*uRain)+at.x*1.3+shift)*.018*(1.+uRain)*max(0.,at.y);
        vec2 v=vec2(at.x/scale+shift,at.y/scale);
        vec4 c=texture2D(uLeaves,vec2(v.x/${f(STRIP.wide)},(clamp(v.y/${f(STRIP.tall)},.004,.996)+1.-vCourt)*.5),blur);
        c.a*=step(0.,v.y)*step(v.y,${f(STRIP.tall)});
        vec3 leaf=pow(c.rgb/max(c.a,.02),vec3(2.2))*(.75+.25*v.y);
        return vec4(mix(leaf*1.5,vec3(.95,1.,.72),haze),clamp(c.a*1.15,0.,1.));
      }
      void main(){
        vec3 look=normalize(vAt-${EYE_ON_PLAN});
        float into=max(.03,dot(look.xz,vAxis.zw)),along=dot(vAt.xz,vAxis.xy);
        vec2 step1=vec2(dot(look.xz,vAxis.xy),look.y)/into,here=vec2(along,vAt.y);
        vec2 far=here+step1*9.;
        // Overexposed sky low down between the trunks, lawn below it, and part of a cream building with barred windows of its own.
        vec3 col=mix(vec3(1.2,1.19,1.04),vec3(.92,1.02,1.),clamp(far.y*.2,0.,1.));
        col=mix(col,mix(vec3(.46,.55,.2),vec3(.62,.6,.42),.5+.5*sin(far.x*2.)*sin(far.y*9.)),smoothstep(.15,-.15,far.y));
        vec2 wall=here+step1*7.;
        float house=(1.-vCourt)*span(-53.5,-44.,.05,wall.x)*span(.1,4.4,.05,wall.y);
        float pane=span(.55,1.65,.03,mod(wall.x,2.1))*span(1.1,2.7,.03,wall.y);
        col=mix(col,mix(vec3(.8,.64,.44),mix(vec3(.24,.25,.23),vec3(.55,.5,.4),smoothstep(.03,.05,every(wall.y,.2))),pane*.85),house);
        ${light ? '' : 'vec4 back=leaves(here+step1*7.5,1.7,6.1,.3,2.);col=mix(col,back.rgb,back.a*.8);'}
        vec4 mid=leaves(here+step1*mix(4.2,3.2,vCourt),1.25,3.7,.22,1.);
        col=mix(col,mid.rgb,mid.a);
        vec4 near=leaves(here+step1*mix(1.5,1.,vCourt),1.,0.,0.,0.);
        col=mix(col,near.rgb*.62,near.a);
        if(uRain>.02){
          vec2 r=here+step1*2.;float id=floor(r.x*9.),n=hash(id);
          float drop=smoothstep(.12,0.,abs(fract(r.x*9.)-.5))*smoothstep(.75,1.,fract(r.y*.55+n*7.+uTime*(2.4+n)))*step(.45,n);
          col=mix(col,vec3(dot(col,vec3(.3,.5,.2))),uRain*.35)*(1.-.15*uRain)+drop*uRain*.35;
        }
        col*=uDay*1.35;
        col+=vec3(.006,.009,.009)*(1.+1.2*mid.a)*uNight;
        // After dark the glass gives the room back: its lights where they would be, and a little of the ceiling and the far wall.
        vec3 turned=vec3(look.x,look.y,look.z)-2.*dot(look.xz,vAxis.zw)*vec3(vAxis.z,0.,vAxis.w);
        float t=turned.y>.01?(3.12-vAt.y)/turned.y:99.;
        vec2 above=vAt.xz+turned.xz*t;
        float seen=step(t,16.);
        vec3 room=mix(vec3(.028,.026,.021),vec3(.042,.039,.031),seen)*smoothstep(-.5,.15,turned.y);
        room+=vec3(.95,1.,1.)*fittings(above,.02+.006*t)*seen*.75;
        col+=room*uLamp*(.02+.98*uNight*uNight);
        // The thin bars are drawn on the glass, never narrower than a pixel but fainter instead, so they do not crawl.
        if(vCourt<.5){
          float row=vAt.y<${f(middle)}?(vAt.y-${f(sill)})/${f((middle - sill) / 7)}:(vAt.y-${f(middle)})/${f((upper - middle) / 7)};
          float gap=${f((middle - sill) / 7)},wide=fwidth(vAt.y),away=abs(fract(row+.5)-.5)*gap;
          float bar=smoothstep(.009+wide*.7,.009-wide*.7,away)*step(.5,row)*step(row,6.5)*step(vAt.y,${f(upper)});
          bar=mix(bar,step(vAt.y,${f(upper)})*.11,smoothstep(.05,.12,wide));
          col=mix(col,vec3(.012,.012,.011)*uLamp,bar);
        }
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(geometry, material)
  return { mesh, dispose: () => leaves.dispose() }
}
