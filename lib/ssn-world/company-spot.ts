import { inside } from './geo'
import type { Point } from './types'

/** Finding somewhere to stand beside a friend. No three.js, so it can be tested over the whole campus. */

export type Crowd = readonly { x: number; z: number }[]
export type Around = {
  /** Whether someone this wide would touch something solid. */
  blocked: (x: number, z: number, width: number) => boolean
  /** Playing fields and the highway: nobody should be dropped there, even if that is where the friend is. */
  keepOff?: (x: number, z: number) => boolean
  /** People to leave room for. */
  others?: Crowd
  /** How near and how far to stand. */
  near?: number
  far?: number
  /** One room with only furniture in the way, so everything in it is in plain view. */
  open?: boolean
}

const TAU = Math.PI * 2
const BODY = 0.38
const ELBOW = 0.8

/** Nothing solid on the straight line between two points: the same side of the same wall. */
export function sees(blocked: Around['blocked'], [ax, az]: Point, [bx, bz]: Point) {
  const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.18)
  // The ends are where people stand, and the friend may be on a bench.
  for (let i = 1; i < steps - 2; i++) {
    const t = i / steps
    if (blocked(ax + (bx - ax) * t, az + (bz - az) * t, 0.12)) return false
  }
  return true
}

/** Room to stand, turn round and walk away in at least a few directions. */
export function roomy(blocked: Around['blocked'], x: number, z: number) {
  if (blocked(x, z, BODY)) return false
  let open = 0
  for (let i = 0; i < 8; i++) {
    const [dx, dz] = [Math.cos((i / 8) * TAU), Math.sin((i / 8) * TAU)]
    open += Number(!blocked(x + dx * 0.45, z + dz * 0.45, BODY) && !blocked(x + dx * 0.9, z + dz * 0.9, BODY))
  }
  return open >= 4
}

/**
 * A spot 2 to 4 metres from someone, in front of them if possible, in plain view and clear of walls, trees, other people
 * and anything in `keepOff`. Null when there is no such spot.
 */
export function spotBeside(friend: { x: number; z: number; yaw: number }, { blocked, keepOff, others = [], near = 2, far = 4, open = false }: Around): Point | null {
  const middle = Math.min(far, Math.max(near, 2.7))
  const reaches = [middle, (middle + near) / 2, (middle + far) / 2, near + 0.05, far - 0.05]
  // Straight in front of them first, then further and further round to the back.
  for (const reach of reaches) for (let turn = 0; turn <= 12; turn++) for (const side of turn && turn < 12 ? [1, -1] : [1]) {
    const angle = friend.yaw + side * (turn / 12) * Math.PI
    const [x, z] = [friend.x - Math.sin(angle) * reach, friend.z - Math.cos(angle) * reach]
    if (keepOff?.(x, z) || !roomy(blocked, x, z)) continue
    if (others.some(other => Math.hypot(other.x - x, other.z - z) < ELBOW)) continue
    if (open || sees(blocked, [x, z], [friend.x, friend.z])) return [x, z]
  }
  return null
}

/** The nearest good spot outside whatever the friend is in the middle of, looking on from the edge. */
export function spotOutside(friend: { x: number; z: number }, { blocked, keepOff = () => false, others = [] }: Around, furthest = 130): Point | null {
  for (let reach = 4; reach < furthest; reach += 1.5) {
    const turns = Math.min(72, Math.ceil((TAU * reach) / 2.5))
    for (let i = 0; i < turns; i++) {
      const angle = (i / turns) * TAU
      const [x, z] = [friend.x + Math.cos(angle) * reach, friend.z + Math.sin(angle) * reach]
      if (keepOff(x, z) || !roomy(blocked, x, z) || others.some(other => Math.hypot(other.x - x, other.z - z) < ELBOW)) continue
      return [x, z]
    }
  }
  return null
}

/** Answers whether a point is on any of these pieces of ground, quickly for the many that are nowhere near. */
export function onAny(rings: Point[][]) {
  const boxed = rings.map(ring => {
    const [xs, zs] = [ring.map(([x]) => x), ring.map(([, z]) => z)]
    return { ring, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }
  })
  return (x: number, z: number) => boxed.some(({ ring, x0, x1, z0, z1 }) => x > x0 && x < x1 && z > z0 && z < z1 && inside([x, z], ring))
}

/** Within `margin` of the paving of any of these roads. */
export function onRoads(roads: readonly { width: number; line: Point[] }[], margin: number) {
  const pieces: [number, number, number, number, number][] = []
  for (const { width, line } of roads) for (let i = 1; i < line.length; i++) pieces.push([...line[i - 1], ...line[i], width / 2 + margin])
  return (x: number, z: number) => pieces.some(([ax, az, bx, bz, reach]) => {
    const [dx, dz] = [bx - ax, bz - az]
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    return (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2 < reach * reach
  })
}
