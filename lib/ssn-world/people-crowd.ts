import { atOnce } from './bit-by-bit'
import { random } from './geo'
import { findWalkways, sample, STROLL, type Door, type Route, type Site } from './paths'
import { ACT, gait, POSTURE } from './people-acts'
import { choose, dayPlan, type DayKind, type Plan, type Want } from './people-day'
import type { Role } from './people-looks'
import { createScenes } from './people-pairs'
import { CAST, createRhythm } from './people-rhythm'
import type { Mood } from './people-talk'
import { GARDEN, TOWER } from './places'
import type { Seat } from './seats'
import { SHOPS } from './shop-spots'
import type { Tier } from './stage'
import type { Point } from './types'

/** One person in the crowd. The simulation fills this in; whoever draws them only reads it. */
export type Agent = {
  /** Their place in the crowd, which is also their row in the table of looks. */
  id: number
  role: Role
  /** Who they are: the seed their look is made from. `dressed` goes up whenever that changes. */
  person: number; dressed: number; seed: number
  x: number; z: number; y: number; yaw: number
  /** How far above the ground their feet are drawn, for sitting on things. */
  lift: number
  phase: number; stride: number; speed: number
  act: number; weight: number
  /** What they do when they are not walking, and how strongly. */
  rest: number; full: number
  posture: number
  umbrella: number; carries: boolean
  gazeYaw: number; gazePitch: number; side: number; scale: number
  /** Out of doors and to be drawn. `leaving` shrinks them away first; `fresh` puts them straight where they belong. */
  here: boolean; leaving: boolean; fresh: boolean
  /** Placed by a bench or a stall rather than by a route: nobody pushes them about. */
  fixed: boolean
  group: Group | null; back: number; across: number
  /** Where they should be standing, which way they should face, and how fast they may go to get there. */
  wantX: number; wantZ: number; faceYaw: number; pace: number
  pushX: number; pushZ: number; squeeze: number
  since: number; near: boolean; stalled: number
  mood: Mood
  /** Until when (crowd time) they keep their thoughts to themselves. */
  quiet: number
  /** What they do back when the player waves, dances or laughs at them, and between which moments. */
  reply: number; replyFrom: number; replyUntil: number
}

/** People who are walking somewhere together. */
export type Group = {
  members: Agent[]
  /** Comes out only when the day is at least this busy. */
  need: number
  always: boolean
  state: 'in' | 'turn' | 'walk' | 'stay'
  route: Route | null
  s: number; speed: number; pace: number; until: number
  /** The door at the end of this walk, and the one they are behind now. Null out of doors. */
  end: Door | null; at: Door | null
  spot: Spot | null
  node: number; x: number; z: number
  trips: number
}

export type Hazard = { x: number; z: number; vx: number; vz: number; radius: number }
export type Around = {
  /** Seconds, always moving forward. */
  time: number
  hour: number; rain: number
  /** The player, and whether they are on foot or wheels in the world at all. */
  px: number; pz: number; playerOn: boolean
  /** The camera, and which way it looks along the ground if that is known. */
  ex: number; ez: number; fx?: number; fz?: number
  hazards: readonly Hazard[]
  /** A working day unless told otherwise. */
  kind?: DayKind
  /** What the player is doing with their hands just now, as an act: a wave is waved back at. 0 for nothing. */
  gesture?: number
}
export type CrowdSite = Site & { blocked: (x: number, z: number) => boolean; height: (x: number, z: number) => number; tier: Tier }
export type Gathering = 'queue' | 'eat' | 'stand' | 'sit' | 'dance'

/** A place out of doors where people stop and stand about. */
type Spot = { x: number; z: number; node: number; want: Want; mood: Mood; rest: number[] }
type Place = { x: number; z: number; node: number; door: Door | null; spot: Spot | null }

const TAU = Math.PI * 2
const QUOTA = {
  low: { walk: 13, scene: 6, guest: 6, reach: 72, near: 22, mid: 60, far: 10, by: 0.85, sums: 1 },
  mid: { walk: 62, scene: 18, guest: 20, reach: 165, near: 36, mid: 100, far: 8, by: 0.5, sums: 3 },
  high: { walk: 124, scene: 36, guest: 40, reach: 210, near: 42, mid: 110, far: 8, by: 0.45, sums: 4 },
}
/** Somebody may turn up out of doors this far from the camera when it is looking the other way, and this far when it is not. */
const UNSEEN = { behind: 26, ahead: 62 }
/** Nobody covers this many metres between two frames on foot or on wheels: they have been put down somewhere else. */
const JUMP = 40
/** How far off the doors may be that people passing the player come out of. */
const COMING = 260
const FORMATIONS = [[[0, 0]], [[0, -0.34], [0, 0.34]], [[0, -0.4], [0, 0.4], [0.95, 0]], [[0, -0.38], [0, 0.38], [0.95, -0.38], [0.95, 0.38]]]
const BUS_STOPS: Point[] = [[28, 42], [-20, -74], [405, 38]]
const GROUNDS: Point[] = [[-608, -22], [-733, 78], [-296, -30]]

export const facing = (dx: number, dz: number) => Math.atan2(-dx, -dz)
export const hash = (n: number) => {
  const value = Math.sin(n * 127.1) * 43758.5453
  return value - Math.floor(value)
}
export const ease = (rate: number, delta: number) => 1 - Math.exp(-rate * delta)
export const turnTo = (from: number, to: number, share: number) => from + (((to - from + Math.PI * 3) % TAU) - Math.PI) * share
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))

const blank = (id: number): Agent => ({
  id, role: 'student', person: id + 1, dressed: 1, seed: hash(id + 0.5), x: 0, z: 0, y: 0, yaw: 0, lift: 0, phase: hash(id * 3.7), stride: 0, speed: 0,
  act: 0, weight: 0, rest: 0, full: 1, posture: 0, umbrella: 0, carries: false, gazeYaw: 0, gazePitch: 0, side: 1, scale: 0,
  here: false, leaving: false, fresh: true, fixed: false, group: null, back: 0, across: 0, wantX: 0, wantZ: 0, faceYaw: 0, pace: 1.4,
  pushX: 0, pushZ: 0, squeeze: 0, since: 0, near: false, stalled: 0, mood: 'walk', quiet: 0, reply: 0, replyFrom: 0, replyUntil: 0,
})

/**
 * Everybody on campus who is not the player: who is out, where they are going and how they get there.
 * Knows nothing about drawing, so it can be run for an hour in a test.
 */
export function* startCrowd(site: CrowdSite, seats: readonly Seat[], seed = 4021) {
  const quota = QUOTA[site.tier]
  const next = random(seed)
  const ways = yield* findWalkways(site)
  const agents = Array.from({ length: quota.walk + quota.scene + quota.guest + CAST[site.tier] }, (_, id) => blank(id))
  const groups: Group[] = []
  let people = agents.length
  let plan: Plan = dayPlan(12)
  let planned = -1
  let time = 0
  let frame = 0
  let warm = true
  let budget = 0

  const redress = (agent: Agent, role: Role = agent.role) => {
    agent.role = role
    agent.person = ++people
    agent.dressed++
    agent.seed = next()
    agent.carries = next() < 0.55
  }

  // Places out of doors where people stop: stalls, bus stops, the ring round the tower, the garden and the grounds.
  const spots: Spot[] = []
  const spot = (x: number, z: number, want: Want, mood: Mood, rest: number[]) => {
    if (site.blocked(x, z)) return
    const node = ways.reachable(x, z, 60)
    if (node >= 0) spots.push({ x, z, node, want, mood, rest })
  }
  for (const shop of SHOPS) {
    const [fx, fz] = [Math.sin(shop.yaw), Math.cos(shop.yaw)]
    for (const [out, along] of [[5.5, -3], [7, 2.6]]) spot(shop.x + fx * out - fz * along, shop.z + fz * out + fx * along, 'food', 'eat', [ACT.eat, ACT.sip, ACT.chat, ACT.eat, ACT.laugh])
  }
  yield
  for (const [x, z] of BUS_STOPS) for (const shift of [-2.5, 2.5]) spot(x + shift, z + shift * 0.4, 'bus', 'bus', [ACT.phone, ACT.watch, ACT.none, ACT.folded, ACT.chat])
  for (let k = 0; k < 9; k++) {
    yield
    const angle = (k / 9) * TAU + 0.35
    spot(TOWER[0] + Math.cos(angle) * (STROLL + 1.9), TOWER[1] + Math.sin(angle) * (STROLL + 1.9), 'tower', 'knot', [ACT.chat, ACT.laugh, ACT.phone, ACT.folded, ACT.hips, ACT.chat])
  }
  for (let k = 0; k < 4; k++) {
    const angle = (k / 4) * TAU + 0.5
    spot(GARDEN[0] + Math.cos(angle) * 17.4, GARDEN[1] + Math.sin(angle) * 17.4, 'garden', 'knot', [ACT.chat, ACT.phone, ACT.laugh, ACT.pocket])
  }
  yield
  for (const [x, z] of GROUNDS) for (const shift of [-4, 4]) spot(x + shift, z, 'grounds', 'match', [ACT.folded, ACT.hips, ACT.chat, ACT.watch, ACT.cheer])

  yield
  // A few doors stand on paths that lead nowhere on the map. Looking for a way out of one takes the longest of all.
  const joined = new Set<number>()
  for (const from = [ways.nearest(TOWER[0], TOWER[1])]; from.length;) {
    const node = from.pop()!
    if (joined.has(node)) continue
    joined.add(node)
    from.push(...ways.next(node))
  }

  const places: Record<Want, Place[]> = { class: [], hostel: [], mess: [], food: [], bus: [], tower: [], grounds: [], garden: [] }
  for (const door of ways.doors) {
    if (!joined.has(door.node)) continue
    const want: Want = door.kind === 'hostel' ? 'hostel' : door.kind === 'mess' ? 'mess' : door.kind === 'sport' ? 'grounds' : 'class'
    places[want].push({ x: door.x, z: door.z, node: door.node, door, spot: null })
  }
  for (const one of spots) if (joined.has(one.node)) places[one.want].push({ x: one.x, z: one.z, node: one.node, door: null, spot: one })

  /** One place of a kind within reach of a point, not too near another point; null if there is none. */
  const pick = (want: Want, x: number, z: number, reach: number, awayX: number, awayZ: number, clearance: number, doorsOnly = false): Place | null => {
    const list = places[want]
    let found: Place | null = null
    let seen = 0
    for (const place of list) {
      if (doorsOnly && !place.door) continue
      if (Math.hypot(place.x - x, place.z - z) > reach || Math.hypot(place.x - awayX, place.z - awayZ) < clearance) continue
      if (next() * ++seen < 1) found = place
    }
    return found
  }

  yield
  const walkers = agents.slice(0, quota.walk)
  for (let taken = 0; taken < walkers.length;) {
    const roll = next()
    const staff = groups.length % 12 === 5
    const size = Math.min(walkers.length - taken, staff ? 1 + (groups.length % 2) : roll < 0.3 ? 1 : roll < 0.68 ? 2 : roll < 0.9 ? 3 : 4)
    const group: Group = {
      members: walkers.slice(taken, taken + size), need: (groups.length * 0.618) % 1, always: false, state: 'in', route: null, s: 0, speed: 0,
      pace: (staff ? 1.18 : 1.45 - size * 0.06) + next() * 0.2, until: 0, end: null, at: null, spot: null, node: -1, x: 0, z: 0, trips: 0,
    }
    group.members.forEach((member, k) => {
      member.group = group
      member.back = FORMATIONS[size - 1][k][0] + (next() - 0.5) * 0.2
      member.across = FORMATIONS[size - 1][k][1] + (next() - 0.5) * 0.1
      redress(member, staff ? 'staff' : 'student')
    })
    groups.push(group)
    taken += size
  }
  // One guard walks the roads whatever the hour.
  const rounds = groups.find(group => group.members.length === 1)
  if (rounds) {
    rounds.always = true
    rounds.pace = 0.95
    redress(rounds.members[0], 'guard')
  }

  yield
  const scenes = createScenes(agents.slice(quota.walk, quota.walk + quota.scene), site, seats, redress, next)
  yield
  const guests = agents.slice(quota.walk + quota.scene, quota.walk + quota.scene + quota.guest)
  const rhythm = createRhythm(agents.slice(quota.walk + quota.scene + quota.guest), site, ways.doors, redress)
  const spare = [...guests].reverse()
  const hosted: { agent: Agent; need: number }[] = []

  const here = { x: 0, z: 0, dx: 0, dz: 0, half: 0 }
  const ROUNDS: Want[] = ['tower', 'class', 'bus', 'mess', 'garden', 'hostel']

  /** Until when a player who has just been put down somewhere else has not yet looked at it. */
  let landing = 0
  const last = { x: 0, z: 0 }

  /** Whether somebody could appear here without being seen to. */
  const unseen = (x: number, z: number, around: Around) => {
    if (time < landing) return true
    const [dx, dz] = [x - around.ex, z - around.ez]
    const away = Math.hypot(dx, dz)
    return away > UNSEEN.ahead || (away > UNSEEN.behind && around.fx !== undefined && dx * around.fx + dz * (around.fz ?? 0) < away * 0.2)
  }

  /**
   * The way from one place to another by way of wherever the player is looking, and which point of it that is. The college
   * is large and the crowd is not, so a good share of them come by. Null if that is too far out of their way.
   */
  const wayPast = (start: number, goal: number, around: Around) => {
    const [angle, reach] = [next() * TAU, 3 + next() * 14]
    const via = ways.nearest(around.px + (around.fx ?? 0) * 13 + Math.cos(angle) * reach, around.pz + (around.fz ?? 0) * 13 + Math.sin(angle) * reach, 30)
    if (via < 0 || via === start || via === goal || !joined.has(via)) return null
    const [there, on] = [ways.path(start, via), ways.path(via, goal)]
    if (!there || !on) return null
    // Not up a dead end and back again: they pass the end of it instead.
    while (there.length > 1 && on.length > 1 && there[there.length - 2] === on[1]) {
      there.pop()
      on.shift()
    }
    const [x, z] = ways.at(on[0])
    if (there.length < 2 || on.length < 2 || Math.hypot(x - around.px, z - around.pz) > 42) return null
    return { passed: [...there, ...on.slice(1)], by: there.length - 1 }
  }

  /** Sends a group on its next walk: out of a door near the player, or on from wherever it is standing. */
  const assign = (group: Group, around: Around) => {
    const out = group.always || group.need < plan.busy
    const away = Math.hypot(group.x - around.px, group.z - around.pz)
    let from: Place | null = null
    let start: Point | undefined
    const coming = next() < quota.by
    if (group.state === 'stay' && away < quota.reach * 1.2) start = [group.x, group.z]
    else if (!out) return void (group.until = time + 4 + next() * 4)
    else {
      if (group.at && Math.hypot(group.at.x - around.px, group.at.z - around.pz) < quota.reach) from = { x: group.at.x, z: group.at.z, node: group.at.node, door: group.at, spot: null }
      else {
        // New people, from somewhere near enough to matter and far enough not to be seen appearing.
        from = pick(choose(plan.from, next()), around.px, around.pz, coming ? COMING : quota.reach, around.ex, around.ez, warm ? 0 : 26, true)
          ?? pick(next() < 0.5 ? 'class' : 'hostel', around.px, around.pz, quota.reach * 1.5, around.ex, around.ez, warm ? 0 : 26, true)
        if (!from) return void (group.until = time + 3 + next() * 3)
        for (const member of group.members) if (member.role !== 'guard') redress(member)
      }
      group.node = from.node
      group.x = from.x
      group.z = from.z
    }
    const want = group.always ? ROUNDS[group.trips % ROUNDS.length] : choose(plan.to, next())
    const to = (out ? pick(want, group.x, group.z, 420, group.x, group.z, 40) : null)
      ?? pick(next() < 0.5 ? 'hostel' : 'class', group.x, group.z, 320, group.x, group.z, out ? 40 : 6, true)
      ?? pick('class', group.x, group.z, 900, group.x, group.z, 6, true)
    const past = to && !start && coming ? wayPast(group.node, to.node, around) : null
    const passed = past?.passed ?? (to && group.node >= 0 ? ways.path(group.node, to.node) : null)
    if (!to || !passed) return void (group.until = time + 3 + next() * 3)
    group.route = ways.route(passed, start, to.spot ? [to.x, to.z] : undefined)
    group.end = to.door
    group.spot = to.spot
    group.at = null
    group.node = to.node
    group.trips++
    group.s = 0
    group.speed = 0
    group.state = 'turn'
    group.until = time + 0.7
    const fresh = !start
    /** How far along they are when they come by the player, if they do. */
    const passing = past ? group.route.marks[past.by] : -1
    if (warm && fresh && group.route.length > 30) {
      // At the very start everyone is already somewhere along the way, and most of those coming by are nearly here.
      group.s = passing < 0 ? next() * group.route.length * 0.9 : clamp(passing + (next() - 0.8) * 46, 0, group.route.length * 0.9)
    } else if (fresh && passing > 0) {
      // Nobody saw them set off, so they need not walk the first half of it.
      for (const short of [30, 44, 60, 78]) {
        sample(group.route, passing - short, here)
        if (passing <= short || !unseen(here.x, here.z, around)) continue
        group.s = passing - short
        break
      }
    }
    if (group.s > 0) {
      group.state = 'walk'
      group.speed = group.pace
    }
    sample(group.route, group.s, here)
    for (const member of group.members) {
      member.mood = 'walk'
      member.posture = POSTURE.stand
      member.lift = 0
      member.rest = ACT.none
      if (!fresh) continue
      Object.assign(member, { here: true, leaving: false, fresh: true, scale: warm ? 1 : 0, yaw: facing(here.dx, here.dz), pushX: 0, pushZ: 0 })
    }
  }

  const arrive = (group: Group) => {
    const route = group.route
    if (!route) return
    sample(route, route.length, here)
    group.x = here.x
    group.z = here.z
    group.speed = 0
    if (group.end) {
      group.state = 'in'
      group.at = group.end
      group.until = time + (14 + next() * 70) / Math.max(0.25, plan.busy)
      for (const member of group.members) {
        member.leaving = true
        member.wantX = group.end.x - group.end.fx * 1.2
        member.wantZ = group.end.z - group.end.fz * 1.2
      }
      return
    }
    group.state = 'stay'
    group.until = time + Math.max(8, plan.linger * (0.45 + next()))
    const count = group.members.length
    const turn = next() * TAU
    group.members.forEach((member, k) => {
      const radius = count === 1 ? 0 : count === 2 ? 0.48 : 0.64
      const angle = turn + (k / count) * TAU
      member.wantX = here.x + Math.cos(angle) * radius
      member.wantZ = here.z + Math.sin(angle) * radius
      member.faceYaw = count === 1 ? facing(-here.dx, -here.dz) : facing(-Math.cos(angle), -Math.sin(angle))
      member.mood = group.spot?.mood ?? 'knot'
    })
  }

  const march = (group: Group, delta: number, around: Around, wet: number) => {
    const route = group.route
    if (group.state === 'in' || group.state === 'stay') {
      if (group.state === 'stay' && wet > 0.4 && group.until > time + 4) group.until = time + next() * 4
      // Too far from the player to matter: go indoors, and come out again as somebody nearer.
      if (group.state === 'stay' && Math.hypot(group.x - around.px, group.z - around.pz) > quota.reach * 1.4) {
        for (const member of group.members) member.here = false
        group.state = 'in'
        group.at = null
      }
      // Only a few new walks are worked out in any one frame, so that nobody notices the sums.
      if (time >= group.until && budget > 0) {
        budget--
        assign(group, around)
      }
      return
    }
    if (!route) return void (group.state = 'in')
    if (group.state === 'turn') {
      if (time >= group.until) group.state = 'walk'
      return
    }
    sample(route, group.s + 1, here)
    group.x = here.x
    group.z = here.z
    const sheltering = wet > 0.3 && !group.members[0].carries
    let target = sheltering ? 3.3 : group.pace * plan.hurry
    if (around.playerOn && Math.hypot(here.x - around.px, here.z - around.pz) < 1.3) target *= 0.25
    for (const hazard of around.hazards) {
      const [hx, hz] = [here.x - hazard.x, here.z - hazard.z]
      const gap = Math.hypot(hx, hz)
      // Wait for anything on wheels that is close and coming this way.
      if (gap < hazard.radius + 3.2 && hx * hazard.vx + hz * hazard.vz > 0.4 * gap) target = 0
    }
    target *= clamp((route.length - group.s) / 1.6 + 0.25, 0.25, 1)
    group.speed += clamp(target - group.speed, -3 * delta, 1.5 * delta)
    group.s += group.speed * delta
    if (group.s >= route.length - 0.05) arrive(group)
    else if (Math.hypot(here.x - around.px, here.z - around.pz) > quota.reach * 1.6) {
      for (const member of group.members) member.here = false
      group.state = 'in'
      group.at = null
      group.until = time + next() * 2
    }
  }

  /** Where a walker should be right now, before anyone gets in the way. */
  const follow = (one: Agent, group: Group, route: Route, elapsed: number) => {
    sample(route, group.s - one.back, here)
    const side = clamp(here.half - 0.85, 0.35, 2.6) + one.across
    const [nx, nz] = [-here.dz, here.dx]
    if (one.near) one.squeeze += ((site.blocked(here.x + nx * (side + 0.35), here.z + nz * (side + 0.35)) ? 1 : 0) - one.squeeze) * ease(6, elapsed)
    const kept = side * (1 - one.squeeze)
    one.wantX = here.x + nx * kept
    one.wantZ = here.z + nz * kept
    one.faceYaw = facing(here.dx, here.dz)
    one.pace = group.state === 'turn' ? 1 : group.speed * 1.3 + 0.7
    if (site.blocked(one.wantX, one.wantZ)) [one.wantX, one.wantZ] = [here.x, here.z]
  }

  const perform = (one: Agent, act: number, elapsed: number) => {
    if (act === one.act) one.weight += clamp(one.full - one.weight, -elapsed * 5, elapsed * 4.5)
    else {
      one.weight = Math.max(0, one.weight - elapsed * 6)
      if (one.weight === 0) one.act = act
    }
  }

  const move = (one: Agent, elapsed: number, around: Around, wet: number) => {
    const group = one.group
    const walking = !!group && !!group.route && (group.state === 'walk' || group.state === 'turn')
    if (walking && group.route && !one.leaving) follow(one, group, group.route, elapsed)
    else if (!one.fixed) one.pace = 1.15
    if (one.near && !one.fixed && one.posture === POSTURE.stand) {
      // Step out of the way of the player and of anything on wheels, and ease back once it has gone by.
      let [wx, wz] = [0, 0]
      const [px, pz] = [one.x - around.px, one.z - around.pz]
      const gap = Math.hypot(px, pz)
      if (around.playerOn && gap < 1.4) [wx, wz] = [(px / (gap || 1)) * (1.4 - gap), (pz / (gap || 1)) * (1.4 - gap)]
      for (const hazard of around.hazards) {
        const [hx, hz] = [one.x - hazard.x, one.z - hazard.z]
        const room = hazard.radius + 1.3
        const away = Math.hypot(hx, hz)
        if (away < room) [wx, wz] = [wx + (hx / (away || 1)) * (room - away), wz + (hz / (away || 1)) * (room - away)]
      }
      const share = ease(wx || wz ? 7 : 1.6, elapsed)
      one.pushX += (wx - one.pushX) * share
      one.pushZ += (wz - one.pushZ) * share
    } else one.pushX = one.pushZ = 0
    let [gx, gz] = [one.wantX + one.pushX, one.wantZ + one.pushZ]
    if ((one.pushX || one.pushZ) && site.blocked(gx, gz)) [gx, gz] = [one.wantX, one.wantZ]
    const [dx, dz] = [gx - one.x, gz - one.z]
    const gap = Math.hypot(dx, dz)
    let moved = 0
    if (one.fresh || one.fixed) {
      one.x = gx
      one.z = gz
      if (one.fresh) one.yaw = one.faceYaw
      one.fresh = false
    } else if (gap > 0.012 && elapsed > 0) {
      moved = Math.min(gap, one.pace * elapsed)
      const [toX, toZ] = [one.x + (dx / gap) * moved, one.z + (dz / gap) * moved]
      // Never into a wall, whatever pushed them: stay put this once and let the route carry them clear.
      if (site.blocked(toX, toZ) && !site.blocked(one.x, one.z)) moved = 0
      else [one.x, one.z] = [toX, toZ]
    }
    const speed = elapsed > 0 ? moved / elapsed : 0
    one.speed = speed
    const length = gait(speed)
    one.stride += (length - one.stride) * ease(9, elapsed)
    if (length > 0) one.phase = (one.phase + moved / length) % 1
    const striding = speed > 0.25 && gap > 0.05
    one.yaw = turnTo(one.yaw, striding ? facing(dx, dz) : one.faceYaw, ease(striding ? 8 : 4.5, elapsed))
    one.y = site.height(one.x, one.z)
    one.stalled = walking && group.state === 'walk' && group.speed > 0.5 && speed < 0.05 ? one.stalled + elapsed : 0

    let act = one.rest
    if (group && !one.fixed) {
      const slot = Math.floor((time + one.seed * 97) / 6.5)
      const roll = hash(slot * 3.1 + one.seed * 51)
      if (walking) act = one.seed < plan.books ? ACT.read : group.members.length > 1 ? (roll < 0.3 ? ACT.chat : ACT.none) : one.seed < 0.14 ? ACT.phone : one.seed > 0.93 ? ACT.call : ACT.none
      else if (group.state === 'stay') {
        const rests = group.spot?.rest
        act = group.members.length === 1 ? (roll < 0.5 ? ACT.phone : roll < 0.7 ? ACT.watch : ACT.none) : rests ? rests[Math.floor(roll * rests.length)] : roll < 0.4 ? ACT.chat : roll < 0.55 ? ACT.laugh : ACT.none
      }
      if (speed > 1.9) act = ACT.none
    }
    if (time >= one.replyFrom && time < one.replyUntil && speed < 1.9) {
      act = one.reply
      one.gazeYaw = clamp(((facing(around.px - one.x, around.pz - one.z) - one.yaw + Math.PI * 3) % TAU) - Math.PI, -1.1, 1.1)
    } else if (group && !one.fixed) {
      // Most people look up for a moment at whoever comes close, and then go back to what they were doing.
      const towards = one.near && around.playerOn && act !== ACT.read && hash(Math.floor((time + one.seed * 31) / 3.4) + one.seed * 17) < 0.45
        && Math.hypot(around.px - one.x, around.pz - one.z) < 5 ? ((facing(around.px - one.x, around.pz - one.z) - one.yaw + Math.PI * 3) % TAU) - Math.PI : 0
      one.gazeYaw += ((Math.abs(towards) < 1.9 ? clamp(towards, -1, 1) : 0) - one.gazeYaw) * ease(5, elapsed)
    }
    perform(one, act, elapsed)
    one.umbrella += ((one.carries && wet > 0.1 && one.posture === POSTURE.stand ? 1 : 0) - one.umbrella) * ease(2.5, elapsed)
    if (one.leaving) {
      one.scale -= elapsed / 0.32
      if (one.scale <= 0) Object.assign(one, { scale: 0, here: false, leaving: false })
    } else one.scale = Math.min(1, one.scale + elapsed / 0.38)
  }

  /** What a gesture gets back from whoever is standing near: a wave for a wave, clapping for a dance. */
  const REPLIES = new Map<number, number>([[ACT.wave, ACT.wave], [ACT.dance, ACT.clap], [ACT.shuffle, ACT.clap], [ACT.kuthu, ACT.cheer], [ACT.laugh, ACT.laugh], [ACT.clap, ACT.wave], [ACT.cry, ACT.watch], [ACT.point, ACT.watch]])
  let gesture = 0
  /** The three nearest people who could have seen it answer, each after a moment of their own. */
  const answer = (act: number, around: Around) => {
    const reply = REPLIES.get(act)
    if (reply === undefined) return
    const seen = agents.filter(one => one.here && !one.leaving && one.speed < 1.9 && one.rest !== ACT.asleep && Math.hypot(one.x - around.px, one.z - around.pz) < 8)
      .sort((a, b) => Math.hypot(a.x - around.px, a.z - around.pz) - Math.hypot(b.x - around.px, b.z - around.pz)).slice(0, 3)
    seen.forEach((one, k) => {
      one.reply = reply
      one.replyFrom = time + 0.35 + k * 0.3 + one.seed * 0.3
      one.replyUntil = one.replyFrom + (reply === ACT.clap || reply === ACT.cheer ? 4.5 : 2.4)
    })
  }

  const nearby: Agent[] = []
  const step = (delta: number, around: Around) => {
    time = around.time
    frame++
    if (planned < 0 || time - planned > 0.5) {
      plan = dayPlan(around.hour, around.rain, around.kind)
      planned = time
    }
    const wet = clamp((around.rain - 0.12) * 3, 0, 1)
    const made = around.playerOn ? around.gesture ?? 0 : 0
    if (made && made !== gesture) answer(made, around)
    gesture = made
    const landed = frame > 1 && Math.hypot(around.px - last.x, around.pz - last.z) > JUMP
    if (landed) landing = time + 1
    last.x = around.px
    last.z = around.pz
    budget = quota.sums
    for (const group of groups) march(group, delta, around, wet)
    scenes.update(delta, around, plan, time)
    rhythm.update(delta, around, plan.kind, time, wet, landed)
    for (const { agent, need } of hosted) {
      const wanted = need < plan.busy * (1 - 0.8 * wet) + 0.12
      if (wanted !== agent.here && (agent.fresh || Math.hypot(agent.wantX - around.ex, agent.wantZ - around.ez) > 30)) Object.assign(agent, { here: wanted, fresh: true, scale: 0 })
    }
    nearby.length = 0
    for (let i = 0; i < agents.length; i++) {
      const one = agents[i]
      if (!one.here) continue
      one.since += delta
      const distance = Math.hypot(one.x - around.ex, one.z - around.ez)
      one.near = distance < quota.near
      const every = one.near ? 1 : distance < quota.mid ? 3 : quota.far
      if ((i + frame) % every && !one.fresh) continue
      move(one, one.since, around, wet)
      one.since = 0
      if (one.near && !one.fixed && one.posture === POSTURE.stand) nearby.push(one)
    }
    // People from different groups who meet nudge each other apart.
    for (let i = 0; i < nearby.length; i++) for (let j = i + 1; j < nearby.length; j++) {
      const [a, b] = [nearby[i], nearby[j]]
      if (a.group && a.group === b.group) continue
      const [dx, dz] = [a.x - b.x, a.z - b.z]
      const gap = Math.hypot(dx, dz)
      if (gap > 0.62 || gap < 0.001) continue
      const nudge = ((0.62 - gap) / gap) * 0.3
      a.pushX += dx * nudge
      a.pushZ += dz * nudge
      b.pushX -= dx * nudge
      b.pushZ -= dz * nudge
    }
    warm = frame < groups.length / quota.sums + 2
  }

  /** Asks for up to `count` people round a spot, for a shop or a match. Returns a way to send them home. */
  const gather = (at: Point, radius: number, count: number, kind: Gathering, towards?: Point) => {
    const invited: Agent[] = []
    const [ax, az] = [at[0] - (towards?.[0] ?? at[0]), at[1] - (towards?.[1] ?? at[1])]
    const away = Math.hypot(ax, az) || 1
    for (let k = 0, tries = 0; k < count && spare.length && tries < count * 8; tries++) {
      const [angle, reach] = [next() * TAU, Math.sqrt(next()) * radius]
      const [x, z] = kind === 'queue' && towards
        ? [at[0] + (ax / away) * k * 0.66 + (next() - 0.5) * 0.12, at[1] + (az / away) * k * 0.66 + (next() - 0.5) * 0.12]
        : [at[0] + Math.cos(angle) * reach, at[1] + Math.sin(angle) * reach]
      if (site.blocked(x, z) || invited.some(other => Math.hypot(other.wantX - x, other.wantZ - z) < 0.6)) continue
      const guest = spare.pop()
      if (!guest) break
      redress(guest, 'student')
      // a fixed spot is a counter or a queue under a stall roof: nobody opens an umbrella there
      if (!radius) guest.carries = false
      Object.assign(guest, {
        fixed: true, fresh: true, here: false, leaving: false, wantX: x, wantZ: z, lift: 0, full: 1,
        faceYaw: towards ? facing(towards[0] - x, towards[1] - z) + (kind === 'queue' ? 0 : (next() - 0.5) * 1.1) : next() * TAU,
        posture: kind === 'sit' ? POSTURE.ground : POSTURE.stand, mood: kind === 'queue' ? 'queue' : kind === 'eat' ? 'eat' : 'knot',
        rest: kind === 'eat' ? (k % 3 === 2 ? ACT.sip : ACT.eat) : kind === 'queue' ? (k % 2 ? ACT.phone : ACT.none) : kind === 'sit' ? (k % 3 ? ACT.none : ACT.clap) : kind === 'dance' ? [ACT.sway, ACT.stepclap, ACT.sway, ACT.handsup][k % 4] : k % 3 === 0 ? ACT.folded : k % 3 === 1 ? ACT.chat : ACT.none,
      })
      invited.push(guest)
      hosted.push({ agent: guest, need: (k / count) * 0.85 })
      k++
    }
    return () => {
      for (const guest of invited) {
        const index = hosted.findIndex(entry => entry.agent === guest)
        if (index >= 0) hosted.splice(index, 1)
        Object.assign(guest, { here: false, fixed: false })
        spare.push(guest)
      }
      invited.length = 0
    }
  }

  return {
    agents, groups, step, gather,
    /** A line one of the crowd has just come out with, to be shown once, or null. */
    cue: rhythm.cue,
    /** The set pieces that are on just now: what, where and how many in each. */
    turns: rhythm.on,
    /** True if one of the crowd is sitting or standing on that spot, so nobody else should be put there. */
    taken: (x: number, z: number) => agents.some(one => one.here && Math.abs(one.x - x) < 0.5 && Math.abs(one.z - z) < 0.5),
    /** What the nearest of the crowd within `reach` of a spot has in their hand, if it is something you could share. */
    holding(x: number, z: number, reach = 1.2): 'cone' | 'cup' | 'plate' | null {
      let found: Agent | null = null
      let least = reach
      for (const one of agents) {
        const away = Math.hypot(one.x - x, one.z - z)
        if (one.here && one.weight > 0.5 && away < least && (one.act === ACT.cone || one.act === ACT.sip || one.act === ACT.eat)) [found, least] = [one, away]
      }
      return !found ? null : found.act === ACT.cone ? 'cone' : found.act === ACT.sip ? 'cup' : 'plate'
    },
    /** How things stand, for tests and for anyone keeping count. */
    census() {
      let [out, walled, stuck, sitting] = [0, 0, 0, 0]
      const seated: number[] = []
      for (const one of agents) {
        if (!one.here) continue
        out++
        // Benches and steps are solid things that people are meant to be on; only somebody on their feet can be in a wall.
        if (!one.fixed && one.posture === POSTURE.stand && site.solid(one.x, one.z)) walled++
        if (one.stalled > 12) stuck++
        if (one.posture !== POSTURE.stand && ++sitting && seated.length < 24) seated.push(Math.round(one.x * 10) / 10, Math.round(one.z * 10) / 10)
      }
      return { out, walled, stuck, sitting, guests: hosted.length, doors: ways.doors.length, network: ways.size, spots: spots.length, seated }
    },
  }
}
/** The same in one go. */
export const createCrowd = (site: CrowdSite, seats: readonly Seat[], seed?: number) => atOnce(startCrowd(site, seats, seed))
export type Crowd = ReturnType<typeof createCrowd>
