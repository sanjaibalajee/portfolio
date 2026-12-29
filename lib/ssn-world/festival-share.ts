import type { Social } from '../ssn-live/social'
import { DAY, dayOf, KITES, LAWN, momentOf, SECOND } from './festival-calendar'
import { TOWER } from './places'
import type { Point } from './types'

/*
 * The last few things visitors did at a show (let a lantern go, threw some colour), kept on one shared shelf so the others see them.
 * Anybody can write anything there, so nothing is believed that could not have happened: a known act, near its own show, just now.
 * Byte 0 is the version. Then up to seven acts of eight bytes: kind, x and z in tenths of a metre, seconds of the day halved, and a choice.
 */
export const SHELF_KEY = 15
export const ACTS = ['lantern', 'powder', 'kite'] as const
export type ActKind = (typeof ACTS)[number]
export type Act = { kind: ActKind; x: number; z: number; /** Milliseconds, to two seconds. */ at: number; choice: number }

const VERSION = 1
const SIZE = 8
export const MOST = 7
const PLACES: Record<ActKind, { at: Point; reach: number }> = {
  lantern: { at: TOWER, reach: 46 }, powder: { at: LAWN, reach: 40 }, kite: { at: KITES, reach: 45 },
}
/** How old an act may be and still be worth showing, and how far ahead a clock may run. */
const OLDEST = 170 * SECOND
const AHEAD = 6 * SECOND
const HALF_DAY = DAY / 2

/** Finite, near its show, and just now. */
export function believable({ kind, x, z, at, choice }: Act, now: number) {
  const place = PLACES[kind]
  return Math.hypot(x - place.at[0], z - place.at[1]) <= place.reach && at <= now + AHEAD && at >= now - OLDEST && Number.isInteger(choice) && choice >= 0 && choice < 256
}

export function pack(acts: readonly Act[]): Uint8Array {
  const last = acts.slice(-MOST)
  const bytes = new Uint8Array(1 + last.length * SIZE)
  const view = new DataView(bytes.buffer)
  bytes[0] = VERSION
  last.forEach(({ kind, x, z, at, choice }, i) => {
    const o = 1 + i * SIZE
    view.setUint8(o, ACTS.indexOf(kind) + 1)
    view.setInt16(o + 1, Math.round(x * 10))
    view.setInt16(o + 3, Math.round(z * 10))
    view.setUint16(o + 5, Math.floor((at - momentOf(dayOf(at))) / (2 * SECOND)))
    view.setUint8(o + 7, choice & 255)
  })
  return bytes
}

/** Whatever is in there that could be true. Never throws, whatever it is handed. */
export function unpack(bytes: Uint8Array | null | undefined, now: number): Act[] {
  if (!(bytes instanceof Uint8Array) || bytes[0] !== VERSION || !Number.isFinite(now)) return []
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const acts: Act[] = []
  for (let o = 1; o + SIZE <= bytes.length && acts.length < MOST; o += SIZE) {
    const kind = ACTS[view.getUint8(o) - 1]
    if (!kind) continue
    let at = momentOf(dayOf(now)) + view.getUint16(o + 5) * 2 * SECOND
    // Just after midnight, the last few acts still carry yesterday's seconds.
    if (at - now > HALF_DAY) at -= DAY
    else if (now - at > HALF_DAY) at += DAY
    const act: Act = { kind, x: view.getInt16(o + 1) / 10, z: view.getInt16(o + 3) / 10, at, choice: view.getUint8(o + 7) }
    if (believable(act, now)) acts.push(act)
  }
  return acts
}

const same = (a: Act, b: Act) => a.kind === b.kind && a.x === b.x && a.z === b.z && Math.abs(a.at - b.at) < 2 * SECOND

export type Shared = {
  /** Tells the others. Nothing happens when there are none. */
  tell: (kind: ActKind, x: number, z: number, choice: number) => void
  /** Hears each act of somebody else's once. */
  on: (kind: ActKind, listener: (act: Act) => void) => () => void
  update: (delta: number) => void
  dispose: () => void
}

export function createShared(now: () => number, social: () => Social | null): Shared {
  const listeners = new Map<ActKind, Set<(act: Act) => void>>()
  let known: Act[] = []
  let waiting: Act[] = []
  let attached: Social | null = null
  let stop: (() => void) | null = null
  let rest = 0

  const hear = (bytes: Uint8Array | null) => {
    for (const act of unpack(bytes, now())) {
      if (known.some(other => same(act, other))) continue
      known.push(act)
      listeners.get(act.kind)?.forEach(listener => listener(act))
    }
    if (known.length > 40) known = known.slice(-20)
  }
  const attach = () => {
    const next = social()
    if (next === attached) return
    stop?.()
    stop = null
    attached = next
    if (!next) return
    stop = next.onShelf((key, bytes) => {
      if (key === SHELF_KEY) hear(bytes)
    })
    hear(next.shelf(SHELF_KEY))
  }
  return {
    tell(kind, x, z, choice) {
      const act: Act = { kind, x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, at: Math.floor(now() / (2 * SECOND)) * 2 * SECOND, choice: choice & 255 }
      if (!believable(act, now())) return
      known.push(act)
      if (social()) waiting = [...waiting, act].slice(-3)
    },
    on(kind, listener) {
      const set = listeners.get(kind) ?? new Set()
      set.add(listener)
      listeners.set(kind, set)
      return () => void set.delete(listener)
    },
    update(delta) {
      rest -= delta
      if (rest > 0) return
      rest = 1.2
      attach()
      if (!waiting.length || !attached) return
      const mine = waiting
      const others = unpack(attached.shelf(SHELF_KEY), now()).filter(act => !mine.some(own => same(own, act)))
      const sent = attached.setShelf(SHELF_KEY, pack([...others, ...mine].sort((a, b) => a.at - b.at)))
      if (sent === 'too fast') rest = 2.5
      else waiting = []
    },
    dispose() {
      stop?.()
      stop = null
      attached = null
      listeners.clear()
    },
  }
}
