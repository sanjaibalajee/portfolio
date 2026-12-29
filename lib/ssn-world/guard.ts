import { atOnce, inSteps, type InSteps } from './bit-by-bit'
import type { Bus, Happenings, System } from './stage'

const told = new Set<string>()

/** Logs a failure the first time it happens and stays quiet after that. */
export function report(what: string, error: unknown) {
  if (told.has(what)) return
  told.add(what)
  console.error(`ssn: ${what} failed`, error)
}

/** Stands in for a part that never started: any member can be read, called or set, and nothing happens. */
const nothing: object = new Proxy(() => {}, {
  get: (_, key) => (key === 'then' ? undefined : key === Symbol.toPrimitive ? () => '' : key === Symbol.iterator ? function* () {} : nothing),
  apply: () => nothing,
  set: () => true,
  has: () => false,
  ownKeys: () => [],
  getOwnPropertyDescriptor: () => undefined,
  deleteProperty: () => true,
})

/**
 * Runs one part of the world so that its failure is its own. If it throws while starting or while
 * updating it is logged once, disposed of and left switched off; the rest of the world carries on.
 * Its other members stay safe to call either way. One that has to `wait` may be made in steps, see `begin`.
 */
export function guard<T extends System>(name: string, create: () => T | InSteps<T>, wait = false): T {
  let real: T | null = null
  let off = false
  const drop = (when: string, error: unknown) => {
    if (off) return
    off = true
    report(`${name} (${when})`, error)
    try {
      real?.dispose?.()
    } catch (inner) {
      report(`${name} (clearing up)`, inner)
    }
  }
  let begun = false
  /** The rest of the work, while it is only half made. */
  let making: InSteps<T> | null = null
  const begin = (until = Infinity) => {
    if (off || (begun && !making)) return !off
    try {
      if (!begun) {
        begun = true
        const made = create()
        if (inSteps(made)) making = made as InSteps<T>
        else real = made
      }
      while (making) {
        const { done, value } = making.next()
        if (done) {
          real = value
          making = null
        } else if (performance.now() >= until) return 'going'
      }
    } catch (error) {
      making = null
      drop('starting', error)
    }
    return !off
  }
  if (!wait) begin()
  const update = (delta: number) => {
    if (off || !real) return
    try {
      real.update(delta)
    } catch (error) {
      drop('updating', error)
    }
  }
  const dispose = () => {
    // Half of one has no way to put away what it has made and is listening to, so it is finished first.
    if (making && !off) {
      try {
        real = atOnce(making)
      } catch (error) {
        report(`${name} (starting)`, error)
      }
      making = null
    }
    if (off || !real) {
      off = true
      return
    }
    off = true
    try {
      real.dispose?.()
    } catch (error) {
      report(`${name} (clearing up)`, error)
    }
  }
  const wrapped = new Map<PropertyKey, unknown>([['update', update], ['dispose', dispose]])
  const proxy = new Proxy({} as T, {
    get(_, key) {
      if (wrapped.has(key)) return wrapped.get(key)
      const target = (real ?? nothing) as T
      const value: unknown = Reflect.get(target, key, target)
      if (typeof value !== 'function' || target === nothing) return value
      const safe = (...parameters: unknown[]) => {
        try {
          return (value as (...list: unknown[]) => unknown).apply(target, parameters)
        } catch (error) {
          report(`${name}.${String(key)}`, error)
          return undefined
        }
      }
      wrapped.set(key, safe)
      return safe
    },
    set: (_, key, value) => (real ? Reflect.set(real, key, value, real) : true),
    has: (_, key) => (real ? Reflect.has(real, key) : false),
  })
  starters.set(proxy, begin)
  return proxy
}

const starters = new WeakMap<object, (until?: number) => boolean | 'going'>()

/**
 * Starts a part that was asked to wait, and says whether it is running. Does nothing for one that has already started.
 * One made in steps stops at the first pause after `until`, by the page's clock, and is `going` until it is asked again
 * and gets to the end.
 */
export const begin = (part: System, until?: number) => starters.get(part)?.(until) ?? false

/** A bus on which one listener throwing does not stop the others, or whoever spoke. */
export function guardBus(bus: Bus): Bus {
  return {
    on<K extends keyof Happenings>(type: K, handler: (detail: Happenings[K]) => void) {
      return bus.on(type, detail => {
        try {
          handler(detail)
        } catch (error) {
          report(`a listener for "${type}"`, error)
        }
      })
    },
    emit: bus.emit,
  }
}
