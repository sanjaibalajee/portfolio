import * as THREE from 'three'
import { random } from './geo'
import { tileUv, type Tile } from './land-leaves'

type Three = [number, number, number]
type Bend = [lean: number, tinted: number, flutter: number]

export type Model = {
  geometry: THREE.BufferGeometry
  /** Furthest the leaves get from the trunk, and how tall it stands, at size 1. */
  reach: number
  height: number
  /** Height of the middle of the leaves. */
  crown: number
  /** How thick the trunk is where you would walk into it. */
  trunk: number
}

const UP = new THREE.Vector3(0, 1, 0)
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)

/** Gathers limbs, leaf cards and fronds into one mesh. */
class Sprig {
  private position: number[] = []
  private normal: number[] = []
  private uv: number[] = []
  private colour: number[] = []
  private bend: number[] = []
  private index: number[] = []
  private leafy = 0
  private leaves = 0

  constructor(private tall: number) {}

  private point(at: THREE.Vector3, normal: THREE.Vector3, uv: [number, number], colour: Three, bend: Bend) {
    this.position.push(at.x, at.y, at.z)
    this.normal.push(normal.x, normal.y, normal.z)
    this.uv.push(...uv)
    this.colour.push(...colour)
    this.bend.push(...bend)
    return this.position.length / 3 - 1
  }

  private lean = (y: number) => Math.max(0, Math.min(1, y / this.tall))

  /** A tapering limb along a bent path. `palm` picks the ringed bark. */
  tube(path: THREE.Vector3[], radii: number[], sides: number, colour: Three, palm = false) {
    const rings: number[][] = []
    path.forEach((at, i) => {
      const along = path[Math.min(path.length - 1, i + 1)].clone().sub(path[Math.max(0, i - 1)]).normalize()
      const a = v3().crossVectors(along, Math.abs(along.z) > 0.9 ? v3(1) : v3(0, 0, 1)).normalize()
      const b = v3().crossVectors(along, a)
      const ring: number[] = []
      for (let k = 0; k <= sides; k++) {
        const angle = (k / sides) * Math.PI * 2
        const out = a.clone().multiplyScalar(Math.cos(angle)).addScaledVector(b, Math.sin(angle))
        const uv = tileUv('bark', (palm ? 0.5 : 0) + (k / sides) * 0.5, (i / (path.length - 1)) % 1.001)
        ring.push(this.point(at.clone().addScaledVector(out, radii[i]), out, uv, colour, [this.lean(at.y), 0, 0]))
      }
      rings.push(ring)
    })
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < sides; k++) {
      const [a, b, c, d] = [rings[i][k], rings[i][k + 1], rings[i + 1][k], rings[i + 1][k + 1]]
      this.index.push(a, c, b, b, c, d)
    }
  }

  /** A flat card of leaves. `heart` is the middle of the crown: corners are lit as if they lay on a ball around it. */
  card(centre: THREE.Vector3, right: THREE.Vector3, up: THREE.Vector3, tile: Tile, colour: Three, heart: THREE.Vector3, tinted = 1, flutter = 1) {
    const corners = [[-1, -1, 0, 1], [1, -1, 1, 1], [1, 1, 1, 0], [-1, 1, 0, 0]].map(([a, b, u, v]) => {
      const at = centre.clone().addScaledVector(right, a).addScaledVector(up, b)
      const normal = at.clone().sub(heart).normalize().multiplyScalar(0.75).add(v3(0, 0.3, 0)).normalize()
      return this.point(at, normal, tileUv(tile, u, v), colour, [this.lean(at.y), tinted, flutter])
    })
    this.index.push(corners[0], corners[1], corners[2], corners[0], corners[2], corners[3])
    this.leafy += centre.y
    this.leaves++
  }

  /** A palm frond: a spine with a leaf either side, folded down a little along the middle. */
  frond(spine: THREE.Vector3[], wide: number, colour: Three, heart: THREE.Vector3) {
    const rows = spine.map((at, i) => {
      const along = spine[Math.min(spine.length - 1, i + 1)].clone().sub(spine[Math.max(0, i - 1)]).normalize()
      const across = v3().crossVectors(along, UP).normalize()
      const t = i / (spine.length - 1)
      const half = wide * (0.55 + 0.45 * Math.sin(Math.min(1, t * 1.4 + 0.1) * Math.PI * 0.6))
      const drop = v3().crossVectors(across, along).multiplyScalar(half * 0.38)
      return [-1, 0, 1].map(side => {
        const p = at.clone().addScaledVector(across, side * half)
        if (side) p.sub(drop)
        const normal = p.clone().sub(heart).normalize().multiplyScalar(0.5).add(v3(0, 0.7, 0)).normalize()
        return this.point(p, normal, tileUv('frond', t * 0.97, (side + 1) / 2), colour, [this.lean(at.y), 1, 0.4 + t])
      })
    })
    for (let i = 0; i + 1 < rows.length; i++) for (const k of [0, 1]) {
      const [a, b, c, d] = [rows[i][k], rows[i][k + 1], rows[i + 1][k], rows[i + 1][k + 1]]
      this.index.push(a, b, c, b, d, c)
    }
    this.leafy += spine[Math.floor(spine.length / 2)].y
    this.leaves++
  }

  ball(at: THREE.Vector3, radius: number, colour: Three) {
    const shape = new THREE.OctahedronGeometry(radius, 1)
    const positions = shape.getAttribute('position')
    for (let i = 0; i < positions.count; i++) {
      const out = v3().fromBufferAttribute(positions, i)
      this.index.push(this.point(out.clone().add(at), out.normalize(), tileUv('bark', 0.6, 0.5), colour, [this.lean(at.y), 0, 0]))
    }
    shape.dispose()
  }

  build(trunk: number): Model {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colour, 3))
    geometry.setAttribute('bend', new THREE.Float32BufferAttribute(this.bend, 3))
    geometry.setIndex(this.index)
    let [reach, height] = [0, 0]
    for (let i = 0; i < this.position.length; i += 3) {
      reach = Math.max(reach, Math.hypot(this.position[i], this.position[i + 2]))
      height = Math.max(height, this.position[i + 1])
    }
    return { geometry, reach, height, crown: this.leaves ? this.leafy / this.leaves : height / 2, trunk }
  }
}

type Clump = [x: number, y: number, z: number, radius: number]
type CrownOptions = { cards: number; size: number; tile: Tile; tone: Three; squash?: number; open?: number }

/** Leaf cards over the outside of a few overlapping clumps: lighter on top, darker inside and underneath. */
function crown(sprig: Sprig, clumps: Clump[], next: () => number, { cards, size, tile, tone, squash = 0.75, open = 0.5 }: CrownOptions) {
  const total = clumps.reduce((sum, c) => sum + c[3] ** 2, 0)
  const low = Math.min(...clumps.map(c => c[1] - c[3] * squash))
  const high = Math.max(...clumps.map(c => c[1] + c[3] * squash))
  const heart = v3(0, low + (high - low) * 0.3, 0)
  for (const [cx, cy, cz, radius] of clumps) {
    const count = Math.max(3, Math.round((cards * radius ** 2) / total))
    for (let i = 0; i < count; i++) {
      const rise = 1 - (2 * (i + 0.5)) / count
      // The underside of a crown is mostly air and branches.
      if (rise < -0.35 && next() < open) continue
      const turn = i * 2.39996 + next() * 2
      const flat = Math.sqrt(1 - rise * rise)
      const out = v3(Math.cos(turn) * flat, rise, Math.sin(turn) * flat)
      const far = radius * (0.66 + next() * 0.36)
      const at = v3(cx + out.x * far, cy + out.y * far * squash, cz + out.z * far)
      const facing = out.clone().add(v3(next() - 0.5, next() - 0.2, next() - 0.5).multiplyScalar(0.9)).normalize()
      const right = v3().crossVectors(facing, Math.abs(facing.y) > 0.9 ? v3(1) : UP).normalize()
      const up = v3().crossVectors(right, facing)
      const spin = next() * Math.PI * 2
      const half = (size / 2) * (0.8 + next() * 0.45)
      const r = right.clone().multiplyScalar(Math.cos(spin)).addScaledVector(up, Math.sin(spin)).multiplyScalar(half)
      const u = up.clone().multiplyScalar(Math.cos(spin)).addScaledVector(right, -Math.sin(spin)).multiplyScalar(half)
      const shade = (0.52 + 0.48 * ((at.y - low) / (high - low))) * (0.86 + next() * 0.22) * (rise < 0 ? 0.82 : 1)
      const hue = (next() - 0.5) * 0.14
      sprig.card(at, r, u, tile, [tone[0] * shade * (1 + hue), tone[1] * shade, tone[2] * shade * (1 - hue)], heart)
    }
  }
}

/** A limb from one point to another that sags or lifts on the way, thinning as it goes. */
function limb(sprig: Sprig, from: THREE.Vector3, to: THREE.Vector3, thick: number, thin: number, lift: number, sides: number, colour: Three, steps = 3) {
  const path: THREE.Vector3[] = []
  const radii: number[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    path.push(from.clone().lerp(to, t).add(v3(0, Math.sin(t * Math.PI) * lift, 0)))
    radii.push(thick + (thin - thick) * t)
  }
  sprig.tube(path, radii, sides, colour)
}

const BARK: Three = [0.62, 0.5, 0.39]
const PALE_BARK: Three = [1.25, 1.12, 0.95]

/** Rain tree: a short thick trunk, a few great limbs, and a wide flat umbrella. About 11 m tall and 14 m across. */
function rainTree(seed: number, fine: boolean) {
  const next = random(seed)
  const sprig = new Sprig(11)
  const fork = v3(0.2 * (next() - 0.5), 3, 0.2 * (next() - 0.5))
  sprig.tube([v3(), v3(0.14, 0.5, 0.05), v3(0.2, 1.6, -0.06), fork, fork.clone().add(v3(0.1, 1.6, 0.1))], [0.5, 0.38, 0.33, 0.3, 0.12], fine ? 8 : 5, BARK)
  // The root flare.
  if (fine) for (let i = 0; i < 4; i++) {
    const angle = i * 1.57 + next()
    limb(sprig, v3(0.06, 0.9, 0), v3(Math.cos(angle) * 0.85, 0, Math.sin(angle) * 0.85), 0.2, 0.1, 0.05, 4, BARK, 1)
  }
  const clumps: Clump[] = [[0, 9.1, 0, 2.6]]
  const limbs = 5
  for (let i = 0; i < limbs; i++) {
    const angle = (i / limbs) * Math.PI * 2 + next() * 0.7
    const far = 4.4 + next() * 0.9
    const tip = v3(Math.cos(angle) * far, 7.3 + next() * 0.9, Math.sin(angle) * far)
    clumps.push([tip.x, tip.y + 0.5, tip.z, 2.5 + next() * 0.5])
    const elbow = fork.clone().lerp(tip, 0.5 + next() * 0.15).add(v3(0, 0.6 + next() * 0.8, 0))
    // Each great limb leaves the trunk at its own height, so the fork is a crotch and not a broom.
    const start = fork.clone().add(v3(Math.cos(angle) * 0.12, -0.7 * next(), Math.sin(angle) * 0.12))
    limb(sprig, start, elbow, 0.2, 0.13, 0.45, fine ? 5 : 3, BARK, 2)
    limb(sprig, elbow, tip, 0.13, 0.04, 0.4, fine ? 4 : 3, BARK, fine ? 2 : 1)
    const inner = v3(Math.cos(angle + 0.6) * 2.2, 8.4 + next() * 0.5, Math.sin(angle + 0.6) * 2.2)
    clumps.push([inner.x, inner.y, inner.z, 2.2 + next() * 0.4])
    if (fine) limb(sprig, elbow, inner, 0.1, 0.04, 0.3, 3, BARK, 1)
  }
  crown(sprig, clumps, next, { cards: fine ? 120 : 56, size: fine ? 2.7 : 3.6, tile: 'feather', tone: [1, 1, 0.95], squash: 0.5, open: 0.55 })
  return sprig.build(0.5)
}

/** Neem: a straighter trunk and a denser, rounder, darker head. About 10 m tall and 8 m across. */
function neemTree(seed: number, fine: boolean) {
  const next = random(seed)
  const sprig = new Sprig(10)
  const fork = v3(0.25 * (next() - 0.5), 3.6, 0.25 * (next() - 0.5))
  sprig.tube([v3(), v3(-0.08, 1.8, 0.06), fork], [0.34, 0.26, 0.22], fine ? 8 : 5, BARK)
  const clumps: Clump[] = [[0, 8.3, 0, 1.9], [0.3, 6.6, -0.2, 2.1]]
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + next()
    const far = 2.2 + next() * 0.6
    const tip = v3(Math.cos(angle) * far, 5.6 + next() * 1.6, Math.sin(angle) * far)
    clumps.push([tip.x, tip.y + 0.3, tip.z, 1.7 + next() * 0.5])
    limb(sprig, fork.clone().add(v3(0, -0.8 * next(), 0)), tip, 0.15, 0.05, 0.5, fine ? 5 : 3, BARK, fine ? 2 : 1)
  }
  limb(sprig, fork, v3(0, 7.6, 0), 0.17, 0.05, 0, 4, BARK, 2)
  crown(sprig, clumps, next, { cards: fine ? 100 : 48, size: fine ? 2.05 : 2.8, tile: 'spray', tone: [0.78, 0.92, 0.74], squash: 0.85, open: 0.35 })
  return sprig.build(0.34)
}

type PalmOptions = {
  tall: number
  lean: number
  thick: number[]
  bark: Three
  fronds: number
  long: number
  wide: number
  /** How far the oldest fronds hang below level, and the youngest stand above it, in radians. */
  hang: number
  stand: number
  droop: number
  tone: Three
  shaft?: number
  nuts?: boolean
}

function palm(seed: number, fine: boolean, o: PalmOptions) {
  const next = random(seed)
  const sprig = new Sprig(o.tall + 2)
  const path: THREE.Vector3[] = []
  const radii: number[] = []
  const steps = fine ? 7 : 4
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    path.push(v3(o.lean * t * t, o.tall * t, o.lean * 0.3 * Math.sin(t * 2.2)))
    radii.push(o.thick[0] + (o.thick[1] - o.thick[0]) * Math.min(1, t * 4) + (o.thick[2] - o.thick[1]) * t)
  }
  sprig.tube(path, radii, fine ? 8 : 5, o.bark, true)
  const top = path[steps].clone()
  if (o.shaft) {
    sprig.tube([top, top.clone().add(v3(0, o.shaft, 0))], [o.thick[2] * 1.15, o.thick[2] * 0.6], 6, [0.62, 0.9, 0.42])
    top.y += o.shaft * 0.8
  }
  const heart = top.clone().add(v3(0, -0.4, 0))
  const count = fine ? o.fronds : Math.ceil(o.fronds * 0.65)
  for (let i = 0; i < count; i++) {
    const turn = i * 2.39996 + next() * 0.4
    const age = i / (count - 1)
    const rise = o.stand - (o.stand + o.hang) * age + (next() - 0.5) * 0.2
    const long = o.long * (0.78 + next() * 0.3) * (0.8 + 0.2 * Math.sin(age * Math.PI))
    const spine: THREE.Vector3[] = []
    const segments = fine ? 5 : 3
    for (let k = 0; k <= segments; k++) {
      const t = k / segments
      const out = t * long * Math.cos(rise) * (1 - t * 0.08)
      spine.push(top.clone().add(v3(Math.cos(turn) * out, t * long * Math.sin(rise) - t * t * long * o.droop, Math.sin(turn) * out)))
    }
    const shade = 0.66 + next() * 0.3 + (1 - age) * 0.12
    sprig.frond(spine, o.wide * (fine ? 1 : 1.25), [o.tone[0] * shade, o.tone[1] * shade, o.tone[2] * shade], heart)
  }
  if (o.nuts && fine) for (let i = 0; i < 6; i++) {
    const angle = i * 1.05 + next()
    sprig.ball(top.clone().add(v3(Math.cos(angle) * 0.3, -0.35 - next() * 0.2, Math.sin(angle) * 0.3)), 0.15, [0.62, 0.78, 0.3])
  }
  return sprig.build(o.thick[0])
}

const coconut = (seed: number, fine: boolean) => palm(seed, fine, {
  tall: 11, lean: 1.5, thick: [0.3, 0.2, 0.15], bark: PALE_BARK, fronds: 18, long: 4.8, wide: 0.72,
  hang: 0.75, stand: 1.1, droop: 0.42, tone: [0.95, 1, 0.72], nuts: true,
})
const royal = (seed: number, fine: boolean) => palm(seed, fine, {
  tall: 8.6, lean: 0.1, thick: [0.34, 0.3, 0.22], bark: [1.5, 1.46, 1.38], fronds: 15, long: 3.7, wide: 0.66,
  hang: 0.55, stand: 1.2, droop: 0.5, tone: [0.9, 1, 0.78], shaft: 1.4,
})
const datePalm = (seed: number, fine: boolean) => palm(seed, fine, {
  tall: 4.6, lean: 0.2, thick: [0.4, 0.36, 0.34], bark: [1, 0.76, 0.54], fronds: 34, long: 3, wide: 0.4,
  hang: 0.9, stand: 1.35, droop: 0.2, tone: [0.82, 0.95, 0.84],
})

/** A stout little palm with big round fans on long stalks, as planted in the department gardens. */
function fanPalm(seed: number, fine: boolean) {
  const next = random(seed)
  const sprig = new Sprig(5)
  sprig.tube([v3(), v3(0, 1.3, 0), v3(0.05, 2.6, 0)], [0.26, 0.22, 0.25], fine ? 8 : 5, [0.9, 0.72, 0.52], true)
  const top = v3(0.05, 2.6, 0)
  const count = fine ? 28 : 16
  for (let i = 0; i < count; i++) {
    const turn = i * 2.39996 + next() * 0.5
    const age = i / (count - 1)
    const rise = 1.25 - age * 1.75
    const out = v3(Math.cos(turn) * Math.cos(rise), Math.sin(rise), Math.sin(turn) * Math.cos(rise))
    const stalk = 0.7 + next() * 0.4
    const hold = top.clone().addScaledVector(out, stalk)
    const across = v3().crossVectors(out, UP).normalize()
    if (fine) {
      const thin = across.clone().multiplyScalar(0.035)
      sprig.card(top.clone().addScaledVector(out, stalk / 2), thin, out.clone().multiplyScalar(stalk / 2), 'bark', [0.5, 0.75, 0.3], top, 0, 0.2)
    }
    const size = 0.5 + next() * 0.14
    const lie = out.clone().multiplyScalar(0.8).addScaledVector(v3().crossVectors(across, out), -0.25 - age * 0.3).normalize()
    const shade = 0.68 + next() * 0.3
    sprig.card(hold.clone().addScaledVector(lie, size), across.multiplyScalar(size), lie.multiplyScalar(size), 'fan', [0.86 * shade, shade, 0.74 * shade], top, 1, 0.5)
  }
  return sprig.build(0.3)
}

/** Casuarina: tall, narrow and feathery, with needles that hang. */
function casuarina(seed: number, fine: boolean) {
  const next = random(seed)
  const sprig = new Sprig(13)
  sprig.tube([v3(), v3(0.1, 4, 0), v3(-0.05, 9, 0.1), v3(0, 13, 0)], [0.22, 0.16, 0.09, 0.02], fine ? 6 : 4, [0.7, 0.58, 0.46])
  const tiers = fine ? 11 : 7
  for (let tier = 0; tier < tiers; tier++) {
    const t = tier / (tiers - 1)
    const y = 2.6 + t * 9.6
    const long = 2.7 - t * 1.9
    for (let i = 0; i < (fine ? 5 : 4); i++) {
      const turn = tier * 1.3 + (i / (fine ? 5 : 4)) * Math.PI * 2 + next() * 0.5
      const out = v3(Math.cos(turn), 0.25, Math.sin(turn)).normalize()
      const across = v3().crossVectors(out, UP).normalize().multiplyScalar(0.9 * (1 - t * 0.5))
      const shade = (0.55 + 0.45 * t) * (0.85 + next() * 0.3)
      // Hung from its top edge, which runs out along the branch.
      const centre = v3(0, y, 0).addScaledVector(out, long * 0.55).add(v3(0, -0.7, 0))
      sprig.card(centre, out.clone().multiplyScalar(long * 0.55), v3(0, 0.95, 0).addScaledVector(across, 0.25), 'wisp', [0.7 * shade, 0.84 * shade, 0.76 * shade], v3(0, y - 1, 0), 1, 1)
    }
  }
  return sprig.build(0.22)
}

/** Bougainvillea left to itself: arching canes, more colour than leaf. */
function bougainvillea(seed: number, fine: boolean) {
  const next = random(seed)
  const sprig = new Sprig(2.2)
  const heart = v3(0, 0.5, 0)
  const canes = fine ? 11 : 7
  for (let i = 0; i < canes; i++) {
    const turn = i * 2.39996 + next()
    const far = 0.9 + next() * 0.8
    for (let k = 1; k <= 3; k++) {
      const t = k / 3
      const at = v3(Math.cos(turn) * far * t, 0.3 + Math.sin(t * 2.2) * (1.2 + next() * 0.5), Math.sin(turn) * far * t)
      const facing = at.clone().sub(heart).normalize().add(v3(next() - 0.5, next() - 0.5, next() - 0.5).multiplyScalar(0.8)).normalize()
      const right = v3().crossVectors(facing, UP).normalize().multiplyScalar(0.48 + next() * 0.2)
      const up = v3().crossVectors(right, facing).normalize().multiplyScalar(0.48 + next() * 0.2)
      const shade = 0.7 + next() * 0.4
      if ((i + k) % 3 === 0) sprig.card(at, right, up, 'leaves', [0.2 * shade, 0.36 * shade, 0.1 * shade], heart, 0, 1)
      else sprig.card(at, right, up, 'bract', [shade, shade, shade], heart, 1, 1)
    }
  }
  return sprig.build(0)
}

/** Thorn scrub: many thin stems and a thin, flat-topped spread of fine leaf. */
function scrub(seed: number, fine: boolean) {
  const next = random(seed)
  const sprig = new Sprig(2.6)
  const clumps: Clump[] = []
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + next()
    const tip = v3(Math.cos(angle) * (0.8 + next() * 0.7), 1.5 + next() * 0.8, Math.sin(angle) * (0.8 + next() * 0.7))
    clumps.push([tip.x, tip.y, tip.z, 0.75 + next() * 0.3])
    if (fine) limb(sprig, v3(0, 0, 0), tip, 0.05, 0.015, -0.25, 3, [0.4, 0.32, 0.25], 2)
  }
  crown(sprig, clumps, next, { cards: fine ? 30 : 18, size: 1.15, tile: 'spray', tone: [0.85, 0.9, 0.7], squash: 0.6, open: 0.6 })
  return sprig.build(0)
}

function bush(seed: number, fine: boolean) {
  const sprig = new Sprig(1.2)
  crown(sprig, [[0, 0.55, 0, 0.75], [0.5, 0.45, 0.2, 0.5], [-0.4, 0.4, -0.3, 0.5]], random(seed), { cards: fine ? 30 : 16, size: 0.85, tile: 'leaves', tone: [1, 1, 1], squash: 0.72, open: 0 })
  return sprig.build(0)
}

/** Thin, many-stemmed shade trees, as over the food yard: several leaning trunks and a light, open head. */
function grove(seed: number, fine: boolean) {
  const next = random(seed)
  const sprig = new Sprig(7)
  const clumps: Clump[] = []
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2 + next()
    const far = 1 + next() * 1.3
    const tip = v3(Math.cos(angle) * far, 4.6 + next() * 1.4, Math.sin(angle) * far)
    clumps.push([tip.x, tip.y + 0.4, tip.z, 1.5 + next() * 0.4])
    // Each stem goes up before it goes out.
    const foot = v3(Math.cos(angle) * 0.2, 0, Math.sin(angle) * 0.2)
    const knee = v3(tip.x * 0.22 + (next() - 0.5) * 0.3, 2 + next() * 0.6, tip.z * 0.22 + (next() - 0.5) * 0.3)
    const path = fine ? [foot, foot.clone().lerp(knee, 0.5).add(v3(0, 0.1, 0)), knee, knee.clone().lerp(tip, 0.55).add(v3(0, 0.35, 0)), tip] : [foot, knee, tip]
    sprig.tube(path, path.map((_, k) => 0.085 - (0.055 * k) / (path.length - 1)), fine ? 5 : 3, [0.5, 0.44, 0.36])
  }
  crown(sprig, clumps, next, { cards: fine ? 60 : 30, size: fine ? 1.8 : 2.3, tile: 'feather', tone: [0.92, 1, 0.8], squash: 0.6, open: 0.6 })
  return sprig.build(0.2)
}

export const TREES = ['rain', 'rain2', 'neem', 'neem2', 'grove', 'coconut', 'royal', 'fan', 'date', 'casuarina'] as const
export const SHRUBS = ['bougainvillea', 'scrub', 'bush'] as const
export type Species = (typeof TREES)[number] | (typeof SHRUBS)[number]

const GROW: Record<Species, (fine: boolean) => Model> = {
  rain: fine => rainTree(1, fine), rain2: fine => rainTree(7, fine), neem: fine => neemTree(2, fine), neem2: fine => neemTree(9, fine),
  grove: fine => grove(4, fine), coconut: fine => coconut(21, fine), royal: fine => royal(22, fine), fan: fine => fanPalm(23, fine),
  date: fine => datePalm(24, fine), casuarina: fine => casuarina(25, fine),
  bougainvillea: fine => bougainvillea(26, fine), scrub: fine => scrub(27, fine), bush: fine => bush(5, fine),
}

/** Builds one plant. `fine` is the full model; without it, fewer and larger leaves for slower machines. */
export const growModel = (kind: Species, fine: boolean) => GROW[kind](fine)

/** How far the leaves of each plant reach at size 1, for sizing one to a crown seen from the air. */
export const SPREAD: Record<Species, number> = {
  rain: 7, rain2: 7, neem: 4.2, neem2: 4.2, grove: 3.4, coconut: 4.4, royal: 3.2, fan: 1.7, date: 2.8, casuarina: 2.6,
  bougainvillea: 1.9, scrub: 2.1, bush: 1.1,
}
