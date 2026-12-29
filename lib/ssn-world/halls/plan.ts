import { bounds, centroid, distanceToSegment, signedArea } from '../geo'
import type { Building, Campus, Hall, Point, Wing } from '../types'

/** Floor to floor, in metres. */
export const FLOOR = 3.6
/** How far the ground floor sits above the ground. */
export const PLINTH = 0.45
export const PARAPET = 0.95

/** The map as the build script writes it now: the old flat list, plus every building as wings. */
type Mapped = Campus & { halls?: Hall[] }

export type Edge = {
  a: Point; b: Point; length: number
  /** Unit vector along the wall, and the one pointing out of the building. */
  dx: number; dz: number; nx: number; nz: number
  ring: number; index: number
}

/** A wing's walls, walked so that outside is always on the same hand: the outer ring first, then the courts. */
export function edgesOf(wing: Wing): Edge[] {
  const rings = [wing.outer, ...(wing.holes ?? [])]
  return rings.flatMap((ring, r) => {
    const loop = signedArea(ring) > 0 === (r === 0) ? ring : [...ring].reverse()
    return loop.map((a, index): Edge => {
      const b = loop[(index + 1) % loop.length]
      const length = Math.hypot(b[0] - a[0], b[1] - a[1])
      const [dx, dz] = [(b[0] - a[0]) / (length || 1), (b[1] - a[1]) / (length || 1)]
      return { a, b, length, dx, dz, nx: dz, nz: -dx, ring: r, index }
    })
  })
}

export const floorOf = (wing: Wing) => (wing.base ?? 0) + (wing.base ? 0 : PLINTH)
export const roofOf = (wing: Wing) => floorOf(wing) + wing.floors * FLOOR
export const sizeOf = (ring: Point[]) => Math.abs(signedArea(ring))
export const mainWing = (hall: Hall) => hall.wings.filter(wing => !wing.base).reduce<Wing | null>((best, wing) => (!best || sizeOf(wing.outer) > sizeOf(best.outer) ? wing : best), null) ?? hall.wings[0]

const ROOFS: Record<Building['roof'], Wing['roof']> = { c: 'grey', r: 'red', s: 'grey', w: 'white' }

type Filed = { line: Point[]; box: ReturnType<typeof bounds> }

/** The long wall nearest a road: where the door most likely is when nobody has said. */
function guessDoor(hall: Hall, roads: Filed[]): NonNullable<Hall['door']> {
  const wing = mainWing(hall)
  let best = { score: Infinity, at: centroid(wing.outer), face: [0, 1] as Point }
  for (const { a, b, length, nx, nz, ring } of edgesOf(wing)) {
    if (ring > 0 || length < 6) continue
    const at: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    const out: Point = [at[0] + nx * 2, at[1] + nz * 2]
    if (hall.wings.some(other => other !== wing && inRing(out, other.outer))) continue
    let road = Infinity
    for (const { line, box } of roads) {
      const aside = Math.hypot(Math.max(0, box.x0 - out[0], out[0] - box.x1), Math.max(0, box.z0 - out[1], out[1] - box.z1))
      if (aside < road) for (let k = 1; k < line.length; k++) road = Math.min(road, distanceToSegment(out, line[k - 1], line[k]))
    }
    const score = road - Math.min(length, 30) * 0.35
    if (score < best.score) best = { score, at, face: [nx, nz] }
  }
  return { at: best.at, face: best.face }
}

function inRing([x, z]: Point, ring: Point[]) {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i]
    const [bx, bz] = ring[j]
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit
  }
  return hit
}

const cache = new WeakMap<Campus, Hall[]>()

/** Every building as wings, each with a door. Works from the old flat list too, for a map built before the surveys. */
export function hallsOf(campus: Campus): Hall[] {
  let halls = cache.get(campus)
  if (halls) return halls
  const listed = (campus as Mapped).halls ?? campus.buildings.map((building): Hall => ({
    id: `osm-${building.id}`, name: building.name, kind: building.kind === 'hostel' ? 'hostel' : building.levels === 1 ? 'hall' : 'academic',
    look: building.kind === 'hostel' ? 'blue-white' : 'old-white',
    wings: [{ outer: building.outer, holes: building.holes, floors: building.levels, roof: ROOFS[building.roof], solar: building.roof === 's' ? [building.outer] : undefined }],
  }))
  const roads = campus.roads.map(({ line }): Filed => ({ line, box: bounds(line) }))
  halls = listed.filter(hall => hall.wings?.length).map(hall => (hall.door || !hall.name ? hall : { ...hall, door: guessDoor(hall, roads) }))
  cache.set(campus, halls)
  return halls
}

/** A building with a name: what the signs, the map and the jump list call it, and where you walk in. */
export type Named = { id: string; name: string; door: Point; face: Point; middle: Point; top: number }

/** The library sits in the arched middle of the electronics building, whose own door is under its lettering to the east. */
const SHARED: Record<string, { own: Partial<Named>; also: Partial<Named>[] }> = {
  ece: { own: { door: [0, 185.5], face: [0, -1], middle: [0, 193] }, also: [{ id: 'library', name: 'Central Library', middle: [-64, 208] }] },
}

/** Free of three.js, so the page can list these before the world loads. */
export function namedHalls(campus: Campus): Named[] {
  return hallsOf(campus).filter(hall => hall.name).flatMap(hall => {
    const wing = mainWing(hall)
    const named: Named = { id: hall.id, name: hall.name!, door: hall.door!.at, face: hall.door!.face, middle: centroid(wing.outer), top: Math.max(...hall.wings.map(roofOf)) + PARAPET }
    const shared = SHARED[hall.id]
    return shared ? [{ ...named, ...shared.own }, ...shared.also.map(other => ({ ...named, ...other }))] : [named]
  })
}
