import { halfTurned, simpleRoom, type Box, type Room, type Solid } from './interior-room'
import type { Point } from './types'

/**
 * The floor plan of the Central Library, free of three.js so that anything can ask about it.
 * The reading room is measured off two photographs of the real one: a notice wall with windows into the stacks on the
 * south side, and a wall of barred glass opposite, which turns a corner beside a column while the room carries on.
 * The stacks and the periodicals corner follow the college's own pictures. How the parts join up is a guess, and so is
 * where the desks by the door stand.
 *
 * Everything here is measured on the plan, with the door to the north. The building has its door to the south, on the road
 * opposite the old ECE block, so the room stands in it turned half about: `across` goes from the plan to the campus and back.
 */
const SUM = [-106, 351.5] as const
export const across = (x: number, z: number): Point => [SUM[0] - x, SUM[1] - z]
/** For the shaders, which are given the campus and draw by the plan. */
export const EYE_ON_PLAN = `vec3(${SUM[0].toFixed(1)}-cameraPosition.x,cameraPosition.y,${SUM[1].toFixed(1)}-cameraPosition.z)`

/** Ceiling of the reading room and of the stacks. */
export const LOW = 3.15
export const STACK_ROOM = 3.7

export const HALL: Box = { x0: -75.2, x1: -52, z0: 201.4, z1: 216.4 }
/** The periodicals corner, past the bamboo court. */
export const CORNER: Box = { x0: -81.9, x1: -75.2, z0: 201.4, z1: 208.6 }
export const LINK: Box = { x0: -52, x1: -45.7, z0: 201.4, z1: 208.3 }
export const EAST: Box = { x0: -45.7, x1: -36.8, z0: 191, z1: 216 }
/** The room behind the dark doorway, where nobody has put the light on. */
export const DIM: Box = { x0: -51.7, x1: -46, z0: 208.6, z1: 216 }
export const STACKS: Box = { x0: -75.2, x1: -52, z0: 216.7, z1: 228.2 }
export const PORCH: Box = { x0: -66, x1: -62, z0: 199.9, z1: 201.4 }
export const PORCH_TOP = 2.5

/** The barred glass: along the north side, then turning north where the room carries on. Sill, two cross rails, ceiling. */
export const GLASS = { x0: -60.9, x1: -45.7, z: 201.4, turn: 191, rails: [0.2, 1.42, 2.64, 3.1] }
/** The bamboo court is seen through glass on a low wall, on its north and east sides. */
export const COURT = { x: -75.2, z: 208.6, west: -81.9, south: 216.4, sill: 0.8 }

type Span = { x0: number; x1: number }
/** The notice wall, read off the photograph: windows into the stacks, two glass doors, and the rules between them. */
export const WINDOWS: Span[] = [
  { x0: -54.3, x1: -52.8 }, { x0: -58.32, x1: -56.82 }, { x0: -61.17, x1: -59.65 }, { x0: -65.29, x1: -63.72 }, { x0: -68.17, x1: -66.62 }, { x0: -71.6, x1: -70.05 },
]
export const WINDOW = { sill: 0.6, head: 2.6 }
export const DOORS: Span[] = [{ x0: -56.04, x1: -55.05 }, { x0: -62.97, x1: -61.98 }]
export const DOOR_TOP = 2.13
export const RULES: Span = { x0: -59.5, x1: -58.55 }
/** The polished ledge under the windows, broken at the doors. */
export const LEDGE: Span[] = [{ x0: -75.2, x1: -63.2 }, { x0: -61.75, x1: -56.27 }, { x0: -54.82, x1: -52 }]
/** In the wall at the east end: the dark doorway, and one more window. */
export const DARK = { from: 210.1, to: 212.2, top: 2.4 }
export const SIDE_WINDOW = { from: 214, to: 215.7 }

export const DOOR = { x: -64, z: 199.9, width: 2.8 }
export const ARRIVE: { at: Point; look: Point } = { at: [-64, 201.2], look: [-64, 212] }
/** Out on the road, on the campus itself. */
export const DEPART: { at: Point; look: Point } = { at: [-42, 172.4], look: [-42, 190] }

export type Chair = { x: number; z: number; yaw: number }
export type Table = Box & { alongZ: boolean }
/** One steel rack, end-on to the aisle. `flag` indexes FLAGS: the subject on its blue tag. */
export type Stack = Box & { row: number; north: boolean; flag: number }

export const SEAT_TOP = 0.45
export const TABLE_TOP = 0.76
export const STACK_TOP = 2.2
/** A white table with its corners cut off: half its length, half its width, and how much each corner loses. */
export const TABLE = { long: 1.2, wide: 0.62, cut: [0.2, 0.35] as const }
/** Where the recessed lights are. The hall's lie north to south, and its third row does not work; past the corner they lie the other way. */
export const HALL_LIGHTS = { columns: [-53.55, -55.5, -58.1, -59.95, -62.45, -64.9, -67.3, -69.6, -72, -74.2], rows: [203.68, 207.33, 210.98, 214.63], out: 2 }
export const EAST_LIGHTS = { x: -41.2, dx: 3.1, z: 193.1, dz: 3.65 }
/** The aisle between the rack ends, and the racks along it. Sizes read off the photographs of the stacks. */
export const AISLE = { z0: 221.8, z1: 224.4 }
export const RACKS = { from: -73.72, pitch: 1.5, rows: 14, deep: 0.42, long: 3.6 }
/** Racks on the south side with a slip of paper sticking out of the books on their east face. */
export const NOTE_SPOTS = [1, 4, 7, 10, 12]
export const FLAGS = ['cse / it', 'eee', 'ece', 'mech', 'maths', 'civil', 'physics', 'chem', 'english', 'bme']
const CHAIR_OUT = 0.34
/** The walker feels its way on a 0.35 m grid, so nothing it must not pass may be thinner than this. */
const THICK = 0.2

/** Round columns. In the hall the first two are where the photograph has them; the rest carry on at the same spacing. */
export const COLUMNS: Point[] = [[-53.15, 209.08], [-59.12, 209.4], [-65.3, 209.4], [-71.3, 209.4], [-45.35, 201.75], [-41.2, 195.3], [-41.2, 207.1]]
export const PILLARS: Point[] = [1, 5, 9, 13].map(row => [RACKS.from + row * RACKS.pitch, AISLE.z0 + 0.28])

export const SCREENS = [-44, -42.2, -40.4, -38.6]
export const TERMINALS = [209.9, 210.9]

/** Furniture that stands by itself: name, footprint and height. Whoever draws the room draws these to match. */
export const FIXED: readonly (readonly [name: string, x0: number, x1: number, z0: number, z1: number, top: number])[] = [
  ['register', -69, -67.7, 202.3, 203.1, 0.78],
  ['bags', -73.6, -70.6, 201.4, 201.86, 1.9],
  ['counter', -71.6, -67.8, 205.3, 206, 1.05],
  ['kiosk', -66.7, -66.2, 205.2, 205.7, 1.35],
  ['gateWest', -65.55, -65.15, 202.5, 203.1, 1.45],
  ['gateEast', -62.85, -62.45, 202.5, 203.1, 1.45],
  ['catalogue', -75.2, -74.5, 209.2, 211.6, 0.75],
  ['arrivals', -80.6, -78.7, 201.4, 201.85, 1.9],
  ['cooler', -76.6, -76, 201.4, 202, 1.25],
  ['journals', -81.9, -81.45, 201.9, 208.3, 1.9],
  ['computers', -44.9, -37.7, 215.24, 216, 0.75],
  ['copier', -48.6, -47.6, 208.6, 209.3, 1.05],
  ['cases', -46.45, -46, 209.2, 215.6, 1.75],
  ['cupboards', -50.9, -47.5, 215.5, 216, 2],
  ['trolley', -53.1, -52.2, 217, 217.6, 1],
  ['endtable', -52.6, -52, 222.4, 223.5, 0.75],
]

function furnish() {
  const solids: Solid[] = []
  const chairs: Chair[] = []
  const tables: Table[] = []
  const stacks: Stack[] = []
  const block = (x0: number, x1: number, z0: number, z1: number, top: number, from = 0) => {
    solids.push({ x0, x1, z0, z1, y0: from, y1: top })
  }

  /** A reading table with two chairs down each long side and, with `ends`, one at each end. `alongZ` turns it north to south. */
  const table = (x: number, z: number, alongZ = false, ends = true) => {
    const { long, wide } = TABLE
    const [hx, hz] = alongZ ? [wide, long] : [long, wide]
    tables.push({ x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz, alongZ })
    const [side, end] = [wide + CHAIR_OUT, long + CHAIR_OUT]
    const seat = (along: number, out: number, yaw: number) => chairs.push(alongZ ? { x: x + out, z: z + along, yaw: yaw + Math.PI / 2 } : { x: x + along, z: z + out, yaw })
    for (const along of [-0.5, 0.5]) {
      seat(along, -side, Math.PI)
      seat(along, side, 0)
    }
    if (ends) {
      seat(-end, 0, alongZ ? Math.PI / 2 : -Math.PI / 2)
      seat(end, 0, alongZ ? -Math.PI / 2 : Math.PI / 2)
    }
    const [rx, rz] = alongZ ? [side + 0.12, ends ? end + 0.12 : long] : [ends ? end + 0.12 : long, side + 0.12]
    block(x - rx, x + rx, z - rz, z + rz, TABLE_TOP)
  }

  // The reading room. The first is the photographer's; the four after it, and the two short ones, are in the same picture.
  table(-57.9, 203.68)
  table(-53.75, 213.35)
  table(-57.7, 213.75, true, false)
  table(-62.45, 213.7)
  table(-66.75, 213.7)
  table(-53.2, 207.45, true, false)
  table(-63.65, 208.9, true, false)
  table(-71.6, 213.6)
  table(-68.3, 209.9)
  // More along the barred glass, in the east side past its corner, and one by the periodicals.
  table(-53.3, 203.75)
  table(-48.7, 203.75)
  for (let i = 0; i < 5; i++) table(-41.2, 193.3 + i * 3.92)
  table(-78.2, 205, true)

  // The stacks, as photographed: one long aisle with steel racks end-on to it on both sides.
  for (let row = 0; row < RACKS.rows; row++) {
    const x = RACKS.from + row * RACKS.pitch
    for (const north of [true, false]) {
      const [z0, z1] = north ? [AISLE.z0 - RACKS.long, AISLE.z0] : [AISLE.z1, AISLE.z1 + RACKS.long]
      stacks.push({ x0: x - RACKS.deep / 2, x1: x + RACKS.deep / 2, z0, z1, row, north, flag: (north ? 0 : 1) + 2 * Math.floor(row / 3) })
      block(x - RACKS.deep / 2, x + RACKS.deep / 2, z0, z1, STACK_TOP)
    }
  }
  for (const [x, z] of [...COLUMNS, ...PILLARS]) block(x - THICK, x + THICK, z - THICK, z + THICK, STACK_ROOM)
  for (const { x0, x1 } of LEDGE) block(x0, x1, HALL.z1 - 0.35, HALL.z1, 0.51)
  for (const [, x0, x1, z0, z1, top] of FIXED) block(x0, x1, z0, z1, top)

  // Over the ways through, so that the camera does not rise into the wall.
  block(PORCH.x0, PORCH.x1, PORCH.z0, PORCH.z1, LOW, PORCH_TOP)
  for (const { x0, x1 } of DOORS) block(x0 - 0.2, x1 + 0.2, HALL.z1, STACKS.z0, LOW, DOOR_TOP)
  block(HALL.x1, DIM.x0, DARK.from, DARK.to, LOW, DARK.top)

  // The catalogue and the computers each have their own seats, last in the list.
  for (const z of TERMINALS) chairs.push({ x: -73.95, z, yaw: Math.PI / 2 })
  for (const x of SCREENS) chairs.push({ x, z: 214.6, yaw: Math.PI })
  return { solids, chairs, tables, stacks }
}

export const PLAN = furnish()

const FLOOR: Box[] = [
  HALL, CORNER, LINK, EAST, DIM, STACKS, PORCH,
  // The ways through the walls, a hand wider than they are drawn, so that shoulders do not catch.
  ...DOORS.map(({ x0, x1 }) => ({ x0: x0 - 0.12, x1: x1 + 0.12, z0: HALL.z1 - 0.2, z1: STACKS.z0 + 0.2 })),
  { x0: HALL.x1 - 0.2, x1: DIM.x0 + 0.2, z0: DARK.from, z1: DARK.to },
]

export const createRoom = (): Room => simpleRoom(FLOOR, LOW, PLAN.solids)
export const BOUNDS: Box = createRoom().bounds
/** The same room where it really stands. */
export const standingRoom = (): Room => halfTurned(createRoom(), SUM)
