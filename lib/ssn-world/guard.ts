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
 * Its other members stay safe to call either way.
 */
export function guard<T extends System>(name: string, create: () => T, wait = false): T {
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
  const begin = () => {
    if (begun || off) return !off
    begun = true
    try {
      real = create()
    } catch (error) {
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

const starters = new WeakMap<object, () => boolean>()

/** Starts a part that was asked to wait, and says whether it is running. Does nothing for one that has already started. */
export const begin = (part: System) => starters.get(part)?.() ?? false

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
