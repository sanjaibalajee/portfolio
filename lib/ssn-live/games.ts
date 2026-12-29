/** Small games between people on one campus: who is in, when it starts, how it ended. The playing itself is up to the pages. */
import { GAMES } from './protocol'

/** Long enough for everyone's page to count down together. */
export const COUNTDOWN = 4000
/** How long a place is kept for someone whose connection drops. */
export const KEEP_PLACE = 20_000
const SHOW_RESULTS = 30_000
const WAIT_FOR_PLAYERS = 600_000
const MOST = 12
/** A time that ends when the server hears about it can't differ from the server's own by more than this. */
const SLACK = 4000

export type Player = { key: string; who: number; /** The name they typed, if they did. */ called?: string; result: number | null; /** When their connection dropped, or 0. */ awayAt: number }
export type Session = { id: number; kind: number; seed: number; openedAt: number; startsAt: number; endsAt: number; doneAt: number; players: Player[] }

export class Games {
  constructor(public sessions: Session[] = [], private random = Math.random) {}

  /** The game someone is in now. Finished ones don't hold anyone back. */
  of(key: string) {
    return this.sessions.find(session => !session.doneAt && session.players.some(player => player.key === key))
  }

  open(kind: number, key: string, who: number, now: number, called = '') {
    this.settle(now)
    if (!GAMES[kind] || this.of(key) || this.sessions.length >= MOST) return false
    let id = 1 + Math.floor(this.random() * 60_000)
    while (this.sessions.some(session => session.id === id)) id++
    const seed = Math.floor(this.random() * 2 ** 32)
    this.sessions.push({ id, kind, seed, openedAt: now, startsAt: 0, endsAt: 0, doneAt: 0, players: [{ key, who, called, result: null, awayAt: 0 }] })
    return true
  }

  join(id: number, key: string, who: number, now: number, called = '') {
    this.settle(now)
    const session = this.sessions.find(one => one.id === id)
    if (!session || session.startsAt || session.doneAt || this.of(key) || session.players.length >= GAMES[session.kind].most) return false
    session.players.push({ key, who, called, result: null, awayAt: 0 })
    return true
  }

  leave(key: string, now: number) {
    const session = this.of(key)
    if (!session) return false
    session.players = session.players.filter(player => player.key !== key)
    this.settle(now)
    return true
  }

  /** Only whoever has been in it longest can start it. */
  start(key: string, now: number) {
    this.settle(now)
    const session = this.of(key)
    if (!session || session.startsAt || session.players[0].key !== key) return false
    const { fewest, longest } = GAMES[session.kind]
    if (session.players.filter(player => !player.awayAt).length < fewest) return false
    session.startsAt = now + COUNTDOWN
    session.endsAt = session.startsAt + longest
    return true
  }

  /** One result each, and only one that could have happened. */
  finish(key: string, value: number, now: number) {
    const session = this.of(key)
    const player = session?.players.find(one => one.key === key)
    if (!session || !player || player.result !== null || !session.startsAt || now < session.startsAt) return false
    const { lowest, highest, timed } = GAMES[session.kind]
    if (!Number.isInteger(value) || value < lowest || value > highest) return false
    if (timed && Math.abs(now - session.startsAt - value) > SLACK) return false
    player.result = value
    this.settle(now)
    return true
  }

  away(key: string, now: number) {
    const player = this.of(key)?.players.find(one => one.key === key)
    if (player) player.awayAt = now
    return !!player
  }

  back(key: string) {
    const player = this.of(key)?.players.find(one => one.key === key)
    if (player) player.awayAt = 0
    return !!player
  }

  /** Someone goes by another name now, or by another number unless that is null, in games that are over as well. True if that changes anything. */
  rename(key: string, who: number | null, called = '') {
    let found = false
    for (const { players } of this.sessions) for (const player of players) {
      if (player.key !== key || ((who === null || player.who === who) && (player.called ?? '') === called)) continue
      Object.assign(player, { who: who ?? player.who, called })
      found = true
    }
    return found
  }

  /** Ends what has ended and clears away what is over. True if anything changed. */
  settle(now: number) {
    let changed = false
    const past = (since: number, wait: number) => Math.abs(now - since) > wait
    for (const session of this.sessions) {
      const players = session.players.filter(player => !player.awayAt || !past(player.awayAt, KEEP_PLACE) || player.result !== null)
      if (players.length !== session.players.length && !session.doneAt) {
        session.players = players
        changed = true
      }
      // A start more than a minute away means the server's clock was put back.
      const over = session.startsAt > 0 && (now > session.endsAt || session.startsAt > now + 60_000 || session.players.every(player => player.result !== null))
      if (!session.doneAt && over) {
        session.doneAt = now
        changed = true
      }
    }
    const kept = this.sessions.filter(session =>
      session.players.length > 0 && (session.doneAt ? !past(session.doneAt, SHOW_RESULTS) : session.startsAt > 0 || !past(session.openedAt, WAIT_FOR_PLAYERS)))
    if (kept.length !== this.sessions.length) changed = true
    this.sessions = kept
    return changed
  }
}
