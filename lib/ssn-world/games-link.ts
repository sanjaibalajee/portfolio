import { KEEP_PLACE } from '../ssn-live/games'
import type { Person, Social } from '../ssn-live/social'
import type { Link } from './games-session'

/**
 * Lets a session talk to whichever connection there is, including none. A Person.id is the number behind their name plus one,
 * so that 0 can mean "was already here"; sessions use the number itself.
 */
export function createLink(find: () => Social | null, clock: () => number) {
  const heard = new Set<(key: number, bytes: Uint8Array, from: number) => void>()
  const nudged = new Set<(from: Person, kind: number) => void>()
  const here = new Set<number>()
  /** What everyone goes by, those who have left the round we are in as well. */
  const called = new Map<number, string>()
  /** How many of them are out on the campus, where an invitation reaches them. */
  let about = 0
  let social: Social | null = null
  let cleanups: (() => void)[] = []
  let me = -1
  /**
   * A game begun alone stays that way until it is over, even if the connection arrives in the middle of it. One begun
   * together stays together too: a line that drops for a moment comes back to the same people.
   */
  let alone = false
  /** Since when a line that was up has been down, or 0. */
  let lostAt = 0
  const isAway = () => lostAt > 0 && clock() - lostAt < KEEP_PLACE

  const watchLine = () => {
    if (social?.together) lostAt = 0
    else if (here.size) lostAt ||= clock()
  }
  const count = () => {
    watchLine()
    // Nobody can be seen just now. That doesn't mean that they have gone.
    if (isAway()) return
    here.clear()
    me = -1
    about = 0
    for (const person of social?.people() ?? []) {
      called.set(person.id - 1, person.name)
      if (person.me) me = person.id - 1
      else {
        here.add(person.id - 1)
        if (person.where === 'campus') about++
      }
    }
  }
  const drop = () => {
    for (const stop of cleanups) stop()
    cleanups = []
  }
  const link: Link = {
    get me() {
      return alone ? -1 : me
    },
    get together() {
      return !alone && !!social?.together && me >= 0
    },
    get away() {
      return !alone && isAway()
    },
    now: () => social?.now() ?? clock(),
    present: name => here.has(name),
    others: () => about,
    read: key => social?.shelf(key) ?? null,
    write: (key, bytes) => social?.setShelf(key, bytes) === 'sent',
    listen(listener) {
      heard.add(listener)
      return () => void heard.delete(listener)
    },
  }
  return {
    link,
    called: (name: number) => called.get(name),
    onNudge(listener: (from: Person, kind: number) => void) {
      nudged.add(listener)
      return () => void nudged.delete(listener)
    },
    /** Call now and then: the connection can come up at any time, and can go. `beginning` when a game is just about to start. */
    refresh(playing: boolean, beginning = false) {
      const found = find()
      // A connection that never started answers everything with nothing.
      const next = typeof found?.together === 'boolean' ? found : null
      if (next !== social) {
        drop()
        social = next
        if (social) {
          cleanups = [
            social.onPeople(count),
            social.onNudge((from, kind) => {
              for (const listener of nudged) listener(from, kind)
            }),
            social.onShelf((key, bytes, from) => {
              if (!alone) for (const listener of heard) listener(key, bytes, from - 1)
            }),
          ]
        }
        count()
      }
      const wasAway = lostAt > 0
      watchLine()
      if (wasAway && !isAway()) count()
      alone = beginning ? !social?.together || me < 0 : playing && alone
    },
    dispose() {
      drop()
      heard.clear()
      nudged.clear()
    },
  }
}
