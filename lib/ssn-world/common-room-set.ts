import * as THREE from 'three'
import { boardTexture, printTexture, regionOf, type Print } from './common-room-art'
import { COINS } from './common-room-carrom'
import { isWhite, kindOf, type Game } from './common-room-chess'
import { createLevels, GLOW, litMaterial, Model, type Bake, type Put } from './common-room-model'
import { MOST_PINS, type Pin } from './common-room-pins'
import type { PongTable } from './common-room-tables'
import {
  BEANBAGS, BOARD, CARROM, CARROM_SEATS, CHESS, CHESS_SEATS, COFFEE_TABLE, COOLER, DOOR, eastAt, HEIGHT, LAMP, NORTH, PONG, PONG_ENDS, RUG, SKEW, SLANT, SOFAS, SOLIDS, SOUTH,
  SPEAKER, SWITCHES, westAt,
} from './common-room-plan'
import { PANE, Panes } from './interior-window'
import type { Tier } from './stage'

/** What the common room looks like. Thirteen draws at most, all of them unlit: the light is worked out once, here. */

export type RoomSet = {
  roof: THREE.Object3D[]
  /** How bright each light is wanted, from 0 to 1; the picture follows gently. */
  dim: (lamp: number, bulbs: number, tube: number) => void
  chess: (game: Game, before: Game | null, since: number) => void
  carrom: (shown: Float64Array) => void
  pong: (table: PongTable, wallSide: 0 | 1) => void
  pins: (pins: readonly Pin[]) => void
  update: (delta: number, time: number, light: { day: number; gain: number }, still: boolean) => void
  /** Milliseconds each part of the build took. */
  dispose: () => void
}

const WOOD = '#8a5a34'
const DARK = '#4b3222'
const STEEL = '#a9b0b3'
const CREAM = '#f1e6cb'
const TEAL = '#4f8a86'
const PLASTIC = ['#f3efe6', '#b8362f']
const DOORWAY = { half: 0.55, high: 2.12 }
type Hole = { from: number; to: number; low: number; high: number }
const NORTH_WINDOWS: Hole[] = [{ from: -183.35, to: -181.65, low: 1.02, high: 2.2 }, { from: -175.6, to: -174, low: 1.02, high: 2.2 }]
const SOUTH_WINDOW: Hole = { from: -180, to: -178.3, low: 1.2, high: 2.28 }
const PENDANTS: [number, number, number][] = [[CARROM.x, 1.98, CARROM.z], [CHESS.x, 1.98, CHESS.z]]
const LAMP_TOP = 1.5
const TUBE: [number, number, number] = [-176.4, 2.86, 178.2]
const SQUARE_SIDE = 0.07
const CARROM_HALF = 0.4
const WEST_YAW = Math.atan2(1, -SLANT)
const EAST_YAW = Math.atan2(-1, SLANT)

// Light

const WINDOWS = [
  ...NORTH_WINDOWS.map(({ from, to, low, high }) => ({ x: (from + to) / 2, y: (low + high) / 2, z: NORTH, nz: 1, area: (to - from) * (high - low) })),
  { x: DOOR[0], y: 1.25, z: NORTH, nz: 1, area: 0.75 },
  { x: (SOUTH_WINDOW.from + SOUTH_WINDOW.to) / 2, y: 1.74, z: SOUTH, nz: -1, area: 1.84 },
]

/** Whether furniture stands between a point and a lamp. */
function hidden(x: number, y: number, z: number, lx: number, ly: number, lz: number) {
  const [dx, dy, dz] = [lx - x, ly - y, lz - z]
  for (const { x0, x1, y0, y1, z0, z1 } of SOLIDS) {
    // What the point itself is part of doesn't count, nor what the lamp hangs from.
    if (x > x0 - 0.06 && x < x1 + 0.06 && z > z0 - 0.06 && z < z1 + 0.06 && y > y0 - 0.06 && y < y1 + 0.12) continue
    if (lx > x0 - 0.05 && lx < x1 + 0.05 && lz > z0 - 0.05 && lz < z1 + 0.05 && ly < y1 + 0.4) continue
    let [from, to] = [0, 1]
    for (const [p, d, a, b] of [[x, dx, x0, x1], [y, dy, y0, y1], [z, dz, z0, z1]]) {
      if (Math.abs(d) < 1e-6) {
        if (p < a || p > b) from = 2
        continue
      }
      const [s, t] = [(a - p) / d, (b - p) / d]
      from = Math.max(from, Math.min(s, t))
      to = Math.min(to, Math.max(s, t))
    }
    if (from < to) return true
  }
  return false
}

/** Darkness gathers where furniture meets the floor. */
function nook(x: number, y: number, z: number) {
  if (y > 0.05) return 1
  let light = 1
  for (const { x0, x1, z0, z1, y0 } of SOLIDS) {
    if (y0 > 0.1) continue
    const away = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1))
    light = Math.min(light, 1 - 0.42 * Math.exp(-away / 0.14))
  }
  return light
}

const bakeFor = (shadows: boolean): Bake => (x, y, z, nx, ny, nz, into, at) => {
  const lamp = (lx: number, ly: number, lz: number, soft: number, reach: number) => {
    const [dx, dy, dz] = [lx - x, ly - y, lz - z]
    const far = Math.hypot(dx, dy, dz) || 1
    const facing = (dx * nx + dy * ny + dz * nz) / far
    const lit = (Math.max(0, facing) * (1 - soft) + soft) / (1 + (far / reach) ** 2)
    return shadows && lit > 0.08 && (ny > 0.5 || Math.abs(ny) < 0.05) && facing > 0 && hidden(x, y, z, lx, ly, lz) ? lit * (0.25 + soft) : lit
  }
  let day = 0.13 + 0.05 * ny
  for (const { x: wx, y: wy, z: wz, nz: out, area } of WINDOWS) {
    const [dx, dy, dz] = [wx - x, wy - y, wz - z]
    const far = Math.hypot(dx, dy, dz) || 1
    const ahead = Math.max(0, (-dz / far) * out) * 0.8 + 0.2
    day += (area * ahead * (Math.max(0, (dx * nx + dy * ny + dz * nz) / far) * 0.72 + 0.2)) / (1.6 + far * far * 0.34)
  }
  const dark = nook(x, y, z)
  into[at] = Math.min(1.25, day) * dark
  into[at + 1] = lamp(LAMP[0], LAMP_TOP - 0.12, LAMP[1], 0.22, 1.35) * dark
  into[at + 2] = (PENDANTS.reduce((sum, [px, py, pz]) => sum + (y > py ? 0.05 : lamp(px, py - 0.06, pz, 0.12, 1.15)), 0) + 0.2 + 0.06 * (y / HEIGHT)) * dark
  into[at + 3] = (lamp(TUBE[0] - 1.1, TUBE[1], TUBE[2], 0.3, 2.9) + lamp(TUBE[0] - 4.2, TUBE[1], TUBE[2], 0.3, 2.9)) * 0.6 * dark
}

// The shell

type Wall = { a: [number, number]; b: [number, number]; yaw: number; holes?: Hole[] }
function wall(model: Model, { a, b, yaw, holes = [] }: Wall, step: number) {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1])
  const [ux, uz] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long]
  const cuts = (marks: number[], end: number) => {
    const sorted = [...new Set([0, ...marks, end])].sort((p, q) => p - q)
    return sorted.flatMap((mark, i) => {
      const next = sorted[i + 1]
      if (next === undefined) return [mark]
      const pieces = Math.max(1, Math.round((next - mark) / step))
      return Array.from({ length: pieces }, (_, k) => mark + ((next - mark) * k) / pieces)
    })
  }
  const inWall = holes.map(({ from, to, low, high }) => ({ from: from - a[0], to: to - a[0], low, high }))
  const across = cuts(inWall.flatMap(({ from, to }) => [from, to]), long)
  const up = cuts([0.12, 1.02, 1.07, ...inWall.flatMap(({ low, high }) => [low, high])], HEIGHT)
  for (let i = 0; i + 1 < across.length; i++) for (let k = 0; k + 1 < up.length; k++) {
    const [s, y] = [(across[i] + across[i + 1]) / 2, (up[k] + up[k + 1]) / 2]
    if (inWall.some(({ from, to, low, high }) => s > from && s < to && y > low && y < high)) continue
    const tint = y < 0.12 ? '#5b3a2c' : y < 1.02 ? TEAL : y < 1.07 ? '#2f5f5d' : CREAM
    model.sheet(tint, across[i + 1] - across[i], up[k + 1] - up[k], [a[0] + ux * s, y, a[1] + uz * s], { turn: [0, yaw, 0] })
  }
}

function shell(model: Model, light: boolean) {
  const step = light ? 1.1 : 0.55
  const [nw, ne, se, sw] = [[westAt(NORTH), NORTH], [eastAt(NORTH), NORTH], [eastAt(SOUTH), SOUTH], [westAt(SOUTH), SOUTH]] as [number, number][]
  wall(model, { a: nw, b: ne, yaw: 0, holes: [...NORTH_WINDOWS, { from: DOOR[0] - DOORWAY.half, to: DOOR[0] + DOORWAY.half, low: 0, high: DOORWAY.high }] }, step)
  wall(model, { a: sw, b: se, yaw: Math.PI, holes: [SOUTH_WINDOW] }, step)
  wall(model, { a: nw, b: sw, yaw: WEST_YAW }, step)
  wall(model, { a: ne, b: se, yaw: EAST_YAW }, step)
  // Red oxide floor in big squares, one of them patched by someone in a hurry.
  const cell = light ? 0.55 : 0.28
  const [cols, rows] = [Math.round((eastAt(0) - westAt(0)) / cell), Math.round((SOUTH - NORTH) / cell)]
  const [wide, deep] = [(eastAt(0) - westAt(0)) / cols, (SOUTH - NORTH) / rows]
  const plane = new THREE.PlaneGeometry(cols * wide, rows * deep, cols, rows).rotateX(-Math.PI / 2)
  const spots = plane.attributes.position
  for (let i = 0; i < spots.count; i++) {
    const z = spots.getZ(i) + (NORTH + SOUTH) / 2
    spots.setXYZ(i, spots.getX(i) + (westAt(z) + eastAt(z)) / 2, 0, z)
  }
  model.put(plane, '#8a4a38')
  for (let i = 1; i < 9; i++) {
    const z = NORTH + (i / 9) * (SOUTH - NORTH)
    model.box('#6b382b', eastAt(z) - westAt(z), 0.004, 0.012, [(westAt(z) + eastAt(z)) / 2, 0.001, z])
  }
  model.box('#9d6757', 0.72, 0.004, 0.66, [-176.9, 0.002, 176.6], { turn: [0, 0.06, 0] })
  // Reveals and sills, so the windows sit in the wall instead of on it.
  for (const { from, to, low, high, z, out } of [...NORTH_WINDOWS.map(hole => ({ ...hole, z: NORTH, out: 1 })), { ...SOUTH_WINDOW, z: SOUTH, out: -1 }]) {
    const middle = (from + to) / 2
    model.box('#fbf5e6', to - from + 0.16, 0.05, 0.16, [middle, low - 0.02, z + 0.03 * out])
    for (const x of [from - 0.03, to + 0.03]) model.box('#fbf5e6', 0.06, high - low + 0.06, 0.07, [x, (low + high) / 2, z + 0.02 * out])
    model.box('#fbf5e6', to - from + 0.12, 0.06, 0.07, [middle, high + 0.03, z + 0.02 * out])
    // Curtains, tied back and faded by the sun on one side.
    for (const [x, tint] of [[from - 0.1, '#c98a3a'], [to + 0.1, '#d9a45c']] as const) {
      for (let i = 0; i < 3; i++) model.pillow(tint, 0.1, high - low + 0.34, 0.07, [x + (i - 1) * 0.07, (low + high) / 2 - 0.02, z + (0.07 + (i % 2) * 0.02) * out], {}, 0.4, 2)
    }
    model.post(DARK, 0.012, to - from + 0.55, [middle, high + 0.17, z + 0.08 * out], { turn: [0, 0, Math.PI / 2] }, 5)
  }
  for (const side of [-1, 1]) model.box(WOOD, 0.08, DOORWAY.high, 0.12, [DOOR[0] + side * (DOORWAY.half + 0.02), DOORWAY.high / 2, NORTH + 0.02])
  model.box(WOOD, DOORWAY.half * 2 + 0.16, 0.08, 0.12, [DOOR[0], DOORWAY.high + 0.03, NORTH + 0.02])
}

// The furniture

function print(model: Model, what: Print, wide: number, at: [number, number, number], yaw: number, lean = 0) {
  const [left, low, right, high] = regionOf(what)
  const tall = (wide * (high - low) * 768) / ((right - left) * 1024)
  model.sheet('#ffffff', wide, tall, at, { turn: [0, yaw, lean], region: regionOf(what) })
}
const onWest = (z: number, y: number): [number, number, number] => [westAt(z) + 0.02, y, z - 0.02 * SLANT]
const onEast = (z: number, y: number): [number, number, number] => [eastAt(z) - 0.02, y, z + 0.02 * SLANT]

function sofa(model: Model, { x, z, yaw, long, deep }: (typeof SOFAS)[number], tint: string, cuts: number) {
  model.from(x, 0, z, yaw)
  model.box(DARK, long - 0.1, 0.08, deep - 0.14, [0, 0.08, 0])
  model.pillow(tint, long, 0.22, deep, [0, 0.22, 0], {}, 0.3, cuts)
  model.pillow(tint, long, 0.56, 0.24, [0, 0.52, deep / 2 - 0.13], { turn: [0.12, 0, 0] }, 0.42, cuts)
  for (const side of [-1, 1]) model.pillow(tint, 0.2, 0.42, deep, [side * (long / 2 - 0.1), 0.4, 0], {}, 0.45, cuts)
  const seats = long > 1.9 ? 3 : 2
  const wide = (long - 0.42) / seats
  for (let i = 0; i < seats; i++) model.pillow(i === 1 ? '#c39a58' : '#b98a48', wide - 0.02, 0.16, deep - 0.26, [(i - (seats - 1) / 2) * wide, 0.36 - (i === 1 ? 0.015 : 0), -0.08], {}, 0.45, cuts)
}

function chair(model: Model, x: number, z: number, yaw: number, tint: string) {
  model.from(x, 0, z, yaw)
  model.pillow(tint, 0.44, 0.05, 0.42, [0, 0.4, 0], {}, 0.4, 2)
  for (let i = -1; i <= 1; i++) model.box(tint, 0.11, 0.4, 0.025, [i * 0.145, 0.64, 0.215], { turn: [0.14, 0, 0] })
  model.pillow(tint, 0.46, 0.08, 0.04, [0, 0.84, 0.24], {}, 0.4, 2)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) model.box(tint, 0.045, 0.4, 0.045, [sx * 0.19, 0.2, sz * 0.18], { turn: [sz * 0.06, 0, -sx * 0.06] })
}

function furniture(model: Model, light: boolean) {
  const cuts = light ? 2 : 4
  const round = light ? 8 : 14
  // The rug, which has seen things.
  const { x: rx, z: rz, wide, deep } = RUG
  const bands = ['#7a2f3a', '#d6a550', '#7a2f3a', '#2f5d6b', '#e3cfa2', '#a8483c', '#e3cfa2', '#2f5d6b', '#7a2f3a', '#d6a550', '#7a2f3a']
  bands.forEach((tint, i) => model.from().put(new THREE.PlaneGeometry(wide / bands.length, deep, 1, light ? 3 : 7), tint, [rx + ((i + 0.5) / bands.length - 0.5) * wide, 0.012, rz], { turn: [-Math.PI / 2, 0, 0] }))
  for (const side of [-1, 1]) for (let i = 0; i < (light ? 8 : 18); i++) model.box('#e3cfa2', 0.05, 0.006, 0.02, [rx + side * (wide / 2 + 0.02), 0.008, rz + ((i + 0.5) / (light ? 8 : 18) - 0.5) * deep], { turn: [0, Math.sin(i * 9) * 0.4, 0] })

  sofa(model, SOFAS[0], '#a9713a', cuts)
  model.pillow('#3f8f8a', 0.4, 0.36, 0.13, [0.7, 0.58, 0.12], { turn: [0.3, 0.2, 0.12] }, 0.48, cuts)
  model.pillow('#d9563f', 0.38, 0.34, 0.12, [-0.74, 0.57, 0.12], { turn: [0.28, -0.25, -0.1] }, 0.48, cuts)
  sofa(model, SOFAS[1], '#5e6f4a', cuts)
  model.pillow('#e3b94f', 0.36, 0.34, 0.12, [0.56, 0.57, 0.1], { turn: [0.3, 0.1, -0.12] }, 0.48, cuts)
  // The towel that reserves the end seat. Nobody knows whose.
  model.pillow('#e9e3f2', 0.26, 0.03, 0.5, [-0.72, 0.625, 0], {}, 0.45, 2)
  for (const { x, z, r, colour } of BEANBAGS) {
    model.from(x, 0, z, x).turned(colour, [[r * 0.75, 0], [r * 1.02, 0.1], [r, 0.24], [r * 0.82, 0.38], [r * 0.5, 0.43], [r * 0.22, 0.36], [0, 0.34]], light ? 9 : 16, [0, 0, 0])
    model.pillow(colour, r * 1.5, 0.36, 0.3, [0, 0.44, r * 0.62], { turn: [0.3, 0, 0] }, 0.48, cuts)
  }

  // Tea glasses, a newspaper, and the plate a samosa used to be on.
  const table = COFFEE_TABLE
  model.from(table.x, 0, table.z, 0.08)
  model.box(WOOD, table.wide, 0.045, table.deep, [0, table.top - 0.02, 0])
  model.box(DARK, table.wide - 0.12, 0.02, table.deep - 0.1, [0, 0.14, 0])
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) model.box(DARK, 0.05, table.top - 0.04, 0.05, [sx * (table.wide / 2 - 0.06), (table.top - 0.04) / 2, sz * (table.deep / 2 - 0.06)])
  model.sheet('#ffffff', 0.36, 0.26, [-0.2, table.top + 0.006, 0.05], { turn: [-Math.PI / 2, 0, 0.25], region: regionOf('paper') })
  for (const [x, z, full] of [[0.18, -0.12, 0.05], [0.27, 0.02, 0.02], [0.05, -0.16, 0.035]]) {
    model.turned('#cfe0dd', [[0.026, 0], [0.033, 0.085], [0.029, 0.085]], 8, [x, table.top, z])
    model.post('#a5622c', 0.0285, full, [x, table.top + full / 2 + 0.003, z], {}, 8)
  }
  model.turned('#d5d9d9', [[0, 0.004], [0.08, 0.004], [0.1, 0.018]], 12, [0.3, table.top, 0.15])
  model.box('#c98a3a', 0.02, 0.008, 0.014, [0.29, table.top + 0.01, 0.16])

  // The chess table.
  model.from(CHESS.x, 0, CHESS.z)
  model.box(WOOD, CHESS.half * 2, 0.04, CHESS.half * 2, [0, CHESS.top - 0.022, 0])
  model.turned(DARK, [[0.24, 0], [0.24, 0.03], [0.05, 0.07], [0.045, 0.6], [0.13, CHESS.top - 0.05]], round, [0, 0, 0])
  // Files run south to north, so that white has a light square on the right.
  const squares = (SQUARE_SIDE * 8 * 256) / 232
  model.sheet('#ffffff', squares, squares, [0, CHESS.top + 0.002, 0], { turn: [-Math.PI / 2, 0, Math.PI / 2], region: regionOf('chess') })
  CHESS_SEATS.forEach(({ x, z, yaw }, i) => chair(model, x, z, yaw, PLASTIC[i]))

  // Carrom, on a stand kept level by first year engineering drawing.
  model.from(CARROM.x, 0, CARROM.z)
  model.box('#c9935a', CARROM.half * 2, 0.03, CARROM.half * 2, [0, CARROM.top - 0.018, 0])
  model.sheet('#ffffff', CARROM_HALF * 2, CARROM_HALF * 2, [0, CARROM.top, 0], { turn: [-Math.PI / 2, 0, 0], region: regionOf('carrom') })
  for (const side of [-1, 1]) {
    const edge = CARROM_HALF + 0.03
    model.box('#5a3218', 0.06, 0.06, CARROM.half * 2, [side * edge, CARROM.top + 0.005, 0])
    model.box('#5a3218', CARROM.half * 2 - 0.12, 0.06, 0.06, [0, CARROM.top + 0.005, side * edge])
    model.box(DARK, 0.9, 0.05, 0.05, [0, CARROM.top / 2, 0], { turn: [0, 0, side * 0.68] })
    for (const z of [-0.3, 0.3]) model.box(DARK, 0.05, side * z > 0 && side > 0 ? 0.62 : 0.68, 0.05, [side * 0.33, side * z > 0 && side > 0 ? 0.37 : 0.34, z])
  }
  model.box('#2c5fa8', 0.26, 0.055, 0.19, [0.33, 0.03, 0.3], { turn: [0, 0.3, 0] })
  model.box('#f3efe0', 0.245, 0.035, 0.18, [0.336, 0.03, 0.303], { turn: [0, 0.3, 0] })
  for (const { x, z } of CARROM_SEATS) {
    model.from(x, 0, z, x + z)
    model.turned('#c7a06a', [[0, 0.37], [0.17, 0.37], [0.18, 0.4], [0.17, 0.425], [0, 0.425]], round, [0, 0, 0])
    for (let i = 0; i < 3; i++) model.post(DARK, 0.018, 0.4, [Math.cos(i * 2.094) * 0.13, 0.19, Math.sin(i * 2.094) * 0.13], { turn: [Math.sin(i * 2.094) * 0.12, 0, -Math.cos(i * 2.094) * 0.12] }, 5)
  }
  // A tin of powder on the floor, within reach and slightly spilt.
  model.from(CARROM.x + 0.62, 0, CARROM.z + 0.5)
  model.post('#e8eef0', 0.035, 0.15, [0, 0.075, 0], {}, 8)
  model.post('#d0506a', 0.026, 0.03, [0, 0.165, 0], {}, 8)
  model.put(new THREE.CircleGeometry(0.09, 9), '#dcd2c8', [0.09, 0.005, 0.03], { turn: [-Math.PI / 2, 0, 0], scale: [1.4, 1, 1] })

  // The legs of the tennis table. The tops fold, so they are with the things that move.
  model.from(PONG.x, 0, PONG.z)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) model.box('#3b4247', 0.045, PONG.top - 0.03, 0.045, [sx * 0.5, (PONG.top - 0.03) / 2, sz * 0.42])
  model.box('#3b4247', 1.05, 0.045, 0.9, [0, PONG.top - 0.06, 0])
  // The net, held up on one side by a clamp and on the other by two volumes of a journal.
  model.box('#e9ede8', PONG.wide * 2 + 0.16, 0.012, 0.012, [0, PONG.top + PONG.net, 0])
  for (let i = 0; i < (light ? 12 : 26); i++) model.box('#d6dcd6', 0.006, PONG.net, 0.004, [((i + 0.5) / (light ? 12 : 26) - 0.5) * (PONG.wide * 2 + 0.12), PONG.top + PONG.net / 2, 0])
  model.box('#d6dcd6', PONG.wide * 2 + 0.12, 0.005, 0.004, [0, PONG.top + PONG.net * 0.5, 0])
  for (const [y, tint] of [[0.025, '#7a2f3a'], [0.07, '#2f5a43']] as const) model.box(tint, 0.1, 0.044, 0.15, [PONG.wide + 0.08, PONG.top + y, 0])
  model.box('#3b4247', 0.05, 0.16, 0.05, [-PONG.wide - 0.07, PONG.top + 0.05, 0])

  // The cooler, with a steel tumbler on a chain so that nobody studies it at home.
  model.from(COOLER[0], 0, COOLER[1])
  model.box(STEEL, 0.36, 1.26, 0.36, [0, 0.65, 0])
  model.box('#d7dcde', 0.37, 0.05, 0.37, [0, 1.285, 0])
  model.box('#2c5fa8', 0.24, 0.1, 0.01, [0, 1.12, 0.183])
  model.box('#3a4043', 0.26, 0.02, 0.13, [0, 0.72, 0.22])
  for (const [x, tint] of [[-0.07, '#2c5fa8'], [0.07, '#b8362f']] as const) {
    model.post(STEEL, 0.013, 0.09, [x, 0.92, 0.215], { turn: [Math.PI / 2, 0, 0] }, 6)
    model.post(tint, 0.018, 0.03, [x, 0.945, 0.25], {}, 6)
  }
  for (let i = 0; i < 9; i++) model.box('#7d8588', 0.008, 0.02, 0.008, [0.19 + Math.sin(i * 0.35) * 0.03, 0.98 - i * 0.026, 0.12 + i * 0.008], { turn: [0, i, 0] })
  model.turned('#ccd2d4', [[0.024, 0], [0.032, 0.085]], 10, [0.08, 0.73, 0.23])

  // The speaker on its stool, on a doily knitted by someone's grandmother.
  model.from(SPEAKER[0], 0, SPEAKER[1])
  model.box(WOOD, 0.66, 0.035, 0.38, [0, 0.72, 0])
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) model.box(DARK, 0.04, 0.7, 0.04, [sx * 0.28, 0.35, sz * 0.14])
  model.put(new THREE.CircleGeometry(0.17, light ? 9 : 18), '#f6f0e4', [0, 0.742, 0], { turn: [-Math.PI / 2, 0, 0], scale: [1.4, 1, 1] })
  model.pillow('#22262b', 0.36, 0.2, 0.15, [0, 0.845, 0], {}, 0.25, cuts)
  for (const side of [-1, 1]) model.put(new THREE.CircleGeometry(0.07, 14), '#50585f', [side * 0.085, 0.845, 0.0765]).put(new THREE.CircleGeometry(0.03, 10), '#e9b949', [side * 0.085, 0.845, 0.078])
  model.pillow('#d9563f', 0.09, 0.14, 0.09, [0.26, 0.81, 0.02], {}, 0.4, 2)
  for (let i = 0; i < 4; i++) model.box('#4d8a4a', 0.012, 0.2, 0.05, [0.26, 0.95, 0.02], { turn: [Math.sin(i * 2) * 0.45, i * 1.1, Math.cos(i * 2) * 0.45] })

  // Shoes, outside being too far.
  model.from(-181.35, 0, 174.98)
  for (const y of [0.09, 0.32]) model.box(WOOD, 0.92, 0.025, 0.32, [0, y, 0])
  for (const side of [-1, 1]) model.box(WOOD, 0.03, 0.42, 0.32, [side * 0.45, 0.21, 0])
  const shoes = ['#d9d6cd', '#2a2623', '#b8362f', '#5b4533', '#33507e', '#e3b94f']
  shoes.forEach((tint, i) => {
    const [x, y] = [-0.3 + (i % 3) * 0.3, i < 3 ? 0.145 : 0.375]
    for (const side of [-1, 1]) if (!(i === 4 && side > 0)) model.pillow(tint, 0.075, 0.075, 0.22, [x + side * 0.05, y, 0.02], { turn: [0, side * 0.08 * Math.sin(i * 3), 0] }, 0.45, 2)
  })
  model.from()
  for (const [x, z, yaw, tint] of [[-179.75, 175.12, 0.5, '#2f7f86'], [-179.62, 175.2, 0.9, '#2f7f86'], [-178.28, 175.05, -0.3, '#c8553d']] as const) model.pillow(tint, 0.085, 0.03, 0.24, [x, 0.018, z], { turn: [0, yaw, 0] }, 0.45, 2)

  // Switches: six for four lights, all labelled wrongly.
  model.from(SWITCHES[0], 0, NORTH)
  model.box('#3b2c22', 0.34, 0.2, 0.03, [0, 1.36, 0.015])
  for (let i = 0; i < 6; i++) model.box(i === 4 ? '#c9b98f' : '#f6f2e6', 0.036, 0.055, 0.02, [-0.125 + i * 0.05, 1.37, 0.032], { turn: [i % 2 ? 0.25 : -0.25, 0, 0] })

  // Floor lamp.
  model.from(LAMP[0], 0, LAMP[1])
  model.turned(DARK, [[0.15, 0], [0.15, 0.025], [0.02, 0.045]], round, [0, 0, 0])
  model.post(DARK, 0.013, LAMP_TOP - 0.1, [0, (LAMP_TOP - 0.1) / 2, 0], {}, 6)
  model.put(new THREE.CylinderGeometry(0.13, 0.21, 0.28, light ? 9 : 18, 1, true), '#e8a75a', [0, LAMP_TOP, 0], { glow: GLOW.lamp })

  // A guitar with two strings, and one bat for a team of eleven.
  model.from(-177.86, 0, SOUTH - 0.16, 0.35)
  model.pillow('#b86f33', 0.36, 0.34, 0.09, [0, 0.2, 0], { turn: [0.16, 0, 0] }, 0.5, cuts).pillow('#b86f33', 0.27, 0.26, 0.085, [0, 0.46, 0.045], { turn: [0.16, 0, 0] }, 0.5, cuts)
  model.put(new THREE.CircleGeometry(0.045, 12), '#2a1a10', [0, 0.41, -0.022], { turn: [0.16, Math.PI, 0] }).box(DARK, 0.05, 0.52, 0.025, [0, 0.8, 0.08], { turn: [0.16, 0, 0] })
  model.box(DARK, 0.075, 0.14, 0.02, [0, 1.12, 0.135], { turn: [0.16, 0, 0] })
  model.from(-171.35, 0, SOUTH - 0.16, 0).box('#d9b880', 0.1, 0.56, 0.05, [0, 0.29, 0], { turn: [0.14, 0, 0] }).post('#b8362f', 0.016, 0.3, [0, 0.7, 0.06], { turn: [0.14, 0, 0] }, 6)
  // A money plant that has given up on money and gone for the ceiling.
  model.from(eastAt(175.15) - 0.28, 0, 175.15).turned('#b5633c', [[0.11, 0], [0.16, 0.26], [0.175, 0.26], [0.175, 0.3], [0.14, 0.3], [0, 0.27]], round, [0, 0, 0])
  for (let i = 0; i < (light ? 9 : 22); i++) {
    const [angle, up] = [i * 2.4, i / (light ? 9 : 22)]
    model.sheet(i % 3 ? '#4d8a4a' : '#77a858', 0.17, 0.2, [Math.cos(angle) * (0.2 - up * 0.07), 0.4 + up * 1.1, Math.sin(angle) * (0.2 - up * 0.07)], { turn: [-0.7, Math.PI / 2 - angle, 0.4 * Math.sin(i)] })
  }

  // Things on the walls. The clock stopped at half past four, in sympathy with the buses.
  model.from()
  print(model, 'rules', 0.46, [-180.75, 1.62, NORTH + 0.02], 0, 0.02)
  print(model, 'silence', 0.5, [-178.02, 1.78, NORTH + 0.02], 0, -0.03)
  print(model, 'corners', 0.56, [-176.55, 1.62, NORTH + 0.02], 0)
  print(model, 'timetable', 0.62, onWest(177.62, 1.66), WEST_YAW, -0.015)
  print(model, 'cinema', 0.62, onWest(179.2, 1.72), WEST_YAW)
  print(model, 'powder', 0.42, onEast(176.4, 1.66), EAST_YAW, 0.03)
  print(model, 'tube', 0.3, onEast(178.6, 1.55), EAST_YAW, -0.05)
  model.put(new THREE.CircleGeometry(0.17, light ? 14 : 24), '#ffffff', [-179.15, 2.66, SOUTH - 0.03], { turn: [0, Math.PI, 0], region: regionOf('clock') })
  const { x, wide: across, low, high } = BOARD
  for (const y of [low - 0.03, high + 0.03]) model.box(WOOD, across + 0.12, 0.06, 0.05, [x, y, SOUTH - 0.025])
  for (const side of [-1, 1]) model.box(WOOD, 0.06, high - low, 0.05, [x + side * (across / 2 + 0.03), (low + high) / 2, SOUTH - 0.025])
}

function ceiling(model: Model, light: boolean) {
  const strips = light ? 14 : 30
  const deep = SOUTH - NORTH
  for (let i = 0; i < strips; i++) {
    const [z, step] = [NORTH + ((i + 0.5) / strips) * deep, deep / strips]
    const [west, east] = [westAt(z), eastAt(z)]
    model.from().put(new THREE.PlaneGeometry(east - west + SLANT * step, step, light ? 4 : 10, 1), i % 2 ? '#d8d3c4' : '#c6c1b2', [(west + east) / 2, HEIGHT, z], { turn: [Math.PI / 2, 0, 0] })
  }
  for (const z of [NORTH + deep * 0.3, NORTH + deep * 0.72]) model.box('#5d6a6e', eastAt(z) - westAt(z), 0.14, 0.1, [(westAt(z) + eastAt(z)) / 2, HEIGHT - 0.07, z])
  for (const [x, y, z] of PENDANTS) {
    model.from(x, y, z).post(DARK, 0.006, HEIGHT - y - 0.1, [0, (HEIGHT - y) / 2 + 0.06, 0], {}, 4)
    model.put(new THREE.CylinderGeometry(0.04, 0.2, 0.15, light ? 9 : 18, 1, true), '#2f5d6b', [0, 0.03, 0])
    model.put(new THREE.CylinderGeometry(0.036, 0.19, 0.145, light ? 9 : 18, 1, true).scale(-1, 1, 1), '#f3dba4', [0, 0.026, 0], { glow: GLOW.bulbs })
    model.put(new THREE.SphereGeometry(0.045, 8, 6), '#ffe9bd', [0, -0.03, 0], { glow: GLOW.bulbs })
  }
  model.from(...TUBE).box('#d9dcd8', 1.3, 0.05, 0.07, [0, 0.05, 0]).post('#f2f8ff', 0.017, 1.2, [0, 0.005, 0], { turn: [0, 0, Math.PI / 2], glow: GLOW.tube }, 7)
  model.from(TUBE[0] - 3.1, TUBE[1], TUBE[2]).box('#d9dcd8', 1.3, 0.05, 0.07, [0, 0.05, 0]).post('#f2f8ff', 0.017, 1.2, [0, 0.005, 0], { turn: [0, 0, Math.PI / 2], glow: GLOW.tube }, 7)
  // Festival lights, put up for a festival nobody can name and never taken down.
  model.from()
  for (const [x, y, z] of bulbs(light)) model.put(new THREE.OctahedronGeometry(0.032, light ? 0 : 1), ['#ffd98f', '#ffb27a', '#fff0c4'][Math.abs(Math.round(x * 7 + z)) % 3], [x, y, z], { glow: GLOW.bulbs })
}

/** A wire looped from corner to corner. */
function bulbs(light: boolean): [number, number, number][] {
  const corners: [number, number][] = [[westAt(NORTH) + 0.3, NORTH + 0.15], [westAt(SOUTH) + 0.3, SOUTH - 0.15], [eastAt(SOUTH) - 0.3, SOUTH - 0.15]]
  const each = light ? 9 : 15
  return corners.slice(1).flatMap((to, i) => Array.from({ length: each }, (_, k): [number, number, number] => {
    const t = (k + 0.5) / each
    const from = corners[i]
    return [from[0] + (to[0] - from[0]) * t, HEIGHT - 0.24 - Math.abs(Math.sin(t * Math.PI * 3)) * 0.16, from[1] + (to[1] - from[1]) * t]
  }))
}

// Whatever moves

const PART = { still: 0, half: 1, ball: 3, bat: 4, fan: 6, dog: 7, tail: 8 } as const
export const DOG = { x: -178.75, z: 178.75 }
const FAN = [-179.4, 2.62, 178.1] as const

function movers(model: Model, light: boolean) {
  const cuts = light ? 2 : 4
  // Each half of the table is drawn lying flat with its hinge at the net, reaching along +z.
  for (const part of [PART.half, PART.half + 1]) {
    model.from().box('#1f6a5a', PONG.wide * 2, 0.03, PONG.long - 0.01, [0, -0.015, PONG.long / 2], { part })
    for (const side of [-1, 0, 1]) model.box('#eef3ea', side ? 0.018 : 0.008, 0.003, PONG.long - 0.01, [side * (PONG.wide - 0.012), 0.001, PONG.long / 2], { part })
    model.box('#eef3ea', PONG.wide * 2, 0.003, 0.018, [0, 0.001, PONG.long - 0.015], { part })
  }
  model.put(new THREE.SphereGeometry(0.02, 8, 6), '#ffb340', [0, 0, 0], { part: PART.ball, glow: 0 })
  ;['#b8362f', '#2b2f33'].forEach((tint, i) => {
    model.put(new THREE.CylinderGeometry(0.08, 0.08, 0.014, light ? 9 : 16), tint, [0, 0.05, 0], { turn: [Math.PI / 2, 0, 0], part: PART.bat + i })
    model.box('#c99b62', 0.026, 0.1, 0.02, [0, -0.07, 0], { part: PART.bat + i })
  })
  model.post('#e9e4d6', 0.07, 0.12, [0, 0, 0], { part: PART.fan }, 10)
  for (let i = 0; i < 3; i++) model.box('#e9e4d6', 0.62, 0.008, 0.13, [Math.cos(i * 2.094) * 0.38, -0.02, -Math.sin(i * 2.094) * 0.38], { turn: [0, i * 2.094, 0], part: PART.fan })
  model.box(DARK, 0.03, 0.4, 0.03, [0, 0.2, 0], { part: PART.fan })
  // The dog. Not enrolled, full attendance.
  const fur = '#c08a4f'
  const part = PART.dog
  model.pillow(fur, 0.5, 0.2, 0.34, [0, 0.1, 0], { part }, 0.5, cuts).pillow(fur, 0.24, 0.18, 0.26, [-0.2, 0.1, 0.09], { part, turn: [0, 0.4, 0] }, 0.5, cuts)
  model.pillow('#e9d8bb', 0.22, 0.09, 0.12, [0.1, 0.05, 0.19], { part, turn: [0, 0.15, 0] }, 0.5, cuts)
  model.pillow(fur, 0.17, 0.13, 0.15, [0.27, 0.09, 0.15], { part, turn: [0, 0.7, 0] }, 0.48, cuts).pillow('#e9d8bb', 0.08, 0.06, 0.11, [0.21, 0.06, 0.23], { part, turn: [0, 0.7, 0] }, 0.48, 2)
  model.box('#2a1d15', 0.03, 0.02, 0.02, [0.17, 0.075, 0.275], { part, turn: [0, 0.7, 0] })
  for (const [x, z] of [[0.33, 0.08], [0.25, 0.07]]) model.pillow('#8d5f33', 0.05, 0.1, 0.06, [x, 0.14, z], { part, turn: [0.5, 0.4, 0.5] }, 0.45, 2)
  model.pillow('#8d5f33', 0.3, 0.05, 0.05, [-0.12, 0.03, 0], { part: PART.tail }, 0.48, 2)
}

// Chess pieces

const PROFILES: Record<number, [number, number][]> = {
  1: [[0.018, 0], [0.018, 0.006], [0.009, 0.012], [0.007, 0.026], [0.012, 0.03], [0.012, 0.04], [0, 0.047]],
  2: [[0.021, 0], [0.021, 0.008], [0.013, 0.014], [0.012, 0.022], [0, 0.024]],
  3: [[0.021, 0], [0.021, 0.008], [0.01, 0.015], [0.008, 0.04], [0.013, 0.048], [0.009, 0.062], [0, 0.072]],
  4: [[0.022, 0], [0.022, 0.008], [0.013, 0.015], [0.012, 0.038], [0.018, 0.042], [0.018, 0.054], [0.012, 0.054], [0, 0.048]],
  5: [[0.023, 0], [0.023, 0.008], [0.011, 0.016], [0.009, 0.05], [0.017, 0.07], [0.01, 0.07], [0.006, 0.078], [0, 0.082]],
  6: [[0.024, 0], [0.024, 0.008], [0.012, 0.016], [0.01, 0.054], [0.018, 0.072], [0.012, 0.077], [0, 0.08]],
}
type Shape = { position: Float32Array; shade: Float32Array; count: number }

function pieces(light: boolean) {
  return [1, 2, 3, 4, 5, 6].map((kind): Shape => {
    const parts: THREE.BufferGeometry[] = [new THREE.LatheGeometry(PROFILES[kind].map(([r, y]) => new THREE.Vector2(r, y)), light ? 6 : 10)]
    // The knight looks ahead, along -z, like everyone else here.
    if (kind === 2) parts.push(new THREE.BoxGeometry(0.018, 0.034, 0.02).rotateX(-0.25).translate(0, 0.038, 0), new THREE.BoxGeometry(0.015, 0.016, 0.03).rotateX(0.35).translate(0, 0.05, -0.012))
    if (kind === 6) parts.push(new THREE.BoxGeometry(0.005, 0.018, 0.005).translate(0, 0.088, 0), new THREE.BoxGeometry(0.014, 0.005, 0.005).translate(0, 0.09, 0))
    const [position, shade]: number[][] = [[], []]
    for (const part of parts) {
      const flat = part.index ? part.toNonIndexed() : part
      const { position: p, normal: n } = flat.attributes
      for (let i = 0; i < p.count; i++) {
        position.push(p.getX(i), p.getY(i), p.getZ(i))
        shade.push(0.62 + 0.26 * n.getY(i) + 0.14 * n.getX(i))
      }
      part.dispose()
      flat.dispose()
    }
    return { position: new Float32Array(position), shade: new Float32Array(shade), count: position.length / 3 }
  })
}
const FULL = [0, 8, 2, 2, 2, 1, 1]
/** Where a square is, in metres from the middle of the board. */
const squareAt = (square: number): [number, number] => [((square >> 3) - 3.5) * SQUARE_SIDE, -((square % 8) - 3.5) * SQUARE_SIDE]

export function* buildSet(group: THREE.Group, tier: Tier, glass: THREE.Material): Generator<unknown, RoomSet> {
  const light = tier === 'low'
  const levels = createLevels()
  const bake = bakeFor(true)
  const constantly = (x: number, y: number, z: number): Bake => {
    const one = new Float32Array(4)
    bake(x, y, z, 0, 1, 0, one, 0)
    // Shaded by which way each face points, as if the light came from above.
    return (_x, _y, _z, nx, ny, _nz, into, at) => {
      for (let k = 0; k < 4; k++) into[at + k] = one[k] * (0.72 + 0.28 * ny + 0.08 * nx)
    }
  }
  const prints = printTexture(light)
  const printed = litMaterial(levels, prints)
  yield

  const walls = new Model()
  shell(walls, light)
  yield
  furniture(walls, light)
  yield
  const scenery = new THREE.Mesh(yield* walls.slowly(bake), printed)
  scenery.frustumCulled = false
  group.add(scenery)
  yield

  const above = new Model()
  ceiling(above, light)
  const plain = litMaterial(levels, null)
  const roof = new THREE.Mesh(yield* above.slowly(bakeFor(false)), plain)
  roof.frustumCulled = false
  group.add(roof)
  yield

  const panes = new Panes()
  for (const { from, to, low, high } of NORTH_WINDOWS) panes.add([from, low, NORTH - 0.03], to - from, [1, 0], high - low, PANE.window, 3, 2)
  panes.add([SOUTH_WINDOW.from, SOUTH_WINDOW.low, SOUTH + 0.03], SOUTH_WINDOW.to - SOUTH_WINDOW.from, [1, 0], SOUTH_WINDOW.high - SOUTH_WINDOW.low, PANE.window, 3, 2)
  panes.add([DOOR[0] - DOORWAY.half, 0.02, NORTH - 0.03], DOORWAY.half * 2, [1, 0], DOORWAY.high, PANE.door, 1, 1)
  group.add(panes.mesh(glass))

  const cork = boardTexture(light)
  const face = new Model().sheet('#ffffff', BOARD.wide, BOARD.high - BOARD.low, [BOARD.x, (BOARD.low + BOARD.high) / 2, SOUTH - 0.03], { turn: [0, Math.PI, 0], region: [0, 0, 1, 1] })
  group.add(new THREE.Mesh(face.geometry(bake), litMaterial(levels, cork.texture)))
  yield

  const moving = new Model()
  movers(moving, light)
  const parts = levels.uParts.value
  const pongLight = constantly(PONG.x, PONG.top + 0.1, PONG.z)
  const rugLight = constantly(DOG.x, 0.1, DOG.z)
  const geometry = moving.geometry(pongLight)
  // The dog lies by the lamp, not at the tennis table.
  const part = geometry.getAttribute('aPart')
  const baked = geometry.getAttribute('aBake').array as Float32Array
  const spare = new Float32Array(4)
  rugLight(0, 0, 0, 0, 1, 0, spare, 0)
  const table = new Float32Array(4)
  pongLight(0, 0, 0, 0, 1, 0, table, 0)
  for (let i = 0; i < part.count; i++) if (part.getX(i) >= PART.fan) for (let k = 0; k < 4; k++) baked[i * 4 + k] *= spare[k] / Math.max(0.05, table[k])
  const movable = new THREE.Mesh(geometry, litMaterial(levels, null, true))
  movable.frustumCulled = false
  group.add(movable)
  yield

  const shapes = pieces(light)
  const most = FULL.reduce((sum, count, kind) => sum + (kind ? count * 2 * shapes[kind - 1].count : 0), 0) + shapes[4].count * 8
  const army = new THREE.BufferGeometry()
  const armySpots = new THREE.BufferAttribute(new Float32Array(most * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const armyTints = new THREE.BufferAttribute(new Float32Array(most * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const boardLight = new Float32Array(4)
  bake(CHESS.x, CHESS.top + 0.05, CHESS.z, 0, 1, 0, boardLight, 0)
  const armyBake = new Float32Array(most * 4)
  for (let i = 0; i < armyBake.length; i++) armyBake[i] = boardLight[i % 4]
  army.setAttribute('position', armySpots)
  army.setAttribute('color', armyTints)
  army.setAttribute('aBake', new THREE.BufferAttribute(armyBake, 4))
  army.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(most), 1))
  army.setDrawRange(0, 0)
  const pieceMesh = new THREE.Mesh(army, plain)
  pieceMesh.position.set(CHESS.x, CHESS.top + 0.003, CHESS.z)
  pieceMesh.frustumCulled = false
  group.add(pieceMesh)
  const [ivory, ebony] = [new THREE.Color('#f7e8c6'), new THREE.Color('#5a3b2c')]
  let filled = 0
  const stand = (kind: number, white: boolean, x: number, y: number, z: number) => {
    const { position, shade, count } = shapes[kind - 1]
    if (filled + count > most) return
    const [p, c] = [armySpots.array, armyTints.array]
    const tint = white ? ivory : ebony
    // White faces west and black faces east.
    const way = white ? 1 : -1
    for (let i = 0; i < count; i++) {
      const o = (filled + i) * 3
      p[o] = x + position[i * 3 + 2] * way
      p[o + 1] = y + position[i * 3 + 1]
      p[o + 2] = z - position[i * 3] * way
      const k = shade[i]
      c[o] = tint.r * k
      c[o + 1] = tint.g * k
      c[o + 2] = tint.b * k
    }
    filled += count
  }

  const disc = new Model().put(new THREE.CylinderGeometry(1, 1, 1, light ? 9 : 16), '#ffffff')
  const coinMaterial = litMaterial(levels, null)
  const coins = new THREE.InstancedMesh(disc.geometry(constantly(CARROM.x, CARROM.top + 0.05, CARROM.z)), coinMaterial, COINS + 1)
  const coinTint = new THREE.Color()
  for (let i = 0; i <= COINS; i++) coins.setColorAt(i, coinTint.set(i === 0 ? '#d2334a' : i < 10 ? '#f3e2b8' : i < COINS ? '#3a2d27' : '#cfe3f2'))
  coins.frustumCulled = false
  group.add(coins)
  yield

  let halo: THREE.Points | null = null
  if (tier === 'high') {
    const spots = [...bulbs(false), ...PENDANTS.map(([x, y, z]) => [x, y - 0.06, z])].flat()
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3))
    const disc = document.createElement('canvas')
    disc.width = disc.height = 32
    const c = disc.getContext('2d')
    if (c) {
      const glow = c.createRadialGradient(16, 16, 0, 16, 16, 16)
      glow.addColorStop(0, 'rgba(255,205,130,.75)')
      glow.addColorStop(0.35, 'rgba(255,170,90,.2)')
      glow.addColorStop(1, 'rgba(255,150,70,0)')
      c.fillStyle = glow
      c.fillRect(0, 0, 32, 32)
    }
    halo = new THREE.Points(geometry, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(disc), size: 0.42, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))
    group.add(halo)
  }

  const want = { lamp: 1, bulbs: 1, tube: 1 }
  const matrix = new THREE.Matrix4()
  const [at, turn, scale, angles] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Euler()]
  const pose = (index: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
    void parts[index].compose(at.set(x, y, z), turn.setFromEuler(angles.set(rx, ry, rz)), scale.set(sx, sy, sz))
  const folds = [0, 0]
  let folding = 1
  let shownGame: Game | null = null
  let settled = false
  let blades = 0
  let pinned: readonly Pin[] | null = null
  pose(PART.tail, DOG.x - 0.2, 0, DOG.z + 0.2)

  return {
    roof: [roof, ...(halo ? [halo] : [])],
    dim(lamp, bulbs, tube) {
      want.lamp = lamp
      want.bulbs = bulbs
      want.tube = tube
    },
    chess(game, before, since) {
      const slide = before && game.last ? Math.min(1, since / 0.38) : 1
      if (shownGame === game && settled) return
      shownGame = game
      settled = slide === 1
      filled = 0
      const { board } = game.position
      const missing = [FULL, FULL].map(row => [...row])
      const eased = slide * slide * (3 - 2 * slide)
      for (let i = 0; i < 64; i++) {
        const piece = board[i]
        if (!piece) continue
        const kind = kindOf(piece)
        const white = isWhite(piece)
        missing[white ? 0 : 1][kind]--
        let [x, z] = squareAt(i)
        let y = 0
        if (slide < 1 && game.last?.to === i) {
          const [fx, fz] = squareAt(game.last.from)
          x = fx + (x - fx) * eased
          z = fz + (z - fz) * eased
          y = Math.sin(slide * Math.PI) * 0.055
        }
        stand(kind, white, x, y, z)
      }
      // Whatever has been taken waits beside the board.
      missing.forEach((row, colour) => {
        let n = 0
        row.forEach((count, kind) => {
          for (let k = 0; k < count; k++, n++) stand(kind, colour === 0, (colour ? 1 : -1) * (0.27 - (n % 8) * 0.036), 0, (colour ? 1 : -1) * (0.332 - Math.floor(n / 8) * 0.03) * 1)
        })
      })
      army.setDrawRange(0, filled)
      armySpots.needsUpdate = armyTints.needsUpdate = true
    },
    carrom(shown) {
      for (let i = 0; i <= COINS; i++) {
        const [x, y] = [shown[i * 2], shown[i * 2 + 1]]
        const gone = Math.abs(x) > 1.5
        const wide = gone ? 0 : (i === COINS ? 0.06 : 0.046) * CARROM_HALF
        matrix.makeScale(wide, gone ? 0 : 0.009, wide).setPosition(CARROM.x + x * CARROM_HALF, CARROM.top + 0.006, CARROM.z + y * CARROM_HALF)
        coins.setMatrixAt(i, matrix)
      }
      coins.instanceMatrix.needsUpdate = true
    },
    pong({ match, ball, bats, side }, wallSide) {
      for (const half of [0, 1] as const) {
        // Against the wall, the half nobody stands at is folded up.
        folds[half] += ((match.wall && half !== wallSide ? 1 : 0) - folds[half]) * folding
        const way = half === 0 ? 0 : Math.PI
        pose(PART.half + half, PONG.x, PONG.top, PONG.z + (half ? -0.005 : 0.005), 0, way, 0)
        // Folding is about the net, whichever way round the half lies.
        parts[PART.half + half].multiply(matrix.makeRotationX(-folds[half] * Math.PI * 0.485))
        const [u, swing] = [bats[half].u, bats[half].swing]
        const end = (half === 0 ? 1 : -1) * (PONG.long + 0.2 - Math.sin(swing * Math.PI) * 0.2)
        const held = half === side || !match.wall
        if (held) pose(PART.bat + half, PONG.x + u, PONG.top + 0.24, PONG.z + end, 0, way + (swing - 0.5) * 0.9 * (swing > 0 ? 1 : 0), 0.35)
        // A bat nobody is holding lies on the table.
        else pose(PART.bat + half, PONG.x + 0.3 + half * 0.14, 0.02, PONG.z - 0.2 + half * 0.1, Math.PI / 2, 0, 0.6 + half)
      }
      if (side === null && match.phase !== 'rally') pose(PART.ball, PONG.x + 0.22, PONG.top + 0.022, PONG.z + (wallSide ? -0.6 : 0.6))
      else pose(PART.ball, PONG.x + ball.u, PONG.top + ball.y, PONG.z + ball.v)
    },
    pins(pins) {
      if (pins === pinned) return
      pinned = pins
      cork.draw(pins.slice(-MOST_PINS))
    },
    update(delta, time, { day, gain }, still) {
      const l = levels.uLevels.value
      const ease = 1 - Math.exp(-delta * 7)
      folding = 1 - Math.exp(-delta * 5)
      l.x = 0.12 + 1.35 * day
      l.y += (want.lamp * 1.5 - l.y) * ease
      l.z += (want.bulbs * 1.25 - l.z) * ease
      l.w += (want.tube * 0.72 - l.w) * ease
      levels.uGain.value = gain
      const night = 1 - day
      levels.uDaylight.value.setRGB(1 - 0.45 * night, 0.95 - 0.3 * night, 0.86 + 0.14 * night)
      levels.uBase.value.setRGB(0.05 + 0.05 * day, 0.052 + 0.05 * day, 0.062 + 0.042 * day)
      if (halo) (halo.material as THREE.PointsMaterial).opacity = Math.min(1, l.z) * (1 - 0.6 * day)
      blades += still ? 0 : delta * 7.5
      pose(PART.fan, FAN[0], FAN[1], FAN[2], 0, blades % (Math.PI * 2), 0)
      const breath = still ? 0 : Math.sin(time * 1.5)
      pose(PART.dog, DOG.x, 0, DOG.z, 0, 0.5, 0, 1 + breath * 0.006, 1 + breath * 0.035, 1 + breath * 0.012)
      // Now and then something good happens in a dream.
      const wag = still ? 0 : Math.max(0, Math.sin(time * 0.41) - 0.86) * 6
      pose(PART.tail, DOG.x - 0.24, 0.02, DOG.z + 0.2, 0, 0.9 + Math.sin(time * 9) * 0.35 * wag, 0)
    },
    dispose() {
      cork.texture.dispose()
      prints.dispose()
    },
  }
}

