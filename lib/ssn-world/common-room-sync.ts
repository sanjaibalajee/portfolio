import type { Person, Social } from '../ssn-live/social'

/** Which note on the campus shelf belongs to what. */
export const SHELF = { chess: 0, carrom: 1, pong: 2, pins: 3, lamps: 4 } as const

/** In place of whoever wrote it: nobody made this move. It is what everyone else is looking at, and ours was not. */
export const REFUSED = -1
/** How often we may write our own again over somebody else's, so that it never becomes a shouting match. */
const AGAIN = 900
const NOTHING = new Uint8Array()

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

/**
 * One thing in the common room that everyone sees the same way. Alone, it is just kept here. Together, what the server holds
 * is what counts: whoever sits at it may object to something odd by writing their own again, and the server's answer settles
 * it. Everyone else takes what they are told.
 */
export class Shared<T> {
  state: T
  /** What was there when we came in may have been left by anyone, so the first word from someone who may write replaces it. */
  private hearsay = true
  private fixedAt = -Infinity
  /** Who wrote what is there now and isn't what we have, for as long as we haven't been able to object. */
  private disputed: number | null = null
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
    this.disputed = null
  }

  /** False when it could not be sent. Then nothing has changed here either, or two people would be looking at different games. */
  put(state: T) {
    if (!this.write(state)) return false
    this.state = state
    this.hearsay = false
    this.disputed = null
    this.tell(0)
    return true
  }

  /** Call every so often while sitting at it: takes up what had to wait. */
  settle() {
    const { disputed } = this
    if (disputed === null || this.clock() - this.fixedAt < AGAIN) return
    this.disputed = null
    this.hear(this.social.shelf?.(this.rules.key) ?? NOTHING, disputed)
  }

  onChange(listener: (state: T, from: number) => void) {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  private tell(from: number) {
    for (const listener of this.listeners) listener(this.state, from)
  }

  private write(state: T) {
    const sent = this.social.setShelf?.(this.rules.key, this.rules.pack(state)) ?? 'sent'
    return sent === 'sent' || sent === 'alone'
  }

  private hear(bytes: Uint8Array, from: number) {
    const { rules } = this
    const heard = bytes.length ? rules.unpack(bytes) : rules.start
    if (from < 0) return this.giveIn(heard)
    if (!from) return this.catchUp(heard ?? rules.start)
    const person = this.social.people().find(({ id }) => id === from)
    const known = !!person && rules.may(person)
    if (heard && (known || !rules.mayWe()) && (this.hearsay || rules.believe(this.state, heard))) {
      this.state = heard
      this.hearsay = !known
      this.disputed = null
      return this.tell(from)
    }
    if (heard && this.isOurs(heard)) this.disputed = null
    // Only watching: there is nothing we could object with.
    else if (!rules.mayWe()) this.giveIn(heard)
    // Someone wrote over a game they are not in, or against its rules. Whoever is in it writes the true one again.
    else if (this.clock() - this.fixedAt < AGAIN) this.disputed = from
    else this.object(from)
  }

  private object(from: number) {
    this.fixedAt = this.clock()
    this.disputed = this.write(this.state) ? null : from
  }

  private giveIn(theirs: T | null) {
    this.disputed = null
    const next = theirs ?? this.rules.start
    if (this.isOurs(next)) return
    this.state = next
    this.hearsay = true
    this.tell(REFUSED)
  }

  /** What the shelf held when we came in, or when the line came back. */
  private catchUp(theirs: T) {
    const { rules, hearsay } = this
    this.disputed = null
    if (this.isOurs(theirs)) return
    if (hearsay || rules.believe(this.state, theirs)) {
      this.state = theirs
      return this.tell(hearsay ? 0 : REFUSED)
    }
    // We played on while the line was down. Whoever sits opposite hasn't seen that yet, and the server says whether it counts.
    if (rules.believe(theirs, this.state) && rules.mayWe()) return this.object(0)
    this.giveIn(theirs)
  }

  private isOurs(other: T) {
    const [a, b] = [this.rules.pack(this.state), this.rules.pack(other)]
    return a.length === b.length && a.every((value, i) => value === b[i])
  }

  dispose() {
    this.off()
    this.listeners.clear()
  }
}
