import { dice, FLAG, has, isBot, mark, MOST, type GameId, type Round, type Row } from './games-round'
import { along, clockTime, LAP, LAPS, PACE as FLAT_OUT, PRIX, ROUND_FLAGS } from './games-prix'
import { GARDEN, TOWER } from './places'
import type { Point } from './types'

/**
 * The rules of the seven games. No three.js and no DOM, so a script can play them.
 * `step` runs only on the referee's page; everything else can be worked out by anyone from the round itself.
 */

/** Someone as the referee sees them. */
export type Body = { x: number; z: number; yaw: number; speed: number; emote: number; emoteAt: number }
export type Eyes = (name: number) => Body | null
export type Room = { name: string; at: Point }

/** The spots on this map the games need. */
export type Land = {
  /** Classes to run between, all within reach of each other. */
  rooms: readonly Room[]
  /** Where the snack is bought, and where it has to go. */
  shop: Point
  feast: Point
  stage: Point
}

/** What the referee remembers between steps. Losing it, when someone else takes over, does no harm. */
export type Memory = { since: Map<number, number>; seen: Map<number, number>; troop: Troop | null }
export const blankMemory = (): Memory => ({ since: new Map(), seen: new Map(), troop: null })

export type Ref = { round: Round; land: Land; eyes: Eyes; now: number; delta: number; memory: Memory }

export type Standing = { name: number; note: string }
export type Card = { title: string; verdict: string; rows: Standing[] }

type Rules = {
  title: string
  /** One line for an invitation and for the board. */
  blurb: string
  where: string
  /** Seconds of play at the very most. */
  seconds: number
  /** What to do, said at the start: `it` is for whoever has the job, `tip` is what the line at the top has no room for. */
  brief: { it?: string; rest: string; tip?: string }
  bots: number
  /** It waits for whoever started it to say go, however long their friends take to turn up. The others go by the clock. */
  held?: true
  begin: (ref: Ref) => void
  /** Moves the game on. True once it is over. */
  step: (ref: Ref) => boolean
  /** Seconds after the start during which someone may still join, and what they missed. Without it, nobody can. */
  late?: { until: number; enter?: (round: Round, row: Row) => void }
  /** One claimed number from a player, already known to be theirs. */
  hear?: (round: Round, row: Row, value: number, now: number) => void
  card: (round: Round) => Omit<Card, 'title'>
}

/** Keeps the last answer: the same round asks the same thing many times a second. */
function latest<Given extends readonly unknown[], T>(work: (...given: Given) => T) {
  let kept: { given: Given; value: T } | null = null
  return (...given: Given) => {
    const old = kept?.given
    if (!kept || given.length !== old?.length || given.some((each, i) => each !== old[i])) kept = { given, value: work(...given) }
    return kept.value
  }
}
const away = (a: { x: number; z: number }, x: number, z: number) => Math.hypot(a.x - x, a.z - z)
const between = (a: Body, b: Body) => Math.hypot(a.x - b.x, a.z - b.z)
export const playing = (round: Round) => round.rows.filter(row => !has(row, FLAG.gone))
export const secondsIn = (round: Round, now: number) => Math.max(0, (now - round.at) / 1000)
const pick = <T,>(list: readonly T[], seed: number, n = 9) => list[Math.floor(dice(seed, n) * list.length)]
const tenths = (value: number) => `${(value / 10).toFixed(1)} s`
const many = (count: number, one: string, more = `${one}s`) => `${count} ${count === 1 ? one : more}`
const byMost = (rows: Row[], of: (row: Row) => number) => [...rows].sort((p, q) => of(q) - of(p))

/** How near counts as a touch. Others are seen a fifth of a second late, so it is an arm and a half. */
export const TOUCH = 2.3
/** After being let go you can't be caught again for this long, in seconds. */
const GRACE = 2.4

// ---- lock and key

export const RING = 39.4
/** If everyone is locked sooner than this, the lock changes hands and it goes on. */
const EARLY = 55
/** `row.a` holds both: catches in the high half, keys in the low half. */
const catchesOf = (row: Row) => row.a >> 4
const keysOf = (row: Row) => row.a & 15
const tally = (row: Row, what: 'catch' | 'key') => {
  if (what === 'catch' && catchesOf(row) < 15) row.a += 16
  if (what === 'key' && keysOf(row) < 15) row.a++
}
const lock: Rules = {
  title: 'lock and key', where: 'the clock tower', seconds: 90, bots: 5,
  blurb: 'one catcher. a touch locks you, a friend unlocks you',
  brief: { it: 'you have the lock. touch everyone', rest: 'run. touch a locked friend to free them' },
  late: { until: 60 },
  begin({ round }) {
    const people = playing(round)
    const catchers = people.length > 6 ? 2 : 1
    const first = Math.floor(dice(round.seed, 1) * people.length)
    for (let i = 0; i < catchers; i++) mark(people[(first + i * 3) % people.length], FLAG.it)
  },
  step({ round, eyes, now, delta, memory: { since } }) {
    const people = playing(round)
    if (people.length < 2) return true
    const pair = people.length === 2
    if (!people.some(row => has(row, FLAG.it))) {
      mark(people[0], FLAG.it)
      mark(people[0], FLAG.done, false)
    }
    if (pair) {
      // Everyone else has gone home: no keys, and only one lock.
      for (const row of people) mark(row, FLAG.done, false)
      if (people.every(row => has(row, FLAG.it))) mark(people[1], FLAG.it, false)
    }
    const free = (row: Row) => !has(row, FLAG.it) && !has(row, FLAG.done)
    for (const row of people) if (free(row)) row.b += delta * 10
    for (const row of people) {
      const body = eyes(row.name)
      if (!body) continue
      for (const other of people) {
        if (other === row || has(other, FLAG.it)) continue
        const target = eyes(other.name)
        if (!target || between(body, target) > TOUCH) continue
        const settled = now - (since.get(other.name) ?? -Infinity) > GRACE * 1000
        if (has(row, FLAG.it) && free(other) && settled) {
          tally(row, 'catch')
          since.set(other.name, now)
          if (!pair) {
            mark(other, FLAG.done)
            continue
          }
          // With two there is nobody to bring a key, so the lock changes hands instead.
          mark(row, FLAG.it, false)
          mark(other, FLAG.it)
          since.set(row.name, now)
          return false
        }
        if (free(row) && has(other, FLAG.done) && now - (since.get(other.name) ?? 0) > 900) {
          mark(other, FLAG.done, false)
          since.set(other.name, now)
          tally(row, 'key')
        }
      }
    }
    if (pair || people.some(free)) return false
    if (secondsIn(round, now) > EARLY) return true
    // Whoever was locked last has the lock now.
    const last = people.filter(row => has(row, FLAG.done)).sort((p, q) => (since.get(q.name) ?? 0) - (since.get(p.name) ?? 0))
    const catchers = people.filter(row => has(row, FLAG.it))
    catchers.forEach((row, i) => {
      if (!last[i]) return
      mark(row, FLAG.it, false)
      mark(last[i], FLAG.it)
    })
    for (const row of people) {
      mark(row, FLAG.done, false)
      since.set(row.name, now)
    }
    round.b++
    return false
  },
  card(round) {
    const people = playing(round)
    const catchers = people.filter(row => has(row, FLAG.it))
    const runners = people.filter(row => !has(row, FLAG.it))
    const all = runners.length > 0 && runners.every(row => has(row, FLAG.done))
    const keys = people.reduce((sum, row) => sum + keysOf(row), 0)
    if (people.length === 2) {
      return {
        verdict: pick(['the lock changed hands. so did the excuses', 'two people, one lock, no key. this is called a project team', 'nobody won. both of you should drink water'], round.seed),
        rows: byMost(people, row => row.b).map(row => ({ name: row.name, note: `free for ${tenths(row.b)}` })),
      }
    }
    return {
      verdict: all
        ? pick(['everybody locked. the watchman is asking for this method in writing', 'all locked. somebody had the key the whole time and did not mention it', 'full attendance, finally'], round.seed)
        : keys > 6 ? 'time. more keys were used than doors exist'
          : pick(['time. the runners get away with it, as runners do', 'time. the catcher will say the shoes were wrong', 'time. the tower saw everything and will testify for nobody'], round.seed),
      rows: [
        ...byMost(catchers, catchesOf).map(row => ({ name: row.name, note: `the lock · ${many(catchesOf(row), 'catch', 'catches')}` })),
        ...byMost(runners, row => row.b).map(row => ({
          name: row.name, note: `free for ${tenths(row.b)}${catchesOf(row) ? ` · ${many(catchesOf(row), 'catch', 'catches')}` : ''}${keysOf(row) ? ` · ${many(keysOf(row), 'key')}` : ''}`,
        })),
      ],
    }
  },
}

// ---- hide and seek

export const YARD = 25
export const HIDING = 15
export const PROPS = ['bin', 'hedge', 'stone ball'] as const
const DECOYS = 11
/** How far a finger can point and still be believed. */
export const ACCUSE = 3.4
/** Two gestures the rules look for, by their place in the list everyone shares. */
export const [SIT, POINT] = [2, 4]

/** Open ground in each quarter of the garden, as distances and angles from the fountain: beside the inner benches, under the pergola, and the lawn beyond. The paths, hedges and pillars run between. */
const BEDS = [
  { from: 9.6, to: 10.6, turn: 0.42, wide: 0.14 }, { from: 14.9, to: 16.2, turn: 0.24, wide: 1.09 }, { from: 20.4, to: 23.6, turn: 0.26, wide: 1.05 },
  { from: 9.6, to: 10.6, turn: 1.01, wide: 0.14 }, { from: 14.9, to: 16.2, turn: 0.24, wide: 1.09 }, { from: 20.4, to: 23.6, turn: 0.26, wide: 1.05 },
] as const
const APART = 3.6
/** Things standing about that are only things, and where a bot would stand among them. The same on every page. */
export const clutter = latest((seed: number, count: number) => {
  const things: { x: number; z: number; kind: number }[] = []
  const first = Math.floor(dice(seed, 70) * PROPS.length)
  for (let i = 0; i < count; i++) {
    let best = { x: GARDEN[0], z: GARDEN[1], kind: (first + i) % PROPS.length }
    let room = -1
    // A few goes at finding somewhere of its own.
    for (let go = 0; go < 8 && room < APART; go++) {
      const { from, to, turn, wide } = BEDS[(i + go) % BEDS.length]
      const roll = 100 + i * 24 + go * 3
      const r = from + dice(seed, roll) * (to - from)
      const angle = Math.floor(dice(seed, roll + 1) * 4) * (Math.PI / 2) + turn + dice(seed, roll + 2) * wide
      const [x, z] = [GARDEN[0] + Math.cos(angle) * r, GARDEN[1] + Math.sin(angle) * r]
      const nearest = things.reduce((least, each) => Math.min(least, Math.hypot(each.x - x, each.z - z)), Infinity)
      if (nearest <= room) continue
      room = nearest
      best = { ...best, x, z }
    }
    things.push(best)
  }
  return things
})
/** Bots take the last of the places. */
export const nookOf = (round: Round, index: number) => clutter(round.seed, DECOYS + round.rows.length)[DECOYS + index]
export const decoys = (round: Round) => clutter(round.seed, DECOYS + round.rows.length).slice(0, DECOYS)

const disguiseFor = (round: Round, row: Row) => Math.floor(dice(round.seed, 20 + (row.name % 97)) * PROPS.length)

const hide: Rules = {
  title: 'hide and seek', where: 'the fountain garden', seconds: 90, bots: 4,
  blurb: 'fifteen seconds to become a bin',
  brief: { it: 'count to fifteen. no looking', rest: 'find a spot and be a thing. hold still', tip: 'a bin, a hedge or a ball. moving gives you away' },
  late: {
    until: 60,
    // Too late to hide, so help look.
    enter(round, row) {
      if (round.a) mark(row, FLAG.it)
      else row.a = disguiseFor(round, row)
    },
  },
  begin({ round }) {
    const people = playing(round)
    const count = people.length > 5 ? 2 : 1
    // Alone, you take turns: seek one round, hide the next.
    const human = people.findIndex(row => !isBot(row.name))
    const first = people.some(row => isBot(row.name)) ? (round.seed % 2 ? human : (human + 1) % people.length) : Math.floor(dice(round.seed, 1) * people.length)
    for (let i = 0; i < count; i++) mark(people[(first + i * 3) % people.length], FLAG.it)
    for (const row of people) if (!has(row, FLAG.it)) row.a = disguiseFor(round, row)
  },
  hear(_, row, value) {
    if (!has(row, FLAG.it) && value < PROPS.length) row.a = value
  },
  step({ round, eyes, now, delta, memory: { seen } }) {
    const people = playing(round)
    round.a = secondsIn(round, now) < HIDING ? 0 : 1
    const hiders = people.filter(row => !has(row, FLAG.it))
    for (const row of hiders) {
      const body = eyes(row.name)
      mark(row, FLAG.prop, !has(row, FLAG.done) && !!body && body.emote === SIT && body.speed < 0.4)
      if (!has(row, FLAG.done)) row.b += delta * 10
    }
    const seekers = people.filter(row => has(row, FLAG.it))
    for (const seeker of seekers) {
      const body = eyes(seeker.name)
      if (!body) continue
      const pointed = body.emote === POINT && seen.get(seeker.name) !== body.emoteAt
      if (body.emote === POINT) seen.set(seeker.name, body.emoteAt)
      if (!round.a) continue
      let best = Infinity
      let found: Row | null = null
      for (const row of hiders) {
        const target = eyes(row.name)
        if (!target || has(row, FLAG.done)) continue
        const gap = between(body, target)
        // A thing has to be pointed at. Someone running about is simply caught.
        const reach = has(row, FLAG.prop) ? (pointed ? ACCUSE : 0) : TOUCH
        if (gap <= reach && gap < best) [best, found] = [gap, row]
      }
      if (!found) continue
      mark(found, FLAG.done)
      mark(found, FLAG.prop, false)
      seeker.a++
    }
    return people.length < 2 || !seekers.length || hiders.every(row => has(row, FLAG.done))
  },
  card(round) {
    const people = playing(round)
    const hiders = people.filter(row => !has(row, FLAG.it))
    const left = hiders.filter(row => !has(row, FLAG.done))
    return {
      verdict: !left.length
        ? pick(['everyone found. one of them had been saying hello', 'all found. the hedge in the corner was a real hedge. it is shaken', 'nobody left hiding. the bins have asked for their dignity back'], round.seed)
        : left.length === 1 ? `one still hidden, as a ${PROPS[left[0].a] ?? 'bin'}. the housekeeping staff have been told`
          : pick(['time. they are still out there, being furniture', 'time. several people are now better at being bins than at anything on their resume'], round.seed),
      rows: [
        ...people.filter(row => has(row, FLAG.it)).map(row => ({ name: row.name, note: `the seeker · ${row.a} found` })),
        ...byMost(hiders, row => row.b).map(row => ({ name: row.name, note: `${PROPS[row.a] ?? 'bin'} · ${has(row, FLAG.done) ? tenths(row.b) : 'never found'}` })),
      ],
    }
  },
}

// ---- the two races

/** From inside the gate barrier, along the main road, and round to the tower. The last one is the finish. */
export const COURSE: readonly Point[] = [[640, 51], [560, 46], [480, 41], [390, 37], [300, 31], [203, 24], [110, 36], [36, 37], [2, -9]]
export const START: Point = [690, 71]
/** Passing this close to a pair of flags counts. */
export const FLAGS = 12
/** Nobody waits longer than this for the last one home. */
const STRAGGLERS = 20
const TOP = 13.6
const lengthOf = (course: readonly Point[], start: Point) => course.reduce((sum, [x, z], i) => sum + Math.hypot(x - (course[i - 1] ?? start)[0], z - (course[i - 1] ?? start)[1]), 0)
/** Quicker than this is not cycling. */
export const FASTEST = Math.floor((lengthOf(COURSE, START) / TOP) * 100 * 0.93)

type Course = { flags: readonly Point[]; fastest: number; /** Where the last pair is a line painted on the road, whether somebody is over it. */ over?: (x: number, z: number) => boolean }
/** Whether somebody who has passed this many flags is passing the next pair now. */
export function passing({ flags, fastest, over }: Course, passed: number, { x, z }: { x: number; z: number }, seconds: number) {
  const next = flags[passed]
  if (!next || away({ x, z }, ...next) > FLAGS) return false
  return passed < flags.length - 1 || (seconds * 100 >= fastest && (over?.(x, z) ?? true))
}
/** One more pair, or the last. `row.a` is the flags passed, `row.b` the time, and `round.c` the winner's. */
const passed = (round: Round, row: Row, flags: number, course: Course, seconds: number) => {
  row.a = flags
  if (flags < course.flags.length) return
  row.b = seconds * 100
  mark(row, FLAG.done)
  if (round.c) return
  round.c = seconds * 10
  mark(row, FLAG.won)
}
/** Flags in order, and the first one through the last pair wins. */
const betweenFlags = (course: Course) => ({
  step({ round, eyes, now }: Ref) {
    const people = playing(round)
    const seconds = secondsIn(round, now)
    for (const row of people) {
      const body = eyes(row.name)
      if (body && !has(row, FLAG.done) && passing(course, row.a, body, seconds)) passed(round, row, row.a + 1, course, seconds)
    }
    return !people.length || people.every(row => has(row, FLAG.done)) || (round.c > 0 && seconds > round.c / 10 + STRAGGLERS)
  },
  /** Somebody passed a pair while the referee was away or being replaced. Believed, unless nobody could have got there yet. */
  hear(round: Round, row: Row, value: number, now: number) {
    const seconds = secondsIn(round, now)
    if (has(row, FLAG.done) || value <= row.a || value > course.flags.length || seconds * 100 < (course.fastest * value) / course.flags.length) return
    passed(round, row, value, course, seconds)
  },
})
/** The order they are in at the end: by time, then by flags. */
export const homeFirst = (round: Round) => playing(round).sort((p, q) => (has(p, FLAG.done) ? p.b : 1e6 - p.a) - (has(q, FLAG.done) ? q.b : 1e6 - q.a))

const GATE_TO_TOWER: Course = { flags: COURSE, fastest: FASTEST }
const race: Rules = {
  title: 'gate to tower', where: 'the main gate', seconds: 120, bots: 3,
  blurb: 'a cycle race, with the brakes the college provides',
  brief: { rest: 'between the flags, all the way to the tower', tip: 'miss one and you go back for it' },
  begin() {},
  ...betweenFlags(GATE_TO_TOWER),
  card(round) {
    const order = homeFirst(round)
    const [one, two] = order
    const close = two && has(two, FLAG.done) && two.b - one.b < 80
    return {
      verdict: !has(one, FLAG.done) ? 'nobody finished. the cycles were returned separately'
        : close ? 'decided by a front wheel. the losing wheel has filed an appeal'
          : pick(['still late for class, but impressively', 'the security desk would like a word, and also your autograph', 'faster than the college bus, which was not racing'], round.seed),
      rows: order.map(row => ({ name: row.name, note: has(row, FLAG.done) ? `${(row.b / 100).toFixed(2)} s` : `${many(row.a, 'flag')}, then scenery` })),
    }
  },
}

/** Quicker than this is not two laps, even with every corner cut as close as the flags allow. */
export const QUICKEST = Math.floor((lengthOf(PRIX, PRIX[PRIX.length - 1]) / FLAT_OUT.tow) * 100 * 0.85)
/** Won at the line itself: twelve metres short of it is nobody's idea of a photo finish. */
const TWO_LAPS: Course = { flags: PRIX, fastest: QUICKEST, over: (x, z) => along(x, z) < LAP / 2 }
const prix: Rules = {
  title: 'clock tower prix', where: 'the main road, below the clock tower', seconds: 200, bots: 5, held: true,
  blurb: 'scooters, two laps. last one home buys the chai',
  brief: { rest: 'two laps round the clock tower', tip: 'follow the arrows, and red means slow. tuck in behind somebody to go faster' },
  begin() {},
  ...betweenFlags(TWO_LAPS),
  card(round) {
    const order = homeFirst(round)
    const [one, two] = order
    const close = two && has(two, FLAG.done) && two.b - one.b < 60
    const lapsOf = (row: Row) => Math.min(LAPS, 1 + Math.floor(row.a / ROUND_FLAGS.length))
    return {
      verdict: !has(one, FLAG.done) ? 'nobody finished. the tower has gone round more times than you have'
        : close ? 'decided by a front mudguard. the tower clock has been asked for a replay'
          : pick(['two laps of a clock, and still nobody is on time', 'the watchman counted every lap. nobody had asked', 'a clean race. the parking committee would like to know how'], round.seed),
      rows: order.map((row, i) => ({
        name: row.name, note: `${has(row, FLAG.done) ? clockTime(row.b) : `still on lap ${lapsOf(row)}`}${i && i === order.length - 1 ? ' · buys the chai' : ''}`,
      })),
    }
  },
}

// ---- attendance panic

export const LEGS = 6
/** Metres a second as the crow flies, for people who have to go round the buildings. */
const PACE = 4.4
const REST = 2.6
export const DOORWAY = 8

/** The rooms in order: each a fair run from the last, and never the same one twice running. */
export const timetable = latest((seed: number, land: Land) => {
  const order: number[] = []
  let from: Point = TOWER
  for (let leg = 0; leg < LEGS; leg++) {
    const fits = land.rooms.map((room, i) => ({ i, far: Math.hypot(room.at[0] - from[0], room.at[1] - from[1]) }))
      .filter(({ i, far }) => far > 45 && far < 140 && i !== order[leg - 1] && i !== order[leg - 2])
    const list = fits.length ? fits : land.rooms.map((_, i) => ({ i, far: 100 })).filter(({ i }) => i !== order[leg - 1])
    const { i } = list[Math.floor(dice(seed, 100 + leg) * list.length)]
    order.push(i)
    from = land.rooms[i].at
  }
  return order
})
/** Seconds this class allows for getting there. */
export const legLimit = (round: Round, land: Land) => {
  const order = timetable(round.seed, land)
  const to = land.rooms[order[round.a]]?.at ?? TOWER
  const from = round.a ? land.rooms[order[round.a - 1]].at : TOWER
  return Math.min(38, 8 + Math.hypot(to[0] - from[0], to[1] - from[1]) / PACE)
}
/** `round.b` is 1 while the register is being read out, and `round.c` is when this leg began, in tenths of a second. */
export const legLeft = (round: Round, land: Land, now: number) => Math.max(0, legLimit(round, land) - (secondsIn(round, now) - round.c / 10))

const panic: Rules = {
  title: 'attendance panic', where: 'the clock tower', seconds: 125, bots: 4,
  blurb: 'the class has moved. last one there is absent',
  brief: { rest: 'the class has moved. do not be last', tip: 'the arrow knows the way, for once' },
  late: {
    until: 80,
    enter(round, row) {
      // Half of what they missed is condoned, as is the custom. This class they are let off.
      row.a = Math.ceil(round.a / 2)
      mark(row, FLAG.done)
    },
  },
  begin({ round }) {
    Object.assign(round, { a: 0, b: 0, c: 0 })
  },
  step({ round, land, eyes, now }) {
    const people = playing(round)
    const time = secondsIn(round, now)
    const since = time - round.c / 10
    if (round.b) {
      if (since < REST) return false
      if (round.a >= LEGS - 1) return true
      Object.assign(round, { a: round.a + 1, b: 0, c: time * 10 })
      for (const row of people) mark(row, FLAG.done, false)
      return false
    }
    const room = land.rooms[timetable(round.seed, land)[round.a]]
    for (const row of people) {
      if (has(row, FLAG.done)) continue
      const body = eyes(row.name)
      if (!body || away(body, ...room.at) > DOORWAY) continue
      mark(row, FLAG.done)
      row.b += since * 10
    }
    const late = people.filter(row => !has(row, FLAG.done))
    const called = people.length > 1 ? late.length <= 1 : !late.length
    if (!called && since < legLimit(round, land)) return !people.length
    for (const row of late) {
      row.a++
      row.b += since * 10
    }
    Object.assign(round, { b: 1, c: time * 10 })
    return false
  },
  card(round) {
    const held = Math.min(LEGS, round.a + 1)
    const percent = (row: Row) => Math.round(((held - Math.min(held, row.a)) / held) * 100)
    const order = [...playing(round)].sort((p, q) => p.a - q.a || p.b - q.b)
    const last = order[order.length - 1]
    return {
      verdict: last && percent(last) < 75
        ? pick(['someone is short of attendance. a letter has been sent home, by post, so there is time', 'condonation forms are at the office. the office has also moved'], round.seed)
        : pick(['everybody eligible. the register suspects a proxy', 'all present enough. the lecture itself was on the slides'], round.seed),
      rows: order.map(row => ({ name: row.name, note: `${percent(row)}%${row.a ? ` · absent ${row.a === 1 ? 'once' : row.a === 2 ? 'twice' : `${row.a} times`}` : ''}` })),
    }
  },
}

// ---- the dance off

export const STEPS = ['sway', 'clap', 'spin'] as const
/** Beats a minute when nothing is playing. A song on the jukebox can set its own. */
const TEMPO = 104
const BEATS = 104
const LEAD = 6
export type Beat = { beat: number; step: number }

/** Twelve phrases, each starting on the step the last one ended with, and each a little fuller. */
export function routine(seed: number) {
  const beats: Beat[] = []
  let last = Math.floor(dice(seed, 200) * STEPS.length)
  for (let phrase = 0; phrase < 12; phrase++) {
    const full = phrase < 2 ? [0, 2, 4, 6] : phrase < 5 ? [0, 2, 3, 4, 6] : phrase < 9 ? [0, 1, 2, 4, 5, 6] : [0, 1, 2, 3, 4, 5, 6]
    full.forEach((offset, i) => {
      const step = i ? Math.floor(dice(seed, 210 + phrase * 10 + i) * STEPS.length) : last
      beats.push({ beat: LEAD + phrase * 8 + offset, step })
      last = step
    })
  }
  return beats
}
export const routineOf = latest(routine)
/** `round.a` is the tempo everyone dances to, so a different song on one page changes nothing. */
export const tempoOf = (round: Round) => (round.a >= 80 && round.a <= 140 ? round.a : TEMPO)
export const beatAt = (round: Round, now: number) => (secondsIn(round, now) * tempoOf(round)) / 60
/** Seconds off the beat: how good a step was. */
export const TIMING = [{ within: 0.085, points: 3, word: 'on it' }, { within: 0.17, points: 2, word: 'good' }, { within: 0.26, points: 1, word: 'roughly' }] as const
const danceable = (round: Round, now: number) => routineOf(round.seed).filter(({ beat }) => beat <= beatAt(round, now) + 1).length * 3

const dance: Rules = {
  title: 'dance off', where: 'the open-air theatre', seconds: 80, bots: 3,
  blurb: 'three buttons, one song, no dignity',
  brief: { rest: 'press each step as it reaches the line' },
  late: { until: 30 },
  begin({ round }) {
    round.a = tempoOf(round)
  },
  hear(round, row, value, now) {
    // Never more than the song has given out so far.
    if (value > row.b && value <= danceable(round, now)) row.b = value
  },
  step({ round, now }) {
    return !playing(round).length || beatAt(round, now) > BEATS + 2
  },
  card(round) {
    const total = routineOf(round.seed).length * 3
    const order = byMost(playing(round), row => row.b)
    const share = (order[0]?.b ?? 0) / total
    return {
      verdict: share > 0.85 ? 'the culturals team has gone quiet and is taking notes'
        : share > 0.5 ? pick(['good. your relatives will ask for this at every wedding', 'the back row stood up. some were leaving, but some were not'], round.seed)
          : pick(['the stage has seen worse. it was a robot, and it was on fire', 'confident, which is most of it', 'the song was also having a hard time'], round.seed),
      rows: order.map(row => ({ name: row.name, note: `${Math.min(100, Math.round((row.b / total) * 100))} out of 100` })),
    }
  },
}

// ---- monkey business

export const BITES = 6
export const TABLE = 9
/** Seconds before anyone may take the snack off whoever just got it. */
const HOLD = 5
const NOBODY = 255
/** The snack slows you down: it is balanced, not held. */
export const CARRY = 0.64
type Monkey = { homeX: number; homeZ: number; x: number; z: number; yaw: number; full: number; hop: number; awake: boolean }

/** The monkeys along the way. Every page runs its own, from the same homes, after the same snack. */
export class Troop {
  readonly monkeys: Monkey[]
  constructor(land: Land, seed: number, count = 7) {
    const [[ax, az], [bx, bz]] = [land.shop, land.feast]
    const length = Math.hypot(bx - ax, bz - az) || 1
    this.monkeys = Array.from({ length: count }, (_, i) => {
      const t = (i + 0.9) / (count + 0.5)
      const side = (dice(seed, 300 + i) - 0.5) * 34
      const [homeX, homeZ] = [ax + (bx - ax) * t - ((bz - az) / length) * side, az + (bz - az) * t + ((bx - ax) / length) * side]
      return { homeX, homeZ, x: homeX, z: homeZ, yaw: dice(seed, 320 + i) * 6.28, full: 0, hop: 0, awake: false }
    })
  }
  /** One has had a bite. The rest let you finish being upset. */
  fed(thief: Monkey) {
    for (const one of this.monkeys) one.full = Math.max(one.full, one === thief ? 12 : 4)
  }

  /** Moves them all on. Returns the one that reached the snack, or null. */
  step(delta: number, target: { x: number; z: number } | null, blocked?: (x: number, z: number) => boolean): Monkey | null {
    let thief: Monkey | null = null
    for (const one of this.monkeys) {
      one.full = Math.max(0, one.full - delta)
      const home = Math.hypot(one.homeX - one.x, one.homeZ - one.z)
      const near = target ? away(target, one.x, one.z) : Infinity
      one.awake = !!target && !one.full && home < 42 && near < (one.awake ? 30 : 17)
      const [tx, tz] = one.awake && target ? [target.x, target.z] : [one.homeX, one.homeZ]
      const gap = Math.hypot(tx - one.x, tz - one.z)
      if (gap < 0.5 && !one.awake) {
        one.hop = 0
        continue
      }
      const step = Math.min(gap, (one.awake ? 7.1 : one.full ? 9 : 4) * delta)
      const [nx, nz] = [one.x + ((tx - one.x) / gap) * step, one.z + ((tz - one.z) / gap) * step]
      // Monkeys go over things. Only a building stops one, and then only until it finds the drainpipe.
      if (!blocked?.(nx, nz) || home > 30) [one.x, one.z] = [nx, nz]
      one.yaw = Math.atan2(-(tx - one.x), -(tz - one.z))
      one.hop += step
      if (one.awake && gap < 1.1) thief ??= one
    }
    return thief
  }
}

/** `round.a` is the row carrying the snack, `round.b` the bites left, `round.c` when it last changed hands, in tenths. */
export const carrierOf = (round: Round): Row | null => (round.game === 'monkey' && round.a !== NOBODY ? round.rows[round.a] ?? null : null)

const monkey: Rules = {
  title: 'monkey business', where: 'snow cube', seconds: 90, bots: 2,
  blurb: 'one snack, across campus, past everyone who wants it',
  brief: { rest: 'get the snack to the open-air theatre', tip: 'a touch takes it. monkeys only take bites' },
  late: { until: 55 },
  begin({ round }) {
    round.a = Math.max(0, round.rows.findIndex(row => !has(row, FLAG.gone) && !isBot(row.name)))
    round.b = BITES
    round.c = 0
  },
  step({ round, land, eyes, now, delta, memory }) {
    const people = playing(round)
    if (!people.length) return true
    const time = secondsIn(round, now)
    let carrier = carrierOf(round)
    if (!carrier || has(carrier, FLAG.gone) || !eyes(carrier.name)) {
      const next = people.find(row => eyes(row.name))
      if (!next) return true
      carrier = next
      round.a = round.rows.indexOf(next)
      round.c = time * 10
    }
    const body = eyes(carrier.name)
    if (!body) return false
    carrier.b += delta * 10
    memory.troop ??= new Troop(land, round.seed)
    const thief = memory.troop.step(delta, body)
    if (thief && round.b) {
      round.b--
      memory.troop.fed(thief)
    }
    if (!round.b) return true
    if (away(body, ...land.feast) < TABLE) {
      mark(carrier, FLAG.won)
      return true
    }
    if (time - round.c / 10 < HOLD) return false
    for (const row of people) {
      const other = row === carrier ? null : eyes(row.name)
      if (!other || between(body, other) > TOUCH) continue
      row.a++
      round.a = round.rows.indexOf(row)
      round.c = time * 10
      break
    }
    return false
  },
  card(round) {
    const people = playing(round)
    const winner = people.find(row => has(row, FLAG.won))
    return {
      verdict: !round.b ? pick(['the monkeys finished it. they have rated it two stars', 'nothing left but the cone paper. the monkeys kept that too'], round.seed)
        : !winner ? 'time. it melted, which is nobody winning, evenly'
          : round.b === BITES ? 'delivered whole. nobody will ever believe this happened'
            : `delivered, ${round.b === 1 ? 'one bite of it' : `${round.b} bites out of ${BITES}`}. the rest is wildlife now`,
      rows: byMost(people, row => (has(row, FLAG.won) ? 1e6 : 0) + row.b).map(row => ({
        name: row.name, note: `${has(row, FLAG.won) ? 'delivered it · ' : ''}held it ${tenths(row.b)}${row.a ? ` · took it ${row.a === 1 ? 'once' : row.a === 2 ? 'twice' : `${row.a} times`}` : ''}`,
      })),
    }
  },
}

export const RULES: Record<GameId, Rules> = { lock, hide, race, panic, dance, monkey, prix }

export const COURSES: Partial<Record<GameId, Course>> = { race: GATE_TO_TOWER, prix: TWO_LAPS }

/** Whether these are numbers the game itself could have written. Rounds come from other people's pages. */
export const sane = ({ game, a, b }: Round) => (game === 'panic' ? a < LEGS : game !== 'monkey' || b <= BITES)

/** Whether it is waiting for somebody to say go. */
export const onHold = ({ game, phase }: Round) => phase === 'gather' && RULES[game].held === true

/** Whether someone could still get in. A round with one name in it, once begun, is somebody alone with bots. */
export function joinable(round: Round, now: number) {
  if (round.phase === 'gather') return playing(round).length < MOST
  const people = playing(round)
  if (people.length < 2 || people.length >= MOST || people.some(row => isBot(row.name))) return false
  return round.phase === 'ready' || (round.phase === 'play' && secondsIn(round, now) < (RULES[round.game].late?.until ?? 0))
}

/** What everyone reads at the end. */
export function cardOf(round: Round): Card {
  const { title, card } = RULES[round.game]
  const told = card(round)
  const deserted = (round.game === 'lock' || round.game === 'hide') && playing(round).length === 1
  return { title, ...told, verdict: deserted ? 'everyone else went home. you win, technically' : told.verdict }
}
