import * as THREE from 'three'
import type { Avatar } from '../ssn-live/avatar'
import { Clay, createFigure, type Figure, type Mood } from './dressing-figure'
import { ALMIRAH, ARRIVE, at, BUCKET, CHAIR, COT, DEEP, DEPART, DOORWAY, EXIT, FAN, HEIGHT, MIRROR, ROOM, ROOM_ID, SEATS, slotAt, TABLE, TOYS, toyNear, WALL, WIDE, WINDOW, X0, Z0, type Toy } from './dressing-plan'
import { paintPin } from './dressing-posters'
import { pinUp, plantHealth, savedAvatar, savedRoom, saveRoom, takeDown, WALL_SLOTS, weatherText, type RoomState } from './dressing-store'
import { createShelf } from './games-keepsakes-shelf'
import { indoors, interiorOf, PANE, Panes, type Fittings, type Tools } from './interior'
import type { Stage, System } from './stage'

/**
 * Your hostel room: somewhere to start, to come back to, and to change in. Nobody else is ever shown it.
 * The page's outfit panel does the dressing; this is the room, the mirror and the things in it to fiddle with.
 */
export type Dressing = System & {
  enter: (instant?: boolean) => void
  leave: () => void
  readonly inside: boolean
  /** As it is now. Treat it as read-only and change it through the calls below. */
  readonly room: RoomState
  /** False when the wall is full or there was nothing to put up. */
  pin: (what: { art: number } | { text: string }) => boolean
  unpin: (slot: number) => void
  /** Which part of the outfit panel the room last asked for: cleared by whoever reads it. */
  wants: 'look' | 'wall'
}

/** Said by the avatar's keeper (app/ssn/me.ts) whenever the look changes. */
const CHANGED = 'ssn-avatar'
const OPEN = 'ssn-open'

const LAPTOP = [
  'fourteen tabs. one is the lab record. it is not the one in front.',
  'the fan is louder than the laptop. just.',
  'battery at 9%. the charger is in someone else\'s room.',
  'a folder called final. inside it, final2 and final_actual.',
]
const BUCKETS = ['half full. the hot water came at 6 and left at 6:05.', 'the mug is yours. the bucket is on loan since first year.', 'tomorrow\'s water, kept today. hostel wisdom.']
const POSES = ['looking sharp. the mirror has seen worse.', 'that is the one. remember it for the id card.', 'the mirror says nothing. take it as a yes.']
const SWINGS = ['shadow practice. the trunk was never in danger.', 'through the covers, in theory.', 'the warden did not hear that. probably.']
const STRUMS = ['the only chord you know. it is a good one.', 'the next room knocks on the wall, in time.', 'slightly out of tune, like everything here.']
const ALARMS = ['set for 6:30. you both know what will happen.', 'snooze is a lifestyle.', 'it rings. three rooms away, someone turns over.']

const WOOD = '#a97c4e'
const STEEL = '#8d9aa3'
const WALL_HIGH = '#ece3cc'
const WALL_LOW = '#a8c4be'

type Scenery = Fittings & { mirror: Figure | null }

function furnish(clay: Clay, light: boolean) {
  /** A box from corner to corner, measured from the room's own corner. */
  const box = (colour: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, turn?: [number, number, number]) =>
    clay.box(colour, [X0 + (x0 + x1) / 2, (y0 + y1) / 2, Z0 + (z0 + z1) / 2], [x1 - x0, y1 - y0, z1 - z0], turn)
  const tube = (colour: string, x: number, z: number, y0: number, y1: number, low: number, high = low) => clay.tube(colour, X0 + x, Z0 + z, y0, y1, low, high)
  const ball = (colour: string, x: number, y: number, z: number, size: [number, number, number] | number, turn?: [number, number, number]) => clay.ball(colour, [X0 + x, y, Z0 + z], size, turn)
  const rod = (colour: string, from: [number, number, number], to: [number, number, number], radius: number) =>
    clay.rod(colour, [X0 + from[0], from[1], Z0 + from[2]], [X0 + to[0], to[1], Z0 + to[2]], radius)

  // Mosaic floor, two greys.
  const tile = light ? 0.9 : 0.45
  for (let x = 0; x < WIDE - 0.01; x += tile) {
    for (let z = 0; z < DEEP - 0.01; z += tile) {
      const odd = (Math.round(x / tile) + Math.round(z / tile)) % 2
      box(odd ? '#9a9c97' : '#aeb0aa', x, Math.min(WIDE, x + tile), -0.06, 0, z, Math.min(DEEP, z + tile))
    }
  }

  // Walls, each with the painted band hostels have up to shoulder height. Openings are left for the window, the door and the mirror.
  const wall = (x0: number, x1: number, z0: number, z1: number, y0 = 0, y1 = HEIGHT) => {
    const band = 1
    if (y0 < band) box(WALL_LOW, x0, x1, y0, Math.min(band, y1), z0, z1)
    if (y1 > band) box(WALL_HIGH, x0, x1, Math.max(band, y0), y1, z0, z1)
  }
  wall(0, WIDE, -0.1, 0)
  wall(-0.1, 0, 0, WINDOW.z0)
  wall(-0.1, 0, WINDOW.z1, DEEP)
  wall(-0.1, 0, WINDOW.z0, WINDOW.z1, 0, WINDOW.y0)
  wall(-0.1, 0, WINDOW.z0, WINDOW.z1, WINDOW.y1)
  wall(WIDE, WIDE + 0.1, 0, DOORWAY.z0)
  wall(WIDE, WIDE + 0.1, DOORWAY.z1, DEEP)
  wall(WIDE, WIDE + 0.1, DOORWAY.z0, DOORWAY.z1, DOORWAY.top)
  wall(0, MIRROR.x0, DEEP, DEEP + 0.1)
  wall(MIRROR.x1, WIDE, DEEP, DEEP + 0.1)
  wall(MIRROR.x0, MIRROR.x1, DEEP, DEEP + 0.1, 0, MIRROR.y0)
  wall(MIRROR.x0, MIRROR.x1, DEEP, DEEP + 0.1, MIRROR.y1)
  box('#77736a', 0, WIDE, 0, 0.09, 0, 0.012)
  box('#77736a', 0, WIDE, 0, 0.09, DEEP - 0.012, DEEP)

  // The door, shut, with its bolt and yesterday's towel on the hook.
  box('#7b5433', WIDE - 0.02, WIDE + 0.03, 0, DOORWAY.top, DOORWAY.z0, DOORWAY.z1)
  for (const [y0, y1] of [[0.18, 0.9], [1.05, 1.9]]) box('#6b4729', WIDE - 0.028, WIDE - 0.018, y0, y1, DOORWAY.z0 + 0.12, DOORWAY.z1 - 0.12)
  box('#5c3d22', WIDE - 0.03, WIDE + 0.04, 0, DOORWAY.top + 0.06, DOORWAY.z0 - 0.06, DOORWAY.z0)
  box('#5c3d22', WIDE - 0.03, WIDE + 0.04, 0, DOORWAY.top + 0.06, DOORWAY.z1, DOORWAY.z1 + 0.06)
  box('#5c3d22', WIDE - 0.03, WIDE + 0.04, DOORWAY.top, DOORWAY.top + 0.06, DOORWAY.z0, DOORWAY.z1)
  box(STEEL, WIDE - 0.05, WIDE - 0.02, 1.08, 1.12, DOORWAY.z0 + 0.04, DOORWAY.z0 + 0.3)
  box(STEEL, WIDE - 0.07, WIDE - 0.02, 1.5, 1.53, DOORWAY.z1 - 0.34, DOORWAY.z1 - 0.3)
  box('#3f7d8a', WIDE - 0.09, WIDE - 0.04, 0.95, 1.52, DOORWAY.z1 - 0.48, DOORWAY.z1 - 0.18)
  box('#e9e4d6', WIDE - 0.09, WIDE - 0.035, 1.0, 1.06, DOORWAY.z1 - 0.48, DOORWAY.z1 - 0.18)

  // Window frame, sill and grille.
  box('#5c3d22', -0.04, 0.03, WINDOW.y0 - 0.05, WINDOW.y0, WINDOW.z0 - 0.05, WINDOW.z1 + 0.05)
  box('#5c3d22', -0.04, 0.02, WINDOW.y1, WINDOW.y1 + 0.05, WINDOW.z0 - 0.05, WINDOW.z1 + 0.05)
  for (const z of [WINDOW.z0 - 0.05, WINDOW.z1]) box('#5c3d22', -0.04, 0.02, WINDOW.y0, WINDOW.y1, z, z + 0.05)
  if (!light) for (let i = 1; i < 6; i++) rod('#3d4147', [-0.03, WINDOW.y0, WINDOW.z0 + i * 0.25], [-0.03, WINDOW.y1, WINDOW.z0 + i * 0.25], 0.007)

  // The steel cot: pipe frame, thin mattress, a sheet nobody straightened.
  const frame = '#6f8499'
  for (const x of [COT.x0 + 0.03, COT.x1 - 0.03]) {
    for (const z of [COT.z0 + 0.04, COT.z1 - 0.03]) rod(frame, [x, 0, z], [x, x > 2 ? 0.92 : 0.7, z], 0.018)
    rod(frame, [x, x > 2 ? 0.9 : 0.68, COT.z0 + 0.04], [x, x > 2 ? 0.9 : 0.68, COT.z1 - 0.03], 0.016)
    if (!light) for (const z of [0.25, 0.48, 0.71]) rod(frame, [x, 0.36, z], [x, x > 2 ? 0.9 : 0.68, z], 0.008)
  }
  box(frame, COT.x0, COT.x1, 0.33, 0.37, COT.z0 + 0.02, COT.z1)
  box('#d9d2be', COT.x0 + 0.04, COT.x1 - 0.04, 0.37, 0.47, COT.z0 + 0.04, COT.z1 - 0.02)
  const stripes = light ? 7 : 13
  for (let i = 0; i < stripes; i++) {
    const [from, to] = [COT.x0 + 0.03 + ((COT.x1 - COT.x0 - 0.06) * i) / stripes, COT.x0 + 0.03 + ((COT.x1 - COT.x0 - 0.06) * (i + 1)) / stripes]
    const sheet = new THREE.PlaneGeometry(to - from, COT.z1 - COT.z0 + 0.08, 2, light ? 4 : 9).rotateX(-Math.PI / 2)
    const spots = sheet.getAttribute('position')
    for (let k = 0; k < spots.count; k++) {
      const [x, z] = [spots.getX(k) + (from + to) / 2, spots.getZ(k) + (COT.z0 + COT.z1) / 2 + 0.04]
      // Flat where it is tucked at the head, in folds towards the foot, hanging over the open side.
      const rumple = Math.max(0, (2.5 - x) / 1.5)
      const fold = (Math.sin(x * 9 + z * 5) * 0.5 + Math.sin(x * 4.3 - z * 11) * 0.5) * 0.028 * rumple
      const over = Math.max(0, z - (COT.z1 - 0.02))
      spots.setXYZ(k, X0 + x, 0.482 + fold + rumple * 0.012 - over * 2.6, Z0 + Math.min(z, COT.z1 + 0.02) )
    }
    sheet.computeVertexNormals()
    clay.add(sheet, i % 2 ? '#e7dcc4' : (i % 4 ? '#b9584a' : '#c96a5a'))
  }
  ball('#f1ede2', 2.66, 0.535, 0.47, [0.2, 0.065, 0.3], [0, 0.12, 0.05])
  for (const [x, z, s] of [[1.32, 0.3, 0.2], [1.5, 0.52, 0.17], [1.27, 0.62, 0.15]]) ball('#3d6b8a', x, 0.55, z, [s, 0.075, s * 0.8], [0, x * 3, 0])
  box('#4d6f5e', 1.3, 2.0, 0.02, 0.28, 0.2, 0.66)
  box(STEEL, 1.62, 1.68, 0.14, 0.2, 0.655, 0.67)
  for (const z of [1.02, 1.14]) box('#2f6fd0', 2.2, 2.44, 0, 0.025, z, z + 0.09, [0, z * 3 - 3.2, 0])

  // Study table under the window.
  box(WOOD, TABLE.x0, TABLE.x1, TABLE.top - 0.03, TABLE.top, TABLE.z0, TABLE.z1)
  for (const z of [TABLE.z0 + 0.04, TABLE.z1 - 0.04]) for (const x of [TABLE.x0 + 0.04, TABLE.x1 - 0.04]) rod('#5d6870', [x, 0, z], [x, TABLE.top - 0.03, z], 0.016)
  box('#96693c', TABLE.x1 - 0.03, TABLE.x1 - 0.01, TABLE.top - 0.16, TABLE.top - 0.03, TABLE.z0 + 0.1, TABLE.z0 + 0.7)
  // Record notebooks: long, hardbound, covered in brown paper as told.
  for (const [i, colour] of ['#7a5a3c', '#2c4a7a', '#7a5a3c', '#5a2f2a'].entries()) {
    box(colour, 0.08 + i * 0.012, 0.3 + i * 0.012, TABLE.top + i * 0.024, TABLE.top + 0.022 + i * 0.024, 2.28, 2.62, [0, 0.06 * (i - 1.5), 0])
  }
  box('#f1ede2', 0.17, 0.27, TABLE.top + 0.0965, TABLE.top + 0.098, 2.38, 2.5, [0, 0.09, 0])
  // The laptop, shut, wearing its stickers.
  box('#3b4049', 0.2, 0.53, TABLE.top, TABLE.top + 0.02, 2.66, 2.88, [0, 0.2, 0])
  for (const [x, z, colour, r] of [[0.3, 2.72, '#e8bf3a', 0.03], [0.4, 2.8, '#c93a30', 0.026], [0.44, 2.71, '#3f8a57', 0.022], [0.29, 2.82, '#e089a6', 0.02], [0.36, 2.76, '#7fb2dd', 0.018]] as const) {
    ball(colour, x, TABLE.top + 0.021, z, [r, 0.002, r * (x > 0.4 ? 0.7 : 1)])
  }
  // Lamp, tumbler, bottle, pens.
  tube('#27375c', TOYS.lamp[0], TOYS.lamp[2], TABLE.top, TABLE.top + 0.02, 0.07)
  rod('#27375c', [TOYS.lamp[0], TABLE.top, TOYS.lamp[2]], [TOYS.lamp[0] - 0.02, TABLE.top + 0.3, TOYS.lamp[2] + 0.03], 0.008)
  rod('#27375c', [TOYS.lamp[0] - 0.02, TABLE.top + 0.3, TOYS.lamp[2] + 0.03], [TOYS.lamp[0] + 0.12, TABLE.top + 0.36, TOYS.lamp[2] - 0.12], 0.008)
  clay.cone('#27375c', [X0 + TOYS.lamp[0] + 0.12, TABLE.top + 0.26, Z0 + TOYS.lamp[2] - 0.12], 0.08, 0.11, 10)
  tube(STEEL, 0.5, 1.95, TABLE.top, TABLE.top + 0.095, 0.03, 0.036)
  tube('#3f8fc4', 0.12, 1.62, TABLE.top, TABLE.top + 0.2, 0.034)
  tube('#f1ede2', 0.12, 1.62, TABLE.top + 0.2, TABLE.top + 0.23, 0.018)
  tube('#c96a5a', 0.1, 2.72, TABLE.top, TABLE.top + 0.09, 0.034)
  for (const [dx, dz, colour] of [[0.01, 0, '#2f6fd0'], [-0.012, 0.01, '#c93a30'], [0, -0.014, '#1d1d21']] as const) rod(colour, [0.1 + dx, TABLE.top + 0.02, 2.72 + dz], [0.1 + dx * 2.4, TABLE.top + 0.17, 2.72 + dz * 2.4], 0.004)
  // Plant pot: an old paint tin.
  tube('#b8743a', TOYS.plant[0], TOYS.plant[2], TABLE.top, TABLE.top + 0.11, 0.05, 0.062)
  ball('#3a2a1e', TOYS.plant[0], TABLE.top + 0.105, TOYS.plant[2], [0.056, 0.012, 0.056])

  // The maroon plastic chair every hostel room is issued.
  const chair = '#7a2530'
  box(chair, CHAIR.x - 0.2, CHAIR.x + 0.2, 0.42, 0.455, CHAIR.z - 0.2, CHAIR.z + 0.2)
  box(chair, CHAIR.x + 0.17, CHAIR.x + 0.2, 0.455, 0.86, CHAIR.z - 0.19, CHAIR.z + 0.19, [0, 0, -0.08])
  for (const x of [-0.17, 0.17]) for (const z of [-0.17, 0.17]) rod(chair, [CHAIR.x + x * 1.12, 0, CHAIR.z + z * 1.12], [CHAIR.x + x, 0.42, CHAIR.z + z], 0.017)

  // Steel almirah. Its doors are a mesh of their own, so they can swing.
  box('#7f8f88', ALMIRAH.x0, ALMIRAH.x1, 0.06, ALMIRAH.top, ALMIRAH.z0 + 0.02, ALMIRAH.z1)
  box('#59655f', ALMIRAH.x0 + 0.03, ALMIRAH.x1 - 0.03, 0, 0.06, ALMIRAH.z0 + 0.05, ALMIRAH.z1)
  box('#232927', ALMIRAH.x0 + 0.03, ALMIRAH.x1 - 0.03, 0.1, ALMIRAH.top - 0.04, ALMIRAH.z0 + 0.012, ALMIRAH.z0 + 0.022)
  rod(STEEL, [ALMIRAH.x0 + 0.04, 1.74, ALMIRAH.z0 + 0.006], [ALMIRAH.x1 - 0.04, 1.74, ALMIRAH.z0 + 0.006], 0.008)
  for (const [i, colour] of ['#7fb2dd', '#f1ede2', '#c93a30', '#1d1d21', '#e8bf3a', '#3f8a57', '#b3a3dc'].entries()) {
    box(colour, ALMIRAH.x0 + 0.08 + i * 0.12, ALMIRAH.x0 + 0.17 + i * 0.12, 1.08 + (i % 3) * 0.05, 1.72, ALMIRAH.z0 + 0.002, ALMIRAH.z0 + 0.012)
  }
  box('#59655f', ALMIRAH.x0 + 0.03, ALMIRAH.x1 - 0.03, 0.98, 1.0, ALMIRAH.z0 + 0.002, ALMIRAH.z0 + 0.014)
  for (const [i, colour] of ['#2b3b5c', '#b59f73', '#6b7078'].entries()) box(colour, ALMIRAH.x0 + 0.08 + i * 0.28, ALMIRAH.x0 + 0.32 + i * 0.28, 0.62, 0.72 + i * 0.05, ALMIRAH.z0 + 0.002, ALMIRAH.z0 + 0.012)
  box('#8a6a48', ALMIRAH.x0 + 0.1, ALMIRAH.x0 + 0.55, ALMIRAH.top, ALMIRAH.top + 0.22, ALMIRAH.z0 + 0.1, ALMIRAH.z1 - 0.04, [0, 0.1, 0])

  // Mirror frame.
  for (const x of [MIRROR.x0 - 0.035, MIRROR.x1]) box('#5c3d22', x, x + 0.035, MIRROR.y0 - 0.035, MIRROR.y1 + 0.035, DEEP - 0.025, DEEP + 0.005)
  for (const y of [MIRROR.y0 - 0.035, MIRROR.y1]) box('#5c3d22', MIRROR.x0, MIRROR.x1, y, y + 0.035, DEEP - 0.025, DEEP + 0.005)

  // Bucket and mug.
  tube('#c93a30', BUCKET[0], BUCKET[1], 0, 0.32, 0.12, 0.16)
  clay.ring('#a82c24', [X0 + BUCKET[0], 0.32, Z0 + BUCKET[1]], 0.16, 0.012, [Math.PI / 2, 0, 0])
  ball('#9fc4dc', BUCKET[0], 0.25, BUCKET[1], [0.145, 0.008, 0.145])
  tube('#2f6fd0', BUCKET[0] + 0.12, BUCKET[1] - 0.1, 0.26, 0.38, 0.05, 0.058)

  // A guitar in the corner.
  ball('#b7742f', TOYS.guitar[0], 0.2, TOYS.guitar[2] - 0.18, [0.17, 0.19, 0.05], [-0.22, 0.5, 0])
  ball('#b7742f', TOYS.guitar[0] - 0.008, 0.43, TOYS.guitar[2] - 0.21, [0.125, 0.14, 0.045], [-0.22, 0.5, 0])
  ball('#2a1a12', TOYS.guitar[0] + 0.022, 0.3, TOYS.guitar[2] - 0.16, [0.045, 0.045, 0.012], [-0.22, 0.5, 0])
  box('#3a2416', TOYS.guitar[0] - 0.045, TOYS.guitar[0] + 0.005, 0.5, 1.06, TOYS.guitar[2] - 0.3, TOYS.guitar[2] - 0.27, [-0.22, 0.5, 0])

  // Switches by the door, and the fan's regulator.
  box('#e9e4d6', WIDE - 0.025, WIDE, 1.2, 1.4, TOYS.light[2] - 0.12, TOYS.light[2] + 0.12)
  for (const z of [-0.06, 0, 0.06]) box('#c9c5ba', WIDE - 0.035, WIDE - 0.02, 1.27, 1.33, TOYS.light[2] + z - 0.018, TOYS.light[2] + z + 0.018)
  box('#d9d3c3', WIDE - 0.05, WIDE, 1.22, 1.38, TOYS.fan[2] - 0.07, TOYS.fan[2] + 0.07)
  tube('#3d4147', WIDE - 0.06, TOYS.fan[2], 1.27, 1.33, 0.03)
  box('#e9e4d6', TOYS.fairy[0] + 0.07, WIDE, 0.84, 0.94, 0.26, 0.36)
  // Tube light fitting over the posters, and a calendar by the switches.
  box('#dedad0', 1.25, 2.55, 2.5, 2.56, 0, 0.05)
  box('#f1ede2', WIDE - 0.012, WIDE, 1.55, 1.95, 2.0, 2.28)
  box('#c93a30', WIDE - 0.016, WIDE, 1.84, 1.95, 2.0, 2.28)

  // The clothes line: blue nylon rope from nail to nail.
  rod('#2f6fd0', [WIDE - 0.12, 2.18, 0.06], [WIDE - 0.12, 2.12, 1.45], 0.006)
  rod('#2f6fd0', [WIDE - 0.12, 2.12, 1.45], [WIDE - 0.12, 2.18, 2.86], 0.006)
}

/** What the mirror shows of the room behind you: the same shell and the big furniture, turned about the glass. */
function reflection(clay: Clay) {
  const far = Z0 + DEEP * 2
  const box = (colour: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
    clay.box(colour, [X0 + (x0 + x1) / 2, (y0 + y1) / 2, far - (z0 + z1) / 2], [x1 - x0, y1 - y0, z1 - z0])
  box('#959892', -1, WIDE + 1, -0.1, 0, 0, DEEP)
  box('#d5d0c0', -1, WIDE + 1, HEIGHT, HEIGHT + 0.1, 0, DEEP)
  box('#93aca8', -1, WIDE + 1, 0, 1, -0.1, 0)
  box('#d2cab6', -1, WIDE + 1, 1, HEIGHT, -0.1, 0)
  for (const x of [-1.1, WIDE + 1]) box('#c5bda9', x, x + 0.1, 0, HEIGHT, 0, DEEP)
  box('#b25c50', COT.x0, COT.x1, 0.33, 0.5, COT.z0, COT.z1)
  box('#627587', COT.x0, COT.x1, 0.5, 0.9, COT.z0, COT.z0 + 0.04)
  box('#966f47', TABLE.x0, TABLE.x1, 0, TABLE.top, TABLE.z0, TABLE.z1)
  box('#6c2630', CHAIR.x - 0.2, CHAIR.x + 0.2, 0, 0.86, CHAIR.z - 0.2, CHAIR.z + 0.2)
  box('#6c7a74', ALMIRAH.x0, ALMIRAH.x1, 0, ALMIRAH.top, ALMIRAH.z0, DEEP - 0.02)
  box('#f1ede2', 1.3, 2.5, 2.46, 2.5, 0, 0.06)
}

function wallOfPosters(room: RoomState, light: boolean) {
  const [cellW, cellH] = light ? [128, 168] : [256, 336]
  const canvas = document.createElement('canvas')
  canvas.width = cellW * 3
  canvas.height = cellH * 2
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.generateMipmaps = false
  texture.minFilter = THREE.LinearFilter
  const geometry = new THREE.BufferGeometry()
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ map: texture, fog: false }))

  const hang = () => {
    const context = canvas.getContext('2d')
    if (!context) return
    context.clearRect(0, 0, canvas.width, canvas.height)
    const position: number[] = []
    const uv: number[] = []
    const normal: number[] = []
    for (const pin of room.pins) {
      const [col, row] = [pin.slot % 3, Math.floor(pin.slot / 3)]
      paintPin(context, pin, col * cellW, row * cellH, cellW, cellH)
      const { x, y } = slotAt(pin.slot)
      // Nobody hangs a poster straight.
      const tilt = ((pin.slot * 37) % 7 - 3) * 0.008
      const [u0, u1, v0, v1] = [col / 3, (col + 1) / 3, 1 - (row + 1) / 2, 1 - row / 2]
      const corners = [[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, -1, u0, v0], [1, 1, u1, v1], [-1, 1, u0, v1]]
      for (const [sx, sy, u, v] of corners) {
        position.push(X0 + x + (sx * WALL.wide) / 2 - sy * tilt, y + (sy * WALL.tall) / 2 + sx * tilt, Z0 + 0.006 + pin.slot * 0.0006)
        normal.push(0, 0, 1)
        uv.push(u, v)
      }
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geometry.computeBoundingSphere()
    mesh.visible = room.pins.length > 0
    texture.needsUpdate = true
  }
  hang()
  return { mesh, hang }
}

function createDressing(stage: Stage): Dressing {
  const { player, bus, air } = stage
  const host = interiorOf(stage)
  const light = stage.tier === 'low'
  const room = savedRoom()
  let avatar: Avatar = savedAvatar().avatar
  let scenery: Scenery | null = null
  let rehang: (() => void) | null = null
  let said = 0
  const say = (lines: readonly string[]) => bus.emit('say', { text: lines[said++ % lines.length] })
  const keep = () => saveRoom(room)
  const sound = (kind: 'strum' | 'splash' | 'clink' | 'paper') => bus.emit('sound', { kind, at: player.position })

  /** What the figure in the mirror is up to, and since when. */
  const act = { mood: 'idle' as Mood, since: 0, until: 0 }
  const perform = (mood: Mood, seconds: number) => Object.assign(act, { mood, since: stage.time, until: stage.time + seconds })
  const doors = { open: 0, until: 0 }
  const alarm = { until: 0 }

  const brightness = { day: 0.95, lamps: 1, always: 0.3 }
  const relight = () => {
    brightness.lamps = room.light ? 1 : room.lamp || room.fairy ? 0.34 : 0.14
    brightness.always = room.light ? 0.3 : 0.04
  }
  relight()

  const use: Record<Toy, { text: () => string; run: () => void }> = {
    wardrobe: {
      text: () => 'open the almirah',
      run() {
        doors.until = stage.time + 4
        dressing.wants = 'look'
        window.dispatchEvent(new CustomEvent(OPEN, { detail: 'avatar' }))
      },
    },
    mirror: { text: () => 'strike a pose', run: () => (perform('pose', 2.1), say(POSES)) },
    wall: {
      text: () => (room.pins.length ? 'change the wall' : 'put something on the wall'),
      run() {
        dressing.wants = 'wall'
        window.dispatchEvent(new CustomEvent(OPEN, { detail: 'avatar' }))
      },
    },
    window: { text: () => 'look outside', run: () => bus.emit('say', { text: weatherText(air) }) },
    lamp: { text: () => (room.lamp ? 'lamp off' : 'lamp on'), run: () => (room.lamp = !room.lamp, sound('clink')) },
    plant: {
      text: () => 'water the plant',
      run() {
        const dry = plantHealth(room.watered, stage.now()) < 0.6
        room.watered = stage.now()
        sound('splash')
        bus.emit('say', { text: dry ? 'it was about to file a complaint. watered.' : 'watered. again. it is fine, really.', tone: 'good' })
      },
    },
    laptop: { text: () => 'open the laptop', run: () => (say(LAPTOP), sound('paper')) },
    alarm: { text: () => 'poke the alarm clock', run: () => (alarm.until = stage.time + 1.4, sound('clink'), say(ALARMS)) },
    fan: { text: () => (room.fan ? 'fan off' : 'fan on'), run: () => (room.fan = !room.fan, sound('clink')) },
    light: { text: () => (room.light ? 'tube light off' : 'tube light on'), run: () => (room.light = !room.light, sound('clink')) },
    fairy: { text: () => (room.fairy ? 'fairy lights off' : 'fairy lights on'), run: () => (room.fairy = !room.fairy, sound('clink')) },
    bat: { text: () => 'swing the bat', run: () => (perform('swing', 0.8), say(SWINGS)) },
    guitar: { text: () => 'strum the guitar', run: () => (perform('strum', 2.2), sound('strum'), say(STRUMS)) },
    bucket: { text: () => 'check the bucket', run: () => (say(BUCKETS), sound('splash')) },
  }
  const offered = { text: '', distance: 0, run: () => {} }

  function* build(group: THREE.Group, tools: Tools): Generator<unknown, Fittings> {
    const paint = new THREE.MeshLambertMaterial({ vertexColors: true, fog: false })
    const shelf = createShelf(stage, paint)
    shelf.mesh.position.set(X0 + 0.002, 1.25, Z0 + 3.9)
    shelf.mesh.rotation.y = Math.PI / 2
    group.add(shelf.mesh)
    const solid = new Clay(!light, true)
    furnish(solid, light)
    group.add(solid.mesh(paint))
    yield

    // Ceiling and fan come off together when the room is seen from above.
    const lid = new Clay(false, true)
    lid.box('#e4dfd0', [X0 + WIDE / 2, HEIGHT + 0.05, Z0 + DEEP / 2], [WIDE + 0.2, 0.1, DEEP + 0.2])
    lid.rod('#c9c5ba', [X0 + FAN[0], HEIGHT, Z0 + FAN[1]], [X0 + FAN[0], HEIGHT - 0.3, Z0 + FAN[1]], 0.014)
    const ceiling = lid.mesh(paint)
    const blades = new Clay(false, true)
    blades.tube('#d9d3c3', 0, 0, -0.07, 0.03, 0.1, 0.11)
    for (let i = 0; i < 3; i++) blades.box('#cfc8b6', [Math.sin(i * 2.094) * 0.4, -0.02, Math.cos(i * 2.094) * 0.4], [0.13, 0.012, 0.62], [0.09, i * 2.094, 0])
    const fan = blades.mesh(paint)
    fan.position.set(X0 + FAN[0], HEIGHT - 0.3, Z0 + FAN[1])
    group.add(ceiling, fan)

    const panes = new Panes()
    panes.add([X0 - 0.045, WINDOW.y0, Z0 + WINDOW.z0], WINDOW.z1 - WINDOW.z0, [0, 1], WINDOW.y1 - WINDOW.y0, PANE.window, 3, 2)
    group.add(panes.mesh(tools.windows))
    yield

    // Things that glow each have a material, so a switch is one number.
    const glow = (colour: string) => new THREE.MeshBasicMaterial({ color: colour, vertexColors: true, fog: false })
    const tubeClay = new Clay(false)
    tubeClay.box('#ffffff', [X0 + 1.9, 2.47, Z0 + 0.065], [1.2, 0.035, 0.035])
    const tubeLight = tubeClay.mesh(glow('#f3f7ff'))
    const bulbClay = new Clay(false)
    bulbClay.ball('#ffffff', [X0 + TOYS.lamp[0] + 0.12, TABLE.top + 0.275, Z0 + TOYS.lamp[2] - 0.12], [0.05, 0.03, 0.05])
    bulbClay.ball('#ffffff', [X0 + TOYS.lamp[0] + 0.14, TABLE.top + 0.004, Z0 + TOYS.lamp[2] - 0.16], [0.2, 0.002, 0.2])
    const bulb = bulbClay.mesh(glow('#ffd9a0'))
    const stringClay = new Clay(false)
    const colours = ['#ffd27a', '#ff8f6b', '#8fd6ff', '#b6f09a', '#ffb3d1']
    const strung = light ? 14 : 26
    for (let i = 0; i <= strung; i++) {
      const t = i / strung
      const sag = Math.abs(Math.sin(t * Math.PI * 4)) * 0.16
      const [x, y, z] = t < 0.78 ? [0.15 + (t / 0.78) * (WIDE - 0.3), 2.62 - sag, 0.03] : [0.04, 2.62 - ((t - 0.78) / 0.22) * 0.55, 0.2 + ((t - 0.78) / 0.22) * 1.3]
      stringClay.ball(colours[i % colours.length], [X0 + x, y, Z0 + z], 0.022)
    }
    const fairy = stringClay.mesh(glow('#ffffff'))
    group.add(tubeLight, bulb, fairy)
    const lampLight = light ? null : new THREE.PointLight('#ffc98a', 0, 3.2, 1.6)
    if (lampLight) {
      lampLight.position.set(X0 + TOYS.lamp[0] + 0.2, TABLE.top + 0.3, Z0 + TOYS.lamp[2] - 0.15)
      group.add(lampLight)
    }
    yield

    const posters = wallOfPosters(room, light)
    rehang = posters.hang
    group.add(posters.mesh)

    // Loose things, each a mesh so it can move.
    const leaves = new Clay(false, true)
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9
      leaves.rod('#4f7a3a', [0, 0, 0], [Math.sin(a) * 0.05, 0.1 + i * 0.022, Math.cos(a) * 0.05], 0.005)
      leaves.ball(i % 2 ? '#4f9a4a' : '#3f8a57', [Math.sin(a) * 0.075, 0.12 + i * 0.024, Math.cos(a) * 0.075], [0.042, 0.012, 0.03], [0.3, a, 0.5])
    }
    const plant = leaves.mesh(paint)
    plant.position.set(X0 + TOYS.plant[0], TABLE.top + 0.1, Z0 + TOYS.plant[2])
    const clock = new Clay(false, true)
    clock.ball('#c93a30', [0, 0.055, 0], [0.05, 0.05, 0.03])
    clock.ball('#f1ede2', [0.012, 0.055, 0.014], [0.04, 0.04, 0.02])
    for (const side of [-1, 1]) {
      clock.ball(STEEL, [side * 0.032, 0.108, 0], 0.02)
      clock.rod('#3d4147', [side * 0.03, 0, 0], [side * 0.022, 0.02, 0], 0.005)
    }
    clock.box('#1d1d21', [0.03, 0.065, 0.03], [0.004, 0.036, 0.004], [0, 0, 0.5])
    clock.box('#1d1d21', [0.035, 0.05, 0.03], [0.004, 0.024, 0.004], [0, 0, -1.1])
    const alarmClock = clock.mesh(paint)
    alarmClock.position.set(X0 + TOYS.alarm[0], TABLE.top, Z0 + TOYS.alarm[2])
    alarmClock.rotation.y = 0.9
    const wood = new Clay(false, true)
    wood.box('#d9b27c', [0, 0.3, 0], [0.105, 0.56, 0.04])
    wood.rod('#27375c', [0, 0.58, 0], [0, 0.86, 0], 0.017)
    const bat = wood.mesh(paint)
    bat.position.set(X0 + TOYS.bat[0], 0.01, Z0 + 0.06)
    bat.rotation.set(0.1, 0.4, 0)
    const cloth = new Clay(false, true)
    // A t-shirt by its shoulders, a striped towel, and a checked lungi.
    cloth.box('#e8792b', [0, -0.33, 0.42], [0.012, 0.56, 0.4])
    for (const side of [-1, 1]) cloth.box('#e8792b', [0, -0.13, 0.42 + side * 0.25], [0.012, 0.2, 0.17], [side * 0.5, 0, 0])
    cloth.box('#f1ede2', [0.007, -0.07, 0.42], [0.004, 0.05, 0.14])
    cloth.box('#e9e4d6', [0, -0.34, 1.12], [0.012, 0.66, 0.36])
    for (const y of [-0.12, -0.2, -0.5, -0.58]) cloth.box('#3f8fc4', [0, y, 1.12], [0.014, 0.035, 0.36])
    cloth.box('#3d6b8a', [0, -0.4, 2.0], [0.012, 0.8, 0.7])
    for (let i = 1; i < 6; i++) cloth.box('#9fc4dc', [0, -0.4, 1.65 + i * 0.117], [0.014, 0.8, 0.012])
    for (let i = 1; i < 6; i++) cloth.box('#9fc4dc', [0, -i * 0.133, 2.0], [0.014, 0.012, 0.7])
    for (const z of [0.24, 0.6, 0.96, 1.28, 1.68, 2.32]) cloth.box('#e8792b', [0, -0.015, z], [0.02, 0.05, 0.015])
    const washing = cloth.mesh(paint)
    washing.position.set(X0 + WIDE - 0.12, 2.15, Z0 + 0.1)
    group.add(plant, alarmClock, bat, washing)

    const leaf = (side: number) => {
      const door = new Clay(false, true)
      const half = (ALMIRAH.x1 - ALMIRAH.x0) / 2
      door.box('#8a9a93', [side * half * 0.5, 1.0, 0], [half - 0.008, 1.86, 0.018])
      door.box('#74837c', [side * half * 0.5, 1.0, -0.011], [half - 0.12, 1.6, 0.006])
      door.box(STEEL, [side * (half - 0.06), 1.05, -0.022], [0.02, 0.14, 0.02])
      if (side > 0) door.box('#e8bf3a', [0.2, 1.5, -0.016], [0.09, 0.09, 0.004], [0, 0, 0.2])
      const mesh = door.mesh(paint)
      mesh.position.set(X0 + (side > 0 ? ALMIRAH.x0 : ALMIRAH.x1), 0.06, Z0 + ALMIRAH.z0 - 0.012)
      return mesh
    }
    const [leftDoor, rightDoor] = [leaf(1), leaf(-1)]
    group.add(leftDoor, rightDoor)
    yield

    const beyond = new Clay(false, true)
    reflection(beyond)
    const mirrorRoom = beyond.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, fog: false, color: '#c8d4da' }))
    const figure = createFigure(avatar)
    const twin = new THREE.Group()
    twin.scale.z = -1
    twin.add(figure.object)
    group.add(mirrorRoom, twin)
    const hidden: THREE.Object3D[] = [ceiling, fan, mirrorRoom, twin]
    if (!light) {
      const sheen = new THREE.Mesh(
        new THREE.PlaneGeometry(MIRROR.x1 - MIRROR.x0, MIRROR.y1 - MIRROR.y0).rotateY(Math.PI),
        new THREE.MeshBasicMaterial({ color: '#dff1ff', transparent: true, opacity: 0.09, depthWrite: false, fog: false }))
      sheen.position.set(X0 + (MIRROR.x0 + MIRROR.x1) / 2, (MIRROR.y0 + MIRROR.y1) / 2, Z0 + DEEP + 0.004)
      group.add(sheen)
      hidden.push(sheen)
    }

    // Where the afternoon comes in through the window.
    let sunlight: THREE.MeshBasicMaterial | null = null
    if (!light) {
      sunlight = new THREE.MeshBasicMaterial({ color: '#ffe9b8', transparent: true, opacity: 0, depthWrite: false, fog: false })
      const patch = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0.75, 0, 1.9, 2.3, 0, 2.5, 2.3, 0, 3.75, 0.75, 0, 3.15].map((v, i) => (i % 3 === 0 ? X0 + v : i % 3 === 2 ? Z0 + v : 0.004)), 3))
      patch.setIndex([0, 2, 1, 0, 3, 2])
      group.add(new THREE.Mesh(patch, sunlight))
    }

    let spin = 0
    let turning = room.fan ? 1 : 0
    const made: Scenery = {
      mirror: figure,
      roof: hidden,
      update(delta) {
        const { time } = stage
        relight()
        turning += ((room.fan ? 1 : 0) - turning) * Math.min(1, delta * 0.9)
        spin += delta * turning * (stage.still ? 1.2 : 13)
        fan.rotation.y = spin
        const breeze = stage.still ? 0 : turning
        washing.rotation.x = Math.sin(time * 2.1) * 0.035 * breeze
        washing.rotation.z = Math.sin(time * 1.3) * 0.05 * breeze

        const dark = 1 - host.light.day
        const lit = host.light.gain
        ;(tubeLight.material as THREE.MeshBasicMaterial).color.setScalar(room.light ? 1.15 * lit : 0.28 * lit * (1 - 0.6 * dark))
        ;(bulb.material as THREE.MeshBasicMaterial).color.set('#ffd9a0').multiplyScalar(room.lamp ? lit : 0)
        bulb.visible = room.lamp
        const twinkle = stage.still ? 1 : 0.86 + 0.14 * Math.sin(time * 2.3)
        ;(fairy.material as THREE.MeshBasicMaterial).color.setScalar(room.fairy ? lit * twinkle : 0.16 * lit)
        if (lampLight) lampLight.intensity = room.lamp ? lit * (0.5 + 1.6 * dark) : 0
        if (sunlight) sunlight.opacity = 0.2 * host.light.day * (1 - air.cloud) * (air.hour > 12 ? 1 : 0.45)

        const health = plantHealth(room.watered, stage.now())
        plant.rotation.z = (1 - health) * 0.75
        plant.scale.setScalar(0.8 + 0.3 * health)
        const ringing = time < alarm.until && !stage.still
        alarmClock.rotation.z = ringing ? Math.sin(time * 70) * 0.09 : 0
        alarmClock.position.y = TABLE.top + (ringing ? Math.abs(Math.sin(time * 35)) * 0.012 : 0)

        const near = Math.hypot(player.position.x - (X0 + 1.4), player.position.z - (Z0 + ALMIRAH.z0)) < 1.25
        doors.open += ((near || time < doors.until ? 1 : 0) - doors.open) * Math.min(1, delta * 5)
        leftDoor.rotation.y = doors.open * 1.75
        rightDoor.rotation.y = -doors.open * 1.75

        if (act.mood !== 'idle' && time > act.until) act.mood = 'idle'
        const swinging = act.mood === 'swing'
        bat.visible = !swinging
        const walking = act.mood === 'idle' && player.speed > 0.4
        twin.position.set(player.position.x, player.position.y + player.lift, 2 * (Z0 + DEEP) - player.position.z)
        figure.object.rotation.y = player.yaw + Math.PI
        figure.move(walking ? 'walk' : act.mood, time - act.since, time, Math.min(1, player.speed / 4.6))

        if (!player.enabled || player.seated) return
        const found = toyNear(player.position.x, player.position.z, player.yaw)
        if (!found) return
        offered.text = use[found.toy].text()
        offered.distance = found.distance
        offered.run = () => {
          use[found.toy].run()
          relight()
          keep()
        }
        stage.offer(offered)
      },
      dispose() {
        shelf.dispose()
        figure.dispose()
        rehang = null
        scenery = null
      },
    }
    scenery = made
    return made
  }

  host.add({
    id: ROOM_ID, room: ROOM, light: brightness, seats: SEATS,
    exit: { at: EXIT, text: 'go out', reach: 0.75 },
    arrive: ARRIVE, depart: DEPART, build,
  })

  const onAvatar = () => {
    avatar = savedAvatar().avatar
    scenery?.mirror?.set(avatar)
    if (indoors.id === ROOM_ID) perform('hop', 0.5)
  }
  window.addEventListener(CHANGED, onAvatar)

  // A small puff of dust where somebody new turns up, so arrivals are seen as well as read about.
  const known = new Set<number>()
  const puffs: { points: THREE.Points; since: number }[] = []
  const spare: THREE.Points[] = []
  let dust: THREE.PointsMaterial | null = null
  const puff = (x: number, y: number, z: number) => {
    if (stage.still || puffs.length >= 3) return
    dust ??= new THREE.PointsMaterial({ color: '#f1e6cf', size: 0.22, transparent: true, depthWrite: false })
    let points = spare.pop()
    if (!points) {
      const ring: number[] = []
      for (let i = 0; i < 14; i++) ring.push(Math.sin(i * 0.449) * (0.3 + (i % 3) * 0.08), (i % 4) * 0.06, Math.cos(i * 0.449) * (0.3 + (i % 3) * 0.08))
      points = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(ring, 3)), dust)
      points.frustumCulled = false
    }
    points.position.set(x, y + 0.08, z)
    stage.scene.add(points)
    puffs.push({ points, since: stage.time })
  }

  const dressing: Dressing = {
    wants: 'look',
    enter: instant => host.enter(ROOM_ID, instant),
    leave() {
      if (host.inside === ROOM_ID) host.leave()
    },
    get inside() {
      return host.inside === ROOM_ID
    },
    room,
    pin(what) {
      const pins = pinUp(room.pins, what)
      if (!pins) return false
      room.pins = pins
      keep()
      rehang?.()
      sound('paper')
      return true
    },
    unpin(slot) {
      if (!Number.isInteger(slot) || slot < 0 || slot >= WALL_SLOTS) return
      room.pins = takeDown(room.pins, slot)
      keep()
      rehang?.()
    },
    update() {
      const { remotes, time } = stage
      for (let i = puffs.length - 1; i >= 0; i--) {
        const { points, since } = puffs[i]
        const t = (time - since) / 0.9
        if (t >= 1 || indoors.hidden) {
          stage.scene.remove(points)
          spare.push(points)
          puffs.splice(i, 1)
          continue
        }
        points.scale.set(1 + t * 2.2, 1 + t * 3, 1 + t * 2.2)
        if (dust) dust.opacity = 0.7 * (1 - t)
      }
      if (known.size > remotes.size) for (const id of known) if (!remotes.has(id)) known.delete(id)
      if (known.size === remotes.size) return
      for (const [id, remote] of remotes) {
        if (known.has(id)) continue
        known.add(id)
        // Everyone already here when you arrive is not news.
        if (time > 3 && !indoors.hidden && remote.position.distanceToSquared(player.position) < 120 * 120) puff(remote.position.x, remote.position.y, remote.position.z)
      }
    },
    dispose() {
      window.removeEventListener(CHANGED, onAvatar)
      for (const { points } of puffs) stage.scene.remove(points)
      for (const points of [...spare, ...puffs.map(each => each.points)]) points.geometry.dispose()
      dust?.dispose()
      hosts.delete(stage)
    },
  }
  return dressing
}

const hosts = new WeakMap<Stage, Dressing>()

/** The one hostel room a world has. Add it to the world's systems so that it is updated; the page asks for it here too. */
export function dressingOf(stage: Stage): Dressing {
  const known = hosts.get(stage)
  if (known) return known
  const made = createDressing(stage)
  hosts.set(stage, made)
  // The outfit page may ask for it before its turn to start, and the world would never know it had it to put away.
  interiorOf(stage).whenGone(() => made.dispose?.())
  return made
}
