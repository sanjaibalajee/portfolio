import type { Door } from './paths'
import { BOARDS, CONFESS } from './fun-place'
import { AVENUE_TURN, FANS, TERRACE } from './landmark-terrace'
import { ACT, POSTURE } from './people-acts'
import type { Agent, Around, CrowdSite } from './people-crowd'
import type { DayKind } from './people-day'
import type { Role } from './people-looks'
import { CUES, type Mood } from './people-talk'
import { TOWER } from './places'
import { STONE_SEATS } from './seats'
import { SHOPS } from './shop-spots'
import type { Point } from './types'

/**
 * The things a college does at particular hours, each a handful of people in one place: a record being copied on the
 * steps before the first bell, white coats waiting outside a lab, the xerox queue, the corner where a class is being
 * missed, the mess queue, marks going up on the notice board, a song on the steps, a match being watched, the last tea of
 * the night, a call home, the minutes before an exam and after it, a Sunday on the grass, a few on the tower's steps with
 * nowhere to be, and at night the two from the hostel who can't sleep.
 * Only the ones near the player are put on, so a few people are enough.
 */
export type Turn = 'copy' | 'lab' | 'xerox' | 'bunk' | 'tea' | 'cram' | 'after' | 'lazy' | 'messq' | 'board' | 'song' | 'match' | 'call' | 'steps' | 'late'

type Hours = readonly (readonly [number, number])[]
type Bill = { days: Partial<Record<DayKind, Hours>>; size: number; role: Role; alert: number; hold: number; roofed: boolean }

/** When each is on, in hours of the campus clock, on each kind of day. */
export const BILLS: Record<Turn, Bill> = {
  copy: { days: { working: [[7.85, 8.95], [10.6, 11.1], [12.6, 13.8]] }, size: 3, role: 'student', alert: 3.4, hold: 2.6, roofed: false },
  lab: { days: { working: [[9.85, 10.2], [10.85, 11.1], [13.7, 14.15]] }, size: 4, role: 'lab', alert: 2.6, hold: 1.6, roofed: false },
  xerox: { days: { working: [[8, 9.2], [12.5, 13.6], [16, 16.6]], exam: [[7.8, 9.6]] }, size: 4, role: 'student', alert: 2.4, hold: 1.4, roofed: true },
  bunk: { days: { working: [[9.3, 12.2], [14.1, 15.8]] }, size: 3, role: 'student', alert: 7, hold: 4.2, roofed: false },
  tea: { days: { working: [[21.4, 24], [0, 0.9]], holiday: [[21.4, 24], [0, 0.9]], exam: [[21, 24], [0, 2.1]] }, size: 3, role: 'student', alert: 2.4, hold: 1.4, roofed: true },
  cram: { days: { exam: [[8.3, 9.65]] }, size: 4, role: 'student', alert: 2.4, hold: 1.4, roofed: false },
  after: { days: { exam: [[12.4, 13.5]] }, size: 3, role: 'student', alert: 2.4, hold: 1.4, roofed: false },
  lazy: { days: { holiday: [[9.8, 12.4], [15.5, 18.6]] }, size: 3, role: 'student', alert: 2.6, hold: 1.6, roofed: false },
  messq: { days: { working: [[12.4, 13.4], [19.4, 20.4]], exam: [[12.6, 13.6], [19.4, 20.4]], holiday: [[8, 9.4], [12.5, 13.6]] }, size: 5, role: 'student', alert: 2.2, hold: 1.2, roofed: true },
  board: { days: { working: [[9.8, 11.7], [12.4, 13.7], [15.8, 16.9]], exam: [[7.6, 9.3]] }, size: 4, role: 'student', alert: 1.6, hold: 1, roofed: false },
  song: { days: { working: [[16.9, 20.2]], holiday: [[17, 20.6]] }, size: 4, role: 'student', alert: 2.4, hold: 1.4, roofed: false },
  match: { days: { working: [[16.2, 18.8]], holiday: [[7, 9.6], [15.6, 18.8]] }, size: 5, role: 'student', alert: 2.4, hold: 1.2, roofed: false },
  call: { days: { working: [[20.4, 23.9]], holiday: [[20.4, 23.9]], exam: [[13.4, 14.6], [20.4, 23.9]] }, size: 2, role: 'student', alert: 2, hold: 1, roofed: true },
  // Whoever arrives at the clock tower sees somebody there, at any hour.
  steps: { days: { working: [[5.5, 20.4]], holiday: [[5.5, 20.4]], exam: [[5.5, 20.4]] }, size: 3, role: 'student', alert: 2.4, hold: 1.4, roofed: false },
  late: { days: { working: [[20.4, 24], [0, 5.5]], holiday: [[20.4, 24], [0, 5.5]], exam: [[20.4, 24], [0, 5.5]] }, size: 2, role: 'student', alert: 2.4, hold: 1.4, roofed: false },
}
export const TURNS = Object.keys(BILLS) as Turn[]

/** Whether one of them is on at this hour on this kind of day. */
export const billed = (turn: Turn, hour: number, kind: DayKind) => (BILLS[turn].days[kind] ?? []).some(([from, to]) => hour >= from && hour < to)

/** Out of the way of any classroom door: under the trees past the open-air theatre, and on the grass by the lake. */
export const CORNERS: readonly (readonly [x: number, z: number, yaw: number])[] = [[171, 196, 0.4], [-512, 214, 2.2]]
/** Grass with room to lie on it: the big lawn across from the food yard, and the one by the open-air theatre. */
export const LAWNS: readonly Point[] = [[-141, 134], [104, 108]]
/** The door of the gents hostel mess as the map has it, and which way it faces. The dining hall's own door is where the stationery shop stands, so no queue there. */
export const MESSES: readonly (readonly [x: number, z: number, fx: number, fz: number])[] = [[345.7, 318.6, -1, 0]]
/** On the paving at the foot of the clock tower's steps, clear of the boards there: how far round from the avenue. */
const FOOT = [0.13, 0.5, -0.6].map(turn => AVENUE_TURN + turn)
const wrap = (angle: number) => ((angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI
/** Where a few can sit on the lowest flight of the tower's steps, between the planters and clear of the places kept for others: how far round, and how far from the middle. */
const ON_STEPS = Array.from({ length: TERRACE.steps }, (_, row) => TERRACE.flights[2] + row * TERRACE.tread - 0.14).flatMap(r =>
  Array.from({ length: 160 }, (_, i) => ({ r, turn: (i / 160) * Math.PI * 2 - Math.PI })).filter(({ turn }) => {
    const [x, z] = [TOWER[0] + Math.cos(turn) * r, TOWER[1] + Math.sin(turn) * r]
    return FANS.every(fan => Math.abs(wrap(turn - fan)) > 0.5) && STONE_SEATS.every(seat => Math.hypot(seat.x - x, seat.z - z) > 1.9)
  }))
/** How far to one side of somebody's way up to the tower they sit, in metres: in view at once even on an upright phone, and in nobody's way. */
const ASIDE = { least: 0.95, most: 4 }

/** The near touchline of the football ground, and the shade beside the cricket ground, facing the middle. */
const SIDELINES: readonly (readonly [x: number, z: number, fx: number, fz: number])[] = [[-612, -36, 0, -1], [-738, 62, -0.96, -0.28]]
/** The xerox counter is at the side of the stationery shop: metres to the right of its counter and out from its front. */
export const XEROX = { along: 5.4, out: 1.1 }

/** One place somebody stands or sits: across and out from the spot, in metres, and which way they face from straight out. */
type Place = { a: number; b: number; turn: number; posture: number }
/** A spot one of these can be put on: where, and which way is out (away from the wall, or along the queue). */
type Spot = { x: number; z: number; fx: number; fz: number; bad: boolean }
type Where = Pick<Spot, 'x' | 'z'>
type Show = { turn: Turn; spot: Spot; members: Agent[]; id: number; alerted: boolean; since: number; told: number }

const facing = (dx: number, dz: number) => Math.atan2(-dx, -dz)
const hash = (n: number) => {
  const value = Math.sin(n * 127.1) * 43758.5453
  return value - Math.floor(value)
}
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
const { stand, ground, step } = POSTURE

const ring = (count: number, radius: number, posture: number): Place[] =>
  Array.from({ length: count }, (_, k) => {
    const angle = (k / count) * Math.PI * 2 + 0.4
    return { a: Math.cos(angle) * radius, b: Math.sin(angle) * radius, turn: Math.atan2(Math.cos(angle), Math.sin(angle)), posture }
  })
const queue = (count: number): Place[] => Array.from({ length: count }, (_, k) => ({ a: (hash(k + 0.3) - 0.5) * 0.14, b: 0.3 + k * 0.68, turn: Math.PI, posture: stand }))

/** Where everybody goes. The first places are filled first, so a small cast still makes sense. */
const LAYOUTS: Record<Turn, Place[]> = {
  // Two on the ground with their backs to the wall, and one on their feet keeping an eye out.
  copy: [{ a: -0.36, b: 0.1, turn: 0.12, posture: ground }, { a: 0.36, b: 0.1, turn: -0.12, posture: ground }, { a: 1.5, b: 0.9, turn: -1.2, posture: stand }],
  lab: ring(4, 0.78, stand),
  xerox: queue(4),
  bunk: ring(3, 0.72, ground),
  tea: ring(3, 0.6, stand),
  // Each to their own page, a step apart, facing nowhere in particular.
  cram: [{ a: -1.6, b: 0, turn: 0.5, posture: stand }, { a: -0.3, b: 0.7, turn: -0.9, posture: stand }, { a: 1.1, b: -0.1, turn: 2.4, posture: stand }, { a: 2.3, b: 0.9, turn: -0.3, posture: ground }],
  after: ring(3, 0.58, stand),
  lazy: [{ a: 0, b: 0, turn: 0.3, posture: ground }, { a: 1.9, b: 0.5, turn: -1.65, posture: stand }, { a: -1.1, b: 0.9, turn: 2.6, posture: ground }],
  messq: queue(5),
  // Shoulder to shoulder at the board, and one who has seen enough.
  board: [{ a: -0.32, b: 1.3, turn: Math.PI, posture: stand }, { a: 0.3, b: 1.35, turn: Math.PI + 0.15, posture: stand }, { a: 1.05, b: 2, turn: 0.5, posture: stand }, { a: -0.9, b: 1.75, turn: Math.PI - 0.4, posture: stand }],
  // The one with the guitar in the middle, backs to the steps.
  song: [{ a: 0, b: 0.15, turn: 0, posture: ground }, { a: -0.95, b: 0.4, turn: -0.7, posture: ground }, { a: 0.95, b: 0.45, turn: 0.7, posture: ground }, { a: -0.4, b: 1.6, turn: 2.9, posture: ground }],
  // A row along the line, not quite straight.
  match: [{ a: -0.7, b: 0, turn: 0.1, posture: ground }, { a: 0.1, b: 0.15, turn: -0.05, posture: ground }, { a: 1.5, b: -0.1, turn: -0.2, posture: stand }, { a: -1.6, b: 0.1, turn: 0.2, posture: ground }, { a: 2.3, b: 0.1, turn: -0.3, posture: ground }],
  // Not together: each has walked off to find a corner with signal.
  call: [{ a: -2.6, b: 0.4, turn: 1.2, posture: stand }, { a: 3.4, b: 1.6, turn: -2, posture: stand }],
  // Two side by side on a step, and one standing in front of them, on the side away from whoever is arriving.
  steps: [{ a: -0.36, b: 0, turn: -0.2, posture: step }, { a: 0.36, b: 0, turn: 0.2, posture: step }, { a: 1.5, b: 2.75, turn: 2.6, posture: stand }],
  late: [{ a: -0.36, b: 0, turn: -0.2, posture: step }, { a: 0.36, b: 0, turn: 0.2, posture: step }],
}

const MOODS: Record<Turn, Mood> = { copy: 'copy', lab: 'lab', xerox: 'xerox', bunk: 'bunk', tea: 'tea', cram: 'cram', after: 'after', lazy: 'lazy', messq: 'messq', board: 'board', song: 'friends', match: 'match', call: 'call', steps: 'knot', late: 'friends' }

/** How many slips are up on the confession board, which says so itself. People on their rounds don't stop there for one or two. */
export const confessed = { slips: 0 }
const WORTH_A_CROWD = 6
const isConfessions = ({ x, z }: Where) => x === CONFESS.x && z === CONFESS.z
const isBare = (at: Where) => isConfessions(at) && confessed.slips < WORTH_A_CROWD

/** How many of the crowd are kept for these. */
export const CAST = { low: 6, mid: 11, high: 17 }
const REACH = { low: 85, mid: 130, high: 160 }

export function createRhythm(agents: Agent[], site: CrowdSite, doors: readonly Door[], redress: (agent: Agent, role?: Role) => void) {
  const free = [...agents].reverse()
  const shows: Show[] = []
  const reach = REACH[site.tier]
  let since = 1
  let started = false
  let serial = 0
  let said: { by: Agent; text: string } | null = null

  const spot = (x: number, z: number, fx: number, fz: number): Spot => ({ x, z, fx, fz, bad: false })
  const by = (door: Door, out: number, side: number) => spot(door.x + door.fx * out - door.fz * side, door.z + door.fz * out + door.fx * side, door.fx, door.fz)
  const classes = doors.filter(door => door.kind === 'class')
  const labs = classes.filter(door => /chem|bio|workshop|civil|eee|mech|ece/i.test(door.name))
  const shops = SHOPS.map(shop => ({ ...shop, fx: Math.sin(shop.yaw), fz: Math.cos(shop.yaw) }))
  const foot = FOOT.map(turn => spot(TOWER[0] + Math.cos(turn) * 31, TOWER[1] + Math.sin(turn) * 31, Math.cos(turn), Math.sin(turn)))
  const stationery = shops.filter(shop => shop.id === 'vishwas')
  const spots: Record<Turn, Spot[]> = {
    copy: [foot[0], foot[1], ...classes.flatMap(door => [by(door, 0.5, 3.1), by(door, 0.5, -3.1), by(door, 1.4, 4.4)])],
    lab: (labs.length ? labs : classes).flatMap(door => [by(door, 4.2, -2.6), by(door, 5.5, 2.4)]),
    xerox: stationery.map(shop => spot(shop.x + shop.fz * XEROX.along + shop.fx * XEROX.out, shop.z - shop.fx * XEROX.along + shop.fz * XEROX.out, shop.fx, shop.fz)),
    bunk: CORNERS.map(([x, z, yaw]) => spot(x, z, Math.sin(yaw), Math.cos(yaw))),
    tea: shops.flatMap(shop => [-4.6, 5.2].map(along => spot(shop.x + shop.fz * along + shop.fx * 3.4, shop.z - shop.fx * along + shop.fz * 3.4, shop.fx, shop.fz))),
    cram: [foot[0], ...classes.flatMap(door => [by(door, 5.2, 3), by(door, 6.4, -3.4)])],
    after: [foot[1], ...classes.flatMap(door => [by(door, 4.6, -2.4), by(door, 6, 3.2)])],
    lazy: [foot[0], ...LAWNS.map(([x, z]) => spot(x, z, 0, 1))],
    board: [...BOARDS, CONFESS].map(({ x, z, yaw }) => spot(x, z, Math.sin(yaw), Math.cos(yaw))),
    song: foot,
    match: SIDELINES.map(([x, z, fx, fz]) => spot(x, z, fx, fz)),
    call: doors.filter(door => door.kind === 'hostel').map(door => by(door, 2.4, 0)),
    // Not by nearness, see `greet`.
    steps: [], late: [],
    messq: MESSES.flatMap(([x, z, fx, fz]) => [1, 1.8].map(out => spot(x + fx * out, z + fz * out, fx, fz))),
  }

  const placeOf = (at: Spot, place: Place) => [at.x - at.fz * place.a + at.fx * place.b, at.z + at.fx * place.a + at.fz * place.b] as const
  const fits = (at: Spot, places: Place[]) => places.every(place => {
    const [x, z] = placeOf(at, place)
    return !site.blocked(x, z) && !site.solid(x, z)
  })

  const strike = (show: Show) => {
    for (const member of show.members) {
      member.leaving = true
      free.push(member)
    }
    shows.splice(shows.indexOf(show), 1)
  }

  /** `side` of -1 swaps left and right. */
  const put = (turn: Turn, at: Spot, side = 1) => {
    const bill = BILLS[turn]
    const size = Math.min(site.tier === 'low' ? 3 : bill.size, LAYOUTS[turn].length)
    const places = LAYOUTS[turn].slice(0, size).map(place => ({ ...place, a: place.a * side, turn: place.turn * side }))
    if (free.length < size) return false
    if (!fits(at, places)) {
      at.bad = true
      return false
    }
    const out = facing(at.fx, at.fz)
    const members = places.map((place, k) => {
      const member = free.pop()!
      const [x, z] = placeOf(at, place)
      redress(member, bill.role)
      Object.assign(member, {
        here: true, leaving: false, fresh: true, fixed: true, scale: started ? 0 : 1, wantX: x, wantZ: z, lift: 0, posture: place.posture, carries: false,
        faceYaw: out + place.turn, side: k % 2 ? 1 : -1, mood: isConfessions(at) ? 'knot' : MOODS[turn], rest: ACT.none, full: 1, gazeYaw: 0, gazePitch: 0, pushX: 0, pushZ: 0, group: null,
      })
      return member
    })
    shows.push({ turn, spot: at, members, id: ++serial, alerted: false, since: 0, told: 0 })
    return true
  }

  const seen = (at: Spot, around: Around) => {
    const [dx, dz] = [at.x - around.ex, at.z - around.ez]
    const away = Math.hypot(dx, dz)
    return away < 24 && !(away > 7 && around.fx !== undefined && dx * around.fx + dz * (around.fz ?? 0) < 0)
  }

  /** Who is on, who should be, and the nearest spot for whatever is not on yet. */
  const cast = (around: Around, kind: DayKind, wet: number) => {
    for (const show of [...shows]) {
      const wanted = billed(show.turn, around.hour, kind) && (wet < 0.35 || BILLS[show.turn].roofed) && !isBare(show.spot)
      const away = Math.hypot(show.spot.x - around.px, show.spot.z - around.pz)
      if (!wanted || away > reach * 1.5) strike(show)
    }
    let best: { turn: Turn; at: Spot; away: number } | null = null
    for (const turn of TURNS) {
      if (shows.some(show => show.turn === turn) || !billed(turn, around.hour, kind) || (wet >= 0.35 && !BILLS[turn].roofed)) continue
      for (const at of spots[turn]) {
        if (at.bad || isBare(at)) continue
        const away = Math.hypot(at.x - around.px, at.z - around.pz)
        // Never put on where the camera would see them arrive, except at the very start.
        if (away > reach || (started && seen(at, around))) continue
        if (shows.some(show => Math.hypot(show.spot.x - at.x, show.spot.z - at.z) < 4)) continue
        if (!best || away < best.away) best = { turn, at, away }
      }
    }
    if (best) put(best.turn, best.at)
  }

  /** Sits a few people on the tower's steps where somebody who has just arrived on the plaza is looking. Only then: at any other time they would be seen to appear. */
  const greet = ({ px, pz, hour }: Around, kind: DayKind, wet: number) => {
    const away = Math.hypot(px - TOWER[0], pz - TOWER[1])
    if (away < TERRACE.foot || away > TERRACE.ring + 3) return
    for (const show of shows.filter(({ turn }) => turn === 'steps' || turn === 'late')) strike(show)
    const turn = billed('late', hour, kind) ? 'late' : 'steps'
    if (wet >= 0.35 || !billed(turn, hour, kind)) return
    const here = Math.atan2(pz - TOWER[1], px - TOWER[0])
    /** How far off the middle of the view: the smaller the better, as long as the way is clear. */
    const choices = ON_STEPS.flatMap(({ r, turn: at }) => {
      const [aside, ahead] = [Math.sin(wrap(at - here)) * r, away - Math.cos(wrap(at - here)) * r]
      const off = Math.abs(aside)
      return ahead > 0 && ahead < r && off >= ASIDE.least && off <= ASIDE.most ? [{ r, at, side: Math.sign(aside), off: off / ahead }] : []
    }).sort((a, b) => a.off - b.off)
    for (const { r, at, side } of choices) {
      const [fx, fz] = [Math.cos(at), Math.sin(at)]
      if (put(turn, spot(TOWER[0] + fx * r, TOWER[1] + fz * r, fx, fz), side)) return
    }
  }

  const say = (show: Show, text: string) => {
    said = { by: show.members[0], text }
  }

  /** What each of them is doing just now, and what they do when somebody walks up. */
  const play = (show: Show, around: Around, time: number) => {
    const bill = BILLS[show.turn]
    const away = around.playerOn ? Math.hypot(show.spot.x - around.px, show.spot.z - around.pz) : 99
    if (away < bill.alert && !show.alerted) {
      show.alerted = true
      show.since = time
      show.told = 0
      if (show.turn === 'bunk') say(show, CUES.sir)
    } else if (away > bill.alert * 2.2) show.alerted = false
    const caught = show.alerted && time - show.since < bill.hold
    if (show.turn === 'bunk' && show.alerted && !caught && !show.told) {
      show.told = 1
      say(show, CUES.relief)
    }
    const beat = Math.floor((time + show.id * 3.7) / 6.5)
    const roll = hash(beat * 1.37 + show.id * 9.1)
    show.members.forEach((member, k) => {
      const mine = hash(beat * 2.3 + k * 5.1 + show.id)
      let [act, yaw, pitch] = [ACT.none as number, 0, 0]
      switch (show.turn) {
        case 'copy': act = k === 2 ? (mine < 0.5 ? ACT.watch : ACT.folded) : k === 1 && roll < 0.3 ? ACT.phone : ACT.read; break
        case 'lab': act = [ACT.read, ACT.chat, ACT.folded, ACT.watch][(k + beat) % 4]; break
        case 'xerox': act = k === 0 ? ACT.read : [ACT.phone, ACT.read, ACT.none, ACT.watch][(k + beat) % 4]; break
        case 'bunk': act = k < 2 ? (roll < 0.15 && k === beat % 2 ? ACT.laugh : ACT.cards) : ACT.phone; break
        case 'tea': act = mine < 0.5 ? ACT.sip : mine < 0.75 ? ACT.chat : ACT.laugh; break
        case 'cram': [act, pitch] = mine < 0.2 && k === beat % 4 ? [ACT.none, -0.5] : mine > 0.93 ? [ACT.facepalm, 0] : [ACT.read, 0]; break
        case 'after': act = k === beat % 3 ? ACT.chat : mine < 0.3 ? ACT.facepalm : mine < 0.5 ? ACT.laugh : ACT.folded; break
        case 'lazy': act = k === 1 ? ACT.asleep : k === 0 ? ACT.read : ACT.phone; break
        case 'messq': act = [ACT.none, ACT.phone, ACT.chat, ACT.folded, ACT.watch][(k * 2 + beat) % 5]; break
        case 'board': [act, pitch] = k === 2 ? [mine < 0.4 ? ACT.facepalm : mine < 0.7 ? ACT.laugh : ACT.phone, 0] : [mine < 0.35 ? ACT.point : mine < 0.45 ? ACT.cheer : ACT.none, 0.08]; break
        case 'song': act = k === 0 ? ACT.strum : mine < 0.35 ? ACT.clap : mine < 0.5 ? ACT.laugh : mine < 0.6 ? ACT.phone : ACT.none; break
        case 'match': act = roll > 0.82 ? (mine < 0.7 ? ACT.cheer : ACT.facepalm) : mine < 0.25 ? ACT.clap : mine < 0.4 ? ACT.phone : mine < 0.55 && k ? ACT.chat : ACT.none; break
        case 'call': act = ACT.call; break
        case 'steps': act = k === beat % 3 ? ACT.chat : mine < 0.3 ? ACT.laugh : mine < 0.6 ? ACT.phone : ACT.none; break
        case 'late': act = k === beat % 2 ? (mine < 0.6 ? ACT.chat : ACT.phone) : mine < 0.35 ? ACT.laugh : mine < 0.6 ? ACT.phone : ACT.none; break
      }
      if (caught && act !== ACT.asleep && act !== ACT.strum && act !== ACT.call) {
        // Somebody has walked up: stop, and look round at them. The one asleep stays asleep, and the song goes on.
        act = ACT.none
        yaw = clamp(wrap(facing(around.px - member.x, around.pz - member.z) - member.yaw), -1.2, 1.2)
        pitch = 0.06
      }
      member.rest = act
      member.gazeYaw += (yaw - member.gazeYaw) * 0.14
      member.gazePitch += (pitch - member.gazePitch) * 0.14
    })
  }

  return {
    update(delta: number, around: Around, kind: DayKind, time: number, wet: number, landed = false) {
      since += delta
      // Somebody just put down here has not seen the place without them, so whatever should be on has been on for a while.
      if (landed) [since, started] = [1, false]
      if (since >= 0.5) {
        since = 0
        if (!started) greet(around, kind, wet)
        // Everything that should be on is on by the first look round.
        for (let k = started ? 1 : 4; k--;) cast(around, kind, wet)
        started = true
      }
      for (const show of shows) play(show, around, time)
    },
    /** A line somebody has just come out with, once: for whoever draws the words. */
    cue() {
      const cue = said
      said = null
      return cue
    },
    /** What is on, and where, for tests. */
    on: () => shows.map(({ turn, spot: { x, z }, members }) => ({ turn, x, z, size: members.length })),
  }
}
