import { bounds, centroid, inside } from './geo'
import { GATE } from './places'
import type { Campus, Point } from './types'

/** A piece of road between two junctions. */
export type Road = { a: number; b: number; line: Point[]; width: number; length: number; main: boolean; /** 1 when it only runs from `a` to `b`, -1 when only from `b` to `a`. */ way: 0 | 1 | -1 }
export type Junction = { at: Point; roads: number[] }
/** One stretch of a journey, already facing the way it is driven. */
export type Leg = { line: Point[]; width: number; way: 0 | 1 }

const DRIVEN = new Set(['main', 'service'])
/** Too narrow for anything with four wheels. */
const NARROW = 3.8
/** Traced ends stop short of the road they join by up to this much. */
const REACH = 9

const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
const beyond = ({ x0, x1, z0, z1 }: ReturnType<typeof bounds>, [x, z]: Point, slack: number) => x < x0 - slack || x > x1 + slack || z < z0 - slack || z > z1 + slack
const lengthOf = (line: Point[]) => line.reduce((sum, p, i) => sum + (i ? dist(line[i - 1], p) : 0), 0)

/** The closest spot on a line: how far away it is, which piece it is on, and where. */
export function nearestOn(line: Point[], [px, pz]: Point) {
  let best = Infinity
  let piece = 0
  let x = 0
  let z = 0
  for (let i = 1; i < line.length; i++) {
    const ax = line[i - 1][0]
    const az = line[i - 1][1]
    const dx = line[i][0] - ax
    const dz = line[i][1] - az
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)))
    const ox = px - ax - dx * t
    const oz = pz - az - dz * t
    const away = ox * ox + oz * oz
    if (away >= best) continue
    best = away
    piece = i
    x = ax + dx * t
    z = az + dz * t
  }
  return { away: Math.sqrt(best), piece, at: [x, z] as Point }
}

export function evenly(line: Point[], step: number): Point[] {
  const total = lengthOf(line)
  const count = Math.max(1, Math.round(total / step))
  const out: Point[] = []
  let [i, before] = [1, 0]
  for (let k = 0; k <= count; k++) {
    const want = (total * k) / count
    while (i < line.length - 1 && before + dist(line[i - 1], line[i]) < want) before += dist(line[i - 1], line[i++])
    const t = Math.min(1, (want - before) / (dist(line[i - 1], line[i]) || 1))
    out.push([line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t])
  }
  return out
}

/** Which way a line runs near its closest spot to a point. */
const bearing = (line: Point[], piece: number) => Math.atan2(line[piece][1] - line[piece - 1][1], line[piece][0] - line[piece - 1][0])
const slant = (a: number, b: number) => {
  const turn = Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
  return Math.min(turn, Math.PI - turn)
}

/**
 * The same road is often on the map twice, once from each survey. Keep the first (the wider, busier one)
 * and only the parts of later ones that go somewhere new.
 */
function* distinct(roads: Campus['roads']) {
  const kept: { line: Point[]; width: number; main: boolean; box: ReturnType<typeof bounds> }[] = []
  const rank = (road: Campus['roads'][number]) => (road.kind === 'main' ? 1000 : 0) + road.width * 20 + Math.min(60, lengthOf(road.line) / 10)
  for (const road of [...roads].sort((a, b) => rank(b) - rank(a))) {
    let run: Point[] = []
    const finish = () => {
      if (run.length > 1 && lengthOf(run) > 14) kept.push({ line: run, width: road.width, main: road.kind === 'main', box: bounds(run) })
      run = []
    }
    const { x0, x1, z0, z1 } = bounds(road.line)
    const older = kept.filter(({ box }) => box.x0 < x1 + 8 && box.x1 > x0 - 8 && box.z0 < z1 + 8 && box.z1 > z0 - 8)
    const points = evenly(road.line, 3)
    points.forEach((p, i) => {
      const way = Math.atan2(points[Math.min(points.length - 1, i + 1)][1] - points[Math.max(0, i - 1)][1], points[Math.min(points.length - 1, i + 1)][0] - points[Math.max(0, i - 1)][0])
      const twice = older.some(other => {
        if (beyond(other.box, p, 8)) return false
        const { away, piece } = nearestOn(other.line, p)
        return away < other.width / 2 + 1 && slant(way, bearing(other.line, piece)) < 0.5
      })
      if (twice) {
        // Reach into the road already there, so the new piece still joins it.
        if (run.length) run.push(p)
        finish()
      } else {
        if (!run.length && i) run.push(points[i - 1])
        run.push(p)
      }
    })
    finish()
    yield
  }
  return kept
}

/** Every road a vehicle can use inside the campus, joined up where the pieces meet. Empty until `draw` has been run to its end. */
export class RoadMap {
  readonly junctions: Junction[] = []
  readonly roads: Road[] = []
  /** Where the campus road meets the highway, and the first junction inside the gate. */
  mouth = 0
  lodge = 0

  constructor(readonly campus: Campus) {}

  /** Works it all out a piece at a time. */
  *draw(): Generator<undefined, void> {
    const { campus } = this
    const near = (road: Campus['roads'][number]) => road.line.some(p => inside(p, campus.boundary) || dist(p, GATE) < 110)
    const lines = yield* distinct(campus.roads.filter(road => DRIVEN.has(road.kind) && road.width >= NARROW && near(road)))

    // Cut each line wherever another ends on it or crosses it.
    const cuts: Point[] = []
    const ends = lines.flatMap(({ line }) => [line[0], line[line.length - 1]])
    lines.forEach(({ line, width, box }, i) => ends.forEach((end, k) => {
      if (Math.floor(k / 2) === i || beyond(box, end, REACH + width / 2)) return
      const { away, at } = nearestOn(line, end)
      if (away < REACH + width / 2 - 3) cuts.push(at)
    }))
    yield
    lines.forEach((one, i) => lines.slice(i + 1).forEach(two => {
      if (one.box.x0 < two.box.x1 && one.box.x1 > two.box.x0 && one.box.z0 < two.box.z1 && one.box.z1 > two.box.z0) cuts.push(...crossings(one.line, two.line))
    }))
    yield

    const junctionAt = (p: Point, slack: number) => {
      let [best, found] = [slack, -1]
      this.junctions.forEach(({ at }, i) => {
        const away = dist(at, p)
        if (away < best) [best, found] = [away, i]
      })
      return found >= 0 ? found : this.junctions.push({ at: p, roads: [] }) - 1
    }
    for (const cut of cuts) junctionAt(cut, 7)
    for (const { line, width, main, box } of lines) {
      const marks: { piece: number; t: number; at: Point; junction: number }[] = []
      this.junctions.forEach(({ at }, junction) => {
        if (beyond(box, at, REACH + 2)) return
        const { away, piece, at: spot } = nearestOn(line, at)
        const end = Math.min(dist(at, line[0]), dist(at, line[line.length - 1]))
        if (away < 3 || end < REACH + 2) marks.push({ piece, t: dist(line[piece - 1], spot), at, junction })
      })
      for (const end of [line[0], line[line.length - 1]]) {
        if (marks.some(({ at }) => dist(at, end) < REACH + 2)) continue
        const { piece, at } = nearestOn(line, end)
        marks.push({ piece, t: dist(line[piece - 1], at), at: end, junction: junctionAt(end, 1) })
      }
      marks.sort((p, q) => p.piece - q.piece || p.t - q.t)
      for (let i = 1; i < marks.length; i++) {
        const [from, to] = [marks[i - 1], marks[i]]
        if (from.junction === to.junction) continue
        const between = line.slice(from.piece, to.piece).filter(p => dist(p, from.at) > 3 && dist(p, to.at) > 3)
        this.add(from.junction, to.junction, [from.at, ...between, to.at], width, main)
      }
      yield
    }
    this.pairUp()
    yield

    const highway = campus.roads.filter(road => road.kind === 'primary').map(road => road.line)
    const beside = (at: Point) => Math.min(...highway.map(line => nearestOn(line, at).away))
    const pick = (score: (junction: Junction) => number) =>
      this.junctions.reduce((best, junction, i) => (score(junction) < score(this.junctions[best]) ? i : best), 0)
    const onMain = ({ roads }: Junction) => (roads.some(i => this.roads[i].main) ? 0 : 1e6)
    this.mouth = pick(junction => onMain(junction) + beside(junction.at) * 3 + dist(junction.at, GATE))
    // Coming in from the highway, the first place past the gate where the road divides.
    this.lodge = pick(junction => onMain(junction) + (inside(junction.at, campus.boundary) && dist(junction.at, this.junctions[this.mouth].at) > dist(GATE, this.junctions[this.mouth].at) ? 0 : 1e5) + dist(junction.at, GATE))
  }

  private add(a: number, b: number, line: Point[], width: number, main: boolean) {
    const length = lengthOf(line)
    const same = this.junctions[a].roads.some(i => {
      const other = this.roads[i]
      return (other.a === b || other.b === b) && Math.abs(other.length - length) < 6 && nearestOn(other.line, evenly(line, length / 2)[1]).away < 4
    })
    if (same) return
    const index = this.roads.push({ a, b, line, width, length, main, way: 0 }) - 1
    this.junctions[a].roads.push(index)
    this.junctions[b].roads.push(index)
  }

  /** Two main roads between the same two junctions, close together, are the two halves of one: keep left. */
  private pairUp() {
    this.roads.forEach((one, i) => this.roads.slice(i + 1).forEach(two => {
      if (!one.main || !two.main || one.length > 400 || one.way || two.way) return
      if (!(one.a === two.a && one.b === two.b) && !(one.a === two.b && one.b === two.a)) return
      const middle = evenly(two.line, two.length / 2)[1]
      const { piece, at, away } = nearestOn(one.line, middle)
      if (away > 45) return
      const [ax, az] = one.line[piece - 1]
      const [bx, bz] = one.line[piece]
      // Facing along `one`, is the other half on the right? Then `one` is the left half and runs forwards.
      const right = (bx - ax) * (middle[1] - at[1]) - (bz - az) * (middle[0] - at[0]) > 0
      one.way = right ? 1 : -1
      two.way = (one.a === two.a) === right ? -1 : 1
    }))
  }

  nearest(p: Point, allowed: (junction: Junction) => boolean = () => true) {
    let [best, found] = [Infinity, -1]
    this.junctions.forEach((junction, i) => {
      const away = dist(junction.at, p)
      if (away < best && junction.roads.length && allowed(junction)) [best, found] = [away, i]
    })
    return found
  }

  /** The closest spot on any road, with which road and how far along it. */
  spot(p: Point, allowed: (road: Road) => boolean = () => true) {
    let found = { road: -1, away: Infinity, at: p }
    this.roads.forEach((road, i) => {
      if (!allowed(road)) return
      const { away, at } = nearestOn(road.line, p)
      if (away < found.away) found = { road: i, away, at }
    })
    return found
  }

  /**
   * The best way through a list of junctions, never turning straight back, as pieces of road. Null when there isn't one.
   * `fresh` prefers roads it has not used yet, so there and back becomes a loop where the map has one.
   */
  journey(stops: number[], { width = 0, fresh = false } = {}): Leg[] | null {
    const legs: Leg[] = []
    const used = new Set<number>()
    let arrived = -1
    for (let i = 1; i < stops.length; i++) {
      const found = this.way(stops[i - 1], stops[i], arrived, width, used)
      if (!found) return null
      for (const { road, forwards } of found) {
        const { line, way } = this.roads[road]
        legs.push({ line: forwards ? line : [...line].reverse(), width: this.roads[road].width, way: way ? 1 : 0 })
        arrived = road
      }
      if (fresh) for (const { road } of found) used.add(road)
    }
    return legs
  }

  /** Shortest path over road ends rather than junctions, so that how you arrive decides where you may go. */
  private way(from: number, to: number, arrived: number, width: number, used: Set<number>) {
    if (from === to) return []
    const count = this.roads.length * 2
    const cost = new Float64Array(count).fill(Infinity)
    const before = new Int32Array(count).fill(-1)
    const done = new Uint8Array(count)
    const leaving = (junction: number, last: number) => this.junctions[junction].roads.flatMap(i => {
      const road = this.roads[i]
      if (i === last || road.width < width) return []
      return [0, 1].filter(back => (back ? road.b : road.a) === junction && road.way !== (back ? 1 : -1)).map(back => i * 2 + back)
    })
    const price = (state: number) => {
      const road = this.roads[state >> 1]
      return road.length * (road.main ? 1 : 1.25) * (used.has(state >> 1) ? 2.5 : 1) + 8
    }
    for (const state of leaving(from, arrived)) cost[state] = price(state)
    for (;;) {
      let state = -1
      for (let i = 0; i < count; i++) if (!done[i] && cost[i] < Infinity && (state < 0 || cost[i] < cost[state])) state = i
      if (state < 0) return null
      done[state] = 1
      const road = this.roads[state >> 1]
      const end = state & 1 ? road.a : road.b
      if (end === to) {
        const out: { road: number; forwards: boolean }[] = []
        for (let at = state; at >= 0; at = before[at]) out.unshift({ road: at >> 1, forwards: !(at & 1) })
        return out
      }
      for (const next of leaving(end, state >> 1)) if (cost[state] + price(next) < cost[next]) {
        cost[next] = cost[state] + price(next)
        before[next] = state
      }
    }
  }

  /** The far end of the main road: the main-road junction furthest from the gate. */
  get far() {
    const [x, z] = this.junctions[this.lodge].at
    return this.junctions.reduce((best, { at, roads }, i) =>
      roads.some(road => this.roads[road].main) && dist(at, [x, z]) > dist(this.junctions[best].at, [x, z]) ? i : best, this.lodge)
  }

  /** The nearest patch of one kind, as its outline, or null when none is within reach. */
  areaNear(kind: string, p: Point, reach: number) {
    let [best, found] = [reach, null as Point[] | null]
    for (const area of this.campus.areas) {
      if (area.kind !== kind) continue
      const away = inside(p, area.ring) ? 0 : dist(centroid(area.ring), p)
      if (away < best) [best, found] = [away, area.ring]
    }
    return found
  }
}

function crossings(one: Point[], two: Point[]) {
  const out: Point[] = []
  for (let i = 1; i < one.length; i++) {
    const ax = one[i - 1][0]
    const az = one[i - 1][1]
    const ux = one[i][0] - ax
    const uz = one[i][1] - az
    for (let j = 1; j < two.length; j++) {
      const cx = two[j - 1][0]
      const cz = two[j - 1][1]
      const vx = two[j][0] - cx
      const vz = two[j][1] - cz
      const cross = ux * vz - uz * vx
      if (Math.abs(cross) < 1e-6) continue
      const t = ((cx - ax) * vz - (cz - az) * vx) / cross
      const u = ((cx - ax) * uz - (cz - az) * ux) / cross
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) out.push([ax + ux * t, az + uz * t])
    }
  }
  return out
}
