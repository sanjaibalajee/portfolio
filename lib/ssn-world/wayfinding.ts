import type { Point } from './types'

const CELL = 2.5
const AREA = { x: -800, z: -260, columns: 640, rows: 288 }
const SIZE = AREA.columns * AREA.rows
const FREE = 1
const PAVED = 2
/** How to cross to the cell on the west (three bits from here) and the one on the north (three bits from there). */
const [WEST, NORTH] = [2, 5]
/** How far to one side of the middle the crossing is, in metres: gates don't line up with the cells. After these comes a wall all along. */
const LANES = [0, -0.6, 0.6, -0.9, 0.9, -1.2, 1.2] as const
const SHUT = 7
/** How far feet reach either way, and how far apart anything is tested: close enough that no wall fits between. */
const FEET = 0.38
const TEST = 0.65
/** The same for a line that may clip a corner on its way past. */
const FINE = 0.25
/** How many points of a trace are led round every trunk and corner. By the time you reach the rest, it has been traced again. */
const CARE = 10
const FAR = 0xffff

/** Straight then diagonal steps: column, row, how hard it is on a path, how hard through the trees, metres. */
const STEPS = [
  [1, 0, 5, 9, CELL], [-1, 0, 5, 9, CELL], [0, 1, 5, 9, CELL], [0, -1, 5, 9, CELL],
  [1, 1, 7, 13, CELL * Math.SQRT2], [1, -1, 7, 13, CELL * Math.SQRT2], [-1, 1, 7, 13, CELL * Math.SQRT2], [-1, -1, 7, 13, CELL * Math.SQRT2],
] as const
const RINGS = 14
const STRIDE = STEPS.map(([dx, dz]) => dz * AREA.columns + dx)

/** `isSolid` is the quick question: walls and hedges but not trees, and only the very spot. */
type Land = { blocked: (x: number, z: number) => boolean; isSolid?: (x: number, z: number) => boolean; isWild: (x: number, z: number, margin: number) => boolean }

/**
 * Finds the way to a spot from anywhere on campus, keeping to paths where it can and out of walls thinner than a cell.
 * One flood out from the goal answers every later question about it, so following a moving player is free.
 */
export class Wayfinder {
  private effort = new Uint16Array(SIZE)
  private metres = new Float32Array(SIZE)
  /** The last trace before it was smoothed. */
  private corners = new Float32Array(0)

  constructor(private world: Land, private known = { land: new Uint8Array(SIZE), read: 0 }) {}

  get ready() {
    return this.known.read >= SIZE
  }

  /** Another finder with a goal of its own. The ground is only learned once between them. */
  fork() {
    return new Wayfinder(this.world, this.known)
  }

  /** Whether feet could go straight from one spot to another. The first spot itself is not asked about. */
  private clear(ax: number, az: number, bx: number, bz: number, every = TEST) {
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / every)
    for (let i = 1; i <= steps; i++) if (this.world.blocked(ax + ((bx - ax) * i) / steps, az + ((bz - az) * i) / steps)) return false
    return true
  }

  private walled(x: number, z: number) {
    const { isSolid } = this.world
    return !isSolid || isSolid(x + FEET, z) || isSolid(x - FEET, z) || isSolid(x, z + FEET) || isSolid(x, z - FEET)
  }
  /** The same as `cross`, but quick when there is no wall, which is nearly always. Single trees are left for `trace` to go round. */
  private across(ax: number, az: number, bx: number, bz: number) {
    for (let t = 0.2; t < 0.9; t += 0.2) if (this.walled(ax + (bx - ax) * t, az + (bz - az) * t)) return this.cross(ax, az, bx, bz)
    return 0
  }

  /** The lane between the middles of two neighbours. */
  private cross(ax: number, az: number, bx: number, bz: number) {
    for (let lane = 0; lane < SHUT; lane++) {
      const [x, z] = ax === bx ? [LANES[lane], 0] : [0, LANES[lane]]
      if (this.clear(ax, az, ax + x, az + z) && this.clear(ax + x, az + z, bx + x, bz + z) && this.clear(bx + x, bz + z, bx, bz)) return lane
    }
    return SHUT
  }

  /** The lane for one of the four straight steps. */
  private lane(cell: number, step: number) {
    const { land } = this.known
    return (step === 0 ? land[cell + 1] >> WEST : step === 1 ? land[cell] >> WEST : step === 2 ? land[cell + AREA.columns] >> NORTH : land[cell] >> NORTH) & SHUT
  }

  /** Reads a little more of the ground, stopping after about `milliseconds`. */
  survey(milliseconds: number) {
    const end = performance.now() + milliseconds
    const { known } = this
    while (known.read < SIZE) {
      const stop = Math.min(SIZE, known.read + 64)
      for (; known.read < stop; known.read++) {
        const column = known.read % AREA.columns
        const row = Math.floor(known.read / AREA.columns)
        // The outermost cells stay closed, so nothing below has to check for the edge.
        if (!column || !row || column === AREA.columns - 1 || row === AREA.rows - 1) continue
        const x = AREA.x + (column + 0.5) * CELL
        const z = AREA.z + (row + 0.5) * CELL
        if (this.world.blocked(x, z)) continue
        let found = this.world.isWild(x, z, 0) ? FREE : FREE | PAVED
        // Those two have been read already; the other two will look this way when their turn comes.
        if (known.land[known.read - 1]) found |= this.across(x, z, x - CELL, z) << WEST
        if (known.land[known.read - AREA.columns]) found |= this.across(x, z, x, z - CELL) << NORTH
        known.land[known.read] = found
      }
      if (performance.now() > end) return
    }
  }

  private cell(x: number, z: number) {
    const column = Math.max(1, Math.min(AREA.columns - 2, Math.floor((x - AREA.x) / CELL)))
    const row = Math.max(1, Math.min(AREA.rows - 2, Math.floor((z - AREA.z) / CELL)))
    return row * AREA.columns + column
  }

  /** The closest usable cell, since the point itself may be against a wall. `cost` of FAR means unusable; among equals, less is better. */
  private near(x: number, z: number, cost: (cell: number) => number) {
    const middle = this.cell(x, z)
    // On this side of the wall, if there is one.
    for (let ring = 0; ring < 3; ring++) {
      let best = -1
      let least = FAR
      for (let i = -ring; i <= ring; i++) for (let j = -ring; j <= ring; j++) {
        const cell = middle + j * AREA.columns + i
        if (Math.max(Math.abs(i), Math.abs(j)) !== ring || cell < 0 || cell >= SIZE) continue
        const here = cost(cell)
        if (here < least && this.clear(x, z, ...this.middle(cell))) [least, best] = [here, cell]
      }
      if (best >= 0) return best
    }
    if (cost(middle) < FAR) return middle
    for (let ring = 1; ring < 6; ring++) {
      let best = -1
      let least = FAR
      for (let i = -ring; i <= ring; i++) for (let j = -ring; j <= ring; j++) {
        const cell = middle + j * AREA.columns + i
        if (Math.max(Math.abs(i), Math.abs(j)) !== ring || cell < 0 || cell >= SIZE) continue
        const here = cost(cell)
        if (here < least) [least, best] = [here, cell]
      }
      if (best >= 0) return best
    }
    return -1
  }

  private middle(cell: number): Point {
    return [AREA.x + ((cell % AREA.columns) + 0.5) * CELL, AREA.z + (Math.floor(cell / AREA.columns) + 0.5) * CELL]
  }

  /** Whether a step can be taken. Diagonal ones may not squeeze between two corners, so both ways round have to be clear. */
  private open(cell: number, step: number) {
    if (step < 4) return this.lane(cell, step) !== SHUT
    const { land } = this.known
    const [dx, dz] = STEPS[step]
    const [beside, below] = [cell + dx, cell + dz * AREA.columns]
    if (!land[beside] || !land[below]) return false
    const [across, down] = [dx > 0 ? 0 : 1, dz > 0 ? 2 : 3]
    return !(this.lane(cell, across) || this.lane(cell, down) || this.lane(beside, down) || this.lane(below, across))
  }

  aim([x, z]: Point) {
    if (!this.ready) this.survey(Infinity)
    this.effort.fill(FAR)
    const start = this.near(x, z, cell => (this.known.land[cell] ? 0 : FAR))
    if (start < 0) return
    const rings: number[][] = Array.from({ length: RINGS }, () => [])
    this.effort[start] = 0
    this.metres[start] = 0
    rings[0].push(start)
    for (let level = 0, idle = 0; idle < RINGS; level++) {
      const ring = rings[level % RINGS]
      idle = ring.length ? 0 : idle + 1
      for (let k = 0; k < ring.length; k++) {
        const cell = ring[k]
        if (this.effort[cell] !== level) continue
        for (let i = 0; i < 8; i++) {
          const next = cell + STRIDE[i]
          const ground = this.known.land[next]
          if (!ground) continue
          const reached = level + STEPS[i][ground & PAVED ? 2 : 3]
          if (reached >= this.effort[next] || reached >= FAR || !this.open(cell, i)) continue
          this.effort[next] = reached
          this.metres[next] = this.metres[cell] + STEPS[i][4]
          rings[reached % RINGS].push(next)
        }
      }
      ring.length = 0
    }
  }

  private standing(x: number, z: number) {
    return this.near(x, z, cell => this.effort[cell])
  }

  /** Metres to walk to the goal, or Infinity when there is no way there. */
  distance(x: number, z: number) {
    const cell = this.standing(x, z)
    return cell < 0 ? Infinity : this.metres[cell]
  }

  /** Writes the next stretch of the way into `out` as x, z pairs, smoothed, and returns how many points it wrote. */
  trace(x: number, z: number, out: Float32Array) {
    let cell = this.standing(x, z)
    if (cell < 0) return 0
    const limit = out.length / 2
    let count = 0
    while (count < limit) {
      const [mx, mz] = this.middle(cell)
      out[count * 2] = mx
      out[count++ * 2 + 1] = mz
      let step = -1
      let least = this.effort[cell]
      for (let i = 0; i < 8; i++) {
        const effort = this.effort[cell + STRIDE[i]]
        if (effort < least && this.open(cell, i)) [least, step] = [effort, i]
      }
      if (step < 0) break
      const [dx, dz] = STEPS[step]
      const [nx, nz] = [mx + dx * CELL, mz + dz * CELL]
      if (step < 4) {
        const lane = this.lane(cell, step) || (count < CARE ? this.cross(mx, mz, nx, nz) : 0)
        const [x, z] = dx ? [0, LANES[lane] ?? 0] : [LANES[lane] ?? 0, 0]
        if (x || z) for (const [px, pz] of [[mx + x, mz + z], [nx + x, nz + z]]) if (count < limit) {
          out[count * 2] = px
          out[count++ * 2 + 1] = pz
        }
      } else if (count < Math.min(CARE, limit) && !this.clear(mx, mz, nx, nz, FINE)) {
        // A trunk between the two. Both corners are open ground, so go by the one that is clear all the way.
        const corner = this.clear(mx, mz, nx, mz) && this.clear(nx, mz, nx, nz)
        out[count * 2] = corner ? nx : mx
        out[count++ * 2 + 1] = corner ? mz : nz
      }
      cell += STRIDE[step]
    }
    if (this.corners.length < out.length) this.corners = new Float32Array(out.length)
    this.corners.set(out)
    for (let pass = 0; pass < 6; pass++) for (let i = 1; i < count - 1; i++) {
      out[i * 2] = (out[i * 2 - 2] + out[i * 2] * 2 + out[i * 2 + 2]) / 4
      out[i * 2 + 1] = (out[i * 2 - 1] + out[i * 2 + 1] * 2 + out[i * 2 + 3]) / 4
    }
    this.uncut(out, Math.min(CARE, count))
    return count
  }

  /** Puts the corners back wherever smoothing them off has cut through something. */
  private uncut(out: Float32Array, count: number) {
    const { corners } = this
    const moved = (i: number) => out[i] !== corners[i] || out[i + 1] !== corners[i + 1]
    for (let again = true; again;) {
      again = false
      for (let i = 2; i < count * 2; i += 2) {
        if ((!moved(i - 2) && !moved(i)) || this.clear(out[i - 2], out[i - 1], out[i], out[i + 1], FINE)) continue
        for (let j = i - 2; j < i + 2; j++) out[j] = corners[j]
        again = true
      }
    }
  }
}
