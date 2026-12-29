import * as THREE from 'three'
import type { Ground } from './ground'
import { arcLine, arcRing, blockSection, hedgeSection, isLight, litTall, lod, matter, Mould, pond, STILL, TAU, type Vec } from './landmark-kit'
import { AVENUE, AVENUE_TURN, FANS, SIDE_PATH, TERRACE } from './landmark-terrace'
import { TOWER } from './places'
import { STONE_BENCHES } from './seats'
import type { Forest } from './trees'
import type { Point } from './types'

const FAN_HALF = 7.8
const TOWER_HEIGHT = 25
const PAVING = '#d3cbbb'
const RISER = '#b4ab9b'
const WALL = '#aca496'
const HEDGE = ['#b9c63f', '#a3b934', '#c3cb4a']
const RED = '#d07a6c'
const PANEL = '#aca092'
const KERB = '#c9c3b5'
const PALM = '#7f9a4a'

function terrace(m: Mould, cx: number, cz: number) {
  const { top, rise, tread, steps, flights, foot, edge, ring } = TERRACE
  m.ring(cx, cz, 6.9, 9.2, top, PAVING, 'stone')
  m.ring(cx, cz, 9.2, 9.75, top, '#a9a193', 'stone')
  m.ring(cx, cz, 9.75, flights[0], top, PAVING, 'stone')
  let y = top
  flights.forEach((start, flight) => {
    for (let i = 0; i < steps; i++) {
      const r = start + i * tread
      m.wall(cx, cz, r, y - rise, y, RISER, 'plain')
      y -= rise
      m.ring(cx, cz, r, r + tread, y, i % 2 ? '#cdc5b4' : PAVING, 'stone')
    }
    const end = start + steps * tread
    m.ring(cx, cz, end, flights[flight + 1] ?? foot, y, PAVING, 'stone')
  })
  m.ring(cx, cz, foot, edge, 0.03, '#c5bdac', 'stone')
  m.ring(cx, cz, edge, ring, 0.03, RED, 'paver')
  // The outer kerb, left open where the avenue walks in.
  m.arc(cx, cz, ring, ring + 0.3, 0, 0.11, KERB, 'plain', AVENUE_TURN + 0.3, SIDE_PATH - 0.06)
  m.arc(cx, cz, ring, ring + 0.3, 0, 0.11, KERB, 'plain', SIDE_PATH + 0.06, AVENUE_TURN - 0.3 + TAU)
}

/** One fan: four curved planters stepping down the terrace, with short arms running up and down the flights. */
function fan(m: Mould, ground: Ground, cx: number, cz: number, turn: number) {
  const axis: Point = [Math.cos(turn), Math.sin(turn)]
  const at = (u: number, v: number): Point => [cx + axis[0] * u - axis[1] * v, cz + axis[1] * u + axis[0] * v]
  const lift = (points: Point[], y: number) => points.map(([x, z]): Vec => [x, y, z])
  const reach = (r: number, v: number) => Math.sqrt(r * r - v * v)
  const arm = FAN_HALF - 0.6

  /** A curved planter at `r` with arms from its ends out (or in) to `to`, on the sides listed. */
  const planter = (r: number, base: number, top: number, to: number, sides: number[], shade: number) => {
    const half = Math.asin(FAN_HALF / (r + 0.6))
    m.arc(cx, cz, r - 0.6, r + 0.6, base, top, WALL, 'stone', turn - half, turn + half)
    ground.block([arcRing(cx, cz, r - 0.6, r + 0.6, turn - half, turn + half)])
    const bend = Math.asin(arm / r)
    const line = lift(arcLine(cx, cz, r, turn - bend, turn + bend).map(([x, , z]): Point => [x, z]), top - 0.06)
    for (const side of sides) {
      const [u0, u1] = [reach(r, arm), reach(to, arm)]
      const [x, z] = at((u0 + u1) / 2, side * arm)
      m.box(x, base, z, Math.abs(u1 - u0) + 0.6, top - base, 1.2, WALL, 'stone', -turn)
      ground.blockBox(x, z, Math.abs(u1 - u0) + 0.6, 1.2, -turn)
      const tip = lift([at(u1, side * arm)], top - 0.06)[0]
      if (side < 0) line.unshift(tip)
      else line.push(tip)
    }
    m.strip(line, hedgeSection(0.95, 0.6), HEDGE[shade % 3], 'hedge')
  }
  const { top } = TERRACE
  planter(14.4, 1.8, top + 0.45, 17.4, [-1, 1], 0)
  planter(20.8, 0.9, 2.25, 23.6, [-1], 1)
  planter(25.3, 0.9, 1.5, 21.4, [1], 2)
  planter(30.9, 0, 0.9, 27.4, [-1, 1], 0)
}

type Face = { at: Vec; out: Vec }

/** Three stone slabs set in a triangle with dark slots between them. Each sweeps out at the foot into the pool. */
function tower(m: Mould, cx: number, cz: number, y: number) {
  const faces: Face[] = []
  const core: Point[] = []
  for (const turn of FANS) {
    const facing = turn + Math.PI / 3
    const [nx, nz] = [Math.cos(facing), Math.sin(facing)]
    const point = (out: number, across: number, up: number): Vec => [cx + nx * out - nz * across, y + up, cz + nz * out + nx * across]
    m.box(cx + nx * 1.32, y + 4.3, cz + nz * 1.32, 3, TOWER_HEIGHT - 4.3, 0.42, PANEL, 'cast', Math.atan2(-nx, -nz))
    // Two narrow slits cut down each face.
    for (const across of [-1.12, 1.12]) for (const [from, to] of [[5.2, 13.4], [14.1, 23.6]]) {
      m.sheet(point(1.55, across - 0.035, from), point(1.55, across + 0.035, from), point(1.55, across + 0.035, to), point(1.55, across - 0.035, to), [nx, 0, nz], '#3a342f', 'plain')
    }
    // The foot: the same slab, curving out and down until it meets the water.
    const frames = Array.from({ length: 12 }, (_, i) => {
      const t = i / 11
      const [out, up] = [1.32 + 5 * t ** 2.3, 4.44 * (1 - t) ** 1.55 - 0.14]
      const [dOut, dUp] = [5 * 2.3 * t ** 1.3, -4.44 * 1.55 * (1 - t) ** 0.55 - 0.001]
      const length = Math.hypot(dOut, dUp)
      return { out, up, lean: [-dUp / length, dOut / length], half: 1.5 - 0.32 * Math.min(1, t * 2.5) }
    })
    for (let i = 0; i < frames.length - 1; i++) {
      const [a, b] = [frames[i], frames[i + 1]]
      const corner = (f: typeof a, side: number, skin: number) => point(f.out + f.lean[0] * 0.21 * skin, side * f.half, f.up + f.lean[1] * 0.21 * skin)
      const up: Vec = [nx * a.lean[0], a.lean[1], nz * a.lean[0]]
      m.sheet(corner(a, -1, 1), corner(a, 1, 1), corner(b, 1, 1), corner(b, -1, 1), up, PANEL, 'cast')
      m.sheet(corner(a, -1, -1), corner(a, 1, -1), corner(b, 1, -1), corner(b, -1, -1), [-up[0], -up[1], -up[2]], '#948a7d', 'cast')
      for (const side of [-1, 1]) m.sheet(corner(a, side, 1), corner(a, side, -1), corner(b, side, -1), corner(b, side, 1), [-nz * side, 0, nx * side], '#9d9386', 'cast')
      if (i === frames.length - 2) m.sheet(corner(b, -1, 1), corner(b, 1, 1), corner(b, 1, -1), corner(b, -1, -1), [nx, 0, nz], '#9d9386', 'cast')
    }
    // Four marks for the hours, and somewhere to hang the hands.
    const middle = point(1.56, 0, TOWER_HEIGHT - 2.2)
    for (let hour = 0; hour < 4; hour++) {
      const [sin, cos] = [Math.sin((hour * Math.PI) / 2), Math.cos((hour * Math.PI) / 2)]
      const mark = (r: number): Vec => [middle[0] + nz * sin * r, middle[1] + cos * r, middle[2] - nx * sin * r]
      m.bar(mark(0.78), mark(1.02), 0.075, '#1b1815', 'plain', 0.05)
    }
    faces.push({ at: middle, out: [nx, 0, nz] })
    core.push([cx + Math.cos(turn) * 1.75, cz + Math.sin(turn) * 1.75])
  }
  m.prism(core, y - 0.2, y + TOWER_HEIGHT - 0.5, '#25211e', 'plain')
  return faces
}

/** The hands show the time in Chennai, whatever the sky is doing. They are moved once a second, as they come up to be drawn. */
function hands(parent: THREE.Object3D, faces: Face[]) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: '#171411' }), faces.length * 2)
  const [matrix, right, along, across, out, at] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  let shown = -1
  const set = () => {
    const seconds = Math.floor(Date.now() / 1000)
    if (seconds === shown) return
    shown = seconds
    const local = (seconds + 19800) % 43200
    faces.forEach((face, i) => [local / 43200, (local % 3600) / 3600].forEach((turn, k) => {
      const [length, width] = k ? [0.92, 0.07] : [0.6, 0.1]
      out.fromArray(face.out)
      right.set(out.z, 0, -out.x)
      along.set(0, Math.cos(turn * TAU), 0).addScaledVector(right, Math.sin(turn * TAU))
      across.copy(right).multiplyScalar(Math.cos(turn * TAU))
      across.y = -Math.sin(turn * TAU)
      at.fromArray(face.at).addScaledVector(along, length / 2 - 0.1).addScaledVector(out, 0.03 + k * 0.035)
      matrix.makeBasis(across.multiplyScalar(width), along.multiplyScalar(length), out.multiplyScalar(0.03)).setPosition(at)
      mesh.setMatrixAt(i * 2 + k, matrix)
    }))
    mesh.instanceMatrix.needsUpdate = true
  }
  set()
  mesh.computeBoundingSphere()
  mesh.onBeforeRender = set
  mesh.name = 'landmark tower hands'
  parent.add(mesh)
}

/** Kidney-shaped beds in the red ring, each with a couple of small palms. */
function beds(m: Mould, ground: Ground, forest: Forest, cx: number, cz: number) {
  const capsule = (middle: number, radius: number, half: number, wide: number): Point[] => {
    const out: Point[] = []
    for (let i = 0; i <= 10; i++) out.push([middle - half + (2 * half * i) / 10, radius + wide])
    for (let i = 1; i < 8; i++) out.push([middle + half + (Math.sin((i * Math.PI) / 8) * wide) / radius, radius + Math.cos((i * Math.PI) / 8) * wide])
    for (let i = 0; i <= 10; i++) out.push([middle + half - (2 * half * i) / 10, radius - wide])
    for (let i = 1; i < 8; i++) out.push([middle - half - (Math.sin((i * Math.PI) / 8) * wide) / radius, radius - Math.cos((i * Math.PI) / 8) * wide])
    return out.map(([angle, r]): Point => [cx + Math.cos(angle) * r, cz + Math.sin(angle) * r])
  }
  for (let i = 0; i < 10; i++) {
    const middle = AVENUE_TURN + (TAU * (i + 1)) / 11
    const outline = capsule(middle, 37.7, 0.09, 1.55)
    m.prism(outline, 0, 0.17, '#dcd8cc', 'plain', ['#dcd8cc', 'plain'])
    m.flat(capsule(middle, 37.7, 0.086, 1.38), 0.175, '#5a4332', 'earth')
    ground.block([outline])
    for (const [step, size] of [[-0.6, 0.5], [0.55, 0.44]]) {
      forest.add('palm', cx + Math.cos(middle + step * 0.09) * 37.7, cz + Math.sin(middle + step * 0.09) * 37.7, size + (i % 3) * 0.04, PALM)
    }
    for (let k = 0; k < (lod.light ? 3 : 7); k++) {
      const [angle, r] = [middle + ((k - 3) / 3.4) * 0.09, 37.7 + ((k * 0.618) % 1 - 0.5) * 1.5]
      forest.add('bush', cx + Math.cos(angle) * r, cz + Math.sin(angle) * r, 0.55 + (k % 3) * 0.12, ['#4f7a2b', '#6a922f', '#3f6a28'][k % 3], 0.12)
    }
  }
}

function sidePath(m: Mould, ground: Ground, cx: number, cz: number) {
  const [dx, dz] = [Math.cos(SIDE_PATH), Math.sin(SIDE_PATH)]
  const at = (r: number, side: number): Point => [cx + dx * r - dz * side, cz + dz * r + dx * side]
  const [from, to] = [TERRACE.ring + 0.1, 53.5]
  const strip = [at(from, -2.2), at(to, -2.2), at(to, 2.2), at(from, 2.2)]
  ground.fill(strip, 'concrete', 5)
  m.flat(strip, 0.03, '#b9a48e', 'paver', SIDE_PATH)
  for (const side of [-2.3, 2.3]) m.strip([at(from, side), at(to, side)].map(([x, z]): Vec => [x, 0, z]), blockSection(0.24, 0.16), '#e4e1d8', 'plain', false)
  for (const side of [-1.5, -0.5, 0.5, 1.5]) {
    const [x, z] = at(to - 0.6, side)
    m.ball(x, 0.3, z, 0.32, '#b9b4a8', 'plain', 1, 2)
    ground.blockCircle(x, z, 0.3)
  }
}

export function* clockTower(ground: Ground, forest: Forest, parent: THREE.Object3D, light?: boolean): Generator<undefined, void> {
  const [cx, cz] = TOWER
  isLight(light)
  const { top, ring } = TERRACE
  ground.disc(cx, cz, 0, ring + 0.3, 'granite', 6)
  const m = new Mould()
  terrace(m, cx, cz)
  yield
  for (const turn of FANS) fan(m, ground, cx, cz, turn)
  yield
  beds(m, ground, forest, cx, cz)
  yield

  // The basin: a thin stone rim, almost flush, and dark still water.
  m.arc(cx, cz, 6.5, 6.9, top - 0.3, top + 0.1, '#bbb3a4', 'stone')
  ground.blockCircle(cx, cz, 6.9)
  const faces = tower(m, cx, cz, top)
  yield
  // Frangipani standing in the water between the feet.
  for (const turn of FANS) {
    const [x, z] = [cx + Math.cos(turn) * 2.75, cz + Math.sin(turn) * 2.75]
    m.lathe([[0.62, -0.2], [0.62, 0.42], [0.5, 0.42], [0.5, -0.2]], x, top, z, '#a39a8c', 'plain', 12)
    m.tube([x, top + 0.3, z], [x + 0.1, top + 1.7, z - 0.1], 0.09, '#6d5a48', 'plain', 6, 0.7)
    forest.add('bush', x, z, 1.35, '#4d7a2c', top + 1.25)
    forest.add('bush', x + 0.3, z + 0.2, 0.9, '#5d8a31', top + 2.1)
  }
  sidePath(m, ground, cx, cz)
  yield
  m.build(parent, 'landmark tower')
  yield
  hands(parent, faces)
  litTall.value.set(cx, cz, 12, 0.5)

  const water = new Mould()
  water.flat(arcLine(0, 0, 6.5, 0, TAU).slice(1).map(([x, , z]): Point => [x, z]), 0, '#1d4a52', STILL)
  const basin = water.build(parent, 'landmark tower water', false, pond())
  basin.position.set(cx, top - 0.07, cz)
  basin.updateMatrix()

  yield
  avenue(ground, forest, parent)
  yield
  benches(ground, forest, parent)
}

/** Every granite bench on the campus in one draw: a thick worn slab on two blocks. */
function benches(ground: Ground, forest: Forest, parent: THREE.Object3D) {
  const m = new Mould()
  m.box(0, 0.36, 0, 1.85, 0.1, 0.5, '#b7b1a4', 'cast')
  for (const x of [-0.62, 0.62]) m.box(x, 0, 0, 0.3, 0.36, 0.42, '#99948a', 'cast')
  const mesh = new THREE.InstancedMesh(m.geometry(), matter(), STONE_BENCHES.length)
  const [matrix, turn, at, size, shade] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(1, 1, 1), new THREE.Color()]
  STONE_BENCHES.forEach(({ x, z, yaw, where }, i) => {
    mesh.setMatrixAt(i, matrix.compose(at.set(x, 0, z), turn.setFromAxisAngle(at.clone().set(0, 1, 0), yaw), size))
    mesh.setColorAt(i, shade.setScalar(0.86 + ((i * 0.618) % 1) * 0.2))
    ground.blockBox(x, z, 1.85, 0.5, yaw)
    // Shade for the ones out on the grass.
    if (where === 'lawn' || (where === 'path' && i % 2)) forest.add(i % 2 ? 'broad' : 'broad2', x + Math.sin(yaw) * 2.6, z + Math.cos(yaw) * 2.6, 0.95, '#4f7a2b')
  })
  mesh.computeBoundingSphere()
  mesh.castShadow = !lod.light
  mesh.receiveShadow = true
  mesh.name = 'landmark benches'
  parent.add(mesh)
}

/** A bed with a low kerb whose width changes along its length: `half` gives it from one tip (0) to the other (1). */
function island(m: Mould, ground: Ground, at: (t: number, side: number) => Point, from: number, to: number, side: number, half: (u: number) => number) {
  const edge = (inset: number) => {
    const steps = Array.from({ length: 41 }, (_, i) => i / 40).filter(u => half(u) > inset + 0.04)
    const out = steps.map(u => at(from + (to - from) * u, side + half(u) - inset))
    for (const u of steps.reverse()) out.push(at(from + (to - from) * u, side - half(u) + inset))
    return out
  }
  const outline = edge(0)
  m.prism(outline, 0, 0.2, '#d6d2c6', 'plain')
  m.flat(edge(0.2), 0.205, '#5b412f', 'earth')
  ground.block([outline])
}

/** The paved walk east from the tower: three planted islands in pale stone, palms either side, ending at a grid of stone squares. */
function avenue(ground: Ground, forest: Forest, parent: THREE.Object3D) {
  const [cx, cz] = TOWER
  const at = (t: number, side: number): Point => [cx + AVENUE[0] * t - AVENUE[1] * side, cz + AVENUE[1] * t + AVENUE[0] * side]
  const m = new Mould()
  const lift = (points: Point[], y = 0) => points.map(([x, z]): Vec => [x, y, z])

  const north: Point[] = [[10, -23.2], [30, -20.6], [36, -19.5], [48, -14.5], [58, -11], [70, -9], [88, -6.5], [100, -5], [110, -1.5], [128, 2.5], [140, 5], [152, 7], [160, 5.5]]
  const south: Point[] = [[160, 22], [152, 20], [140, 17], [128, 14.5], [112, 13], [100, 12.5], [90, 11], [70, 10.5], [52, 9], [45, 5.5], [38, 3.2], [27, 2.6], [8, 0.6]]
  const mouth = arcLine(cx, cz, TERRACE.ring + 0.3, 0.451, -0.13).map(([x, , z]): Point => [x, z])
  const paving = [...mouth, ...north, ...south]
  ground.fill(paving, 'concrete', 5)
  m.flat(paving, 0.03, '#d9d0bc', 'slab', AVENUE_TURN)
  const squares: Point[] = [[160, 5.5], [176, 8], [175.5, 23], [160, 22]]
  ground.fill(squares, 'concrete', 5)
  m.flat(squares, 0.03, '#d8d2c2', 'grid', AVENUE_TURN + Math.PI / 4)
  // Kerbs down both edges, broken where the cross path comes through.
  const kerb = blockSection(0.22, 0.13)
  m.strip(lift([mouth[mouth.length - 1], ...north.slice(0, 2)]), kerb, KERB, 'plain', false)
  m.strip(lift(north.slice(3)), kerb, KERB, 'plain', false)
  m.strip(lift(south.slice(0, 10)), kerb, KERB, 'plain', false)
  m.strip(lift([...south.slice(11), mouth[0]]), kerb, KERB, 'plain', false)

  const peak = (u: number, rise: number, fall: number, power: number) => Math.min(1, u / rise, (1 - u) / fall) ** power
  island(m, ground, at, 41.3, 68.6, -0.8, u => 5.6 * (1 - Math.abs(2 * u - 1) ** 5) ** 0.2)
  island(m, ground, at, 79.8, 139.6, -1.4, u => (3.2 - 1.8 * u) * peak(u, 0.05, 0.03, 0.6))
  island(m, ground, at, 146.1, 166.9, -2, u => 0.95 * peak(u, 0.1, 0.1, 0.7))
  m.strip(lift([at(147.6, -2), at(165.4, -2)], 0.2), hedgeSection(1.1, 0.55), '#6f962f', 'hedge')

  const greens = ['#4f7a2b', '#5c8a31', '#446f29', '#6a922f']
  const gap = lod.light ? 1.6 : 1
  for (let t = 44; t < 67; t += 1.35 * gap) for (let side = -4; side <= 2.5; side += 1.3 * gap) {
    if (((t - 55) / 12.5) ** 2 + ((side + 0.8) / 3.6) ** 2 > 1) continue
    forest.add('bush', ...at(t + (Math.abs(side * 7) % 0.6), side), 0.85 + ((t * 3 + side) % 1 + 1) % 1 * 0.3, greens[Math.abs(Math.round(t * 3 + side * 5)) % 4], 0.15)
  }
  for (let t = 82; t < 138; t += 1.25 * gap) {
    const half = 3.2 - 1.8 * ((t - 79.8) / 59.8) - 0.7
    for (let side = -half; side <= half; side += 1.15 * gap) forest.add('bush', ...at(t, side - 1.4), 0.8 * gap + (Math.abs(t * 5 + side * 3) % 1) * 0.35, greens[Math.abs(Math.round(t * 2 + side * 3)) % 4], 0.15)
  }

  // Palms in clipped strips either side of the first island, then a single row along the second.
  for (const [from, to] of [[[7, -21.3], [29, -17.6]], [[4.5, -2.2], [26.5, 1.5]]] as [Point, Point][]) {
    m.strip(lift([from, to]), hedgeSection(1.5, 0.7), '#5d8a2f', 'hedge')
    ground.blockLine([from, to], 1.3)
    for (let i = 0; i < 5; i++) {
      forest.add('palm', from[0] + ((to[0] - from[0]) * (i + 0.5)) / 5, from[1] + ((to[1] - from[1]) * (i + 0.5)) / 5, 1.1 + ((i * 7) % 5) * 0.04, PALM)
    }
  }
  for (let i = 0; i < 6; i++) {
    const [x, z] = [50 + i * 4.8, 3.6 + i * 0.82]
    m.box(x, 0, z, 1.5, 0.12, 1.5, '#d6d2c6', 'plain', -AVENUE_TURN)
    m.box(x, 0.02, z, 1.2, 0.11, 1.2, '#5b412f', 'earth', -AVENUE_TURN)
    forest.add('palm', x, z, 1.12 + ((i * 3) % 4) * 0.04, PALM)
  }
  m.build(parent, 'landmark avenue', false)
}
