import * as THREE from 'three'
import { centroid, inside, random } from '../geo'
import type { Ground } from '../ground'
import type { Hall, Point, Wing } from '../types'
import type { Detail } from './detail'
import { OPENING, WALL, type WallKind } from './facade'
import { finishOf, pick, usual, type Colonnade, type Compass, type Finish, type Rule } from './finish'
import type { Letters } from './letters'
import { edgesOf, FLOOR, floorOf, mainWing, PARAPET, roofOf, sizeOf, type Edge } from './plan'
import { FINISH, type Roofs } from './roof'
import type { Style, Walls } from './walls'

export type Works = { walls: Walls; roofs: Roofs; detail: Detail; letters: Letters; ground: Ground; light: boolean }

const TRIM = { 'old-white': '#ebe9e3', 'blue-white': '#eceef0', 'new-white': '#f3f3f1', concrete: '#8f8c85', 'red-tile': '#e6d9b8', sheet: '#9aa3ab' }
const ROOF = { grey: '#a9a498', white: '#dddbd3', red: '#a8523b', sheet: '#8d97a0', glass: '#9fb4c0', deck: '#b3a892' }
const STEEL = '#8a8f94'
const TANK = '#18191b'
const GLAZED = new Set<WallKind>([WALL.punched, WALL.hostel, WALL.tall, WALL.triple, WALL.wide])
const BARE = new Set<WallKind>([WALL.frame, WALL.sheet, WALL.glass, WALL.stair])

const compass = ({ nx, nz }: Edge): Compass => (Math.abs(nx) > Math.abs(nz) ? (nx > 0 ? 'e' : 'w') : nz > 0 ? 's' : 'n')
const span = (ring: Point[]) => {
  const xs = ring.map(p => p[0])
  const zs = ring.map(p => p[1])
  return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] as const
}
const square = ([x, z]: Point, half: number): Point[] => [[x - half, z - half], [x + half, z - half], [x + half, z + half], [x - half, z + half]]
const loopOf = (ring: Point[]) => edgesOf({ outer: ring, floors: 1, roof: 'grey' })
const along = (edge: Edge, s: number, out = 0): Point => [edge.a[0] + edge.dx * s + edge.nx * out, edge.a[1] + edge.dz * s + edge.nz * out]

function ruleFor(finish: Finish, edge: Edge, wing: number): Rule | undefined {
  const [x, z] = along(edge, edge.length / 2)
  return finish.rules?.find(rule =>
    (rule.wing === undefined || rule.wing === wing) && (rule.court === undefined || rule.court === edge.ring > 0) &&
    (!rule.side || (edge.ring === 0 && rule.side === compass(edge))) &&
    (!rule.box || (x >= rule.box[0] && x <= rule.box[1] && z >= rule.box[2] && z <= rule.box[3])))
}

/** Builds one building: walls for the shader, the roof and what stands on it, and the parts that stand out from the walls. */
export function raiseHall(hall: Hall, works: Works) {
  const next = random([...hall.id].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 7))
  const finish = finishOf(hall)
  const seed = next()
  const main = mainWing(hall)
  hall.wings.forEach((wing, index) => {
    if (canopy(hall, wing, works)) return
    raiseWing(hall, wing, index, finish, { seed, next, tower: wing !== main && sizeOf(wing.outer) < 70 && hall.wings.length > 1 }, works)
  })
  const entrance = finish.entrance ?? (hall.kind === 'site' || hall.kind === 'shed' ? 'none' : 'porch')
  if (hall.door && entrance !== 'none') porch(hall, finish, entrance === 'portico', works)
}

/** Cycle sheds, bus shelters and door canopies are a roof on posts, not a room. */
function canopy(hall: Hall, wing: Wing, { roofs, detail, ground }: Works) {
  const [x0, x1, z0, z1] = span(wing.outer)
  const slim = Math.min(x1 - x0, z1 - z0) < 6.5 || sizeOf(wing.outer) < 45
  const open = (wing.roof === 'deck' && sizeOf(wing.outer) < 60) || (hall.kind === 'shed' && hall.look === 'sheet' && slim && wing.floors <= 1)
  if (!open || wing.base) return false
  const sheet = wing.roof !== 'deck'
  const top = sheet ? 2.5 : 3.1
  roofs.flat(wing.outer, [], top, sheet ? ROOF.sheet : ROOF.white, sheet ? FINISH.sheet : FINISH.slab)
  roofs.flat([...wing.outer].reverse(), [], top - (sheet ? 0.04 : 0.18), sheet ? '#6f7880' : '#d8d6cf')
  for (const edge of loopOf(wing.outer)) {
    if (!sheet) detail.ledge(edge, 0, edge.length, top - 0.18, top, 0.02, '#ebe9e3')
    const posts = Math.max(1, Math.round(edge.length / 4.5))
    for (let k = 0; k < posts; k++) {
      const [x, z] = along(edge, (k / posts) * edge.length, -0.12)
      detail.post(sheet ? STEEL : '#e4e2dc', x, 0, z, sheet ? 0.04 : 0.11, top - 0.04, sheet ? 4 : 8)
      ground.blockCircle(x, z, 0.2)
    }
  }
  ground.clear(wing.outer)
  return true
}

type Lot = { seed: number; next: () => number; tower: boolean }

function raiseWing(hall: Hall, wing: Wing, index: number, finish: Finish, { seed, next, tower }: Lot, works: Works) {
  const { walls, roofs, detail, letters, ground, light } = works
  const trim = TRIM[hall.look]
  const floor = floorOf(wing)
  const roof = roofOf(wing)
  const levels = Math.max(1, Math.floor(wing.floors))
  const raised = (wing.base ?? 0) > 0
  const site = hall.kind === 'site'
  const flatRoof = wing.roof !== 'sheet' && !site
  const parapet = finish.parapet ?? (hall.kind === 'academic' && hall.look === 'old-white' ? 1.25 : PARAPET)
  const top = roof + (flatRoof ? parapet : 0.12)
  const style: Style = { paint: hall.look, seed, floors: wing.floors, floor }
  const blank: Style = { ...style, floors: 99 }
  const edges = edgesOf(wing)
  const holes = wing.holes ?? []
  if (!raised) {
    ground.block([wing.outer, ...holes])
    ground.clear(wing.outer)
  }
  // A wall that backs onto another wing of the same building needs no trimmings.
  const others = hall.wings.filter(other => other !== wing && !(other.base ?? 0))
  const buried = (edge: Edge) => {
    const out = along(edge, edge.length / 2, 0.6)
    return others.some(other => roofOf(other) > roof - 1 && inside(out, other.outer))
  }
  const base = finish.wall ?? usual(hall)
  const hooded = finish.hoods ?? (hall.kind === 'hostel' || hall.kind === 'house')
  const longest = Math.max(...edges.map(edge => edge.length))

  for (const edge of edges) {
    const { length } = edge
    if (length < 0.05) continue
    const rule = ruleFor(finish, edge, index)
    const pattern = rule?.wall ?? (tower ? (length === longest ? WALL.stair : WALL.plain) : base)
    const width = pick(pattern, 0) === WALL.hostel ? 3.3 : pick(pattern, 1) === WALL.triple ? 4.4 : 3.7
    const bays = length > 2.7 ? Math.max(1, Math.round(length / width)) : 0
    const bay = bays ? length / bays : 4
    const kindAt = (level: number): WallKind => {
      const kind = pick(pattern, level)
      return bays || BARE.has(kind) ? kind : WALL.plain
    }
    // One strip of wall per run of floors that share a treatment, with the plinth below and the parapet above.
    let from = 0
    for (let level = 1; level <= levels; level++) {
      if (level < levels && kindAt(level) === kindAt(from)) continue
      const y0 = from === 0 ? wing.base ?? 0 : floor + from * FLOOR
      walls.quad(edge.a, edge.b, y0, level === levels ? top : floor + level * FLOOR, kindAt(from), 0, bays || 0.5, bay, style)
      from = level
    }
    // The inside of the parapet is only ever seen from the air, which a phone can do without.
    if (flatRoof && !light) walls.quad(edge.b, edge.a, roof, top, WALL.plain, 0.5, 0.5, 4, blank)
    if (buried(edge) || rule?.bare) continue

    // A phone keeps the coping on the longer walls and lets the shader stand in for the thinner bands.
    if (flatRoof && (!light || length > 4)) detail.ledge(edge, -0.05, length + 0.05, top - 0.02, top + 0.08, 0.3, trim, -0.24)
    if (flatRoof && !light && !BARE.has(kindAt(levels - 1))) detail.ledge(edge, 0, length, roof - 0.12, roof + 0.02, 0.07, trim)
    if (!raised && floor > 0.1 && !site && !light) detail.ledge(edge, 0, length, 0, floor, 0.05, '#97928a')
    for (let level = 0; level < levels; level++) {
      const kind = kindAt(level)
      const hole = OPENING[kind]
      if (!hole) continue
      const y = floor + level * FLOOR
      const [x0, y0, x1, y1] = [hole[0], y + hole[1] * FLOOR, hole[2], y + hole[3] * FLOOR]
      if (kind === WALL.ribbon) {
        if (hall.look === 'new-white') detail.ledge(edge, 0, length, y1, y1 + 0.1, 0.42, trim)
        detail.ledge(edge, 0, length, y0 - 0.07, y0, 0.09, trim)
        continue
      }
      if (!GLAZED.has(kind)) continue
      const hoods = rule?.hoods ?? hooded
      // Small windows close together share one long sunshade.
      const shared = kind === WALL.hostel || light
      if (hoods && shared) detail.ledge(edge, 0, length, y1 + 0.02, y1 + 0.1, 0.45, trim)
      if (light && (shared || !hoods)) continue
      for (let k = 0; k < bays; k++) {
        const [a, b] = [(k + x0) * bay - 0.06, (k + x1) * bay + 0.06]
        if (hoods && !shared) detail.ledge(edge, a - 0.1, b + 0.1, y1 + 0.02, y1 + 0.1, 0.48, trim, 0, level === levels - 1)
        if (light) continue
        if (!shared) detail.ledge(edge, a, b, y0 - 0.06, y0, 0.1, trim, 0, false)
        if (rule?.shutters && (level > 0 || !rule.colonnade)) {
          // Shutters standing open at right angles to the wall.
          detail.ledge(edge, a - 0.02, a + 0.03, y0, y1, 0.42, rule.shutters, 0.02)
          detail.ledge(edge, b - 0.03, b + 0.02, y0, y1, 0.42, rule.shutters, 0.02)
        }
        // Air conditioners hang where they were wanted, not where they line up.
        if (next() < (hall.kind === 'hostel' ? 0.12 : 0.08)) {
          const s = (k + (kind === WALL.hostel ? 0.86 : 0.5)) * bay
          const low = kind === WALL.hostel ? y + 1.3 : y0 - 0.78
          if (low < 0.3) continue
          detail.ledge(edge, s - 0.42, s + 0.42, low, low + 0.56, 0.34, '#d6d6d0', 0.05)
          detail.ledge(edge, s - 0.26, s + 0.26, low + 0.07, low + 0.49, 0.015, '#3c4044', 0.39, false)
        }
      }
    }
    if (rule?.colonnade) colonnade(detail, ground, edge, rule.colonnade, floor, roof, top, trim)
    if (rule?.sign) {
      const { text, level, size = 0.45, ink } = rule.sign
      const [x, z] = along(edge, length / 2, rule.colonnade ? rule.colonnade.depth + 0.02 : 0.02)
      letters.add(text, [x, floor + level * FLOOR, z], [edge.nx, edge.nz], Math.min(size, (length * 0.9) / (text.length * 0.6)), ink)
    }
    // A rainwater pipe down from the roof at some of the corners.
    if (edge.ring === 0 && length > 4 && !site && !light && !rule?.colonnade && next() < 0.45) {
      const [x, z] = along(edge, 0.3, 0.1)
      detail.post(next() < 0.5 ? '#77584a' : '#9b9d9a', x, 0, z, 0.055, roof, 4)
    }
    if (site && edge.ring === 0 && length > (light ? 14 : 3)) scaffold(detail, edge, Math.max(1, light ? bays / 3 : bays), levels, roof, light)
  }

  roofs.flat(wing.outer, holes, roof, new THREE.Color(ROOF[wing.roof]).offsetHSL(0, 0, (next() - 0.5) * 0.04),
    wing.roof === 'red' ? FINISH.tile : wing.roof === 'sheet' ? FINISH.sheet : wing.roof === 'glass' ? FINISH.glass : wing.roof === 'deck' ? FINISH.deck : FINISH.slab)
  if (raised) roofs.flat([...wing.outer].reverse(), [], wing.base!, '#cfccc4')
  const taken: Point[][] = [...holes]
  for (const head of wing.heads ?? []) {
    const lid = roof + head.height
    for (const edge of loopOf(head.ring)) {
      walls.quad(edge.a, edge.b, roof, lid + 0.15, WALL.plain, 0.5, 0.5, 4, blank)
      detail.ledge(edge, -0.12, edge.length + 0.12, lid, lid + 0.14, 0.24, trim, -0.1)
    }
    roofs.flat(head.ring, [], lid, ROOF.grey)
    taken.push(head.ring)
    // A black water tank on top of most of them.
    if (head.height > 1.6 && sizeOf(head.ring) > 9 && next() < 0.7) tank(detail, ...centroid(head.ring), lid)
  }
  for (const ring of wing.skylights ?? []) {
    for (const edge of loopOf(ring)) walls.quad(edge.a, edge.b, roof, roof + 0.7, WALL.plain, 0.5, 0.5, 4, blank)
    roofs.flat(ring, [], roof + 0.7, ROOF.glass, FINISH.glass)
    taken.push(ring)
  }
  const lived = hall.kind === 'hostel' || hall.kind === 'academic' || hall.kind === 'house'
  if (!wing.heads && levels > 1 && flatRoof && lived) taken.push(...terrace(wing, roof, works, blank, next, hall.kind === 'hostel' ? 3 : 2))
  for (const field of wing.solar ?? []) solar(field, wing, taken, roof, roofs, detail, light)
}

function tank(detail: Detail, x: number, z: number, y: number) {
  detail.post(TANK, x, y, z, 0.85, 1.5, 10, true)
  detail.post(TANK, x, y + 1.5, z, 0.3, 0.14, 8, true)
}

/** Round columns in front of a wall, alone or in pairs on a shared base, under a slab. */
function colonnade(detail: Detail, ground: Ground, edge: Edge, { depth, spacing, pair, giant }: Colonnade, floor: number, roof: number, top: number, trim: string) {
  const { length } = edge
  const lintel = floor + (giant ? FLOOR : Math.min(roof - floor, FLOOR) - 0.3)
  const column = (s: number, y: number, h: number, radius: number) => {
    for (const shift of pair ? [-radius * 1.5, radius * 1.5] : [0]) {
      const [x, z] = along(edge, s + shift, depth - radius - 0.12)
      detail.post(trim, x, y + 0.22, z, radius, h - 0.34, 12)
      detail.post(trim, x, y + h - 0.12, z, radius * 1.25, 0.12, 12)
      ground.blockCircle(x, z, radius + 0.1)
    }
    detail.ledge(edge, s - (pair ? 3.1 : 1.4) * radius, s + (pair ? 3.1 : 1.4) * radius, y, y + 0.22, radius * 2.8, trim, depth - radius * 2.8 - 0.02)
  }
  detail.ledge(edge, 0, length, floor, floor + 0.02, depth, '#a8a294')
  if (giant) {
    // The roof edge comes forward as a frame, with tall columns holding it at each end.
    detail.ledge(edge, 0, length, roof - 0.35, top + 0.08, depth, trim, 0, true)
    detail.ledge(edge, 0, length, lintel - 0.3, lintel, depth, trim, 0, true)
    for (const s of [0.9, length - 0.9]) column(s, floor, roof - 0.35 - floor, 0.36)
  } else detail.ledge(edge, 0, length, lintel, top + 0.08, depth, trim, 0, true)
  const inset = giant ? 3 : 1
  const count = Math.max(1, Math.round((length - inset * 2) / spacing))
  for (let k = 0; k <= count; k++) column(inset + (k / count) * (length - inset * 2), floor, lintel - (giant ? 0.3 : 0) - floor, 0.17)
}

/** A stair head and a few tanks, for roofs nobody has traced. Returns what they stand on. */
function terrace(wing: Wing, roof: number, { walls, roofs, detail }: Works, style: Style, next: () => number, tanks: number) {
  const [x0, x1, z0, z1] = span(wing.outer)
  const clear = (x: number, z: number, margin: number) =>
    [[0, 0], [margin, margin], [margin, -margin], [-margin, margin], [-margin, -margin]].every(([dx, dz]) =>
      inside([x + dx, z + dz], wing.outer) && !wing.holes?.some(hole => inside([x + dx, z + dz], hole)))
  const spots: Point[] = []
  for (let i = 0; i < 120 && spots.length < tanks + 1; i++) {
    const spot: Point = [x0 + next() * (x1 - x0), z0 + next() * (z1 - z0)]
    if (clear(...spot, 2.8) && spots.every(p => Math.hypot(p[0] - spot[0], p[1] - spot[1]) > 9)) spots.push(spot)
  }
  spots.forEach(([x, z], i) => {
    if (i === 0) {
      const ring = square([x, z], 2)
      for (const edge of loopOf(ring)) walls.quad(edge.a, edge.b, roof, roof + 2.7, WALL.plain, 0.5, 0.5, 4, style)
      roofs.flat(ring, [], roof + 2.7, ROOF.grey)
      return
    }
    detail.block('#a39d90', x, roof, z, 2.1, 0.7, 2.1)
    tank(detail, x, z, roof + 0.7)
  })
  return spots.map(spot => square(spot, 2.6))
}

/** Rows of panels over a traced field, tilted to the south on low frames. */
function solar(field: Point[], wing: Wing, taken: Point[][], roof: number, roofs: Roofs, detail: Detail, light: boolean) {
  // Rows run along the field's longest side.
  let run: Point = [1, 0]
  let longest = 0
  field.forEach(([ax, az], i) => {
    const [bx, bz] = field[(i + 1) % field.length]
    const length = Math.hypot(bx - ax, bz - az)
    if (length > longest) [longest, run] = [length, [(bx - ax) / length, (bz - az) / length]]
  })
  if (Math.abs(run[1]) > Math.abs(run[0])) run = [-run[1], run[0]]
  if (run[0] < 0) run = [-run[0], -run[1]]
  const across: Point = [-run[1], run[0]]
  const [cx, cz] = centroid(field)
  // The field's own extent along and across the rows, so no time goes on empty roof.
  const reach = Math.max(...field.map(([x, z]) => Math.hypot(x - cx, z - cz)))
  const spread = (axis: Point) => field.map(([x, z]) => (x - cx) * axis[0] + (z - cz) * axis[1])
  const [s0, s1, t0, t1] = [Math.min(...spread(run)), Math.max(...spread(run)), Math.min(...spread(across)), Math.max(...spread(across))]
  const [module, depth, pitch] = [1.05, 2, 2.75]
  // Most fields lie wholly on their roof, and most of what is in the way is nowhere near: check boxes before outlines.
  const whole = field.every(p => inside(p, wing.outer))
  const near = taken.map(ring => ({ ring, box: span(ring) })).filter(({ box }) => box[0] < cx + reach && box[1] > cx - reach && box[2] < cz + reach && box[3] > cz - reach)
  const free = (p: Point) => inside(p, field) && (whole || inside(p, wing.outer)) &&
    !near.some(({ ring, box }) => p[0] > box[0] && p[0] < box[1] && p[1] > box[2] && p[1] < box[3] && inside(p, ring))
  const at = (s: number, t: number): Point => [cx + run[0] * s + across[0] * t, cz + run[1] * s + across[1] * t]
  for (let t = t0; t < t1; t += pitch) {
    let start: number | null = null
    for (let s = s0; s <= s1 + module; s += module) {
      const ok = s < s1 && free(at(s + module / 2, t + depth * 0.15)) && free(at(s + module / 2, t + depth * 0.85))
      if (ok && start === null) start = s
      if (ok || start === null) continue
      const [low, high] = [roof + 0.32, roof + 0.32 + depth * 0.2]
      const corners = [[...at(start, t + depth), low], [...at(s, t + depth), low], [...at(s, t), high], [...at(start, t), high]].map(([x, z, y]) => [x, y, z])
      roofs.quad(corners, '#0b1322', FINISH.solar, [s - start, depth])
      if (!light) for (let leg = start + 0.5; leg < s; leg += 6.3) {
        const [x, z] = at(leg, t + 0.1)
        detail.post(STEEL, x, roof, z, 0.04, high - roof, 3)
      }
      start = null
    }
  }
}

function scaffold(detail: Detail, edge: Edge, bays: number, floors: number, roof: number, light: boolean) {
  const pole = '#a08a5c'
  const at = (s: number, out: number, y: number) => {
    const [x, z] = along(edge, s, out)
    return [x, y, z]
  }
  const count = Math.max(1, Math.ceil(bays / 2))
  for (let k = 0; k <= count; k++) {
    const s = (k / count) * edge.length
    for (const out of [0.5, 1.5]) detail.bar(pole, at(s, out, 0), at(s, out, roof + 1.2), 0.04)
    if (!light) for (let y = 1.9; y < roof + 1; y += 3.8) detail.bar(pole, at(s, 0.5, y), at(s, 1.5, y), 0.035)
  }
  for (let y = 1.9; y < roof + 1; y += light ? 3.8 : 1.9) detail.bar(pole, at(0, 1.5, y), at(edge.length, 1.5, y), 0.035)
  for (let level = 0; level < floors; level += 2) detail.bar(pole, at(0, 1.5, level * FLOOR), at(Math.min(edge.length, FLOOR * 2), 1.5, (level + 2) * FLOOR), 0.035)
}

/** The way in: steps up to the plinth, a canopy on round columns, glazed doors, and the name over them. */
function porch(hall: Hall, finish: Finish, grand: boolean, { detail, letters, ground }: Works) {
  const { at, face } = hall.door!
  const trim = TRIM[hall.look]
  const wing = hall.wings.reduce((best, candidate) => (nearestEdge(candidate, at).gap < nearestEdge(best, at).gap ? candidate : best))
  const near = nearestEdge(wing, at).edge
  if (!near) return
  const floor = floorOf(wing)
  const roof = roofOf(wing)
  const width = Math.min(Math.max(near.length * 0.9, grand ? 11 : 3.4), grand ? 11 : hall.name ? 6.4 : 4.2)
  const depth = grand ? 4.6 : 2.8
  const lid = grand ? roof - 0.2 : floor + 2.95
  // The porch squares up to the way the door faces, whatever the wall behind it does.
  const size = Math.hypot(face[0], face[1]) || 1
  const [nx, nz] = [face[0] / size, face[1] / size]
  const [dx, dz] = [-nz, nx]
  const a: Point = [at[0] - dx * width / 2, at[1] - dz * width / 2]
  const edge: Edge = { a, b: [a[0] + dx * width, a[1] + dz * width], length: width, dx, dz, nx, nz, ring: 0, index: 0 }
  const back = grand ? -1.5 : 0
  detail.ledge(edge, 0, width, lid, lid + (grand ? 1.4 : 0.28), depth - back, trim, back, true)
  detail.ledge(edge, 0, width, 0, floor, depth, '#a8a294', 0, true)
  for (let step = 1; step <= 2; step++) detail.ledge(edge, 0, width, 0, floor * (1 - step / 3), 0.34, '#a8a294', depth + (step - 1) * 0.34, true)
  const radius = grand ? 0.38 : 0.16
  const s = width / 2
  for (const side of [-1, 1]) {
    for (const shift of grand ? [0, 1.1] : [0]) {
      const [x, z] = along(edge, s + side * (width / 2 - radius - 0.2 - shift), depth - radius - 0.15)
      detail.post(trim, x, floor, z, radius, lid - floor, 12)
      ground.blockCircle(x, z, radius + 0.1)
    }
    detail.ledge(edge, s + (side < 0 ? -1.1 : 0.02), s + (side < 0 ? -0.02 : 1.1), floor, floor + 2.35, 0.05, '#1b262d', 0.03)
  }
  detail.ledge(edge, s - 1.25, s + 1.25, floor + 2.35, floor + 2.5, 0.12, '#3a3f44', 0.03)
  ground.clearCircle(...along(edge, s, depth + 0.5), 3.5)
  const sign = finish.sign === null ? undefined : finish.sign ?? hall.sign
  if (!sign) return
  const parapet = finish.parapet ?? PARAPET
  const room = Math.max(near.length, width)
  const height = Math.min(0.5, (room * 0.9) / (sign.length * 0.6))
  const [x, z] = along(edge, s, grand ? depth + 0.02 : 0.04)
  letters.add(sign, [x, grand ? lid + 0.7 : roof + parapet * 0.5, z], [nx, nz], height, finish.ink ?? (hall.look === 'new-white' ? '#2b2f33' : '#27406b'))
}

function nearestEdge(wing: Wing, at: Point) {
  let best: { edge: Edge | null; along: number; gap: number } = { edge: null, along: 0, gap: Infinity }
  for (const edge of edgesOf(wing)) {
    if (edge.ring > 0 || edge.length < 3) continue
    const place = Math.max(0, Math.min(edge.length, (at[0] - edge.a[0]) * edge.dx + (at[1] - edge.a[1]) * edge.dz))
    const gap = Math.hypot(at[0] - edge.a[0] - edge.dx * place, at[1] - edge.a[1] - edge.dz * place)
    if (gap < best.gap) best = { edge, along: place, gap }
  }
  return best
}
