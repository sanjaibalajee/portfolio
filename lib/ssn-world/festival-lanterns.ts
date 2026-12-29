import * as THREE from 'three'
import { AVENUE_TURN } from './landmark-terrace'
import { awayFrom, chance, createBin, type Kit, type Maker } from './festival-kit'
import type { Actor } from './festival-troupe'
import { hand } from './games-keepsakes-tasks'
import { ACT } from './people-acts'
import { TOWER } from './places'
import type { Stage } from './stage'

/** Paper colours, as seen with a flame inside. */
const PAPER = ['#ff6a3d', '#ff8b34', '#ffb347', '#ff4f63', '#ff7fae', '#57c9c0', '#ffd27a', '#ff5a2e'].map(hex => new THREE.Color(hex))
/** Slots kept for lanterns let go by you and by other visitors. One more after these is for the one in your hands. */
const SPARE = 40
/** Seconds one is seen in somebody's hands before it goes. */
const HELD = 14
const NEVER = 1e6
const AFTER = [ACT.watch, ACT.phone, ACT.point, ACT.chat, ACT.none]

const MOTION = /* glsl */ `
  uniform float uNow,uSway,uNear,uScale;uniform vec2 uDrift;attribute vec3 aFrom;attribute vec4 aLot;varying vec3 vTint;varying float vGlow;
  vec3 paper(float n){${PAPER.map((c, i) => `if(n<${i}.5)return vec3(${[c.r, c.g, c.b].map(v => v.toFixed(3)).join()});`).join('')}return vec3(1.,.6,.3);}
  // Where it is, and how big: it hangs in the hands, lifts off slowly, leans downwind as it climbs, and goes out one by one.
  vec4 lantern(){
    float age=uNow-aLot.x,a=max(age,0.),luck=aLot.z,life=140.+70.*luck;
    vec3 p=aFrom;p.y+=(.42+.85*luck)*(a-2.4*(1.-exp(-a/2.4)));
    p.xz+=uDrift*(.34*a+.0026*a*a);
    float free=uSway*min(1.,a*.12);p.x+=free*sin(uNow*.52+luck*41.);p.z+=free*cos(uNow*.43+luck*29.);
    vGlow=smoothstep(-aLot.w,-aLot.w+1.5,age)*(1.-smoothstep(life-26.,life,age));
    vTint=paper(aLot.y);
    return vec4(p,step(-aLot.w,age)*(1.-step(life,age))*min(1.,(age+aLot.w)*1.4+.02));}`

/** A sky full of paper lanterns, all moved by the graphics card: solid ones close by, dots further off. */
export function createLanterns(stage: Stage, count: number, turn: number) {
  const bin = createBin(stage)
  const low = stage.tier === 'low'
  const total = count + SPARE + 1
  const HANDS = total - 1
  const from = new THREE.InstancedBufferAttribute(new Float32Array(total * 3), 3).setUsage(THREE.DynamicDrawUsage)
  /** Born, colour, luck, and how long it is held first. */
  const lot = new THREE.InstancedBufferAttribute(new Float32Array(total * 4), 4).setUsage(THREE.DynamicDrawUsage)
  for (let i = 0; i < total; i++) lot.setXYZW(i, NEVER, 0, chance(i), 1)
  const uniforms = {
    uNow: { value: 0 }, uSway: { value: stage.still ? 0 : 0.6 }, uNear: { value: low ? 42 : 95 }, uScale: { value: 400 },
    uDrift: { value: new THREE.Vector2(Math.cos(turn), Math.sin(turn)).multiplyScalar(0.62) },
  }
  const shape = new THREE.LatheGeometry([[0.02, 0.02], [0.19, 0], [0.27, 0.24], [0.325, 0.56], [0.29, 0.78], [0.15, 0.91], [0.001, 0.93]].map(([r, y]) => new THREE.Vector2(r, y)), low ? 6 : 10)
  const solid = new THREE.InstancedBufferGeometry()
  solid.index = shape.index
  solid.setAttribute('position', shape.getAttribute('position'))
  solid.setAttribute('aFrom', from)
  solid.setAttribute('aLot', lot)
  solid.instanceCount = total
  const near = bin.add(new THREE.Mesh(solid, new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide,
    vertexShader: `${MOTION}varying vec3 vAt;void main(){vec4 l=lantern();vec4 c=viewMatrix*vec4(l.xyz,1.);vAt=position;
      if(l.w<=0.||length(c.xyz)>uNear){gl_Position=vec4(2.,2.,2.,1.);return;}
      gl_Position=projectionMatrix*viewMatrix*vec4(l.xyz+position*l.w,1.);}`,
    fragmentShader: `varying vec3 vTint,vAt;varying float vGlow;void main(){
      float h=clamp(vAt.y/.93,0.,1.),rib=.93+.07*cos(atan(vAt.z,vAt.x)*4.);
      vec3 lit=vTint*mix(1.25,.5,smoothstep(0.,.95,h))*rib+vec3(1.,.78,.36)*pow(1.-h,3.)*.8;
      gl_FragColor=vec4(pow(min(lit*mix(.12,1.,vGlow),vec3(1.)),vec3(.62)),1.);}`,
  })), 'lanterns')
  const dots = new THREE.BufferGeometry()
  const flat = (source: THREE.InstancedBufferAttribute) => new THREE.BufferAttribute(source.array, source.itemSize).setUsage(THREE.DynamicDrawUsage)
  const far = [flat(from), flat(lot)]
  dots.setAttribute('position', far[0])
  dots.setAttribute('aFrom', far[0])
  dots.setAttribute('aLot', far[1])
  const speck = bin.add(new THREE.Points(dots, new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `${MOTION}void main(){vec4 l=lantern();vec4 c=viewMatrix*vec4(l.xyz+vec3(0.,.4,0.),1.);float away=length(c.xyz);
      if(l.w<=0.||away<=uNear||vGlow<.05){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=0.;return;}
      gl_Position=projectionMatrix*c;gl_PointSize=max(1.8,.74*uScale/away);}`,
    fragmentShader: 'varying vec3 vTint;varying float vGlow;void main(){if(length(gl_PointCoord-.5)>.52)discard;gl_FragColor=vec4(pow(min(vTint*1.02,vec3(1.)),vec3(.62))*vGlow,1.);}',
  })), 'lanterns-far')
  // A soft light round each near one. Left out on a phone, and never big enough to matter.
  const halo = low ? null : bin.add(new THREE.Points(dots, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `${MOTION}varying float vSoft;void main(){vec4 l=lantern();vec4 c=viewMatrix*vec4(l.xyz+vec3(0.,.3,0.),1.);float away=length(c.xyz);
      vSoft=.2*smoothstep(3.,14.,away)*(1.-smoothstep(150.,230.,away));
      if(l.w<=0.||vSoft<.004||vGlow<.05){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=0.;return;}
      gl_Position=projectionMatrix*c;gl_PointSize=clamp(3.4*uScale/away,3.,96.);}`,
    fragmentShader: 'varying vec3 vTint;varying float vGlow,vSoft;void main(){float d=1.-min(1.,length(gl_PointCoord-.5)*2.);gl_FragColor=vec4(vTint,d*d*vSoft*vGlow);}',
  })), 'lanterns-glow')
  for (const object of [near, speck, halo]) if (object) object.frustumCulled = false

  const size = new THREE.Vector2()
  let next = 0
  const touch = (index: number) => {
    for (const [attribute, width] of [[from, 3], [lot, 4], [far[0], 3], [far[1], 4]] as const) {
      attribute.addUpdateRange(index * width, width)
      attribute.needsUpdate = true
    }
  }
  const put = (index: number, x: number, y: number, z: number, born: number, colour: number, held: number) => {
    from.setXYZ(index, x, y, z)
    lot.setXYZW(index, born, colour % PAPER.length, chance(index + 0.37), held)
  }
  return {
    /** Before the first update only: one of the `count` that were promised. */
    plan: put,
    /** Lets one more go at any time, in place of the oldest of those. */
    launch(x: number, y: number, z: number, born: number, colour: number, held = 1) {
      const index = count + (next++ % SPARE)
      put(index, x, y, z, born, colour, held)
      touch(index)
    },
    /** The one in your hands: call it every frame while it is there. */
    hold(x: number, y: number, z: number, now: number, colour: number) {
      // Just short of its own take-off, for as long as you like.
      put(HANDS, x, y, z, now + 1.5, colour, 5)
      touch(HANDS)
    },
    drop() {
      lot.setX(HANDS, NEVER)
      touch(HANDS)
    },
    update(now: number) {
      uniforms.uNow.value = now
      stage.renderer.getDrawingBufferSize(size)
      uniforms.uScale.value = size.y / (2 * Math.tan((stage.camera.fov * Math.PI) / 360))
    },
    dispose: () => bin.empty(),
  }
}
export type Lanterns = ReturnType<typeof createLanterns>

/** The way the wind takes them: the same for everybody that night. */
const lean = (seed: number) => AVENUE_TURN + Math.PI + (chance(seed % 1000) - 0.5) * 2.2

type Crowd = { x: number; z: number; face: number }
/** Where people stand to let one go: the paved ring, thickest at the avenue's end where most visitors arrive. */
function spots(count: number, seed: number): Crowd[] {
  return Array.from({ length: count }, (_, i) => {
    const side = i % 2 ? 1 : -1
    const turn = AVENUE_TURN + side * (0.13 + Math.pow((i + chance(seed + i)) / count, 1.4) * 1.2)
    const r = 31.2 + chance(seed + i * 3.1) * 7.4
    const x = TOWER[0] + Math.cos(turn) * r
    const z = TOWER[1] + Math.sin(turn) * r
    return { x, z, face: Math.atan2(x - TOWER[0], z - TOWER[1]) + (chance(i + seed) - 0.5) * 1.6 }
  })
}

type Release = { count: number; people: number; /** How many go at the very start. */ first: number; /** Seconds over which the rest follow. */ spread: number }

/** People with lanterns by the tower, the lanterns, and yours. Used on ordinary nights and at new year. */
export function release(kit: Kit, seed: number, { count, people, first, spread }: Release) {
  const { stage, troupe, shared } = kit
  const { player, bus } = stage
  const lanterns = createLanterns(stage, count, lean(seed))
  const crowd = spots(people, seed % 997)
  const actors = troupe.hire(people, seed % 9000)
  const born: number[] = []
  const height = (x: number, z: number) => stage.ground.heightAt(x, z)
  for (let i = 0; i < count; i++) {
    const wave = i < count * first
    const at = i < people ? i * 0.35 * Math.min(1, 14 / people) : wave ? chance(i + seed) * 9 : 9 + Math.pow(chance(i * 1.7 + seed), 1.6) * spread
    const colour = Math.floor(chance(i * 2.3) * PAPER.length)
    if (i < people) {
      const { x, z, face } = crowd[i]
      born.push(at)
      lanterns.plan(i, x - Math.sin(face) * 0.46, height(x, z) + 1.02, z - Math.cos(face) * 0.46, at, colour, HELD + at)
      continue
    }
    const turn = chance(i + 5) * Math.PI * 2
    const r = 33 + chance(i * 1.3) * 7
    const [x, z] = [TOWER[0] + Math.cos(turn) * r, TOWER[1] + Math.sin(turn) * r]
    lanterns.plan(i, x, height(x, z) + 1.5, z, at, colour, 1.2)
  }
  actors.forEach((actor, i) => {
    const { x, z, face } = crowd[i]
    actor.x = actor.tx = x
    actor.z = actor.tz = z
    actor.yaw = actor.face = face
  })

  let clock = 0
  let mine: { lit: number; colour: number } | null = null
  let last = -10
  const front = (by: number) => ({ x: player.position.x - Math.sin(player.yaw) * by, z: player.position.z - Math.cos(player.yaw) * by })
  const light = () => {
    mine = { lit: clock, colour: Math.floor(chance(stage.time) * PAPER.length) }
    bus.emit('sound', { kind: 'paper', at: player.position })
  }
  const letGo = () => {
    if (!mine) return
    const at = front(0.95)
    lanterns.drop()
    lanterns.launch(at.x, player.position.y + 0.95, at.z, clock, mine.colour, 5)
    shared.tell('lantern', at.x, at.z, mine.colour)
    mine = null
    last = clock
    if (!hand(stage, 'lantern', 'off it goes. it left you a singed bit of paper.')) bus.emit('say', { text: 'off it goes.' })
  }
  const stop = shared.on('lantern', act => {
    const age = (stage.now() - act.at) / 1000
    lanterns.launch(act.x, height(act.x, act.z) + 1.4, act.z, clock - Math.max(0, age), act.choice)
  })

  return {
    actors, lanterns,
    update(delta: number, at: number, open: boolean) {
      clock = at
      for (let i = 0; i < actors.length; i++) {
        const since = at - born[i]
        actors[i].act = since < 0 ? (at > -HELD ? ACT.cake : ACT.none) : since < 3.5 ? ACT.cheer : AFTER[(i + Math.floor((since + i * 7) / 23)) % AFTER.length]
      }
      if (mine) {
        const near = front(0.95)
        lanterns.hold(near.x, player.position.y + 0.8, near.z, at, mine.colour)
        if (player.riding || awayFrom(stage, ...TOWER) > 60) letGo()
        else if (at - mine.lit > 1.2) stage.offer({ text: 'let it go', distance: 0.4, run: letGo })
      } else if (open && at - last > 4 && player.enabled && !player.riding && awayFrom(stage, ...TOWER) < 43) stage.offer({ text: 'light a lantern', distance: 2.2, run: light })
      lanterns.update(at)
    },
    dispose() {
      stop()
      troupe.leave(actors)
      lanterns.dispose()
    },
  }
}

/** Everybody home, outwards, whichever way they came. */
export const scatter = (actors: readonly Actor[]) => actors.forEach(actor => {
  actor.tx += (actor.x - TOWER[0]) * 0.5
  actor.tz += (actor.z - TOWER[1]) * 0.5
})

/** Rain heavier than a drizzle, the same mark the calendar calls a show off at. */
const WET = 0.45
const HOLD = -0.05

/** Eight minutes of paper lanterns, on the hour after dark. */
export const lanternShow: Maker = (kit, event) => {
  const show = release(kit, event.seed, { count: kit.of(150, 300, 460), people: kit.of(10, 20, 34), first: 0.22, spread: 280 })
  const length = (event.to - event.from) / 1000
  let sent = false
  // The show's own clock stops just short of the first lantern while it really rains: they are held, not let go.
  let shown: number | null = null
  let told = false
  return {
    update(delta, at) {
      if (at > length - 60 && !sent) {
        sent = true
        kit.troupe.leave(show.actors)
        scatter(show.actors)
      }
      const wet = kit.stage.air.rain > WET
      if (shown === null || at <= HOLD) shown = wet ? Math.min(at, HOLD) : at
      else if (!wet) shown = Math.min(at, shown + delta)
      if (wet && at > 0 && at < length && !told) {
        told = true
        kit.stage.bus.emit('say', { text: 'the lanterns are staying down. paper and rain have met before.' })
      }
      show.update(delta, shown, !wet && shown > 0 && at < length)
      if (!wet && at < length && at > -60) kit.stage.tags.push(sign)
    },
    dispose: show.dispose,
  }
}
const sign = { text: 'lantern release', at: new THREE.Vector3(TOWER[0], 33, TOWER[1]), kind: 'place' as const, reach: 420 }
