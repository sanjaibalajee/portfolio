// Builds public/ssn/campus.json: local metres, x east, z south.
// It starts from an OpenStreetMap extract, then lays the hand-traced surveys in scripts/ssn/traced/*.json over it:
// a traced building replaces any mapped building it overlaps, and traced roads and areas replace the mapped ones around them.
// Any of the traced files may be missing; whatever is there is used.
//   curl --data-urlencode data@scripts/ssn/campus.overpassql https://overpass-api.de/api/interpreter -o /tmp/osm.json
//   node scripts/ssn/build-campus.mjs /tmp/osm.json
// Map data © OpenStreetMap contributors, ODbL. Outlines traced from Esri World Imagery.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const { elements } = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const LON = 80.19677265454546
const LAT = 12.75258135
const KX = Math.cos((LAT * Math.PI) / 180) * 111320
const r1 = value => Math.round(value * 10) / 10
const local = p => [r1((p.lon - LON) * KX), r1(-(p.lat - LAT) * 110574)]
const ring = geometry => {
  const points = geometry.map(local)
  const [a, b] = [points[0], points.at(-1)]
  return a[0] === b[0] && a[1] === b[1] ? points.slice(0, -1) : points
}
const centre = points => [0, 1].map(i => points.reduce((sum, p) => sum + p[i], 0) / points.length)
const near = (p, box) => p[0] > box[0] && p[0] < box[1] && p[1] > box[2] && p[1] < box[3]
const inside = ([x, z], points) => {
  let hit = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, az] = points[i]
    const [bx, bz] = points[j]
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit
  }
  return hit
}
const area = points => Math.abs(points.reduce((sum, [x, z], i) => {
  const [nx, nz] = points[(i + 1) % points.length]
  return sum + x * nz - nx * z
}, 0) / 2)
const boxOf = points => points.reduce(([x0, x1, z0, z1], [x, z]) => [Math.min(x0, x), Math.max(x1, x), Math.min(z0, z), Math.max(z1, z)], [Infinity, -Infinity, Infinity, -Infinity])
/** Two outlines overlap when their boxes do and a corner or the middle of one lies inside the other. */
const overlap = (a, b) => {
  const [p, q] = [boxOf(a), boxOf(b)]
  if (p[0] > q[1] || q[0] > p[1] || p[2] > q[3] || q[2] > p[3]) return false
  return [...a, centre(a)].some(point => inside(point, b)) || [...b, centre(b)].some(point => inside(point, a))
}
const distanceToLine = ([px, pz], line) => {
  let least = Infinity
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]
    const [dx, dz] = [line[i][0] - ax, line[i][1] - az]
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)))
    least = Math.min(least, Math.hypot(px - ax - dx * t, pz - az - dz * t))
  }
  return least
}

// ---- The traced surveys. Earlier names win where two of them cover the same ground.
const REGIONS = ['core', 'south', 'north', 'wide']
const traced = REGIONS.flatMap(region => {
  const file = new URL(`./traced/${region}.json`, import.meta.url)
  if (!existsSync(file)) return []
  try {
    const { buildings = [], roads = [], areas = [], bounds } = JSON.parse(readFileSync(file, 'utf8'))
    return [{ region, buildings, roads, areas, bounds }]
  } catch (error) {
    console.warn(`traced/${region}.json skipped: ${error.message}`)
    return []
  }
})
const sound = points => Array.isArray(points) && points.length >= 3 && points.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))
const STALLS = [[-181, 147]]
/** Names settled after the surveys were written. */
const AMEND = {
  auditorium: { name: 'Main Auditorium', sign: 'MAIN AUDITORIUM' },
  'gents-hostel-9': { name: 'New Hostel Block', taller: 3 },
  'ece-south': { name: 'ECE New Block' },
}
const halls = []
for (const { region, buildings } of traced) {
  for (const hall of buildings) {
    const wings = (hall.wings ?? []).filter(wing => sound(wing.outer) && area(wing.outer) > 2 && wing.floors > 0)
    if (!wings.length) {
      console.warn(`${region}: ${hall.id} has no usable outline, skipped`)
      continue
    }
    // A later survey does not get to draw over a building an earlier one has already traced.
    if (halls.some(other => other.region !== region && other.wings.some(a => wings.some(b => overlap(a.outer, b.outer))))) continue
    // The food stalls are built by hand elsewhere.
    if (STALLS.some(([x, z]) => wings.some(wing => inside([x, z], wing.outer)))) continue
    const { taller = 0, ...amended } = AMEND[hall.id] ?? {}
    // Photos of the new hostel show eight rows of windows where the survey, working from the old map, has five.
    halls.push({ ...hall, ...amended, region, id: String(hall.id), wings: wings.map(wing => ({ ...wing, floors: wing.floors >= 4 ? wing.floors + taller : wing.floors, holes: wing.holes?.filter(sound) })) })
  }
}
/** Inside these boxes a survey has spoken for everything, so nothing from the old map survives there. */
const claimed = traced.filter(survey => survey.bounds).map(survey => survey.bounds)
const taken = point => claimed.some(box => near(point, box))

// ---- OpenStreetMap, for whatever has not been traced yet.
// Names the map keeps as loose points, matched to the footprint they sit on.
const NAMES = {
  765612844: 'Admin Block', 765612841: 'Mechanical Block', 765612856: 'Main Auditorium',
  525641243: 'ECE Department', 1435780743: 'CSE Annexe', 1435780748: 'CDC',
  19682649: 'BME Department', 19682650: 'Civil & EEE',
}
// Roof finish, read by eye off aerial photos: r = terracotta, s = solar, w = white, default concrete.
const ROOFS = {
  r: [765612836, 765619662, 765619664, 765619663, 765619674, 765619675, 765619676, 765619678, 765619679],
  s: [525641243, 1435780741, 1435780742, 1435780743, 1435780748, 19682649, 19682650, 1435780745, 1441886124, 1435785701],
  w: [765612826, 765612844, 765612856, 765619670, 1435782880, 765619688, 765619689, 765612838],
}
// The clock tower circle is modelled by hand.
const SKIP = new Set([765659607])
// The two walks up to the tower, now part of the modelled avenue; the tower's rim; and a road a newer building replaced.
const SKIP_ROADS = new Set([765659604, 765659605, 765659606, 826957670])

const members = new Set(elements.flatMap(e => e.type === 'relation' && e.tags?.building ? e.members.map(m => m.ref) : []))
const mapped = []
for (const e of elements) {
  if (!e.tags?.building || SKIP.has(e.id) || (e.type === 'way' && members.has(e.id) && e.id !== 765619668 && e.id !== 765619669)) continue
  if (e.id === 19682616) continue
  const outer = ring(e.type === 'way' ? e.geometry : e.members.find(m => m.role === 'outer').geometry)
  if (!near(centre(outer), [-1000, 900, -420, 520])) continue
  const holes = e.type === 'way' ? [] : e.members.filter(m => m.role === 'inner' && m.geometry).map(m => ring(m.geometry))
  const name = NAMES[e.id] ?? e.tags.name
  mapped.push({
    id: e.id, name, levels: Number(e.tags['building:levels'] ?? 2), outer, ...(holes.length && { holes }),
    kind: /hostel|quarters/i.test(name ?? '') ? 'hostel' : 'block',
    roof: Object.keys(ROOFS).find(key => ROOFS[key].includes(e.id)) ?? 'c',
  })
}
// Buildings standing today that the map does not have. Placed by eye, so only roughly right; a traced outline replaces them.
const extra = (levels, roof, outer, holes) => mapped.push({ id: mapped.length, levels, outer, ...(holes && { holes }), kind: 'block', roof, rough: true })
extra(3, 'w', [[84, -99], [150, -100], [149, -66], [142, -66], [134, -49], [98, -63], [97, -72], [84, -72]], [[[99, -86], [133, -86], [133, -72], [99, -76]]])
extra(1, 'r', [[183, -60], [206, -91], [215, -78], [276, -95], [290, -109], [291, -25], [270, -28], [264, -78], [224, -72], [229, -31], [195, -25], [213, -45], [206, -62]])
extra(5, 'w', [[169, 347], [233, 347], [239, 443], [177, 443], [177, 414], [165, 408]], [[[196, 388], [211, 388], [211, 405], [196, 405]]])
extra(5, 'w', [[-514, -23], [-423, -23], [-423, 15], [-458, 32], [-514, 28]])

const untraced = mapped.filter(building => !taken(centre(building.outer)) && !halls.some(hall => hall.wings.some(wing => overlap(wing.outer, building.outer))))
const ROOF_OF = { c: 'grey', r: 'red', s: 'grey', w: 'white' }
for (const { id, name, levels, outer, holes, kind, roof, rough } of untraced) {
  halls.push({
    id: `osm-${id}`, ...(name && { name }), kind: kind === 'hostel' ? 'hostel' : levels === 1 ? 'hall' : 'academic',
    look: kind === 'hostel' ? 'blue-white' : 'old-white', ...(rough && { rough }),
    // With no traced panels to go on, a roof known to carry solar gets it all over.
    wings: [{ outer, ...(holes && { holes }), floors: levels, roof: ROOF_OF[roof], ...(roof === 's' && { solar: [outer] }) }],
  })
}

// The older, flatter list that the map, paths, planting and collisions read: one entry per wing that stands on the ground.
const LEGACY_ROOF = { grey: 'c', white: 'w', red: 'r', sheet: 'c', glass: 'w', deck: 'c' }
const buildings = []
for (const hall of halls) {
  const osm = hall.id.startsWith('osm-') ? Number(hall.id.slice(4)) : null
  const grounded = hall.wings.filter(wing => !wing.base)
  const biggest = grounded.reduce((best, wing) => (!best || area(wing.outer) > area(best.outer) ? wing : best), null)
  for (const wing of grounded) {
    buildings.push({
      id: osm ?? 9000000 + buildings.length, ...(wing === biggest && hall.name && { name: hall.name }), levels: wing.floors, outer: wing.outer,
      ...(wing.holes?.length && { holes: wing.holes }), kind: hall.kind === 'hostel' ? 'hostel' : 'block',
      roof: wing.solar?.length ? 's' : LEGACY_ROOF[wing.roof] ?? 'c', ...(hall.rough && { rough: true }), hall: hall.id,
      ...(wing === biggest && hall.door && { door: hall.door }),
    })
  }
}

// ---- Roads: a mapped road gives way wherever a traced one runs alongside it.
const WIDTH = { primary: 11, secondary: 9, tertiary: 6, residential: 5, service: 6, track: 3.5, footway: 2.4, path: 2.4 }
const MAIN = new Set([1220469457, 1220469458, 384463571, 819356960])
/** Roads drawn twice: the wide survey's copy is the one kept. Numbers count from 0 in each file's own list. */
const SECOND_COPIES = { core: [5, 6, 10], north: [0, 1, 2, 3, 4, 7, 8, 11] }
const tracedRoads = traced.flatMap(survey => survey.roads
  .filter((road, i) => Array.isArray(road.line) && road.line.length > 1 && !SECOND_COPIES[survey.region]?.includes(i))
  .map(road => ({ kind: road.kind, width: road.width ?? WIDTH[road.kind] ?? 5, line: road.line })))
const tracedBoundary = traced.flatMap(survey => survey.areas).find(a => a.kind === 'boundary' && sound(a.ring))?.ring
// Once the campus edge has been traced, every road inside it is a traced one.
const built = point => halls.some(hall => hall.wings.some(wing => !wing.base && inside(point, wing.outer)))
const replaced = point => taken(point) || (tracedBoundary && inside(point, tracedBoundary)) || built(point) || tracedRoads.some(road => distanceToLine(point, road.line) < 14)
/** Cuts a line into the stretches that survive, a couple of metres at a time. */
const surviving = line => {
  const pieces = []
  let piece = []
  const close = () => {
    if (piece.length > 1 && piece.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - piece[i][0], p[1] - piece[i][1]), 0) > 18) pieces.push(piece)
    piece = []
  }
  for (let i = 0; i < line.length; i++) {
    if (i > 0) {
      const [a, b] = [line[i - 1], line[i]]
      const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3)
      for (let k = 1; k < steps; k++) {
        const p = [r1(a[0] + ((b[0] - a[0]) * k) / steps), r1(a[1] + ((b[1] - a[1]) * k) / steps)]
        const gone = replaced(p)
        if (gone && piece.length) {
          if (!built(p)) piece.push(p)
          close()
        } else if (!gone && !piece.length) piece.push(p)
      }
    }
    if (replaced(line[i])) close()
    else piece.push(line[i])
  }
  close()
  return pieces
}
// A surveyed road that stops just short of another is taken to meet it.
const CARS = new Set(['main', 'service', 'primary', 'secondary'])
const nearestOn = ([px, pz], line) => {
  let best = { gap: Infinity, at: line[0] }
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]
    const [dx, dz] = [line[i][0] - ax, line[i][1] - az]
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)))
    const at = [r1(ax + dx * t), r1(az + dz * t)]
    const gap = Math.hypot(px - at[0], pz - at[1])
    if (gap < best.gap) best = { gap, at }
  }
  return best
}
for (const road of tracedRoads.filter(road => CARS.has(road.kind))) {
  for (const end of ['first', 'last']) {
    const tip = end === 'first' ? road.line[0] : road.line.at(-1)
    const others = tracedRoads.filter(other => other !== road && CARS.has(other.kind)).map(other => ({ other, ...nearestOn(tip, other.line) }))
    const { other, gap, at } = others.reduce((best, each) => (each.gap < best.gap ? each : best), { gap: Infinity })
    if (!other || gap <= (road.width + other.width) / 2 || gap > 25) continue
    console.warn(`joined: ${road.kind} road ending at ${tip} carried ${r1(gap)} m on to ${at}`)
    if (end === 'first') road.line = [at, ...road.line]
    else road.line = [...road.line, at]
  }
}
const mappedRoads = elements.filter(e => e.type === 'way' && WIDTH[e.tags?.highway] && !e.tags.area && !SKIP_ROADS.has(e.id))
  .map(e => ({ kind: MAIN.has(e.id) ? 'main' : e.tags.highway, width: MAIN.has(e.id) ? 8 : WIDTH[e.tags.highway], line: e.geometry.map(local) }))
  .filter(road => road.line.some(p => near(p, [-1100, 1150, -650, 900])))
const roads = [
  ...tracedRoads,
  ...(tracedRoads.length || claimed.length ? mappedRoads.flatMap(road => surviving(road.line).map(line => ({ ...road, line }))) : mappedRoads),
]

// ---- Areas: a mapped pitch, lawn or pond gives way to a traced one that overlaps it.
const areaKind = t => t.sport ?? (t.amenity === 'parking' ? 'parking' : t.landuse === 'grass' ? 'lawn' : t.natural === 'water' ? 'water' : null)
const mappedAreas = [
  ...elements.filter(e => e.type === 'way' && e.tags && areaKind(e.tags) && !e.tags.building).map(e => ({ kind: areaKind(e.tags), ring: ring(e.geometry) })),
  ...elements.filter(e => e.type === 'relation' && e.tags?.natural === 'water')
    .flatMap(e => e.members.filter(m => m.geometry && m.role === 'outer').map(m => ({ kind: 'water', ring: ring(m.geometry) }))),
]
const tracedAreas = traced.flatMap(survey => survey.areas.filter(a => sound(a.ring) && a.kind !== 'boundary'))
const areas = [
  // Kinds the old map already had come first, so anything that only knows those still finds them.
  ...mappedAreas.filter(a => !taken(centre(a.ring)) && !tracedAreas.some(t => (t.kind === a.kind || area(a.ring) < 20000) && overlap(t.ring, a.ring))),
  ...tracedAreas,
]

const boundary = tracedBoundary ?? ring(elements.find(e => e.id === 128920944).geometry)
const source = '© OpenStreetMap contributors, ODbL. Building outlines traced from Esri World Imagery.'
const campus = { source, boundary, buildings, halls: halls.map(({ region, ...hall }) => hall), roads, areas }

// ---- Checks: every road a car may use hangs together, and none of them runs through a building.
const warned = new Set()
const DRIVEN = new Set(['main', 'service', 'primary', 'secondary'])
const driven = roads.filter(road => DRIVEN.has(road.kind))
const touch = (a, b) => {
  const reach = (a.width + b.width) / 2 + 1
  return [a.line[0], a.line.at(-1)].some(p => distanceToLine(p, b.line) < reach) || [b.line[0], b.line.at(-1)].some(p => distanceToLine(p, a.line) < reach) ||
    a.line.some(p => distanceToLine(p, b.line) < 1.5)
}
const piece = new Array(driven.length).fill(-1)
let pieces = 0
driven.forEach((_, start) => {
  if (piece[start] >= 0) return
  const queue = [start]
  piece[start] = pieces
  while (queue.length) {
    const at = queue.pop()
    driven.forEach((other, i) => {
      if (piece[i] >= 0 || !touch(driven[at], other)) return
      piece[i] = pieces
      queue.push(i)
    })
  }
  pieces += 1
})
const GATE = [724, 101]
const gatePiece = piece[driven.reduce((best, road, i) => (distanceToLine(GATE, road.line) < distanceToLine(GATE, driven[best].line) ? i : best), 0)]
const failures = []
// Village streets beyond the wall are scenery; what matters is everything inside it.
const stranded = driven.filter((road, i) => piece[i] !== gatePiece && road.line.some(p => inside(p, boundary)))
for (const road of stranded) failures.push(`${road.kind} road from ${road.line[0]} to ${road.line.at(-1)} does not join the roads from the gate`)
const solid = halls.filter(hall => hall.kind !== 'shed').flatMap(hall => hall.wings.filter(wing => !wing.base).map(wing => ({ id: hall.id, wing })))
for (const road of roads) {
  for (let i = 1; i < road.line.length; i++) {
    const [a, b] = [road.line[i - 1], road.line[i]]
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2))
    for (let k = 0; k <= steps; k++) {
      const p = [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps]
      const hit = solid.find(({ wing }) => inside(p, wing.outer) && !wing.holes?.some(hole => inside(p, hole)))
      if (!hit) continue
      const message = `${road.kind} from ${road.line[0]} runs through ${hit.id} at ${p.map(r1)}`
      // A footpath may end at a door or pass under a block; a road for cars may not.
      if (DRIVEN.has(road.kind)) failures.push(message)
      else if (!warned.has(hit.id + road.line[0])) console.warn(`note: ${message}`)
      warned.add(hit.id + road.line[0])
      i = road.line.length
      break
    }
  }
}
for (const failure of failures) console.error(`FAILED: ${failure}`)
if (failures.length) process.exitCode = 1

writeFileSync(new URL('../../public/ssn/campus.json', import.meta.url), JSON.stringify(campus))
console.log(`${halls.length} halls (${halls.length - untraced.length} traced, from ${traced.map(s => s.region).join(' ') || 'no surveys yet'}), ${buildings.length} footprints, ` +
  `${roads.length} roads (${tracedRoads.length} traced), ${areas.length} areas (${tracedAreas.length} traced)`)
