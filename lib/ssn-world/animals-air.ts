import * as THREE from 'three'
import { herd, posed } from './animals-shapes'
import type { InSteps } from './bit-by-bit'
import { random } from './geo'
import { shared } from './materials'
import { ball, GLSL_TURNS, join, lay, stack, sweep, tag, type Hoop } from './people-mesh'
import { GARDEN, TOWER } from './places'
import type { Stage } from './stage'

const TAU = Math.PI * 2
const facing = (dx: number, dz: number) => Math.atan2(-dx, -dz)
const turnTo = (from: number, to: number, share: number) => from + (((to - from + Math.PI * 3) % TAU) - Math.PI) * share

function birdShape() {
  const parts: THREE.BufferGeometry[] = []
  parts.push(tag(lay([[-0.16, 0.012, 0.012, 0.13], [-0.1, 0.05, 0.045, 0.14], [0.02, 0.07, 0.065, 0.15], [0.1, 0.05, 0.05, 0.17], [0.14, 0.02, 0.02, 0.18]], 7), 0, 0))
  parts.push(tag(lay([[-0.12, 0.03, 0.01, 0.142], [-0.3, 0.046, 0.006, 0.125]], 4), 0, 0))
  parts.push(tag(lay([[0.06, 0.04, 0.04, 0.165], [0.085, 0.036, 0.036, 0.172], [0.11, 0.032, 0.032, 0.185], [0.14, 0.03, 0.03, 0.2]], 6), 1, 1, 0))
  parts.push(tag(ball([0.042, 0.04, 0.048], [0, 0.215, 0.14], 7, 5), 1, 4, 1))
  parts.push(tag(lay([[0.17, 0.015, 0.017, 0.212], [0.255, 0.003, 0.003, 0.205]], 5), 1, 2, 2))
  for (const side of [-1, 1]) {
    const wing = [[0.04, 0.03, 0.085], [0.2, 0.0, 0.075], [0.36, -0.03, 0.05], [0.45, -0.05, 0.015]]
    parts.push(tag(sweep(wing.map(([x, z, chord]): Hoop => ({ centre: [side * x, 0.185, z], across: [0, 0, chord], deep: [0, 0.007, 0] })), 4), side > 0 ? 2 : 3, (x: number) => (Math.abs(x) > 0.19 ? 5 : 0)))
    parts.push(tag(stack([[0.11, 0.007, 0.007], [0.012, 0.006, 0.006], [0, 0.012, 0.03, 0, 0.012]], 4, side * 0.028), 4, 3))
  }
  return join(parts)
}

// aMove: wing beat, how far into flight, which bird (0 crow, 1 egret, 2 myna), pecking.
const BIRD = /* glsl */ `
attribute vec3 aPart;
attribute vec4 aMove;
${GLSL_TURNS}
void pose(inout vec3 P,inout vec3 N){
  float bone=aPart.x,flap=aMove.x,fly=aMove.y,egret=1.-min(1.,abs(aMove.z-1.)),peck=aMove.w;
  float tall=egret*(1.-.7*fly);
  if(bone>3.5){
    P.y*=1.+1.7*egret;
    vec3 hip=vec3(P.x,.11*(1.+1.7*egret),0.);P=fwd(P-hip,-1.35*fly)+hip;
  }else P.y+=.187*egret;
  if(bone>.5&&bone<1.5){
    if(aPart.z>1.5)P.z=.17+(P.z-.17)*(1.+.9*egret);
    P+=vec3(0.,.2,.05)*tall*smoothstep(.07,.15,position.z);
  }else if(bone>1.5&&bone<3.5){
    float side=bone<2.5?1.:-1.;vec3 joint=vec3(.04*side,.185,.02);
    P-=joint;
    P=mix(spin(vec3(P.x*.55,P.y,P.z),-1.4*side),lean(P,sin(flap)*.85*side),fly);
    P+=joint;
  }
  if(bone<3.5){vec3 feet=vec3(0.,.11*(1.+1.7*egret),0.);P=fwd(P-feet,-peck*.85)+feet;N=fwd(N,-peck*.85);}
}`

// Body, neck, beak, legs, head and wing tip, for a house crow, a cattle egret and a common myna.
const BIRD_TINT = /* glsl */ `
  float tone=aPart.y,which=aMove.z;
  vec3 crow=tone<.5?vec3(.03,.03,.035):tone<1.5?vec3(.2,.19,.19):tone<2.5?vec3(.03,.03,.03):tone<3.5?vec3(.05,.05,.05):vec3(.03,.03,.035);
  vec3 egret=tone<1.5?vec3(.92,.91,.87):tone<2.5?vec3(.8,.55,.1):tone<3.5?vec3(.1,.1,.08):vec3(.92,.91,.87);
  vec3 myna=tone<.5?vec3(.3,.2,.13):tone<1.5?vec3(.07,.06,.06):tone<3.5?vec3(.85,.62,.08):tone<4.5?vec3(.06,.05,.05):vec3(.9,.9,.86);
  vColor=vec4(which<.5?crow:which<1.5?egret:myna,1.);`

// Two wings from four corners each, hinged along the body.
const FLUTTER = /* glsl */ `
attribute vec3 aPart;
attribute vec4 aMove;
uniform float uTime;
${GLSL_TURNS}
void pose(inout vec3 P,inout vec3 N){
  float beat=.25+.95*abs(sin(uTime*aMove.y+aMove.x));
  P=lean(P,sign(P.x)*beat*aMove.z);N=lean(N,sign(P.x)*beat*aMove.z);
}`

function butterflyShape() {
  const parts: THREE.BufferGeometry[] = []
  for (const side of [-1, 1]) {
    const wing = new THREE.BufferGeometry()
    wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.012, side * 0.05, 0, 0.045, side * 0.055, 0, -0.01, 0, 0, -0.012, side * 0.035, 0, -0.045], 3))
    wing.setIndex(side > 0 ? [0, 1, 2, 0, 2, 3, 3, 2, 4] : [0, 2, 1, 0, 3, 2, 3, 4, 2])
    wing.computeVertexNormals()
    parts.push(tag(wing, 0, 0, 0, i => (i === 1 || i === 4 ? [0.35, 0.3, 0.25] : [1, 1, 1])))
  }
  return join(parts)
}

type Bird = {
  x: number; y: number; z: number; yaw: number; toX: number; toZ: number; offX: number; offZ: number
  fly: number; flap: number; wait: number; peckAt: number; speed: number; high: number
}
type Flock = { which: number; spots: [number, number][]; at: number; birds: Bird[]; flying: boolean; shy: number; calm: number }

const CROW_SPOTS: [number, number][][] = [[[-96, 128], [-70, 60]], [[40, 160], [90, 150]], [[10, 10], [-60, 20]], [[300, 180], [250, 150]], [[690, 100], [640, 80]]]
const EGRET_SPOTS: [number, number][][] = [[[-128, 82], [-90, 122]], [[-607, 12], [-751, 52]], [[-730, 30], [-590, 30]], [[-88, 82], [-132, 120]]]
const MYNA_SPOTS: [number, number][][] = [[[-170, 142], [-150, 120]], [[-60, -52], [-10, -46]], [[120, 118], [140, 140]], [[-92, -72], [-120, -60]]]
const WINGS = ['#e8c531', '#f2efe6', '#e07b2a', '#7fa8d8', '#d94f3a', '#f0d860']

/** Crows, mynas and egrets that scatter when you walk up, the egrets going home at dusk, and butterflies over the garden. */
export function* startFliers(stage: Stage) {
  const light = stage.tier === 'low'
  const next = random(431)
  const dummy = new THREE.Object3D()
  const tint = new THREE.Color()
  const { ground, player } = stage
  const open = ([x, z]: [number, number]): [number, number] => {
    for (let i = 0; i < 60; i++) {
      const [px, pz] = [x + Math.cos(i * 2.4) * i * 0.5, z + Math.sin(i * 2.4) * i * 0.5]
      if (!ground.blocked(px, pz)) return [px, pz]
    }
    return [x, z]
  }

  const bird = (): Bird => ({ x: 0, y: 0, z: 0, yaw: next() * TAU, toX: 0, toZ: 0, offX: (next() - 0.5) * 5, offZ: (next() - 0.5) * 5, fly: 0, flap: next() * TAU, wait: next() * 4, peckAt: next() * 9, speed: 0, high: 8 + next() * 7 })
  const flocks: Flock[] = []
  const gather = function* (spots: [number, number][][], which: number, most: number): InSteps<void> {
    for (const pair of spots.slice(0, most)) {
      const flock: Flock = { which, spots: pair.map(open), at: 0, birds: [], flying: false, shy: which === 1 ? 10 : which === 2 ? 5 : 6.5, calm: 0 }
      const size = which === 1 ? 2 + Math.floor(next() * 2) : which === 2 ? 2 + Math.floor(next() * 3) : 3 + Math.floor(next() * 3)
      for (let k = 0; k < size; k++) {
        const one = bird()
        if (which === 1) [one.offX, one.offZ] = [one.offX * 2, one.offZ * 2]
        one.x = one.toX = flock.spots[0][0] + one.offX
        one.z = one.toZ = flock.spots[0][1] + one.offZ
        flock.birds.push(one)
      }
      flocks.push(flock)
      yield
    }
  }
  yield* gather(CROW_SPOTS, 0, light ? 2 : 5)
  yield* gather(EGRET_SPOTS, 1, light ? 1 : 4)
  yield* gather(MYNA_SPOTS, 2, light ? 2 : 4)
  const grounded = flocks.reduce((sum, flock) => sum + flock.birds.length, 0)
  const homing = light ? 9 : 23
  const birds = herd(stage.scene, 'animals-birds', birdShape(), posed(BIRD, 'bird', BIRD_TINT), grounded + homing, false)
  const [flight] = birds.sets
  yield

  const flutterers = light ? 6 : 16
  const butterflies = herd(stage.scene, 'animals-butterflies', butterflyShape(), posed(FLUTTER, 'butterfly', '', THREE.DoubleSide), flutterers, false)
  const [flutter] = butterflies.sets
  for (let i = 0; i < flutterers; i++) butterflies.mesh.setColorAt(i, tint.set(WINGS[i % WINGS.length]))

  const place = (mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, yaw: number, size: number) => {
    dummy.position.set(x, y, z)
    dummy.rotation.set(0, yaw + Math.PI, 0, 'YXZ')
    dummy.scale.setScalar(size)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
  }

  const stepFlock = (flock: Flock, delta: number) => {
    const [hx, hz] = flock.spots[flock.at]
    const gap = Math.hypot(player.position.x - hx, player.position.z - hz)
    flock.calm -= delta
    if (!flock.flying && player.enabled && gap < flock.shy + 2.5 && flock.birds.some(one => Math.hypot(player.position.x - one.x, player.position.z - one.z) < flock.shy)) {
      flock.flying = true
      flock.at = (flock.at + 1) % flock.spots.length
      flock.calm = 5 + next() * 4
      for (const one of flock.birds) one.wait = next() * 0.5
    }
    const [tx, tz] = flock.spots[flock.at]
    const egret = flock.which === 1
    let landed = 0
    for (const one of flock.birds) {
      one.wait -= delta
      if (flock.flying) {
        if (one.wait > 0) continue
        const [dx, dz] = [tx + one.offX - one.x, tz + one.offZ - one.z]
        const left = Math.hypot(dx, dz)
        // Wait in the air if the player is standing where they meant to land.
        const crowded = Math.hypot(player.position.x - tx, player.position.z - tz) < flock.shy
        const height = left > 22 || flock.calm > 0 || crowded ? one.high : Math.max(0, (left - 1) * 0.5)
        one.speed += ((left < 3 && !crowded ? 2.5 : egret ? 8 : 7) - one.speed) * Math.min(1, delta * 2)
        const circling = crowded && left < 14 ? 1.3 : 0
        one.yaw = turnTo(one.yaw, facing(dx, dz) + circling, Math.min(1, delta * 2.2))
        one.x -= Math.sin(one.yaw) * one.speed * delta
        one.z -= Math.cos(one.yaw) * one.speed * delta
        one.y += (height - one.y) * Math.min(1, delta * 1.4)
        one.fly = Math.min(1, one.fly + delta * 5)
        one.flap += delta * (egret ? 11 : flock.which === 2 ? 19 : 15)
        if (left < 1.2 && one.y < 0.25 && !crowded) {
          one.wait = 9999
          one.y = 0
          one.toX = one.x
          one.toZ = one.z
        }
        if (one.wait > 9000) landed++
        continue
      }
      one.fly = Math.max(0, one.fly - delta * 5)
      one.y = 0
      if (one.wait < 0 && !stage.still) {
        one.wait = 2 + next() * (egret ? 9 : 5)
        one.toX = hx + one.offX + (next() - 0.5) * 3
        one.toZ = hz + one.offZ + (next() - 0.5) * 3
      }
      const [dx, dz] = [one.toX - one.x, one.toZ - one.z]
      const left = Math.hypot(dx, dz)
      if (left <= 0.08) continue
      // Crows walk, mynas and egrets stalk; all of them slower than they fly.
      const pace = Math.min(left, (egret ? 0.45 : 0.7) * delta)
      one.x += (dx / left) * pace
      one.z += (dz / left) * pace
      one.yaw = turnTo(one.yaw, facing(dx, dz), Math.min(1, delta * 6))
    }
    if (!flock.flying || landed < flock.birds.length) return
    flock.flying = false
    for (const one of flock.birds) {
      one.wait = next() * 3
      one.fly = 0.99
    }
  }

  let roost = 0
  let frame = 0
  const update = (delta: number, reach: number) => {
    const time = shared.time.value
    const [ex, ez] = [stage.camera.position.x, stage.camera.position.z]
    frame++
    let i = 0
    flocks.forEach((flock, f) => {
      const [hx, hz] = flock.spots[flock.at]
      const far = Math.hypot(ex - hx, ez - hz)
      // A flock nobody can see keeps its place and waits.
      if (far > reach + 60 && !flock.flying) return
      if (far < 90 || flock.flying || (frame + f) % 4 === 0) stepFlock(flock, far < 90 || flock.flying ? delta : delta * 4)
      for (const one of flock.birds) {
        if (Math.hypot(ex - one.x, ez - one.z) > reach) continue
        const peck = one.fly > 0 || stage.still ? 0 : Math.max(0, Math.sin(time * 5 + one.peckAt)) * (Math.sin(time * 0.7 + one.peckAt * 3) > 0.2 ? 1 : 0)
        place(birds.mesh, i, one.x, ground.heightAt(one.x, one.z) + one.y, one.z, one.yaw, flock.which === 1 ? 1.25 : flock.which === 2 ? 0.72 : 1)
        flight.setXYZW(i++, one.flap, one.fly, flock.which, peck)
      }
    })
    // Egrets heading home across the sky in a loose skein as the light goes.
    const dusk = Math.max(0, Math.min(1, (stage.air.hour - 17) * 4, (18.9 - stage.air.hour) * 4))
    if (!stage.still) roost += delta
    if (dusk > 0) {
      const turn = roost * 0.05
      const [cx, cz] = [TOWER[0] + Math.cos(turn) * 330, TOWER[1] + Math.sin(turn) * 220]
      const yaw = facing(-Math.sin(turn) * 330, Math.cos(turn) * 220)
      for (let k = 0; k < homing; k++) {
        const rank = Math.ceil(k / 2)
        const back = rank * 3.4 + Math.sin(k * 5.1 + roost * 0.3) * 1.2
        const out = (k % 2 ? 1 : -1) * rank * 2.6
        place(birds.mesh, i, cx + Math.sin(yaw) * back + Math.cos(yaw) * out, 62 + Math.sin(k * 2.3 + roost * 0.4) * 3, cz + Math.cos(yaw) * back - Math.sin(yaw) * out, yaw, 1.7 * dusk)
        flight.setXYZW(i++, roost * 8 + k * 1.7, 1, 1, 0)
      }
    }
    birds.finish(i)

    // Butterflies keep to the garden by day, and stay in when it rains.
    const { hour, rain } = stage.air
    const out = hour > 6.8 && hour < 17.6 && rain < 0.15 && Math.hypot(ex - GARDEN[0], ez - GARDEN[1]) < 110
    let shown = 0
    for (let k = 0; out && k < flutterers; k++) {
      const [a, b] = [roost * (0.16 + (k % 5) * 0.03) + k * 2.1, roost * (0.23 + (k % 3) * 0.04) + k * 1.3]
      const wide = 5 + (k % 4) * 3.2
      const x = GARDEN[0] + Math.cos(k * 2.4) * wide + Math.sin(a) * 2.6 + Math.sin(b * 2.3) * 0.5
      const z = GARDEN[1] + Math.sin(k * 2.4) * wide + Math.cos(b) * 2.6 + Math.cos(a * 1.9) * 0.5
      const y = ground.heightAt(x, z) + 0.75 + 0.4 * Math.sin(a * 1.7 + k) + 0.12 * Math.sin(roost * 3.1 + k)
      place(butterflies.mesh, shown, x, y, z, facing(Math.cos(a) * 2.6, -Math.sin(b) * 2.6), 1.7 + (k % 3) * 0.35)
      flutter.setXYZW(shown++, k * 1.9, stage.still ? 3 : 13 + (k % 4), 1, 0)
    }
    butterflies.finish(shown)
  }

  return {
    update,
    dispose() {
      for (const one of [birds, butterflies]) {
        one.mesh.customDepthMaterial?.dispose()
        ;(one.mesh.material as THREE.Material).dispose()
        one.dispose()
      }
    },
  }
}
