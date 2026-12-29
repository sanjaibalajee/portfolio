import * as THREE from 'three'
import type { Vec } from './ball'
import { shared } from './materials'

/** A colour ready to copy into an instance. */
const tint = (value: string) => {
  const { r, g, b } = new THREE.Color(value)
  return [r, g, b] as const
}
export type Tint = readonly [number, number, number]
export const TINTS = {
  white: tint('#eeeade'), cream: tint('#ddd6c2'), navy: tint('#27375c'), maroon: tint('#7a2530'), orange: tint('#e8792b'),
  black: tint('#23211f'), shoe: tint('#d8d6cf'), hair: tint('#1c1613'), wood: tint('#d9b27c'), glove: tint('#f1ede2'),
  green: tint('#3f7d4c'), chalk: tint('#ffffff'), gold: tint('#ffd257'), red: tint('#e4432d'), steel: tint('#8f969b'), sky: tint('#6f9cc4'), rust: tint('#a4552f'), olive: tint('#5d6b3a'), pink: tint('#c9768e'), teal: tint('#1f7a78'), denim: tint('#34486c'),
  eye: tint('#15100d'),
}
export const SKINS = ['#a5744f', '#8a5d3f', '#b98960', '#986a48', '#7b5238'].map(tint)

/** One soft, slightly tapered pill. Limbs, bodies and heads are all this shape, so a whole team is one draw. */
function pill(light: boolean) {
  const rings = light ? 4 : 7
  const profile = Array.from({ length: rings + 1 }, (_, i) => {
    const y = -Math.cos((i / rings) * Math.PI)
    const round = (1 - Math.abs(y) ** 3.4) ** (1 / 2.2)
    return new THREE.Vector2(Math.max(0.0001, round * (0.89 + y * 0.11)), y / 2)
  })
  return new THREE.LatheGeometry(profile, light ? 5 : 10)
}

function clothMaterial() {
  const material = new THREE.MeshLambertMaterial()
  material.onBeforeCompile = shader => {
    shader.uniforms.uNight = shared.night
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;')
      // Stray light from the hostels, so nobody fields in the pitch dark.
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*(.05+.2*uNight);')
  }
  material.customProgramCacheKey = () => 'cloth'
  return material
}

function pool(geometry: THREE.BufferGeometry, material: THREE.Material, size: number, parent: THREE.Object3D) {
  const mesh = new THREE.InstancedMesh(geometry, material, size)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(size * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.count = 0
  mesh.visible = false
  parent.add(mesh)
  let used = 0
  return {
    mesh,
    clear() {
      used = 0
    },
    /** Next free slot as an offset into the matrices, or -1 when full. */
    next([r, g, b]: Tint) {
      if (used >= size) return -1
      mesh.instanceColor!.setXYZ(used, r, g, b)
      return used++ * 16
    },
    flush() {
      mesh.count = used
      mesh.visible = used > 0
      if (!used) return
      for (const [attribute, width] of [[mesh.instanceMatrix, 16], [mesh.instanceColor!, 3]] as const) {
        attribute.clearUpdateRanges()
        attribute.addUpdateRange(0, used * width)
        attribute.needsUpdate = true
      }
    },
  }
}

export type Brush = ReturnType<typeof createBrush>

/** Draws people, dots and shadows afresh each frame out of three pools. Everything is measured from `parent`. */
export function createBrush(parent: THREE.Object3D, light: boolean, limbs: number, dots = 40, casts = true) {
  const solid = pool(pill(light), clothMaterial(), limbs, parent)
  solid.mesh.castShadow = casts
  const glow = pool(new THREE.SphereGeometry(0.5, 8, 6), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false }), dots, parent)
  const shade = pool(new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#0c1408', transparent: true, opacity: 0.38, depthWrite: false }), 40, parent)

  function stretch(to: ReturnType<typeof pool>, ax: number, ay: number, az: number, bx: number, by: number, bz: number, width: number, depth: number, tint: Tint, sideX: number, sideZ: number) {
    const slot = to.next(tint)
    if (slot < 0) return
    // Up runs from b to a, so the thick end is at a.
    const ux = ax - bx
    const uy = ay - by
    const uz = az - bz
    const length = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1e-6
    // Sideways, made square to up.
    const lean = (sideX * ux + sideZ * uz) / (length * length)
    let rx = sideX - ux * lean
    let ry = -uy * lean
    let rz = sideZ - uz * lean
    const size = Math.sqrt(rx * rx + ry * ry + rz * rz)
    if (size < 1e-3) {
      rx = -sideZ
      ry = 0
      rz = sideX
    } else {
      rx /= size
      ry /= size
      rz /= size
    }
    const m = to.mesh.instanceMatrix.array
    m[slot] = rx * width
    m[slot + 1] = ry * width
    m[slot + 2] = rz * width
    m[slot + 3] = 0
    m[slot + 4] = ux
    m[slot + 5] = uy
    m[slot + 6] = uz
    m[slot + 7] = 0
    m[slot + 8] = ((ry * uz - rz * uy) / length) * depth
    m[slot + 9] = ((rz * ux - rx * uz) / length) * depth
    m[slot + 10] = ((rx * uy - ry * ux) / length) * depth
    m[slot + 11] = 0
    m[slot + 12] = (ax + bx) / 2
    m[slot + 13] = (ay + by) / 2
    m[slot + 14] = (az + bz) / 2
    m[slot + 15] = 1
  }

  return {
    /** Close enough to the camera for ears and eyes. Set before drawing each figure. */
    close: false,
    /** Too far off to make out collars and cuffs: about half the pieces. */
    plain: false,
    clear() {
      solid.clear()
      glow.clear()
      shade.clear()
    },
    flush() {
      solid.flush()
      glow.flush()
      shade.flush()
    },
    /** A pill from a to b. `width` and `depth` are radii, and `side` says which way is wide. */
    pill: (a: Vec, b: Vec, width: number, tint: Tint, depth = width, sideX = 1, sideZ = 0) =>
      stretch(solid, a.x, a.y, a.z, b.x, b.y, b.z, width, depth, tint, sideX, sideZ),
    /** An unlit dot, or a streak when a and b differ. */
    streak: (a: Vec, b: Vec, width: number, tint: Tint) =>
      stretch(glow, a.x, a.y, a.z, b.x, b.y + 1e-4, b.z, width * 2, width * 2, tint, 1, 0),
    dot: (x: number, y: number, z: number, size: number, tint: Tint) => stretch(glow, x, y + size, z, x, y - size, z, size * 2, size * 2, tint, 1, 0),
    shadow(x: number, z: number, size: number, y = 0.03) {
      const slot = shade.next(TINTS.chalk)
      if (slot < 0) return
      const m = shade.mesh.instanceMatrix.array
      for (let i = 0; i < 16; i++) m[slot + i] = 0
      m[slot] = m[slot + 5] = m[slot + 10] = size
      m[slot + 12] = x
      m[slot + 13] = y
      m[slot + 14] = z
      m[slot + 15] = 1
    },
  }
}

export type Outfit = {
  shirt: Tint; legs: Tint; hat: Tint | null; skin: Tint
  gloves?: Tint; pads?: Tint
  /** Bare knees and long socks, for football. */
  shorts?: Tint
  /** Hair down the back. */
  long?: boolean
}

const V = () => ({ x: 0, y: 0, z: 0 })
const LEG = 0.47
const ARM = 0.31
/** Hip to shoulder. */
const BACK = 0.5

/**
 * How someone is standing, in their own terms: x to their right, y up, z behind them.
 * Knees and elbows are worked out from where the hands and feet are.
 */
export type Pose = { hip: Vec; lean: number; twist: number; tilt: number; nod: number; footL: Vec; footR: Vec; handL: Vec; handR: Vec }

export const createPose = (): Pose => ({ hip: V(), lean: 0, twist: 0, tilt: 0, nod: 0, footL: V(), footR: V(), handL: V(), handR: V() })

const put = (v: Vec, x: number, y: number, z: number) => {
  v.x = x
  v.y = y
  v.z = z
}

export function stand(pose: Pose, sway = 0) {
  put(pose.hip, sway * 0.025, 0.93, 0)
  pose.lean = 0.03
  pose.twist = sway * 0.06
  pose.tilt = pose.nod = 0
  put(pose.footL, -0.13, 0.05, 0.03)
  put(pose.footR, 0.14, 0.05, -0.02)
  put(pose.handL, -0.27, 0.87 + sway * 0.01, -0.07)
  put(pose.handR, 0.27, 0.87 - sway * 0.01, -0.07)
}

/** Bent forward with hands on knees, watching the bowler. */
export function ready(pose: Pose, depth = 1) {
  stand(pose)
  put(pose.hip, 0, 0.93 - 0.2 * depth, 0.2 * depth)
  pose.lean = 0.03 + 0.85 * depth
  // Eyes stay on the game however far they bend.
  pose.nod = -0.6 * depth
  put(pose.footL, -0.13 - 0.14 * depth, 0.05, 0)
  put(pose.footR, 0.13 + 0.14 * depth, 0.05, 0.02)
  put(pose.handL, -0.25, 0.86 - 0.3 * depth, -0.06 - 0.2 * depth)
  put(pose.handR, 0.25, 0.86 - 0.3 * depth, -0.06 - 0.2 * depth)
}

/** `pace` is 0 to 1 and `metres` is distance run so far. */
export function stride(pose: Pose, pace: number, metres: number) {
  const turn = metres * (3.4 - pace * 1.5)
  const reach = 0.18 + pace * 0.4
  const s = Math.sin(turn)
  const c = Math.cos(turn)
  const lift = 0.08 + pace * 0.3
  // Heels come up behind before the knee drives through.
  const rise = (forward: number, back: number) => 0.05 + Math.max(0, forward) * lift * (1 + Math.max(0, back) * 0.9)
  put(pose.hip, 0, 0.92 - pace * 0.06 + Math.abs(c) * 0.06 * pace, 0)
  pose.lean = 0.05 + pace * 0.27
  pose.nod = -pace * 0.2
  pose.twist = s * 0.34 * pace
  pose.tilt = c * 0.05 * pace
  put(pose.footL, -0.08, rise(c, -s), -s * reach)
  put(pose.footR, 0.08, rise(-c, s), s * reach)
  const swing = 0.14 + pace * 0.24
  const high = 0.9 + pace * 0.2
  put(pose.handL, -0.25 + Math.max(0, -s) * 0.1 * pace, high + Math.max(0, -s) * 0.2 * pace, s * swing - 0.1 * pace)
  put(pose.handR, 0.25 - Math.max(0, s) * 0.1 * pace, high + Math.max(0, s) * 0.2 * pace, -s * swing - 0.1 * pace)
}

/** Both hands to a height and distance in front, `k` of the way there. */
export function reachFor(pose: Pose, height: number, ahead: number, k: number, apart = 0.07) {
  for (const side of [-1, 1]) {
    const hand = side < 0 ? pose.handL : pose.handR
    hand.x += (side * apart - hand.x) * k
    hand.y += (height - hand.y) * k
    hand.z += (-ahead - hand.z) * k
  }
  if (height > 0.6) return
  pose.hip.y -= 0.34 * k
  pose.hip.z += 0.16 * k
  pose.lean += 0.75 * k
}

/** An overarm throw: `k` winds up from 0, lets go at 1 and has followed through by 2. */
export function throwing(pose: Pose, k: number) {
  const back = Math.min(1, k)
  const through = Math.max(0, Math.min(1, k - 1))
  pose.twist = 0.9 * back - 1.7 * through
  pose.lean = -0.16 * back + 0.7 * through
  pose.hip.z = 0.1 * back - 0.22 * through
  put(pose.footL, -0.12, 0.05 + 0.22 * back * (1 - back) * 4, -0.52 * back)
  put(pose.footR, 0.14, 0.05 + 0.16 * through, 0.3 * back - 0.25 * through)
  put(pose.handR, 0.36 - 0.5 * through, 0.95 + 0.72 * back - 0.75 * through, 0.32 * back - 0.95 * through)
  put(pose.handL, -0.22, 0.95 + 0.4 * back - 0.45 * through, -0.45 * back + 0.5 * through)
}

/** On the grass with knees up. `clap` is 0 to 1. */
export function sit(pose: Pose, clap: number, side: number) {
  put(pose.hip, 0, 0.14, 0.1)
  pose.lean = 0.12 + clap * 0.1
  pose.twist = side * 0.12
  pose.tilt = side * 0.05
  pose.nod = 0
  put(pose.footL, -0.17, 0.04, -0.52)
  put(pose.footR, 0.16, 0.04, -0.6 + side * 0.08)
  put(pose.handL, -0.2 + clap * 0.17, 0.42 + clap * 0.2, -0.3 - clap * 0.04)
  put(pose.handR, 0.2 - clap * 0.17, 0.42 + clap * 0.2, -0.3 - clap * 0.04)
}

/** Arms up. */
export function cheer(pose: Pose, k: number, beat: number) {
  put(pose.handL, -0.27 - 0.08 * k, 0.87 + (0.95 + beat * 0.08) * k, -0.07 - 0.05 * k)
  put(pose.handR, 0.27 + 0.08 * k, 0.87 + (0.95 - beat * 0.08) * k, -0.07 - 0.05 * k)
  pose.nod = -0.15 * k
}

/** Bends the joint between two points so both halves are `reach` long. */
function bend(out: Vec, a: Vec, b: Vec, reach: number, x: number, y: number, z: number) {
  let gap = Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2) || 1e-6
  if (gap > reach * 1.98) {
    // Too far: pull the far end back in.
    const k = (reach * 1.98) / gap
    put(b, a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k)
    gap = reach * 1.98
  }
  // Only the part of the hint square to the limb counts, or a raised arm would stretch.
  const ux = (b.x - a.x) / gap
  const uy = (b.y - a.y) / gap
  const uz = (b.z - a.z) / gap
  const along = x * ux + y * uy + z * uz
  const hx = x - ux * along
  const hy = y - uy * along
  const hz = z - uz * along
  const out2 = Math.sqrt(Math.max(0, reach * reach - (gap / 2) ** 2)) / (Math.sqrt(hx * hx + hy * hy + hz * hz) || 1)
  put(out, (a.x + b.x) / 2 + hx * out2, (a.y + b.y) / 2 + hy * out2, (a.z + b.z) / 2 + hz * out2)
}

/** Where someone is and which way up they are. */
export type Frame = { at: Vec; right: Vec; up: Vec; back: Vec }
export const createFrame = (): Frame => ({ at: V(), right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, back: { x: 0, y: 0, z: 1 } })

export function upright(frame: Frame, x: number, y: number, z: number, yaw: number) {
  put(frame.at, x, y, z)
  put(frame.right, Math.cos(yaw), 0, -Math.sin(yaw))
  put(frame.up, 0, 1, 0)
  put(frame.back, Math.sin(yaw), 0, Math.cos(yaw))
}

const J = { hip: V(), hipL: V(), waist: V(), neck: V(), shoulderL: V(), shoulderR: V(), crown: V(), chin: V(), elbow: V(), knee: V(), end: V(), p: V(), q: V(), a: V(), b: V() }

export function drawFigure(brush: Brush, frame: Frame, pose: Pose, { shirt, legs, hat, skin, gloves, pads, shorts, long }: Outfit) {
  const { at, right: r, up: u, back: k } = frame
  const world = (out: Vec, p: Vec) => put(out,
    at.x + r.x * p.x + u.x * p.y + k.x * p.z, at.y + r.y * p.x + u.y * p.y + k.y * p.z, at.z + r.z * p.x + u.z * p.y + k.z * p.z)
  // `over` runs each end on past the joint, so limbs meet instead of looking like beads.
  const line = (a: Vec, b: Vec, width: number, tint: Tint, depth = width, over = 0) => {
    world(J.a, a)
    world(J.b, b)
    if (over) {
      const share = over / (Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2) || 1)
      const dx = (J.a.x - J.b.x) * share
      const dy = (J.a.y - J.b.y) * share
      const dz = (J.a.z - J.b.z) * share
      put(J.a, J.a.x + dx, J.a.y + dy, J.a.z + dz)
      put(J.b, J.b.x - dx, J.b.y - dy, J.b.z - dz)
    }
    brush.pill(J.a, J.b, width, tint, depth, r.x, r.z)
  }
  const spot = (x: number, y: number, z: number, wide: number, tall: number, deep: number, tint: Tint) => {
    put(J.p, x, y + tall, z)
    put(J.q, x, y - tall, z)
    line(J.p, J.q, wide, tint, deep)
  }
  const { hip, lean, twist, tilt } = pose
  const sin = Math.sin(lean)
  const cos = Math.cos(lean)
  put(J.hip, hip.x, hip.y - 0.07, hip.z)
  put(J.waist, hip.x + tilt * 0.15, hip.y + BACK * 0.34 * cos, hip.z - BACK * 0.34 * sin)
  put(J.neck, hip.x + tilt * BACK, hip.y + BACK * cos + 0.05, hip.z - BACK * sin)
  const wide = 0.17
  const drop = tilt * wide
  put(J.shoulderL, J.neck.x - wide * Math.cos(twist), J.neck.y - 0.055 + drop, J.neck.z - wide * Math.sin(twist))
  put(J.shoulderR, J.neck.x + wide * Math.cos(twist), J.neck.y - 0.055 - drop, J.neck.z + wide * Math.sin(twist))
  line(J.waist, J.hip, 0.155, shorts ?? legs, 0.12, 0.03)
  line(J.neck, J.waist, 0.185, shirt, 0.118, 0.05)
  line(J.shoulderL, J.shoulderR, 0.075, shirt, 0.085, 0.07)

  // The head stays nearly level however far they lean.
  const nod = lean * 0.45 + pose.nod
  const hx = J.neck.x
  const hy = J.neck.y
  const hz = J.neck.z - 0.02
  put(J.chin, hx, hy + 0.05, hz - 0.025 - nod * 0.05)
  put(J.crown, hx, hy + 0.3, hz - 0.01 - nod * 0.2)
  put(J.p, hx, hy - 0.05, J.neck.z)
  if (!brush.plain) line(J.chin, J.p, 0.05, skin, 0.052, 0.02)
  line(J.crown, J.chin, 0.094, skin, 0.112)
  put(J.p, J.crown.x, J.crown.y + 0.028, J.crown.z + 0.022)
  put(J.q, J.crown.x, J.crown.y - 0.12, J.crown.z + 0.04)
  line(J.p, J.q, 0.106, hat ?? TINTS.hair, 0.115)
  if (hat && !brush.plain) {
    put(J.p, J.crown.x, J.crown.y - 0.055, J.crown.z - 0.05)
    put(J.q, J.crown.x, J.crown.y - 0.082, J.crown.z - 0.2)
    line(J.p, J.q, 0.08, hat, 0.016)
    spot(J.crown.x, J.crown.y - 0.15, J.crown.z + 0.045, 0.098, 0.05, 0.09, TINTS.hair)
  }
  if (long) {
    put(J.p, J.crown.x, J.crown.y - 0.03, J.crown.z + 0.075)
    put(J.q, J.neck.x, J.neck.y - 0.14, J.neck.z + 0.125)
    line(J.p, J.q, 0.085, TINTS.hair, 0.04)
  }
  if (brush.close) {
    const face = J.crown.z - 0.092
    for (const side of [-1, 1]) {
      spot(hx + side * 0.036, J.crown.y - 0.115, face - 0.008, 0.012, 0.009, 0.01, TINTS.eye)
      spot(hx + side * 0.037, J.crown.y - 0.094, face - 0.006, 0.02, 0.004, 0.01, TINTS.eye)
      spot(hx + side * 0.094, J.crown.y - 0.13, J.crown.z + 0.008, 0.012, 0.028, 0.02, skin)
    }
    spot(hx, J.crown.y - 0.142, face - 0.016, 0.013, 0.024, 0.016, skin)
  }

  for (const side of [-1, 1]) {
    const foot = side < 0 ? pose.footL : pose.footR
    put(J.hipL, hip.x + side * 0.092, hip.y - 0.03, hip.z)
    put(J.end, foot.x, foot.y + 0.04, foot.z)
    bend(J.knee, J.hipL, J.end, LEG, side * 0.12, 0.1, -0.98)
    if (shorts) {
      put(J.p, J.hipL.x + (J.knee.x - J.hipL.x) * 0.66, J.hipL.y + (J.knee.y - J.hipL.y) * 0.66, J.hipL.z + (J.knee.z - J.hipL.z) * 0.66)
      line(J.p, J.hipL, 0.115, shorts, 0.115, 0.05)
      line(J.hipL, J.knee, 0.085, skin, 0.085, 0.05)
    } else line(J.hipL, J.knee, 0.098, legs, 0.1, 0.06)
    line(J.knee, J.end, pads ? 0.085 : 0.07, pads ?? legs, pads ? 0.1 : 0.074, 0.045)
    put(J.p, J.end.x, J.end.y - 0.012, J.end.z + 0.065)
    put(J.q, J.end.x + side * 0.02, J.end.y - 0.04, J.end.z - 0.18)
    if (!brush.plain) line(J.p, J.q, 0.05, TINTS.shoe, 0.042)

    const shoulder = side < 0 ? J.shoulderL : J.shoulderR
    const hand = side < 0 ? pose.handL : pose.handR
    put(J.end, hand.x, hand.y, hand.z)
    bend(J.elbow, shoulder, J.end, ARM, side * 0.6, -0.55, 0.6)
    if (brush.plain) {
      line(shoulder, J.elbow, 0.055, shirt, 0.055, 0.03)
      line(J.elbow, J.end, 0.04, gloves ?? skin, 0.04, 0.07)
      continue
    }
    line(shoulder, J.elbow, 0.045, skin, 0.045, 0.02)
    put(J.p, shoulder.x + (J.elbow.x - shoulder.x) * 0.7, shoulder.y + (J.elbow.y - shoulder.y) * 0.7, shoulder.z + (J.elbow.z - shoulder.z) * 0.7)
    line(shoulder, J.p, 0.062, shirt, 0.062, 0.04)
    line(J.elbow, J.end, 0.04, skin, 0.04, 0.03)
    // The hand carries on the way the forearm was going.
    const size = gloves ? 0.07 : 0.042
    const fingers = size * 1.5 / ARM
    put(J.p, J.end.x + (J.end.x - J.elbow.x) * fingers, J.end.y + (J.end.y - J.elbow.y) * fingers, J.end.z + (J.end.z - J.elbow.z) * fingers)
    line(J.end, J.p, size, gloves ?? skin, size * 0.62, size * 0.5)
  }
}
