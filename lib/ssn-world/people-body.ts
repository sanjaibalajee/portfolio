import * as THREE from 'three'
import { FEATURE, GROUP, SLOT } from './people-looks'
import { ball, join, lay, shell, stack, strap, sweep, tag, tube, type Pick, type Triple } from './people-mesh'

export const BONE = { hips: 0, chest: 1, head: 2, armL: 3, armR: 4, foreL: 5, foreR: 6, thighL: 7, thighR: 8, shinL: 9, shinR: 10, footL: 11, footR: 12, skirt: 13 } as const

/** Parts that are shown or moved by what the figure is doing rather than by what it wears. */
export const SPECIAL = { umbrella: 100, phone: 101, plate: 102, eye: 103, lip: 104, cup: 105, book: 106, cone: 107, brow: 108, jaw: 109, teeth: 110, gap: 111, guitar: 112, cards: 113, cake: 114 } as const

/** Where the joints are on the standard figure, in metres. The shader bends the body about these. */
export const JOINT = { ankle: 0.08, knee: 0.48, hip: 0.88, hipX: 0.085, waist: 1.02, shoulder: 1.385, shoulderX: 0.178, armX: 0.19, elbow: 1.105, neck: 1.47, eyes: 1.6, mouth: 1.536 } as const

/** 0 is a few hundred triangles for the far distance, 1 holds up at a few metres, 2 has a face worth a selfie. */
export type Detail = 0 | 1 | 2

const step = (edge0: number, edge1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}
const bump = (x: number, at: number, wide: number) => Math.exp(-(((x - at) / wide) ** 2))

/** How far down the head the hair comes, going round from the face (0) to the back (a half turn). */
const HAIRLINE = {
  short: (a: number) => 1.0 + 0.26 * step(0.5, 1.05, Math.abs(a)) + 0.26 * step(1, 1.2, Math.abs(a)) - 0.2 * step(1.2, 1.5, Math.abs(a)) + 0.85 * step(1.9, 2.5, Math.abs(a)),
  side: (a: number) => 1.02 - 0.1 * bump(a, -0.5, 0.5) + 0.26 * step(0.5, 1.05, Math.abs(a)) + 0.26 * step(1, 1.2, Math.abs(a)) - 0.2 * step(1.2, 1.5, Math.abs(a)) + 0.85 * step(1.9, 2.5, Math.abs(a)),
  full: (a: number) => 0.92 + 1.05 * step(0.55, 1.05, Math.abs(a)) + 0.35 * step(1.6, 2.4, Math.abs(a)),
  bob: (a: number) => 0.92 + 1.3 * step(0.5, 0.95, Math.abs(a)),
  afro: (a: number) => 0.95 + 1.45 * step(0.45, 0.95, Math.abs(a)),
  thin: (a: number) => 0.5 + 0.88 * step(0.9, 1.5, Math.abs(a)) + 0.82 * step(1.9, 2.5, Math.abs(a)),
  helmet: (a: number) => 0.82 + 1.6 * step(0.8, 1.05, Math.abs(a)),
  streak: (a: number) => 0.3 + 0.85 * bump(a, 0.42, 0.16),
}

type Shade = Triple | ((corner: number) => Triple)
type Add = (geometry: THREE.BufferGeometry, bone: Pick, slot: Pick, feature?: number, shade?: Shade) => void
const CROWN: Triple = [0, 1.588, 0]
const WOOD: Triple = [0.72, 0.48, 0.24]
const GOLD: Triple = [0.86, 0.66, 0.16]

// Left off the simplest bodies: things few people carry, which cost corners on every figure whether shown or not.
const RARE = new Set<number>([FEATURE.guitar, FEATURE.balloon, FEATURE.bat, FEATURE.camera, FEATURE.drafter, FEATURE.towel, FEATURE.football, SPECIAL.guitar, SPECIAL.cards, SPECIAL.cake])

/**
 * One body with everything anybody might wear, a part at a time: call `next` until it is done. `lean` is for slow machines:
 * the same body without the rarest things to carry, and in the distance everybody in plain shoes.
 */
export function* body(detail: Detail, lean = false): Generator<undefined, THREE.BufferGeometry> {
  const fine = detail === 2
  const far = detail === 0
  const round = fine ? 10 : far ? 4 : 6
  const wide = fine ? 14 : far ? 6 : 8
  const parts: THREE.BufferGeometry[] = []
  const add: Add = (geometry, bone, slot, feature = 0, shade) => {
    if (lean && (RARE.has(feature) || (far && feature === FEATURE.foot))) return
    parts.push(tag(geometry, bone, slot, lean && far && feature === FEATURE.shoes ? 0 : feature, shade))
  }
  const thin = <T>(rows: T[]) => (far ? rows.filter((_, i) => i % 2 === 0 || i === rows.length - 1) : rows)
  const less = <T>(rows: T[]) => (fine ? rows : rows.filter((_, i) => i % 2 === 0 || i === rows.length - 1))

  // Hips and chest, in one skin so a shirt hangs over the waistband without a seam.
  const trunk = [[0.8, 0.07, 0.065], [0.83, 0.14, 0.096], [0.862, 0.158, 0.106], [0.9, 0.163, 0.109], [0.95, 0.158, 0.105], [1.0, 0.149, 0.098], [1.05, 0.142, 0.092],
    [1.14, 0.148, 0.097], [1.25, 0.16, 0.107], [1.32, 0.164, 0.105], [1.372, 0.162, 0.094], [1.412, 0.118, 0.076], [1.44, 0.06, 0.056]]
  add(stack(fine ? trunk : trunk.filter((_, i) => ![3, 5, 9].includes(i) && (!far || i % 2 === 0)), wide),
    (_x, y) => (y < 1 ? BONE.hips : BONE.chest), (_x, y) => (y < 0.87 ? SLOT.bottom : SLOT.top))
  add(stack([[1.39, 0.054, 0.054], [1.5, 0.047, 0.051]], round), BONE.chest, SLOT.skin)

  yield
  head(add, detail)
  yield
  hair(add, detail)
  yield
  if (!far) {
    headwear(add, detail)
    yield
    clothes(add, detail)
    yield
  }

  for (const side of [1, -1]) {
    const left = side > 0
    const x = JOINT.armX * side
    add(stack(thin([[1.418, 0.016, 0.026, -side * 0.02], [1.396, 0.04, 0.045, -side * 0.008], [1.35, 0.048, 0.05], [1.3, 0.047, 0.049], [1.22, 0.045, 0.047], [1.215, 0.041, 0.043], [1.105, 0.037, 0.039]]), round, x),
      left ? BONE.armL : BONE.armR, (_x, y) => (y < 1.2175 ? SLOT.sleeve : SLOT.top))
    add(stack(less([[1.125, 0.03, 0.032], [1.115, 0.037, 0.039], [1.04, 0.039, 0.04], [0.89, 0.028, 0.031], [0.875, 0.026, 0.03], [0.835, 0.03, 0.04], [0.78, 0.025, 0.037], [0.752, 0.013, 0.02]]), round, x),
      left ? BONE.foreL : BONE.foreR, (_x, y) => (y < 0.882 ? SLOT.hand : SLOT.sleeve))
    if (fine) add(ball([0.011, 0.026, 0.012], [x - side * 0.004, 0.822, 0.036], 5, 4), left ? BONE.foreL : BONE.foreR, SLOT.hand)

    const leg = JOINT.hipX * side
    add(stack(thin([[0.9, 0.078, 0.088], [0.8, 0.079, 0.087], [0.62, 0.067, 0.071], [0.575, 0.064, 0.068], [0.57, 0.061, 0.065], [0.47, 0.056, 0.06]]), round, leg, 0, fine),
      left ? BONE.thighL : BONE.thighR, (_x, y) => (y < 0.5725 ? SLOT.leg : SLOT.bottom))
    add(stack(less([[0.495, 0.057, 0.061], [0.4, 0.054, 0.06, 0, -0.008], [0.2, 0.041, 0.045], [0.1, 0.043, 0.047], [0.07, 0.036, 0.038]]), round, leg, 0, fine), left ? BONE.shinL : BONE.shinR, SLOT.leg)
    feet(add, detail, leg, left)
    yield
  }

  skirts(add, detail)
  yield
  yield* carried(add, detail)
  yield
  return join(parts)
}

function feet(add: Add, detail: Detail, leg: number, left: boolean) {
  const foot = left ? BONE.footL : BONE.footR
  const shin = left ? BONE.shinL : BONE.shinR
  if (detail < 2) {
    const rows = [[-0.068, 0.03, 0.03, 0.04], [0.03, 0.046, 0.044, 0.048], [0.178, 0.03, 0.018, 0.022]]
    // The plainer bodies have one foot for everybody: shod, it takes the shoe's colour, and bare, the skin's.
    add(lay(rows, detail ? 6 : 4, leg), foot, SLOT.shoes, FEATURE.shoes)
    add(lay(rows, detail ? 6 : 4, leg), foot, SLOT.skin, FEATURE.foot)
    return
  }
  add(lay([[-0.07, 0.028, 0.03, 0.04], [-0.05, 0.041, 0.046, 0.05], [0.03, 0.046, 0.046, 0.05], [0.12, 0.047, 0.03, 0.034], [0.18, 0.03, 0.018, 0.022]], 10, leg, true), foot, SLOT.shoes, FEATURE.shoes)
  add(lay([[-0.068, 0.04, 0.012, 0.012], [0.05, 0.047, 0.012, 0.012], [0.185, 0.036, 0.011, 0.011]], 8, leg), foot, SLOT.white, FEATURE.shoes, [0.86, 0.85, 0.8])
  add(lay([[-0.062, 0.026, 0.028, 0.05], [-0.04, 0.036, 0.038, 0.058], [0.04, 0.04, 0.03, 0.05], [0.12, 0.043, 0.018, 0.038], [0.172, 0.034, 0.011, 0.031]], 10, leg, true), foot, SLOT.skin, FEATURE.foot)
  // A sandal: a sole and two straps.
  add(lay([[-0.072, 0.04, 0.011, 0.011], [0.05, 0.048, 0.011, 0.011], [0.185, 0.038, 0.01, 0.01]], 8, leg), foot, SLOT.shoes, FEATURE.sandals)
  for (const [z, tall] of [[0.1, 0.04], [0.0, 0.062]]) {
    add(strap([[leg - 0.045, 0.022, z], [leg - 0.03, tall + 0.008, z], [leg + 0.03, tall + 0.008, z], [leg + 0.045, 0.022, z]], [[-1, 0.4, 0], [-0.3, 1, 0], [0.3, 1, 0], [1, 0.4, 0]], 0.011, 0.004, 4),
      foot, SLOT.shoes, FEATURE.sandals)
  }
  add(stack([[0.3, 0.05, 0.054], [0.2, 0.047, 0.051], [0.09, 0.049, 0.053]], 10, leg), shin, SLOT.shoes, FEATURE.boots)
  add(stack([[0.135, 0.047, 0.051], [0.09, 0.047, 0.051]], 10, leg), shin, SLOT.leg, FEATURE.cuff, [0.62, 0.62, 0.62])
}

function head(add: Add, detail: Detail) {
  const [across, down] = detail === 2 ? [20, 14] : detail === 1 ? [9, 6] : [6, 4]
  const skull = new THREE.SphereGeometry(1, across, down)
  const spots = skull.getAttribute('position')
  for (let i = 0; i < spots.count; i++) {
    // A rounder skull, a narrower jaw, and a chin that comes forward a little.
    const [x, y, z] = [spots.getX(i), spots.getY(i), spots.getZ(i)]
    const low = Math.max(0, -y)
    spots.setXYZ(i, x * 0.097 * (1 - 0.3 * low ** 1.5), 1.585 + y * 0.122, 0.005 + z * 0.111 * (z < 0 ? 1.05 - 0.14 * low : 1 - 0.05 * low))
  }
  skull.computeVertexNormals()
  add(skull, BONE.head, SLOT.skin)
  if (detail === 0) return

  const fine = detail === 2
  const dark: Triple = [0.05, 0.03, 0.02]
  const lipTint: Triple = [0.56, 0.34, 0.33]
  const mouth = JOINT.mouth
  for (const side of [-1, 1]) {
    if (fine) {
      add(ball([0.0165, 0.0098, 0.006], [side * 0.037, JOINT.eyes, 0.103], 8, 5), BONE.head, SLOT.white, SPECIAL.eye, [0.88, 0.87, 0.84])
      add(ball([0.0082, 0.0088, 0.004], [side * 0.0365, JOINT.eyes - 0.0005, 0.1075], 7, 4), BONE.head, SLOT.white, SPECIAL.eye, dark)
      add(ball([0.0022, 0.0022, 0.001], [side * 0.0365 + 0.003, JOINT.eyes + 0.003, 0.1113], 4, 3), BONE.head, SLOT.white, SPECIAL.eye, [1, 1, 1])
      // The upper lid: a line of lashes that takes the stare out of the eye.
      add(strap([[side * 0.0195, 1.6035, 0.107], [side * 0.037, 1.6095, 0.11], [side * 0.0545, 1.6035, 0.102]], [[0, 0.3, 1], [0, 0.3, 1], [side * 0.4, 0.3, 1]], 0.0026, 0.0032, 4),
        BONE.head, SLOT.skin, SPECIAL.eye, [0.28, 0.2, 0.18])
      add(strap([[side * 0.018, 1.6235, 0.111], [side * 0.038, 1.6295, 0.109], [side * 0.058, 1.6225, 0.099]], [[0, 0, 1], [0, 0, 1], [side * 0.4, 0, 1]], 0.0033, 0.004, 4), BONE.head, SLOT.hair, SPECIAL.brow)
      add(ball([0.011, 0.024, 0.016], [side * 0.096, 1.584, 0.002], 6, 5), BONE.head, SLOT.skin, 0, [0.93, 0.9, 0.9])
    } else {
      add(ball([0.011, 0.0095, 0.005], [side * 0.037, JOINT.eyes, 0.104], 5, 3), BONE.head, SLOT.white, SPECIAL.eye, dark)
      add(strap([[side * 0.02, 1.6225, 0.109], [side * 0.056, 1.6225, 0.1]], [[0, 0, 1], [side * 0.3, 0, 1]], 0.0045, 0.004, 3), BONE.head, SLOT.hair, SPECIAL.brow)
    }
  }
  add(ball([0.0105, 0.024, 0.0135], [0, 1.577, 0.112], fine ? 6 : 4, fine ? 5 : 3), BONE.head, SLOT.skin, 0, [0.92, 0.89, 0.89])
  const line = (y: number, z: number): Triple[] => (fine ? [[-0.021, y, z - 0.0065], [-0.008, y, z], [0.008, y, z], [0.021, y, z - 0.0065]] : [[-0.02, y, z - 0.005], [0.02, y, z - 0.005]])
  const outs: Triple[] = fine ? [[-0.3, 0, 1], [0, 0, 1], [0, 0, 1], [0.3, 0, 1]] : [[0, 0, 1], [0, 0, 1]]
  add(strap(line(mouth + 0.0012, 0.1055), outs, 0.0032, 0.0035, fine ? 4 : 3), BONE.head, SLOT.skin, SPECIAL.lip, lipTint)
  if (fine) {
    add(strap(line(mouth - 0.0018, 0.105), outs, 0.0032, 0.0035, 4), BONE.head, SLOT.skin, SPECIAL.jaw, lipTint)
    // Behind the lips: teeth above and the dark of the mouth below, both shut away until it opens.
    add(new THREE.PlaneGeometry(0.028, 0.002).translate(0, mouth, 0.1056), BONE.head, SLOT.white, SPECIAL.teeth, [0.9, 0.88, 0.82])
    add(new THREE.PlaneGeometry(0.03, 0.002).translate(0, mouth, 0.1051), BONE.head, SLOT.white, SPECIAL.gap, [0.16, 0.05, 0.05])
  }

  const jaw = new THREE.SphereGeometry(1, fine ? 12 : 6, fine ? 5 : 3, 0.14 * Math.PI, 0.72 * Math.PI, 2.05, 0.92).scale(0.095, 0.127, 0.117).translate(0, 1.585, 0.005)
  add(jaw, BONE.head, SLOT.hair, FEATURE.beard)
  if (!fine) return
  add(strap([[-0.027, 1.546, 0.097], [-0.012, 1.551, 0.1065], [0.012, 1.551, 0.1065], [0.027, 1.546, 0.097]], [[-0.3, 0, 1], [0, 0, 1], [0, 0, 1], [0.3, 0, 1]], 0.0062, 0.004, 4),
    BONE.head, SLOT.hair, FEATURE.moustache)
}

function hair(add: Add, detail: Detail) {
  const fine = detail === 2
  const [across, down] = fine ? [22, 6] : detail === 1 ? [10, 3] : [6, 2]
  if (!fine) {
    add(shell([0.104, 0.137, 0.1225], CROWN, HAIRLINE.short, across, down), BONE.head, SLOT.hair, GROUP.capShort)
    add(shell([0.1065, 0.138, 0.125], CROWN, HAIRLINE.full, across, down), BONE.head, SLOT.hair, GROUP.capFull)
    add(stack([[1.67, 0.08, 0.03, 0, -0.086], [1.5, 0.1, 0.036, 0, -0.106], [1.25, 0.075, 0.025, 0, -0.12]].filter((_, i) => detail || i !== 1), detail ? 5 : 4), BONE.chest, SLOT.hair, GROUP.backHair)
    if (!detail) return
    add(ball([0.15, 0.15, 0.15], [0, 1.635, -0.01], 7, 5), BONE.head, SLOT.hair, FEATURE.afro)
    add(ball([0.045, 0.045, 0.045], [0, 1.63, -0.125], 5, 3), BONE.head, SLOT.hair, GROUP.knot)
    add(shell([0.101, 0.127, 0.117], CROWN, HAIRLINE.thin, across, down, 0.95), BONE.head, SLOT.hair, FEATURE.thin)
    return
  }

  const cap = (radius: Triple, edge: (a: number) => number, feature: number, swell?: (a: number, p: number) => number, at = CROWN) =>
    add(shell(radius, at, edge, across, down, 0, swell), BONE.head, SLOT.hair, feature)
  cap([0.104, 0.137, 0.1225], HAIRLINE.short, FEATURE.short)
  cap([0.105, 0.139, 0.124], HAIRLINE.side, FEATURE.side, (a, p) => 1 + 0.16 * bump(a, 0.7, 0.7) * bump(p, 0.75, 0.5) - 0.03 * bump(a, -0.55, 0.12) * bump(p, 0.5, 0.5))
  cap([0.106, 0.14, 0.125], HAIRLINE.short, FEATURE.messy, (a, p) => 1.04 + 0.08 * Math.sin(a * 5 + 1) * Math.sin(p * 4.2) + 0.06 * bump(p, 0.45, 0.3) * Math.sin(a * 9))
  cap([0.112, 0.146, 0.131], HAIRLINE.short, FEATURE.curly, (a, p) => 1 + 0.1 * Math.abs(Math.sin(a * 6)) * Math.abs(Math.sin(p * 5.5)))
  cap([0.0992, 0.1262, 0.1152], HAIRLINE.short, FEATURE.buzz)
  // A ball of hair that tucks back in to the head all round its edge.
  cap([0.15, 0.165, 0.16], HAIRLINE.afro, FEATURE.afro, (a, p) => (1 + 0.035 * Math.sin(a * 7) * Math.sin(p * 6)) * (1 - 0.3 * step(HAIRLINE.afro(a) - 0.45, HAIRLINE.afro(a), p)), [0, 1.6, -0.01])
  cap([0.1065, 0.138, 0.125], HAIRLINE.full, FEATURE.full)
  cap([0.113, 0.139, 0.129], HAIRLINE.bob, FEATURE.bob, (_a, p) => 1 + 0.1 * step(1.3, 2.1, p))
  add(shell([0.101, 0.127, 0.117], CROWN, HAIRLINE.thin, across, down, 0.95), BONE.head, SLOT.hair, FEATURE.thin)
  add(shell([0.1065, 0.141, 0.1255], CROWN, HAIRLINE.streak, 28, 4, 0.3), BONE.head, SLOT.white, FEATURE.streak, [0.86, 0.68, 0.32])

  add(ball([0.047, 0.045, 0.045], [0, 1.612, -0.126], 9, 6), BONE.head, SLOT.hair, FEATURE.bun)
  add(ball([0.036, 0.034, 0.036], [0, 1.722, -0.07], 8, 5), BONE.head, SLOT.hair, FEATURE.manbun)
  add(tube([[0, 1.665, -0.1], [0, 1.64, -0.165], [0, 1.53, -0.195], [0, 1.41, -0.175]], [0.03, 0.034, 0.027, 0.008], 8), BONE.head, SLOT.hair, FEATURE.pony)
  for (let k = 0; k < 7; k++) {
    const [turn, tip] = [(k / 7) * Math.PI * 2, k % 2 ? 0.5 : 0.25]
    const spike = new THREE.ConeGeometry(0.024, 0.075, 5).translate(0, 0.03, 0).rotateX(tip).rotateY(turn).translate(Math.sin(turn) * 0.045, 1.71, 0.01 + Math.cos(turn) * 0.05)
    add(spike, BONE.head, SLOT.hair, FEATURE.spikes)
  }
  const top: Triple = [0, 1.722, 0]
  add(new THREE.ConeGeometry(0.026, 0.085, 5).translate(...top).translate(0, 0.03, 0.01), BONE.head, SLOT.hair, FEATURE.spikes)
  add(stack([[1.67, 0.08, 0.03, 0, -0.086], [1.5, 0.1, 0.036, 0, -0.106], [1.3, 0.092, 0.03, 0, -0.12], [1.2, 0.06, 0.018, 0, -0.116]], 10), BONE.chest, SLOT.hair, FEATURE.long)
  add(stack([[1.54, 0.036, 0.03, 0, -0.106], [1.46, 0.03, 0.027, 0, -0.118], [1.42, 0.036, 0.03, 0, -0.123], [1.36, 0.028, 0.025, 0, -0.127], [1.32, 0.033, 0.028, 0, -0.127],
    [1.26, 0.025, 0.022, 0, -0.126], [1.22, 0.029, 0.025, 0, -0.124], [1.16, 0.02, 0.018, 0, -0.121], [1.1, 0.024, 0.02, 0, -0.118], [1.04, 0.008, 0.008, 0, -0.116]], 8), BONE.chest, SLOT.hair, FEATURE.plait)
  // A string of jasmine pinned across the back of the hair.
  add(tube([[-0.05, 1.6, -0.107], [-0.02, 1.585, -0.127], [0.02, 1.585, -0.127], [0.05, 1.6, -0.107]], [0.011, 0.013, 0.013, 0.011], 5), BONE.head, SLOT.white, FEATURE.jasmine, [0.95, 0.93, 0.84])
}

function headwear(add: Add, detail: Detail) {
  const fine = detail === 2
  const sides = fine ? 14 : 6
  const crown = stack([[1.662, 0.105, 0.117, 0, -0.002], [1.7, 0.11, 0.122, 0, -0.002], [1.728, 0.104, 0.114, 0, -0.004], [1.736, 0.05, 0.055, 0, -0.004]], sides)
  const peak = lay([[0.08, 0.085, 0.006, 1.668], [0.15, 0.075, 0.005, 1.656], [0.185, 0.045, 0.004, 1.65]], fine ? 8 : 5)
  add(new THREE.ConeGeometry(0.062, 0.17, fine ? 10 : 5).rotateZ(-0.16).translate(0.025, 1.795, -0.01), BONE.head, SLOT.head, FEATURE.partyhat)
  add(shell([0.126, 0.152, 0.142], [0, 1.6, -0.004], HAIRLINE.helmet, fine ? 18 : 8, fine ? 6 : 3), BONE.head, SLOT.head, FEATURE.helmet)
  add(new THREE.BoxGeometry(0.19, 0.016, 0.006).translate(0, 1.6, 0.112), BONE.head, SLOT.white, FEATURE.shades, [0.03, 0.03, 0.04])
  if (!fine) {
    // From a little way off, any other hat is just a hat.
    add(crown, BONE.head, SLOT.head, GROUP.hat)
    add(peak, BONE.head, SLOT.head, FEATURE.cap, [0.7, 0.7, 0.7])
    return
  }
  add(crown, BONE.head, SLOT.head, FEATURE.cap)
  add(peak, BONE.head, SLOT.head, FEATURE.cap, [0.7, 0.7, 0.7])
  add(ball([0.018, 0.018, 0.018], [0.05, 1.88, -0.01], 6, 4), BONE.head, SLOT.white, FEATURE.partyhat, [0.95, 0.93, 0.86])
  add(tube([[-0.118, 1.535, 0.06], [-0.07, 1.515, 0.118], [0.07, 1.515, 0.118], [0.118, 1.535, 0.06]], [0.016, 0.02, 0.02, 0.016], 6), BONE.head, SLOT.head, FEATURE.helmet, [0.8, 0.8, 0.8])

  const frame: Triple = [0.03, 0.03, 0.035]
  for (const side of [-1, 1]) {
    add(new THREE.RingGeometry(0.0172, 0.0222, 12).translate(side * 0.037, 1.598, 0.113), BONE.head, SLOT.white, FEATURE.glasses, frame)
    add(new THREE.BoxGeometry(0.004, 0.005, 0.09).translate(side * 0.093, 1.601, 0.062), BONE.head, SLOT.white, FEATURE.glasses, frame)
    add(new THREE.CircleGeometry(0.0235, 10).translate(side * 0.038, 1.598, 0.1145), BONE.head, SLOT.white, FEATURE.shades, frame)
    add(new THREE.BoxGeometry(0.004, 0.006, 0.09).translate(side * 0.094, 1.602, 0.063), BONE.head, SLOT.white, FEATURE.shades, frame)
    add(new THREE.CylinderGeometry(0.036, 0.036, 0.03, 10).rotateZ(Math.PI / 2).translate(side * 0.112, 1.588, 0.002), BONE.head, SLOT.head, FEATURE.headphones)
  }
  add(new THREE.BoxGeometry(0.03, 0.005, 0.004).translate(0, 1.601, 0.113), BONE.head, SLOT.white, FEATURE.glasses, frame)
  const band: Triple[] = Array.from({ length: 7 }, (_, i) => {
    const angle = (i / 6) * Math.PI
    return [-Math.cos(angle) * 0.113, 1.6 + Math.sin(angle) * 0.142, 0.002]
  })
  add(tube(band, band.map(() => 0.008), 5), BONE.head, SLOT.white, FEATURE.headphones, [0.1, 0.1, 0.11])
  // One flower tucked over the left ear.
  for (let k = 0; k < 5; k++) {
    const turn = (k / 5) * Math.PI * 2
    add(ball([0.012, 0.012, 0.006], [0.103, 1.636 + Math.sin(turn) * 0.014, 0.03 + Math.cos(turn) * 0.014], 5, 3), BONE.head, SLOT.white, FEATURE.flower, [0.86, 0.2, 0.3])
  }
  add(ball([0.007, 0.007, 0.007], [0.108, 1.636, 0.03], 5, 3), BONE.head, SLOT.white, FEATURE.flower, [0.95, 0.8, 0.2])
  add(stack([[1.698, 0.092, 0.102, 0, -0.004], [1.745, 0.098, 0.108, 0, -0.004], [1.746, 0.05, 0.05, 0, -0.004]], 12), BONE.head, SLOT.white, FEATURE.crown, GOLD)
  for (let k = 0; k < 6; k++) {
    const turn = (k / 6) * Math.PI * 2
    add(new THREE.ConeGeometry(0.02, 0.045, 4).translate(Math.sin(turn) * 0.088, 1.765, -0.004 + Math.cos(turn) * 0.098), BONE.head, SLOT.white, FEATURE.crown, GOLD)
  }
  add(stack([[1.435, 0.078, 0.078], [1.47, 0.088, 0.09], [1.505, 0.076, 0.08]], 12, 0, 0, true), BONE.chest, SLOT.head, FEATURE.scarf)
  add(strap([[0.05, 1.46, 0.07], [0.062, 1.32, 0.112], [0.06, 1.16, 0.11]], [[0, 0.3, 1], [0, 0, 1], [0, 0, 1]], 0.036, 0.012, 4), BONE.chest, SLOT.head, FEATURE.scarf)
  // A mortarboard: a close cap, a square board and a tassel.
  add(shell([0.106, 0.135, 0.124], CROWN, () => 1.12, 16, 3), BONE.head, SLOT.white, FEATURE.gradcap, [0.07, 0.07, 0.08])
  add(new THREE.BoxGeometry(0.31, 0.012, 0.31).rotateY(0.5).translate(0, 1.732, -0.004), BONE.head, SLOT.white, FEATURE.gradcap, [0.06, 0.06, 0.07])
  add(tube([[0, 1.742, -0.004], [0.11, 1.742, 0.06], [0.145, 1.73, 0.08], [0.15, 1.65, 0.082]], [0.004, 0.004, 0.004, 0.01], 4), BONE.head, SLOT.white, FEATURE.gradcap, GOLD)
  const cover = new THREE.SphereGeometry(1, 10, 4, 0.27 * Math.PI, 0.46 * Math.PI, 1.66, 0.78).scale(0.1, 0.128, 0.12).translate(0, 1.585, 0.005)
  add(cover, BONE.head, SLOT.white, FEATURE.mask, [0.6, 0.78, 0.88])
}

function clothes(add: Add, detail: Detail) {
  const fine = detail === 2
  add(new THREE.BoxGeometry(0.058, 0.084, 0.006).translate(0, 1.085, 0.107), BONE.chest, SLOT.white, FEATURE.lanyard, [0.92, 0.92, 0.9])
  const drape: Triple[] = [[0.13, 1, -0.116], [0.136, 1.25, -0.12], [0.126, 1.43, -0.04], [0.116, 1.42, 0.05], [0.075, 1.28, 0.112], [0, 1.17, 0.118],
    [-0.075, 1.28, 0.112], [-0.116, 1.42, 0.05], [-0.126, 1.43, -0.04], [-0.136, 1.25, -0.12], [-0.13, 1, -0.116]]
  const away: Triple[] = [[0, 0, -1], [0, 0, -1], [0.2, 1, -0.5], [0.2, 1, 0.6], [0, 0.2, 1], [0, 0, 1], [0, 0.2, 1], [-0.2, 1, 0.6], [-0.2, 1, -0.5], [0, 0, -1], [0, 0, -1]]
  add(strap(drape, away, 0.045, 0.012, fine ? 6 : 4), BONE.chest, SLOT.accent, FEATURE.dupatta)
  // The loose end of a saree: up from the right hip, over the left shoulder and down the back.
  const pallu: Triple[] = [[-0.15, 0.96, 0.07], [-0.07, 1.12, 0.118], [0.05, 1.3, 0.122], [0.128, 1.432, 0.04], [0.136, 1.4, -0.07], [0.125, 1.15, -0.128], [0.115, 0.82, -0.13]]
  const off: Triple[] = [[-0.5, 0, 1], [0, 0, 1], [0, 0.2, 1], [0.2, 1, 0.3], [0.2, 0.6, -1], [0, 0, -1], [0, 0, -1]]
  add(strap(pallu, off, 0.075, 0.011, fine ? 6 : 4), BONE.chest, SLOT.accent, FEATURE.saree)
  add(strap([[0.125, 1.2, 0.108], [0.14, 1.432, 0.02], [0.128, 1.22, -0.112]], [[0, 0, 1], [0, 1, 0], [0, 0, -1]], 0.05, 0.01, 4), BONE.chest, SLOT.white, FEATURE.towel, [0.86, 0.84, 0.76])
  // A hood bunched behind the neck, and a short jacket's worth of T-shirt showing below it.
  add(tube([[-0.085, 1.425, 0.045], [-0.115, 1.445, -0.05], [0, 1.47, -0.125], [0.115, 1.445, -0.05], [0.085, 1.425, 0.045]], [0.026, 0.042, 0.05, 0.042, 0.026], fine ? 8 : 4), BONE.chest, SLOT.top, FEATURE.hood, [0.9, 0.9, 0.9])
  add(stack([[0.866, 0.161, 0.109], [0.94, 0.161, 0.108], [1.0, 0.152, 0.101]], fine ? 14 : 8), BONE.hips, SLOT.accent, FEATURE.crop)
  if (!fine) return

  for (const side of [1, -1]) {
    const flap: Triple[] = [[0, 1.462, -0.06], [side * 0.052, 1.466, -0.026], [side * 0.066, 1.45, 0.03], [side * 0.036, 1.408, 0.081]]
    add(strap(flap, [[0, 0.5, -1], [side, 0.6, -0.3], [side, 0.6, 0.4], [side * 0.2, 0.3, 1]], 0.021, 0.007, 4), BONE.chest, SLOT.top, FEATURE.collar, [0.9, 0.9, 0.9])
    const cord: Triple[] = [[side * 0.015, 1.452, -0.058], [side * 0.056, 1.45, -0.012], [side * 0.058, 1.415, 0.062], [side * 0.03, 1.25, 0.113], [0, 1.13, 0.108]]
    add(strap(cord, [[0, 0.4, -1], [side, 0.5, 0], [side * 0.3, 0.5, 1], [0, 0, 1], [0, 0, 1]], 0.006, 0.004, 4), BONE.chest, SLOT.lanyard, FEATURE.lanyard)
    // Lapels down to a button, on a jacket or a lab coat.
    const lapel: Triple[] = [[side * 0.062, 1.43, 0.045], [side * 0.058, 1.32, 0.103], [side * 0.028, 1.16, 0.106], [side * 0.006, 1.06, 0.1]]
    for (const feature of [FEATURE.lapel, FEATURE.coat]) {
      add(strap(lapel, [[side * 0.5, 0.5, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1]], 0.026, 0.006, 4), BONE.chest, SLOT.top, feature, [0.8, 0.8, 0.8])
    }
    add(tube([[side * 0.03, 1.4, 0.086], [side * 0.034, 1.28, 0.112], [side * 0.032, 1.2, 0.113]], [0.004, 0.004, 0.006], 4), BONE.chest, SLOT.white, FEATURE.hood, [0.9, 0.9, 0.86])
  }
  add(new THREE.BoxGeometry(0.03, 0.034, 0.002).translate(0, 1.095, 0.111), BONE.chest, SLOT.lanyard, FEATURE.lanyard)
  // What shows between the lapels: a white shirt under a jacket, and whatever colour was chosen under a lab coat.
  const wedge = [[1.06, 0.006, 0.003], [1.2, 0.024, 0.004], [1.34, 0.046, 0.005], [1.415, 0.05, 0.004]]
  add(stack(wedge, 6, 0, 0.1035), BONE.chest, SLOT.white, FEATURE.lapel, [0.92, 0.92, 0.9])
  add(stack(wedge, 6, 0, 0.1035), BONE.chest, SLOT.accent, FEATURE.coat)
  add(new THREE.BoxGeometry(0.2, 0.09, 0.008).translate(0, 0.99, 0.101), BONE.hips, SLOT.top, FEATURE.hood, [0.84, 0.84, 0.84])
  // A tucked shirt: the trousers come up over it and a belt holds them there.
  add(stack([[0.85, 0.163, 0.11], [0.9, 0.167, 0.112], [0.925, 0.164, 0.11]], 14), BONE.hips, SLOT.bottom, FEATURE.belt)
  add(stack([[0.922, 0.166, 0.112], [0.95, 0.163, 0.109]], 14), BONE.hips, SLOT.white, FEATURE.belt, [0.1, 0.08, 0.07])
  add(new THREE.BoxGeometry(0.034, 0.03, 0.008).translate(0, 0.936, 0.111), BONE.hips, SLOT.white, FEATURE.belt, [0.7, 0.66, 0.5])
}

function skirts(add: Add, detail: Detail) {
  const sides = detail === 2 ? 14 : detail === 1 ? 8 : 6
  const tunic = detail ? [[0.945, 0.168, 0.113], [0.8, 0.186, 0.125], [0.64, 0.194, 0.131], [0.5, 0.2, 0.135]] : [[0.94, 0.165, 0.11], [0.52, 0.2, 0.135]]
  add(stack(tunic, sides), BONE.skirt, SLOT.top, FEATURE.kurta)
  add(stack(detail ? [[0.935, 0.169, 0.114], [0.8, 0.19, 0.128], [0.66, 0.204, 0.138], [0.53, 0.215, 0.146]] : [[0.93, 0.166, 0.111], [0.53, 0.212, 0.144]], sides), BONE.skirt, SLOT.bottom, FEATURE.skirt)
  if (detail === 0) {
    add(stack([[0.93, 0.168, 0.113], [0.5, 0.2, 0.135], [0.1, 0.215, 0.15]], sides), BONE.skirt, SLOT.bottom, GROUP.robe)
    return
  }
  add(stack([[0.95, 0.17, 0.115], [0.8, 0.188, 0.127], [0.64, 0.196, 0.133], [0.52, 0.2, 0.136]], sides), BONE.skirt, SLOT.top, FEATURE.coat)
  const less = <T>(rows: T[]) => (detail === 2 ? rows : rows.filter((_, i) => i % 2 === 0 || i === rows.length - 1))
  add(stack(less([[0.94, 0.17, 0.115], [0.8, 0.188, 0.127], [0.6, 0.196, 0.133], [0.44, 0.2, 0.137], [0.2, 0.21, 0.145], [0.075, 0.224, 0.158]]), sides), BONE.skirt, SLOT.accent, FEATURE.saree)
  add(stack(less([[0.94, 0.172, 0.117], [0.8, 0.186, 0.127], [0.6, 0.19, 0.13], [0.44, 0.192, 0.131], [0.17, 0.198, 0.136]]), sides), BONE.skirt, SLOT.bottom, FEATURE.wrap)
  if (detail < 2) return
  // The front pleats of a saree, a little proud of the rest.
  add(stack([[0.93, 0.05, 0.03], [0.5, 0.075, 0.034], [0.08, 0.1, 0.04]], 6, -0.02, 0.118), BONE.skirt, SLOT.accent, FEATURE.saree, [0.9, 0.9, 0.9])
}

function* carried(add: Add, detail: Detail): Generator<undefined, void> {
  const fine = detail === 2
  const arm = JOINT.armX
  const grip = new THREE.Vector3(-arm, 1.2, 0.31)
  const tip = new THREE.Vector3(-0.07, 2.06, 0.1)
  const tilt = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tip.clone().sub(grip).normalize())
  const canopy = new THREE.ConeGeometry(0.58, 0.19, fine ? 16 : detail === 1 ? 8 : 6, 1, true)
  const copies: [THREE.BufferGeometry, number][] = [[canopy, 1]]
  if (detail > 0) {
    const under = canopy.clone()
    under.setIndex([...(under.index?.array ?? [])].reverse())
    under.getAttribute('normal').array.forEach((value, i, array) => (array[i] = -value))
    copies.push([under, 0.5])
  }
  for (const [cone, shade] of copies) add(cone.applyQuaternion(tilt).translate(tip.x, tip.y - 0.11, tip.z), BONE.chest, SLOT.canopy, SPECIAL.umbrella, [shade, shade, shade])
  add(sweep([{ centre: grip.toArray(), across: [0.009, 0, 0], deep: [0, 0, 0.009] }, { centre: tip.toArray(), across: [0.009, 0, 0], deep: [0, 0, 0.009] }], 4),
    BONE.chest, SLOT.white, SPECIAL.umbrella, [0.25, 0.25, 0.27])
  if (detail === 0) {
    add(new THREE.BoxGeometry(0.27, 0.36, 0.12).translate(0, 1.22, -0.17), BONE.chest, SLOT.bag, FEATURE.pack)
    return
  }

  yield
  const sides = fine ? 10 : 5
  add(stack(fine ? [[1.02, 0.1, 0.045], [1.06, 0.135, 0.075], [1.3, 0.135, 0.08], [1.4, 0.12, 0.06], [1.43, 0.08, 0.03]] : [[1.03, 0.12, 0.06], [1.3, 0.135, 0.08], [1.42, 0.1, 0.045]], fine ? 10 : 6, 0, -0.168, fine),
    BONE.chest, SLOT.bag, FEATURE.pack)
  add(new THREE.BoxGeometry(0.07, 0.2, 0.26).translate(0.215, 0.87, -0.01), BONE.chest, SLOT.bag, FEATURE.sling)
  // A guitar slung on the back, neck up over the left shoulder.
  const lean = (geometry: THREE.BufferGeometry) => geometry.rotateZ(-0.5).translate(-0.02, 1.12, -0.2)
  add(lean(ball([0.17, 0.19, 0.05], [0, -0.08, 0], sides + 2, 5)), BONE.chest, SLOT.white, FEATURE.guitar, WOOD)
  add(lean(ball([0.13, 0.14, 0.05], [0, 0.17, 0], sides + 2, 5)), BONE.chest, SLOT.white, FEATURE.guitar, WOOD)
  add(lean(new THREE.BoxGeometry(0.045, 0.5, 0.024).translate(0, 0.52, 0.01)), BONE.chest, SLOT.white, FEATURE.guitar, [0.28, 0.17, 0.1])
  add(lean(new THREE.BoxGeometry(0.07, 0.12, 0.022).translate(0, 0.82, 0.005)), BONE.chest, SLOT.white, FEATURE.guitar, [0.2, 0.13, 0.08])
  yield
  // A cricket bat in the right hand, a drafter and its board across the back, a camera on the chest.
  add(new THREE.BoxGeometry(0.105, 0.46, 0.04).translate(-arm, 0.42, 0.05), BONE.foreR, SLOT.white, FEATURE.bat, [0.84, 0.72, 0.5])
  add(new THREE.BoxGeometry(0.036, 0.2, 0.034).translate(-arm, 0.74, 0.05), BONE.foreR, SLOT.white, FEATURE.bat, [0.2, 0.2, 0.24])
  add(new THREE.BoxGeometry(0.11, 0.86, 0.04).rotateZ(0.55).translate(0, 1.2, -0.15), BONE.chest, SLOT.white, FEATURE.drafter, [0.16, 0.18, 0.24])
  add(new THREE.BoxGeometry(0.125, 0.085, 0.06).translate(0, 1.13, 0.135), BONE.chest, SLOT.white, FEATURE.camera, [0.1, 0.1, 0.11])
  add(new THREE.CylinderGeometry(0.034, 0.036, 0.06, sides).rotateX(Math.PI / 2).translate(0, 1.125, 0.19), BONE.chest, SLOT.white, FEATURE.camera, [0.16, 0.16, 0.18])
  // A football under the left arm, and a balloon on a string.
  const football = new THREE.IcosahedronGeometry(0.11, fine ? 1 : 0).translate(arm + 0.085, 1.0, 0.03)
  // Each face of the ball has corners of its own, so every third one can be a black patch.
  add(football, BONE.chest, SLOT.white, FEATURE.football, corner => (Math.floor(corner / 3) % 3 ? [0.92, 0.92, 0.9] : [0.08, 0.08, 0.09]))
  add(ball([0.15, 0.18, 0.15], [arm + 0.12, 2.2, -0.04], fine ? 12 : 6, fine ? 8 : 4), BONE.chest, SLOT.head, FEATURE.balloon)
  add(tube([[arm + 0.03, 0.84, 0.03], [arm + 0.08, 1.5, 0], [arm + 0.12, 2.03, -0.04]], [0.003, 0.003, 0.003], 3, false), BONE.chest, SLOT.white, FEATURE.balloon, [0.85, 0.85, 0.85])
  // A furled umbrella in the left hand, until it rains.
  add(tube([[arm, 0.8, 0.04], [arm, 0.56, 0.05], [arm, 0.24, 0.06]], [0.012, 0.024, 0.008], fine ? 6 : 3), BONE.foreL, SLOT.canopy, FEATURE.brolly)

  yield
  // In the right hand, lying along the palm: it comes up to the face when the elbow bends.
  add(new THREE.BoxGeometry(0.066, 0.132, 0.009).translate(-arm, 0.775, 0.047), BONE.foreR, SLOT.white, SPECIAL.phone, [0.06, 0.06, 0.07])
  // A paper plate on the left palm, level once the forearm is.
  add(new THREE.CylinderGeometry(0.085, 0.07, 0.012, fine ? 12 : 6).rotateX(Math.PI / 2).translate(arm, 0.775, 0.052), BONE.foreL, SLOT.white, SPECIAL.plate, [0.9, 0.88, 0.8])
  add(new THREE.CylinderGeometry(0.03, 0.024, 0.075, fine ? 10 : 5).rotateX(Math.PI / 2).translate(-arm, 0.79, 0.075), BONE.foreR, SLOT.white, SPECIAL.cup, [0.86, 0.84, 0.78])
  // Notes held open in front, and an ice cream: both stand up when the forearm is level.
  add(new THREE.BoxGeometry(0.22, 0.27, 0.016).translate(-arm + 0.11, 0.77, 0.062), BONE.foreR, SLOT.white, SPECIAL.book, [0.88, 0.87, 0.8])
  add(new THREE.ConeGeometry(0.027, 0.095, fine ? 8 : 5).rotateX(-Math.PI / 2).translate(-arm, 0.785, 0.09), BONE.foreR, SLOT.white, SPECIAL.cone, [0.78, 0.56, 0.3])
  add(ball([0.034, 0.034, 0.034], [-arm, 0.785, 0.15], fine ? 8 : 5, fine ? 5 : 3), BONE.foreR, SLOT.white, SPECIAL.cone, [0.93, 0.62, 0.68])
  yield
  // Things that only appear while somebody is playing, dealing or holding them out.
  const across = (geometry: THREE.BufferGeometry) => geometry.rotateZ(0.46).translate(-0.08, 1.0, 0.2)
  add(across(ball([0.19, 0.17, 0.05], [-0.1, 0, 0], sides + 2, 5)), BONE.chest, SLOT.white, SPECIAL.guitar, WOOD)
  add(across(ball([0.14, 0.13, 0.05], [0.13, 0, 0], sides + 2, 5)), BONE.chest, SLOT.white, SPECIAL.guitar, WOOD)
  add(across(new THREE.BoxGeometry(0.5, 0.045, 0.024).translate(0.46, 0, 0.01)), BONE.chest, SLOT.white, SPECIAL.guitar, [0.28, 0.17, 0.1])
  add(across(new THREE.BoxGeometry(0.12, 0.07, 0.022).translate(0.76, 0, 0.005)), BONE.chest, SLOT.white, SPECIAL.guitar, [0.2, 0.13, 0.08])
  for (const [turn, shade] of [[-0.42, 0.95], [0, 0.88], [0.42, 0.95]]) {
    add(new THREE.BoxGeometry(0.052, 0.078, 0.003).translate(0, 0.036, 0).rotateY(turn * 0.2).rotateX(turn).translate(-arm, 0.775, 0.062 + Math.abs(turn) * 0.01), BONE.foreR, SLOT.white, SPECIAL.cards, [shade, shade, shade * 0.97])
  }
  add(new THREE.CylinderGeometry(0.095, 0.095, 0.07, fine ? 12 : 7).rotateX(Math.PI / 2).translate(arm - 0.13, 0.775, 0.085), BONE.foreL, SLOT.white, SPECIAL.cake, [0.42, 0.25, 0.16])
  add(new THREE.CylinderGeometry(0.097, 0.097, 0.016, fine ? 12 : 7).rotateX(Math.PI / 2).translate(arm - 0.13, 0.775, 0.122), BONE.foreL, SLOT.white, SPECIAL.cake, [0.95, 0.9, 0.86])
  add(new THREE.BoxGeometry(0.008, 0.008, 0.05).translate(arm - 0.13, 0.775, 0.15), BONE.foreL, SLOT.white, SPECIAL.cake, [1.6, 1.2, 0.5])
  if (!fine) return
  add(new THREE.BoxGeometry(0.056, 0.116, 0.002).translate(-arm, 0.775, 0.0415), BONE.foreR, SLOT.white, SPECIAL.phone, [0.42, 0.5, 0.62])
  add(ball([0.05, 0.05, 0.022], [arm, 0.775, 0.066], 8, 5), BONE.foreL, SLOT.white, SPECIAL.plate, [0.85, 0.62, 0.2])
  add(new THREE.BoxGeometry(0.1, 0.075, 0.03).translate(0, 1.13, -0.255), BONE.chest, SLOT.bag, FEATURE.pack, [0.75, 0.75, 0.75])
  for (const side of [1, -1]) {
    const belt: Triple[] = [[side * 0.1, 1.4, -0.09], [side * 0.1, 1.432, 0], [side * 0.108, 1.36, 0.088], [side * 0.115, 1.15, 0.1], [side * 0.13, 1.05, 0.02]]
    add(strap(belt, [[0, 1, -0.3], [0, 1, 0], [0, 0.3, 1], [0, 0, 1], [side, 0, 0.5]], 0.02, 0.008, 4), BONE.chest, SLOT.bag, FEATURE.pack, [0.6, 0.6, 0.6])
  }
  const cross: Triple[] = [[-0.13, 1.425, -0.03], [-0.1, 1.4, 0.07], [0.02, 1.2, 0.113], [0.15, 0.99, 0.085], [0.175, 0.94, 0]]
  const lie: Triple[] = [[0, 1, 0], [0, 0.4, 1], [0, 0, 1], [0.6, 0, 1], [1, 0, 0]]
  // One strap does for a tote, a guitar and a drafter: each hangs from the right shoulder.
  for (const feature of [FEATURE.sling, FEATURE.guitar, FEATURE.drafter]) add(strap(cross, lie, 0.016, 0.006, 4), BONE.chest, SLOT.bag, feature, [0.7, 0.7, 0.7])
  for (const side of [1, -1]) {
    add(strap([[side * 0.015, 1.452, -0.058], [side * 0.056, 1.45, -0.012], [side * 0.05, 1.3, 0.1], [side * 0.05, 1.17, 0.125]], [[0, 0.4, -1], [side, 0.5, 0], [0, 0, 1], [0, 0, 1]], 0.008, 0.004, 4),
      BONE.chest, SLOT.white, FEATURE.camera, [0.12, 0.12, 0.13])
  }
}
