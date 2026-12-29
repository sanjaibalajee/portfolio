import { dayOf } from './festival-calendar'
import { random } from './geo'
import { recall, remember } from './memory'
import type { Stage } from './stage'

/** Small things worth keeping, one of each. They live in this browser only, and nothing is ever taken back. */
export const KEEPSAKES = [
  { id: 'lantern', name: 'singed lantern paper', how: 'let a lantern go, by the clock tower' },
  { id: 'mob', name: 'somebody else\'s wristband', how: 'be found in the middle of a flash mob' },
  { id: 'kite', name: 'an empty kite spool', how: 'keep a kite up for a minute' },
  { id: 'feather', name: 'a peacock feather, dropped not plucked', how: 'stand quietly near a peacock' },
  { id: 'hanky', name: 'a wet handkerchief', how: 'dance in real rain' },
  { id: 'colour', name: 'a pinch of pink', how: 'turn up for the colours on the big lawn' },
  { id: 'token', name: 'token number 47', how: 'reach the front of a queue at the mini fest' },
  { id: 'candle', name: 'a candle stub', how: 'sit through a power cut' },
  { id: 'page', name: 'the last page of a calendar', how: 'be here at midnight on 31 december' },
  { id: 'pot', name: 'a small clay pot', how: 'come by at pongal' },
  { id: 'marigold', name: 'a marigold', how: 'come by at ganesh chaturthi' },
  { id: 'petals', name: 'a pocketful of petals', how: 'come by at onam' },
  { id: 'lamp', name: 'a clay lamp', how: 'light one at deepavali' },
  { id: 'star', name: 'a paper star', how: 'come by at christmas' },
  { id: 'ticket', name: 'a hall ticket', how: 'visit the library in exam week' },
  { id: 'gold', name: 'a gold star, medium', how: 'do ten small tasks' },
  { id: 'pass', name: 'a bus pass, stamped seven times', how: 'visit on seven different days' },
  { id: 'attendance', name: 'a certificate of attendance', how: 'visit on thirty different days' },
] as const
export type KeepsakeId = (typeof KEEPSAKES)[number]['id']
const IDS = new Set<string>(KEEPSAKES.map(({ id }) => id))

/** One small thing to do each day. All of them can be done alone, at any hour, in any weather. `of` is what `unit` adds up to. */
export const TASKS = [
  { id: 'walk', text: 'walk 400 metres. anywhere will do', of: 400, unit: 'm' },
  { id: 'cycle', text: 'ride a cycle for 300 metres', of: 300, unit: 'm' },
  { id: 'sit', text: 'sit down for 30 seconds and do nothing', of: 30, unit: 's' },
  { id: 'wave', text: 'wave at somebody. trees count', of: 1, unit: '' },
  { id: 'dance', text: 'dance where someone could see you', of: 1, unit: '' },
  { id: 'buy', text: 'get something small from a shop. water is free', of: 1, unit: '' },
  { id: 'coin', text: 'toss a coin in the garden fountain', of: 1, unit: '' },
  { id: 'tower', text: 'check the time at the clock tower', of: 1, unit: '' },
  { id: 'garden', text: 'go and look at the bougainvillea', of: 1, unit: '' },
  { id: 'jump', text: 'jump ten times. no reason given', of: 10, unit: '' },
  { id: 'selfie', text: 'take a look at yourself: the selfie view', of: 3, unit: 's' },
  { id: 'still', text: 'stand still outdoors for a minute. harder than it sounds', of: 60, unit: 's' },
  { id: 'library', text: 'look in at the library', of: 1, unit: '' },
] as const
export type Task = (typeof TASKS)[number]
export type TaskId = Task['id']
/** What a finished task is worth at the shops. */
export const REWARD = 5

/** The same task for everyone, and every task comes round once before any comes back. */
export function taskOf(day: number): Task {
  const count = TASKS.length
  const round = Math.floor(day / count)
  const order = (of: number) => {
    const next = random(of * 101 + 5)
    const list = TASKS.map((_, i) => i)
    for (let i = count - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1))
      ;[list[i], list[j]] = [list[j], list[i]]
    }
    return list
  }
  const list = order(round)
  // Never the same one two days running, across the join either.
  if (list[0] === order(round - 1)[count - 1]) [list[0], list[1]] = [list[1], list[0]]
  return TASKS[list[day - round * count]] ?? TASKS[0]
}

type Kept = {
  /** What is on the shelf, and the day it came. */
  have: Partial<Record<KeepsakeId, number>>
  /** How many different days this visitor has been here, and the latest. Days missed are not counted, or mentioned. */
  visits: number
  last: number
  /** Today's task: how far along, and whether it is done. */
  done: number
  finished: boolean
  tasks: number
}
const EMPTY: Kept = { have: {}, visits: 0, last: 0, done: 0, finished: false, tasks: 0 }

const count = (value: unknown, most: number) => (typeof value === 'number' && Number.isFinite(value) ? Math.min(most, Math.max(0, value)) : 0)
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Whatever was stored, broken or meddled with, comes back as something that works. */
export function mended(value: unknown): Kept {
  if (!isObject(value)) return { ...EMPTY, have: {} }
  const have: Kept['have'] = {}
  if (isObject(value.have)) for (const [id, day] of Object.entries(value.have)) {
    if (IDS.has(id) && typeof day === 'number' && Number.isFinite(day)) have[id as KeepsakeId] = Math.floor(day)
  }
  return {
    have, visits: Math.floor(count(value.visits, 99_999)), last: Math.floor(count(value.last, 1e6)),
    done: count(value.done, 10_000), finished: value.finished === true, tasks: Math.floor(count(value.tasks, 99_999)),
  }
}

export type KeepsakesView = {
  have: { id: KeepsakeId; name: string; day: number }[]
  missing: { id: KeepsakeId; name: string; how: string }[]
  visits: number
  tasks: number
  task: Task
  done: number
  finished: boolean
}

export type Keepsakes = {
  has: (id: KeepsakeId) => boolean
  /** Puts it on the shelf. True only the first time. */
  give: (id: KeepsakeId) => boolean
  /** Adds to today's task if that is what it is. True at the moment it is finished. */
  progress: (id: TaskId, amount?: number) => boolean
  /** Call now and then: notices a new day. */
  tick: () => void
  /** The same object until something changes, so a page can watch it. */
  view: () => KeepsakesView
  on: (listener: () => void) => () => void
}

const EVERY = 10

export function createKeepsakes(now: () => number): Keepsakes {
  const kept = mended(recall<unknown>('keepsakes', null, (value): value is unknown => value !== null))
  const listeners = new Set<() => void>()
  let seen: KeepsakesView | null = null
  let saved = kept.done
  const today = () => {
    const day = dayOf(now())
    return Number.isFinite(day) ? day : kept.last
  }
  const changed = (save = true) => {
    seen = null
    if (save) {
      saved = kept.done
      remember('keepsakes', kept)
    }
    listeners.forEach(listener => listener())
  }
  const give = (id: KeepsakeId) => {
    if (!IDS.has(id) || kept.have[id] !== undefined) return false
    kept.have[id] = today()
    changed()
    return true
  }
  const tick = () => {
    const day = today()
    if (day === kept.last) return
    // A clock that has gone back is put right quietly: nothing is lost, and nothing is counted twice.
    if (day > kept.last) kept.visits += 1
    kept.last = day
    kept.done = 0
    kept.finished = false
    changed()
    if (kept.visits >= 7) give('pass')
    if (kept.visits >= 30) give('attendance')
  }
  tick()
  return {
    has: id => kept.have[id] !== undefined,
    give, tick,
    progress(id, amount = 1) {
      tick()
      const task = taskOf(kept.last)
      if (task.id !== id || kept.finished || !(amount > 0)) return false
      kept.done = Math.min(task.of, kept.done + amount)
      kept.finished = kept.done >= task.of
      if (kept.finished) {
        kept.tasks += 1
        changed()
        if (kept.tasks >= 10) give('gold')
      } else if (Math.floor(kept.done) !== Math.floor(kept.done - amount)) changed(kept.done - saved >= task.of / EVERY)
      return kept.finished
    },
    view() {
      if (seen) return seen
      const have = KEEPSAKES.flatMap(({ id, name }) => (kept.have[id] === undefined ? [] : [{ id, name, day: kept.have[id] }]))
      const missing = KEEPSAKES.filter(({ id }) => kept.have[id] === undefined).map(({ id, name, how }) => ({ id, name, how }))
      const task = taskOf(kept.last)
      return (seen = { have: have.sort((a, b) => a.day - b.day), missing, visits: kept.visits, tasks: kept.tasks, task, done: Math.min(task.of, kept.done), finished: kept.finished })
    },
    on(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
  }
}

const shelves = new WeakMap<Stage, Keepsakes>()
/** The one shelf of this world. */
export function keepsakesOf(stage: Stage): Keepsakes {
  const known = shelves.get(stage)
  if (known) return known
  const made = createKeepsakes(() => stage.now())
  shelves.set(stage, made)
  return made
}
