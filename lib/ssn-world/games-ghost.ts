import { recall, remember } from './memory'
import type { Point } from './types'

/** Your quickest ride of a course, kept as a dot every half second so you can race it. */
export type Ghost = { time: number; path: number[] }
const EVERY = 0.5
/** Enough for the longest race there is. */
const MOST = 440

const isGhost = (value: unknown): value is Ghost => {
  const { time, path } = (value ?? {}) as Partial<Ghost>
  return typeof time === 'number' && time > 20 && time < 400 && Array.isArray(path) && path.length >= 4 && path.length <= MOST * 2 && path.length % 2 === 0
    && path.every(each => typeof each === 'number' && Math.abs(each) < 20000)
}

export function createGhost(kept = 'games-ghost') {
  let best: Ghost | null = recall<Ghost | null>(kept, null, isGhost)
  let taken: number[] = []
  const place = { x: 0, z: 0, yaw: 0, speed: 0 }
  return {
    clear() {
      taken = []
    },
    record(seconds: number, [x, z]: Point) {
      if (taken.length < MOST * 2 && seconds >= (taken.length / 2) * EVERY) taken.push(Math.round(x * 10), Math.round(z * 10))
    },
    /** Returns true for a new best. The time is the referee's word, so it has to agree with our own dots. */
    keep(time: number) {
      if (taken.length < 4 || time < 20 || !(Math.abs((taken.length / 2) * EVERY - time) < 3) || (best && best.time <= time)) return false
      best = { time, path: taken }
      taken = []
      remember(kept, best)
      return true
    },
    /** Where your past self was at this moment, or null once they are home. */
    at(seconds: number) {
      if (!best) return null
      const { path } = best
      const t = Math.max(0, seconds / EVERY)
      const i = Math.floor(t)
      if (i * 2 + 3 >= path.length) return null
      const [ax, az, bx, bz] = [path[i * 2] / 10, path[i * 2 + 1] / 10, path[i * 2 + 2] / 10, path[i * 2 + 3] / 10]
      const [dx, dz] = [bx - ax, bz - az]
      place.x = ax + dx * (t - i)
      place.z = az + dz * (t - i)
      place.speed = Math.hypot(dx, dz) / EVERY
      if (place.speed > 0.3) place.yaw = Math.atan2(-dx, -dz)
      return place
    },
  }
}
