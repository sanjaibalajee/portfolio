import { centroid, inside, signedArea } from './geo'
import { KERB } from './highway'
import { GARDEN, GATE, PLACES, TOWER } from './places'
import type { Route } from './route'
import { evenly, nearestOn, RoadMap, type Leg } from './traffic-roads'
import { beside, createBox, eased, laneLine, Track, towed, turnOff, type Frame, type Nudge, type Stretch } from './traffic-track'
import type { Campus, Point } from './types'
import { SIZE, type Kind } from './vehicle-models'

/** Where each kind's axles are, ahead of its origin, and how tightly it is driven round a corner. */
const AXLES: Partial<Record<Kind, { front: number; rear: number; radius: number }>> = {
  bus: { front: 3.35, rear: -2.55, radius: 10 }, tanker: { front: 2.5, rear: -2.1, radius: 8 }, tempo: { front: 1.9, rear: -1.7, radius: 6 },
  car: { front: 1.22, rear: -1.2, radius: 5.5 }, scooter: { front: 0.62, rear: -0.58, radius: 4 }, motorbike: { front: 0.68, rear: -0.66, radius: 4 },
}
export const frameOf = (kind: Kind): Frame & { radius: number } => ({ ...SIZE[kind], ...AXLES[kind]! })

/** How far before and after the college road a vehicle changes hands between the highway and the campus. */
const OFF = 32
const ON = 60
/** Between buses standing in line, nose to nose, and between parked cars. */
/** Metres of a journey checked at a time. */
const PIECE = 200
/** Metres looked over between two pauses. */
const LOOK = 40
const QUEUE = 12.4
const BAY = 2.75

type Bay = { at: Point; yaw: number }
export type Bump = { x: number; z: number; yaw: number; width: number }
export type Boom = { x: number; z: number; yaw: number; width: number; inbound: boolean }
/** Moves a line over for whatever it touched last time. The line itself is only worked out once. */
type Ease = (line: () => Point[]) => Point[]
/** Something worked out a piece at a time. */
export type Work<T> = Generator<undefined, T>

export type Zone = { from: number; to: number; low: number }
/** One journey, ready to drive. */
export type Errand = {
  track: Track
  /** The first pose past each barrier. */
  booms: { s: number; boom: number }[]
  /** Where it starts to come out into the highway, and the stretch it needs. */
  merge: { s: number; zone: Zone } | null
  /** Distance along the highway where it leaves it, and where it is back on it. */
  off: number | null
  on: number | null
}

const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
const along = ([ax, az]: Point, [bx, bz]: Point): Point => {
  const length = Math.hypot(bx - ax, bz - az) || 1
  return [(bx - ax) / length, (bz - az) / length]
}
const yawOf = ([dx, dz]: Point) => Math.atan2(-dx, -dz)

/** Everything that drives on campus, and where it may go, worked out from the map alone. Run `draw` to its end first, then `prepare`. */
export class Plan {
  readonly map: RoadMap
  readonly bumps: Bump[] = []
  readonly booms: Boom[] = []
  /** How many buses can line up in the yard, and how many cars the plaza takes. */
  slots = 0
  readonly bays: Bay[] = []
  private wanted: Bay[] = []
  /** Where the college road meets the highway, as distance along it. */
  mouth = 0
  private yard: Point[] | null = null
  private plaza: { corner: Point; a: Point; b: Point; long: number; aisle: number; side: 1 | -1 } | null = null
  private errands = new Map<string, Errand | null>()

  constructor(campus: Campus, private highway: Route, private solid: (x: number, z: number) => boolean) {
    this.map = new RoadMap(campus)
  }

  /** The roads, the gate, the bumps and the places to park. */
  *draw(): Work<void> {
    const { map } = this
    yield* map.draw()
    const mark = { s: 0, left: 0 }
    this.highway.locate(...map.junctions[map.mouth].at, mark)
    this.mouth = mark.s
    this.findGate()
    yield
    this.findBumps()
    yield
    this.findYard(map.campus)
    yield
    yield* this.findPlaza()
  }

  /** The highway's left lane as a line, facing the way it is driven. */
  private lane(from: number, to: number): Point[] {
    const spot = { x: 0, z: 0, yaw: 0 }
    return Array.from({ length: Math.ceil((to - from) / 4) + 1 }, (_, i): Point => {
      this.highway.at(Math.min(to, from + i * 4), KERB, spot)
      return [spot.x, spot.z]
    })
  }

  private lead = (kind: Kind): Leg => ({ line: this.lane(this.mouth - OFF + AXLES[kind]!.front, this.mouth - 3), width: 8.5, way: 1 })
  private depart = (kind: Kind): Leg => ({ line: this.lane(this.mouth + 3, this.mouth + ON + AXLES[kind]!.front), width: 8.5, way: 1 })

  /** A barrier across each half of the gate, a car's length inside it. */
  private findGate() {
    const { map } = this
    for (const road of map.roads) {
      if (!road.way || nearestOn(road.line, GATE).away > 40) continue
      const line = road.way > 0 ? road.line : [...road.line].reverse()
      const inbound = map.junctions[road.way > 0 ? road.a : road.b].at
      const enters = dist(inbound, map.junctions[map.mouth].at) < dist(line[line.length - 1], map.junctions[map.mouth].at)
      const points = evenly(line, 1)
      const beside = points.reduce((best, p, i) => (dist(p, GATE) < dist(points[best], GATE) ? i : best), 0)
      const i = Math.max(2, Math.min(points.length - 3, beside + (enters ? 9 : -9)))
      this.booms.push({ x: points[i][0], z: points[i][1], yaw: yawOf(along(points[i - 2], points[i + 2])), width: road.width, inbound: enters })
    }
  }

  /** Speed bumps on the way in to every busy junction on the main road. */
  private findBumps() {
    const { map } = this
    for (const { at, roads } of map.junctions) {
      const main = roads.filter(i => map.roads[i].main && !map.roads[i].way)
      if (roads.length < 3 || main.length < 2) continue
      const lodge = map.junctions[map.lodge].at
      const nearer = main.map(i => map.roads[i]).filter(road => road.length > 40).sort((p, q) => dist(centroid(p.line), lodge) - dist(centroid(q.line), lodge))[0]
      if (!nearer) continue
      const points = evenly(dist(nearer.line[0], at) < 3 ? nearer.line : [...nearer.line].reverse(), 1)
      const p = points[Math.min(points.length - 3, 18)]
      if (this.bumps.some(bump => dist([bump.x, bump.z], p) < 60)) continue
      this.bumps.push({ x: p[0], z: p[1], yaw: yawOf(along(points[15], points[21])), width: nearer.width - 0.6 })
    }
  }

  private findYard(campus: Campus) {
    const lodge = this.map.junctions[this.map.lodge].at
    const ring = campus.areas.filter(area => area.kind === 'parking' && Math.min(...area.ring.map(p => dist(p, lodge))) < 60)
      .sort((p, q) => Math.abs(signedArea(q.ring)) - Math.abs(signedArea(p.ring)))[0]?.ring
    if (!ring || Math.abs(signedArea(ring)) < 1500) return
    const lane = campus.roads.map(road => road.line).find(line => {
      const points = evenly(line, 5)
      return points.length > 14 && points.filter(p => inside(p, ring)).length > points.length * 0.7
    })
    if (!lane) return
    this.yard = evenly(dist(lane[0], lodge) < dist(lane[lane.length - 1], lodge) ? lane : [...lane].reverse(), 1)
  }

  private *findPlaza(): Work<void> {
    const { map } = this
    const ring = map.areaNear('parking', GARDEN, 90)
    const inward = map.journey([map.mouth, map.far])
    if (!ring || !inward) return
    const middle = centroid(ring)
    const edges = ring.map((p, i): [Point, Point] => [p, ring[(i + 1) % ring.length]]).sort((p, q) => dist(q[0], q[1]) - dist(p[0], p[1]))
    const road = inward.flatMap(leg => leg.line)
    // The long side next to the road, starting from the end you reach first.
    const [p, q] = edges.filter(([s, t]) => dist(s, t) > 40).sort((s, t) => nearestOn(road, centroid(s)).away - nearestOn(road, centroid(t)).away)[0] ?? edges[0]
    const { piece } = nearestOn(road, middle)
    const [rx, rz] = along(road[piece - 1], road[piece])
    const onward = (q[0] - p[0]) * rx + (q[1] - p[1]) * rz > 0
    const corner = onward ? p : q
    const a = along(corner, onward ? q : p)
    const b: Point = (middle[0] - corner[0]) * -a[1] + (middle[1] - corner[1]) * a[0] > 0 ? [-a[1], a[0]] : [a[1], -a[0]]
    const deep = Math.max(...ring.map(r => (r[0] - corner[0]) * b[0] + (r[1] - corner[1]) * b[1]))
    const long = dist(p, q)
    let most = 0
    let best: Plan['plaza'] = null
    for (let aisle = 8; aisle < deep - 8; aisle += 1.5) for (const side of [1, -1] as const) {
      yield
      const deepest = aisle + side * 11
      if (deepest < 1 || deepest > deep - 1) continue
      this.plaza = { corner, a, b, long, aisle, side }
      const found = this.bayList()
      if (found.length <= most) continue
      most = found.length
      this.wanted = found
      best = this.plaza
    }
    this.plaza = best
  }

  private inPlaza(u: number, v: number): Point {
    const { corner, a, b } = this.plaza!
    return [corner[0] + a[0] * u + b[0] * v, corner[1] + a[1] * u + b[1] * v]
  }

  private bayList() {
    const { long, aisle, side, b } = this.plaza!
    const out: Bay[] = []
    const { length, width } = SIZE.car
    for (let u = 11; u < long - 6; u++) for (const v of [-1.3, 0, 1.3]) if (this.solid(...this.inPlaza(u, aisle + v))) return out
    for (let u = 20; u < long - 9; u += BAY) {
      const v = aisle + side * 8.6
      let clear = true
      for (let i = -1; i <= 1 && clear; i++) for (let j = -7; j <= length / 2 + 0.4 && clear; j += 0.6) clear = !this.solid(...this.inPlaza(u + i * (width / 2 + 0.35), v + side * j))
      if (clear) out.push({ at: this.inPlaza(u, v), yaw: yawOf([b[0] * side, b[1] * side]) })
    }
    return out
  }

  /**
   * Puts a journey together and checks every metre of it against the ground, moving over for whatever it touches.
   * Hugs the middle of the road more if that is not enough. Pauses often, so that it can be spread over many frames.
   */
  private *build(kind: Kind, make: (hug: number, ease: Ease) => Stretch[] | null, { off = false, on = false, halts = false, top = 8.3, wait = null as { at: Point; seconds: number } | null } = {}): Work<Errand | null> {
    const frame = frameOf(kind)
    for (const hug of [1, 0.6, 0.2]) {
      const nudges: Nudge[] = []
      let plain: Point[] | null = null
      let rough: number[] = []
      for (let round = 0; round < 14; round++) {
        const stretches = make(hug, line => eased(plain ??= line(), nudges))
        if (!stretches) break
        yield undefined
        const track = new Track(stretches, frame, { top: kind === 'scooter' || kind === 'motorbike' ? top + 1 : top })
        yield undefined
        // Whatever was in trouble last time is looked at first, and the rest only once that is clear.
        const last = track.count - (on ? 40 : 1)
        const pieces = Array.from({ length: Math.ceil(last / PIECE) }, (_, i) => i)
        const again: number[] = []
        for (const piece of [...rough, ...pieces.filter(i => !rough.includes(i))]) {
          if (round && again.length && !rough.includes(piece)) break
          if (yield* this.scrapes(track, Math.max(off ? 20 : 0, piece * PIECE), Math.min(last, (piece + 1) * PIECE - 1), nudges)) again.push(piece)
        }
        rough = again
        if (again.length) continue
        if (wait) track.halts.push({ s: track.locate(...wait.at, 40).s, wait: wait.seconds })
        yield undefined
        return yield* this.finish(track, kind, off, on, halts)
      }
    }
    return null
  }

  /** Notes everything a track touches, and which way to move over for it. */
  private *scrapes(track: Track, from: number, to: number, nudges: Nudge[]): Work<boolean> {
    let any = false
    for (let next = from; next <= to;) {
      const end = Math.min(to, next + LOOK - 1)
      const i = track.hits(this.solid, 0.12, next, end)
      yield undefined
      if (i < 0) {
        next = end + 1
        continue
      }
      next = i + 5
      any = true
      const [sin, cos] = [Math.sin(track.yaw[i]), Math.cos(track.yaw[i])]
      const { front, rear } = track.frame
      const ahead = (front + rear) / 2
      nudges.push({ x: track.x[i] - sin * ahead, z: track.z[i] - cos * ahead, along: [-sin, -cos], over: [-track.side * cos * 0.3, track.side * sin * 0.3] })
    }
    return any
  }

  private *finish(track: Track, kind: Kind, off: boolean, on: boolean, halts: boolean): Work<Errand> {
    const { front, rear, length, width, back } = track.frame
    for (const bump of this.bumps) {
      const [sin, cos] = [Math.sin(bump.yaw), Math.cos(bump.yaw)]
      let last = -99
      for (let i = 0; i < track.count; i++) {
        const [dx, dz] = [track.x[i] - bump.x, track.z[i] - bump.z]
        if (Math.abs(dx * sin + dz * cos) > 0.8 || Math.abs(dx * cos - dz * sin) > bump.width / 2) continue
        if (i - last > 6) track.slow(i - front - 1.5, i - rear + 1, length > 5 ? 2.2 : width < 1 ? 3.4 : 2.7)
        last = i
      }
    }
    yield undefined
    const nose = length / 2 - back
    const booms: Errand['booms'] = []
    this.booms.forEach((boom, index) => {
      const [fx, fz] = [-Math.sin(boom.yaw), -Math.cos(boom.yaw)]
      for (let i = 1; i < track.count; i++) {
        const [dx, dz] = [track.x[i] - boom.x, track.z[i] - boom.z]
        const gap = -(dx * fx + dz * fz) - nose
        if (gap > 0.7 || gap < -1 || Math.abs(dx * fz - dz * fx) > boom.width / 2 + 0.5 || Math.cos(track.yaw[i] - boom.yaw) < 0.6) continue
        booms.push({ s: i, boom: index })
        track.slow(i - 8, i + 6, 3.2)
        break
      }
    })
    booms.sort((p, q) => p.s - q.s)
    yield undefined
    if (halts) this.addStops(track)
    track.settle(kind === 'bus' || kind === 'tanker' ? 1 : 1.4, kind === 'bus' || kind === 'tanker' ? 0.8 : 1.3)
    yield undefined
    return { track, booms, merge: on ? this.mergeOf(track) : null, off: off ? this.mouth - OFF : null, on: on ? this.mouth + ON : null }
  }

  /** The patch of highway the end of a journey sweeps over. */
  private mergeOf(track: Track) {
    const { highway } = this
    const { length, width } = track.frame
    const mark = { s: 0, left: 0 }
    const spot = { x: 0, z: 0, yaw: 0 }
    const zone: Zone = { from: Infinity, to: -Infinity, low: Infinity }
    let s = track.count - 1
    for (let i = track.count - 1; i > track.count - 110; i--) {
      highway.locate(track.x[i], track.z[i], mark)
      highway.at(mark.s, 0, spot)
      const turn = track.yaw[i] - spot.yaw
      const [sin, cos] = [Math.abs(Math.sin(turn)), Math.abs(Math.cos(turn))]
      const [broad, long] = [(width * cos + length * sin) / 2, (length * cos + width * sin) / 2]
      if (mark.left - broad > 5.7) break
      zone.from = Math.min(zone.from, mark.s - long - 0.6)
      zone.to = Math.max(zone.to, mark.s + long)
      zone.low = Math.min(zone.low, mark.left - broad - 0.2)
      s = i
    }
    return { s, zone }
  }

  /** Bus stops, wherever the road passes near somewhere people want to be, but never on a junction. */
  private addStops(track: Track) {
    const places: [string, Point][] = [['main gate', this.map.junctions[this.map.lodge].at], ['hostels', PLACES.find(place => place.id === 'hostel')?.at ?? GATE], ['fountain', GARDEN], ['clock tower', TOWER]]
    const busy = this.map.junctions.filter(({ roads }) => roads.length > 2).map(({ at }) => at)
    const found: { s: number; name: string }[] = []
    for (const [name, at] of places) {
      let [from, best, close] = [-1, -1, 175]
      for (let i = 110; i < track.count - 110; i++) {
        const away = Math.hypot(track.x[i] - at[0], track.z[i] - at[1])
        if (away < 175) {
          if (from < 0) from = i
          if (away < close) [close, best] = [away, i]
        }
        if (from >= 0 && (away >= 175 || i === track.count - 111)) {
          found.push({ s: best, name });
          [from, best, close] = [-1, -1, 175]
        }
      }
    }
    for (const { s: ideal, name } of found.sort((p, q) => p.s - q.s)) {
      let s = ideal
      while (s < track.count - 120 && busy.some(at => Math.hypot(track.x[s] - at[0], track.z[s] - at[1]) < 17)) s += 3
      const last = track.halts[track.halts.length - 1]
      if (last && (s - last.s < 90 || last.name === name)) continue
      track.halts.push({ s, wait: 13, name })
    }
  }

  /** A journey worked out earlier by `prepare`, or null if there is no way to make it. */
  journey = (key: string) => this.errands.get(key) ?? null

  /** Enough journeys to cover all the ground that anything drives over. */
  tracks = () => {
    const keys = ['shuttle', 'car hostels', 'arrive 0', 'leave 0', `leave ${this.slots - 1}`, ...this.bays.flatMap((_, k) => ['park ' + k, 'unpark ' + k])]
    return keys.flatMap(key => this.errands.get(key)?.track ?? [])
  }

  private *once(key: string, make: Work<Errand | null>): Work<boolean> {
    const errand = yield* make
    this.errands.set(key, errand)
    return !!errand
  }

  /** Would driving these journeys brush against anything standing at the end of those? */
  private brushes(journeys: string[], places: string[]) {
    const box = createBox()
    return journeys.some(key => {
      const track = this.errands.get(key)?.track
      return track && places.some(place => {
        const spot = this.errands.get(place)!.track
        const last = spot.count - 1
        const { length, width, back } = spot.frame
        Object.assign(box, { yaw: spot.yaw[last], x: spot.x[last] + Math.sin(spot.yaw[last]) * back, z: spot.z[last] + Math.cos(spot.yaw[last]) * back, along: length / 2 + 0.25, across: width / 2 + 0.25 })
        box.reach = Math.hypot(box.along, box.across)
        return track.meets(0, track.count - 1, box, 0.25) >= 0
      })
    })
  }

  /**
   * Works out every journey, with as many buses in the yard and cars on the plaza as asked for and as fit.
   * `ways` are the errands somebody will run ('scooter tower'), and `riders` how many deliveries come to the gate.
   */
  *prepare(buses: number, cars: number, ways: readonly string[], riders: number): Work<void> {
    yield* this.once('shuttle', this.through('bus', [this.map.far], { halts: true, top: 8 }))
    const hostel = this.map.nearest(PLACES.find(place => place.id === 'hostel')?.at ?? TOWER)
    for (const kind of ['scooter', 'car', 'motorbike', 'tanker'] as const) {
      const top = kind === 'tanker' ? 6.5 : 8.6
      if (ways.includes(kind + ' tower')) yield* this.once(kind + ' tower', this.through(kind, [this.map.far], { top }))
      // The car's way round is also what anything left on the road is moved clear of.
      if (kind === 'car' || ways.includes(kind + ' hostels')) yield* this.once(kind + ' hostels', this.through(kind, [hostel], { top }))
    }
    for (let k = 0; k < riders; k++) yield* this.once('deliver ' + k, this.deliver(k))
    // From the far end back, while each of them can still get in and out.
    while (this.yard && this.slots < buses && this.slot(this.slots) > 40) {
      if (!(yield* this.once('arrive ' + this.slots, this.arrive(this.slots))) || !(yield* this.once('leave ' + this.slots, this.leave(this.slots)))) break
      const k = this.slots
      const before = Array.from({ length: k }, (_, i) => i)
      // In, past those already standing further up; out, past those still waiting behind.
      if (this.brushes(['arrive ' + k], before.map(i => 'arrive ' + i)) || this.brushes(before.map(i => 'leave ' + i), ['arrive ' + k])) break
      this.slots++
    }
    for (const bay of this.wanted) {
      if (this.bays.length >= cars) break
      const k = this.bays.push(bay) - 1
      if (!(yield* this.once('park ' + k, this.park(k))) || !(yield* this.once('unpark ' + k, this.unpark(k)))) {
        this.bays.pop()
        continue
      }
      const others = Array.from({ length: k }, (_, i) => i)
      const [ins, outs] = [others.map(i => 'park ' + i), others.map(i => 'unpark ' + i)]
      if (this.brushes(['park ' + k, 'unpark ' + k], ins) || this.brushes([...ins, ...outs], ['park ' + k])) this.bays.pop()
    }
  }

  private through(kind: Kind, stops: number[], options: { halts?: boolean; top?: number }) {
    return this.build(kind, (hug, ease) => {
      const legs = this.map.journey([this.map.mouth, ...stops, this.map.mouth], { fresh: true, width: kind === 'bus' ? 5.5 : 0 })
      if (!legs) return null
      const { front, rear, width, radius } = frameOf(kind)
      return [{ rear: towed(ease(() => laneLine([this.lead(kind), ...legs, this.depart(kind)], width / 2, radius, hug)), front - rear) }]
    }, { off: true, on: true, ...options })
  }

  /** Round the campus and into the yard. The first ones in go furthest up the line. */
  private arrive = (k: number) => this.build('bus', (hug, ease) => {
    const { map, yard } = this
    if (!yard) return null
    const legs = map.journey([map.mouth, map.far, map.nearest(yard[0])], { fresh: true, width: 5.5 })
    if (!legs) return null
    const { front, rear, width, radius } = frameOf('bus')
    const end = this.slot(k) + Math.round(front)
    const line = () => laneLine([this.lead('bus'), ...legs, { line: yard.slice(0, end - 24), width: 11, way: 1 }, { line: beside(yard, 4).slice(end - 11, end + 1), width: 11, way: 1 }], width / 2, radius, hug)
    return [{ rear: towed(ease(line), front - rear) }]
  }, { off: true })

  private slot = (k: number) => Math.round(this.yard!.length - 28 - k * QUEUE)

  /** Straight on from the front of the line, round at the top of the yard, and home. */
  private *leave(k: number): Work<Errand | null> {
    for (const swing of [1, 0.8, 1.2]) {
      const errand = yield* this.build('bus', (hug, ease) => this.homeward(k, swing, hug, ease), { on: true })
      if (errand) return errand
    }
    return null
  }

  private homeward(k: number, swing: number, hug: number, ease: Ease): Stretch[] | null {
    const { map, yard } = this
    if (!yard) return null
    const legs = map.journey([map.nearest(yard[0]), map.mouth])
    if (!legs) return null
    const { front, rear, width, radius } = frameOf('bus')
    const top = yard[yard.length - 1]
    const [dx, dz] = along(yard[yard.length - 12], top)
    const at = (on: number, right: number): Point => [top[0] + dx * on * swing - dz * right * swing, top[1] + dz * on * swing + dx * right * swing]
    const left = beside(yard, 4)
    const start = this.slot(k) + Math.round(front)
    const down = beside([...yard].reverse(), 4.5)
    const line = () => laneLine([
      { line: left.slice(start, yard.length - 20), width: 11, way: 1 },
      { line: [at(-12, -5.5), at(-3, -7), at(6, -4.5), at(11, 2), at(9, 9), at(2, 12), at(-7, 10)], width: 11, way: 1 },
      { line: down.slice(22), width: 11, way: 1 }, ...legs, this.depart('bus')], width / 2, radius, hug)
    const from = left[start]
    const yaw = yawOf(along(left[start - 3], from))
    return [{ rear: towed(ease(() => [from, ...line().slice(1)]), front - rear, yaw) }]
  }

  /** The point where the college road passes the plaza's entrance, and the ways there and home from it. */
  private plazaLegs() {
    const { map } = this
    const door = this.inPlaza(11, 0)
    const cut = (legs: Leg[] | null, keep: 'before' | 'after'): Leg[] | null => {
      if (!legs) return null
      let [close, at] = [Infinity, 0]
      legs.forEach(({ line }, i) => {
        const { away } = nearestOn(line, door)
        if (away < close) [close, at] = [away, i]
      })
      const { piece, at: spot } = nearestOn(legs[at].line, door)
      const { line } = legs[at]
      return keep === 'before' ? [...legs.slice(0, at), { ...legs[at], line: [...line.slice(0, piece), spot] }]
        : [{ ...legs[at], line: [spot, ...line.slice(piece)] }, ...legs.slice(at + 1)]
    }
    return { there: cut(map.journey([map.mouth, map.far]), 'before'), home: cut(map.journey([map.far, map.mouth]), 'after') }
  }

  /** From the highway into a parking bay, nose first. */
  private park = (k: number) => this.build('car', (hug, ease) => {
    const { there } = this.plazaLegs()
    if (!there || !this.plaza) return null
    const { front, rear, width, radius } = frameOf('car')
    const { long, aisle } = this.plaza
    const line = () => laneLine([this.lead('car'), ...there,
      { line: [this.inPlaza(9.5, 1), this.inPlaza(9.5, aisle)], width: 6, way: 1 }, { line: [this.inPlaza(9.5, aisle), this.inPlaza(long - 1, aisle)], width: 6, way: 1 }], width / 2, radius, hug)
    const rears = turnOff(towed(ease(line), front - rear), this.bayEnd(k), this.bays[k].yaw, 4.1)
    return rears && [{ rear: rears }]
  }, { off: true })

  /** Where the back wheels stand in a bay. */
  private bayEnd(k: number): Point {
    const { at: [x, z], yaw } = this.bays[k]
    const { rear } = AXLES.car!
    return [x - Math.sin(yaw) * rear, z - Math.cos(yaw) * rear]
  }

  /** Back out of the bay, then home by the way you came. */
  private unpark = (k: number) => this.build('car', (hug, ease) => {
    const { home } = this.plazaLegs()
    if (!home || !this.plaza) return null
    const { front, rear, width, radius } = frameOf('car')
    const { long, aisle, a } = this.plaza
    const lane = evenly([this.inPlaza(long - 1, aisle), this.inPlaza(6, aisle)], 1)
    const into = turnOff(lane, this.bayEnd(k), this.bays[k].yaw, 4.1)
    if (!into) return null
    const { piece } = nearestOn(into, this.inPlaza(...this.uvOf(this.bayEnd(k), 6.2)))
    const back = into.slice(Math.max(0, piece - 1)).reverse()
    const turned = back[back.length - 1]
    const nose: Point = [turned[0] - a[0] * (front - rear), turned[1] - a[1] * (front - rear)]
    const line = () => laneLine([{ line: [nose, this.inPlaza(12.5, aisle)], width: 6, way: 1 }, { line: [this.inPlaza(12.5, aisle), this.inPlaza(12.5, 1)], width: 6, way: 1 }, ...home, this.depart('car')], width / 2, radius, hug)
    return [{ rear: back, back: true }, { rear: towed(ease(line), front - rear, yawOf([-a[0], -a[1]])) }]
  }, { on: true })

  /** A spot on the aisle, some way further along it than a point. */
  private uvOf(p: Point, further: number): [number, number] {
    const { corner, a, aisle } = this.plaza!
    return [(p[0] - corner[0]) * a[0] + (p[1] - corner[1]) * a[1] + further, aisle]
  }

  /** A delivery rider: as far as the gate, a wait at the kerb, and back round to the highway. */
  private *deliver(k: number): Work<Errand | null> {
    const { map } = this
    const apron = map.journey([map.mouth, map.lodge])?.[0]
    if (!apron) return null
    const inward = evenly(apron.line, 1)
    const outward = [...inward].reverse()
    const stop = Math.round(inward.length * 0.45) + k * 3
    if (stop > inward.length - 8) return null
    const kerb = beside(inward, apron.width / 2 - 0.25)
    const { front, rear, width, radius } = frameOf('scooter')
    return yield* this.build('scooter', (hug, ease) => [{ rear: towed(ease(() => laneLine([this.lead('scooter'), { line: kerb.slice(9, stop + 3), width: 3, way: 1 },
      { line: beside(outward, apron.width / 4).slice(inward.length - stop + 1, inward.length - 5), width: 3, way: 1 }, this.depart('scooter')], width / 2, radius * 0.8, hug)), front - rear) }],
    { off: true, on: true, wait: { at: kerb[stop - 2], seconds: 50 + k * 25 } })
  }
}
