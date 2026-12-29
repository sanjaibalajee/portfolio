/** Hands out campuses. It only makes good guesses: every campus still counts its own heads and can say it is full. */
import { campusCode, FILL_TO, isParty, SEATS } from './protocol'

export type Listing = { code: string; people: number; heardAt: number }
type Row = Listing & { /** People sent there that the campus hasn't counted yet, and when the last one was. */ sent: number; sentAt: number }

/** A campus reports every 15 seconds while anyone is there, so three missed reports means it is empty. */
const STALE = 50_000
/** Anyone who hasn't turned up by now isn't coming. */
const LATE = 10_000
const MOST = 5000

export class Lobby {
  private rows = new Map<string, Row>()
  /** Set when there is something new worth saving. */
  changed = false

  constructor(listings: Listing[] = [], private random = Math.random) {
    for (const listing of listings) this.rows.set(listing.code, { ...listing, sent: 0, sentAt: 0 })
  }

  /** The fullest campus that still has space and hasn't just said no, so people meet and quiet campuses empty out. */
  offer(now: number, avoid: readonly string[] = []) {
    let best: Row | undefined
    let most = -1
    for (const [code, row] of this.rows) {
      // Either way round, in case the clock has been put right.
      if (Math.abs(now - Math.max(row.heardAt, row.sentAt)) > STALE) {
        this.rows.delete(code)
        this.changed = true
        continue
      }
      if (Math.abs(now - row.sentAt) > LATE) row.sent = 0
      const people = row.people + row.sent
      if (avoid.includes(code) || people >= FILL_TO || people <= most) continue
      best = row
      most = people
    }
    if (!best) {
      best = { code: campusCode(this.random), people: 0, heardAt: now, sent: 0, sentAt: 0 }
      // A flood of askers still gets campuses; they just aren't written down, so the list can't grow without end.
      if (this.rows.size >= MOST) return best.code
      this.rows.set(best.code, best)
      this.changed = true
    }
    best.sent++
    best.sentAt = now
    return best.code
  }

  report(code: string, people: number, now: number) {
    // Campuses for friends stay off the list, whoever mentions them.
    if (isParty(code)) return
    const row = this.rows.get(code)
    if (!row && this.rows.size >= MOST) return
    if (row?.people !== people) this.changed = true
    // Whoever was on the way and has now been counted shouldn't be counted twice.
    const sent = row ? Math.max(0, row.sent - Math.max(0, people - row.people)) : 0
    this.rows.set(code, { code, people: Math.min(people, SEATS), heardAt: now, sent, sentAt: row?.sentAt ?? 0 })
  }

  listings(): Listing[] {
    this.changed = false
    return [...this.rows.values()].map(({ code, people, heardAt }) => ({ code, people, heardAt }))
  }
}
