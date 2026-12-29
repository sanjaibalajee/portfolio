import * as THREE from 'three'
import { awayFrom, chance, createBin, smooth, turnTo, type Maker } from './festival-kit'
import { hand } from './games-keepsakes-tasks'
import { carriedMaterial, merged, tinted } from './props'

const BLUE = '#17479e'
const GREEN = '#1f7a52'

const ball = (colour: string, x: number, y: number, z: number, rx: number, ry: number, rz: number, tip = 0) =>
  tinted(new THREE.IcosahedronGeometry(1, 1).scale(rx, ry, rz).rotateX(tip).translate(x, y, z), colour)
const rod = (colour: string, from: [number, number, number], to: [number, number, number], r0: number, r1: number, sides = 6) => {
  const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)]
  const shape = new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), sides)
  shape.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()))
  const middle = a.add(b).multiplyScalar(0.5)
  return tinted(shape.translate(middle.x, middle.y, middle.z), colour)
}

/** Looks along +z. `hen` is the same bird, plain and brown, with better things to do. */
function bird(hen: boolean) {
  const [chest, back, wing] = hen ? ['#7c6a52', '#6b5a45', '#83715a'] : [BLUE, GREEN, '#9a8b6c']
  const neck = hen ? '#4f7a5c' : BLUE
  const parts = [
    ball(chest, 0, 0.5, 0.1, 0.13, 0.15, 0.2, -0.3), ball(back, 0, 0.5, -0.12, 0.13, 0.13, 0.24, 0.1),
    ball(wing, 0.1, 0.51, -0.08, 0.05, 0.1, 0.2, 0.1), ball(wing, -0.1, 0.51, -0.08, 0.05, 0.1, 0.2, 0.1),
    rod(neck, [0, 0.58, 0.2], [0, 0.78, 0.27], 0.085, 0.052), rod(neck, [0, 0.77, 0.268], [0, 0.98, 0.25], 0.052, 0.036),
    ball(neck, 0, 1.01, 0.265, 0.042, 0.045, 0.055), rod('#d8d2c0', [0, 1.005, 0.31], [0, 0.99, 0.37], 0.014, 0.003, 5),
    ball('#f1efe6', 0.036, 1.015, 0.275, 0.01, 0.018, 0.026), ball('#f1efe6', -0.036, 1.015, 0.275, 0.01, 0.018, 0.026),
    ...[-1, 1].flatMap(side => [rod('#8a7a62', [side * 0.06, 0.4, 0.02], [side * 0.065, 0.02, 0.05], 0.018, 0.012, 5), rod('#8a7a62', [side * 0.065, 0.015, 0], [side * 0.065, 0.015, 0.12], 0.01, 0.006, 4)]),
    ...[-0.4, -0.13, 0.13, 0.4].flatMap(lean => [rod(neck, [0, 1.05, 0.26], [Math.sin(lean) * 0.1, 1.05 + Math.cos(lean) * 0.1, 0.24], 0.003, 0.003, 3), ball(hen ? '#6b5a45' : '#1d66a8', Math.sin(lean) * 0.1, 1.05 + Math.cos(lean) * 0.1, 0.24, 0.013, 0.013, 0.006)]),
  ]
  if (hen) parts.push(ball('#5b4c3a', 0, 0.44, -0.38, 0.07, 0.035, 0.2, -0.15))
  return merged(parts)
}

/** The train as it is dragged about: long, narrow and heavy. */
function train() {
  return merged([
    ball('#2c7a49', 0, 0.42, -0.5, 0.1, 0.06, 0.34, -0.22), ball('#3a8a45', 0, 0.24, -0.98, 0.12, 0.045, 0.36, -0.28),
    ...Array.from({ length: 9 }, (_, i) => ball(i % 2 ? '#1d8fa0' : '#c79a3a', Math.sin(i * 2.4) * 0.09, 0.4 - i * 0.034, -0.55 - i * 0.09, 0.02, 0.012, 0.03)),
  ])
}

/** The fan, standing in the plane behind him, one petal of colour per feather and an eye on each. */
function fan(rows: number, across: number) {
  const parts: THREE.BufferGeometry[] = []
  const leaf = (turn: number, from: number, to: number, wide: number, z: number, colour: string) => {
    const [s, c] = [Math.sin(turn), Math.cos(turn)]
    const at = (r: number, side: number) => [s * r + c * side, c * r - s * side, z]
    const shape = new THREE.BufferGeometry()
    const mid = from + (to - from) * 0.72
    shape.setAttribute('position', new THREE.Float32BufferAttribute([...at(from, 0), ...at(mid, wide), ...at(mid, -wide), ...at(mid, wide), ...at(to, 0), ...at(mid, -wide)], 3))
    shape.computeVertexNormals()
    parts.push(tinted(shape, colour))
  }
  const eye = (turn: number, r: number, size: number, z: number) => {
    const spot = (colour: string, scale: number, lift: number) => parts.push(tinted(new THREE.CircleGeometry(size * scale, 8).scale(0.82, 1, 1).rotateZ(-turn).translate(Math.sin(turn) * r, Math.cos(turn) * r, z + lift), colour))
    spot('#b98a2e', 1, 0.004)
    spot('#1fa0ac', 0.68, 0.007)
    spot('#1b2a80', 0.36, 0.01)
  }
  for (let row = 0; row < rows; row++) {
    const reach = 1.42 - row * 0.3
    const many = across - row * 3
    for (let i = 0; i < many; i++) {
      const turn = ((i + 0.5 + (row % 2) * 0.5) / many - 0.5) * 3.5
      if (Math.abs(turn) > 1.72) continue
      leaf(turn, 0.1, reach + 0.1, 0.105 - row * 0.012, row * 0.014, ['#2f7f3f', '#3c8f4a', '#2a8468', '#4f9a3e'][(i + row) % 4])
      eye(turn, reach - 0.05, 0.075 - row * 0.008, row * 0.014)
    }
  }
  parts.push(tinted(new THREE.CircleGeometry(0.34, 14).translate(0, 0.12, rows * 0.014 + 0.012), '#1f6f6a'))
  return merged(parts)
}

/** Seconds between changes of mind. */
const LEG = 17

/** A peacock on the lawn for ten minutes or so, and a peahen who has seen it before. */
export const peacockShow: Maker = ({ stage, of }, event) => {
  const { player, bus } = stage
  const bin = createBin(stage)
  const paint = carriedMaterial()
  const cock = bin.add(new THREE.Group(), 'peacock')
  const body = new THREE.Mesh(bird(false), paint)
  const tail = new THREE.Mesh(train(), paint)
  const show = new THREE.Mesh(fan(of(3, 4, 4), of(17, 21, 23)), paint)
  show.position.set(0, 0.5, -0.24)
  show.rotation.x = -0.16
  cock.add(body, tail, show)
  const hen = bin.add(new THREE.Mesh(bird(true), paint), 'peahen')
  for (const mesh of [body, show, hen]) mesh.castShadow = stage.tier !== 'low'
  const [cx, cz] = event.at
  /** Where he is on each leg of his walk: the same for everybody, so two visitors see one bird. */
  const stop = (leg: number, bold: number) => {
    const turn = chance(leg * 1.9 + (event.seed % 500)) * Math.PI * 2
    const r = 2 + chance(leg * 3.3 + bold) * 6
    return [cx + Math.cos(turn) * r, cz + Math.sin(turn) * r] as const
  }
  const pace = (at: number, bold: number) => {
    const leg = Math.floor(at / LEG)
    const part = (at / LEG - leg) * LEG
    const [from, to] = [stop(leg - 1, bold), stop(leg, bold)]
    const walk = smooth(part, 0, 7)
    return { x: from[0] + (to[0] - from[0]) * walk, z: from[1] + (to[1] - from[1]) * walk, yaw: Math.atan2(to[0] - from[0], to[1] - from[1]), walking: part < 6.6, leg, part }
  }
  let open = 0
  let shy = 0
  let calm = 0
  let yaw = 0
  let noted = false
  const heard = bus.on('sound', ({ kind }) => {
    if (kind !== 'shutter' || noted || open < 0.7 || awayFrom(stage, cock.position.x, cock.position.z) > 25) return
    noted = true
    bus.emit('say', { text: 'good picture. he knows.', tone: 'good' })
  })

  return {
    update(delta, at) {
      const length = (event.to - event.from) / 1000
      const here = smooth(at, -2, 1.5) * (1 - smooth(at, length + 6, length + 12))
      cock.visible = hen.visible = here > 0.01
      if (!cock.visible) return
      const he = pace(Math.max(0, at), 0)
      const away = awayFrom(stage, cock.position.x, cock.position.z)
      // Running at him ends the performance. Standing about quietly is applause.
      if (away < 9 && player.speed > 3.2) shy = 6
      else if (away < 2.6) shy = Math.max(shy, 2.5)
      shy = Math.max(0, shy - delta)
      const wants = !shy && !he.walking && he.leg % 2 === 0 && at < length
      open += ((wants ? 1 : 0) - open) * (1 - Math.exp(-(wants ? 1.3 : 2.4) * delta))
      const dart = shy > 0 ? smooth(shy, 0, 2) * 1.6 : 0
      const [fx, fz] = [cock.position.x - player.position.x, cock.position.z - player.position.z]
      const flee = Math.hypot(fx, fz) || 1
      cock.position.set(he.x + (fx / flee) * dart, 0, he.z + (fz / flee) * dart)
      // When he opens up it is always, somehow, in your direction.
      const towards = open > 0.15 && away < 40 ? Math.atan2(player.position.x - he.x, player.position.z - he.z) : he.yaw
      yaw = turnTo(yaw, towards, 1 - Math.exp(-2.2 * delta))
      cock.rotation.y = yaw
      const step = stage.still ? 0 : stage.time
      cock.scale.setScalar(1.12 * here)
      body.rotation.x = he.walking ? Math.sin(step * 7) * 0.035 : 0
      body.position.y = he.walking ? Math.abs(Math.sin(step * 3.5)) * 0.015 : 0
      const spread = smooth(open, 0.04, 0.96)
      show.visible = spread > 0.02
      show.scale.set(0.08 + 0.92 * spread, 0.35 + 0.65 * spread, 1)
      // A slow shiver of the feathers, which is the whole point of them.
      show.rotation.y = stage.still ? 0 : Math.sin(step * 5.5) * 0.035 * spread
      tail.visible = spread < 0.6
      tail.scale.set(1, 1, 1 - spread * 0.7)

      const she = pace(Math.max(0, at) + 9, 40)
      hen.position.set(she.x + 3.2, 0, she.z - 2.2)
      hen.rotation.y = she.yaw
      hen.scale.setScalar(0.92 * here)
      hen.rotation.x = she.walking ? 0 : 0.22 * Math.max(0, Math.sin(step * 1.7))

      if (away < 13 && player.speed < 0.3 && player.enabled && !shy && at > 2 && at < length) calm += delta
      else calm = Math.max(0, calm - delta * 0.5)
      if (calm > 9) hand(stage, 'feather', 'he has decided you are furniture. he left a feather.')
    },
    dispose() {
      heard()
      bin.empty()
    },
  }
}
