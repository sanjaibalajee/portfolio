import { evenly, type Leg } from './traffic-roads'
import type { Point } from './types'

/** Metres between the poses a track is made of. */
export const STEP = 1
const CHUNK = 12

/** What matters about a vehicle to the road: its box, and where the axles are ahead of its origin. */
export type Frame = { length: number; width: number; back: number; front: number; rear: number }
export type Pose = { x: number; z: number; yaw: number }
/** A place to stop: how far along, for how many seconds, and what it is called. */
export type Halt = { s: number; wait: number; name?: string }

const angle = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b))
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** The same line moved `left` metres to the side, facing along it. */
export const beside = (line: Point[], left: number): Point[] => line.map(([x, z], i) => {
  const [ax, az] = line[Math.max(0, i - 1)]
  const [bx, bz] = line[Math.min(line.length - 1, i + 1)]
  const length = Math.hypot(bx - ax, bz - az) || 1
  return [x + ((bz - az) / length) * left, z - ((bx - ax) / length) * left]
})

/**
 * The line a driver's front wheels take through a journey: in the left lane, swinging round corners.
 * `radius` is how tightly they like to turn, `hug` how far into their own half they keep, 0 to 1.
 */
export function laneLine(legs: Leg[], halfWidth: number, radius: number, hug = 1): Point[] {
  const lanes = legs.map(({ line, width, way }) => {
    const left = way ? 0 : clamp(Math.min(width / 4, width / 2 - halfWidth - 0.3), 0, 3.2) * hug
    return { points: beside(evenly(line, 2), left), trimStart: 0, trimEnd: 0 }
  })
  const heading = (points: Point[], at: number) => {
    const [a, b] = at ? [points[Math.max(0, points.length - 4)], points[points.length - 1]] : [points[0], points[Math.min(points.length - 1, 3)]]
    return Math.atan2(b[1] - a[1], b[0] - a[0])
  }
  for (let i = 1; i < lanes.length; i++) {
    const turn = Math.abs(angle(heading(lanes[i].points, 0), heading(lanes[i - 1].points, 1)))
    const want = clamp(radius * Math.tan(Math.min(turn, 2.4) / 2) + 2, 3, 16)
    lanes[i - 1].trimEnd = Math.min(want, lanes[i - 1].points.length * 2 * 0.42)
    lanes[i].trimStart = Math.min(want, lanes[i].points.length * 2 * 0.42)
  }
  const out: Point[] = []
  lanes.forEach(({ points, trimStart, trimEnd }) => {
    const kept = points.slice(Math.round(trimStart / 2), points.length - Math.round(trimEnd / 2))
    const next = kept.length > 1 ? kept : points.slice(0, 2)
    if (out.length > 1) out.push(...bend(out[out.length - 2], out[out.length - 1], next[0], next[1]))
    out.push(...next)
  })
  return soften(evenly(out, STEP), Math.round(radius / 3))
}

/** A curve from the end of one straight to the start of the next. */
function bend(before: Point, a: Point, b: Point, after: Point) {
  const reach = dist(a, b) * 0.42
  const [la, lb] = [dist(before, a) || 1, dist(b, after) || 1]
  const c: Point = [a[0] + ((a[0] - before[0]) / la) * reach, a[1] + ((a[1] - before[1]) / la) * reach]
  const d: Point = [b[0] - ((after[0] - b[0]) / lb) * reach, b[1] - ((after[1] - b[1]) / lb) * reach]
  const count = Math.ceil(dist(a, b) / 1.5)
  return Array.from({ length: Math.max(0, count - 1) }, (_, i): Point => {
    const t = (i + 1) / count
    const u = 1 - t
    const [p, q, r, s] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
    return [a[0] * p + c[0] * q + d[0] * r + b[0] * s, a[1] * p + c[1] * q + d[1] * r + b[1] * s]
  })
}

export function soften(points: Point[], reach: number, passes = 2) {
  let line = points
  for (let pass = 0; pass < passes; pass++) {
    const from = line
    line = from.map((p, i) => {
      const r = Math.min(reach, i, from.length - 1 - i)
      if (!r) return p
      let [x, z] = [0, 0]
      for (let k = i - r; k <= i + r; k++) {
        x += from[k][0]
        z += from[k][1]
      }
      return [x / (r * 2 + 1), z / (r * 2 + 1)]
    })
  }
  return line
}

/** Somewhere a line has to give way to something beside the road: which way it is running there, and how far it moves over. */
export type Nudge = { x: number; z: number; along: Point; over: Point }
const GIVE = 11

/** The line moved over a little wherever it was nudged, and back again after. */
export const eased = (line: Point[], nudges: readonly Nudge[]): Point[] => (nudges.length ? line.map((p, i): Point => {
  const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]]
  let [x, z] = p
  for (const { x: nx, z: nz, along, over } of nudges) {
    const [dx, dz] = [p[0] - nx, p[1] - nz]
    const away = dx * dx + dz * dz
    if (away > GIVE * GIVE || (b[0] - a[0]) * along[0] + (b[1] - a[1]) * along[1] <= 0) continue
    const share = 0.5 + 0.5 * Math.cos((Math.sqrt(away) / GIVE) * Math.PI)
    x += over[0] * share
    z += over[1] * share
  }
  return [x, z]
}) : line)

/** Where the back wheels go when the front ones follow a line: they are pulled along behind and cut the corners. */
export function towed(line: Point[], base: number, yaw?: number): Point[] {
  const [a, b] = [line[0], line[Math.min(line.length - 1, 3)]]
  const first = yaw === undefined ? Math.hypot(b[0] - a[0], b[1] - a[1]) || 1 : 1
  let x = yaw === undefined ? a[0] - ((b[0] - a[0]) / first) * base : a[0] + Math.sin(yaw) * base
  let z = yaw === undefined ? a[1] - ((b[1] - a[1]) / first) * base : a[1] + Math.cos(yaw) * base
  return line.map(([fx, fz]) => {
    const pull = (Math.hypot(fx - x, fz - z) - base) / (Math.hypot(fx - x, fz - z) || 1)
    x += (fx - x) * pull
    z += (fz - z) * pull
    return [x, z]
  })
}

/** Leaves a line for a straight that crosses it, by an arc of the given radius. The straight runs from far off to `end`. */
export function turnOff(line: Point[], end: Point, yaw: number, radius: number): Point[] | null {
  const [dx, dz] = [-Math.sin(yaw), -Math.cos(yaw)]
  for (let i = line.length - 1; i > 0; i--) {
    const [ax, az] = line[i - 1]
    const [ux, uz] = [line[i][0] - ax, line[i][1] - az]
    const cross = ux * dz - uz * dx
    if (Math.abs(cross) < 1e-6) continue
    const t = ((end[0] - ax) * dz - (end[1] - az) * dx) / cross
    if (t < 0 || t > 1) continue
    const corner: Point = [ax + ux * t, az + uz * t]
    const theta = Math.abs(angle(Math.atan2(dz, dx), Math.atan2(uz, ux)))
    const trim = radius * Math.tan(theta / 2)
    if (dist(corner, end) < trim || (end[0] - corner[0]) * dx + (end[1] - corner[1]) * dz < 0) return null
    let [k, walked] = [i - 1, dist(corner, line[i - 1])]
    while (k > 0 && walked < trim) walked += dist(line[k], line[--k])
    if (walked < trim) return null
    const start = line[k]
    const way = Math.atan2(corner[1] - start[1], corner[0] - start[0])
    const [sx, sz] = [corner[0] - Math.cos(way) * trim, corner[1] - Math.sin(way) * trim]
    const turn = angle(Math.atan2(dz, dx), way)
    const side = Math.sign(turn) || 1
    const [cx, cz] = [sx - Math.sin(way) * radius * side, sz + Math.cos(way) * radius * side]
    const count = Math.max(2, Math.ceil((Math.abs(turn) * radius) / 0.6))
    const arc = Array.from({ length: count + 1 }, (_, n): Point => {
      const at = way + (turn * n) / count
      return [cx + Math.sin(at) * radius * side, cz - Math.cos(at) * radius * side]
    })
    return [...line.slice(0, k + 1), ...arc, end]
  }
  return null
}

/** Some of a journey with the back wheels' line already worked out, driven forwards or in reverse. */
export type Stretch = { rear: Point[]; back?: boolean }

/**
 * Everything about one journey for one kind of vehicle, looked up by distance along it: where it is, which way it points,
 * how fast it can comfortably go, and which patch of ground it covers. Driving it is then only a matter of when.
 */
export class Track {
  readonly length: number
  readonly count: number
  readonly x: Float32Array
  readonly z: Float32Array
  readonly yaw: Float32Array
  readonly pace: Float32Array
  /** 1 forwards, -1 in reverse. */
  readonly gear: Int8Array
  /** Circles round every dozen poses, to rule most of the track out at a glance. */
  private round: Float32Array
  halts: Halt[] = []
  /** Which side the last thing found by `hits` was on: 1 right, -1 left. */
  side = 1

  constructor(stretches: Stretch[], readonly frame: Frame, { grip = 1.7, top = 8.3 } = {}) {
    const poses: { x: number; z: number; yaw: number; gear: number }[] = []
    for (const { rear, back } of stretches) {
      const points = evenly(rear, STEP)
      points.forEach((p, i) => {
        const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]]
        const [dx, dz] = back ? [a[0] - b[0], a[1] - b[1]] : [b[0] - a[0], b[1] - a[1]]
        const yaw = Math.atan2(-dx, -dz)
        if (i === 0 && poses.length) return
        poses.push({ x: p[0] + Math.sin(yaw) * frame.rear, z: p[1] + Math.cos(yaw) * frame.rear, yaw, gear: back ? -1 : 1 })
      })
    }
    this.count = poses.length
    this.length = (poses.length - 1) * STEP
    this.x = Float32Array.from(poses, p => p.x)
    this.z = Float32Array.from(poses, p => p.z)
    this.gear = Int8Array.from(poses, p => p.gear)
    // Kept unwound, so halfway between two headings is always the short way round.
    this.yaw = new Float32Array(poses.length)
    poses.forEach((p, i) => { this.yaw[i] = i ? this.yaw[i - 1] + angle(p.yaw, this.yaw[i - 1]) : p.yaw })
    this.pace = new Float32Array(poses.length)
    for (let i = 0; i < poses.length; i++) {
      const [a, b] = [Math.max(0, i - 2), Math.min(poses.length - 1, i + 2)]
      const bend = Math.abs(this.yaw[b] - this.yaw[a]) / Math.max(1, (b - a) * STEP)
      this.pace[i] = Math.min(poses[i].gear < 0 ? 1.6 : top, Math.sqrt(grip / Math.max(bend, 1e-4)))
    }
    this.round = new Float32Array(Math.ceil(this.count / CHUNK) * 3)
    const half = Math.hypot(frame.length, frame.width) / 2 + Math.abs(frame.back) + 0.6
    for (let c = 0; c * CHUNK < this.count; c++) {
      const [from, to] = [c * CHUNK, Math.min(this.count - 1, (c + 1) * CHUNK)]
      const [mx, mz] = [(this.x[from] + this.x[to]) / 2, (this.z[from] + this.z[to]) / 2]
      let reach = 0
      for (let i = from; i <= to; i++) reach = Math.max(reach, Math.hypot(this.x[i] - mx, this.z[i] - mz))
      this.round.set([mx, mz, reach + half], c * 3)
    }
  }

  /** Come through a stretch no faster than this. */
  slow(from: number, to: number, pace: number) {
    for (let i = Math.max(0, Math.floor(from)); i <= Math.min(this.count - 1, Math.ceil(to)); i++) this.pace[i] = Math.min(this.pace[i], pace)
  }

  /** Slow down in good time for whatever is coming, and pick up again gently. Call once every limit is in. */
  settle(brake = 1.1, pull = 0.9) {
    for (const { s } of this.halts) this.pace[Math.round(s)] = 0.5
    this.pace[this.count - 1] = Math.min(this.pace[this.count - 1], 30)
    for (let i = this.count - 2; i >= 0; i--) {
      if (this.gear[i] !== this.gear[i + 1]) this.pace[i] = 0.4
      this.pace[i] = Math.min(this.pace[i], Math.sqrt(this.pace[i + 1] ** 2 + 2 * brake * STEP))
    }
    for (let i = 1; i < this.count; i++) this.pace[i] = Math.min(this.pace[i], Math.sqrt(this.pace[i - 1] ** 2 + 2 * pull * STEP))
    return this
  }

  paceAt(s: number) {
    return this.pace[clamp(Math.round(s), 0, this.count - 1)]
  }

  at(s: number, out: Pose) {
    const f = clamp(s, 0, this.count - 1.001)
    const i = Math.floor(f)
    const t = f - i
    out.x = this.x[i] + (this.x[i + 1] - this.x[i]) * t
    out.z = this.z[i] + (this.z[i + 1] - this.z[i]) * t
    out.yaw = this.yaw[i] + (this.yaw[i + 1] - this.yaw[i]) * t
  }

  /** Which way the front wheels point: how sharply it is turning here. */
  steerAt(s: number) {
    const i = clamp(Math.round(s), 1, this.count - 2)
    return clamp(Math.atan(((this.yaw[i + 1] - this.yaw[i - 1]) / (2 * STEP)) * (this.frame.front - this.frame.rear)) * this.gear[i], -0.7, 0.7)
  }

  /** The first pose from `from` to `to` that touches a box, or -1. */
  meets(from: number, to: number, box: Box, slack: number) {
    const { frame, round } = this
    const reach = box.reach
    for (let c = Math.floor(from / CHUNK); c * CHUNK <= to && c * 3 < round.length; c++) {
      const [dx, dz] = [round[c * 3] - box.x, round[c * 3 + 1] - box.z]
      const near = round[c * 3 + 2] + reach
      if (dx * dx + dz * dz > near * near) continue
      const last = Math.min(to, (c + 1) * CHUNK - 1)
      for (let i = Math.max(from, c * CHUNK); i <= last; i++) {
        if (touching(this.x[i] + Math.sin(this.yaw[i]) * frame.back, this.z[i] + Math.cos(this.yaw[i]) * frame.back, this.yaw[i], frame.length / 2 + slack, frame.width / 2 + slack, box)) return i
      }
    }
    return -1
  }

  /** Closest spot to a point, how far away, and which side (left is positive). */
  locate(px: number, pz: number, from = 0, to = this.count - 1) {
    let [best, s] = [Infinity, from]
    for (let i = from; i <= to; i++) {
      const away = (this.x[i] - px) ** 2 + (this.z[i] - pz) ** 2
      if (away < best) [best, s] = [away, i]
    }
    return { s, away: Math.sqrt(best) }
  }

  /** The first pose whose body, grown by `slack`, covers something solid, or -1. */
  hits(solid: (x: number, z: number) => boolean, slack = 0, from = 0, to = this.count - 1) {
    const { length, width, back } = this.frame
    const [along, across] = [length / 2 + slack, width / 2 + slack]
    const [cols, rows] = [Math.ceil((along * 2) / 0.34), Math.ceil((across * 2) / 0.34)]
    // Asked hundreds of thousands of times while the journeys are worked out, so nothing in here may leave garbage behind.
    for (let i = from; i <= to; i++) {
      const sin = Math.sin(this.yaw[i])
      const cos = Math.cos(this.yaw[i])
      for (let c = 0; c <= cols; c++) {
        // Down both sides, and right across the end that goes first, as deep as the step from one pose to the next.
        const isLeading = (this.gear[i] > 0 ? c : cols - c) <= 3
        for (let r = 0; r <= rows; r += isLeading ? 1 : rows) {
          const a = (r / rows) * across * 2 - across
          const b = back - along + (c / cols) * along * 2
          if (!solid(this.x[i] + a * cos + b * sin, this.z[i] - a * sin + b * cos)) continue
          this.side = a < 0 ? -1 : 1
          return i
        }
      }
    }
    return -1
  }
}

export type Box = { x: number; z: number; yaw: number; along: number; across: number; reach: number }
export const createBox = (): Box => ({ x: 0, z: 0, yaw: 0, along: 0, across: 0, reach: 0 })

/** Do two turned boxes overlap? */
export function touching(x: number, z: number, yaw: number, along: number, across: number, box: Box) {
  const dx = box.x - x
  const dz = box.z - z
  const s = Math.sin(yaw)
  const c = Math.cos(yaw)
  const S = Math.sin(box.yaw)
  const C = Math.cos(box.yaw)
  // How far one box's sides are turned from the other's.
  const cc = Math.abs(c * C + s * S)
  const ss = Math.abs(s * C - c * S)
  return Math.abs(dx * c - dz * s) < across + box.across * cc + box.along * ss
    && Math.abs(dx * s + dz * c) < along + box.along * cc + box.across * ss
    && Math.abs(dx * C - dz * S) < box.across + across * cc + along * ss
    && Math.abs(dx * S + dz * C) < box.along + along * cc + across * ss
}
