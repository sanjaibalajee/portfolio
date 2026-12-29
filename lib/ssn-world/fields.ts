import { bounds, signedArea } from './geo'
import type { Campus, Point } from './types'

/**
 * Where the playing fields are, worked out from the map so that correcting an outline moves everything on it.
 * On its own field, x runs across, z runs along (north is -z before turning) and the middle is 0, 0.
 */
export type Field = {
  x: number
  z: number
  /** The same sense as the player's: facing up the field from its middle is this yaw. */
  yaw: number
  /** Half the distance across, and half the distance along. */
  across: number
  along: number
  /** The outline, measured from the middle of the field. */
  ring: Point[]
}

/** How far the cricket rope sits inside the edge of the grass. */
export const ROPE = 0.94
/** Where a basketball board, rim and post stand, measured into the court from the end line. */
export const HOOP = { board: 1.2, rim: 1.575, post: -0.45 }

const turn = ([x, z]: Point, yaw: number): Point => [x * Math.cos(yaw) - z * Math.sin(yaw), x * Math.sin(yaw) + z * Math.cos(yaw)]

export const toField = ({ x, z, yaw }: Field, px: number, pz: number): Point => turn([px - x, pz - z], yaw)
export const fromField = ({ x, z, yaw }: Field, px: number, pz: number): Point => {
  const [dx, dz] = turn([px, pz], -yaw)
  return [x + dx, z + dz]
}

/** The middle of the area itself, so it doesn't matter if one side was traced with more points. */
export function middle(ring: Point[]): Point {
  const area = signedArea(ring)
  let [x, z] = [0, 0]
  ring.forEach(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length]
    const part = ax * bz - bx * az
    x += (ax + bx) * part
    z += (az + bz) * part
  })
  return [x / (6 * area), z / (6 * area)]
}

/** The turn that makes the smallest upright box around the outline, with its longer side running along. */
function squareUp(ring: Point[]) {
  let best = 0
  let least = Infinity
  ring.forEach(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length]
    if (Math.hypot(bx - ax, bz - az) < 2) return
    const yaw = -Math.atan2(bz - az, bx - ax)
    const { x0, x1, z0, z1 } = bounds(ring.map(p => turn(p, yaw)))
    if ((x1 - x0) * (z1 - z0) >= least - 1e-6) return
    least = (x1 - x0) * (z1 - z0)
    best = x1 - x0 > z1 - z0 ? yaw + Math.PI / 2 : yaw
  })
  // Of the two ways round, the one that keeps north at the top.
  const facing = Math.atan2(Math.sin(best), Math.cos(best))
  return facing > Math.PI / 2 ? facing - Math.PI : facing <= -Math.PI / 2 ? facing + Math.PI : facing
}

function layOut(ring: Point[], yaw: number, [x, z]: Point): Field {
  const own = ring.map(([px, pz]) => turn([px - x, pz - z], yaw))
  const { x0, x1, z0, z1 } = bounds(own)
  return { x, z, yaw, across: (x1 - x0) / 2, along: (z1 - z0) / 2, ring: own }
}

/** Football, tennis and basketball: the outline is the painted line around the court. */
export function court(ring: Point[]): Field {
  const yaw = squareUp(ring)
  const { x0, x1, z0, z1 } = bounds(ring.map(p => turn(p, yaw)))
  return layOut(ring, yaw, turn([(x0 + x1) / 2, (z0 + z1) / 2], -yaw))
}

/** The strip isn't quite in the middle of the grass: this is how far off it is in the aerial. */
const STRIP: Point = [-1.2, 2.5]

/** The cricket ground, measured from the middle of its strip, which runs north to south. */
export function oval(ring: Point[]): Field {
  const [x, z] = middle(ring)
  return layOut(ring, 0, [x + STRIP[0], z + STRIP[1]])
}

const rings = (campus: Campus, kind: string) => campus.areas.filter(area => area.kind === kind && area.ring.length > 2).map(area => area.ring)

export const cricketField = (campus: Campus): Field | null => rings(campus, 'cricket').map(oval)[0] ?? null
export const footballField = (campus: Campus): Field | null => rings(campus, 'soccer').map(court)[0] ?? null
export const basketballCourts = (campus: Campus): Field[] => rings(campus, 'basketball').map(court)

export function ropeOf({ ring }: Field) {
  const [cx, cz] = middle(ring)
  return ring.map(([x, z]): Point => [cx + (x - cx) * ROPE, cz + (z - cz) * ROPE])
}

/** The practice nets: the paved rectangle traced just outside the cricket ground. */
export function practiceNets(campus: Campus): Field | null {
  const ground = cricketField(campus)
  if (!ground) return null
  const reach = Math.max(ground.across, ground.along) + 45
  return rings(campus, 'court').map(court).find(({ x, z }) => Math.hypot(x - ground.x, z - ground.z) < reach) ?? null
}

const block = (field: Field, x: number, z: number, w: number, d: number) =>
  [[-w, -d], [w, -d], [w, d], [-w, d]].map(([a, b]) => fromField(field, x + a / 2, z + b / 2))

/**
 * Where no grass grows: the cricket strip and its run-ups, and the goalmouths. For whoever lays the ground, as rings
 * to fill with dirt. The worn turf drawn over them reaches a little further, so their straight edges never show.
 */
export function bareGround(campus: Campus): Point[][] {
  const [cricket, football] = [cricketField(campus), footballField(campus)]
  return [
    ...(cricket ? [block(cricket, 0, 0, 3.8, 30), ...[-1, 1].map(end => block(cricket, 0.4 * end, end * 15.5, 1.6, 1.8))] : []),
    ...(football ? [-1, 1].flatMap(end => [block(football, 0, end * (football.along - 1.7), 4.6, 2.4), block(football, 0, end * (football.along - 11), 0.5, 0.5)]) : []),
  ]
}
