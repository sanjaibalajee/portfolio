import * as THREE from 'three'
import { random } from './geo'
import { flagAt, floorTiles, librarySheet, pictureAt, sheen, signAt, SPINES, type Sign } from './interior-library-art'
import { createBrightness, createGarden, daylit, TUBES, type Brightness } from './interior-library-glass'
import {
  AISLE, COLUMNS, CORNER, COURT, DARK, DIM, DOOR_TOP, DOORS, EAST, EAST_LIGHTS, FIXED, GLASS, HALL, HALL_LIGHTS, LEDGE, LINK, LOW, NOTE_SPOTS, PILLARS, PLAN, PORCH, PORCH_TOP, RACKS, RULES, SCREENS, SEAT_TOP, SIDE_WINDOW, STACK_ROOM, STACK_TOP, STACKS, TABLE, TABLE_TOP, TERMINALS, WINDOW, WINDOWS,
} from './interior-library-plan'
import { Mesher, type Region } from './interior-mesher'
import { createSpread } from './interior-library-seats'
import type { Box } from './interior-room'
import { PANE, Panes } from './interior-window'
import type { Tier } from './stage'

// Colours read off the photographs, with the yellow of the evening lamps taken out.
const WALL = '#f8ebc9'
const CEILING = '#faedd0'
const COLUMN = '#fbf0d2'
const SKIRT = '#a0977f'
const FOOT = '#a3947a'
const TILE = '#97876a'
const GLOSS_TILE = '#dedcc6'
const FRAME = '#1b1b1a'
const GRANITE = '#1a1916'
const LAMINATE = '#dfdbca'
const EDGE = '#c4bfad'
const BLACK = '#2a2c2f'
const MESH = '#3f4245'
const CHROME = '#a4a9ac'
const PLATE = '#9ba3aa'
const VENT = '#8a744a'
const BROWN = '#8d795a'
const RACK = '#474d4d'
const PANEL = '#6f7776'
const CREAM = '#e6e2d2'
const STEEL = '#aeb4b8'
const CASE_BLUE = '#2c5b93'
const COVER = ['#8c1c2b', '#1f4e79', '#c9a227', '#2f6b3f', '#5b3a7a', '#b5541c']

/** Ceilings that meet run this far into each other, or the dark shows through the seam as a row of dots. */
const LAP = 0.03

type Way = [number, number]
type Opening = { from: number; to: number; sill: number; head: number; /** Panes across and up, with a painted view; none for a plain hole. */ view?: [number, number] }
/** A window you can look out of: where its middle is, and which way is out. */
export type Window = { x: number; z: number; out: Way }

export type Scenery = {
  roof: THREE.Object3D[]
  windows: Window[]
  fans: THREE.InstancedMesh
  fanAt: [number, number, number][]
  /** The two glass doors to the stacks, hung at their west side. */
  doors: THREE.InstancedMesh
  tubes: THREE.MeshBasicMaterial
  bright: Brightness
  /** Leaves out what the camera cannot see. Once a frame. */
  look: (camera: THREE.PerspectiveCamera) => void
  dispose: () => void
}

/** A chair facing north, feet at the origin: black mesh back, black arms, and a chrome tube bent into front legs and runners. */
function chair(light: boolean) {
  const m = new Mesher()
  const top = SEAT_TOP
  m.box(BLACK, -0.23, top - 0.05, -0.23, 0.23, top, 0.2, light ? 'y-z+' : 'y-')
  // The back leans a little, so it is laid out by hand: front, back, top and the two edges.
  const back = (tint: string, x0: number, x1: number, y0: number, y1: number, thick: number) => {
    const lean = (y: number) => 0.2 + (y - 0.1) * 0.17
    const rise: [number, number, number] = [0, y1 - y0, lean(y1) - lean(y0)]
    for (const [z, way] of [[lean(y0) - thick, -1], [lean(y0) + thick, 1]]) m.face(tint, [x0, top + y0, z], [x1 - x0, 0, 0], rise, [0, 0, way])
    if (!light) for (const [x, way] of [[x0, -1], [x1, 1]]) m.face(tint, [x, top + y0, lean(y0) - thick], [0, 0, thick * 2], rise, [way, 0, 0])
    m.face(tint, [x0, top + y1, lean(y1) - thick], [x1 - x0, 0, 0], [0, 0, thick * 2], [0, 1, 0])
  }
  back(MESH, -0.21, 0.21, 0.1, 0.5, 0.012)
  for (const side of [-1, 1]) {
    const [x0, x1] = side < 0 ? [-0.28, -0.24] : [0.24, 0.28]
    m.box(BLACK, x0, top + 0.2, -0.12, x1, top + 0.235, 0.22, light ? 'y-z+z-' : 'z+')
    m.box(BLACK, x0, top - 0.04, -0.14, x1, top + 0.235, -0.105, light ? `y-y+z+x${side < 0 ? '+' : '-'}` : 'y-y+')
    if (!light) m.box(BLACK, x0, top - 0.05, -0.12, x1, top - 0.01, 0.2, 'z+z-')
    const [c0, c1] = side < 0 ? [-0.235, -0.21] : [0.21, 0.235]
    m.box(CHROME, c0, 0.02, -0.23, c1, top - 0.05, -0.205, light ? `y-y+z+x${side < 0 ? '+' : '-'}` : 'y-y+')
    m.box(CHROME, c0, 0, -0.23, c1, 0.025, 0.27, light ? `y-z+z-x${side < 0 ? '+' : '-'}` : 'y-z+z-')
  }
  m.box(CHROME, -0.21, 0, 0.245, 0.21, 0.025, 0.27, light ? 'y-x-x+z-' : 'y-x-x+')
  if (!light) {
    back(BLACK, -0.225, 0.225, 0.47, 0.51, 0.018)
    for (const x of [-0.225, 0.2]) back(BLACK, x, x + 0.025, 0, 0.47, 0.018)
  }
  return m.geometry()
}

/** The same chair from across the room: a seat, a back, two arms and the bent tube. */
function distantChair() {
  const m = new Mesher()
  const top = SEAT_TOP
  m.box(BLACK, -0.23, top - 0.05, -0.23, 0.23, top, 0.2, 'y-x-x+z+')
  for (const way of [-1, 1]) m.face(MESH, [-0.22, top + 0.06, 0.2], [0.44, 0, 0], [0, 0.45, 0.075], [0, 0, way])
  for (const side of [-1, 1]) {
    m.face(BLACK, [side * 0.26 - 0.02, top + 0.235, -0.14], [0.04, 0, 0], [0, 0, 0.36], [0, 1, 0])
    m.face(BLACK, [side * 0.28, top + 0.19, -0.14], [0, 0, 0.36], [0, 0.045, 0], [side, 0, 0])
    m.face(CHROME, [side * 0.22 - 0.013, 0, -0.23], [0.026, 0, 0], [0, top, 0], [0, 0, -1])
    m.face(CHROME, [side * 0.22 - 0.013, 0.025, -0.23], [0.026, 0, 0], [0, 0, 0.5], [0, 1, 0])
  }
  return m.geometry()
}

/** A white table with its corners cut off, on black legs that lean outwards. It lies along x. */
function table(light: boolean) {
  const m = new Mesher()
  const { long, wide, cut: [cl, cw] } = TABLE
  const low = TABLE_TOP - 0.03
  const rim: Way[] = [[-long + cl, -wide], [long - cl, -wide], [long, -wide + cw], [long, wide - cw], [long - cl, wide], [-long + cl, wide], [-long, wide - cw], [-long, -wide + cw]]
  rim.forEach(([ax, az], i) => {
    const [bx, bz] = rim[(i + 1) % 8]
    m.face(EDGE, [ax, low, az], [bx - ax, 0, bz - az], [0, 0.03, 0], [ax + bx, 0, az + bz])
  })
  m.box(BLACK, -0.86, low - 0.07, -0.42, 0.86, low, 0.42, 'y-y+')
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) for (const [ox, oz, nx, nz] of [[-0.03, -0.03, 0, -1], [-0.03, 0.03, 0, 1], [-0.03, -0.03, -1, 0], [0.03, -0.03, 1, 0]]) {
      m.face(BLACK, [s * 0.9 + ox, 0, t * 0.47 + oz], nx ? [0, 0, 0.06] : [0.06, 0, 0], [-s * 0.1, low - 0.05, -t * 0.09], [nx, 0, nz])
    }
    // The brace between each pair of legs.
    if (!light) for (const t of [-1, 1]) for (const way of [-1, 1]) m.face(BLACK, [s * 0.82, low - 0.34, 0], [0, 0, t * 0.05], [0, 0.28, t * 0.34], [way, 0, 0])
  }
  // The top is a flat shape with eight corners, which the mesher has no word for.
  const geometry = m.geometry()
  const colour = new THREE.Color(LAMINATE)
  const start = geometry.attributes.position.count
  const grow = (name: 'position' | 'normal' | 'color' | 'uv', size: number, more: number[]) => geometry.setAttribute(name, new THREE.Float32BufferAttribute([...geometry.attributes[name].array, ...more], size))
  grow('position', 3, rim.flatMap(([x, z]) => [x, TABLE_TOP, z]))
  grow('normal', 3, rim.flatMap(() => [0, 1, 0]))
  grow('color', 3, rim.flatMap(() => [colour.r, colour.g, colour.b]))
  grow('uv', 2, rim.flatMap(() => [0, 0]))
  const index = [...geometry.index!.array]
  for (let i = 1; i < 7; i++) index.push(start, start + i + 1, start + i)
  geometry.setIndex(index)
  return geometry
}

/** Three white blades round a hub, as in the photographs. The down-rod is part of the ceiling. */
function fan() {
  const m = new Mesher()
  m.box('#f3f3ee', -0.09, -0.06, -0.09, 0.09, 0.06, 0.09, '')
  const parts: THREE.BufferGeometry[] = [m.geometry().toNonIndexed()]
  const blade = new THREE.BoxGeometry(0.56, 0.012, 0.13).translate(0.36, 0, 0)
  for (let i = 0; i < 3; i++) {
    const part = blade.clone().rotateY((i * Math.PI * 2) / 3).toNonIndexed()
    part.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(part.attributes.position.count * 3).fill(0.93), 3))
    parts.push(part)
  }
  const merged = new THREE.BufferGeometry()
  for (const name of ['position', 'normal', 'color'] as const) merged.setAttribute(name, new THREE.Float32BufferAttribute(parts.flatMap(part => [...part.attributes[name].array]), 3))
  return merged
}

/** A glass door in a black frame, hung at the origin and shut along +x, with a sheet of paper stuck on both sides. */
function door(width: number) {
  const m = new Mesher()
  const bar = (x0: number, y0: number, x1: number, y1: number) => m.box(FRAME, x0, y0, -0.025, x1, y1, 0.025, '')
  bar(0, 0, 0.09, DOOR_TOP)
  bar(width - 0.09, 0, width, DOOR_TOP)
  bar(0.09, 0, width - 0.09, 0.14)
  bar(0.09, 0.94, width - 0.09, 1.06)
  bar(0.09, DOOR_TOP - 0.1, width - 0.09, DOOR_TOP)
  m.box('#f4f2ea', 0.32, 1.42, -0.03, 0.62, 1.84, 0.03, 'y-y+x-x+')
  for (const side of [-1, 1]) {
    const z = side * 0.032
    m.face('#23262b', [0.37, 1.76, z], [0.2, 0, 0], [0, 0.025, 0], [0, 0, side])
    m.face('#b3242c', [0.43, 1.64, z], [0.08, 0, 0], [0, 0.08, 0], [0, 0, side])
    for (let line = 0; line < 3; line++) m.face('#8b8d90', [0.36, 1.57 - line * 0.045, z], [0.22, 0, 0], [0, 0.018, 0], [0, 0, side])
    m.box(CHROME, width - 0.07, 0.98, side > 0 ? 0.025 : -0.07, width - 0.03, 1.02, side > 0 ? 0.07 : -0.025, '')
  }
  return m.geometry()
}

/** Builds the library into `group`, a room at a time. */
export function* buildLibrary(group: THREE.Group, glass: THREE.Material, tier: Tier): Generator<unknown, Scenery> {
  const light = tier === 'low'
  const next = random(2025)
  const [main, top, ground, print, tubes, shade] = Array.from({ length: 6 }, () => new Mesher())
  const panes = new Panes()
  const windows: Window[] = []
  const bright = createBrightness()
  const flip = ([u0, v0, u1, v1]: Region): Region => [u1, v0, u0, v1]

  /** A wall from a to b seen from the side `facing` points to, with holes in it. `skirt` leaves out the band along the foot. */
  const wall = (ax: number, az: number, bx: number, bz: number, facing: Way, height: number, openings: Opening[] = [], tint = WALL, skirt = true, from = 0) => {
    const length = Math.hypot(bx - ax, bz - az)
    const [dx, dz] = [(bx - ax) / length, (bz - az) / length]
    const [nx, nz] = facing
    const piece = (s0: number, s1: number, y0: number, y1: number, colour = tint, out = 0) => {
      if (s1 - s0 > 1e-3 && y1 - y0 > 1e-3) main.face(colour, [ax + dx * s0 + nx * out, y0, az + dz * s0 + nz * out], [dx * (s1 - s0), 0, dz * (s1 - s0)], [0, y1 - y0, 0], [nx, 0, nz])
    }
    let at = 0
    for (const { from: s0, to: s1, sill, head, view } of [...openings].sort((a, b) => a.from - b.from)) {
      piece(at, s0, from, height)
      piece(s0, s1, from, sill)
      piece(s0, s1, head, height)
      if (skirt && sill > 0.1) piece(at, s1, 0, 0.1, SKIRT, 0.012)
      else if (skirt) piece(at, s0, 0, 0.1, SKIRT, 0.012)
      if (view) {
        panes.add([ax + dx * s0 - nx * 0.12, sill, az + dz * s0 - nz * 0.12], s1 - s0, [dx, dz], head - sill, PANE.window, ...view)
        if (sill < 1.3) windows.push({ x: ax + dx * (s0 + s1) / 2, z: az + dz * (s0 + s1) / 2, out: [-nx, -nz] })
        if (!light) for (const [s, way] of [[s0, 1], [s1, -1]]) main.face(WALL, [ax + dx * s - nx * 0.12, sill, az + dz * s - nz * 0.12], [nx * 0.12, 0, nz * 0.12], [0, head - sill, 0], [dx * way, 0, dz * way])
        main.face(WALL, [ax + dx * s0 - nx * 0.12, sill, az + dz * s0 - nz * 0.12], [dx * (s1 - s0), 0, dz * (s1 - s0)], [nx * 0.12, 0, nz * 0.12], [0, 1, 0])
      }
      at = s1
    }
    piece(at, length, from, height)
    if (skirt) piece(at, length, 0, 0.1, SKIRT, 0.012)
  }
  const square = (from: number, sill = 1, view: [number, number] = [2, 2]): Opening => ({ from, to: from + 1.5, sill, head: 2.6, view })
  const floor = ({ x0, x1, z0, z1 }: Box, tint = TILE, size = 0.6) => ground.face(tint, [x0, 0, z0], [x1 - x0, 0, 0], [0, 0, z1 - z0], [0, 1, 0], [0, 0, (x1 - x0) / size, (z1 - z0) / size])
  const ceiling = ({ x0, x1, z0, z1 }: Box, y: number, tint = CEILING) => top.face(tint, [x0 - LAP, y, z0 - LAP], [x1 - x0 + LAP * 2, 0, 0], [0, 0, z1 - z0 + LAP * 2], [0, -1, 0])
  const sign = (name: Sign, at: [number, number, number], u: [number, number, number], height: number, facing: [number, number, number]) => print.face('#ffffff', at, u, [0, height, 0], facing, signAt(name))
  /** A soft dark patch on the floor, so that what stands there stands there. */
  const shadow = (x0: number, x1: number, z0: number, z1: number, grow = 0.3) => shade.face('#000000', [x0 - grow, 0.008, z0 - grow], [x1 - x0 + grow * 2, 0, 0], [0, 0, z1 - z0 + grow * 2], [0, 1, 0], [0, 0, 1, 1])
  /** Shelves of spines on one face of a rack or a case, from `from` along `u`. */
  const shelves = (from: [number, number, number], u: Way, length: number, facing: [number, number, number], kinds: readonly number[], levels = 5, rise = 0.39, tint = '#ffffff') => {
    const spans = Math.max(1, Math.round(length / (light ? 1.8 : 1.4)))
    const span = length / spans
    for (let level = 0; level < levels; level++) for (let i = 0; i < spans; i++) {
      const region = pictureAt(SPINES[kinds[Math.floor(next() * kinds.length)]])
      print.face(tint, [from[0] + u[0] * span * i, from[1] + 0.145 + level * rise, from[2] + u[1] * span * i], [u[0] * span, 0, u[1] * span], [0, rise - 0.05, 0], facing, next() < 0.5 ? region : flip(region))
    }
  }
  /** A round column with a tiled foot. */
  const column = ([x, z]: Way, r: number, height: number, foot: number) => {
    const sides = light ? 10 : 16
    for (let i = 0; i < sides; i++) {
      const [a, b] = [(i / sides) * Math.PI * 2, ((i + 1) / sides) * Math.PI * 2]
      const middle = (a + b) / 2
      const face = (tint: string, radius: number, y0: number, y1: number) => main.face(tint, [x + Math.cos(a) * radius, y0, z + Math.sin(a) * radius], [(Math.cos(b) - Math.cos(a)) * radius, 0, (Math.sin(b) - Math.sin(a)) * radius], [0, y1 - y0, 0], [Math.cos(middle), 0, Math.sin(middle)])
      face(COLUMN, r, foot, height)
      face(FOOT, r + 0.02, 0, foot)
    }
    shadow(x - r, x + r, z - r, z + r, 0.22)
  }
  /** Black steel round and across an opening: posts at each of `posts`, rails at each of `rails`, `along` the wall from its corner. */
  const lattice = (x: number, z: number, [dx, dz]: Way, posts: number[], rails: number[], wide: number, deep: number, tint = FRAME, both = false) => {
    const [first, last] = [posts[0], posts[posts.length - 1]]
    const bar = (s0: number, s1: number, y0: number, y1: number, skip: string) => {
      const [x0, x1, z0, z1] = dx ? [x + s0, x + s1, z - deep / 2, z + deep / 2] : [x - deep / 2, x + deep / 2, z + s0, z + s1]
      main.box(tint, x0, y0, z0, x1, y1, z1, skip)
    }
    for (const s of posts) bar(s - wide / 2, s + wide / 2, rails[0], rails[rails.length - 1], 'y-y+')
    for (const y of rails) bar(first, last, y - wide / 2, y + wide / 2, (dx ? 'x-x+' : 'z-z+') + (both ? '' : 'y+'))
  }
  const evenly = (length: number, count: number) => Array.from({ length: count + 1 }, (_, i) => (length * i) / count)

  // The reading room: plain white walls round the outside.
  wall(HALL.x0, HALL.z0, PORCH.x0, HALL.z0, [0, 1], LOW)
  wall(PORCH.x0, HALL.z0, PORCH.x1, HALL.z0, [0, 1], LOW, [], WALL, false, PORCH_TOP)
  wall(PORCH.x1, HALL.z0, GLASS.x0, HALL.z0, [0, 1], LOW)
  wall(PORCH.x0, PORCH.z0, PORCH.x0, PORCH.z1, [1, 0], PORCH_TOP)
  wall(PORCH.x1, PORCH.z0, PORCH.x1, PORCH.z1, [-1, 0], PORCH_TOP)
  wall(PORCH.x0, PORCH.z0, PORCH.x1, PORCH.z0, [0, 1], PORCH_TOP)
  panes.add([PORCH.x0 + 0.5, 0.04, PORCH.z0 + 0.02], 3, [1, 0], 2.2, PANE.door, 2, 1)
  lattice(PORCH.x0 + 0.5, PORCH.z0 + 0.04, [1, 0], [0, 1.5, 3], [0.03, 1, 2.26], 0.08, 0.06)
  wall(CORNER.x0, CORNER.z0, CORNER.x1, CORNER.z0, [0, 1], LOW)
  // Two high black windows over the journals, as in the college's picture.
  wall(CORNER.x0, CORNER.z0, CORNER.x0, CORNER.z1, [1, 0], LOW, [{ from: 1, to: 2.4, sill: 2.15, head: 2.75, view: [3, 1] }, { from: 3.6, to: 5, sill: 2.15, head: 2.75, view: [3, 1] }])
  wall(LINK.x0, LINK.z1, LINK.x1, LINK.z1, [0, -1], LOW)
  wall(EAST.x0, EAST.z0, EAST.x1, EAST.z0, [0, 1], LOW, [square(1.2), square(5.9)])
  wall(EAST.x1, EAST.z0, EAST.x1, EAST.z1, [-1, 0], LOW, [2, 6, 10, 14, 18].map(from => square(from)))
  wall(EAST.x0, EAST.z1, EAST.x1, EAST.z1, [0, -1], LOW)
  wall(EAST.x0, LINK.z1, EAST.x0, EAST.z1, [1, 0], LOW)
  for (const box of [HALL, CORNER, LINK, EAST, PORCH]) floor(box)
  for (const box of [HALL, CORNER, LINK, EAST]) ceiling(box, LOW)
  ceiling(PORCH, PORCH_TOP)
  yield

  // The notice wall: the same holes seen from both sides, and a hand's depth of wall between.
  const holes = [...WINDOWS.map(({ x0, x1 }) => ({ x0, x1, sill: WINDOW.sill, head: WINDOW.head })), ...DOORS.map(({ x0, x1 }) => ({ x0, x1, sill: 0, head: DOOR_TOP }))]
  const openings = holes.map(({ x0, x1, sill, head }) => ({ from: x0 - HALL.x0, to: x1 - HALL.x0, sill, head }))
  wall(HALL.x0, HALL.z1, HALL.x1, HALL.z1, [0, -1], LOW, openings, WALL, false)
  wall(STACKS.x0, STACKS.z0, STACKS.x1, STACKS.z0, [0, 1], STACK_ROOM, openings)
  const deep = STACKS.z0 - HALL.z1
  for (const { x0, x1, sill, head } of holes) {
    main.face(WALL, [x0, sill, HALL.z1], [0, 0, deep], [0, head - sill, 0], [1, 0, 0])
    main.face(WALL, [x1, sill, HALL.z1], [0, 0, deep], [0, head - sill, 0], [-1, 0, 0])
    main.face(WALL, [x0, head, HALL.z1], [x1 - x0, 0, 0], [0, 0, deep], [0, -1, 0])
    if (sill) main.face(WALL, [x0, sill, HALL.z1], [x1 - x0, 0, 0], [0, 0, deep], [0, 1, 0])
    else floor({ x0, x1, z0: HALL.z1, z1: STACKS.z0 })
    // The raised white surround.
    const [out, edge] = [HALL.z1 - 0.045, 0.13]
    main.box(COLUMN, x0 - edge, head, out, x1 + edge, head + edge, HALL.z1, 'z+')
    main.box(COLUMN, x0 - edge, sill, out, x0, head, HALL.z1, 'z+y-y+')
    main.box(COLUMN, x1, sill, out, x1 + edge, head, HALL.z1, 'z+y-y+')
    // The glass takes some of the light out of the room behind it.
    shade.face('#000000', [x0, sill, HALL.z1 + 0.13], [x1 - x0, 0, 0], [0, head - sill, 0], [0, 0, -1], [0.5, 0.5, 0.5, 0.5])
    if (sill) lattice(x0 + 0.03, HALL.z1 + 0.12, [1, 0], [0, (x1 - x0 - 0.06) / 2, x1 - x0 - 0.06], [sill + 0.03, (sill + head) / 2, head - 0.03], 0.065, 0.06, FRAME, true)
  }
  for (const { x0, x1 } of LEDGE) {
    main.box(GRANITE, x0, 0, HALL.z1 - 0.33, x1, 0.51, HALL.z1, 'y-z+')
    shadow(x0, x1, HALL.z1 - 0.4, HALL.z1, 0.25)
  }
  for (const { x0, x1 } of DOORS) for (let i = 0; i < 5; i++) {
    const x = (x0 + x1) / 2 + (i - 2) * 0.43
    main.box(PLATE, x - 0.095, 2.41, HALL.z1 - 0.02, x + 0.095, 2.6, HALL.z1, 'z+')
    main.face('#dfe2e0', [x - 0.045, 2.46, HALL.z1 - 0.022], [0.09, 0, 0], [0, 0.09, 0], [0, 0, -1])
  }
  print.face('#ffffff', [RULES.x0, 1.17, HALL.z1 - 0.014], [RULES.x1 - RULES.x0, 0, 0], [0, 1.56, 0], [0, 0, -1], pictureAt('rules'))
  if (!light) for (const [x, y] of [[-54.62, 1.5], [-61.3, 1.55], [-63.35, 1.2], [-52.4, 0.35]]) main.box('#f6f4ea', x - 0.05, y, HALL.z1 - 0.018, x + 0.05, y + 0.09, HALL.z1, 'z+')
  yield

  // The wall at the east end: the dark doorway in its brown frame, a window, and the room behind them with the light off.
  const side = { from: SIDE_WINDOW.from - LINK.z1, to: SIDE_WINDOW.to - LINK.z1, sill: WINDOW.sill, head: WINDOW.head }
  const dark = { from: DARK.from - LINK.z1, to: DARK.to - LINK.z1, sill: 0, head: DARK.top }
  wall(HALL.x1, LINK.z1, HALL.x1, HALL.z1, [-1, 0], LOW, [side, dark])
  const [unlit, unlitWall] = ['#3b3830', '#5a564a']
  wall(DIM.x0, DIM.z0, DIM.x0, DIM.z1, [1, 0], LOW, [{ ...side, from: side.from - 0.3, to: side.to - 0.3 }, { ...dark, from: dark.from - 0.3, to: dark.to - 0.3 }], unlitWall)
  wall(DIM.x1, DIM.z0, DIM.x1, DIM.z1, [-1, 0], LOW, [], unlitWall)
  wall(DIM.x0, DIM.z0, DIM.x1, DIM.z0, [0, 1], LOW, [], unlitWall)
  wall(DIM.x0, DIM.z1, DIM.x1, DIM.z1, [0, -1], LOW, [], unlitWall)
  floor(DIM, '#575040')
  floor({ x0: HALL.x1, x1: DIM.x0, z0: DARK.from, z1: DARK.to }, '#8b8069')
  ceiling(DIM, LOW, unlit)
  for (const z of [DARK.from, DARK.to]) main.box(BROWN, HALL.x1 - 0.03, 0, z - 0.09, DIM.x0, DARK.top + 0.1, z + 0.09, 'y-x+')
  main.box(BROWN, HALL.x1 - 0.03, DARK.top, DARK.from, DIM.x0, DARK.top + 0.1, DARK.to, 'x+z-z+')
  lattice(HALL.x1 + 0.12, SIDE_WINDOW.from + 0.03, [0, 1], [0, 0.82, 1.64], [0.63, 1.6, 2.57], 0.065, 0.06, FRAME, true)
  for (const [y0, z0] of [[0.6, SIDE_WINDOW.from - 0.13], [0.6, SIDE_WINDOW.to]] as const) main.box(COLUMN, HALL.x1 - 0.045, y0, z0, HALL.x1, 2.73, z0 + 0.13, 'x+y-')
  main.box(COLUMN, HALL.x1 - 0.045, 2.6, SIDE_WINDOW.from, HALL.x1, 2.73, SIDE_WINDOW.to, 'x+z-z+')
  for (const z of [SIDE_WINDOW.from + 0.3, SIDE_WINDOW.from + 1.12]) print.face('#ffffff', [HALL.x1 + 0.085, 1.72, z], [0, 0, 0.27], [0, 0.38, 0], [-1, 0, 0], pictureAt('notice'))

  // The barred glass and the bamboo court: low walls, thick black posts and rails. What is seen through them is one painted mesh.
  const [sill, middle, upper, head] = GLASS.rails
  const long = GLASS.x1 - GLASS.x0
  const turn = GLASS.z - GLASS.turn
  main.box(WALL, GLASS.x0, 0, GLASS.z - 0.12, GLASS.x1, sill, GLASS.z + 0.02, 'y-z-x-')
  main.box(WALL, GLASS.x1 - 0.12, 0, GLASS.turn, GLASS.x1 + 0.02, sill, GLASS.z, 'y-x-')
  lattice(GLASS.x0, GLASS.z, [1, 0], evenly(long, 10), [sill, middle, upper, head], 0.085, 0.1)
  lattice(GLASS.x1, GLASS.turn, [0, 1], evenly(turn, 7), [sill, middle, upper, head], 0.085, 0.1)
  main.box(WALL, COURT.x - 0.1, 0, COURT.z, COURT.x + 0.02, COURT.sill, COURT.south, 'y-x-')
  main.box(WALL, COURT.west, 0, COURT.z - 0.02, COURT.x + 0.02, COURT.sill, COURT.z + 0.1, 'y-z+')
  lattice(COURT.x, COURT.z, [0, 1], evenly(COURT.south - COURT.z, 6), [COURT.sill, 1.95, head], 0.07, 0.09)
  lattice(COURT.west, COURT.z, [1, 0], evenly(COURT.x - COURT.west, 5), [COURT.sill, 1.95, head], 0.07, 0.09)
  windows.push({ x: -57.9, z: GLASS.z, out: [0, -1] }, { x: -53.3, z: GLASS.z, out: [0, -1] }, { x: -48.7, z: GLASS.z, out: [0, -1] }, { x: GLASS.x1, z: 195.2, out: [-1, 0] })
  for (const at of COLUMNS) column(at, 0.215, LOW, 0.12)
  yield

  // The stacks: racks end-on to the aisle, round columns, a beam along them and more across.
  const gaps = [1, 3, 5, 7, 9, 11].map(gap => RACKS.from + (gap + 0.5) * RACKS.pitch - 0.55 - STACKS.x0)
  wall(STACKS.x0, STACKS.z1, STACKS.x1, STACKS.z1, [0, -1], STACK_ROOM, gaps.map(from => ({ from, to: from + 1.1, sill: 0.9, head: 2.5, view: [2, 2] as [number, number] })))
  windows.length -= gaps.length
  wall(STACKS.x0, STACKS.z0, STACKS.x0, STACKS.z1, [1, 0], STACK_ROOM)
  // The one window in the photographs: nearly square, at the far end of the aisle.
  wall(STACKS.x1, STACKS.z0, STACKS.x1, STACKS.z1, [-1, 0], STACK_ROOM, [{ from: 5.5, to: 7.1, sill: 1, head: 2.7, view: [4, 2] }])
  floor(STACKS, GLOSS_TILE, 0.8)
  ceiling(STACKS, STACK_ROOM, '#eef0e6')
  for (const [x, z] of PILLARS) {
    column([x, z], 0.25, STACK_ROOM - 0.3, 0.14)
    top.box('#eef0e6', x - 0.17, STACK_ROOM - 0.32, STACKS.z0, x + 0.17, STACK_ROOM, STACKS.z1, 'y+z-z+')
  }
  top.box('#eef0e6', STACKS.x0, STACK_ROOM - 0.32, PILLARS[0][1] - 0.17, STACKS.x1, STACK_ROOM, PILLARS[0][1] + 0.17, 'y+x-x+')
  for (const [i, rack] of PLAN.stacks.entries()) {
    const { x0, x1, z0, z1, north } = rack
    if (i % 7 === 6) yield
    const x = (x0 + x1) / 2
    const [inner, outer] = north ? [z1, z0] : [z0, z1]
    const face = north ? 1 : -1
    const board = (tint: string, at: number, y0: number, y1: number, skip: string) => main.box(tint, x0, y0, Math.min(at, at - 0.03 * face), x1, y1, Math.max(at, at - 0.03 * face), skip)
    // On a phone the ends of a rack are only as thick as they look from the aisle.
    const thin = `y-y+${north ? 'z-' : 'z+'}`
    board(PANEL, inner, 0.06, STACK_TOP, light ? thin : 'y-')
    board(PANEL, outer + 0.03 * face, 0.06, STACK_TOP, light ? `y-y+${north ? 'z+' : 'z-'}` : 'y-')
    main.box(RACK, x0, STACK_TOP - 0.03, z0, x1, STACK_TOP, z1, light ? 'y-z-z+' : 'z-z+')
    for (let level = 0; level < 5; level++) main.box(RACK, x0, 0.11 + level * 0.39, z0, x1, 0.145 + level * 0.39, z1, light ? 'y-y+z-z+' : 'y-z-z+')
    if (!light) for (let bay = 1; bay < 4; bay++) for (const at of [x0, x1 - 0.03]) main.box(RACK, at, 0, z0 + bay * 0.9 - 0.02, at + 0.03, STACK_TOP, z0 + bay * 0.9 + 0.02, 'y-y+')
    const kinds = north ? [0, 1, 3, 0] : rack.row < 8 ? [2, 2, 2, 3] : [1, 0, 3]
    shelves([x0 + 0.03, 0, z0 + 0.03], [0, 1], z1 - z0 - 0.06, [-1, 0, 0], kinds)
    shelves([x1 - 0.03, 0, z0 + 0.03], [0, 1], z1 - z0 - 0.06, [1, 0, 0], kinds)
    // The white label at eye height on the end of the rack.
    main.face('#f2f1ea', [x - 0.1, 1.42, inner + 0.004 * face], [0.2, 0, 0], [0, 0.13, 0], [0, 0, face])
    if (!north && NOTE_SPOTS.includes(rack.row)) main.box('#fbf8ec', x1 - 0.04, 1.26, 226.37, x1 + 0.03, 1.35, 226.43, '')
    const from = north ? inner : inner - 0.44
    for (const way of [-1, 1]) print.face('#ffffff', [x + way * 0.006, STACK_TOP - 0.02, from], [0, 0, 0.44], [0, 0.17, 0], [way, 0, 0], flagAt(rack.flag))
  }
  shadow(STACKS.x0 + 1, STACKS.x1 - 1.4, STACKS.z0 + 1.6, AISLE.z0 - 0.1, 0.2)
  shadow(STACKS.x0 + 1, STACKS.x1 - 1.4, AISLE.z1 + 0.1, STACKS.z1, 0.2)
  yield

  // What lies on the tables, and the shade under them.
  for (const { x0, x1, z0, z1 } of PLAN.tables) shadow(x0, x1, z0, z1, 0.45)
  PLAN.chairs.forEach((seat, i) => {
    if (next() > 0.3) return
    const [fx, fz] = [-Math.sin(seat.yaw), -Math.cos(seat.yaw)]
    const [cx, cz] = [seat.x + fx * 0.56, seat.z + fz * 0.56]
    const y = TABLE_TOP + 0.004
    if (i % 3 === 0) return void main.box(COVER[i % COVER.length], cx - 0.1, y, cz - 0.13, cx + 0.1, y + 0.03 + next() * 0.05, cz + 0.13, 'y-')
    print.face('#ffffff', [cx - fz * 0.19 - fx * 0.13, y, cz + fx * 0.19 - fz * 0.13], [fz * 0.38, 0, -fx * 0.38], [fx * 0.26, 0, fz * 0.26], [0, 1, 0], pictureAt('book'))
  })
  yield

  // Everything that stands by itself.
  const fixed = Object.fromEntries(FIXED.map(([name, x0, x1, z0, z1, height]) => [name, { x0, x1, z0, z1, top: height }]))
  for (const [name, { x0, x1, z0, z1 }] of Object.entries(fixed)) if (name !== 'cases' && name !== 'cupboards') shadow(x0, x1, z0, z1, 0.18)
  const legs = (name: string, tint = LAMINATE) => {
    const { x0, x1, z0, z1, top: height } = fixed[name]
    main.box(tint, x0, height - 0.04, z0, x1, height, z1, light ? 'y-' : '')
    for (const x of [x0 + 0.04, x1 - 0.09]) for (const z of [z0 + 0.04, z1 - 0.09]) main.box(BLACK, x, 0, z, x + 0.05, height - 0.04, z + 0.05, 'y+y-')
    return fixed[name]
  }
  const register = legs('register')
  print.face('#ffffff', [register.x0 + 0.3, register.top + 0.004, register.z0 + 0.14], [0.7, 0, 0], [0, 0, 0.46], [0, 1, 0], pictureAt('register'))

  const bags = fixed.bags
  main.box(PANEL, bags.x0, 0.1, bags.z0, bags.x1, bags.top, bags.z0 + 0.03, 'y-z-')
  for (let row = 0; row <= 4; row++) main.box(RACK, bags.x0, 0.1 + row * 0.45, bags.z0, bags.x1, 0.13 + row * 0.45, bags.z1, light ? 'y-z-' : 'z-')
  for (let col = 0; col <= 6; col++) main.box(RACK, bags.x0 + col * 0.495, 0.1, bags.z0, bags.x0 + col * 0.495 + 0.03, bags.top, bags.z1, 'y-y+z-')
  for (let i = 0; i < 24; i++) {
    if (next() < 0.4) continue
    const [x, y] = [bags.x0 + 0.07 + (i % 6) * 0.495, 0.13 + Math.floor(i / 6) * 0.45]
    main.box(['#1d1f22', '#27375c', '#3b2f2a', '#5d6b3a'][i % 4], x, y, bags.z0 + 0.05, x + 0.3 + next() * 0.08, y + 0.26 + next() * 0.1, bags.z1 - 0.04, 'y-z-')
  }
  sign('leave bags here', [bags.x0 + 0.9, 2.1, bags.z0 + 0.012], [1.2, 0, 0], 0.3, [0, 0, 1])

  const counter = fixed.counter
  main.box('#e2ddcc', counter.x0, 0, counter.z0, counter.x1, counter.top - 0.04, counter.z1, 'y-y+')
  main.box(GRANITE, counter.x0 - 0.05, counter.top - 0.04, counter.z0 - 0.05, counter.x1 + 0.05, counter.top, counter.z1 + 0.05, '')
  for (let i = 0; i < 4; i++) main.box(COVER[i], counter.x1 - 0.7, counter.top + i * 0.04, counter.z0 + 0.12, counter.x1 - 0.4, counter.top + (i + 1) * 0.04, counter.z0 + 0.36, 'y-')
  main.box(BLACK, counter.x0 + 0.75, counter.top, counter.z0 + 0.3, counter.x0 + 1.25, counter.top + 0.36, counter.z0 + 0.34, 'y-')
  sign('issue & return', [counter.x0 + 1.1, 0.42, counter.z0 - 0.012], [1.6, 0, 0], 0.4, [0, 0, -1])
  const kiosk = fixed.kiosk
  main.box(CREAM, kiosk.x0, 0, kiosk.z0 + 0.12, kiosk.x1, 1, kiosk.z1, 'y-')
  main.face(BLACK, [kiosk.x0, 1, kiosk.z0 + 0.12], [0.5, 0, 0], [0, kiosk.top - 1, 0.2], [0, 1, -1])
  print.face('#ffffff', [kiosk.x0 + 0.06, 1.03, kiosk.z0 + 0.132], [0.38, 0, 0], [0, 0.28, 0.16], [0, 1, -1], pictureAt('screenA'))
  main.box(CREAM, kiosk.x0, 1, kiosk.z0 + 0.32, kiosk.x1, kiosk.top, kiosk.z1, 'y-')
  for (const name of ['gateWest', 'gateEast']) {
    const { x0, x1, z0, z1, top: height } = fixed[name]
    const x = (x0 + x1) / 2
    main.box('#d5d8d8', x - 0.04, 0, z0, x + 0.04, height, z1, 'y-')
    main.box('#5f676b', x - 0.1, 0, z0 - 0.04, x + 0.1, 0.07, z1 + 0.04, 'y-')
    main.box('#5c6f86', x - 0.043, 0.3, z0 + 0.14, x + 0.043, height - 0.2, z1 - 0.14, 'y-y+z-z+')
  }

  const terminal = (x: number, y: number, z: number, facing: Way, picture: 'screenA' | 'screenB') => {
    const [fx, fz] = facing
    const [hx, hz] = fx ? [0.02, 0.24] : [0.24, 0.02]
    main.box(BLACK, x - hx, y + 0.1, z - hz, x + hx, y + 0.42, z + hz, light ? 'y-' : '')
    main.box(BLACK, x - 0.05, y, z - 0.05, x + 0.05, y + 0.1, z + 0.05, 'y-y+')
    const u: [number, number, number] = fx ? [0, 0, 0.44] : [0.44, 0, 0]
    print.face('#ffffff', [x + fx * 0.024 - u[0] / 2, y + 0.12, z + fz * 0.024 - u[2] / 2], u, [0, 0.28, 0], [fx, 0, fz], pictureAt(picture))
    const [kx, kz] = [x + fx * 0.3, z + fz * 0.3]
    main.box(BLACK, kx - (fx ? 0.07 : 0.2), y, kz - (fx ? 0.2 : 0.07), kx + (fx ? 0.07 : 0.2), y + 0.02, kz + (fx ? 0.2 : 0.07), 'y-')
  }
  const catalogue = legs('catalogue')
  for (const z of TERMINALS) terminal(catalogue.x0 + 0.2, catalogue.top, z, [1, 0], 'screenA')
  sign('catalogue', [COURT.x + 0.06, 0.8, 211.75], [0, 0, 0.9], 0.225, [1, 0, 0])
  const computers = legs('computers')
  SCREENS.forEach((x, i) => terminal(x, computers.top, computers.z1 - 0.2, [0, -1], i % 2 ? 'screenB' : 'screenA'))
  sign('digital library', [-42.2, 2.3, EAST.z1 - 0.012], [1.8, 0, 0], 0.45, [0, 0, -1])

  // Cream racks with the journals facing out on five sloping shelves.
  const display = (name: string, facing: Way, bays: number) => {
    const { x0, x1, z0, z1, top: height } = fixed[name]
    const across = facing[0] ? z1 - z0 : x1 - x0
    const [bx, bz] = [facing[0] ? x0 : x0, z0]
    main.box(CREAM, x0, height - 0.04, z0, x1, height, z1, 'y-')
    for (let bay = 0; bay <= bays; bay++) {
      const s = (bay / bays) * (across - 0.03)
      if (facing[0]) main.box(CREAM, x0, 0, bz + s, x1, height - 0.04, bz + s + 0.03, 'y-y+x-')
      else main.box(CREAM, bx + s, 0, z0, bx + s + 0.03, height - 0.04, z1, 'y-y+z-')
    }
    const pairs = Math.max(1, Math.round(bays / 2))
    for (let tier = 0; tier < 5; tier++) {
      const y = 0.1 + tier * 0.355
      for (let i = 0; i < pairs; i++) {
        const s = (i / pairs) * across
        const region = pictureAt('journals')
        const at: [number, number, number] = facing[0] ? [x1 - 0.05, y, z0 + s] : [x0 + s, y, z1 - 0.05]
        print.face('#ffffff', at, facing[0] ? [0, 0, across / pairs] : [across / pairs, 0, 0], [-facing[0] * 0.2, 0.31, -facing[1] * 0.2], [facing[0], 0.4, facing[1]], (tier + i) % 2 ? flip(region) : region)
      }
      if (facing[0]) main.box(CREAM, x1 - 0.06, y - 0.03, z0, x1, y + 0.03, z1, 'y-x-z-z+')
      else main.box(CREAM, x0, y - 0.03, z1 - 0.06, x1, y + 0.03, z1, 'y-z-x-x+')
    }
  }
  display('journals', [1, 0], 7)
  display('arrivals', [0, 1], 2)
  sign('new arrivals', [-80.25, 2.05, CORNER.z0 + 0.012], [1.2, 0, 0], 0.3, [0, 0, 1])
  sign('periodicals', [CORNER.x0 + 0.012, 2.3, 206.9], [0, 0, 1.2], 0.3, [1, 0, 0])

  const trolley = fixed.trolley
  for (const y of [0.25, 0.62, 0.98]) main.box(STEEL, trolley.x0, y, trolley.z0, trolley.x1, y + 0.02, trolley.z1, light ? 'y-' : '')
  for (const x of [trolley.x0, trolley.x1 - 0.03]) for (const z of [trolley.z0, trolley.z1 - 0.03]) main.box(STEEL, x, 0.05, z, x + 0.03, 1, z + 0.03, 'y-y+')
  for (let i = 0; i < 9; i++) main.box(COVER[i % COVER.length], trolley.x0 + 0.05 + i * 0.09, 0.27 + (i % 2) * 0.37, trolley.z0 + 0.06, trolley.x0 + 0.12 + i * 0.09, 0.5 + (i % 2) * 0.37 - next() * 0.06, trolley.z1 - 0.1, 'y-')
  const cooler = fixed.cooler
  main.box(STEEL, cooler.x0, 0, cooler.z0, cooler.x1, cooler.top, cooler.z1, 'y-z-')
  main.box('#7f868b', cooler.x0 - 0.01, 0.75, cooler.z1, cooler.x1 + 0.01, 0.78, cooler.z1 + 0.05, '')
  main.box('#d8dde0', cooler.x0 + 0.24, 0.78, cooler.z1 + 0.005, cooler.x0 + 0.31, 0.87, cooler.z1 + 0.045, 'y-')
  legs('endtable', '#3b3530')
  // What the dark room holds: blue-framed cases down one side, a steel cupboard, the xerox machine.
  const copier = fixed.copier
  main.box('#75756f', copier.x0, 0, copier.z0, copier.x1, copier.top - 0.08, copier.z1, 'y-')
  main.box('#26282a', copier.x0 - 0.03, copier.top - 0.08, copier.z0, copier.x1 + 0.03, copier.top, copier.z1 + 0.03, 'y-')
  const cases = fixed.cases
  main.box('#34506f', cases.x0, 0, cases.z0, cases.x1, cases.top, cases.z1, 'y-x+')
  for (let bay = 0; bay <= 7; bay++) main.box(CASE_BLUE, cases.x0 - 0.02, 0, cases.z0 + bay * 0.905, cases.x0, cases.top, cases.z0 + bay * 0.905 + 0.06, 'y-y+x+')
  shelves([cases.x0 - 0.006, -0.02, cases.z0 + 0.03], [0, 1], cases.z1 - cases.z0 - 0.06, [-1, 0, 0], [0, 1, 3], 4, 0.41, '#7d7d7d')
  const cupboards = fixed.cupboards
  main.box('#5f6c70', cupboards.x0, 0, cupboards.z0, cupboards.x1, cupboards.top, cupboards.z1, 'y-z+')
  shelves([cupboards.x0 + 0.1, 0.05, cupboards.z0 - 0.006], [1, 0], cupboards.x1 - cupboards.x0 - 0.2, [0, 0, -1], [3], 4, 0.44, '#7d7d7d')

  // White wall fans on brackets, and the pot plants on the ledge. Both are cut out of the sheet.
  const wallFan = (x: number, z: number, [nx, nz]: Way, out = 0) => {
    const [fx, fz] = [x + nx * (0.26 + out), z + nz * (0.26 + out)]
    main.box('#eceae0', Math.min(x, fx) - 0.03, 2.02, Math.min(z, fz) - 0.03, Math.max(x, fx) + 0.03, 2.08, Math.max(z, fz) + 0.03, light ? 'y+' : '')
    for (const way of [1, -1]) print.face('#ffffff', [fx + nx * 0.045 * way - Math.abs(nz) * 0.23, 1.84, fz + nz * 0.045 * way - Math.abs(nx) * 0.23], [Math.abs(nz) * 0.46, 0, Math.abs(nx) * 0.46], [0, 0.46, 0], [nx * way, 0, nz * way], pictureAt('fan'))
  }
  wallFan(-61.45, HALL.z1, [0, -1])
  wallFan(HALL.x1, 213.25, [-1, 0])
  wallFan(COLUMNS[4][0], COLUMNS[4][1] + 0.2, [0, 1])
  wallFan(EAST.x1, 196.6, [-1, 0])
  wallFan(EAST.x1, 204.6, [-1, 0])
  wallFan(-68.4, HALL.z1, [0, -1])
  for (const [x, z, size] of [[-59, 216.24, 0.5], [-66.02, 216.24, 0.55], [-52.35, 216.2, 0.45], [-73.9, 216.22, 0.6], [-69.3, 216.24, 0.5]]) {
    main.box('#2b2824', x - 0.09, 0.51, z - 0.09, x + 0.09, 0.66, z + 0.09, 'y-')
    for (const [dx, dz] of [[1, 0], [0.4, 0.45]]) for (const way of [1, -1]) print.face('#ffffff', [x - dx * size / 2, 0.64, z - dz * size / 2], [dx * size, 0, dz * size], [0, size, 0], [-dz * way, 0, dx * way], pictureAt('leaf'))
  }
  yield

  // Overhead: slim fittings let into the reading room's ceiling, all lying the same way, one row in four not working,
  // with brown air vents between them. In the stacks, tubes and white fans on rods.
  const fitting = (x: number, z: number, lit: boolean, across = false) => {
    const [long, wide] = [0.7, 0.14]
    const y = LOW - 0.006
    const [hx, hz] = across ? [long, wide] : [wide, long]
    if (lit) tubes.face('#ffffff', [x - hx, y, z - hz], [hx * 2, 0, 0], [0, 0, hz * 2], [0, -1, 0])
    else if (across) print.face('#ffffff', [x - hx, y, z - hz], [hx * 2, 0, 0], [0, 0, hz * 2], [0, -1, 0], pictureAt('louvre'))
    else print.face('#ffffff', [x + hx, y, z - hz], [0, 0, hz * 2], [-hx * 2, 0, 0], [0, -1, 0], pictureAt('louvre'))
  }
  const vent = (x: number, z: number, along = false) => {
    const [hx, hz] = along ? [0.05, 0.44] : [0.44, 0.05]
    top.face(VENT, [x - hx, LOW - 0.005, z - hz], [hx * 2, 0, 0], [0, 0, hz * 2], [0, -1, 0])
  }
  // Only the light nearest the dark doorway still works in the dead row.
  HALL_LIGHTS.columns.forEach((x, i) => HALL_LIGHTS.rows.forEach((z, row) => fitting(x, z, row !== HALL_LIGHTS.out || i === 0)))
  for (const column of [-1, 0, 1]) for (let row = 0; row < 7; row++) fitting(EAST_LIGHTS.x + column * EAST_LIGHTS.dx, EAST_LIGHTS.z + row * EAST_LIGHTS.dz, (row + column) % 5 !== 4, true)
  for (const [x, z] of [[-49.9, 203.7], [-47.6, 203.7], [-49.9, 207], [-47.6, 207], [-77.4, 203.5], [-79.8, 203.5], [-77.4, 206.8], [-79.8, 206.8]]) fitting(x, z, true)
  for (let x = -55.05; x > HALL.x0; x -= 2.93) for (const z of [205.5, 209.35, 212.8]) vent(x, z)
  for (let z = 195; z < EAST.z1; z += 3.65) for (const x of [-42.7, -39.6]) vent(x, z, true)
  const fanAt: [number, number, number][] = []
  // Too thin for a phone to show.
  const rod = (x: number, y: number, z: number) => !light && top.box('#d0d0c8', x - 0.008, y, z - 0.008, x + 0.008, STACK_ROOM, z + 0.008, 'y-y+')
  const hung = (x: number, z: number) => {
    tubes.box('#ffffff', x - 0.022, TUBES.y - 0.02, z - 0.6, x + 0.022, TUBES.y + 0.02, z + 0.6, light ? 'y+z-z+' : '')
    top.box('#e4e4dc', x - 0.035, TUBES.y + 0.02, z - 0.62, x + 0.035, TUBES.y + 0.05, z + 0.62, light ? 'z-z+' : '')
    for (const end of [-0.45, 0.45]) rod(x, TUBES.y + 0.05, z + end)
  }
  for (let x = TUBES.x; x < STACKS.x1; x += TUBES.dx) {
    hung(x, TUBES.z)
    if (Math.round((x - TUBES.x) / TUBES.dx) % 2) for (const z of [218.9, 226.6]) hung(x + 1.5, z)
  }
  for (let i = 0; i < 4; i++) fanAt.push([TUBES.x + 1.5 + i * 6, 3.05, TUBES.z], [TUBES.x + 4.5 + i * 6, 3.05, i % 2 ? 219.6 : 226.2])
  for (const [x, y, z] of fanAt) rod(x, y + 0.06, z)
  yield

  // As few kinds of shader as will do: one for all that is painted, drawn as if it stood in many places even where it does
  // not, one for what is printed, one for the floor, and one between the lamps and the shade.
  const room = daylit(new THREE.MeshLambertMaterial({ vertexColors: true, fog: false }), bright)
  const sheet = daylit(new THREE.MeshLambertMaterial({ map: yield* librarySheet(light), vertexColors: true, fog: false, alphaTest: 0.5 }), bright)
  yield
  const tiled = daylit(new THREE.MeshLambertMaterial({ map: floorTiles(light), vertexColors: true, fog: false }), bright, true)
  const soft = sheen()
  const dim = new THREE.MeshBasicMaterial({ map: soft, color: '#000000', transparent: true, opacity: 0.42, depthWrite: false, fog: false })
  const lamps = new THREE.MeshBasicMaterial({ map: soft, color: '#ffffff', transparent: true, fog: false })
  yield
  const garden = yield* createGarden(light, bright)
  yield
  const once = (mesher: Mesher) => new THREE.InstancedMesh(mesher.geometry(), room, 1)
  const lit = tubes.mesh(lamps)
  // The middle of the soft patch, which is solid.
  ;(lit.geometry.attributes.uv.array as Float32Array).fill(0.5)
  const meshes = { main: once(main), ground: ground.mesh(tiled), print: print.mesh(sheet), top: once(top), tubes: lit, shade: shade.mesh(dim), glass: panes.mesh(glass), garden: garden.mesh }
  meshes.shade.renderOrder = 1
  yield

  // Chairs, tables, fans and the two doors are each one model, drawn many times.
  const extra = [{ x: -69.7, z: 206.75, yaw: 0 }, { x: -69.75, z: 202.7, yaw: -Math.PI / 2 }, { x: -53, z: 222.9, yaw: -2 }]
  const upward = new THREE.Vector3(0, 1, 0)
  const standing = (x: number, y: number, z: number, yaw = 0) => new THREE.Matrix4().makeRotationAxis(upward, yaw).setPosition(x, y, z)
  // Nobody leaves a chair quite square to the table.
  const seats = [...PLAN.chairs, ...extra].map(({ x, z, yaw }) => standing(x, 0, z, yaw + (next() - 0.5) * 0.24))
  const chairs = createSpread({ full: chair(light), plain: distantChair(), far: light ? 6 : 9, at: seats }, room)
  const tables = createSpread({ full: table(light), at: PLAN.tables.map(({ x0, x1, z0, z1, alongZ }) => standing((x0 + x1) / 2, 0, (z0 + z1) / 2, alongZ ? Math.PI / 2 : 0)) }, room)
  const many = (geometry: THREE.BufferGeometry, places: THREE.Matrix4[]) => {
    const mesh = new THREE.InstancedMesh(geometry, room, places.length)
    places.forEach((place, i) => mesh.setMatrixAt(i, place))
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    return mesh
  }
  const fans = many(fan(), fanAt.map(([x, y, z]) => standing(x, y, z)))
  const doors = many(door(DOORS[0].x1 - DOORS[0].x0), DOORS.map(({ x0 }) => standing(x0, 0, HALL.z1 + 0.12)))
  group.add(...Object.values(meshes), ...chairs.meshes, ...tables.meshes, fans, doors)

  const look = (camera: THREE.PerspectiveCamera) => {
    chairs.update(camera)
    tables.update(camera)
    // The fans hang above the tops of the windows between the rooms, so from the hall there is nothing of them to see.
    fans.visible = camera.position.z > HALL.z1
  }
  return { roof: [meshes.top, meshes.tubes], windows, fans, fanAt, doors, tubes: lamps, bright, look, dispose: garden.dispose }
}
