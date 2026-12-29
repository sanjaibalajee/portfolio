import * as THREE from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'

type Glow = 'head' | 'tail' | 'cabin' | 'sign' | 'left' | 'right'
export type Finish = {
  colour: THREE.ColorRepresentation
  /** 1 takes the vehicle's own paint, 2 its second colour (a stripe, or somebody's shirt). */
  tint?: 1 | 2
  gloss?: number
  glow?: Glow
  /** Turns about this point: [x, y, z, turns per metre travelled in radians]. */
  hub?: [number, number, number, number]
  /** `extra` parts only show on some vehicles, `steer` parts turn with the handlebars, `pedal` parts with the feet, `rider` parts only show
   * when somebody is driving, and `lift` parts swing up. */
  role?: Role
  /** Lettering goes on it, or you can see in through it. */
  special?: 'plate' | 'glass'
}
type Role = 'extra' | 'steer' | 'pedal' | 'rider' | 'lift'
export type Spot = [number, number, number]
/** A side view: how far forward, how high. */
export type Outline = [number, number][]

const GLOWS: Glow[] = ['head', 'tail', 'cabin', 'sign', 'left', 'right']
const ROLES: Role[] = ['extra', 'steer', 'pedal', 'rider', 'lift']

export const TYRE: Finish = { colour: '#161616' }
export const STEEL: Finish = { colour: '#9da3a6', gloss: 0.5 }
export const BLACK: Finish = { colour: '#1a1b1d', gloss: 0.15 }
export const GLASS: Finish = { colour: '#141c22', gloss: 1, special: 'glass' }
export const PAINT: Finish = { colour: '#ffffff', tint: 1, gloss: 0.42 }
export const STRIPE: Finish = { colour: '#ffffff', tint: 2, gloss: 0.42 }
export const CLOTH: Finish = { colour: '#ffffff', tint: 2 }
export const HEAD: Finish = { colour: '#f2f1ea', glow: 'head', gloss: 0.6 }
export const TAIL: Finish = { colour: '#a3150f', glow: 'tail', gloss: 0.4 }
export const INDICATOR: Finish = { colour: '#d9781a', gloss: 0.4 }
export const PLATE: Finish = { colour: '#e9e7dc', special: 'plate' }
export const YELLOW_PLATE: Finish = { colour: '#e5b428', special: 'plate' }
export const SKIN: Finish = { colour: '#7a4a2e' }
export const HAIR: Finish = { colour: '#15110f' }
export const TROUSERS: Finish = { colour: '#2b3038' }

/** Everything the graphics card needs to know about one model, a few bytes a corner. */
export type Shape = { position: Float32Array; normal: Int8Array; aPaint: Uint8Array; aSort: Uint8Array; aHub: Float32Array }
type Part = { geometry: THREE.BufferGeometry; finish: Finish; uv: ArrayLike<number> | null }

/** Which way each corner of a rounded box points from the corner of the box inside it, and whose corner that is. The same at any size. */
type Corners = { towards: Float64Array; sign: Float64Array }
const cornersOf = new Map<number, Corners>()
const corners = (segments: number) => {
  const known = cornersOf.get(segments)
  if (known) return known
  const across = segments * 2 + 1
  const unit = new THREE.BoxGeometry(1, 1, 1, across, across, across).toNonIndexed().getAttribute('position').array
  const made: Corners = { towards: new Float64Array(unit.length), sign: new Float64Array(unit.length) }
  const v = new THREE.Vector3()
  for (let i = 0; i < unit.length; i += 3) {
    for (let k = i; k < i + 3; k++) made.sign[k] = Math.sign(unit[k])
    v.set(...([0, 1, 2].map(k => unit[i + k] - Math.sign(unit[i + k]) * (0.5 / across)) as Spot)).normalize().toArray(made.towards, i)
  }
  cornersOf.set(segments, made)
  return made
}

/** The same solid as three's own `RoundedBoxGeometry`, in a tenth of the time: it works all of the above out afresh for each, and its place on a picture. */
function rounded(w: number, h: number, d: number, segments: number, radius: number) {
  const { towards, sign } = corners(segments)
  const position = new Float32Array(towards.length)
  const inner = [w / 2 - radius, h / 2 - radius, d / 2 - radius]
  for (let i = 0; i < position.length; i++) position[i] = inner[i % 3] * sign[i] + towards[i] * radius
  return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(position, 3)).setAttribute('normal', new THREE.BufferAttribute(new Float32Array(towards), 3))
}

/**
 * Builds one vehicle out of simple solids. Models face +z here and are turned round to face -z at the end.
 * The same drawing gives two models: a fine one for close by, and a plain one, with far fewer corners and
 * none of the small parts, for further off and for slow devices.
 */
export class Model {
  private parts: Part[] = []
  /** What has been asked for but not made: the design is read in one go, and its solids are then made one by one. */
  private waiting: (() => void)[] = []
  /** Where the driver's head is, for seeing them through the glass, and the distance between rows of seats behind. */
  driver: Spot | null = null
  rows = 0

  constructor(readonly fine: boolean) {}

  private later(make: () => void) {
    this.waiting.push(make)
  }

  add(geometry: THREE.BufferGeometry, finish: Finish) {
    this.later(() => this.keep(geometry, finish))
  }

  private keep(geometry: THREE.BufferGeometry, finish: Finish) {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry
    this.parts.push({ geometry: flat, finish, uv: finish.special === 'plate' ? flat.getAttribute('uv')?.array ?? null : null })
  }

  /** Too small to matter on a plain model. */
  private trifle({ glow, special }: Finish, a: number, b: number, c: number) {
    if (this.fine || glow || special) return false
    const [, middle, most] = [a, b, c].sort((p, q) => p - q)
    return middle < 0.055 || most < 0.17
  }

  box(finish: Finish, x: number, y: number, z: number, w: number, h: number, d: number, pitch = 0, yaw = 0) {
    if (this.trifle(finish, w, h, d)) return
    this.later(() => this.keep(new THREE.BoxGeometry(w, h, d).rotateX(pitch).rotateY(yaw).translate(x, y, z), finish))
  }

  soft(finish: Finish, x: number, y: number, z: number, w: number, h: number, d: number, round = 0.06, pitch = 0) {
    if (!this.fine) return this.box(finish, x, y, z, w, h, d, pitch)
    this.later(() => this.keep(rounded(w, h, d, Math.max(w, h, d) > 0.8 ? 2 : 1, Math.min(round, w / 2.01, h / 2.01, d / 2.01)).rotateX(pitch).translate(x, y, z), finish))
  }

  ball(finish: Finish, x: number, y: number, z: number, w: number, h = w, d = w, detail = 9) {
    if (this.trifle(finish, w * 2, h * 2, d * 2)) return
    const round = this.fine ? detail : 5
    this.later(() => this.keep(new THREE.SphereGeometry(1, round, Math.ceil(round * 0.7)).scale(w, h, d).translate(x, y, z), finish))
  }

  bar(finish: Finish, from: Spot, to: Spot, radius: number, end = radius, sides = 6) {
    const a = new THREE.Vector3(...from)
    const b = new THREE.Vector3(...to)
    const length = a.distanceTo(b)
    if (!this.fine && (radius < 0.014 || length < 0.12)) return
    this.later(() => {
      const geometry = new THREE.CylinderGeometry(end, radius, length, this.fine ? sides : 3, 1, !this.fine)
      geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()))
      this.keep(geometry.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), finish)
    })
  }

  bars(finish: Finish, points: Spot[], radius: number, sides = 6) {
    for (let i = 1; i < points.length; i++) this.bar(finish, points[i - 1], points[i], radius, radius, sides)
  }

  /** The same thing on both sides. */
  pair(draw: (side: 1 | -1) => void) {
    draw(1)
    draw(-1)
  }

  /** A side view stretched across the vehicle, with rounded edges. `shape` pulls the sides in or out afterwards. */
  shell(finish: Finish, outline: Outline, width: number, round = 0.06, shape?: (point: THREE.Vector3) => void) {
    this.later(() => {
      const [bevel, depth] = [round > (this.fine ? 0 : 0.045), Math.max(0.002, width - round * 2)]
      const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(z, y))), {
        depth, bevelEnabled: bevel, bevelSize: round, bevelOffset: -round, bevelThickness: round, bevelSegments: this.fine ? 2 : 1,
      }).translate(0, 0, -depth / 2).scale(1, 1, bevel || !round ? 1 : width / depth).rotateY(-Math.PI / 2)
      const positions = geometry.getAttribute('position')
      const point = new THREE.Vector3()
      if (shape) for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i)
        shape(point)
        positions.setXYZ(i, point.x, point.y, point.z)
      }
      this.keep(toCreasedNormals(geometry, 0.65), finish)
    })
  }

  /** A flat pane lying along a slope seen from the side. */
  pane(finish: Finish, [z0, y0]: [number, number], [z1, y1]: [number, number], width: number, x = 0, thick = 0.02) {
    const length = Math.hypot(z1 - z0, y1 - y0)
    this.box(finish, x, (y0 + y1) / 2, (z0 + z1) / 2, width, length, thick, Math.atan2(z1 - z0, y1 - y0))
  }

  /** A tyre and its rim. `turns` marks the ones that steer. */
  wheel(x: number, z: number, radius: number, width: number, { steer = false, spokes = 0, rim = STEEL }: { steer?: boolean; spokes?: number; rim?: Finish } = {}) {
    const hub: Finish['hub'] = [x, radius, z, 1 / radius]
    const role = steer ? 'steer' as const : undefined
    const at = (make: () => THREE.BufferGeometry, finish: Finish) => this.later(() => this.keep(make().translate(x, radius, z), { ...finish, hub, role }))
    if (!this.fine && spokes) {
      // Mostly air: a hoop and three spokes will do.
      at(() => new THREE.TorusGeometry(radius - width / 2, width / 2, 3, 11).rotateY(Math.PI / 2), TYRE)
      for (let i = 0; i < 3; i++) at(() => new THREE.BoxGeometry(0.014, radius * 2 - width * 2, 0.02).rotateX((i / 3) * Math.PI), rim)
      return
    }
    if (!this.fine) {
      at(() => new THREE.CylinderGeometry(radius, radius, width, 8).rotateZ(Math.PI / 2), TYRE)
      at(() => new THREE.CylinderGeometry(radius * 0.6, radius * 0.6, width * 1.04, 5).rotateZ(Math.PI / 2), { colour: '#6d7276', gloss: 0.3 })
      return
    }
    if (spokes) {
      at(() => new THREE.TorusGeometry(radius - width / 2, width / 2, 6, 22).rotateY(Math.PI / 2), TYRE)
      at(() => new THREE.TorusGeometry(radius - width * 1.15, width * 0.28, 4, 22).rotateY(Math.PI / 2), rim)
      at(() => new THREE.CylinderGeometry(0.03, 0.03, 0.09, 8).rotateZ(Math.PI / 2), rim)
      for (let i = 0; i < spokes; i++) {
        at(() => new THREE.BoxGeometry(spokes > 6 ? 0.006 : 0.028, radius * 2 - width * 2, spokes > 6 ? 0.006 : 0.045)
          .rotateX((i / spokes) * Math.PI), rim)
      }
      return
    }
    const tread = [[0.62, -0.5], [0.94, -0.5], [1, -0.34], [1, 0.34], [0.94, 0.5], [0.62, 0.5]]
    at(() => new THREE.LatheGeometry(tread.map(([r, h]) => new THREE.Vector2(r * radius, h * width)), 18).rotateZ(Math.PI / 2), TYRE)
    at(() => new THREE.CylinderGeometry(radius * 0.64, radius * 0.64, width * 0.72, 14).rotateZ(Math.PI / 2), { colour: '#6d7276', gloss: 0.3 })
    // Five slots and a hub cap, so you can see it turning.
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2
      at(() => new THREE.BoxGeometry(width * 0.8, radius * 0.3, radius * 0.17).translate(0, radius * 0.38, 0).rotateX(angle), { colour: '#2b2d30' })
    }
    at(() => new THREE.CylinderGeometry(radius * 0.16, radius * 0.16, width * 0.9, 8).rotateZ(Math.PI / 2), rim)
  }

  /** Somebody sitting down. `lean` tips them forward; hands and feet go where you say. */
  sitter(at: Spot, { lean = 0.12, hands, feet, shirt = CLOTH, legs = TROUSERS, helmet, long = false, role }: {
    lean?: number; hands?: [Spot, Spot]; feet?: [Spot, Spot]; shirt?: Finish; legs?: Finish; helmet?: Finish; long?: boolean; role?: Finish['role']
  } = {}) {
    const [x, y, z] = at
    const as = (finish: Finish): Finish => ({ ...finish, role })
    const up = (h: number): Spot => [x, y + h * Math.cos(lean), z + h * Math.sin(lean)]
    const body = new THREE.CylinderGeometry(0.19, 0.155, 0.5, this.fine ? 9 : 5).scale(1, 1, 0.66).rotateX(lean).translate(...up(0.27))
    this.add(body, as(shirt))
    const top = up(0.5)
    this.ball(as(shirt), top[0], top[1], top[2], 0.215, 0.1, 0.13)
    this.bar(as(SKIN), up(0.52), up(0.64), 0.05)
    const face = up(0.72)
    this.ball(as(SKIN), face[0], face[1], face[2] + 0.01, 0.092, 0.118, 0.104)
    if (helmet) {
      this.ball(as(helmet), face[0], face[1] + 0.03, face[2] - 0.005, 0.135, 0.145, 0.155, 11)
      this.ball(as(GLASS), face[0], face[1] + 0.012, face[2] + 0.052, 0.112, 0.062, 0.112)
    } else {
      this.ball(as(HAIR), face[0], face[1] + 0.035, face[2] - 0.018, 0.1, 0.105, 0.108)
      if (long) this.ball(as(HAIR), face[0], face[1] - 0.13, face[2] - 0.09, 0.05, 0.19, 0.045)
    }
    this.pair(side => {
      const i = side > 0 ? 0 : 1
      const shoulder: Spot = [x + side * 0.19, top[1] - 0.02, top[2]]
      const hand = hands?.[i] ?? [x + side * 0.13, y + 0.1, z + 0.34]
      const elbow: Spot = [(shoulder[0] + hand[0]) / 2 + side * 0.07, (shoulder[1] + hand[1]) / 2 - 0.07, (shoulder[2] + hand[2]) / 2 - 0.03]
      this.bar(as(shirt), shoulder, elbow, 0.056, 0.047)
      this.bar(as(SKIN), elbow, hand, 0.042, 0.032)
      if (this.fine) this.ball(as(SKIN), ...hand, 0.042, 0.042, 0.05, 6)
      const hip: Spot = [x + side * 0.09, y + 0.05, z]
      const foot = feet?.[i] ?? [x + side * 0.1, y - 0.42, z + 0.42]
      const reach = Math.hypot(foot[1] - hip[1], foot[2] - hip[2])
      const knee: Spot = [x + side * 0.12, (hip[1] + foot[1]) / 2 + Math.max(0.04, 0.42 - reach * 0.38), (hip[2] + foot[2]) / 2 + Math.max(0.05, 0.4 - reach * 0.3)]
      this.bar(as(legs), hip, knee, 0.088, 0.064)
      this.bar(as(legs), knee, foot, 0.06, 0.045)
      this.soft(as({ colour: '#241c17' }), foot[0], foot[1] - 0.02, foot[2] + 0.05, 0.085, 0.07, 0.23, 0.03)
    })
  }

  /** Does what has been asked for, a part at a time, and writes it all out. */
  *finish(): Generator<undefined, Shape> {
    for (const make of this.waiting) {
      make()
      yield
    }
    const count = this.parts.reduce((sum, { geometry }) => sum + geometry.getAttribute('position').count, 0)
    const out: Shape = { position: new Float32Array(count * 3), normal: new Int8Array(count * 4), aPaint: new Uint8Array(count * 4), aSort: new Uint8Array(count * 4), aHub: new Float32Array(count * 4) }
    const colour = new THREE.Color()
    let v = 0
    for (const { geometry, finish, uv } of this.parts) {
      const { array: p, count: corners } = geometry.getAttribute('position')
      const n = geometry.getAttribute('normal').array
      const { tint = 0, gloss = 0, glow, hub, role, special } = finish
      // Kept as square roots, or a byte is too coarse for the dark colours.
      const paint = colour.set(finish.colour).toArray().map(c => Math.round(Math.sqrt(c) * 255))
      const seen = special === 'glass' && this.driver
      const sort = [tint, glow ? GLOWS.indexOf(glow) + 1 : 0, role ? ROLES.indexOf(role) + 1 : 0, special === 'plate' ? 1 : seen ? 2 : 0]
      const centre = hub ?? (seen ? [...seen, this.rows] : [0, 0, 0, 0])
      for (let i = 0; i < corners; i++, v++) {
        const [three, four] = [v * 3, v * 4]
        // Turned half way round as it is written out, so that forwards is -z.
        out.position[three] = -p[i * 3]
        out.position[three + 1] = p[i * 3 + 1]
        out.position[three + 2] = -p[i * 3 + 2]
        out.normal[four] = -n[i * 3] * 127
        out.normal[four + 1] = n[i * 3 + 1] * 127
        out.normal[four + 2] = -n[i * 3 + 2] * 127
        for (let k = 0; k < 3; k++) out.aPaint[four + k] = paint[k]
        out.aPaint[four + 3] = gloss * 255
        for (let k = 0; k < 4; k++) out.aSort[four + k] = sort[k]
        out.aHub[four] = uv ? uv[i * 2] : -centre[0]
        out.aHub[four + 1] = uv ? uv[i * 2 + 1] : centre[1]
        out.aHub[four + 2] = uv ? 0 : -centre[2]
        out.aHub[four + 3] = uv ? 0 : centre[3]
      }
      yield
    }
    return out
  }
}

/** Points round a wheel arch, front to back, for the bottom edge of an outline. */
export const arch = (m: Model, z: number, y: number, radius: number, steps = 7): Outline =>
  Array.from({ length: (m.fine ? steps : 3) + 1 }, (_, i) => {
    const angle = (i / (m.fine ? steps : 3)) * Math.PI
    return [z + Math.cos(angle) * radius, y + Math.sin(angle) * radius]
  })
