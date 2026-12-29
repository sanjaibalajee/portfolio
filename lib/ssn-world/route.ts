import type { Point } from './types'

const STEP = 2
/** Pieces of line in each stretch that is searched or passed over as a whole. */
const STRETCH = 24

/** A smooth line to drive along, looked up by distance. Lefts are positive, as you face forwards. */
export class Route {
  private x: Float32Array
  private z: Float32Array
  /** The fastest comfortable speed at each point, slowing down in time for the bends. */
  private pace: Float32Array
  readonly length: number
  /** A circle round each stretch of the line: its middle and how far it reaches. */
  private rounds: Float32Array
  /** The square the whole line fits in: west, north, east, south. */
  private span = { west: Infinity, north: Infinity, east: -Infinity, south: -Infinity }

  constructor(line: Point[], { smooth = 3, grip = 2.4 } = {}) {
    let points = resample(line, STEP)
    for (let pass = 0; pass < smooth; pass++) {
      points = points.map((p, i): Point => {
        if (i < 2 || i > points.length - 3) return p
        const near = [points[i - 2], points[i - 1], p, points[i + 1], points[i + 2]]
        return [near.reduce((sum, q) => sum + q[0], 0) / 5, near.reduce((sum, q) => sum + q[1], 0) / 5]
      })
    }
    points = resample(points, STEP)
    this.x = Float32Array.from(points, p => p[0])
    this.z = Float32Array.from(points, p => p[1])
    for (const [x, z] of points) {
      this.span.west = Math.min(this.span.west, x)
      this.span.east = Math.max(this.span.east, x)
      this.span.north = Math.min(this.span.north, z)
      this.span.south = Math.max(this.span.south, z)
    }
    this.length = (points.length - 1) * STEP
    this.pace = new Float32Array(points.length).fill(40)
    for (let i = 3; i < points.length - 3; i++) {
      const before = Math.atan2(points[i][1] - points[i - 3][1], points[i][0] - points[i - 3][0])
      const after = Math.atan2(points[i + 3][1] - points[i][1], points[i + 3][0] - points[i][0])
      const bend = Math.abs(Math.atan2(Math.sin(after - before), Math.cos(after - before))) / (3 * STEP)
      this.pace[i] = Math.min(40, Math.sqrt(grip / Math.max(bend, 1e-4)))
    }
    for (let i = points.length - 2; i >= 0; i--) this.pace[i] = Math.min(this.pace[i], Math.sqrt(this.pace[i + 1] ** 2 + 2 * 1.6 * STEP))
    this.rounds = new Float32Array(Math.ceil((points.length - 1) / STRETCH) * 3)
    for (let c = 0; c * 3 < this.rounds.length; c++) {
      const [from, to] = [c * STRETCH, Math.min(points.length - 1, (c + 1) * STRETCH)]
      const [mx, mz] = [(this.x[from] + this.x[to]) / 2, (this.z[from] + this.z[to]) / 2]
      let reach = 0
      for (let i = from; i <= to; i++) reach = Math.max(reach, Math.hypot(this.x[i] - mx, this.z[i] - mz))
      this.rounds.set([mx, mz, reach + 0.01], c * 3)
    }
  }

  paceAt(s: number) {
    return this.pace[Math.max(0, Math.min(this.pace.length - 1, Math.round(s / STEP)))]
  }

  /** Writes the position and heading at a distance along, `left` metres to the side. */
  at(s: number, left: number, out: { x: number; z: number; yaw: number }) {
    const { x, z } = this
    const f = Math.max(0, Math.min(x.length - 1.001, s / STEP))
    const i = Math.floor(f)
    const t = f - i
    // Blend the headings of neighbouring pieces so long vehicles don't twitch at the joins.
    const [a, b, c] = [Math.max(0, i - 1), i + 1, Math.min(x.length - 1, i + 2)]
    let dx = (x[b] - x[a]) * (1 - t) + (x[c] - x[i]) * t
    let dz = (z[b] - z[a]) * (1 - t) + (z[c] - z[i]) * t
    const length = Math.hypot(dx, dz) || 1
    dx /= length
    dz /= length
    out.x = x[i] + (x[b] - x[i]) * t + dz * left
    out.z = z[i] + (z[b] - z[i]) * t - dx * left
    out.yaw = Math.atan2(-dx, -dz)
  }

  /** Could a spot be within `margin` metres of the line at all? Asked first, it saves looking along the line for most of the campus. */
  reaches(px: number, pz: number, margin: number) {
    const { west, north, east, south } = this.span
    return px > west - margin && px < east + margin && pz > north - margin && pz < south + margin
  }

  /** Where a spot falls on the route. Pass the last answer as `hint` to look only nearby. */
  locate(px: number, pz: number, out: { s: number; left: number }, hint = -1) {
    if (hint >= 0) {
      this.best = Infinity
      this.search(px, pz, out, Math.max(0, Math.floor(hint / STEP) - 20), Math.min(this.x.length - 2, Math.floor(hint / STEP) + 20))
      return Math.sqrt(this.best)
    }
    // With no hint, the stretch that could be nearest is searched first; most of the others then cannot do better and are passed over.
    const { rounds } = this
    const last = this.x.length - 2
    let first = 0
    let least = Infinity
    for (let c = 0; c * 3 < rounds.length; c++) {
      const gap = this.gap(c, px, pz)
      if (gap >= least) continue
      least = gap
      first = c
    }
    this.best = Infinity
    this.search(px, pz, out, first * STRETCH, Math.min(last, first * STRETCH + STRETCH - 1))
    for (let c = 0; c * 3 < rounds.length; c++) {
      if (c === first) continue
      const gap = this.gap(c, px, pz)
      if (gap * gap > this.best) continue
      this.search(px, pz, out, c * STRETCH, Math.min(last, c * STRETCH + STRETCH - 1))
    }
    return Math.sqrt(this.best)
  }

  /** No part of this stretch is nearer than this. */
  private gap(c: number, px: number, pz: number) {
    const { rounds } = this
    const dx = px - rounds[c * 3]
    const dz = pz - rounds[c * 3 + 1]
    return Math.max(0, Math.sqrt(dx * dx + dz * dz) - rounds[c * 3 + 2])
  }

  private best = Infinity
  private found = 0

  /** Keeps the nearest piece seen so far, and of two equally near the one that comes first along the route. */
  private search(px: number, pz: number, out: { s: number; left: number }, from: number, to: number) {
    const { x, z } = this
    for (let i = from; i <= to; i++) {
      const dx = x[i + 1] - x[i]
      const dz = z[i + 1] - z[i]
      const size = dx * dx + dz * dz || 1
      const t = Math.max(0, Math.min(1, ((px - x[i]) * dx + (pz - z[i]) * dz) / size))
      const ox = px - x[i] - dx * t
      const oz = pz - z[i] - dz * t
      const away = ox * ox + oz * oz
      if (away > this.best || (away === this.best && i > this.found)) continue
      this.best = away
      this.found = i
      out.s = (i + t) * STEP
      out.left = (ox * dz - oz * dx) / Math.sqrt(size)
    }
  }
}

export function resample(line: Point[], step: number) {
  const out: Point[] = [line[0]]
  let carry = 0
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]
    const [bx, bz] = line[i]
    const length = Math.hypot(bx - ax, bz - az)
    if (!length) continue
    let t = step - carry
    for (; t <= length; t += step) out.push([ax + ((bx - ax) * t) / length, az + ((bz - az) * t) / length])
    carry = length - (t - step)
  }
  return out
}

/** The same line moved `left` metres to the side, facing along it. */
export const beside = (line: Point[], left: number): Point[] => line.map(([x, z], i) => {
  const [ax, az] = line[Math.max(0, i - 1)]
  const [bx, bz] = line[Math.min(line.length - 1, i + 1)]
  const length = Math.hypot(bx - ax, bz - az) || 1
  return [x + ((bz - az) / length) * left, z - ((bx - ax) / length) * left]
})
