import { atOnce, type InSteps } from './bit-by-bit'
import { inside } from './geo'
import { AVENUE, SIDE_PATH, TERRACE } from './landmark-terrace'
import { GARDEN, TOWER } from './places'
import type { Building, Campus, Point } from './types'

/** A walk along roads and paths, as a line you can ask for any point on. */
export type Route = { xs: Float32Array; zs: Float32Array; marks: Float32Array; halves: Float32Array; length: number }

/** What a building is to somebody on foot: where they study, sleep or eat. */
export type DoorKind = 'class' | 'hostel' | 'mess' | 'hall' | 'sport'
/** A way in to a building: the spot just outside it, which way it faces, and where it joins the paths. */
export type Door = { x: number; z: number; fx: number; fz: number; node: number; name: string; kind: DoorKind }

export type Site = { campus: Campus; solid: (x: number, z: number) => boolean }

const WALKED = new Set(['main', 'service', 'residential', 'footway', 'path', 'track'])
/** How far out from the tower people stroll: on the red pavers, behind the benches. */
export const STROLL = (TERRACE.edge + TERRACE.ring) / 2 + 1.4

const ring = (centre: Point, radius: number, points: number): Point[] =>
  Array.from({ length: points + 1 }, (_, i) => {
    const angle = (i / points) * Math.PI * 2
    return [centre[0] + Math.cos(angle) * radius, centre[1] + Math.sin(angle) * radius]
  })

function kindOf(name: string): DoorKind | null {
  if (/mess|dining/i.test(name)) return 'mess'
  if (/hostel|quarters/i.test(name)) return 'hostel'
  if (/sports|stand|pavilion/i.test(name)) return 'sport'
  if (/auditorium/i.test(name)) return 'hall'
  return /^[A-Z]/.test(name) ? 'class' : null
}

type Node = { x: number; z: number; to: number[]; wide: number[] }

/** Everything on campus you can walk along, joined up where the pieces meet, and the doors that open onto it. Found a little at a time. */
export function* findWalkways({ campus, solid }: Site) {
  const nodes: Node[] = []
  const clear = (ax: number, az: number, bx: number, bz: number) => {
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5)
    for (let i = 0; i <= steps; i++) if (solid(ax + ((bx - ax) * i) / steps, az + ((bz - az) * i) / steps)) return false
    return true
  }
  // Nodes are looked up by a coarse grid, so that joining a few thousand points stays quick.
  const cells = new Map<number, number[]>()
  const cell = (x: number, z: number) => Math.floor(x / 8) * 4096 + Math.floor(z / 8)
  const nodeAt = ([x, z]: Point) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const k of cells.get(cell(x + i * 8, z + j * 8)) ?? []) if (Math.abs(nodes[k].x - x) < 1.2 && Math.abs(nodes[k].z - z) < 1.2) return k
    }
    const made = nodes.push({ x, z, to: [], wide: [] }) - 1
    const key = cell(x, z)
    cells.set(key, [...(cells.get(key) ?? []), made])
    return made
  }
  const join = (a: number, b: number, width: number) => {
    // Points that were merged with a neighbour have moved a little, so the line is checked again where it really runs.
    if (a === b || nodes[a].to.includes(b) || !clear(nodes[a].x, nodes[a].z, nodes[b].x, nodes[b].z)) return
    nodes[a].to.push(b)
    nodes[a].wide.push(width)
    nodes[b].to.push(a)
    nodes[b].wide.push(width)
  }
  const addLine = function* (line: Point[], width: number): InSteps<void> {
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]]
      if (a[0] > 712 || b[0] > 712 || !inside(a, campus.boundary) || !inside(b, campus.boundary) || !clear(a[0], a[1], b[0], b[1])) continue
      // Long straights get a point every so often, so that doors and side paths have somewhere near to join.
      const pieces = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 14))
      let last = nodeAt(a)
      for (let k = 1; k <= pieces; k++) {
        const next = nodeAt([a[0] + ((b[0] - a[0]) * k) / pieces, a[1] + ((b[1] - a[1]) * k) / pieces])
        join(last, next, width)
        last = next
      }
      yield
    }
  }
  for (const road of campus.roads) if (WALKED.has(road.kind)) yield* addLine(road.line, road.width)
  const mapped = nodes.length

  /** The nearest point of the network you could walk to in a straight line. */
  const reachable = (x: number, z: number, reach: number, below = nodes.length, not = -1) => {
    let best = -1
    let shortest = reach
    for (let i = 0; i < below; i++) {
      const distance = Math.hypot(nodes[i].x - x, nodes[i].z - z)
      if (i !== not && distance < shortest && nodes[i].to.length && clear(x, z, nodes[i].x, nodes[i].z)) [best, shortest] = [i, distance]
    }
    return best
  }

  // The paved places that are not on the map: the ring round the tower, the palm avenue and the fountain garden.
  const [tx, tz] = TOWER
  const extras: Point[][] = [ring(TOWER, STROLL, 28), ring(GARDEN, 15.5, 20)]
  for (const side of [-3.6, 3.6]) {
    extras.push([STROLL + 2, 70, 105, 140, 175, 204].map((t): Point => [tx + AVENUE[0] * t - AVENUE[1] * side, tz + AVENUE[1] * t + AVENUE[0] * side]))
  }
  extras.push([STROLL, 46, 56].map((r): Point => [tx + Math.cos(SIDE_PATH) * r, tz + Math.sin(SIDE_PATH) * r]))
  for (let axis = 0; axis < 4; axis++) {
    const [dx, dz] = [Math.round(Math.cos((axis * Math.PI) / 2)), Math.round(Math.sin((axis * Math.PI) / 2))]
    extras.push([15.5, 21, 30].map((r): Point => [GARDEN[0] + dx * r, GARDEN[1] + dz * r]))
  }
  for (const line of extras) yield* addLine(line, 2.6)
  for (const line of extras) for (const end of [line[0], line[line.length - 1]]) {
    const from = nodeAt(end)
    const to = reachable(end[0], end[1], 70, mapped, from)
    if (to >= 0) join(from, to, 2.6)
    yield
  }

  const doors: Door[] = []
  for (const building of campus.buildings as (Building & { door?: { at: Point; face: Point } })[]) {
    const kind = building.door && building.name ? kindOf(building.name) : null
    if (!building.door || !building.name || !kind) continue
    const { at, face } = building.door
    const length = Math.hypot(face[0], face[1]) || 1
    const [fx, fz] = [face[0] / length, face[1] / length]
    const [x, z] = [at[0] + fx * 1.6, at[1] + fz * 1.6]
    if (solid(x, z)) continue
    const node = reachable(x, z, 90)
    yield
    if (node < 0) continue
    // The door becomes a point on the network of its own, so routes can start and end at it.
    const own = nodes.push({ x, z, to: [], wide: [] }) - 1
    join(own, node, 2.4)
    doors.push({ x, z, fx, fz, node: own, name: building.name, kind })
  }

  const cost = new Float32Array(nodes.length)
  const from = new Int32Array(nodes.length)
  const state = new Uint8Array(nodes.length)
  const open: number[] = []
  /** The shortest way from one point of the network to another, as the points passed, or null if they are not joined. */
  const path = (start: number, goal: number): number[] | null => {
    state.fill(0)
    open.length = 0
    open.push(start)
    cost[start] = 0
    state[start] = 1
    const [gx, gz] = [nodes[goal].x, nodes[goal].z]
    while (open.length) {
      let pick = 0
      let least = Infinity
      for (let i = 0; i < open.length; i++) {
        const node = nodes[open[i]]
        const guess = cost[open[i]] + Math.hypot(node.x - gx, node.z - gz)
        if (guess < least) [pick, least] = [i, guess]
      }
      const at = open[pick]
      open[pick] = open[open.length - 1]
      open.pop()
      if (at === goal) break
      state[at] = 2
      const node = nodes[at]
      for (const next of node.to) {
        if (state[next] === 2) continue
        const reached = cost[at] + Math.hypot(nodes[next].x - node.x, nodes[next].z - node.z)
        if (state[next] === 1 && reached >= cost[next]) continue
        if (state[next] === 0) open.push(next)
        state[next] = 1
        cost[next] = reached
        from[next] = at
      }
    }
    if (!state[goal] || (goal !== start && state[goal] !== 1)) return null
    const passed = [goal]
    while (passed[passed.length - 1] !== start) passed.push(from[passed[passed.length - 1]])
    return passed.reverse()
  }

  /** A route through the given points of the network, optionally starting and ending at places just off it. */
  const route = (passed: number[], start?: Point, end?: Point): Route => {
    const points: Point[] = passed.map(k => [nodes[k].x, nodes[k].z])
    const halves = passed.map((k, i) => {
      const link = i + 1 < passed.length ? nodes[k].to.indexOf(passed[i + 1]) : -1
      return (link >= 0 ? nodes[k].wide[link] : 2.4) / 2
    })
    if (start) {
      points.unshift(start)
      halves.unshift(1.2)
    }
    if (end) {
      points.push(end)
      halves[halves.length - 1] = 1.2
      halves.push(1.2)
    }
    const marks = new Float32Array(points.length)
    for (let i = 1; i < points.length; i++) marks[i] = marks[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
    return { xs: Float32Array.from(points, point => point[0]), zs: Float32Array.from(points, point => point[1]), marks, halves: Float32Array.from(halves), length: marks[marks.length - 1] }
  }

  /** The nearest joined-up point of the network, whether or not anything stands in the way. */
  const nearest = (x: number, z: number, reach = Infinity) => {
    let best = -1
    let shortest = reach
    for (let i = 0; i < nodes.length; i++) {
      const distance = Math.hypot(nodes[i].x - x, nodes[i].z - z)
      if (nodes[i].to.length && distance < shortest) [best, shortest] = [i, distance]
    }
    return best
  }

  return {
    doors, path, route, nearest, clear,
    /** Like `nearest`, but only a point you could walk to in a straight line. */
    reachable: (x: number, z: number, reach = 60) => reachable(x, z, reach),
    at: (node: number): Point => [nodes[node].x, nodes[node].z],
    /** The points one step along the network from this one. */
    next: (node: number) => nodes[node].to,
    size: nodes.length,
  }
}
/** The same in one go. */
export const walkways = (site: Site) => atOnce(findWalkways(site))
export type Ways = ReturnType<typeof walkways>

const here = { x: 0, z: 0, half: 0 }
function locate(route: Route, s: number) {
  const { marks, xs, zs } = route
  const d = Math.max(0, Math.min(route.length, s))
  let low = 0
  let high = marks.length - 1
  while (high - low > 1) {
    const middle = (low + high) >> 1
    if (marks[middle] <= d) low = middle
    else high = middle
  }
  const t = (d - marks[low]) / (marks[high] - marks[low] || 1)
  here.x = xs[low] + (xs[high] - xs[low]) * t
  here.z = zs[low] + (zs[high] - zs[low]) * t
  here.half = route.halves[low]
  return here
}

/** The point `s` metres along a route, with the direction of travel smoothed over the corners. */
export function sample(route: Route, s: number, out: { x: number; z: number; dx: number; dz: number; half: number }) {
  const behind = locate(route, s - 1.6)
  const [bx, bz] = [behind.x, behind.z]
  const ahead = locate(route, s + 1.6)
  const [dx, dz] = [ahead.x - bx, ahead.z - bz]
  const length = Math.hypot(dx, dz) || 1
  const at = locate(route, s)
  out.x = at.x
  out.z = at.z
  out.half = at.half
  out.dx = dx / length
  out.dz = dz / length
  return out
}
