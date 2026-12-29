import { AVENUE, AVENUE_TURN, FANS, SIDE_PATH, TERRACE } from './landmark-terrace'
import { GARDEN, TOWER } from './places'

/** A bench or ledge people can sit on. Whoever draws it lists it here, so the crowd and the player can use it. */
export type Seat = {
  x: number
  z: number
  /** Which way a person sitting there faces, in the same sense as Player.yaw. */
  yaw: number
  /** Top of the seat above the ground, in metres. */
  height: number
  /** How many can sit side by side, about 0.6 m each, centred on x, z. */
  places: number
  where: 'tower' | 'garden' | 'lawn' | 'path' | 'library'
}

const TAU = Math.PI * 2
const facing = (dx: number, dz: number) => Math.atan2(-dx, -dz)
const BENCH = 0.46

const bench = (x: number, z: number, towards: [number, number], where: Seat['where']): Seat =>
  ({ x, z, yaw: facing(towards[0] - x, towards[1] - z), height: BENCH, places: 3, where })

const [tx, tz] = TOWER
const [gx, gz] = GARDEN
const round = (angle: number, r: number): [number, number] => [tx + Math.cos(angle) * r, tz + Math.sin(angle) * r]
const along = (t: number, side: number): [number, number] => [tx + AVENUE[0] * t - AVENUE[1] * side, tz + AVENUE[1] * t + AVENUE[0] * side]

/** Granite benches: a thick slab on two blocks. Drawn by the landmarks in one go. */
export const STONE_BENCHES: Seat[] = [
  // On the red ring between the planted beds, looking in at the tower.
  ...[1, 2, 3, 5, 6, 8, 9].map(i => bench(...round(AVENUE_TURN + (TAU * (i + 0.5)) / 11, 34.1), TOWER, 'tower')),
  // Down the avenue: three between the palms on the south side, three across from them, all facing the planted middle.
  ...[92.6, 102.3, 112].map(t => bench(...along(t, 6.7), along(t, 0), 'path')),
  ...[[95, -7.2], [112, -6.6], [128, -5.6]].map(([t, side]) => bench(...along(t, side), along(t, 0), 'path')),
  // Either side of the paver path to the loop road.
  bench(...round(SIDE_PATH - 0.068, 46), round(SIDE_PATH, 46), 'path'),
  bench(...round(SIDE_PATH + 0.07, 49.5), round(SIDE_PATH, 49.5), 'path'),
  // In the four lawns inside the pergola, looking at the fountain.
  ...[0, 1, 2, 3].map(k => bench(gx + Math.cos(Math.PI / 4 + (k * Math.PI) / 2) * 10.2, gz + Math.sin(Math.PI / 4 + (k * Math.PI) / 2) * 10.2, GARDEN, 'garden')),
  // Along the west edge of the theatre lawn, looking across it to the stage.
  ...[111, 123, 135].map(z => bench(100, z, [130, z + 8], 'lawn')),
]

/** Places on the terrace steps, in the three open flights between the planters: you sit on one step with your feet on the next. */
const steps: Seat[] = FANS.flatMap((fan, gap) => {
  const middle = fan + Math.PI / 3
  const spots = [[0, 1, -0.2], [0, 4, 0.16], [1, 0, 0.05], [1, 2, -0.14], [1, 5, 0.2], [2, 1, -0.07], [2, 3, 0.12]]
  return spots.filter((_, i) => (i + gap) % 7 !== 3).map(([flight, step, off]): Seat => {
    const r = TERRACE.flights[flight] + step * TERRACE.tread + 0.16
    const [x, z] = round(middle + off, r)
    return { x, z, yaw: facing(x - tx, z - tz), height: TERRACE.rise, places: 2 + ((flight + step) % 3), where: 'tower' }
  })
})

/** Stone benches and terrace ledges round the clock tower, the fountain and the walks. Drawn by the landmarks. */
export const STONE_SEATS: Seat[] = [...STONE_BENCHES, ...steps]
