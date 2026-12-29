import { simpleRoom, type Solid } from './interior-room'
import type { Point } from './types'

/**
 * The hostel room's floor plan, free of three.js. It sits inside the hostel block north of the hostel road, so the
 * door leads out to where a room there would. Everything in it is invented: any hostel room, nobody's in particular.
 * Local measurements run east from the window wall (`dx`) and south from the cot wall (`dz`).
 */
export const ROOM_ID = 'my-room'
export const X0 = 285.2
export const Z0 = 148
export const WIDE = 3.6
export const DEEP = 4.6
export const HEIGHT = 2.9

export const at = (dx: number, dz: number): Point => [X0 + dx, Z0 + dz]

export const COT = { x0: 1, x1: 2.95, z0: 0.02, z1: 0.94, top: 0.5 }
export const TABLE = { x0: 0.02, x1: 0.62, z0: 1.5, z1: 3.1, top: 0.76 }
export const CHAIR = { x: 0.86, z: 2.72 }
export const ALMIRAH = { x0: 0.9, x1: 1.9, z0: 4.04, z1: 4.58, top: 1.95 }
export const MIRROR = { x0: 2.06, x1: 2.6, y0: 0.38, y1: 1.86 }
export const WINDOW = { z0: 1.55, z1: 3.05, y0: 1.02, y1: 2.12 }
export const DOORWAY = { z0: 3.08, z1: 3.98, top: 2.05 }
export const BUCKET: Point = [0.32, 4.22]
export const FAN: Point = [1.8, 2.35]
/** Six places on the wall over the cot, three across: the middle of each, and its size. */
export const WALL = { x: 1.1, y: 1.22, wide: 0.46, tall: 0.6, gapX: 0.14, gapY: 0.1 }
export const slotAt = (slot: number) => ({
  x: WALL.x + (slot % 3) * (WALL.wide + WALL.gapX) + WALL.wide / 2,
  y: WALL.y + (1 - Math.floor(slot / 3)) * (WALL.tall + WALL.gapY) + WALL.tall / 2,
})

const solid = (x0: number, x1: number, z0: number, z1: number, y1: number, y0 = 0): Solid => ({ x0: X0 + x0, x1: X0 + x1, z0: Z0 + z0, z1: Z0 + z1, y0, y1 })

export const SOLIDS: Solid[] = [
  solid(COT.x0, COT.x1, COT.z0, COT.z1, 0.62),
  solid(TABLE.x0, TABLE.x1, TABLE.z0, TABLE.z1, 0.8),
  solid(CHAIR.x - 0.2, CHAIR.x + 0.2, CHAIR.z - 0.2, CHAIR.z + 0.2, 0.86),
  solid(ALMIRAH.x0, ALMIRAH.x1, ALMIRAH.z0, DEEP, ALMIRAH.top),
  solid(BUCKET[0] - 0.17, BUCKET[0] + 0.17, BUCKET[1] - 0.17, BUCKET[1] + 0.17, 0.36),
  solid(0.12, 0.92, 0.02, 0.5, 1.05),
]

export const ROOM = simpleRoom([{ x0: X0, x1: X0 + WIDE, z0: Z0, z1: Z0 + DEEP }], HEIGHT, SOLIDS)

export const ARRIVE = { at: at(2.75, 3.5), look: at(1.2, 1.2) }
export const EXIT = at(3.15, 3.53)
/** Outside the block, facing the hostel road. */
export const DEPART = { at: [301.5, 150.5] as Point, look: [318, 172] as Point }
export const SEATS = [
  { x: X0 + 2, z: Z0 + 0.8, yaw: Math.PI },
  { x: X0 + CHAIR.x, z: Z0 + CHAIR.z, yaw: Math.PI / 2 },
]

/** Things to do, where they are, and how high: the prompt goes to whichever is nearest to where you are looking. */
export const TOYS = {
  wardrobe: [1.4, 1.2, 4.04], mirror: [2.33, 1.3, 4.6], wall: [2, 1.5, 0.3], window: [0.05, 1.5, 1.72], lamp: [0.24, 0.95, 2.9], plant: [0.2, 0.95, 2.05],
  laptop: [0.34, 0.8, 2.5], alarm: [0.42, 0.85, 1.68], fan: [3.6, 1.3, 2.72], light: [3.6, 1.3, 2.4], fairy: [3.5, 0.9, 0.4], bat: [0.74, 0.6, 0.16],
  guitar: [0.3, 0.6, 0.4], bucket: [BUCKET[0], 0.3, BUCKET[1]],
} as const satisfies Record<string, readonly [number, number, number]>
export type Toy = keyof typeof TOYS

/** Which toy a player standing at a point and facing a way would mean, or null. Looking at something counts for more than being near it. */
export function toyNear(x: number, z: number, yaw: number, reach = 1.7): { toy: Toy; distance: number } | null {
  let best: { toy: Toy; distance: number } | null = null
  const [fx, fz] = [-Math.sin(yaw), -Math.cos(yaw)]
  for (const toy of Object.keys(TOYS) as Toy[]) {
    const [tx, , tz] = TOYS[toy]
    const [dx, dz] = [X0 + tx - x, Z0 + tz - z]
    const away = Math.hypot(dx, dz)
    if (away > reach) continue
    const facing = away < 0.05 ? 1 : (dx * fx + dz * fz) / away
    if (facing < 0.15) continue
    const distance = away + (1 - facing) * 1.6
    if (!best || distance < best.distance) best = { toy, distance }
  }
  return best
}
