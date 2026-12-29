import * as THREE from 'three'
import { random } from './geo'
import type { Ground } from './ground'
import { arcLine, blockSection, hedgeSection, isLight, lightPools, lit, lod, Mould, pond, SPLASHING, spray, TAU, Tufts, type Vec } from './landmark-kit'
import { GARDEN } from './places'
import type { Forest } from './trees'
import type { Point } from './types'

const HEDGE = ['#6c9a2e', '#5f8f2b', '#79a433']
const FLOWER = ['#a8145f', '#961052', '#b8226e', '#8a0f4b', '#b02a78']
/** Brighter than paint could be, because the leaf cards they tint are dark. */
const SPRIG = [new THREE.Color(1.5, 0.2, 0.8), new THREE.Color(1.8, 0.5, 1.2), new THREE.Color(1.3, 0.15, 0.7), new THREE.Color(0.5, 0.9, 0.3)]
const PALE = ['#cf5c96', '#dc8fb6']
const BLOCKS = '#a9a79e'
const BEAM = '#1f6b4f'
const KERB = '#e6e4dc'
const IRON = '#2b2f2e'
/** Where the lamps throw light on the ground: x, z and radius. */
const pools: [number, number, number][] = []

/** The pergola: two rings of block pillars under a canopy that runs from `inner` to `outer`. */
const LANTERNS = 15.55
/** Metres from the fountain beyond which the garden is drawn simply. */
const FAR = 120
/** Takes the place of the ground and the planting when a shape is built a second time, so nothing is laid or planted twice. */
const NOWHERE: unknown = new Proxy({}, { get: () => () => undefined })
const PERGOLA = { rows: [13.5, 17.6], inner: 12.4, outer: 19.2, bays: 24, height: 2.95 }
/** How far each path runs from the fountain, east, south, west and north, and how wide it is beyond the pergola. */
const PATHS = [{ reach: 40, width: 4.2 }, { reach: 68, width: 4.2 }, { reach: 34, width: 4.4 }, { reach: 21.2, width: 4 }]

function pool(m: Mould, parent: THREE.Object3D, cx: number, cz: number) {
  m.ring(cx, cz, 4.5, 6.3, 0.03, '#cdc3ac', 'stone')
  m.arc(cx, cz, 3.95, 4.5, 0, 0.72, '#b5ae9f', 'paver')
  m.arc(cx, cz, 3.88, 4.6, 0.72, 0.81, '#d2cbbb', 'plain')
  m.wall(cx, cz, 3.95, 0.3, 0.72, '#3d8fdc', 'plain', 0, TAU, -1)
  // One wide carved bowl on a stem, a ball on top.
  m.lathe([[0.8, 0.4], [0.8, 0.78], [0.52, 0.88], [0.36, 1.05], [0.3, 1.7], [0.42, 1.95], [0.34, 2.1], [1.22, 2.44], [1.3, 2.56], [1.2, 2.56], [0.3, 2.42], [0.22, 2.5], [0.2, 2.86], [0.32, 2.94], [0.3, 3.02], [0, 3.02]],
    cx, 0, cz, '#aeb1b0', 'plain', lod.light ? 18 : 28)
  m.ball(cx, 3.32, cz, 0.33, '#a3a6a5', 'plain', 1, lod.light ? 1 : 2)

  const water = new Mould()
  water.flat(arcLine(0, 0, 3.95, 0, TAU).slice(1).map(([x, , z]): Point => [x, z]), 0, '#2f86e0', SPLASHING)
  const surface = water.build(parent, 'landmark garden water', false, pond())
  surface.position.set(cx, 0.62, cz)
  surface.updateMatrix()
  const falling = spray(1700, [cx, 2.5, cz], 1.22, 0.95, 0.55, 0.64, 0.07)
  falling.name = 'landmark garden spray'
  parent.add(falling)
}

/** Loose leaves along the top edges of a hedge, so it does not end in a clean line. */
function fringe(m: Mould, line: Vec[], width: number, height: number, colour: string) {
  if (lod.light) return
  let seed = line[0][0]
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]]
    const length = Math.hypot(b[0] - a[0], b[2] - a[2])
    const [nx, nz] = [-(b[2] - a[2]) / length, (b[0] - a[0]) / length]
    for (let d = 0.2; d < length; d += 0.55) for (const side of [-1, 1]) {
      seed += 1.37
      const off = side * (width / 2 - 0.08) + Math.sin(seed * 3.1) * 0.06
      m.tuft(a[0] + ((b[0] - a[0]) * d) / length + nx * off, height - 0.04 + Math.sin(seed) * 0.05, a[2] + ((b[2] - a[2]) * d) / length + nz * off, 0.42, colour, seed, [nx * side * 0.5, 0.85, nz * side * 0.5])
    }
  }
}

/** Clipped hedges: one horseshoe in each quarter, up one path, round the pool and down the next. */
function hedges(m: Mould, ground: Ground, cx: number, cz: number) {
  for (let quarter = 0; quarter < 4; quarter++) {
    const [a, b] = [(quarter * Math.PI) / 2, ((quarter + 1) * Math.PI) / 2]
    const gap = Math.asin(2.45 / 7.6)
    const out = (angle: number, side: number): Vec => [cx + Math.cos(angle) * 11.6 - Math.sin(angle) * side, 0, cz + Math.sin(angle) * 11.6 + Math.cos(angle) * side]
    const line = [out(a, 2.45), ...arcLine(cx, cz, 7.6, a + gap, b - gap), out(b, -2.45)]
    m.strip(line, hedgeSection(1.25, 0.95), HEDGE[quarter % 3], 'hedge')
    fringe(m, line, 1.25, 0.95, HEDGE[(quarter + 1) % 3])
    ground.blockLine(line.map(([x, , z]): Point => [x, z]), 1.1)
  }
  PATHS.forEach(({ reach, width }, axis) => {
    const [dx, dz] = [Math.round(Math.cos((axis * Math.PI) / 2)), Math.round(Math.sin((axis * Math.PI) / 2))]
    const at = (r: number, side: number): Vec => [cx + dx * r - dz * side, 0, cz + dz * r + dx * side]
    for (const side of [-1, 1]) {
      m.strip([at(6.3, side * 1.62), at(12.2, side * 1.62)], blockSection(0.2, 0.14), KERB, 'plain', false)
      // The hedge towards the canteens stops short of the admin block's planter, so that the path there has a way out.
      const far = reach - (axis === 3 ? 0.5 : axis === 2 && side < 0 ? 7.5 : 2)
      if (far > 21.5) {
        m.strip([at(20.2, side * (width / 2 + 0.12)), at(far, side * (width / 2 + 0.12))], blockSection(0.22, 0.15), KERB, 'plain', false)
        const hedge = [at(20.6, side * (width / 2 + 1.05)), at(far, side * (width / 2 + 1.05))]
        m.strip(hedge, hedgeSection(1.2, axis === 1 ? 0.95 : 0.7), HEDGE[(axis + (side > 0 ? 1 : 0)) % 3], 'hedge')
        fringe(m, hedge, 1.2, axis === 1 ? 0.95 : 0.7, HEDGE[(axis + 1) % 3])
        ground.blockLine(hedge.map(([x, , z]): Point => [x, z]), 1)
      }
    }
    if (axis !== 1) return
    // Low lamps down the long south walk.
    for (let r = 26; r < reach - 4; r += 9) for (const side of [-1, 1]) {
      const [x, , z] = at(r, side * (width / 2 + 0.45))
      if (side > 0) pools.push([cx + dx * r, cz + dz * r, 5.5])
      if (lod.light) {
        m.box(x, 0, z, 0.12, 0.78, 0.12, IRON)
        m.box(x, 0.78, z, 0.15, 0.16, 0.15, '#ffe2b0', 'glow')
        continue
      }
      m.tube([x, 0, z], [x, 0.78, z], 0.07, IRON, 'plain', 6)
      m.tube([x, 0.78, z], [x, 0.92, z], 0.085, '#ffe2b0', 'glow', 6)
      m.tube([x, 0.92, z], [x, 0.97, z], 0.11, IRON, 'plain', 6)
    }
  })
}

function pergola(m: Mould, ground: Ground, forest: Forest, parent: THREE.Object3D, cx: number, cz: number) {
  const { rows, inner, outer, bays, height } = PERGOLA
  const next = random(88)
  for (let i = 0; i < bays; i++) {
    const angle = ((i + 0.5) / bays) * TAU
    rows.forEach((r, row) => {
      const [x, z] = [cx + Math.cos(angle) * r, cz + Math.sin(angle) * r]
      m.box(x, 0, z, 0.72, height, 0.72, BLOCKS, 'paver', -angle)
      m.box(x, 0, z, 0.86, 0.16, 0.86, '#8f8d85', 'plain', -angle)
      ground.blockBox(x, z, 0.8, 0.8, -angle)
      // A carriage lamp on the outer pillars, and old vine stems winding up some of them.
      if (lod.light) return
      if (row && i % 2 === 0) m.box(x + Math.cos(angle) * 0.43, 2.05, z + Math.sin(angle) * 0.43, 0.16, 0.3, 0.16, '#ffdca8', 'glow', -angle)
      if ((i + row) % 3) return
      // The stem climbs flat against one side of the pillar, wandering a little, so no piece of it stands clear of the stone.
      const face = (i + row) % 2 ? 0.385 : -0.385
      const stem = (k: number): Vec => {
        const across = Math.sin(k * 1.3 + i) * 0.2
        return [x - Math.sin(angle) * face + Math.cos(angle) * across, k ? (k * height) / 6 + 0.1 : 0, z + Math.cos(angle) * face + Math.sin(angle) * across]
      }
      for (let k = 1; k <= 6; k++) m.tube(stem(k - 1), stem(k), 0.045 - k * 0.003, '#6b513c', 'plain', 5)
    })
    // A lantern hung from the rafters in every third bay.
    if (i % 3 === 1) {
      const [x, z] = [cx + Math.cos(angle) * LANTERNS, cz + Math.sin(angle) * LANTERNS]
      m.bar([x, height - 0.12, z], [x, height + 0.2, z], 0.26, IRON)
      m.bar([x, height - 0.42, z], [x, height - 0.12, z], 0.2, '#ffd9a0', 'glow')
      pools.push([x, z, 7.5])
    }
    const rafters = lod.light ? 1 : 3
    for (let k = 0; k < rafters; k++) {
      const a = angle + (k / rafters) * (TAU / bays)
      const [cos, sin] = [Math.cos(a), Math.sin(a)]
      m.bar([cx + cos * (inner + 0.2), height + 0.26, cz + sin * (inner + 0.2)], [cx + cos * (outer - 0.7), height + 0.26, cz + sin * (outer - 0.7)], 0.07, BEAM, 'plain', 0.14)
    }
  }
  for (const r of rows) m.arc(cx, cz, r - 0.1, r + 0.1, height, height + 0.2, BEAM, 'plain')
  if (!lod.light) for (const r of [14.6, 15.5, 16.5]) m.arc(cx, cz, r - 0.035, r + 0.035, height + 0.3, height + 0.37, BEAM, 'plain')

  // Bougainvillea: soft mounds of dark leaves lying on the beams, hidden under thousands of small flower clusters.
  const [masses, clusters] = lod.light ? [40, 420] : [90, 2600]
  const crest = (angle: number, across: number) =>
    height + 1.45 + 0.32 * Math.sin(angle * 9 + across * 4) + 0.22 * Math.sin(angle * 23 + 1.7) - (Math.abs(across - 0.5) * 2) ** 3 * 1.5
  for (let i = 0; i < masses; i++) {
    const angle = (i / masses) * TAU + next() * 0.05
    const across = 0.28 + ((i * 0.618) % 1) * 0.44
    const r = inner + across * (outer - inner)
    const size = 1.8 + next() * 0.6
    m.blob(cx + Math.cos(angle) * r, crest(angle, across) - 1.05, cz + Math.sin(angle) * r, size, 0.75, size, i % 2 ? '#2a4a20' : '#345a24', 'hedge', i * 0.9, true)
  }
  // On low the clusters are few and go in with everything else; otherwise they are one instanced draw of their own.
  const loose = lod.light ? null : new Tufts()
  const put = (at: Vec, size: number, colour: string, seed: number, out?: Vec) =>
    loose ? loose.add(...at, size, colour, seed) : m.tuft(...at, size, colour, seed, out)
  const rim = (angle: number, across: number, drop: number): Vec => {
    const r = inner + across * (outer - inner)
    return [cx + Math.cos(angle) * r, crest(angle, across) - drop, cz + Math.sin(angle) * r]
  }
  const cluster = (angle: number, across: number, drop: number, size: number, i: number) => {
    const r = inner - 0.15 + across * (outer - inner + 0.3)
    const lean = (across - 0.5) * 1.2
    const colour = i % 13 === 0 ? '#3f6a26' : i % 7 === 0 ? PALE[i % 2] : FLOWER[i % 5]
    put([cx + Math.cos(angle) * r, crest(angle, across) + 0.3 - drop, cz + Math.sin(angle) * r], size, colour, i * 2.399, [Math.cos(angle) * lean, 1 - Math.abs(lean) * 0.5, Math.sin(angle) * lean])
  }
  for (let i = 0; i < clusters; i++) cluster(i * 2.39996 + next() * 0.3, next(), next() * 0.3, (lod.light ? 2.1 : 1.15) + next() * 0.6, i)
  // Loose leaves round both rims, so the mass underneath never shows a clean edge.
  for (let i = 0; i < (lod.light ? 60 : 300); i++) {
    const across = i % 2 ? 0.1 + next() * 0.12 : 0.9 - next() * 0.12
    put(rim(i * 2.39996, across, 0.55 + next() * 0.5), 1.5 + next() * 0.5, i % 3 ? '#35602a' : '#4a7a2c', i * 1.7)
  }
  // Strands hanging down the outside of some pillars.
  for (let i = 0; i < bays; i += lod.light ? 4 : 2) {
    const angle = ((i + 0.5) / bays) * TAU + (next() - 0.5) * 0.1
    const across = i % 4 ? 0.97 : 0.03
    for (let k = 0; k < (lod.light ? 2 : 5); k++) cluster(angle + (next() - 0.5) * 0.04, across, 0.6 + k * 0.33, 0.8, i * 7 + k)
  }
  if (!loose) return
  loose.build(parent, 'landmark garden blossom')
  for (let i = 0; i < 60; i++) {
    const angle = i * 2.39996 + 1
    const across = (i * 0.618) % 1
    const r = inner + across * (outer - inner)
    forest.add('bush', cx + Math.cos(angle) * r, cz + Math.sin(angle) * r, 0.8 + ((i * 0.377) % 1) * 0.5, SPRIG[i % 4], crest(angle, across) - 0.5)
  }
}

/** The low white wall on the parking plaza's edge, bowing out towards the garden, with a way through in the middle. */
function bow(m: Mould, ground: Ground, cx: number) {
  const [bz, radius, opening] = [73.9, 11.56, 0.2]
  const ends = Math.asin((77.5 - bz) / radius)
  const section = blockSection(0.42, 0.5)
  const cap = blockSection(0.54, 0.07)
  const walls: Vec[][] = [
    arcLine(cx, bz, radius, ends, Math.PI / 2 - opening),
    arcLine(cx, bz, radius, Math.PI / 2 + opening, Math.PI - ends),
    [[cx - Math.cos(ends) * radius, 0, 77.5], [-138, 0, 77.5]],
    [[-82, 0, 77.5], [cx + Math.cos(ends) * radius, 0, 77.5]],
  ]
  for (const line of walls) {
    m.strip(line, section, '#eceae3', 'plain', false)
    m.strip(line.map(([x, , z]): Vec => [x, 0.5, z]), cap, '#d8d5cb', 'plain', false)
    ground.blockLine(line.map(([x, , z]): Point => [x, z]), 0.5)
  }
}

/** The drop-off at the admin block's porch: slab paving fanning round a half-round planter with a clipped dome. */
function porch(m: Mould, ground: Ground, forest: Forest) {
  const court: Point[] = [[-138.4, 99], [-136, 99], [-134, 102], [-133, 111], [-135, 114], [-139, 116], [-141, 117], [-145, 116], [-145, 109.3], [-138.4, 109.3]]
  ground.fill(court, 'slabs', 7)
  const [x, z, radius] = [-137.2, GARDEN[1], 2.5]
  m.arc(x, z, radius - 0.4, radius, 0, 0.5, '#d9d2c0', 'stone', -Math.PI / 2, Math.PI / 2)
  m.ring(x, z, 0, radius - 0.4, 0.42, '#5b412f', 'earth', -Math.PI / 2, Math.PI / 2)
  m.ball(x + 0.35, 0.45, z, 1.75, '#7d9434', 'hedge', 0.6, lod.light ? 1 : 2)
  for (const [dx, dz, colour] of [[0.5, -1.3, '#8c5a3c'], [0.7, 1.2, '#8c5a3c'], [1.5, 0, '#6c9a2e']] as const) forest.add('bush', x + dx, z + dz, 0.8, colour, 0.5)
  ground.blockCircle(x + 0.3, z, radius - 0.2)
}

export function* fountainGarden(ground: Ground, forest: Forest, parent: THREE.Object3D, light?: boolean): Generator<undefined, void> {
  const [cx, cz] = GARDEN
  isLight(light)
  pools.length = 0
  pools.push([cx, cz, 9])
  lit.value.set(cx, cz, LANTERNS, 0.7)
  ground.disc(cx, cz, 0, 30, 'lawn', 5)
  PATHS.forEach(({ reach, width }, axis) => {
    const [dx, dz] = [Math.round(Math.cos((axis * Math.PI) / 2)), Math.round(Math.sin((axis * Math.PI) / 2))]
    ground.ribbon([[cx + dx * 5, cz + dz * 5], [cx + dx * 20.5, cz + dz * 20.5]], 3, 'slabs', 8)
    ground.ribbon([[cx + dx * 20.5, cz + dz * 20.5], [cx + dx * reach, cz + dz * reach]], width, 'slabs', 8)
  })
  ground.disc(cx, cz, 14.1, 17, 'slabs', 7)
  ground.blockCircle(cx, cz, 4.6)
  function* shape(floor: Ground, plants: Forest, water: THREE.Object3D, flowers: THREE.Object3D): Generator<undefined, Mould> {
    const m = new Mould()
    pool(m, water, cx, cz)
    yield
    hedges(m, floor, cx, cz)
    yield
    pergola(m, floor, plants, flowers, cx, cz)
    yield
    bow(m, floor, cx)
    porch(m, floor, plants)
    yield
    return m
  }
  if (lod.light) (yield* shape(ground, forest, parent, parent)).build(parent, 'landmark garden')
  else {
    // From far off the garden is drawn the way a weak device draws it: a third of the triangles, and no loose blossom.
    const levels = new THREE.LOD()
    const near = new THREE.Group()
    const close = yield* shape(ground, forest, parent, near)
    close.build(near, 'landmark garden')
    yield
    const lamps = pools.length
    lod.light = true
    const rough = yield* shape(NOWHERE as Ground, NOWHERE as Forest, new THREE.Group(), near)
    const far = rough.build(levels, 'landmark garden far')
    lod.light = false
    pools.length = lamps
    levels.position.set(cx, 0, cz)
    for (const level of [near, far]) {
      level.position.set(-cx, 0, -cz)
      level.updateMatrix()
    }
    levels.addLevel(near, 0)
    levels.addLevel(far, FAR, 0.08)
    levels.name = 'landmark garden levels'
    parent.add(levels)
  }
  lightPools(parent, 'landmark garden light', pools)

  for (const [x, z, size] of [[-84, 97, 1.1], [-84.5, 116, 1], [-124.5, 96, 1.15], [-124, 118, 1.05], [-91, 130, 1.1], [-117, 131, 1], [-118, 83, 1.1], [-90, 83.5, 1.05]]) {
    forest.add('palm', x, z, size, '#7f9a4a')
  }
}
