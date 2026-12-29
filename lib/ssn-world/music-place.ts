import * as THREE from 'three'
import type { InSteps } from './bit-by-bit'
import type { Ground } from './ground'
import { Mould, type Vec } from './landmark-kit'
import type { Tier } from './stage'
import type { Point } from './types'

/**
 * Where the music's things stand on the open-air theatre. The stage is a slice of a ring about `centre`,
 * opening towards `turn`; everything here is placed by distance from that centre and angle off the middle line.
 */
const THEATRE = { centre: [157, 168.9] as Point, turn: Math.atan2(-22.65, -22), floor: 1, roof: (r: number) => 6.2 + (1.5 * (r - 25.5)) / 9.8 }

export const spot = (r: number, off = 0): Point => [THEATRE.centre[0] + Math.cos(THEATRE.turn + off) * r, THEATRE.centre[1] + Math.sin(THEATRE.turn + off) * r]
const at = (r: number, off: number, y: number): Vec => {
  const [x, z] = spot(r, off)
  return [x, y, z]
}
/** The turn that makes a box's depth point out from the stage towards the lawn. */
const facing = (off: number) => Math.PI / 2 - (THEATRE.turn + off)

export const STACKS = [-0.27, 0.27].map(off => ({ off, r: 34.7 }))
export const DESK = { r: 33.1, off: 0 }
export const BOARD = { r: 26.34, y: 4.75, width: 5.2, height: 2.6 }
export const FLOOR = { at: spot(40.6), radius: 4.6 }
const POLES = [-0.31, 0.31].map(off => ({ off, r: 50.5, height: 5.2 }))
const COLOURS = ['#c8553d', '#e0a526', '#2f7f86', '#7a4b8c', '#d9d2c0', '#3f6aa8']
const BULBS = ['#ffe2a8', '#ffe2a8', '#ff9d6b', '#ffe2a8', '#8fd6c8', '#ffe2a8', '#f4c95d']

/** Cushions on the paving in front of the steps: a loose arc, a second row behind. */
export const CUSHIONS: Point[] = [
  [45.2, -0.105], [44.8, -0.062], [45.4, -0.02], [44.9, 0.03], [45.5, 0.072], [45, 0.112],
  [47.6, -0.085], [47.9, -0.04], [47.4, 0.008], [48, 0.05], [47.5, 0.094],
].map(([r, off]) => spot(r, off))

export const lampCount = (tier: Tier) => (tier === 'low' ? 4 : 6)
/** Where each lamp hangs and where on the stage it points. */
export function lampSpots(tier: Tier) {
  const count = lampCount(tier)
  return Array.from({ length: count }, (_, i) => {
    const off = ((i + 0.5) / count - 0.5) * 0.52
    return { from: at(31, off, THEATRE.roof(31) - 0.75), to: at(32.6 + (i % 2) * 1.2, off * 1.15, THEATRE.floor + 0.03) }
  })
}

const sagging = (from: Vec, to: Vec, sag: number, steps: number): Vec[] =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps
    return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - sag * 4 * t * (1 - t), from[2] + (to[2] - from[2]) * t]
  })

/** The strings of lights: from the roof's front edge out to two poles at the edge of the paving, and from pole to pole. */
export function strings(tier: Tier): Vec[][] {
  const steps = tier === 'low' ? 5 : 9
  const tops = POLES.map(pole => at(pole.r, pole.off, pole.height))
  const eaves = [-0.3, -0.1, 0.1, 0.3].map(off => at(35.1, off, 8))
  // Two strings fan out from the roof to each pole, and one long one swings between the poles.
  return [...eaves.map((eave, i) => sagging(eave, tops[i < 2 ? 0 : 1], 0.9, steps)), sagging(tops[0], tops[1], 1.5, steps * 2)]
}
export const bulbColour = (index: number) => BULBS[index % BULBS.length]

function* stack(m: Mould, r: number, off: number): InSteps<void> {
  const [x, z] = spot(r, off)
  const yaw = facing(off)
  const y = THEATRE.floor
  const front = (out: number, up: number, across = 0): Vec => {
    const angle = THEATRE.turn + off
    return [x + Math.cos(angle) * out - Math.sin(angle) * across, y + up, z + Math.sin(angle) * out + Math.cos(angle) * across]
  }
  m.box(x, y, z, 1.25, 1.05, 0.95, '#18191b', 'plain', yaw)
  m.box(x, y + 1.05, z, 1.02, 1.4, 0.8, '#1f2023', 'plain', yaw)
  m.box(x, y + 2.45, z, 1.02, 0.06, 0.8, '#2c2e31', 'plain', yaw)
  const cone = (up: number, radius: number, depth: number, across = 0) => {
    m.tube(front(depth, up, across), front(depth + 0.025, up, across), radius, '#3b3d42', 'plain', 14)
    m.tube(front(depth + 0.025, up, across), front(depth + 0.04, up, across), radius * 0.42, '#101113', 'plain', 10)
  }
  yield
  cone(0.53, 0.4, 0.475)
  cone(1.52, 0.27, 0.4)
  yield
  cone(2.12, 0.13, 0.4, -0.2)
  cone(2.12, 0.13, 0.4, 0.2)
}

function* desk(m: Mould): InSteps<void> {
  const [x, z] = spot(DESK.r, DESK.off)
  const yaw = facing(DESK.off)
  const y = THEATRE.floor
  const on = (across: number, out: number, up: number): Vec => {
    const angle = THEATRE.turn
    return [x + Math.cos(angle) * out - Math.sin(angle) * across, y + up, z + Math.sin(angle) * out + Math.cos(angle) * across]
  }
  m.box(x, y, z, 2.6, 0.9, 0.9, '#25272a', 'plain', yaw)
  const [cx, , cz] = on(0, 0.47, 0)
  m.box(cx, y + 0.04, cz, 2.7, 0.9, 0.03, '#1f6f78', 'plain', yaw)
  m.box(x, y + 0.9, z, 2.7, 0.04, 0.98, '#3a3c40', 'plain', yaw)
  for (const across of [-0.82, 0.82]) {
    yield
    const [dx, , dz] = on(across, 0, 0)
    m.box(dx, y + 0.94, dz, 0.66, 0.08, 0.54, '#44474c', 'plain', yaw)
    m.tube(on(across, 0, 1.02), on(across, 0, 1.045), 0.22, '#0d0e10', 'plain', 18)
    m.tube(on(across, 0, 1.045), on(across, 0, 1.052), 0.075, '#ffcf4a', 'plain', 10)
    m.tube(on(across + 0.24, -0.18, 1.03), on(across + 0.06, 0.1, 1.07), 0.012, '#c9ccd0', 'plain', 4)
  }
  const [mx, , mz] = on(0, 0, 0)
  m.box(mx, y + 0.94, mz, 0.5, 0.1, 0.56, '#141517', 'plain', yaw)
  for (const across of [-0.15, 0, 0.15]) m.tube(on(across, 0.1, 1.04), on(across, 0.1, 1.075), 0.03, '#c9ccd0', 'plain', 6)
  m.box(...on(0, -0.16, 1.04) as Vec, 0.36, 0.012, 0.05, '#7fe0b0', 'glow', yaw)
}

function* seats(m: Mould, light: boolean): InSteps<void> {
  for (const [i, [x, z]] of CUSHIONS.entries()) {
    m.ball(x, 0.11, z, 0.36, COLOURS[i % COLOURS.length], 'plain', 0.34, light ? 0 : 1)
    yield
  }
  // Two woven mats under the cushions, each with a paler border.
  for (const [r, off, colour, edge] of [[46.3, -0.047, '#8a4a3a', '#c9a27a'], [46.4, 0.064, '#3d6272', '#a9bcc0']] as const) {
    const [x, z] = spot(r, off)
    m.box(x, 0, z, 4.3, 0.02, 4, edge, 'plain', facing(off))
    m.box(x, 0, z, 3.9, 0.03, 3.6, colour, 'plain', facing(off))
  }
}

function* rigging(m: Mould, tier: Tier): InSteps<void> {
  for (const { from } of lampSpots(tier)) m.tube([from[0], from[1] + 0.75, from[2]], [from[0], from[1] + 0.1, from[2]], 0.03, '#222426', 'plain', 5)
  yield
  const [x, z] = spot(BOARD.r - 0.09)
  m.box(x, BOARD.y - BOARD.height / 2 - 0.14, z, BOARD.width + 0.28, BOARD.height + 0.28, 0.12, '#141517', 'plain', facing(0))
  for (const pole of POLES) {
    const [px, pz] = spot(pole.r, pole.off)
    m.tube([px, 0, pz], [px, pole.height + 0.1, pz], 0.07, '#3a3d40', 'plain', tier === 'low' ? 5 : 8, 0.6)
  }
  if (tier === 'low') return
  for (const line of strings(tier)) {
    line.slice(1).forEach((to, i) => m.tube(line[i], to, 0.012, '#1b1c1e', 'plain', 3))
    yield
  }
}

/** Everything that never moves, as one mesh: speaker stacks, the desk, cushions and mats, poles and wires, the board's frame. */
export function* buildFixtures(parent: THREE.Object3D, tier: Tier): InSteps<void> {
  const m = new Mould()
  for (const { r, off } of STACKS) yield* stack(m, r, off)
  yield* desk(m)
  yield* seats(m, tier === 'low')
  yield* rigging(m, tier)
  yield
  m.build(parent, 'music fixtures', tier !== 'low')
}

/** Call while the ground is still being laid, so nobody walks through the speakers. Optional: the theatre works without it. */
export function placeMusic(ground: Pick<Ground, 'blockBox' | 'blockCircle'>) {
  for (const { r, off } of STACKS) ground.blockBox(...spot(r, off), 1.25, 0.95, facing(off))
  ground.blockBox(...spot(DESK.r, DESK.off), 2.7, 0.98, facing(DESK.off))
  for (const pole of POLES) ground.blockCircle(...spot(pole.r, pole.off), 0.12)
}

export const boardPose = () => ({ position: at(BOARD.r, 0, BOARD.y), yaw: Math.atan2(Math.cos(THEATRE.turn), Math.sin(THEATRE.turn)) })
export const stackTops = () => STACKS.map(({ r, off }) => at(r + 0.3, off, THEATRE.floor + 2.6))
export const stageLook = (): Point => spot(31)
