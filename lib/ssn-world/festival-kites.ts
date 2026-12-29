import * as THREE from 'three'
import { KITES } from './festival-calendar'
import { awayFrom, chance, createBin, type Maker } from './festival-kit'
import { hand } from './games-keepsakes-tasks'
import { ACT } from './people-acts'
import { merged, tinted } from './props'
import type { Tag } from './stage'

const COLOURS = ['#e2492f', '#f2b41c', '#2f8f5b', '#2b6fc2', '#d8397f', '#f07f1e', '#7a4fb0', '#efe9dc']
/** Links in each string: enough to sag. */
const LINKS = 10
const FAR = 36

/** A diamond on two sticks with a tail, larger than life so that it reads from the ground, its string tied at the middle. */
function kiteShape() {
  const [w, up, down] = [0.85, 0.8, 1.15]
  const cloth = new THREE.BufferGeometry()
  const face = [[0, up, 0], [-w, 0, -0.08], [0, 0, 0.05], [0, up, 0], [0, 0, 0.05], [w, 0, -0.08], [-w, 0, -0.08], [0, -down, 0], [0, 0, 0.05], [0, 0, 0.05], [0, -down, 0], [w, 0, -0.08]].flat()
  cloth.setAttribute('position', new THREE.Float32BufferAttribute(face, 3))
  cloth.computeVertexNormals()
  const bows = Array.from({ length: 4 }, (_, i) => tinted(new THREE.OctahedronGeometry(0.15, 0).scale(1, 0.5, 0.4).translate(Math.sin(i * 1.7) * 0.14, -down - 0.4 - i * 0.5, 0), '#ffffff'))
  const tail = tinted(new THREE.BoxGeometry(0.02, 2.1, 0.02).translate(0, -down - 1.05, 0), '#5a5148')
  return merged([tinted(cloth, '#ffffff'), tinted(new THREE.BoxGeometry(0.03, up + down, 0.03).translate(0, (up - down) / 2, 0.07), '#7a5a34'), tail, ...bows].map(part => {
    part.computeVertexNormals()
    return part
  }))
}

type Flyer = { hx: number; hy: number; hz: number; x: number; y: number; z: number; long: number; seed: number; up: number }

/** An hour of kites over the theatre lawn, and a string for anyone who wants one. */
export const kiteShow: Maker = ({ stage, troupe, shared, of }, event) => {
  const { player, bus, air } = stage
  const bin = createBin(stage)
  const [cx, cz] = event.at
  const count = of(7, 11, 15)
  /** The last few places are for you and for whoever else is flying one. */
  const total = count + 5
  const actors = troupe.hire(count, event.seed % 9000)
  const kites = bin.add(new THREE.InstancedMesh(kiteShape(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: '#ffffff', emissiveIntensity: 0.04 }), total), 'kites')
  kites.frustumCulled = false
  kites.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  const tint = new THREE.Color()
  for (let i = 0; i < total; i++) kites.setColorAt(i, tint.set(COLOURS[(i * 3 + event.seed) % COLOURS.length]))
  const line = new Float32Array(total * LINKS * 6)
  const strings = bin.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(line, 3).setUsage(THREE.DynamicDrawUsage)),
    new THREE.LineBasicMaterial({ color: '#e9e4d6', transparent: true, opacity: 0.55, depthWrite: false })), 'strings')
  strings.frustumCulled = false

  const flyers: (Flyer | null)[] = Array.from({ length: total }, () => null)
  const wind = { x: 0, z: 0 }
  const steer = () => {
    const long = Math.hypot(air.wind.x, air.wind.z) || 1
    wind.x = air.wind.x / long
    wind.z = air.wind.z / long
  }
  steer()
  const start = (i: number, x: number, z: number, long: number): Flyer => ({ hx: x, hy: 1.5, hz: z, x: x + wind.x * 2, y: 1.8, z: z + wind.z * 2, long, seed: chance(i + (event.seed % 100)), up: 0 })
  actors.forEach((actor, i) => {
    const turn = (i / count) * Math.PI * 2 + chance(i) * 0.5
    const r = 6 + chance(i * 4.4) * 17
    let [x, z] = [cx + Math.cos(turn) * r, cz + Math.sin(turn) * r]
    if (stage.ground.blocked(x, z)) [x, z] = [cx + Math.cos(turn) * 4, cz + Math.sin(turn) * 4]
    actor.x = actor.tx = x
    actor.z = actor.tz = z
    actor.yaw = actor.face = Math.atan2(-wind.x, -wind.z) + (chance(i * 2.2) - 0.5) * 0.7
    actor.act = i % 4 === 3 ? ACT.point : ACT.cake
    if (i % 4 !== 3) flyers[i] = start(i, x, z, 15 + chance(i * 9.1) * 20)
  })

  const MINE = count
  const yours: Tag = { text: 'your kite', at: new THREE.Vector3(), kind: 'goal', reach: 120 }
  const holder = new THREE.Object3D()
  /** Where a kite would like to be: downwind and up, wandering in slow figures of eight. */
  const fly = (kite: Flyer, i: number, delta: number, at: number) => {
    const pull = THREE.MathUtils.clamp(0.55 + air.wind.power * 0.6, 0.5, 1)
    kite.up = Math.min(1, kite.up + delta / 9)
    const reach = kite.long * kite.up
    const t = stage.still ? kite.seed * 9 : at * (0.32 + kite.seed * 0.2) + kite.seed * 40
    const [side, lift] = [Math.sin(t) * reach * 0.2, Math.sin(t * 2) * reach * 0.07]
    // Your own flies lower and further out, where you can see it without lying down.
    const steep = i === MINE ? pull - 0.45 : pull
    const [flat, high] = [reach * (0.92 - 0.42 * steep), reach * (0.42 + 0.42 * steep)]
    const ease = 1 - Math.exp(-1.7 * delta)
    kite.x += (kite.hx + wind.x * flat - wind.z * side - kite.x) * ease
    kite.y += (Math.max(1.4, kite.hy + high + lift) - kite.y) * ease
    kite.z += (kite.hz + wind.z * flat + wind.x * side - kite.z) * ease
    holder.position.set(kite.x, kite.y, kite.z)
    holder.lookAt(kite.hx, kite.hy, kite.hz)
    if (!stage.still) holder.rotateZ(Math.cos(t) * 0.45 + Math.sin(at * 3.1 + i) * 0.06)
    holder.updateMatrix()
    kites.setMatrixAt(i, holder.matrix)
    const sag = reach * 0.05
    // Two ends to every link, each where the last one stopped.
    for (let end = 0; end < LINKS * 2; end++) {
      const s = ((end + 1) >> 1) / LINKS
      const o = (i * LINKS * 2 + end) * 3
      line[o] = kite.hx + (kite.x - kite.hx) * s
      line[o + 1] = kite.hy + (kite.y - kite.hy) * s - Math.sin(s * Math.PI) * sag
      line[o + 2] = kite.hz + (kite.z - kite.hz) * s
    }
  }
  const away = new THREE.Matrix4().makeScale(0, 0, 0)
  const clear = (i: number) => {
    flyers[i] = null
    kites.setMatrixAt(i, away)
    line.fill(0, i * LINKS * 6, (i + 1) * LINKS * 6)
  }
  for (let i = 0; i < total; i++) if (!flyers[i]) clear(i)

  let held = 0
  let tugged = -10
  let clock = 0
  const say = (text: string) => bus.emit('say', { text })
  const take = () => {
    flyers[MINE] = start(MINE, player.position.x, player.position.z, 26)
    held = 0
    shared.tell('kite', player.position.x, player.position.z, MINE)
    say(air.wind.power < 0.15 ? 'not much wind. it will do what it can.' : 'up it goes. look up, and give it a tug now and then.')
  }
  const tug = () => {
    const mine = flyers[MINE]
    if (!mine) return
    tugged = clock
    mine.long = Math.min(FAR + 12, mine.long + 4)
    mine.y += 1.2
  }
  const reel = (text: string) => {
    clear(MINE)
    say(text)
  }
  let guest = 0
  const stop = shared.on('kite', act => {
    const i = MINE + 1 + (guest++ % (total - MINE - 1))
    flyers[i] = start(i + act.choice, act.x, act.z, 24)
  })
  const length = (event.to - event.from) / 1000
  let packed = false

  return {
    update(delta, at) {
      clock = at
      steer()
      if (at > length && !packed) {
        packed = true
        if (flyers[MINE]) reel('kite hour is over. somebody has collected the string.')
        for (let i = 0; i < total; i++) clear(i)
        troupe.leave(actors)
        actors.forEach((actor, i) => {
          actor.tx += Math.cos(i * 2.4) * 14
          actor.tz += Math.sin(i * 2.4) * 14
          actor.act = ACT.none
        })
      }
      const mine = flyers[MINE]
      const near = awayFrom(stage, cx, cz)
      if (mine) {
        mine.hx = player.position.x - Math.sin(player.yaw - 0.5) * 0.4
        mine.hy = player.position.y + 1.25
        mine.hz = player.position.z - Math.cos(player.yaw - 0.5) * 0.4
        held += delta
        if (held < 25) {
          yours.at.set(mine.x, mine.y + 1.4, mine.z)
          stage.tags.push(yours)
        }
        if (held > 60) hand(stage, 'kite', 'a whole minute. you may keep the spool.')
        if (near > 75) reel('the string ran out before you did.')
        else if (player.riding) reel('the kite and the driving did not mix.')
        else if (clock - tugged > 1.2) stage.offer({ text: mine.long < FAR + 11 ? 'give it a tug' : 'wind the kite in', distance: 2, run: mine.long < FAR + 11 ? tug : () => reel('the kite is down. good hour.') })
      } else if (!packed && at > 0 && near < 30 && player.enabled && !player.riding) stage.offer({ text: 'take a string', distance: 2.4, run: take })
      if (!packed) {
        for (let i = 0; i < total; i++) {
          const kite = flyers[i]
          if (kite) fly(kite, i, delta, at)
        }
        stage.tags.push(sign)
      }
      kites.instanceMatrix.needsUpdate = true
      strings.geometry.attributes.position.needsUpdate = true
    },
    dispose() {
      stop()
      troupe.leave(actors)
      bin.empty()
    },
  }
}
const sign = { text: 'kite hour', at: new THREE.Vector3(KITES[0], 9, KITES[1]), kind: 'place' as const, reach: 160 }
