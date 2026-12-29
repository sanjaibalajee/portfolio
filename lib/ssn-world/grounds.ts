import * as THREE from 'three'
import { bareGround, court, fromField, type Field } from './fields'
import { along, bounds, distanceToSegment, inside, insideOf, random } from './geo'
import type { Ground } from './ground'
import type { Kit } from './kit'
import { crownAt, landOf, type Crown, type Land } from './land-data'
import type { Laid } from './land-surface'
import { SPREAD, type Species } from './land-trees'
import { heightAt } from './landmarks'
import { shared, type Surface } from './materials'
import { GARDEN, GATE, TOWER } from './places'
import { glowTexture } from './textures'
import type { Forest } from './trees'
import type { Campus, Point } from './types'

const LEAF = ['#7fa63f', '#8db546', '#6f9638', '#9cb84a', '#76a048', '#a9bd52', '#65903c']
const ROAD: Record<string, { kind: Surface; order: number }> = {
  main: { kind: 'asphalt', order: 3 }, service: { kind: 'asphalt', order: 2 }, primary: { kind: 'highway', order: 4 },
  track: { kind: 'dirt', order: 1 }, footway: { kind: 'concrete', order: 1 }, path: { kind: 'concrete', order: 1 },
}
const AREA: Record<string, { kind: Surface; order: number }> = {
  water: { kind: 'water', order: 1 }, lawn: { kind: 'lawn', order: 0 }, garden: { kind: 'lawn', order: 0 }, parking: { kind: 'concrete', order: 1 },
  paving: { kind: 'concrete', order: 1 }, plaza: { kind: 'granite', order: 1 }, sand: { kind: 'dirt', order: 0 },
  cricket: { kind: 'turf', order: 2 }, athletics: { kind: 'track', order: 2 }, soccer: { kind: 'turf', order: 3 },
  tennis: { kind: 'court', order: 2 }, basketball: { kind: 'court', order: 2 }, court: { kind: 'court', order: 2 },
}
/** A walk this wide or wider is laid in grey blocks with red bands; narrower ones are plain concrete. */
const WALK = 2.6

const close = (ring: Point[]): Point[] => [...ring, ring[0]]

/** Milliseconds of work between rests, when something is built a slice at a time. */
const SLICE = 4
/** Says when a slice is used up. Call `rested` after each rest. */
function pacer() {
  let until = performance.now() + SLICE
  return { due: () => performance.now() > until, rested: () => void (until = performance.now() + SLICE) }
}
/** Runs a sliced job in one go. */
function finish<T>(job: Generator<undefined, T>) {
  let step = job.next()
  while (!step.done) step = job.next()
  return step.value
}

/** A line `off` metres to one side of another. */
const beside = (line: Point[], off: number): Point[] => line.map(([x, z], i) => {
  const [ax, az] = line[Math.max(0, i - 1)]
  const [bx, bz] = line[Math.min(line.length - 1, i + 1)]
  const length = Math.hypot(bx - ax, bz - az) || 1
  return [x - ((bz - az) / length) * off, z + ((bx - ax) / length) * off]
})

export function layGround(campus: Campus, ground: Ground, kit: Kit) {
  finish(laying(campus, ground, kit))
}

/** The same, a few milliseconds at a time: call `next` until it is done. */
export function* laying(campus: Campus, ground: Ground, kit: Kit): Generator<undefined, void> {
  const pace = pacer()
  ground.lay(landOf(campus))
  for (const { kind, width, line } of campus.roads) {
    if (pace.due()) {
      yield
      pace.rested()
    }
    const style: { kind: Surface | Laid; order: number } = (kind === 'footway' || kind === 'path') && width >= WALK
      ? { kind: 'walk', order: 1 } : ROAD[kind] ?? { kind: 'asphalt', order: 2 }
    ground.ribbon(line, width, style.kind, style.order)
    // The storm drain runs under slabs along one side of the main road.
    if (kind === 'main') ground.ribbon(beside(line, width / 2 + 1), 1.1, 'drain', 1, false)
    if (kind === 'primary') for (const { x, z, angle } of along(line, 9)) {
      if (Math.abs(x - 860) < 120 && z > -450 && z < 560) kit.box('#dcd9cd', x, 0, z, 3, 0.02, 0.16, { yaw: -angle })
    }
  }
  for (const { kind, ring } of campus.areas) {
    if (pace.due()) {
      yield
      pace.rested()
    }
    const style = AREA[kind]
    if (!style || ring.length < 3) continue
    const { x0, x1, z0, z1 } = bounds(ring)
    // The largest "lawn" on the old map is really woodland around the tower.
    if (kind === 'lawn' && x1 - x0 > 200) continue
    ground.fill(ring, style.kind, style.order)
    if (kind === 'water') ground.block([ring])
    if (kind === 'athletics') {
      const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2]
      for (let lane = 1; lane < 6; lane++) {
        const inset = (value: number, middle: number, half: number) => middle + (value - middle) * (1 - (lane * 1.3) / half)
        ground.ribbon(close(ring.map(([x, z]): Point => [inset(x, cx, (x1 - x0) / 2), inset(z, cz, (z1 - z0) / 2)])), 0.1, 'paint', 4)
      }
    }
    if (kind === 'soccer' || kind === 'basketball' || kind === 'tennis') courtLines(kind, court(ring), ground, kit)
  }
  // Worn to earth by play: the cricket strip and the goalmouths. Keeps the mown blades off them.
  for (const ring of bareGround(campus)) ground.fill(ring, 'dirt', 4)
}

/** Painted lines, measured on the field itself so they turn with it. The outline is the outer line. */
function courtLines(kind: string, field: Field, ground: Ground, kit: Kit) {
  const { across, along: deep } = field
  const at = (x: number, z: number) => fromField(field, x, z)
  const line = kind === 'soccer' ? 0.14 : 0.07
  const draw = (points: Point[]) => ground.ribbon(points, line, 'paint', 5)
  draw([at(-across, -deep), at(across, -deep), at(across, deep), at(-across, deep), at(-across, -deep)])
  draw([at(-across, 0), at(across, 0)])
  if (kind !== 'tennis') {
    const radius = kind === 'soccer' ? Math.min(9.15, across * 0.3) : 1.8
    ground.disc(field.x, field.z, radius - line, radius, 'paint', 5)
  }
  for (const end of [-1, 1]) {
    const box = (wide: number, far: number) => draw([at(-wide, end * deep), at(-wide, end * (deep - far)), at(wide, end * (deep - far)), at(wide, end * deep)])
    if (kind === 'soccer') {
      box(Math.min(20.16, across * 0.62), Math.min(16.5, deep * 0.32))
      box(Math.min(9.16, across * 0.3), Math.min(5.5, deep * 0.11))
    } else if (kind === 'basketball') {
      box(2.45, 5.8)
      const arc: Point[] = []
      for (let i = 0; i <= 16; i++) {
        const angle = (i / 16) * Math.PI
        arc.push(at(Math.cos(angle) * Math.min(6.75, across - 0.9), end * (deep - 1.575 - Math.sin(angle) * 6.75)))
      }
      draw(arc)
    } else {
      draw([at(-across * 0.75, end * deep), at(-across * 0.75, 0)])
      draw([at(across * 0.75, end * deep), at(across * 0.75, 0)])
      draw([at(-across * 0.75, end * deep * 0.54), at(across * 0.75, end * deep * 0.54)])
      draw([at(0, end * deep * 0.54), at(0, 0)])
    }
  }
  if (kind === 'tennis') kit.box('#e9e9e4', field.x, 0.1, field.z, across * 2, 0.9, 0.05, { yaw: field.yaw })
}

/** Striped kerbs along the main road, lamp posts, and what they light at dusk. */
export function furnishRoads(campus: Campus, ground: Ground, kit: Kit, parent: THREE.Object3D) {
  return finish(furnishing(campus, ground, kit, parent))
}

/** The same, a few milliseconds at a time: call `next` until it is done, and the last value is the nightly update. */
export function* furnishing(campus: Campus, ground: Ground, kit: Kit, parent: THREE.Object3D): Generator<undefined, () => void> {
  const lamps: Point[] = []
  const pace = pacer()
  const inCampus = insideOf(campus.boundary)
  const { onRoad } = fileRoads(campus)
  for (const road of campus.roads) {
    if (road.kind !== 'main' && road.kind !== 'service') continue
    const crossing = (p: Point, slack: number) => onRoad(p, slack, road)
    for (const side of [-1, 1]) {
      if (road.kind === 'main') for (const [i, { x, z, angle }] of along(road.line, 1, 0.5).entries()) {
        if (pace.due()) {
          yield
          pace.rested()
        }
        const off = road.width / 2 + 0.12
        const p: Point = [x - Math.sin(angle) * off * side, z + Math.cos(angle) * off * side]
        if (Math.hypot(p[0] - GATE[0], p[1] - GATE[1]) < 46 || p[0] > 724 || crossing(p, 0.6)) continue
        kit.box(i % 2 ? '#e2b338' : '#24211d', p[0], 0, p[1], 1, 0.2, 0.24, { yaw: -angle })
      }
      along(road.line, 34, side > 0 ? 8 : 25).forEach(({ x, z, angle }) => {
        const off = road.width / 2 + 0.9
        const p: Point = [x - Math.sin(angle) * off * side, z + Math.cos(angle) * off * side]
        if (!inCampus(p) || crossing(p, 0.9) || ground.isSolid(...p) || Math.hypot(p[0] - GATE[0], p[1] - GATE[1]) < 62) return
        const lean = -angle + (side > 0 ? 0 : Math.PI)
        const reach: Point = [p[0] + Math.sin(angle) * 1.5 * side, p[1] - Math.cos(angle) * 1.5 * side]
        kit.cylinder('#7d8487', p[0], 0, p[1], 0.075, 5.6)
        kit.box('#7d8487', (p[0] + reach[0]) / 2, 5.55, (p[1] + reach[1]) / 2, 0.08, 0.08, 1.6, { yaw: lean })
        ground.mark(...p)
        lamps.push(reach)
      })
    }
  }
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2 + 0.42
    const p: Point = [TOWER[0] + Math.cos(angle) * 41.6, TOWER[1] + Math.sin(angle) * 41.6]
    kit.cylinder('#7d8487', p[0], 0, p[1], 0.075, 5.6)
    lamps.push(p)
  }

  const bulbs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.14, 0.24), new THREE.MeshLambertMaterial({ color: '#f1efe6', emissive: '#ffc983' }), lamps.length)
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(22, 22).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), lamps.length)
  const matrix = new THREE.Matrix4()
  lamps.forEach(([x, z], i) => {
    bulbs.setMatrixAt(i, matrix.makeTranslation(x, 5.5, z))
    pools.setMatrixAt(i, matrix.makeTranslation(x, 0.12 + heightAt(x, z), z))
  })
  parent.add(bulbs, pools)
  return () => {
    bulbs.material.emissiveIntensity = shared.night.value * 2.4
    pools.material.opacity = shared.night.value
    pools.visible = shared.night.value > 0.02
  }
}

/** A short path from each entrance to the nearest road, when nothing stands in the way. */
export function pathsToDoors(campus: Campus, ground: Ground, doors: { at: Point; out: Point }[]) {
  const roads = campus.roads.filter(road => road.kind === 'main' || road.kind === 'service' || road.kind === 'footway')
  for (const { at, out } of doors) {
    let best: Point | null = null
    let shortest = 46
    for (const { line } of roads) for (const { x, z } of along(line, 1.5)) {
      const [dx, dz] = [x - at[0], z - at[1]]
      const length = Math.hypot(dx, dz)
      if (length >= shortest || dx * out[0] + dz * out[1] < length * 0.35) continue
      const crosses = along([at, [x, z]], 1.5, 1).some(p => campus.buildings.some(b => inside([p.x, p.z], b.outer)))
      if (crosses) continue
      best = [x, z]
      shortest = length
    }
    if (best) ground.ribbon([at, best], 3, 'concrete', 1)
  }
}

type Box = { x0: number; x1: number; z0: number; z1: number }
type Setting = { road: number; gardens: { ring: Point[]; box: Box }[]; home: (p: Point) => boolean }

/** Where planting follows what the photos show rather than the general rule. */
const YARD = { x0: -196, x1: -166.5, z0: 124, z1: 171 }
/** Which side of the yard path, walking it from its first point, faces away from the stalls. */
const YARD_AWAY = -1
const CIVIL_COURTS = { x0: -95, x1: 160, z0: 340, z1: 420 }
const within = (box: Box, [x, z]: Point) => x > box.x0 && x < box.x1 && z > box.z0 && z < box.z1

type Stretch = { a: Point; b: Point; half: number; drive: boolean; road: Campus['roads'][number] }
const BLOCK = 40
/** How far from a stretch it can still be found, in metres. */
const LOOK = 20

/** Every stretch of road and path, filed by the squares it passes near, so nothing has to search them all. */
function fileRoads(campus: Campus) {
  const squares = new Map<number, Stretch[]>()
  const key = (x: number, z: number) => Math.floor(x / BLOCK) * 4096 + Math.floor(z / BLOCK)
  for (const road of campus.roads) for (let i = 1; i < road.line.length; i++) {
    const { line, width, kind } = road
    const stretch: Stretch = { a: line[i - 1], b: line[i], half: width / 2, drive: kind === 'main' || kind === 'service', road }
    const [x0, x1] = [Math.min(stretch.a[0], stretch.b[0]) - LOOK, Math.max(stretch.a[0], stretch.b[0]) + LOOK]
    const [z0, z1] = [Math.min(stretch.a[1], stretch.b[1]) - LOOK, Math.max(stretch.a[1], stretch.b[1]) + LOOK]
    for (let x = Math.floor(x0 / BLOCK); x <= Math.floor(x1 / BLOCK); x++) for (let z = Math.floor(z0 / BLOCK); z <= Math.floor(z1 / BLOCK); z++) {
      const list = squares.get(x * 4096 + z)
      if (list) list.push(stretch)
      else squares.set(x * 4096 + z, [stretch])
    }
  }
  return {
    /** Metres from the edge of the nearest road, or of the nearest road or path of any kind. Never looks further than 20 m. */
    roadEdge(p: Point, drivenOnly: boolean) {
      let best = Infinity
      for (const { a, b, half, drive } of squares.get(key(p[0], p[1])) ?? []) if (drive || !drivenOnly) best = Math.min(best, distanceToSegment(p, a, b) - half)
      return best
    },
    /** Is this on any road or path but the one named, or within `slack` metres of its edge? */
    onRoad: (p: Point, slack: number, but: Stretch['road']) =>
      squares.get(key(p[0], p[1]))?.some(({ a, b, half, road }) => road !== but && distanceToSegment(p, a, b) < half + slack) ?? false,
  }
}

/** Which tree a crown seen from the air most likely is, from its size, its colour and what it stands beside. */
function speciesOf(crown: Crown, p: Point, chance: number, { road, gardens, home }: Setting): Species {
  const { radius, yellow, light } = crown
  if (within(YARD, p)) return 'grove'
  if (within(CIVIL_COURTS, p) && radius < 3.6) return chance < 0.6 ? 'fan' : 'royal'
  if (!home(p)) return radius > 5.5 ? 'rain' : chance < 0.12 ? 'coconut' : chance < 0.2 ? 'casuarina' : chance < 0.6 ? 'neem' : 'grove'
  const garden = gardens.some(({ ring, box }) => within(box, p) && inside(p, ring))
  if (garden && radius < 3.4) return chance < 0.3 ? 'date' : chance < 0.42 ? 'fan' : chance < 0.6 ? 'royal' : chance < 0.72 ? 'coconut' : chance < 0.86 ? 'grove' : 'neem2'
  // Broad shade trees line the roads: rain trees where there is room, neem between.
  if (road < 16) return radius > 4.6 ? (chance < 0.5 ? 'rain' : 'rain2') : radius > 2.8 ? (chance < 0.5 ? 'neem' : 'neem2') : chance < 0.25 ? 'royal' : 'grove'
  if (radius > 5.2) return chance < 0.6 ? 'rain' : 'rain2'
  if (radius < 3.2 && yellow && light >= 2) return chance < 0.55 ? 'coconut' : 'grove'
  if (radius < 2.6) return chance < 0.55 ? 'grove' : chance < 0.59 ? 'casuarina' : chance < 0.7 ? 'coconut' : 'neem2'
  return chance < 0.42 ? 'neem' : chance < 0.72 ? 'neem2' : chance < 0.9 ? 'rain2' : 'grove'
}

const TONE: Record<Species, string> = {
  rain: '#86a845', rain2: '#7fa63f', neem: '#6f9638', neem2: '#76a048', grove: '#93b34a', coconut: '#93ad45', royal: '#7f9a4a',
  fan: '#7d9c48', date: '#8a9f62', casuarina: '#6f8a58', bougainvillea: '#d42fb8', scrub: '#7f8f45', bush: '#7fa63f',
}
/** No palm is three times the size of another, whatever its crown looked like from above. */
const GROWTH: Partial<Record<Species, [number, number]>> = {
  coconut: [0.8, 1.2], royal: [0.85, 1.3], fan: [0.8, 1.35], date: [0.8, 1.3], casuarina: [0.7, 1.3], grove: [0.6, 1.5], rain: [0.5, 1.35], rain2: [0.5, 1.35], neem: [0.55, 1.6], neem2: [0.55, 1.6],
}
const BLOOM = ['#d42fb8', '#c92a9a', '#e0457a', '#d9662f', '#e8e2d4']

/** Every crown the survey found becomes a tree, moved off anything built and dropped if there is nowhere to stand. */
function* plantSurvey(land: Land, campus: Campus, ground: Ground, forest: Forest, light: boolean): Generator<undefined, void> {
  const pace = pacer()
  const next = random(2025)
  const colour = new THREE.Color()
  const { roadEdge } = fileRoads(campus)
  const edge = bounds(campus.boundary)
  const setting: Setting = {
    road: Infinity,
    gardens: campus.areas.filter(area => area.kind === 'lawn' || area.kind === 'garden').map(({ ring }) => ({ ring, box: bounds(ring) })),
    home: insideOf(campus.boundary),
  }
  /** A trunk needs clear ground: step off roads, courts and buildings, but no further than the crown reaches. */
  const stand = ([x, z]: Point, radius: number): Point | null => {
    const clear = (px: number, pz: number) => (ground.isWild(px, pz, 0.9) || (ground.isMown(px, pz) && !ground.isSolid(px, pz))) && roadEdge([px, pz], false) > 0.5
    if (clear(x, z)) return [x, z]
    for (let far = 1.5; far <= Math.max(3, radius * 0.85); far += 1.5) for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4 + far
      const [px, pz] = [x + Math.cos(angle) * far, z + Math.sin(angle) * far]
      if (clear(px, pz)) return [px, pz]
    }
    return null
  }
  for (let i = 0; i < land.crowns.count; i++) {
    if (pace.due()) {
      yield
      pace.rested()
    }
    const crown = crownAt(land.crowns, i)
    const chance = next()
    const spot = stand([crown.x, crown.z], crown.radius)
    // The fountain garden is laid out by hand: its ring of blossom reads as crowns from the air, and is not.
    if (!spot || Math.hypot(spot[0] - GATE[0], spot[1] - GATE[1]) < 24 || Math.hypot(spot[0] - GARDEN[0], spot[1] - GARDEN[1]) < 20.5) continue
    const y = heightAt(...spot)
    if (crown.flowering) {
      forest.add('bougainvillea', ...spot, Math.min(1.8, crown.radius / SPREAD.bougainvillea), BLOOM[Math.floor(next() * (next() < 0.8 ? 2 : BLOOM.length))], y)
      continue
    }
    setting.road = roadEdge(spot, true)
    // On a slow machine the far country keeps every other tree.
    if (light && !setting.home(spot) && chance < 0.5) continue
    const kind = speciesOf(crown, spot, next(), setting)
    const [least, most] = GROWTH[kind] ?? [0.6, 1.5]
    const size = Math.min(most, Math.max(least, (crown.radius / SPREAD[kind]) * 1.06))
    colour.set(TONE[kind]).offsetHSL((crown.yellow ? -0.018 : 0.012) + (next() - 0.5) * 0.03, (next() - 0.5) * 0.1, (crown.light - 1.5) * 0.028 + (next() - 0.5) * 0.04)
    // Now and then a tree in flower or turning: a yellow head among the green.
    if (chance > 0.975 && kind.startsWith('rain')) colour.set('#c9b03a')
    forest.add(kind, ...spot, size, colour, y)
    ground.shade(...spot, Math.max(2.5, crown.radius * 1.3), kind === 'grove' || SPREAD[kind] < 3 ? 0.55 : 0.9)
  }
  yield
  pace.rested()
  // The food yard: bare earth in dappled shade, under more thin trees than can be told apart from the air.
  for (let x = YARD.x0 + 2; x < YARD.x1; x += 4.6) for (let z = YARD.z0 + 2; z < YARD.z1; z += 4.6) {
    const p: Point = [x + (next() - 0.5) * 3, z + (next() - 0.5) * 3]
    ground.bare(...p, 5, 0.7)
    if (!ground.isWild(...p, 1.2) || forest.crowded(...p, 3.6)) continue
    forest.add('grove', ...p, 0.8 + next() * 0.5, colour.set(TONE.grove).offsetHSL((next() - 0.5) * 0.03, 0, (next() - 0.5) * 0.06), heightAt(...p))
    ground.shade(...p, 4.5, 0.5)
  }
  // Thorn scrub wherever the survey found rough low growth, thicker inside the fence where you can walk up to it.
  const tries = light ? 5200 : 16000
  for (let i = 0; i < tries; i++) {
    if (pace.due()) {
      yield
      pace.rested()
    }
    const p: Point = [edge.x0 - 60 + next() * (edge.x1 - edge.x0 + 120), edge.z0 - 40 + next() * (edge.z1 - edge.z0 + 80)]
    const soil = ground.soil(...p)
    if ((soil !== 'scrub' && !(soil === 'dry' && next() < 0.25)) || !ground.isWild(...p, 1.2) || roadEdge(p, false) < 0.5) continue
    colour.set(TONE.scrub).offsetHSL((next() - 0.5) * 0.05, (next() - 0.5) * 0.15, (next() - 0.5) * 0.08)
    forest.add(next() < 0.8 ? 'scrub' : 'bush', ...p, 0.6 + next() * 0.9, colour, heightAt(...p))
  }
}

/** With no survey to go by: woods inside the fence and scrub outside it, wherever nothing is built. */
function* plantByGuess(campus: Campus, ground: Ground, forest: Forest, light: boolean): Generator<undefined, void> {
  const pace = pacer()
  const next = random(2025)
  const edge = bounds(campus.boundary)
  const pick = <T,>(list: T[]) => list[Math.floor(next() * list.length)]
  const step = light ? 11.5 : 8.6
  for (let x = edge.x0 - 60; x < edge.x1 + 130; x += step) for (let z = edge.z0 - 40; z < edge.z1 + 60; z += step) {
    if (pace.due()) {
      yield
      pace.rested()
    }
    const p: Point = [x + (next() - 0.5) * step * 0.95, z + (next() - 0.5) * step * 0.95]
    const home = inside(p, campus.boundary)
    if (next() < (home ? 0.1 : 0.72) || !ground.isWild(...p, 2.3) || Math.hypot(p[0] - GATE[0], p[1] - GATE[1]) < 30) continue
    const size = 0.5 + next() ** 1.6 * 0.7
    const colour = new THREE.Color(pick(LEAF)).offsetHSL((next() - 0.5) * 0.03, 0, (next() - 0.5) * 0.05)
    forest.add(pick(['rain', 'rain2', 'neem', 'neem2', 'neem', 'grove'] as const), ...p, size, next() < 0.035 ? '#d8b838' : colour)
    ground.shade(...p, 5 * size + 2, 0.8)
  }
  for (let i = 0; i < (light ? 1100 : 3600); i++) {
    if (pace.due()) {
      yield
      pace.rested()
    }
    const p: Point = [edge.x0 + next() * (edge.x1 - edge.x0), edge.z0 + next() * (edge.z1 - edge.z0)]
    if (!inside(p, campus.boundary) || !ground.isWild(...p, 1)) continue
    forest.add(next() < 0.5 ? 'scrub' : 'bush', ...p, 0.7 + next() * 1.1, next() < 0.06 ? pick(['#d42fb8', '#d9b631', '#e2e0d2']) : pick(LEAF))
  }
}

/** A clipped hedge down one or both sides of a walk, broken wherever something crosses it. */
function hedge(line: Point[], off: number, sides: number[], ground: Ground, forest: Forest) {
  for (const side of sides) along(beside(line, off * side), 0.8, 0.4).forEach(({ x, z }, i) => {
    if (!ground.isWild(x, z, 0.3) && (!ground.isMown(x, z) || ground.isSolid(x, z))) return
    forest.add('bush', x, z, 0.62 + (i % 3) * 0.03, ['#5f8436', '#6b923a', '#577d31'][i % 3], heightAt(x, z) - 0.05)
  })
}

export function plant(campus: Campus, ground: Ground, forest: Forest, light: boolean) {
  finish(planting(campus, ground, forest, light))
}

/** The same, a few milliseconds at a time: call `next` until it is done. */
export function* planting(campus: Campus, ground: Ground, forest: Forest, light: boolean): Generator<undefined, void> {
  const pace = pacer()
  const land = landOf(campus)
  ground.plain = light
  if (land) yield* plantSurvey(land, campus, ground, forest, light)
  else yield* plantByGuess(campus, ground, forest, light)
  yield
  pace.rested()
  // The spine walk and the path past the food stalls run between hedges; so does any other broad walk through a lawn.
  for (const { kind, width, line } of campus.roads) {
    if (kind !== 'footway' || width < WALK) continue
    const [[ax, az], [bx, bz]] = [line[0], line[line.length - 1]]
    const spine = Math.abs(az - 172.5) < 3 && Math.abs(bz - 172.5) < 3
    const yard = Math.abs(ax + 164.7) < 2 && az < 130
    // The stalls plant their own hedge on the yard side of their path.
    if (spine || yard) hedge(line, width / 2 + 1.35, spine ? [-1, 1] : [YARD_AWAY], ground, forest)
  }
  const next = random(77)
  const { roadEdge } = fileRoads(campus)
  yield
  pace.rested()
  // A clipped border around every building.
  for (const { outer } of campus.buildings) {
    if (pace.due()) {
      yield
      pace.rested()
    }
    along(close(outer), 2.4, 1).forEach(({ x, z, angle }) => {
      for (const side of [-1, 1]) {
        const p: Point = [x - Math.sin(angle) * 1.7 * side, z + Math.cos(angle) * 1.7 * side]
        if (inside(p, outer) || next() < 0.3 || !ground.isWild(...p, 0.4) || roadEdge(p, false) < 0.3) continue
        forest.add('bush', ...p, 0.65 + next() * 0.35, next() < 0.08 ? '#d9b631' : LEAF[Math.floor(next() * LEAF.length)])
      }
    })
  }
}
