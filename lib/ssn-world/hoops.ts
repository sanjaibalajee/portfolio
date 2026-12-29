import { BASKETBALL, copyBall, createBall, moveBall, pace, rest, set, STEP, turf, vec, type Ball, type Solid, type Turf, type Vec } from './ball'
import { HOOP } from './fields'

export const RIM = { height: 3.05, radius: 0.23, wire: 0.012 }
const COURT: Turf = { bounce: 1, grip: 0.6, drag: 1 }

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))

export type Hoop = { x: number; z: number; facing: number }
export type HoopsEvents = {
  shoot: (at: Vec) => void
  score: (inARow: number) => void
  miss: () => void
  rattle: (at: Vec, speed: number) => void
}

/** `z` is the end line and `facing` points into the court. */
export function hoopSolids({ x, z, facing }: Hoop): Solid[] {
  const board = z + facing * HOOP.board
  const pole = z + facing * HOOP.post
  const ring = Array.from({ length: 14 }, (_, i): Solid => {
    const point = (k: number) => {
      const angle = (k / 14) * Math.PI * 2
      return vec(x + Math.cos(angle) * RIM.radius, RIM.height, z + facing * HOOP.rim + Math.sin(angle) * RIM.radius)
    }
    return { shape: 'bar', a: point(i), b: point(i + 1), radius: RIM.wire, bounce: 0.5, grip: 0.3, tag: 'rim' }
  })
  return [
    { shape: 'box', low: vec(x - 0.9, 2.9, board - 0.03), high: vec(x + 0.9, 3.95, board + 0.03), bounce: 0.62, grip: 0.3, tag: 'board' },
    { shape: 'bar', a: vec(x, 0, pole), b: vec(x, 3.3, pole), radius: 0.09, bounce: 0.5, grip: 0.3, tag: 'post' },
    ...ring,
  ]
}

/** One basketball court with a ball lying on it. */
export function createHoops(hoops: Hoop[], home: { x: number; z: number }, random: () => number, events: Partial<HoopsEvents> = {}) {
  const ball = createBall(BASKETBALL, home.x, BASKETBALL.radius, home.z)
  const ghost = createBall(BASKETBALL)
  const solids = hoops.flatMap(hoopSolids)
  let held = false
  let shot = -1
  let streak = 0
  let ground = COURT
  let from = 0

  const hit = (tag: string, speed: number, at: Vec) => {
    if (tag !== 'ground') events.rattle?.(at, speed)
  }

  /** The hoop you are looking towards, or the nearer one if neither. */
  function towards(x: number, z: number, yaw: number) {
    let best = hoops[0]
    let least = Infinity
    for (const hoop of hoops) {
      const [dx, dz] = [hoop.x - x, hoop.z + hoop.facing * HOOP.rim - z]
      const off = Math.abs(Math.atan2(Math.sin(Math.atan2(-dx, -dz) - yaw), Math.cos(Math.atan2(-dx, -dz) - yaw)))
      if (off * 8 + Math.hypot(dx, dz) * 0.1 < least) {
        least = off * 8 + Math.hypot(dx, dz) * 0.1
        best = hoop
      }
    }
    return best
  }

  /** The speed at which an arc from `start` drops through a hoop `away` metres off. */
  function arc(start: Ball, dirX: number, dirZ: number, away: number, angle: number) {
    let speed = Math.sqrt((9.81 * away * away) / Math.max(0.5, 2 * Math.cos(angle) ** 2 * (away * Math.tan(angle) - (RIM.height - start.at.y))))
    for (let i = 0; i < 10; i++) {
      copyBall(start, ghost)
      set(ghost.velocity, dirX * Math.cos(angle) * speed, Math.sin(angle) * speed, dirZ * Math.cos(angle) * speed)
      for (let t = 0; t < 4 && !(ghost.velocity.y < 0 && ghost.at.y <= RIM.height); t += STEP) moveBall(ghost, [], ground)
      const got = Math.hypot(ghost.at.x - start.at.x, ghost.at.z - start.at.z)
      speed *= Math.sqrt(away / Math.max(0.2, got))
    }
    return Math.min(speed, 16)
  }

  return {
    ball, solids,
    get held() { return held },
    get streak() { return streak },
    get flying() { return shot >= 0 },
    take() {
      held = true
      shot = -1
    },
    drop() {
      if (!held) return
      held = false
      set(ball.velocity, 0, 0, 0)
    },
    reset() {
      held = false
      shot = -1
      streak = 0
      rest(ball, home.x, home.z)
    },
    setWet(wet: number) {
      ground = turf(COURT, wet)
    },
    /** Shoots at whichever hoop you face. Looking straight at it matters; so do distance and standing still. */
    shoot(yaw: number, moving: number) {
      if (!held) return
      held = false
      const hoop = towards(ball.at.x, ball.at.z, yaw)
      const [dx, dz] = [hoop.x - ball.at.x, hoop.z + hoop.facing * HOOP.rim - ball.at.z]
      const away = Math.hypot(dx, dz)
      const wanted = Math.atan2(-dx, -dz)
      const off = Math.atan2(Math.sin(yaw - wanted), Math.cos(yaw - wanted))
      // Close enough counts as straight; anything more is your own fault.
      const spread = 0.008 + away * 0.0016 + moving * 0.006
      const turn = wanted + Math.sign(off) * Math.max(0, Math.abs(off) - 0.09) + (random() + random() - 1) * spread
      const angle = clamp(0.89 + 0.5 / away, Math.atan2(RIM.height - ball.at.y, away) + 0.35, 1.35)
      const speed = arc(ball, -Math.sin(turn), -Math.cos(turn), away, angle) * (1 + (random() + random() - 1) * (0.012 + away * 0.0028 + moving * 0.008))
      set(ball.velocity, -Math.sin(turn) * Math.cos(angle) * speed, Math.sin(angle) * speed, -Math.cos(turn) * Math.cos(angle) * speed)
      set(ball.spin, Math.cos(turn) * 12, 0, -Math.sin(turn) * 12)
      ball.bounces = 0
      shot = 0
      from = away
      events.shoot?.(ball.at)
    },
    get distance() { return from },
    step() {
      if (held) return
      const above = ball.at.y
      moveBall(ball, solids, ground, STEP, hit)
      if (shot >= 0) {
        shot += STEP
        const through = above >= RIM.height && ball.at.y < RIM.height && hoops.some(({ x, z, facing }) => Math.hypot(ball.at.x - x, ball.at.z - z - facing * HOOP.rim) < RIM.radius)
        if (through) {
          shot = -1
          streak++
          // The net takes the pace off it.
          ball.velocity.x *= 0.35
          ball.velocity.z *= 0.35
          events.score?.(streak)
        } else if (ball.bounces > 0 || shot > 6) {
          shot = -1
          streak = 0
          events.miss?.()
        }
      }
      if (Math.hypot(ball.at.x - home.x, ball.at.z - home.z) > 34 && pace(ball.velocity) < 0.5) rest(ball, home.x, home.z)
    },
  }
}

export type Hoops = ReturnType<typeof createHoops>
