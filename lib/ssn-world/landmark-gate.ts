import * as THREE from 'three'
import type { Ground } from './ground'
import { arcLine, blockSection, isLight, lightPools, litSpot, lod, type Look, Mould, pond, SPLASHING, spray, TAU, type Vec } from './landmark-kit'
import { GATE, GATE_FACING as FACING } from './places'
import { signTexture } from './textures'
import type { Forest } from './trees'
import type { Point } from './types'

const TURN = Math.atan2(FACING[0], FACING[1])

const CLADDING = '#c6c9c6'
const WHITE = '#eef0ee'
const STRIPE = '#e2b338'

/** Rounds the corners of a closed outline. */
const soften = (ring: Point[]) => ring.flatMap((a, i): Point[] => {
  const b = ring[(i + 1) % ring.length]
  return [[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]]
})

/** A gold-lettered board, as a thin sheet to hang on a wall. */
export function board(parent: THREE.Object3D, text: string, at: Vec, width: number, height: number, turn: number, colours?: string[]) {
  const size = lod.light ? 512 : 1024
  const map = signTexture([text], size, Math.round((size * height) / width), Math.round((size * 0.8 * height) / width), colours)
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshLambertMaterial({ map, emissive: '#3a2c10', emissiveIntensity: 0.5 }))
  mesh.position.fromArray(at)
  mesh.rotation.y = turn
  mesh.name = `landmark sign ${text.toLowerCase()}`
  parent.add(mesh)
}

export function* mainGate(ground: Ground, forest: Forest, parent: THREE.Object3D, light?: boolean): Generator<undefined, void> {
  const [fx, fz] = FACING
  isLight(light)
  // `side` runs along the gate, `out` runs towards the highway.
  const world = (side: number, out: number): Point => [GATE[0] + fz * side + fx * out, GATE[1] - fx * side + fz * out]
  const at = (side: number, up: number, out: number): Vec => [GATE[0] + fz * side + fx * out, up, GATE[1] - fx * side + fz * out]
  const patch = (s0: number, s1: number, o0: number, o1: number): Point[] => [world(s0, o0), world(s1, o0), world(s1, o1), world(s0, o1)]
  const m = new Mould()
  const box = (s: number, y: number, o: number, w: number, h: number, d: number, colour: string, look: Look = 'plain') => {
    const [x, z] = world(s, o)
    m.box(x, y, z, w, h, d, colour, look, TURN)
  }
  ground.fill([world(-6, -48), world(6, -48), world(17, -14), world(17, 22), world(6, 62), world(-6, 62), world(-17, 22), world(-17, -14)], 'asphalt', 6)
  ground.fill(patch(-17, 17, -6, 11.5), 'pavers', 7)

  yield
  const lift = (points: Point[], y = 0) => points.map(([x, z]): Vec => [x, y, z])
  for (const side of [-1, 1]) {
    // A pair of stone "N"s, one the mirror of the other: a tall outer leg, the slope, and a short inner leg over a white block.
    const outline = [[6.5, 0], [6.5, 5.6], [0.8, 5.6], [0.8, 3.7], [2.52, 3.7], [0.8, 0], [2.4, 0], [4.7, 3.14], [4.7, 0]]
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x * side, y)))
    const stand = new THREE.Matrix4().makeBasis(new THREE.Vector3(fz, 0, -fx), new THREE.Vector3(0, 1, 0), new THREE.Vector3(fx, 0, fz)).setPosition(...at(0, 0, -0.75))
    m.add(new THREE.ExtrudeGeometry(shape, { depth: 1.5, bevelEnabled: false }), CLADDING, 'tile', stand)
    box(side * 1.8, 1.2, -0.1, 1.8, 2.5, 1, WHITE)
    ground.block([patch(side * 0.8, side * 6.5, -0.8, 0.8)])

    // The canopy: a grey slab that rises towards the middle of the gate.
    const [far, near, depth] = [18.1, 5.5, 4.6]
    const corner = (end: number, face: number, skin: number) => at(side * (end ? near : far), (end ? 7.5 : 6.3) + skin * 0.6, face * depth)
    const faces: [number[][], Vec, string, 'plain' | 'tile'][] = [
      [[[0, -1, 1], [1, -1, 1], [1, 1, 1], [0, 1, 1]], [0, 1, 0], '#b7bbba', 'plain'],
      [[[0, -1, 0], [1, -1, 0], [1, 1, 0], [0, 1, 0]], [0, -1, 0], '#9a9e9d', 'tile'],
      [[[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]], [fx, 0, fz], '#c3c6c4', 'tile'],
      [[[0, -1, 0], [1, -1, 0], [1, -1, 1], [0, -1, 1]], [-fx, 0, -fz], '#c3c6c4', 'tile'],
      [[[1, -1, 0], [1, 1, 0], [1, 1, 1], [1, -1, 1]], [-fz * side, 0, fx * side], '#c3c6c4', 'tile'],
      [[[0, -1, 0], [0, 1, 0], [0, 1, 1], [0, -1, 1]], [fz * side, 0, -fx * side], '#c3c6c4', 'tile'],
    ]
    for (const [corners, towards, colour, look] of faces) {
      const [a, b, c, d] = corners.map(([end, face, skin]) => corner(end, face, skin))
      m.sheet(a, b, c, d, towards, colour, look)
    }
    // A strip light under the slab.
    m.bar(at(side * 8, 7.02, 0), at(side * 15.5, 6.44, 0), 0.12, '#ffe9c4', 'glow', 0.5)
    // Two leaning masts through the slab, stays down to it, and struts beneath.
    const tops: Vec[] = []
    for (const o of [-3, 3]) {
      const [foot, top] = [at(side * 14.2, 0, o), at(side * 16.9, 11.4, o)]
      m.bar(foot, top, 0.52, WHITE, 'plain', 0.85)
      m.tube(top, at(side * 7.4, 7.95, o), 0.07, WHITE, 'plain', 6)
      m.tube(at(side * 16.6, 10.2, o), at(side * 10.6, 7.6, o), 0.06, WHITE, 'plain', 6)
      m.tube(at(side * 15.05, 3.6, o), at(side * 10.4, 6.9, o), 0.11, '#d9dcda', 'plain', 6)
      ground.blockBox(...world(side * 14.4, o), 1.1, 1.1)
      tops.push(top)
    }
    m.tube(tops[0], tops[1], 0.07, WHITE, 'plain', 6)
    m.tube(tops[0], at(side * 16.2, 8.6, 3), 0.05, WHITE, 'plain', 6)
    m.tube(tops[1], at(side * 16.2, 8.6, -3), 0.05, WHITE, 'plain', 6)

    // The guard's cabin, and the slatted gate pushed open beside it.
    box(side * 19.5, 0, -1, 3.8, 3.1, 4.6, CLADDING, 'tile')
    box(side * 19.5, 3.1, -1, 4.3, 0.16, 5.1, '#aeb2b0')
    box(side * 17.57, 1.1, -1, 0.06, 1.2, 2.6, '#2c3a40')
    ground.block([patch(side * 17.4, side * 21.6, -3.5, 1.5)])
    const slats = lod.light ? 6 : 8
    for (let k = 0; k < slats; k++) box(side * 17.2, 0.25 + (k * 1.33) / (slats - 1), -5.4, 6.4, 0.11, 0.05, '#e3e5e3')
    for (const s of [14.1, 17.2, 20.3]) box(side * s, 0, -5.4, 0.1, 1.75, 0.1, '#cfd2d0')
    box(side * 7.05, 0, -0.3, 1.1, 1.7, 0.08, '#e3e5e3', 'sheet')

    // Striped kerbs where the road narrows to the gate.
    const kerb = blockSection(0.3, 0.24)
    m.strip(lift([world(side * 17.15, 11.5), world(side * 17.15, 22), world(side * 6.15, 62)]), kerb, STRIPE, 'stripe', false)
    m.strip(lift([world(side * 17.15, -6), world(side * 17.15, -14), world(side * 6.15, -48)]), kerb, STRIPE, 'stripe', false)
    for (let k = 0; k < 9; k++) {
      const [x, z] = world(side * (18.4 + (k % 3) * 2.4), 6.5 + Math.floor(k / 3) * 3)
      forest.add('bush', x, z, 1.7 + (k % 3) * 0.3, ['#4d7030', '#5f8436', '#47682b'][k % 3])
    }
    yield
  }

  // Between the two: a small round pool with a single jet, and frangipani.
  const [px, pz] = world(0, 0.2)
  m.arc(px, pz, 0.95, 1.3, 0, 0.55, '#b9b6ac', 'paver')
  // On a weak device the water is plain paint in the gate's own mesh, and the draw it saves pays for the lamplight.
  if (lod.light) m.flat(arcLine(px, pz, 0.95, 0, TAU).slice(1).map(([x, , z]): Point => [x, z]), 0.45, '#2a6f86', 'plain')
  else {
    const water = new Mould()
    water.flat(arcLine(0, 0, 0.95, 0, TAU).slice(1).map(([x, , z]): Point => [x, z]), 0, '#2a6f86', SPLASHING)
    const basin = water.build(parent, 'landmark gate water', false, pond())
    basin.position.set(px, 0.45, pz)
    basin.updateMatrix()
    const jet = spray(420, [px, 0.5, pz], 0.02, 0.22, 6.2, 1.27, 0.05)
    jet.name = 'landmark gate jet'
    parent.add(jet)
  }
  ground.blockCircle(px, pz, 1.4)
  for (const [s, o, size] of [[-2.9, 1.7, 1.5], [2.9, 1.7, 1.5], [-3.6, -1.6, 1.3], [3.6, -1.6, 1.3]]) forest.add('bush', ...world(s, o), size, '#577d31', 0.3)

  // The name, in gold on black granite, at the head of its island.
  box(0, 0, 13.6, 8.2, 0.3, 0.9, '#8d8a82', 'stone')
  box(0, 0.3, 13.6, 7.8, 1.35, 0.42, '#14110f')
  board(parent, 'SSN INSTITUTIONS', at(0, 0.98, 13.83), 7.6, 1.2, TURN)
  const island = soften(soften(([[-4.8, 12.6], [4.8, 12.6], [5.4, 14.8], [4.2, 16.8], [2.7, 18.2], [2.7, 21.6], [1.4, 23.6], [-1.4, 23.6], [-2.9, 21.8], [-3, 18.6], [-4.4, 17], [-5.4, 14.8]] as Point[]))).map(([s, o]) => world(s, o))
  ground.fill(island, 'lawn', 8)
  ground.block([island])
  m.strip(lift(island), blockSection(0.3, 0.3), STRIPE, 'stripe', false, true)
  m.flat(island, 0.12, '#55802a', 'lawn')
  // Lemon grass, in a soft mound.
  const gap = lod.light ? 1.5 : 1
  for (let o = 14.6; o < 23; o += 0.95 * gap) for (let s = -4.4; s <= 4.4; s += 0.95 * gap) {
    if (Math.abs(s) > (o < 16.4 ? 4.3 : o < 18 ? 3.2 : 1.9)) continue
    forest.add('bush', ...world(s + ((o * 7) % 1) * 0.3, o), 0.7 + ((s * s + o) % 1) * 0.25, ['#a9c240', '#9ab838', '#b6c94c'][Math.abs(Math.round(s * 2 + o)) % 3], 0.1)
  }
  yield
  m.build(parent, 'landmark gate')
  litSpot.value.set(GATE[0], GATE[1], 21, 0.55)
  lightPools(parent, 'landmark gate light', [[...world(-11.5, 0), 11], [...world(11.5, 0), 11], [...world(0, 15), 6]])
}
