import { report } from './guard'

/** What the first look round can do without. Each is its own download, fetched once the campus is standing. */
export const LATE = {
  live: () => import('../ssn-live/client'),
  people: () => import('./people'),
  shops: () => import('./shops'),
  quests: () => import('./quests'),
  company: () => import('./company'),
  fun: () => import('./fun'),
  audio: () => import('./audio'),
  sports: () => import('./sports'),
  dressing: () => import('./dressing'),
  library: () => import('./interior-library'),
  common: () => import('./common-room'),
  music: () => import('./music'),
  games: () => import('./games'),
  festival: () => import('./festival'),
  blows: () => import('./blows'),
  backseat: () => import('./backseat'),
  birthday: () => import('./birthday'),
  confess: () => import('./confession-board'),
  maker: () => import('./maker-banners'),
  traffic: () => import('./traffic'),
}
export type Part = keyof typeof LATE
export type Fetched = { [K in Part]: Awaited<ReturnType<(typeof LATE)[K]>> }

export type Entry<Name extends string> = {
  name: Name
  /** Doesn't wait for the visitor to land: whatever they would miss at once. */
  early?: boolean
  /** Leaves you a few seconds to look round first, because it is heavy to start. */
  patient?: boolean
  /** Can only start once this one has, or once it is known that it never will. */
  after?: Name
  fetch: () => Promise<unknown>
  /**
   * Says false when the part could not be started. It is not tried again: the same code would only fail again.
   * One that is `going` has made a beginning, and is called again until it says otherwise.
   */
  start: () => boolean | 'going' | void
}
/** `failed` would not come down and is tried again; `broken` came down but would not start. */
export type LateState = 'waiting' | 'fetching' | 'here' | 'failed' | 'starting' | 'on' | 'broken'

/** How long to leave a part that wouldn't come, in milliseconds, before trying by ourselves again. */
const AGAIN = [4000, 15_000, 60_000, 180_000]
const PATIENCE = 5000
/** A download that has not said yes or no by now is left to itself, so that the others get their turn. In milliseconds. */
const DEADLINE = 25_000
/** The longest a room that is being got ready can keep parts from starting, in milliseconds. One that hangs is not waited for. */
const HELD = 10_000

/** The same promise, except that it fails if nothing is heard in time, or as soon as the wait is called off by whoever holds `quits`. */
const within = <T>(milliseconds: number, coming: Promise<T>, quits: Set<() => void>) => new Promise<T>((done, fail) => {
  const giveUp = (why: string) => {
    clearTimeout(timer)
    quits.delete(quit)
    fail(new Error(why))
  }
  const quit = () => giveUp('nobody is waiting any more')
  const timer = setTimeout(giveUp, milliseconds, `nothing after ${milliseconds / 1000} seconds`)
  quits.add(quit)
  coming.then(done, fail).finally(() => {
    clearTimeout(timer)
    quits.delete(quit)
  })
})

/**
 * Fetches the late parts one at a time and says when each can start. A part that will not come (no signal, or a newer
 * deploy has taken the file away) holds up nobody else, and can be asked for again.
 */
export function createLate<Name extends string>(entries: Entry<Name>[], online = () => navigator.onLine !== false, deadline = DEADLINE) {
  const parts = entries.map(entry => ({ ...entry, state: 'waiting' as LateState, tries: 0, retryAt: 0, wanted: false, coming: null as Promise<boolean> | null }))
  type One = (typeof parts)[number]
  const known = new Map(parts.map(part => [part.name, part]))
  const get = (name: Name) => known.get(name)!
  const waiting = new Map<Name, Set<() => void>>()
  /** Tells whoever is waiting for a part that they needn't. */
  const letDown = new Map<Name, Set<() => void>>()
  /** Calls off each wait for a download. */
  const quits = new Set<() => void>()
  let clock = 0
  let landed = 0
  let over = false
  /** When something more pressing began, or 0 when there is nothing. */
  let busySince = 0

  const giveUp = (name: Name) => {
    const calls = letDown.get(name)
    letDown.delete(name)
    calls?.forEach(run => run())
  }
  const fetch = (part: One): Promise<boolean> => {
    if (over || part.state === 'broken') return Promise.resolve(false)
    if (part.state === 'here' || part.state === 'starting' || part.state === 'on') return Promise.resolve(true)
    if (part.coming) return part.coming
    part.state = 'fetching'
    const coming = part.fetch()
    // Better late than never: one that turns up after its deadline is as good as any.
    coming.then(() => {
      if (!over && (part.state === 'failed' || part.state === 'fetching')) part.state = 'here'
    }, () => {})
    return part.coming = within(deadline, coming, quits).then(() => {
      part.coming = null
      return !over
    }, error => {
      part.coming = null
      if (over || part.state !== 'fetching') return !over
      report(`fetching ${part.name}`, error)
      part.state = 'failed'
      part.wanted = false
      part.retryAt = clock + AGAIN[Math.min(part.tries++, AGAIN.length - 1)]
      return false
    })
  }
  const start = (part: One) => {
    let up: boolean | 'going' = false
    try {
      up = part.start() ?? true
    } catch (error) {
      report(`starting ${part.name}`, error)
    }
    if (up === 'going') return void (part.state = 'starting')
    part.state = up ? 'on' : 'broken'
    const calls = waiting.get(part.name)
    waiting.delete(part.name)
    if (!up) return giveUp(part.name)
    calls?.forEach(run => {
      try {
        run()
      } catch (error) {
        report(`waiting for ${part.name}`, error)
      }
    })
    letDown.delete(part.name)
  }
  const settled = (name: Name) => get(name).state === 'on' || get(name).state === 'broken'
  const free = (part: One) => !part.after || settled(part.after)

  /** Runs once the part is up: at once if it already is, never if it can't be. Returns how to stop waiting. */
  const when = (name: Name, run: () => void) => {
    if (get(name).state === 'on') {
      run()
      return () => {}
    }
    if (over || get(name).state === 'broken') return () => {}
    const calls = waiting.get(name) ?? new Set()
    waiting.set(name, calls.add(run))
    return () => void calls.delete(run)
  }

  return {
    when,
    state: (name: Name) => get(name).state,
    /** The visitor is on their feet: the rest may come. */
    land() {
      landed ||= clock || 1
    },
    /** Somebody has asked for this one: it goes to the front. False when it could not be fetched or started; ask again for another try. */
    async want(name: Name): Promise<boolean> {
      const part = get(name)
      if (part.state === 'on') return true
      if (over || part.state === 'broken') return false
      part.wanted = true
      const [, here] = await Promise.all([part.after && this.want(part.after), fetch(part)])
      if (over || !here || !free(part) || get(name).state === 'broken') return false
      return new Promise<boolean>(done => {
        when(name, () => done(true))
        letDown.set(name, (letDown.get(name) ?? new Set()).add(() => done(false)))
      })
    },
    /** Every frame: keeps one download going. While `busy`, nothing starts, but only for so long. */
    pump(now: number, busy = false) {
      clock = now
      busySince = busy ? busySince || now : 0
      if (over || !online() || parts.some(part => part.state === 'fetching')) return
      const next = parts.find(part => (part.early || landed) && (part.state === 'waiting' || (part.state === 'failed' && now > part.retryAt)))
      if (next) void fetch(next)
    },
    /** Whether a part has been started and has not finished: `next` is wanted every frame. */
    get going() {
      return parts.some(part => part.state === 'starting')
    },
    /** Starts one part that is ready, or goes on with the one that has been started, and says whether there was one. */
    next() {
      if (over || (busySince && clock - busySince < HELD)) return false
      const begun = parts.find(part => part.state === 'starting')
      if (begun) {
        start(begun)
        return true
      }
      const ready = parts.filter(part => part.state === 'here' && free(part) && (part.wanted || part.early || (landed && (!part.patient || clock - landed > PATIENCE))))
      const part = ready.find(each => each.wanted) ?? ready[0]
      if (part) start(part)
      return !!part
    },
    /** Fetches and starts everything now. */
    async settle(stopped = () => false) {
      for (const part of parts) {
        if (!await fetch(part)) continue
        while (!stopped() && (part.state === 'here' || part.state === 'starting') && free(part)) start(part)
      }
    },
    /** The world is going: nothing more starts, and whoever was waiting hears that it won't. */
    dispose() {
      over = true
      waiting.clear()
      for (const quit of [...quits]) quit()
      for (const name of [...letDown.keys()]) giveUp(name)
    },
  }
}
export type Late = Pick<ReturnType<typeof createLate<Part>>, 'when' | 'state' | 'want'>
