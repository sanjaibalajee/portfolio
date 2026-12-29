import { copyBall, createBall, FOOTBALL, moveBall, rest, set, STEP, turf, vec, type Ball, type Bar, type Box, type Hit, type Solid, type Turf, type Vec } from './ball'

/**
 * Football, as plain numbers. Positions are measured from the centre of the pitch, and a goal's `side` is
 * -1 for the north end and 1 for the south.
 */

export const SHOTS = 5
export const GOAL = { half: 3.66, height: 2.44, depth: 1.9, post: 0.06 }
/** Where each ball of the five is placed: across from the middle, and out from the goal line. */
export const SPOTS: [number, number][] = [[0, 11], [-4.5, 12.5], [4.5, 12.5], [0, 16.5], [0, 11]]
export const TOP_SPEED = 30
const TURF: Turf = { bounce: 0.92, grip: 0.5, drag: 1 }
const FEET = 0.42
const OPEN: Solid[] = []

export type Shot = 'goal' | 'corner' | 'saved' | 'post' | 'wide' | 'over'
export type FootballEvents = {
  kick: (at: Vec, power: number) => void
  net: (side: number, at: Vec, speed: number) => void
  shot: (what: Shot, score: number, left: number) => void
  /** All five taken. */
  over: (score: number) => void
  /** A goal while just kicking about. */
  casual: () => void
}

export type Pusher = { x: number; z: number; vx: number; vz: number; yaw: number }

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))

export function goalSolids(line: number, side: number): Solid[] {
  const { half, height, depth, post } = GOAL
  const wood = { bounce: 0.62, grip: 0.15, tag: 'post' }
  const net = { bounce: 0.06, grip: 0.7, tag: 'net' }
  const [near, far] = [line + side * 0.12, line + side * depth]
  const sheet = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box =>
    ({ shape: 'box', low: vec(x0, y0, Math.min(z0, z1)), high: vec(x1, y1, Math.max(z0, z1)), ...net })
  return [
    { shape: 'bar', a: vec(-half, 0, line), b: vec(-half, height + 0.06, line), radius: post, ...wood },
    { shape: 'bar', a: vec(half, 0, line), b: vec(half, height + 0.06, line), radius: post, ...wood },
    { shape: 'bar', a: vec(-half, height + 0.06, line), b: vec(half, height + 0.06, line), radius: post, ...wood },
    sheet(-half, half, 0, height, far, far + side * 0.02),
    sheet(-half - 0.02, -half, 0, height, near, far),
    sheet(half, half + 0.02, 0, height, near, far),
    sheet(-half, half, height, height + 0.02, near, far),
  ]
}

/**
 * How to kick a ball so it passes through `target` at `speed`, allowing for drop, drag and spin.
 * Leaves the answer in `ghost.velocity`.
 */
export function solveKick(from: Ball, target: Vec, speed: number, ghost: Ball, ground: Turf, spin: Vec) {
  // Start from the drop a ball would have without any air.
  const flight = Math.hypot(target.x - from.at.x, target.z - from.at.z) / speed
  let [aimX, aimY] = [target.x, target.y + 4.9 * flight * flight]
  const out = vec()
  for (let i = 0; i < 8; i++) {
    copyBall(from, ghost)
    const [dx, dy, dz] = [aimX - from.at.x, aimY - from.at.y, target.z - from.at.z]
    const size = Math.hypot(dx, dy, dz) || 1
    set(out, (dx / size) * speed, (dy / size) * speed, (dz / size) * speed)
    set(ghost.velocity, out.x, out.y, out.z)
    set(ghost.spin, spin.x, spin.y, spin.z)
    ghost.bounces = 0
    let t = 0
    while ((target.z - ghost.at.z) * dz > 0 && t < 2.5) {
      moveBall(ghost, [], ground)
      t += STEP
    }
    aimX += target.x - ghost.at.x
    aimY = clamp(aimY + target.y - ghost.at.y, from.kind.radius, Math.abs(dz) * 0.9 + 1)
  }
  copyBall(from, ghost)
  set(ghost.velocity, out.x, out.y, out.z)
  set(ghost.spin, spin.x, spin.y, spin.z)
}

export function createFootball(lines: { north: number; south: number }, half: number, random: () => number, events: Partial<FootballEvents> = {}) {
  const north = lines.north
  const ball = createBall(FOOTBALL, SPOTS[0][0], FOOTBALL.radius, north + SPOTS[0][1])
  const spare = createBall(FOOTBALL, 1.5, FOOTBALL.radius, 0.6)
  const balls = [ball, spare]
  const ghost = createBall(FOOTBALL)
  const body: Bar = { shape: 'bar', a: vec(), b: vec(), radius: 0.24, bounce: 0.34, grip: 0.3, tag: 'keeper' }
  const goals = [...goalSolids(north, -1), ...goalSolids(lines.south, 1)]
  const solids: Solid[] = [...goals, body]
  /** `dive` runs from 0 on his feet to 1 at full stretch, then back as he gets up. */
  const keeper = { x: 0, z: north + 0.45, dive: 0, lean: 0, reachX: 0, reachY: 1, from: 0, stride: 0, speed: 0, mood: 0, home: north + 0.45 }
  const lost = [0, 0]

  let phase: 'free' | 'placed' | 'flying' | 'result' = 'free'
  let since = 0
  let score = 0
  let taken = 0
  let wet = 0
  let ground = TURF
  let touched: 'keeper' | 'post' | null = null
  let diveAt = -1
  let lastShot: Shot | null = null
  let gaze = 0

  const enter = (next: typeof phase) => {
    phase = next
    since = 0
  }
  const place = () => {
    const [x, out] = SPOTS[Math.min(taken, SHOTS - 1)]
    rest(ball, x, north + out)
    touched = null
    diveAt = -1
    enter('placed')
  }

  /** Decides where the keeper throws himself. He judges the line of the shot but not the bend on it. */
  function read(from: Ball) {
    const { velocity: v, at } = from
    const reachZ = keeper.home
    if (v.z >= -2 || Math.abs(at.x + (v.x * (reachZ - at.z)) / v.z) > GOAL.half + 1.2) return
    copyBall(from, ghost)
    set(ghost.spin, 0, 0, 0)
    let t = 0
    while (ghost.at.z > reachZ && t < 2) {
      moveBall(ghost, [], ground)
      t += STEP
    }
    if (t >= 2) return
    // The further he has to go, the worse he judges it.
    const doubt = 0.26 + Math.abs(ghost.at.x - keeper.x) * 0.34
    keeper.reachX = clamp(ghost.at.x + (random() + random() - 1) * doubt, keeper.x - 2.1, keeper.x + 2.1)
    keeper.reachY = clamp(ghost.at.y + (random() - 0.5) * doubt * 1.2, 0.25, 2.3)
    keeper.from = keeper.x
    diveAt = 0.19 + random() * 0.15
  }

  function moveKeeper() {
    if (diveAt >= 0) {
      diveAt -= STEP
      if (diveAt < 0) keeper.dive = 0.001
    }
    if (keeper.dive > 0 && keeper.dive < 1) {
      keeper.dive = Math.min(1, keeper.dive + STEP / 0.48)
      keeper.mood = 1.1
    } else if (keeper.dive >= 1) {
      keeper.mood -= STEP
      if (keeper.mood <= 0) {
        keeper.x = keeper.from + (keeper.reachX - keeper.from) * 0.45
        keeper.dive = 0
      }
    } else {
      // He shuffles across to cover wherever you are looking, a moment late.
      const want = phase === 'placed' ? clamp(gaze * 0.2, -0.55, 0.55) : clamp(ball.at.x * 0.15, -0.55, 0.55)
      const move = clamp((want - keeper.x) * 2.4, -1.5, 1.5)
      keeper.speed = Math.abs(move)
      keeper.x += move * STEP
      keeper.stride += Math.abs(move) * STEP
    }
    const { dive, from, reachX, reachY, z } = keeper
    if (!dive) {
      set(body.a, keeper.x, 0.3, z)
      set(body.b, keeper.x, 1.65, z)
      return
    }
    const k = 1 - (1 - dive) ** 2
    set(body.b, from + (reachX - from) * k, 1.4 + (reachY - 1.4) * k, z)
    // Feet follow the hands, so his full length covers the ground in between.
    const drag = clamp(Math.abs(reachX - from) - 0.9, 0, 1.3) * Math.sign(reachX - from)
    set(body.a, from + drag * k, 0.25 + Math.min(0.5, reachY * 0.3) * k, z)
  }

  const contact = (which: Ball): Hit => (tag, speed, at) => {
    if (tag === 'net') events.net?.(at.z < 0 ? -1 : 1, at, speed)
    if (which === ball && phase === 'flying' && (tag === 'keeper' || tag === 'post')) touched = tag === 'keeper' ? 'keeper' : touched ?? 'post'
  }
  const contacts = balls.map(contact)

  function settle(what: Shot) {
    lastShot = what
    taken++
    score += what === 'corner' ? 2 : what === 'goal' ? 1 : 0
    enter('result')
    events.shot?.(what, score, SHOTS - taken)
  }

  const inGoal = ({ at, kind }: Ball, side: number) => {
    const line = side < 0 ? lines.north : lines.south
    return (at.z - line) * side > kind.radius && (at.z - line) * side < GOAL.depth && Math.abs(at.x) < GOAL.half && at.y < GOAL.height
  }

  function judge() {
    const { at, velocity: v } = ball
    if (inGoal(ball, -1)) return settle(Math.abs(at.x) > 2.35 && at.y > 1.35 ? 'corner' : 'goal')
    const past = at.z < north - 0.3
    if (past) return settle(touched === 'keeper' ? 'saved' : touched ? 'post' : Math.abs(at.x) < GOAL.half ? 'over' : 'wide')
    const slow = Math.hypot(v.x, v.z) < 0.5
    if (touched && (v.z > 0 && since > 0.7 || slow) || since > 5 || slow && since > 1) settle(touched === 'keeper' ? 'saved' : touched ? 'post' : 'wide')
  }

  /** Someone walking into the ball knocks it along ahead of them. */
  function dribble(which: Ball, { x, z, vx, vz }: Pusher) {
    const { at, velocity: v } = which
    const [dx, dz] = [at.x - x, at.z - z]
    const away = Math.hypot(dx, dz)
    const speed = Math.hypot(vx, vz)
    if (away > FEET + which.kind.radius || at.y > 0.6 || speed < 0.4) return
    const [fx, fz] = [vx / speed, vz / speed]
    const [nx, nz] = away > 0.01 ? [dx / away, dz / away] : [fx, fz]
    if (nx * fx + nz * fz < -0.2) return
    // Mostly where you are heading, a little of where it was struck, so it stays near your feet.
    const [px, pz] = [fx * 0.8 + nx * 0.2, fz * 0.8 + nz * 0.2]
    const push = speed * 1.22 + 0.5
    if (v.x * px + v.z * pz >= push) return
    v.x = px * push
    v.z = pz * push
  }

  return {
    ball, balls, keeper, body, solids, goals,
    get phase() { return phase },
    get score() { return score },
    get left() { return SHOTS - taken },
    get taken() { return taken },
    get lastShot() { return lastShot },
    get playing() { return phase !== 'free' },
    get spot(): [number, number] {
      const [x, out] = SPOTS[Math.min(taken, SHOTS - 1)]
      return [x, north + out]
    },
    start() {
      score = taken = 0
      lastShot = null
      place()
    },
    stop() {
      if (phase === 'free') return
      taken = 0
      place()
      phase = 'free'
      keeper.dive = 0
    },
    setWet(value: number) {
      wet = clamp(value, 0, 1)
      ground = turf(TURF, wet)
    },
    /** Where the player's eyes meet the goal, across from its middle. */
    look(x: number) {
      gaze = clamp(x, -5, 5)
    },
    /**
     * Kick a ball. With a target it goes where you are looking; without one it just goes forwards.
     * `power` is 0 to 1, and past about 0.85 it gets away from you.
     */
    kick(which: Ball, power: number, run: number, yaw: number, pitch: number, target: Vec | null, bend = 0) {
      const speed = Math.min(TOP_SPEED, 11 + 15 * power + run * 0.45)
      const wild = Math.max(0, power - 0.82) * 5
      const spin = vec(0, bend * 9, 0)
      if (target) {
        const loose = 0.16 + wild * 0.55
        const at = vec(target.x + (random() + random() - 1) * loose * 1.6, Math.max(0.12, target.y + (random() - 0.35) * loose * 1.5 + wild * 0.5), target.z)
        solveKick(which, at, speed, ghost, ground, spin)
        copyBall(ghost, which)
      } else {
        const loft = clamp(0.1 + Math.max(0, pitch) * 1.3 + power * 0.18, 0.05, 1)
        const turn = yaw + (random() - 0.5) * 0.05 * (1 + wild)
        set(which.velocity, -Math.sin(turn) * Math.cos(loft) * speed, Math.sin(loft) * speed, -Math.cos(turn) * Math.cos(loft) * speed)
        set(which.spin, Math.cos(yaw) * 12 * loft, spin.y, -Math.sin(yaw) * 12 * loft)
      }
      which.bounces = 0
      events.kick?.(which.at, clamp(speed / TOP_SPEED, 0, 1))
      if (which === ball && phase === 'placed') {
        touched = null
        enter('flying')
      }
      if (keeper.dive === 0 && which.at.z < north + 32) read(which)
    },
    step(player: Pusher | null) {
      since += STEP
      moveKeeper()
      balls.forEach((which, i) => {
        if (player && !(which === ball && phase !== 'free')) dribble(which, player)
        const before = inGoal(which, -1) || inGoal(which, 1)
        const { z } = which.at
        // Nothing but grass in the middle of the pitch.
        const near = z < lines.north + 5 ? solids : z > lines.south - 5 ? goals : OPEN
        moveBall(which, near, ground, STEP, contacts[i])
        if (!before && !(which === ball && phase !== 'free') && (inGoal(which, -1) || inGoal(which, 1))) events.casual?.()
        // Someone always throws it back in the end.
        const gone = Math.abs(which.at.x) > half + 14 || which.at.z < lines.north - 14 || which.at.z > lines.south + 14
        const stuck = pastLine(which) && which.velocity.x === 0 && which.velocity.z === 0
        lost[i] = phase === 'free' || which !== ball ? (gone || stuck ? lost[i] + STEP : 0) : 0
        if (lost[i] > 2.5) {
          lost[i] = 0
          if (which === ball) rest(ball, SPOTS[0][0], north + SPOTS[0][1])
          else rest(spare, 1.5, 0.6)
        }
      })
      if (phase === 'flying') judge()
      else if (phase === 'result' && since > 1.7) {
        if (taken < SHOTS) place()
        else {
          place()
          phase = 'free'
          events.over?.(score)
        }
      }
    },
  }

  function pastLine({ at }: Ball) {
    return at.z < lines.north || at.z > lines.south
  }
}

export type Football = ReturnType<typeof createFootball>
