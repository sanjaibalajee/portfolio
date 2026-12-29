import { BEYOND, within, type Box, type Room, type Solid } from './interior-room'
import type { Point } from './types'

/**
 * The common room's floor plan, free of three.js. It fills the small white-roofed shed at the south end of the food yard
 * (`shed-white` in the traced map), whose end walls really do lean over like this. Everything inside it is invented.
 */

export const DOOR: Point = [-179, 174.6]
export const HEIGHT = 3.05
export const NORTH = 174.78
export const SOUTH = 181.72
/** Metres the end walls move east for every metre south. */
export const SLANT = 3.1 / 7.3
/** Inside faces of the two slanting walls. */
export const westAt = (z: number) => -184.08 + (z - 174.6) * SLANT
export const eastAt = (z: number) => -173.52 + (z - 174.6) * SLANT
const SQUARE = Math.hypot(1, SLANT)
/** Turned to lie along the slanting walls. */
export const SKEW = Math.atan(SLANT)

export const ROOM_ID = 'common-room'
export const ARRIVE = { at: [-179, 175.75] as Point, look: [-178.6, 180] as Point }
export const DEPART = { at: [-179, 172.6] as Point, look: [-179, 160] as Point }

const FACE = { north: 0, west: Math.PI / 2, south: Math.PI, east: -Math.PI / 2 }

/** Where a sitter's hips go. `use` says what the seat is for. */
export type RoomSeat = { x: number; z: number; yaw: number; use: 'rest' | 'chess' | 'carrom'; side?: 0 | 1 }

export const CHESS = { x: -182, z: 176.35, half: 0.36, top: 0.72 }
export const CARROM = { x: -177.05, z: 178.75, half: 0.46, top: 0.7 }
/** Two thirds of a real table, which is what fits. It runs north to south. */
export const PONG = { x: -173.75, z: 178.3, wide: 0.62, long: 1.12, top: 0.74, net: 0.13 }
export const BOARD = { x: -176.15, z: SOUTH, wide: 2.5, low: 0.85, high: 2.2 }
export const COOLER: Point = [-177.62, 175.02]
export const SPEAKER: Point = [-176.55, 175.02]
export const SWITCHES: Point = [-180.02, 174.85]
export const LAMP: Point = [-180.98, 181.3]
export const RUG = { x: -179.75, z: 179.55, wide: 3, deep: 2.5 }

/** Side 0 plays white and sits with the window on the left. */
export const CHESS_SEATS: RoomSeat[] = [
  { x: CHESS.x + 0.72, z: CHESS.z, yaw: FACE.west, use: 'chess', side: 0 },
  { x: CHESS.x - 0.72, z: CHESS.z, yaw: FACE.east, use: 'chess', side: 1 },
]
export const CARROM_SEATS: RoomSeat[] = [
  { x: CARROM.x, z: CARROM.z + 0.8, yaw: FACE.north, use: 'carrom', side: 0 },
  { x: CARROM.x, z: CARROM.z - 0.8, yaw: FACE.south, use: 'carrom', side: 1 },
]
/** Where the two players stand at the table tennis table. */
export const PONG_ENDS: { x: number; z: number; yaw: number }[] = [
  { x: PONG.x, z: PONG.z + PONG.long + 0.75, yaw: FACE.north },
  { x: PONG.x, z: PONG.z - PONG.long - 0.75, yaw: FACE.south },
]

const SOFA = { x: -179.15, z: 181.2, long: 2.1, deep: 0.84 }
const SIDE_SOFA = { x: -181.62, z: 179.15, long: 1.75, deep: 0.8 }
export const SOFAS = [{ ...SOFA, yaw: FACE.north }, { ...SIDE_SOFA, yaw: FACE.east + SKEW }]
export const BEANBAGS = [{ x: -178.25, z: 179.55, r: 0.42, colour: '#c8553d' }, { x: -180.05, z: 178.0, r: 0.44, colour: '#3d6b7d' }]
export const COFFEE_TABLE = { x: -179.72, z: 179.75, wide: 0.86, deep: 0.5, top: 0.36 }

const along = ({ x, z, yaw }: { x: number; z: number; yaw: number }, side: number, ahead: number): Point =>
  [x + Math.cos(yaw) * side - Math.sin(yaw) * ahead, z - Math.sin(yaw) * side - Math.cos(yaw) * ahead]
const rest = ([x, z]: Point, yaw: number): RoomSeat => ({ x, z, yaw, use: 'rest' })

/** Seats for doing nothing in particular. */
export const REST_SEATS: RoomSeat[] = [
  ...[-0.62, 0, 0.62].map(side => rest(along(SOFAS[0], side, 0.06), SOFAS[0].yaw)),
  ...[-0.42, 0.42].map(side => rest(along(SOFAS[1], side, 0.06), SOFAS[1].yaw)),
  rest([BEANBAGS[0].x, BEANBAGS[0].z], FACE.west - 0.25),
  rest([BEANBAGS[1].x, BEANBAGS[1].z], FACE.south - 0.15),
]
export const SEATS: RoomSeat[] = [...REST_SEATS, ...CHESS_SEATS, ...CARROM_SEATS]
export const SEAT_TOP = 0.42

/** The seat somebody at a point is on, for drawing other people sitting down. */
export function seatAt(x: number, z: number, reach = 0.22) {
  return SEATS.find(seat => Math.hypot(seat.x - x, seat.z - z) < reach) ?? null
}

const box = (x: number, z: number, wide: number, deep: number, top: number, low = 0): Solid =>
  ({ x0: x - wide / 2, x1: x + wide / 2, z0: z - deep / 2, z1: z + deep / 2, y0: low, y1: top })

export const SOLIDS: Solid[] = [
  box(CHESS.x, CHESS.z, CHESS.half * 2, CHESS.half * 2, CHESS.top),
  ...CHESS_SEATS.map(({ x, z }) => box(x, z, 0.42, 0.42, 0.85)),
  box(CARROM.x, CARROM.z, CARROM.half * 2, CARROM.half * 2, CARROM.top),
  ...CARROM_SEATS.map(({ x, z }) => box(x, z, 0.34, 0.34, 0.44)),
  box(PONG.x, PONG.z, PONG.wide * 2, PONG.long * 2, PONG.top + 0.14),
  box(SOFA.x, SOFA.z, SOFA.long, SOFA.deep, 0.85),
  box(SIDE_SOFA.x, SIDE_SOFA.z, 1.2, SIDE_SOFA.long, 0.85),
  ...BEANBAGS.map(({ x, z, r }) => box(x, z, r * 1.5, r * 1.5, 0.5)),
  box(COFFEE_TABLE.x, COFFEE_TABLE.z, COFFEE_TABLE.wide, COFFEE_TABLE.deep, COFFEE_TABLE.top),
  box(COOLER[0], COOLER[1], 0.36, 0.38, 1.3),
  box(SPEAKER[0], SPEAKER[1], 0.7, 0.4, 1.02),
  box(-181.35, 174.98, 0.95, 0.34, 0.5),
  box(LAMP[0], LAMP[1], 0.3, 0.3, 1.7),
]

const BOUNDS: Box = { x0: westAt(NORTH), x1: eastAt(SOUTH), z0: NORTH, z1: SOUTH }
/** How far inside the four walls a point is; negative outside. */
const roomFor = (x: number, z: number) => Math.min(z - NORTH, SOUTH - z, (x - westAt(z)) / SQUARE, (eastAt(z) - x) / SQUARE)

export const ROOM: Room = {
  bounds: BOUNDS,
  blocked: (x, z, width) => within(BOUNDS, x, z, BEYOND) && (roomFor(x, z) < width || SOLIDS.some(solid => within(solid, x, z, width))),
  heightAt: () => 0,
  filled: (x, y, z) => y < 0.15 || y > HEIGHT - 0.15 || roomFor(x, z) < 0.12 || SOLIDS.some(solid => y > solid.y0 - 0.1 && y < solid.y1 + 0.1 && within(solid, x, z, 0.1)),
}
export const isInRoom = (x: number, z: number) => roomFor(x, z) > -0.1
