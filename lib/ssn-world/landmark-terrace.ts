/**
 * The terrace the tower stands on. It is a mound, not a bowl: three flights of six steps fall away from
 * the tower, with a landing after each, down to a stone apron and a wide ring of red pavers.
 * Kept free of three.js so the seat table can use it.
 */
export const TERRACE = { top: 2.7, rise: 0.15, tread: 0.55, steps: 6, flights: [13.8, 20.2, 27.2], foot: 30.5, edge: 32, ring: 40.5 }

/** The three fans of planters, as directions from the tower. The tower's three faces look out between them. */
export const FANS = [70.6, 190.6, 310.6].map(degrees => (degrees * Math.PI) / 180)

/** Down the avenue, towards the gate road. */
export const AVENUE: [number, number] = [0.986, 0.168]
export const AVENUE_TURN = Math.atan2(AVENUE[1], AVENUE[0])
/** The paver path that leaves the ring to the north-west, towards the loop road. */
export const SIDE_PATH = FANS[1] + Math.PI / 3

/** Height of the terrace `r` metres from the tower's centre. */
export function terraceHeight(r: number) {
  const { top, rise, tread, steps, flights, foot } = TERRACE
  if (r >= foot) return 0
  let y = top
  for (const start of flights) {
    if (r <= start) return y
    y -= rise * Math.min(steps, Math.floor((r - start) / tread) + 1)
    if (r < start + steps * tread) return y
  }
  return y
}
