import type * as THREE from 'three'
import type { Ground } from './ground'
import { board } from './landmark-gate'
import { arcLine, arcRing, isLight, Mould, type Vec } from './landmark-kit'
import type { Point } from './types'

/**
 * The open-air theatre: a stage house with a gently curved front, looking north-west over its lawn.
 * Everything is measured from the centre of that curve, which lies well behind the back wall.
 */
const STAGE = { centre: [157, 168.9] as Point, turn: Math.atan2(-22.65, -22), half: 0.36, back: 26.1, front: 36, floor: 1, steps: 2, tread: 0.45 }

/** Height of the stage and its two front steps. */
export function stageHeight(x: number, z: number) {
  const { centre, turn, half, back, front, floor, steps, tread } = STAGE
  const [dx, dz] = [x - centre[0], z - centre[1]]
  const r = Math.hypot(dx, dz)
  if (r < back || r >= front + steps * tread) return 0
  if ((dx * Math.cos(turn) + dz * Math.sin(turn)) / r < Math.cos(half)) return 0
  return r < front ? floor : floor * (1 - (Math.floor((r - front) / tread) + 1) / (steps + 1))
}

function theatre(ground: Ground, m: Mould) {
  const { centre: [cx, cz], turn, half, back, front, floor, steps, tread } = STAGE
  const [a0, a1] = [turn - half, turn + half]
  ground.fill([[101, 96], [136, 95], [137, 110], [139, 121], [136, 125], [127, 127], [118, 138], [116, 153], [97, 148], [97, 135], [98, 120], [99, 108]], 'lawn', 5)
  ground.fill([[127, 127], [136, 125], [141, 131], [145, 139], [137, 152], [127, 158], [116, 153], [118, 138]], 'concrete', 6)

  m.ring(cx, cz, back, front, floor, '#8f9192', 'stone', a0, a1)
  for (let i = 0; i <= steps; i++) {
    const [r, y] = [front + i * tread, floor * (1 - i / (steps + 1))]
    m.wall(cx, cz, r, y - floor / (steps + 1), y, '#1d1e20', 'plain', a0, a1)
    if (i < steps) m.ring(cx, cz, r, r + tread, y - floor / (steps + 1), '#2a2b2e', 'plain', a0, a1)
  }
  // The white back wall with its three stage doors, and grey wings that lean in under the roof.
  const [roofBack, roofFront, low, high] = [back - 0.6, front - 0.7, 6.2, 7.7]
  m.wall(cx, cz, back, 0, low + 0.3, '#f1f0ea', 'plain', a0, a1)
  m.wall(cx, cz, back - 0.4, 0, low + 0.3, '#e4e3dc', 'plain', a0, a1, -1)
  for (const offset of [-0.2, 0, 0.2]) m.wall(cx, cz, back + 0.03, floor, floor + 2.2, '#3c3f42', 'plain', turn + offset - 0.02, turn + offset + 0.02)
  for (const angle of [a0, a1]) {
    const at = (r: number, y: number): Vec => [cx + Math.cos(angle) * r, y, cz + Math.sin(angle) * r]
    const side = angle === a0 ? -1 : 1
    const out: Vec = [-Math.sin(angle) * side, 0, Math.cos(angle) * side]
    const [inner, outer] = [back - 0.4, front - 1.6]
    const top = (r: number) => low + ((high - low) * (r - roofBack)) / (roofFront - roofBack)
    m.sheet(at(inner, 0), at(outer, 0), at(outer, top(outer)), at(inner, top(inner)), out, '#9a9c9d', 'cast')
    m.sheet(at(inner, 0), at(outer, 0), at(outer, top(outer)), at(inner, top(inner)), [-out[0], 0, -out[2]], '#a6a8a8', 'cast')
    m.sheet(at(back, 0), at(front + steps * tread, 0), at(front + steps * tread, 0.02), at(back, floor), out, '#77797a', 'plain')
    ground.blockLine([[at(inner, 0)[0], at(inner, 0)[2]], [at(front + steps * tread, 0)[0], at(front + steps * tread, 0)[2]]], 0.5)
  }
  ground.block([arcRing(cx, cz, back - 0.5, back + 0.1, a0, a1)])
  // The roof: a dark slab tipped up towards the lawn, painted white on top.
  const [b0, b1] = [a0 - 0.03, a1 + 0.03]
  m.ring(cx, cz, roofBack, roofFront, low + 0.35, '#ecebe5', 'sheet', b0, b1, low - high)
  m.ring(cx, cz, roofBack, roofFront, low, '#4b4e51', 'plain', b0, b1, low - high, true)
  m.wall(cx, cz, roofFront, high, high + 0.35, '#3f4245', 'plain', b0, b1)
  m.wall(cx, cz, roofBack, low, low + 0.35, '#3f4245', 'plain', b0, b1, -1)
  for (const angle of [b0, b1]) {
    const at = (r: number, y: number): Vec => [cx + Math.cos(angle) * r, y, cz + Math.sin(angle) * r]
    const side = angle === b0 ? -1 : 1
    m.sheet(at(roofBack, low), at(roofFront, high), at(roofFront, high + 0.35), at(roofBack, low + 0.35), [-Math.sin(angle) * side, 0, Math.cos(angle) * side], '#3f4245', 'plain')
  }
  // A lighting bar under the front edge.
  const bar = arcLine(cx, cz, roofFront - 1.4, a0 + 0.04, a1 - 0.04, high - 0.75)
  bar.slice(1).forEach((to, i) => m.tube(bar[i], to, 0.05, '#222426', 'plain', 5))
  for (let i = 1; i < bar.length - 1; i += 2) m.box(bar[i][0], bar[i][1] - 0.28, bar[i][2], 0.24, 0.24, 0.24, '#fff0cf', 'glow')
}

/** Pale slabs crossed by dark bands in front of the law school, a row of stone balls, and its low granite name wall. */
function lawForecourt(ground: Ground, m: Mould, parent: THREE.Object3D) {
  const court: Point[] = [[100.5, -67], [104.5, -62.5], [114.5, -52], [110, -44.5], [104, -47], [99.5, -58]]
  ground.fill(court, 'concrete', 6)
  m.flat(court, 0.03, '#d9d4c6', 'grid', 0.74)
  for (let i = 0; i < 4; i++) {
    const [x, z] = [100.2 + i * 1.2, -55.5 + i * 2.6]
    m.ball(x, 0.34, z, 0.36, '#b3aea2', 'plain', 1, 2)
    ground.blockCircle(x, z, 0.34)
  }
  const [x, z, turn] = [111.6, -58.4, Math.atan2(-0.64, 0.77)]
  m.box(x, 0, z, 8, 1.25, 0.4, '#3b3d40', 'plain', turn)
  board(parent, 'SCHOOL OF LAW', [x - 0.64 * 0.21, 0.66, z + 0.77 * 0.21], 7.4, 0.9, turn, ['#3b3d40', '#c9ccd0'])
  ground.blockBox(x, z, 8, 0.5, turn)
}

/** Where the avenue from the tower ends: a row of stone balls across the paving and the park's name on black granite. */
function parkEnd(ground: Ground, m: Mould, parent: THREE.Object3D) {
  for (let i = 0; i < 6; i++) {
    const [x, z] = [159.6 - i * 0.1, 8.2 + i * 2.3]
    m.ball(x, 0.36, z, 0.38, '#b9b4a8', 'plain', 1, 2)
    ground.blockCircle(x, z, 0.36)
  }
  const [x, z, turn] = [156.5, 4.2, Math.atan2(0.5, 0.87)]
  m.box(x, 0, z, 5.4, 1.5, 0.4, '#151312', 'plain', turn)
  board(parent, 'VAMA SUNDARI PARK', [x + 0.5 * 0.21, 0.8, z + 0.87 * 0.21], 5, 0.8, turn)
  ground.blockBox(x, z, 5.4, 0.5, turn)
}

export function smallPlaces(ground: Ground, parent: THREE.Object3D, light?: boolean) {
  isLight(light)
  const m = new Mould()
  theatre(ground, m)
  lawForecourt(ground, m, parent)
  parkEnd(ground, m, parent)
  m.build(parent, 'landmark theatre')
}
