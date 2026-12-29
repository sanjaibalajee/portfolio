/** How balls fly, bounce, spin and roll. No three.js and no clock: the same inputs always give the same flight. */

export type Vec = { x: number; y: number; z: number }

/** Length of one step in seconds. Everything in the games moves in whole steps, whatever the frame rate. */
export const STEP = 1 / 120
const GRAVITY = 9.81
/** Below this speed into a surface a ball settles instead of bouncing. */
const SETTLE = 0.4
/** How hard it is to spin: 0.4 for a solid ball, nearer 0.6 for a hollow one. */
const INERTIA = 0.5
const TOUCHING = 1e-6

export type BallKind = {
  radius: number
  /** Share of speed kept when it bounces on hard, dry ground. */
  bounce: number
  /** Air resistance per metre travelled. */
  drag: number
  /** How strongly spin bends the flight. */
  curl: number
  /** Slowing while rolling on dry grass, in metres a second squared. */
  roll: number
}

export const CRICKET: BallKind = { radius: 0.036, bounce: 0.6, drag: 0.0068, curl: 0.0012, roll: 2.1 }
export const FOOTBALL: BallKind = { radius: 0.11, bounce: 0.66, drag: 0.0125, curl: 0.042, roll: 1.25 }
export const BASKETBALL: BallKind = { radius: 0.12, bounce: 0.76, drag: 0.02, curl: 0.004, roll: 0.55 }

type Feel = { bounce: number; grip: number; tag: string }
/** A rounded post between two points. */
export type Bar = Feel & { shape: 'bar'; a: Vec; b: Vec; radius: number }
/** An upright box, square to the axes. */
export type Box = Feel & { shape: 'box'; low: Vec; high: Vec }
export type Solid = Bar | Box

/** What the ground is like. `bounce` multiplies the ball's own, and `drag` its rolling resistance. */
export type Turf = { bounce: number; grip: number; drag: number }

/** Wet grass: a lower bounce, less grip so the ball skids on, and a slower roll. */
export const turf = (dry: Turf, wet: number): Turf => ({
  bounce: dry.bounce * (1 - 0.18 * wet), grip: dry.grip * (1 - 0.55 * wet), drag: dry.drag * (1 + 0.5 * wet),
})

export type Ball = {
  kind: BallKind
  at: Vec
  velocity: Vec
  /** Radians a second about each axis. */
  spin: Vec
  /** Sideways push in the air, for swing bowling. Gone after the first bounce. */
  swing: number
  bounces: number
}

export const vec = (x = 0, y = 0, z = 0): Vec => ({ x, y, z })
export const set = (v: Vec, x: number, y: number, z: number) => {
  v.x = x
  v.y = y
  v.z = z
}
export const pace = ({ x, y, z }: Vec) => Math.hypot(x, y, z)

export const createBall = (kind: BallKind, x = 0, y = kind.radius, z = 0): Ball =>
  ({ kind, at: vec(x, y, z), velocity: vec(), spin: vec(), swing: 0, bounces: 0 })

export function copyBall(from: Ball, to: Ball) {
  to.kind = from.kind
  set(to.at, from.at.x, from.at.y, from.at.z)
  set(to.velocity, from.velocity.x, from.velocity.y, from.velocity.z)
  set(to.spin, from.spin.x, from.spin.y, from.spin.z)
  to.swing = from.swing
  to.bounces = from.bounces
  return to
}

export function rest(ball: Ball, x: number, z: number, y = ball.kind.radius) {
  set(ball.at, x, y, z)
  set(ball.velocity, 0, 0, 0)
  set(ball.spin, 0, 0, 0)
  ball.swing = ball.bounces = 0
}

/** Energy per kilogram: height, movement and spin. */
export const energy = ({ kind, at, velocity: v, spin }: Ball) =>
  GRAVITY * at.y + (v.x ** 2 + v.y ** 2 + v.z ** 2 + INERTIA * kind.radius ** 2 * (spin.x ** 2 + spin.y ** 2 + spin.z ** 2)) / 2

export type Hit = (tag: string, speed: number, at: Vec) => void

const travel = vec()
const normal = vec()
const found = vec()

/** Fills `found` with the way out of the bar from a point relative to its start, and returns the distance from its middle. */
function wayOut(x: number, y: number, z: number, bx: number, by: number, bz: number, length2: number) {
  const k = Math.max(0, Math.min(1, (x * bx + y * by + z * bz) / (length2 || 1)))
  const dx = x - bx * k
  const dy = y - by * k
  const dz = z - bz * k
  const size = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1
  set(found, dx / size, dy / size, dz / size)
  return size
}

/** Share of `travel` before a ball of radius `r` meets the bar, or 2 if it doesn't. Fills `found` with the way out. */
function meetBar({ a, b, radius }: Bar, p: Vec, r: number) {
  const reach = radius + r
  const bx = b.x - a.x
  const by = b.y - a.y
  const bz = b.z - a.z
  const ox = p.x - a.x
  const oy = p.y - a.y
  const oz = p.z - a.z
  const length2 = bx * bx + by * by + bz * bz
  if (wayOut(ox, oy, oz, bx, by, bz, length2) <= reach) return found.x * travel.x + found.y * travel.y + found.z * travel.z < 0 ? 0 : 2

  const dd = travel.x * travel.x + travel.y * travel.y + travel.z * travel.z
  if (dd === 0) return 2
  const bd = bx * travel.x + by * travel.y + bz * travel.z
  const bo = bx * ox + by * oy + bz * oz
  const od = ox * travel.x + oy * travel.y + oz * travel.z
  const oo = ox * ox + oy * oy + oz * oz
  let first = 2
  // The straight part.
  const qa = length2 * dd - bd * bd
  if (qa > 1e-12) {
    const qb = length2 * od - bo * bd
    const root = qb * qb - qa * (length2 * oo - bo * bo - reach * reach * length2)
    if (root >= 0) {
      const s = (-qb - Math.sqrt(root)) / qa
      const along = bo + s * bd
      if (along >= 0 && along <= length2 && s >= 0 && s <= 1) first = s
    }
  }
  // The rounded ends.
  for (let end = 0; end < 2; end++) {
    const x = ox - bx * end
    const y = oy - by * end
    const z = oz - bz * end
    const half = x * travel.x + y * travel.y + z * travel.z
    const root = half * half - dd * (x * x + y * y + z * z - reach * reach)
    if (root < 0) continue
    const s = (-half - Math.sqrt(root)) / dd
    if (s >= 0 && s < first && s <= 1) first = s
  }
  if (first <= 1) wayOut(ox + travel.x * first, oy + travel.y * first, oz + travel.z * first, bx, by, bz, length2)
  return first
}

const AXES = ['x', 'y', 'z'] as const

function meetBox({ low, high }: Box, p: Vec, r: number) {
  let enter = -Infinity
  let leave = Infinity
  let face: (typeof AXES)[number] = 'x'
  let within = true
  let shallow = Infinity
  let nearest: (typeof AXES)[number] = 'x'
  for (const axis of AXES) {
    const from = low[axis] - r
    const to = high[axis] + r
    const depth = Math.min(p[axis] - from, to - p[axis])
    if (depth < -TOUCHING) within = false
    if (depth < shallow) {
      shallow = depth
      nearest = axis
    }
    const d = travel[axis]
    if (d === 0) {
      if (p[axis] < from || p[axis] > to) enter = Infinity
      continue
    }
    const near = (d > 0 ? from - p[axis] : to - p[axis]) / d
    if (near > enter) {
      enter = near
      face = axis
    }
    leave = Math.min(leave, (d > 0 ? to - p[axis] : from - p[axis]) / d)
  }
  set(found, 0, 0, 0)
  if (within) {
    found[nearest] = p[nearest] * 2 > low[nearest] + high[nearest] ? 1 : -1
    return found[nearest] * travel[nearest] < 0 ? 0 : 2
  }
  if (enter > leave || enter < 0 || enter > 1) return 2
  found[face] = travel[face] > 0 ? -1 : 1
  return enter
}

/** Friction at the point of contact: turns sliding into spin and back, and never adds energy. */
function rub(ball: Ball, n: Vec, push: number, grip: number) {
  const { velocity: v, spin, kind: { radius } } = ball
  const into = v.x * n.x + v.y * n.y + v.z * n.z
  const x = v.x - n.x * into - radius * (spin.y * n.z - spin.z * n.y)
  const y = v.y - n.y * into - radius * (spin.z * n.x - spin.x * n.z)
  const z = v.z - n.z * into - radius * (spin.x * n.y - spin.y * n.x)
  const slip = Math.hypot(x, y, z)
  if (slip < 1e-9) return
  const change = Math.min(grip * push, slip / (1 + 1 / INERTIA)) / slip
  v.x -= x * change
  v.y -= y * change
  v.z -= z * change
  const twist = change / (INERTIA * radius)
  spin.x += (n.y * z - n.z * y) * twist
  spin.y += (n.z * x - n.x * z) * twist
  spin.z += (n.x * y - n.y * x) * twist
}

function strike(ball: Ball, n: Vec, bounce: number, grip: number) {
  const { velocity: v } = ball
  const into = -(v.x * n.x + v.y * n.y + v.z * n.z)
  if (into <= 0) return 0
  const kept = into < SETTLE ? 0 : bounce
  const push = into * (1 + kept)
  v.x += n.x * push
  v.y += n.y * push
  v.z += n.z * push
  rub(ball, n, push, grip)
  return into
}

const UP = vec(0, 1, 0)

/** Moves a ball on by `time` seconds. It is swept along its path, so nothing is skipped however fast it goes. */
export function moveBall(ball: Ball, solids: readonly Solid[], ground: Turf, time = STEP, hit?: Hit) {
  const { kind, at, velocity: v, spin } = ball
  const floor = kind.radius
  let speed = pace(v)
  let grounded = at.y <= floor + TOUCHING && v.y <= 0

  if (grounded) {
    v.y = 0
    if (speed === 0 && spin.x === 0 && spin.y === 0 && spin.z === 0) return
    rub(ball, UP, GRAVITY * time, ground.grip)
    speed = Math.hypot(v.x, v.z)
    const slowed = speed < 0.04 ? 0 : Math.max(0, 1 - (kind.roll * ground.drag * time) / speed)
    v.x *= slowed
    v.z *= slowed
    set(spin, spin.x * slowed, spin.y * slowed * 0.99, spin.z * slowed)
    if (slowed === 0) set(spin, 0, 0, 0)
  } else if (speed > 0) {
    // Spin and swing only turn the ball; they never speed it up.
    const side = ball.swing / (Math.hypot(v.x, v.z) || 1)
    const x = v.x + (kind.curl * (spin.y * v.z - spin.z * v.y) + v.z * side) * time
    const y = v.y + kind.curl * (spin.z * v.x - spin.x * v.z) * time
    const z = v.z + (kind.curl * (spin.x * v.y - spin.y * v.x) - v.x * side) * time
    const keep = speed / Math.hypot(x, y, z) / (1 + kind.drag * speed * time)
    set(v, x * keep, y * keep, z * keep)
    const faded = 1 - 0.25 * time
    set(spin, spin.x * faded, spin.y * faded, spin.z * faded)
  }

  let left = time
  for (let turn = 0; turn < 6 && left > 0; turn++) {
    const fall = grounded ? 0 : GRAVITY
    set(travel, v.x * left, v.y * left - (fall * left * left) / 2, v.z * left)
    let first = 2
    let bounce = 0
    let grip = 0
    let tag = ''
    if (travel.y < 0 && at.y + travel.y < floor) {
      first = Math.max(0, (floor - at.y) / travel.y)
      set(normal, 0, 1, 0)
      bounce = kind.bounce * ground.bounce
      grip = ground.grip
      tag = 'ground'
    }
    for (const solid of solids) {
      const s = solid.shape === 'bar' ? meetBar(solid, at, floor) : meetBox(solid, at, floor)
      if (s > 1 || s >= first) continue
      first = s
      set(normal, found.x, found.y, found.z)
      ;({ bounce, grip, tag } = solid)
    }
    const share = Math.min(1, first)
    at.x += travel.x * share
    at.y += travel.y * share
    at.z += travel.z * share
    v.y -= fall * left * share
    left -= left * share
    if (first > 1) break
    const into = strike(ball, normal, bounce, grip)
    if (tag === 'ground') {
      at.y = floor
      ball.swing = 0
      ball.bounces++
      if (v.y < 1e-3) {
        v.y = 0
        grounded = true
      }
    } else if (grounded && v.y > 0) grounded = false
    if (into > 0) hit?.(tag, into, at)
  }
}

/** Turns frame times into whole steps. */
export function createClock() {
  let owed = 0
  return {
    /** Time not yet spent, for drawing between steps. */
    get spare() {
      return owed
    },
    run(delta: number, step: () => void) {
      owed += Math.min(delta, 0.25)
      while (owed >= STEP - 1e-9) {
        owed -= STEP
        step()
      }
      owed = Math.max(0, owed)
    },
  }
}
