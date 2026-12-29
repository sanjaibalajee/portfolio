import type { Person, Social } from '../ssn-live/social'

/** Which note on the campus shelf belongs to what. */
export const SHELF = { chess: 0, carrom: 1, pong: 2, pins: 3, lamps: 4 } as const

/** In place of whoever wrote it: nobody did, our own write was refused. */
export const REFUSED = -1

export type Rules<T> = {
  key: number
  start: T
  pack: (state: T) => Uint8Array
  /** Null for anything that could not be real. */
  unpack: (bytes: Uint8Array) => T | null
  /** Whether what was heard should replace what we have. */
  believe: (ours: T, theirs: T) => boolean
  /** Whether this person may change it: for a game, only someone sitting at it. */
  may: (person: Person) => boolean
  /** Whether we may, right now. If so, a bad write by someone else is put right at once. */
  mayWe: () => boolean
}

/** One thing in the common room that everyone sees the same way. Alone, it is just kept here. */
export class Shared<T> {
  state: T
  /** What was there when we came in may have been left by anyone, so the first word from someone who may write replaces it. */
  private hearsay = true
  private fixedAt = -Infinity
  private listeners = new Set<(state: T, from: number) => void>()
  private off: () => void

  constructor(private social: Social, private rules: Rules<T>, private clock: () => number = () => performance.now()) {
    this.state = rules.start
    this.off = social.onShelf?.((key, bytes, from) => key === rules.key && this.hear(bytes, from)) ?? (() => {})
  }

  /** Call on entering the room, once the server has been told we are there. */
  read() {
    const bytes = this.social.shelf?.(this.rules.key)
    if (bytes) this.hear(bytes, 0)
  }

  /** Forgets what others said, for when we come back later: the shelf will tell us again. */
  forget() {
    this.hearsay = true
  }

  /** False when it could not be sent. Then nothing has changed here either, or two people would be looking at different games. */
  put(state: T) {
    const sent = this.social.setShelf?.(this.rules.key, this.rules.pack(state)) ?? 'sent'
    if (sent !== 'sent' && sent !== 'alone') return false
    this.state = state
    this.hearsay = false
    this.tell(0)
    return true
  }

  onChange(listener: (state: T, from: number) => void) {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  private tell(from: number) {
    for (const listener of this.listeners) listener(this.state, from)
  }

  private hear(bytes: Uint8Array, from: number) {
    const { rules } = this
    const heard = rules.unpack(bytes)
    if (from < 0) return this.correct(bytes.length ? heard : rules.start)
    if (!from) return this.catchUp(heard)
    const person = this.social.people().find(({ id }) => id === from)
    if (heard && person && rules.may(person) && (this.hearsay || rules.believe(this.state, heard))) {
      this.state = heard
      this.hearsay = false
      return this.tell(from)
    }
    // Someone wrote over a game they are not in. Whoever is in it writes the true one again, though not in a shouting match.
    if (!rules.mayWe() || this.clock() - this.fixedAt < 900) return
    this.fixedAt = this.clock()
    this.social.setShelf?.(rules.key, rules.pack(this.state))
  }

  /** What we wrote was refused, and this is what everyone else is looking at. */
  private correct(theirs: T | null) {
    if (!theirs) return
    this.state = theirs
    this.hearsay = true
    this.tell(REFUSED)
  }

  /** What the shelf held when we came in, or when the line came back. */
  private catchUp(heard: T | null) {
    const { rules } = this
    if (!heard) return
    if (this.hearsay || rules.believe(this.state, heard)) {
      this.state = heard
      return this.tell(0)
    }
    // We played on while the line was down. Whoever sits opposite hasn't seen that yet.
    if (rules.believe(heard, this.state) && rules.mayWe()) this.social.setShelf?.(rules.key, rules.pack(this.state))
  }

  dispose() {
    this.off()
    this.listeners.clear()
  }
}
