/**
 * What a place you can walk into has to answer, free of three.js so tests and other parts can use it.
 * See interior.ts for how a place is defined, entered and left.
 */

export type Box = { x0: number; x1: number; z0: number; z1: number }
/** Something you cannot walk through, from `y0` up to `y1`. The camera may pass over or under it. */
export type Solid = Box & { y0: number; y1: number }

/** The inside of a building as the walker and the camera see it. They ask this instead of the campus while you are indoors. */
export type Room = {
  /** Everything of the room lies inside this. Keep it where the building really stands, so visitors still meet. */
  bounds: Box
  blocked: (x: number, z: number, width: number) => boolean
  heightAt: (x: number, z: number) => number
  /** True when a point in the air is inside a wall, a floor or a piece of furniture. The camera keeps out of these. */
  filled: (x: number, y: number, z: number) => boolean
  /**
   * Called once a frame with where the player stands, for a room that needs to know (which floor, say).
   * Return true when what `blocked` answers has changed, so that anything remembering it can forget.
   */
  track?: (x: number, z: number) => boolean | void
}

/**
 * Who is indoors. `room` is set while the player is inside: the walker's world answers from it.
 * `hidden` is true while the campus is not being drawn, so outdoor parts can skip their work.
 */
export const indoors = { room: null as Room | null, hidden: false, id: null as string | null }

export const within = (box: Box, x: number, z: number, grow = 0) =>
  x > box.x0 - grow && x < box.x1 + grow && z > box.z0 - grow && z < box.z1 + grow

/** How far past its walls a room still answers for. Beyond this the player is being taken somewhere else. */
export const BEYOND = 6

/**
 * A room planned one way round and standing another: turned half about, so that a point (x, z) of the plan is at
 * (sum[0] - x, sum[1] - z) on the campus. The same sum takes you back again.
 */
export function halfTurned(room: Room, [ax, az]: readonly [number, number]): Room {
  const { x0, x1, z0, z1 } = room.bounds
  return {
    bounds: { x0: ax - x1, x1: ax - x0, z0: az - z1, z1: az - z0 },
    blocked: (x, z, width) => room.blocked(ax - x, az - z, width),
    heightAt: (x, z) => room.heightAt(ax - x, az - z),
    filled: (x, y, z) => room.filled(ax - x, y, az - z),
    ...(room.track && { track: (x: number, z: number) => room.track!(ax - x, az - z) }),
  }
}

/** A room on one level: a floor made of rectangles, one ceiling height, and whatever stands in it. */
export function simpleRoom(floor: Box[], height: number, solids: Solid[] = [], base = 0): Room {
  const bounds: Box = {
    x0: Math.min(...floor.map(box => box.x0)), x1: Math.max(...floor.map(box => box.x1)),
    z0: Math.min(...floor.map(box => box.z0)), z1: Math.max(...floor.map(box => box.z1)),
  }
  const open = (x: number, z: number) => floor.some(box => within(box, x, z))
  return {
    bounds,
    blocked(x, z, width) {
      if (!within(bounds, x, z, BEYOND)) return false
      if (!open(x, z) || !open(x + width, z) || !open(x - width, z) || !open(x, z + width) || !open(x, z - width)) return true
      return solids.some(solid => solid.y1 > base + 0.3 && solid.y0 < base + 1.6 && within(solid, x, z, width))
    },
    heightAt: (x, z) => (within(bounds, x, z, BEYOND) ? base : 0),
    filled(x, y, z) {
      if (y < base + 0.15 || y > base + height - 0.15 || !floor.some(box => within(box, x, z, -0.12))) return true
      return solids.some(solid => y > solid.y0 - 0.1 && y < solid.y1 + 0.1 && within(solid, x, z, 0.1))
    },
  }
}
