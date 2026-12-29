import { random } from './geo'
import { AVENUE_TURN } from './landmark-terrace'
import { GARDEN, TOWER } from './places'
import type { Point } from './types'

/*
 * What happens on campus and when, worked out from the clock alone, so everybody sees the same thing at the same moment.
 * Days and hours are always Chennai's, whatever the visitor's own clock says. No three.js in here.
 */

export const SECOND = 1000
export const MINUTE = 60 * SECOND
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR
/** India keeps one time all year. */
const CHENNAI = 5.5 * HOUR

/** Whole days since 1 January 1970, as counted in Chennai. */
export const dayOf = (ms: number) => Math.floor((ms + CHENNAI) / DAY)
/** The moment a Chennai day begins, or an hour into it. */
export const momentOf = (day: number, hour = 0) => day * DAY - CHENNAI + hour * HOUR
export const dayFrom = (year: number, month: number, date: number) => Date.UTC(year, month - 1, date) / DAY
export function dateOf(day: number) {
  const date = new Date(day * DAY)
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, date: date.getUTCDate(), weekday: date.getUTCDay() }
}
/** 0 to 24. */
export const hourOf = (ms: number) => (ms - momentOf(dayOf(ms))) / HOUR

export type EventKind = 'lanterns' | 'mob' | 'kites' | 'peacock' | 'holi' | 'fest' | 'power' | 'midnight' | 'lights'
export type Happening = {
  /** The same for everyone, and never used twice. */
  id: string
  kind: EventKind
  from: number
  to: number
  /** For anything left to chance: the same for everyone. */
  seed: number
  at: Point
  /** With its preposition: 'by the clock tower'. */
  where: string
}

/** Open ground, checked against the map: no trees, no walls, room to stand back. */
export const LAWN: Point = [-136, 140]
export const KITES: Point = [108, 116]
export const FEST: Point = [202, 77]
/** On the paved ring at the foot of the tower steps, to the right of the avenue as you arrive. */
const RING_TURN = AVENUE_TURN - 0.32
export const RING: Point = [TOWER[0] + 36.3 * Math.cos(RING_TURN), TOWER[1] + 36.3 * Math.sin(RING_TURN)]

export const PERCHES: { at: Point; where: string }[] = [
  { at: [-120, 152], where: 'on the big lawn' },
  { at: [112, 132], where: 'on the theatre lawn' },
  { at: [GARDEN[0] - 40, GARDEN[1] + 16], where: 'on the lawn by the garden' },
]

type Words = { name: string; ten?: string; one?: string; start: string; already: string }
/** What gets said, and when. A surprise has hints instead of a time. */
export const WORDS: Record<EventKind, (event: Happening) => Words> = {
  lanterns: () => ({
    name: 'lantern release', ten: 'lanterns by the clock tower in ten minutes.', one: 'lanterns in one minute. somebody has the matches. probably.',
    start: 'lanterns, by the clock tower. light one and let it go.', already: 'lanterns are going up by the clock tower.',
  }),
  mob: ({ where }) => ({
    name: 'flash mob', ten: `something is being planned ${where}. act surprised.`, one: `everyone ${where} is standing very casually.`,
    start: `flash mob ${where}. nobody knows them.`, already: `there is a flash mob ${where}.`,
  }),
  kites: () => ({
    name: 'kite hour', ten: 'kite hour in ten minutes, on the theatre lawn.', one: 'kite hour in a minute. the wind has been asked.',
    start: 'kite hour on the theatre lawn. there are spare strings.', already: 'kites are up over the theatre lawn.',
  }),
  peacock: ({ where }) => ({
    name: 'peacock', start: `a loud mee-aow, somewhere ${where}. not a cat.`, already: `there may be a peacock ${where}.`,
  }),
  holi: () => ({
    name: 'colours', ten: 'colours on the big lawn in ten minutes. old clothes are wise.', one: 'colours in one minute. last chance to stay clean.',
    start: 'colours on the big lawn. it all washes off.', already: 'there are colours on the big lawn. it all washes off.',
  }),
  fest: () => ({
    name: 'mini fest', ten: 'mini fest on the sand by the main road in ten minutes.', one: 'mini fest in one minute. the queue for the queue has formed.',
    start: 'the mini fest is open. there is a queue for everything.', already: 'the mini fest is on, on the sand by the main road.',
  }),
  power: () => ({
    name: 'power cut', ten: 'the tube lights just flickered. probably nothing.', one: 'the fan is slowing down. charge your phone.',
    start: 'power cut.', already: 'power cut. give it a minute.',
  }),
  midnight: ({ from }) => ({
    name: 'new year', ten: `ten minutes left of ${dateOf(dayOf(from)).year - 1}. the clock tower is the place.`, one: 'one minute. find someone to stand next to.',
    start: `happy new year. it is ${dateOf(dayOf(from)).year}.`, already: 'happy new year. the lanterns are still going up.',
  }),
  lights: () => ({
    name: 'deepavali lights', ten: 'slow lights over the trees in ten minutes. best from the clock tower.', one: 'lights in one minute. no bangs, the dogs have asked.',
    start: 'look up, past the clock tower.', already: 'there are lights over the trees, past the clock tower.',
  }),
}
/** These are only hinted at, and the board does not give them a time. */
export const SURPRISES: ReadonlySet<EventKind> = new Set(['peacock', 'power', 'mob'])

export type FestivalId = 'pongal' | 'holi' | 'ganesh' | 'onam' | 'diwali' | 'christmas' | 'newyear'
export type Festival = { id: FestivalId; name: string; /** The day itself, and the days the decorations are up. */ day: number; from: number; to: number }

type Feast = { name: string; before: number; after: number; eve: string; day: string }
const FEASTS: Record<FestivalId, Feast> = {
  pongal: { name: 'pongal', before: 1, after: 2, eve: 'bhogi today, pongal tomorrow. out with the old.', day: 'happy pongal. may the pot boil over.' },
  holi: { name: 'holi', before: 0, after: 0, eve: '', day: 'happy holi. the big lawn, if you are not attached to that shirt.' },
  ganesh: { name: 'ganesh chaturthi', before: 0, after: 2, eve: '', day: 'happy ganesh chaturthi. there are flowers by the clock tower.' },
  // The flower carpet starts small on atham and gains a ring a day.
  onam: { name: 'onam', before: 9, after: 1, eve: 'onam is coming. the flower carpet gains a ring a day.', day: 'happy onam. mind the flowers.' },
  diwali: { name: 'deepavali', before: 1, after: 1, eve: 'deepavali tomorrow. the lamps are out already.', day: 'happy deepavali. lamps by the clock tower after dark.' },
  christmas: { name: 'christmas', before: 9, after: 5, eve: 'the christmas stars are up by the clock tower.', day: 'merry christmas. mind the star by the clock tower.' },
  newyear: { name: 'new year', before: 1, after: 0, eve: 'last day of the year. clock tower, midnight.', day: 'happy new year. nothing is due today.' },
}

/**
 * Looked up for Chennai on drikpanchang.com and prokerala.com, which agree on all of these but two.
 * Holi 2027 is 22 March for Chennai and 23 March in the central holiday list, so it runs for both.
 * Deepavali here is the Tamil day, a day before Lakshmi Puja in the north, and the lamps stay for that too.
 */
const DATES: [FestivalId, number, number, number, number?][] = [
  ['pongal', 2027, 1, 15], ['holi', 2027, 3, 22, 1], ['ganesh', 2027, 9, 4], ['onam', 2027, 9, 12], ['diwali', 2027, 10, 28],
  ['pongal', 2028, 1, 15], ['holi', 2028, 3, 11], ['ganesh', 2028, 8, 23], ['onam', 2028, 9, 1], ['diwali', 2028, 10, 16],
  ['pongal', 2029, 1, 14], ['holi', 2029, 3, 1], ['onam', 2029, 8, 22], ['ganesh', 2029, 9, 11], ['diwali', 2029, 11, 4],
]

const feast = (id: FestivalId, day: number, extra = 0): Festival => {
  const { name, before, after } = FEASTS[id]
  return { id, name, day, from: day - before, to: day + after + extra }
}
const MOVING = DATES.map(([id, year, month, date, extra]) => feast(id, dayFrom(year, month, date), extra))

/** The festivals around a day, those that fall on the same date every year included. */
const festivalsNear = (day: number): Festival[] => {
  const { year } = dateOf(day)
  return [...MOVING, ...[year - 1, year].flatMap(y => [feast('christmas', dayFrom(y, 12, 25)), feast('newyear', dayFrom(y + 1, 1, 1))])]
}

/** What the campus is dressed for. When two overlap, whichever is closer to its own day. */
export function festivalOn(day: number): Festival | null {
  return festivalsNear(day).filter(({ from, to }) => day >= from && day <= to).sort((a, b) => Math.abs(a.day - day) - Math.abs(b.day - day))[0] ?? null
}
/** The line for somebody arriving on a decorated day. */
export function greeting({ id, day }: Festival, today: number) {
  if (today <= day) return FEASTS[id][today < day ? 'eve' : 'day']
  return `${FEASTS[id].name} was ${today - day === 1 ? 'yesterday' : `${today - day} days ago`}. the decorations have not been told.`
}
export function nextFestival(day: number): Festival | null {
  return festivalsNear(day).filter(festival => festival.day > day).sort((a, b) => a.day - b.day)[0] ?? null
}
const isDay = (id: FestivalId, day: number) => MOVING.some(festival => festival.id === id && day >= festival.day && day <= festival.to)

/** The Monday of the week a day falls in. */
const monday = (day: number) => day - ((dateOf(day).weekday + 6) % 7)
/** Monday to Saturday, twice a year: when the campus goes quiet and the library fills up. Made up, but only just. */
export function isExamWeek(day: number) {
  const { year } = dateOf(day)
  return [dayFrom(year, 11, 20), dayFrom(year, 4, 28)].some(middle => day >= monday(middle) && day <= monday(middle) + 5)
}

const MOB_TIMES = [12.75, 13.1, 13.35, 17.3]
const PEACOCK_TIMES: [number, number][] = [[6.2, 7.7], [10, 11.4], [16.4, 17.6]]
const known = new Map<number, Happening[]>()

/** Everything that begins on one Chennai day, in order. */
export function eventsOf(day: number): Happening[] {
  const before = known.get(day)
  if (before) return before
  const events: Happening[] = []
  const { month, date, weekday } = dateOf(day)
  const exams = isExamWeek(day)
  const next = random(day * 31 + 7)
  const add = (kind: EventKind, hour: number, minutes: number, at: Point, where: string) => {
    const from = Math.round(momentOf(day, hour) / SECOND) * SECOND
    events.push({ id: `${kind}-${day}-${events.length}`, kind, from, to: from + Math.round(minutes * 60) * SECOND, seed: Math.floor(next() * 0xffffffff), at, where })
  }
  const [mobAt, mobWhere, cutAt, cutFor] = [next(), next(), next(), next()]

  if (month === 1 && date === 1) add('midnight', 0, 12, TOWER, 'by the clock tower')
  for (const [from, to] of PEACOCK_TIMES) {
    const perch = PERCHES[Math.floor(next() * PERCHES.length)]
    add('peacock', from + next() * (to - from), 10 + next() * 2, perch.at, perch.where)
  }
  if (!exams) {
    const hour = MOB_TIMES[Math.floor(mobAt * (weekday === 0 || weekday === 6 ? 3 : 4))]
    if (mobWhere < 0.6) add('mob', hour, 3, RING, 'by the clock tower')
    else add('mob', hour, 3, KITES, 'by the open air theatre')
    add('kites', 16, 60, KITES, 'on the theatre lawn')
  }
  if (isDay('holi', day)) add('holi', 10, 30, LAWN, 'on the big lawn')
  if (isDay('holi', day) || (weekday === 6 && !exams)) add('holi', 17, 30, LAWN, 'on the big lawn')
  if ((weekday === 0 || weekday === 6) && !exams) add('fest', 17.5, 270, FEST, 'on the sand by the main road')
  const lamps = festivalOn(day)?.id === 'diwali'
  if (lamps) add('lights', 19.5, 8, TOWER, 'by the clock tower')
  for (const hour of exams ? [20] : [20, 21, 22, 23]) add('lanterns', hour, 8, TOWER, 'by the clock tower')
  // Never on the last night of the year, and never while the lanterns are going up: that would be a waste of both.
  if (!(month === 12 && date === 31)) {
    const hours = lamps ? [20, 21, 22] : [19, 20, 21, 22]
    add('power', hours[Math.floor(cutAt * hours.length)] + (14 + cutFor * 36) / 60, 1.25 + cutFor * 0.5, TOWER, 'everywhere')
  }
  // For whoever is still up: the night before's lanterns carry on past midnight. New year has its own.
  if (!exams && !(month === 1 && date === 1)) for (const hour of [0, 1]) add('lanterns', hour, 8, TOWER, 'by the clock tower')
  events.sort((a, b) => a.from - b.from)
  if (known.size > 40) known.clear()
  known.set(day, events)
  return events
}

/** Everything going on at a moment. Nothing here runs past midnight by more than a day. */
export function eventsAt(now: number): Happening[] {
  const day = dayOf(now)
  return [...eventsOf(day - 1), ...eventsOf(day)].filter(({ from, to }) => now >= from && now < to)
}

/** The next few things to begin, soonest first, at most one of each kind. */
export function nextFew(now: number, count: number, from = 0): Happening[] {
  const found: Happening[] = []
  const day = dayOf(now)
  for (let i = from; i < 9 && found.length < count; i++) {
    for (const event of eventsOf(day + i)) {
      if (event.from > now && found.length < count && !found.some(({ kind }) => kind === event.kind)) found.push(event)
    }
  }
  return found
}

const pad = (value: number) => String(value).padStart(2, '0')
/** '8 pm', '5:30 pm', in Chennai. */
export function clockWords(ms: number) {
  const minutes = Math.round((ms - momentOf(dayOf(ms))) / MINUTE) % 1440
  const [hour, rest] = [Math.floor(minutes / 60), minutes % 60]
  return `${hour % 12 || 12}${rest ? `:${pad(rest)}` : ''} ${hour < 12 ? 'am' : 'pm'}`
}

const PARTS: [number, string][] = [[5, 'tonight'], [12, 'this morning'], [16, 'this afternoon'], [19, 'this evening'], [24, 'tonight']]
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
/** When something starts, as the board puts it: 'in 12 min', '8 pm', 'tomorrow, 4 pm'. Surprises stay vague. */
export function whenWords(event: Happening, now: number) {
  if (now >= event.from && now < event.to) return 'now'
  const days = dayOf(event.from) - dayOf(now)
  const day = days === 0 ? '' : days === 1 ? 'tomorrow' : WEEKDAYS[dateOf(dayOf(event.from)).weekday]
  if (SURPRISES.has(event.kind)) return day || `some time ${PARTS.find(([until]) => hourOf(event.from) < until)![1]}`
  const minutes = Math.ceil((event.from - now) / MINUTE)
  if (minutes < 60) return `in ${minutes} min`
  // Midnight belongs to the evening before it.
  if (hourOf(event.from) === 0) return days < 2 ? 'midnight' : `${WEEKDAYS[dateOf(dayOf(event.from) - 1).weekday]} midnight`
  return [day, clockWords(event.from)].filter(Boolean).join(', ')
}

export type Notice = { event: Happening; mark: 'ten' | 'one' | 'start' | 'already' | 'soon'; text: string }
const MARKS: ['ten' | 'one' | 'start', number][] = [['ten', 10 * MINUTE], ['one', MINUTE], ['start', 0]]
/** A longer gap than this (a hidden tab, a clock put right) is treated as arriving afresh. */
const GAP = 75 * SECOND

/**
 * Says each thing once, at the right moment. Call it about once a second with the time.
 * Someone who arrives in the middle is told what is on, not what they missed, and a clock that jumps repeats nothing.
 */
export function createNotices() {
  const told = new Set<string>()
  let last = Number.NaN
  const around = (now: number) => [...eventsOf(dayOf(now) - 1), ...eventsOf(dayOf(now)), ...eventsOf(dayOf(now) + 1)]

  const arrive = (now: number): Notice[] => {
    const on = eventsAt(now).filter(event => event.to - now > 20 * SECOND && !told.has(`${event.id}-start`))
    for (const event of on) MARKS.forEach(([mark]) => told.add(`${event.id}-${mark}`))
    // One line is a welcome, four are a railway station.
    const best = on.sort((a, b) => b.from - a.from)[0]
    if (best) return [{ event: best, mark: 'already', text: WORDS[best.kind](best).already }]
    const soon = around(now).find(event => event.from > now && event.from - now < 10 * MINUTE && !SURPRISES.has(event.kind))
    if (!soon || told.has(`${soon.id}-ten`) || soon.from - now < 75 * SECOND) return []
    told.add(`${soon.id}-ten`)
    return [{ event: soon, mark: 'soon', text: `${WORDS[soon.kind](soon).name} ${whenWords(soon, now)}, ${soon.where}.` }]
  }

  return (now: number): Notice[] => {
    if (!Number.isFinite(now)) return []
    const since = last
    last = now
    if (!(now >= since && now - since <= GAP)) return arrive(now)
    const notices: Notice[] = []
    for (const event of around(now)) for (const [mark, ahead] of MARKS) {
      const at = event.from - ahead
      const key = `${event.id}-${mark}`
      if (at <= since || at > now || told.has(key)) continue
      told.add(key)
      const text = WORDS[event.kind](event)[mark]
      if (text) notices.push({ event, mark, text })
    }
    if (told.size > 400) told.clear()
    return notices
  }
}
