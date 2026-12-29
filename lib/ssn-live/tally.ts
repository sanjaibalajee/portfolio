/**
 * How many times each network has done something, by the day and no closer: a time of day beside the board's slips, which
 * hang in order, would say whose is whose. The networks are the daily hashes of addresses, and are kept in alphabetical order for the same reason.
 */
export const HOUR = 3_600_000
export const DAY = 24 * HOUR
export const dayOf = (time: number) => Math.floor(time / DAY)

/** By day, counted from 1970 in UTC as the hashes are, and then by network. */
export type Days = Record<string, Record<string, number>>

/** All of a day's count holds until that day is over, and then less and less of it until the next one is. */
const still = (day: string, at: number) => Math.min(1, Math.max(0, Number(day) + 2 - at / DAY))
/** In place of a network, for what was done by those already forgotten. */
const FORGOTTEN = ''

export class Tally {
  /** `sums` when `all` matters: then what a network did is still counted once the network is forgotten, or a crowd of ones would come to nothing at midnight. */
  constructor(private days: Days, private sums = false) {}

  /** How many entries there are to keep. */
  get size() {
    return Object.values(this.days).reduce((sum, day) => sum + Object.keys(day).length, 0)
  }

  /** What still counts against one network, by its hash of today and of yesterday. */
  of(from: readonly string[], at: number) {
    return Object.entries(this.days).reduce((sum, [day, counts]) => from.reduce((all, one) => all + Math.floor((counts[one] ?? 0) * still(day, at)), sum), 0)
  }

  /** And against all of them together, rounded only once they are. */
  all(at: number) {
    return Math.ceil(Object.entries(this.days).reduce((sum, [day, counts]) => sum + Object.values(counts).reduce((all, count) => all + count, 0) * still(day, at), 0))
  }

  add(from: string, now: number) {
    const counts = this.days[dayOf(now)] ?? {}
    this.days[dayOf(now)] = Object.fromEntries(Object.entries({ ...counts, [from]: (counts[from] ?? 0) + 1 }).sort(([a], [b]) => (a < b ? -1 : 1)))
  }

  /** Forgets each network as soon as nothing of it counts: at midnight for a single time, and by the end of the next day for the most. */
  tidy(now: number) {
    for (const [day, counts] of Object.entries(this.days)) {
      const left = Number(day) > dayOf(now) ? 0 : still(day, now)
      for (const [from, count] of Object.entries(counts)) if (from === FORGOTTEN ? !left : count * left < 1) {
        delete counts[from]
        if (this.sums && left) counts[FORGOTTEN] = (counts[FORGOTTEN] ?? 0) + count
      }
      if (!Object.keys(counts).length) delete this.days[day]
    }
  }
}

/** Whole hours until `spent` is back under `most`. Nothing here knows any better, so nobody can be told any better. */
export function hoursUntil(spent: (at: number) => number, most: number, now: number) {
  let hours = 1
  while (hours < 48 && spent(now + hours * HOUR) >= most) hours++
  return hours * HOUR
}
