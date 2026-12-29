import type { Ground } from './ground'
import { Kit } from './kit'
import { AVENUE_TURN } from './landmark-terrace'
import { GATE, GATE_FACING as GATE_OUT, TOWER } from './places'
import type { Seat } from './seats'
import { shopAt } from './shop-spots'
import { EXTRAS, Sketch, type Spot } from './stalls'
import type { Forest } from './trees'
import type { Point } from './types'

/**
 * Where the small things to find stand, and the plain painted shapes of them. This is all the map needs while it is
 * being laid, so it is kept apart from the rest of the fun, which can arrive later.
 */

/** The guitar waits on the paving just below the open-air theatre's front steps, facing the lawn. */
export const GUITAR: Spot = { x: 129.9, z: 141.1, yaw: -2.37 }
export const LISTENERS: Point = [127.4, 138.5]
export const KITE: Spot = { x: 108, z: 112, yaw: 0 }
const LAWN_BENCH: Spot = { x: 103.5, z: 121, yaw: -2.2 }
/** At the foot of the clock tower's steps, to the right as you arrive, facing out: a board, and a table beside it. */
const footOf = (turn: number, reach: number): Spot => ({ x: TOWER[0] + Math.cos(AVENUE_TURN + turn) * reach, z: TOWER[1] + Math.sin(AVENUE_TURN + turn) * reach, yaw: Math.PI / 2 - AVENUE_TURN - turn })
const TOWER_BOARD = footOf(-0.35, 32.4)
export const LOST = footOf(-0.43, 32.6)
/** The confession board comes later, with its back to the hedge past the steps, so it hides nothing; only its footprint is laid with the map. */
export const CONFESS = footOf(-0.72, 32.6)
const LAWN_BOARD: Spot = { x: 100.5, z: 126, yaw: -2.0 }
/** Which way the gate faces, and the spot in front of it where photos come out best. */
export const PHOTO: Point = [GATE[0] + GATE_OUT[0] * 17 - GATE_OUT[1] * -5.5, GATE[1] + GATE_OUT[1] * 17 + GATE_OUT[0] * -5.5]

const WOOD = '#6a4a2c'

/** The top edge of the green cloth on a notice board. The papers on it come later, with the shops' signs. */
export const BOARD_TOP = 1.95

function noticeboard(s: Sketch) {
  for (const u of [-0.75, 0.75]) s.post(WOOD, u, 0, 0, 0.04, 2.15)
  s.box(WOOD, 0, 0.95, 0, 1.6, 1.05, 0.05)
  s.box('#3f6b4a', 0, 1.0, 0.03, 1.5, 0.95, 0.012)
  s.box('#7a4f2c', 0, 2.05, 0.08, 1.85, 0.04, 0.42, { pitch: 0.25 })
  s.solid(0, 0, 1.6, 0.8)
}

/** A hatch in the wall beside the stationery shop: a dark opening, a shelf, and the machine that has seen every record there is. */
function xerox(s: Sketch) {
  s.box('#26231f', 0, 1.0, 0, 1.5, 1.1, 0.02)
  s.box('#5a3a22', 0, 0.94, 0.16, 1.7, 0.05, 0.36)
  s.box('#c9cfd3', -0.25, 0.99, 0.12, 0.62, 0.3, 0.26)
  s.box('#3a3d40', -0.25, 1.29, 0.12, 0.6, 0.05, 0.25)
  s.box('#8fd6a0', -0.02, 1.2, 0.255, 0.1, 0.05, 0.01)
  for (const [u, h] of [[0.28, 0.16], [0.56, 0.1]]) s.box('#f3f1e8', u, 0.99, 0.14, 0.21, h, 0.27)
}

/** Everything handed in this year: mostly umbrellas, all of them black. */
function lostAndFound(s: Sketch) {
  s.box('#8a6a45', 0, 0.7, 0, 1.5, 0.04, 0.7)
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) s.post('#5b6165', a * 0.7, 0, b * 0.3, 0.02, 0.7)
  for (let i = 0; i < 5; i++) s.bar('#23262b', [-0.64 + i * 0.07, 0.77, -0.28], [-0.5 + i * 0.07, 0.77, 0.26], 0.045)
  s.box('#2f62c8', 0.1, 0.74, -0.1, 0.22, 0.05, 0.3, { yaw: 0.2 })
  s.box('#3a3d40', 0.14, 0.74, 0.2, 0.09, 0.02, 0.16, { yaw: -0.3 })
  s.cylinder('#b9c0c5', 0.42, 0.74, -0.12, 0.09, 0.2)
  s.box('#7a4a2a', 0.5, 0.74, 0.2, 0.1, 0.03, 0.25, { yaw: 0.5 })
  s.solid(0, 0, 1.5, 0.7)
}

function bench(s: Sketch) {
  s.box('#b5b0a4', 0, 0.4, 0, 1.7, 0.08, 0.4)
  for (const u of [-0.65, 0.65]) s.box('#9c9788', u, 0, 0, 0.12, 0.4, 0.36)
  s.solid(0, 0, 1.7, 0.8)
}

export const BOARD = { half: 0.33, top: 0.76, base: -0.23 }

function carromTable(s: Sketch) {
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) s.post('#5b6165', a * 0.3, 0, b * 0.3, 0.02, BOARD.top - 0.04)
  s.box('#4a3020', 0, BOARD.top - 0.04, 0, 0.82, 0.03, 0.82)
  s.box('#e3c58f', 0, BOARD.top - 0.012, 0, 0.7, 0.01, 0.7)
  for (const [u, v, w, d] of [[0, 0.38, 0.82, 0.06], [0, -0.38, 0.82, 0.06], [0.38, 0, 0.06, 0.7], [-0.38, 0, 0.06, 0.7]]) s.box('#3a2418', u, BOARD.top - 0.012, v, w, 0.035, d)
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) s.cylinder('#17130f', a * 0.325, BOARD.top - 0.003, b * 0.325, 0.03, 0.002)
  for (const v of [BOARD.base, -BOARD.base]) s.box('#7a3a2a', 0, BOARD.top - 0.002, v, 0.46, 0.001, 0.006)
  for (const u of [BOARD.base, -BOARD.base]) s.box('#7a3a2a', u, BOARD.top - 0.002, 0, 0.006, 0.001, 0.46)
  s.cylinder('#7a3a2a', 0, BOARD.top - 0.0025, 0, 0.06, 0.001)
  s.cylinder('#e3c58f', 0, BOARD.top - 0.002, 0, 0.052, 0.001)
  for (const [u, v] of [[-0.75, -0.2], [0.72, 0.3]]) {
    s.cylinder('#2f5fa8', u, 0.42, v, 0.16, 0.035)
    s.cylinder('#2f5fa8', u, 0, v, 0.12, 0.42)
  }
  s.solid(0, 0, 0.82, 0.82)
}

function guitarStand(s: Sketch) {
  // The guitar leans back on an A-frame stand: two bouts, a neck, a head.
  const lean = { pitch: Math.PI / 2 - 0.22 }
  s.cylinder('#b8742e', 0, 0.2, 0, 0.19, 0.1, lean)
  s.cylinder('#b8742e', 0, 0.46, -0.06, 0.145, 0.1, lean)
  s.cylinder('#2a1a10', 0, 0.42, 0.005, 0.05, 0.005, lean)
  s.bar('#3a2418', [0, 0.6, -0.085], [0, 1.16, -0.21], 0.045)
  s.box('#2a1a10', 0, 1.14, -0.235, 0.07, 0.16, 0.025, { pitch: -0.22 })
  s.bar('#2b2d30', [-0.16, 0, 0.2], [0, 0.55, -0.16], 0.02)
  s.bar('#2b2d30', [0.16, 0, 0.2], [0, 0.55, -0.16], 0.02)
  s.bar('#2b2d30', [0, 0, -0.36], [0, 0.55, -0.16], 0.02)
  s.box('#23211f', 0.75, 0, -0.1, 0.5, 0.46, 0.28)
  s.box('#6b6457', 0.75, 0.06, 0.045, 0.42, 0.3, 0.01)
  s.cylinder('#5a3a22', -0.7, 0.44, 0, 0.17, 0.04)
  for (let i = 0; i < 3; i++) s.post('#5a3a22', -0.7 + Math.sin(i * 2.1) * 0.12, 0, Math.cos(i * 2.1) * 0.12, 0.018, 0.44)
  s.solid(0.2, -0.05, 1.5, 0.8)
}

function kiteStand(s: Sketch) {
  s.post(WOOD, 0, 0, 0, 0.035, 1.3)
  s.bar(WOOD, [0, 1.2, 0], [0.3, 1.32, 0], 0.03)
  s.cylinder('#d9d4c4', 0.16, 1.12, 0, 0.06, 0.12, { roll: Math.PI / 2 })
  s.solidCircle(0, 0, 0.5)
}

function umbrellaStand(s: Sketch) {
  s.cylinder('#3a3d40', 0, 0, 0, 0.2, 0.5)
  s.cylinder('#17181a', 0, 0.49, 0, 0.18, 0.012)
  for (let i = 0; i < 3; i++) {
    const [u, v] = [Math.sin(i * 2.1) * 0.08, Math.cos(i * 2.1) * 0.08]
    s.post(['#23262b', '#1f3f7a', '#5a1e1e'][i], u, 0.1, v, 0.028, 0.75, { roll: u * 1.6, pitch: v * 1.6 })
    s.post('#6a4a2c', u * 1.9, 0.84, v * 1.9, 0.012, 0.12, { roll: u * 1.6, pitch: v * 1.6 })
  }
  s.solidCircle(0, 0, 0.45)
}

const extra = ({ shop, u, v, yaw }: { shop: 'vishwas' | 'rishabs' | 'snowcube'; u: number; v: number; yaw: number }): Spot => {
  const base = shopAt(shop)
  const [cos, sin] = [Math.cos(base.yaw), Math.sin(base.yaw)]
  return { x: base.x + u * cos + v * sin, z: base.z - u * sin + v * cos, yaw: base.yaw + yaw }
}

export const BOARDS = [TOWER_BOARD, ...EXTRAS.notices.map(extra), LAWN_BOARD]
export const CARROM = extra(EXTRAS.carrom)
export const XEROX = extra(EXTRAS.xerox)
export const UMBRELLAS = extra(EXTRAS.umbrellas)
export const DOG = extra(EXTRAS.dog)
export const PUDDLE = extra(EXTRAS.puddle)
/** Our own two benches, in the same form as the stone ones the landmarks list. Sketches face the other way from a player's yaw. */
export const OWN_SEATS = [extra(EXTRAS.bench), LAWN_BENCH].map((spot): Seat => {
  const [x, z] = new Sketch(spot, null, null, null, null).point(0, 0.5)
  return { x, z, yaw: spot.yaw + Math.PI, height: 0.45, places: 2, where: 'lawn' }
})

/** Everything here that just stands there. */
export function furnish(sketch: (spot: Spot) => Sketch) {
  for (const spot of BOARDS) noticeboard(sketch(spot))
  bench(sketch(LAWN_BENCH))
  carromTable(sketch(CARROM))
  guitarStand(sketch(GUITAR))
  kiteStand(sketch(KITE))
  umbrellaStand(sketch(UMBRELLAS))
  xerox(sketch(XEROX))
  lostAndFound(sketch(LOST))
}

/** Called while the map is being laid, so these have footprints and nothing grows through them. */
export function placeFun(ground: Ground, forest: Forest, kit: Kit) {
  furnish(spot => new Sketch(spot, kit, ground, forest, null))
  ground.blockBox(CONFESS.x, CONFESS.z, 2.3, 0.6, CONFESS.yaw)
  // Two painted feet at the gate, where the photo comes out best.
  for (const side of [-0.16, 0.16]) {
    const [x, z] = [PHOTO[0] + GATE_OUT[1] * side, PHOTO[1] - GATE_OUT[0] * side]
    ground.fill([[x - 0.07, z - 0.14], [x + 0.07, z - 0.14], [x + 0.07, z + 0.14], [x - 0.07, z + 0.14]], 'yellow', 9, false)
  }
}
