import { botName, EDGE, newBot, pullIn, think, type Bot, type Say, type Way } from './games-bots'
import {
  BOT, FLAG, has, isBot, LASTS, lastsFor, mark, MOST, newRow, PHASES, readClaim, readRound, writeClaim, writeRound, type Ask, type GameId, type Round, type Row,
} from './games-round'
import { beside, spotAt } from './games-prix'
import { blankMemory, cardOf, COURSE, COURSES, joinable, onHold, passing, playing, RULES, sane, secondsIn, START, timetable, type Body, type Card, type Eyes, type Land, type Memory, type Ref } from './games-rules'
import { GARDEN, TOWER } from './places'
import type { Point } from './types'

/** What a session needs from the live connection. `from` is the number behind the writer's name, or -1 for what was already there. */
export type Link = {
  /** The number behind this visitor's own name, or -1 while it isn't known. */
  readonly me: number
  readonly together: boolean
  /** The line has just gone and may well come back. What the others are doing can't be known until then. */
  readonly away: boolean
  now: () => number
  present: (name: number) => boolean
  /** How many other people could still come. */
  others: () => number
  read: (key: number) => Uint8Array | null
  write: (key: number, bytes: Uint8Array) => boolean
  listen: (heard: (key: number, bytes: Uint8Array, from: number) => void) => () => void
}

/** Shelf keys: two rounds can be on at once, and requests to referees go through five boxes so they rarely collide. */
export const TABLES = [8, 9] as const
const BOXES = 10
const BOX_COUNT = 5
const URGENT = 220
const HEARTBEAT = 1500
/** A referee silent this long has shut their laptop. */
const SILENT = 6000
const RETRY = 650
/** Long enough for a dropped line to be noticed and picked up again. */
const MISSED = 5000
const GIVE_UP = 7000
const SOLO_WAIT = 1200
/** Everybody about has said yes, so there is nobody to wait for. */
const ALL_IN = 1500
/** A game that waits for the word to go keeps looking new, or everyone would take it for one left over from yesterday. */
const FRESH = 5000
/** But nobody waits this long after the last person came in: whoever should have said go has wandered off. */
const PATIENCE = 600_000
/** No step for this long means that the page was put away. */
const NAP = 3000
/** Back from being away, how long to listen before saying anything: the others may have gone on without us. */
const LISTEN = 2500
/** And how long to take somebody else's word for it that they have. */
const CATCH_UP = 10_000
/** Others are seen about this late, so a referee judges their own whereabouts as late: nobody gets a head start for keeping score. */
const LATE = 220
/** How long a referee has to notice a pair of flags I have passed before I mention it. */
const UNNOTICED = 1500
/** Someone playing alone is number 0 until the server gives them a name. */
const NAMELESS = 0

type Table = { key: number; round: Round | null; memory: Memory; heardAt: number; sentAt: number; sent: string }
type Asked = { table: number; round: number; ask: Ask; value: number; since: number; at: number }

export type Told = {
  /** A round I am in has moved on to a new phase. */
  phase?: (round: Round) => void
  say?: (text: string) => void
  /** How the bots find their way about. */
  way?: Way
}

const rank = ({ phase }: Round) => PHASES.indexOf(phase)
const tagOf = ({ game, id, seed }: Round) => `${game} ${id} ${seed}`
const signature = ({ id, phase, a, b, c, rows }: Round) => `${id} ${phase} ${a} ${b} ${c} ${rows.map(row => `${row.name}:${row.flags}:${row.a}:${Math.floor(row.b / 10)}`).join(' ')}`

/** Everyone starts here, spread out, facing the right way. Whoever comes in late starts where the game has got to. */
export function startOf(round: Round, index: number, land: Land): { at: Point; look: Point } {
  const spread = (index - (round.rows.length - 1) / 2)
  const ring = (middle: Point, radius: number, turn = 0): { at: Point; look: Point } => {
    const angle = turn + (index / round.rows.length) * Math.PI * 2
    return { at: [middle[0] + Math.cos(angle) * radius, middle[1] + Math.sin(angle) * radius], look: middle }
  }
  const row = round.rows[index]
  switch (round.game) {
    case 'lock': return ring(TOWER, row && has(row, FLAG.it) ? 33 : 37)
    case 'hide': return ring(GARDEN, row && has(row, FLAG.it) ? 21 : 9)
    case 'race': {
      const [dx, dz] = [COURSE[0][0] - START[0], COURSE[0][1] - START[1]]
      const length = Math.hypot(dx, dz)
      return { at: [START[0] - (dz / length) * spread * 1.5, START[1] + (dx / length) * spread * 1.5], look: COURSE[0] }
    }
    case 'prix': {
      // Four abreast behind the line. Somebody racing bots starts at the back, with something to overtake.
      const slot = round.rows.some(each => isBot(each.name)) ? round.rows.length - 1 - index : index
      const back = -3 - Math.floor(slot / 4) * 2.8
      const { x, z } = spotAt(20)
      return { at: beside(back, ((slot % 4) - 1.5) * 1.6), look: [x, z] }
    }
    case 'panic': {
      if (round.phase === 'play') {
        const { at } = land.rooms[timetable(round.seed, land)[round.a]]
        return ring([at[0], at[1]], 3)
      }
      return { at: [TOWER[0] + 34, TOWER[1] + 8 + spread * 1.4], look: [TOWER[0] + 60, TOWER[1] + 20] }
    }
    // In a line across the floor, facing the stage.
    case 'dance': return { at: [land.stage[0] + spread * 0.95, land.stage[1] - spread * 0.95], look: [land.stage[0] + spread * 0.95 + 6, land.stage[1] - spread * 0.95 + 6] }
    case 'monkey':
      if (round.phase === 'play') return { at: [land.feast[0], land.feast[1]], look: land.shop }
      return { at: [land.shop[0] + 3 + (index ? 5 : 0), land.shop[1] + spread * 2.4], look: land.feast }
  }
}

/** Every round this visitor can see, and their part in one of them. No three.js and no DOM. */
export class Session {
  /** Where the bots are, for whoever draws them. Only a player on their own has any. */
  readonly bots = new Map<number, Bot>()
  private tables: Table[] = TABLES.map(key => ({ key, round: null, memory: blankMemory(), heardAt: 0, sentAt: 0, sent: '' }))
  private asked: Asked | null = null
  private known = ''
  /** The last finished round, so the card stays up even when the others have already started again. */
  private finished: Round | null = null
  /** Where I have just been, newest last, in a ring of a few. */
  private trail: { at: number; body: Body }[] = Array.from({ length: 24 }, () => ({ at: -Infinity, body: { x: 0, z: 0, yaw: 0, speed: 0, emote: -1, emoteAt: 0 } }))
  private forget: () => void
  /** The round I said yes to. Anyone can write my name in theirs; that doesn't put me in it. */
  private chosen = ''
  /** What I was called last time I looked. */
  private was = -1
  /** The flags I know I have passed, whatever the referee has seen, and when we last agreed. */
  private counted = { round: '', flags: 0, agreed: 0 }
  /** How many are in while it waits, and when the last of them came. Everybody counts, since anybody may have to say when. */
  private sat = 0
  private lastIn = 0
  /** Whether there was a connection when I sat down. */
  private paired = false
  /** The round I last said I am not in, though somebody had written me down for it. */
  private denied = ''
  /** The round that went on without me while I was away, though I was waiting for it. */
  private lost = ''
  /** When I last did anything at all, and when I was last back from being away. */
  private stepped = 0
  private backAt = -Infinity
  /** What else I have been called since I sat down. */
  private past: number[] = []

  constructor(private link: Link, private land: Land, private blocked: (x: number, z: number) => boolean, private told: Told = {}, private random = Math.random) {
    this.forget = link.listen((key, bytes, from) => this.hear(key, bytes, from))
    for (const table of this.tables) {
      const bytes = link.read(table.key)
      if (bytes) this.hear(table.key, bytes, -1)
    }
  }

  get me() {
    return this.link.me < 0 ? NAMELESS : this.link.me
  }

  private seated(round: Round | null) {
    return !!round && tagOf(round) === this.chosen && round.rows.some(row => row.name === this.me && !has(row, FLAG.gone))
  }

  private get table() {
    return this.tables.find(({ round }) => this.seated(round)) ?? null
  }

  /** The round this visitor is in, if any. */
  get round(): Round | null {
    return this.table?.round ?? null
  }

  get row(): Row | null {
    return this.round?.rows.find(row => row.name === this.me) ?? null
  }

  /** Rounds still taking people, the ones that haven't begun first. */
  get open(): Round[] {
    const now = this.link.now()
    return this.tables.flatMap(({ round }) => (round && !this.seated(round) && joinable(round, now) ? [round] : []))
      .sort((a, b) => Number(a.phase !== 'gather') - Number(b.phase !== 'gather'))
  }

  /** The round behind the card on show. */
  get over() {
    return this.finished
  }

  get card(): Card | null {
    return this.finished && cardOf(this.finished)
  }

  dismiss() {
    this.finished = null
    if (this.round?.phase === 'end') this.leave()
  }

  /** Whoever is refereeing: the first person on the list who is still here. */
  private referee(round: Round) {
    return round.rows.find(row => !isBot(row.name) && !has(row, FLAG.gone) && (row.name === this.me || this.link.present(row.name)))?.name ?? -1
  }

  /** True when this page keeps the score for the round it is in. */
  get refereeing() {
    return !!this.round && this.referee(this.round) === this.me
  }

  /** Whether the word to go is mine to give. */
  get mayStart() {
    return this.round?.phase === 'gather' && this.refereeing && this.sure
  }

  /** Not just back from somewhere, with no idea of what has happened since. */
  private get sure() {
    return !this.paired || (this.link.together && !this.link.away && this.link.now() - this.backAt > LISTEN)
  }

  /** Away, or back so recently that others know better. */
  private get behind() {
    const now = this.link.now()
    return this.link.away || (this.stepped > 0 && now - this.stepped > NAP) || now - this.backAt < CATCH_UP
  }

  /** The monkeys that count, when this page is the one counting. */
  get troop() {
    return this.refereeing ? this.table?.memory.troop ?? null : null
  }

  nameless(name: number) {
    return isBot(name) ? botName(name) : null
  }

  // Starting, joining and leaving

  begin(game: GameId) {
    if (this.round && this.round.phase !== 'end') return false
    const waiting = this.open.find(round => round.game === game)
    if (waiting) return this.join(waiting)
    this.quit()
    this.past = []
    const now = this.link.now()
    // A page from before the prix takes the first table it thinks is free, and it can't see one of these on it. So these start from the other end.
    const tables = game === 'prix' ? [...this.tables].reverse() : this.tables
    const table = tables.find(({ round }) => !round || round.phase === 'end')
    if (!table) {
      this.told.say?.('two games are on already. join one, or wait for the applause')
      return false
    }
    const round: Round = { game, id: Math.floor(this.random() * 256), phase: 'gather', at: now, seed: Math.floor(this.random() * 65536), a: 0, b: 0, c: 0, rows: [newRow(this.me)] }
    // The record it replaces must not be mistaken for this one.
    if (table.round?.id === round.id) round.id = (round.id + 1) % 256
    this.chosen = tagOf(round)
    this.paired = this.link.together
    this.sat = 0
    Object.assign(table, { round, memory: blankMemory(), heardAt: now, sent: '' })
    this.bots.clear()
    this.publish(table)
    this.noticePhase()
    return true
  }

  join(round: Round) {
    if (this.round && this.round.phase !== 'end') return false
    // What was on offer may be a moment old by the time it is pressed.
    const table = this.tables.findIndex(each => each.round?.id === round.id && each.round.game === round.game)
    if (table < 0 || !joinable(this.tables[table].round!, this.link.now()) || this.link.me < 0) return false
    this.quit()
    this.past = []
    this.chosen = tagOf(this.tables[table].round!)
    this.denied = ''
    this.paired = true
    this.sat = 0
    this.ask(table, round.id, 'join')
    return true
  }

  /** Once more, with whoever else presses it. */
  again() {
    const { finished } = this
    return finished && (!this.round || this.round.phase === 'end') ? this.begin(finished.game) : false
  }

  /** Whoever started it needn't wait for more people. */
  hurry() {
    const { table } = this
    if (table && this.mayStart) this.advance(table, 'ready')
  }

  leave() {
    this.quit()
    this.asked = this.asked?.ask === 'leave' ? this.asked : null
    this.noticePhase()
  }

  /** Gets out of whatever we are in, telling the referee if that is someone else. */
  private quit() {
    const { table, asked } = this
    const round = table?.round
    const { chosen, refereeing } = this
    this.chosen = this.lost = ''
    if (!table || !round) {
      // On our way in, or passed over while we were away: either could still put us back in our seat.
      if (asked?.ask === 'join') this.ask(asked.table, asked.round, 'leave')
      for (const each of this.tables) if (!this.link.together && each.round && tagOf(each.round) === chosen) each.round = null
      return
    }
    const row = round.rows.find(each => each.name === this.me)
    if (row) mark(row, FLAG.gone)
    this.bots.clear()
    // Asked either way: if two of us go at once, the one we told may be gone too.
    this.ask(this.tables.indexOf(table), round.id, 'leave')
    if (refereeing) this.handOver(table)
    else if (!playing(round).some(each => !isBot(each.name))) round.phase = 'end'
    if (round.phase === 'end') table.round = null
  }

  /** Tells the referee about a button: a dance score, or what to hide as. Or about flags they missed. */
  claim(ask: 'score' | 'guise' | 'flags', value: number) {
    const { table, row } = this
    const round = table?.round
    if (!table || !round || !row || round.phase !== 'play') return
    if (this.refereeing) return RULES[round.game].hear?.(round, row, value, this.link.now())
    this.ask(this.tables.indexOf(table), round.id, ask, value)
  }

  private ask(table: number, round: number, ask: Ask, value = 0) {
    const now = this.link.now()
    const { asked } = this
    if (ask === 'score' && asked?.ask === ask && asked.round === round) {
      // A score climbs several times a second. The next reminder carries the newest one.
      Object.assign(asked, { value, since: now })
      return
    }
    this.asked = { table, round, ask, value, since: now, at: now }
    this.post()
  }

  private post() {
    const { asked } = this
    if (!asked) return
    asked.at = this.link.now()
    this.link.write(BOXES + (this.me % BOX_COUNT), writeClaim({ table: asked.table, round: asked.round, ask: asked.ask, value: asked.value, name: this.me }))
  }

  /** Has the referee acted on what we asked? If not, ask again in a moment: someone may have written over it. */
  private chase(now: number) {
    const { asked } = this
    if (!asked) return
    const round = this.tables[asked.table].round
    const row = round?.id === asked.round ? round.rows.find(each => each.name === this.me) : undefined
    const settled = asked.ask === 'join' ? !!row && !has(row, FLAG.gone)
      : asked.ask === 'leave' ? (!row || has(row, FLAG.gone)) && now - asked.since > 2 * RETRY
        : !row || (asked.ask === 'score' ? row.b >= asked.value : asked.ask === 'flags' ? row.a >= asked.value : row.a === asked.value)
    // The answer to a join pressed at the last moment may still be on its way.
    const missed = asked.ask === 'join' && round?.id === asked.round && !row && now - asked.since > 2 * RETRY && !joinable(round, now)
    if (settled || missed || now - asked.since > GIVE_UP || round?.id !== asked.round) {
      if (!settled && asked.ask === 'join') this.told.say?.(missed ? 'they started without you. there will be another' : 'that game has gone quiet. start one of your own')
      // Said once. Don't keep at it.
      if (!settled && asked.ask === 'join' && !this.round) this.chosen = ''
      this.asked = null
      return
    }
    if (now - asked.at > RETRY + this.random() * 300) this.post()
  }

  // Hearing

  private hear(key: number, bytes: Uint8Array, from: number) {
    this.keepSeat()
    const now = this.link.now()
    const table = this.tables.find(each => each.key === key)
    if (!table) {
      if (key < BOXES || key >= BOXES + BOX_COUNT) return
      const claim = readClaim(bytes)
      // Nobody speaks for anybody else.
      if (claim && claim.name === from) this.heed(claim)
      return
    }
    const next = readRound(bytes, now)
    if (!next || !sane(next)) return
    const old = table.round
    if (!old || tagOf(old) !== tagOf(next)) return this.consider(table, next, from, now)
    if (rank(next) < rank(old)) {
      // They have been away, and think that it hasn't begun. Tell them instead of going back with them.
      if (from < 0 || !this.seated(old)) return
      table.sent = ''
      return this.publish(table)
    }
    if (!this.mayWrite(table, old, next, from, now)) return
    const mine = this.seated(old)
    if (mine && old.phase === 'gather' && !this.seated(next)) this.lost = tagOf(next)
    table.round = next
    table.heardAt = now
    this.keepName(table, next)
    this.insist(table, now)
    if (mine && !this.seated(next)) this.bots.clear()
    this.noticePhase()
  }

  /** People can change their name whenever they like, and the name is the number everyone is known by. Take the seat along. */
  keepSeat() {
    const { was, link: { me } } = this
    if (me < 0 || me === was) return
    this.was = me
    if (was < 0) return
    this.past.push(was)
    for (const table of this.tables) {
      if (!table.round || !this.keepName(table, table.round) || this.referee(table.round) !== me) continue
      table.sentAt = -Infinity
      this.publish(table)
    }
  }

  /** Puts our name where an old one of ours is, and tells whoever wrote it. True if it did. */
  private keepName(table: Table, round: Round) {
    const { past, link: { me } } = this
    if (!past.length || round.rows.some(each => each.name === me)) return false
    const row = round.rows.find(each => past.includes(each.name) && !has(each, FLAG.gone))
    if (!row) return false
    this.link.write(BOXES + (me % BOX_COUNT), writeClaim({ table: this.tables.indexOf(table), round: round.id, ask: 'rename', value: row.name, name: me }))
    row.name = me
    return true
  }

  /** We have left, but this was written before anyone knew. Don't be pulled back in, and pass it on if we are the one keeping score now. */
  private insist(table: Table, now: number) {
    const { asked } = this
    const round = table.round!
    if (asked?.ask !== 'leave' || asked.round !== round.id || this.tables[asked.table] !== table) return
    const row = round.rows.find(each => each.name === this.me)
    if (!row || has(row, FLAG.gone)) return
    const mine = this.referee(round) === this.me
    mark(row, FLAG.gone)
    asked.since = now
    if (mine) this.handOver(table)
    else if (now - asked.at > RETRY) this.post()
  }

  /** The last word of a referee who is off. */
  private handOver(table: Table) {
    const round = table.round!
    if (!playing(round).some(each => !isBot(each.name))) {
      round.phase = 'end'
      round.at = this.link.now() - LASTS.end
    }
    // There won't be another chance to say it.
    table.sentAt = -Infinity
    this.publish(table)
  }

  private sameSeat(old: Round, next: Round, from: number) {
    const seat = old.rows.findIndex(row => !isBot(row.name) && !has(row, FLAG.gone))
    const before = old.rows[seat]?.name ?? from
    return next.rows[seat]?.name === from && before !== this.me && !this.link.present(before) && !old.rows.some(row => row.name === from)
  }

  private mayWrite(table: Table, old: Round, next: Round, from: number, now: number) {
    // It went on while we were away. What was on the shelf when the line came back says so too, without saying who wrote it.
    if (rank(next) > rank(old) && this.behind && this.seated(old)) {
      if (playing(next).some(({ name }) => name !== this.me && (from < 0 ? this.link.present(name) : name === from))) return true
    }
    if (from < 0 || !next.rows.some(row => row.name === from)) return false
    const referee = this.referee(old)
    const member = old.rows.some(row => row.name === from)
    return from === referee || member && (referee === -1 || (referee !== this.me && now - table.heardAt > SILENT * 0.7))
      // The referee goes by another name now.
      || this.sameSeat(old, next, from)
      // We were away long enough for someone else to take over.
      || ((member || this.behind) && referee === this.me && !playing(next).some(row => row.name === this.me))
  }

  /** Of two that began at the same moment, whether ours stays. Both pages have to come to the same answer. */
  private keeps(old: Round, next: Round, host: number) {
    // These keep changing when they began, so they can't go by that.
    const more = onHold(old) && onHold(next) ? playing(old).length - playing(next).length : next.at - old.at
    return more > 0 || (more === 0 && this.me < host)
  }

  /** A round we haven't seen before has turned up on a table. */
  private consider(table: Table, next: Round, from: number, now: number) {
    const old = table.round
    const host = next.rows[0].name
    if (from >= 0 && from !== host && !next.rows.some(row => row.name === from)) return
    if (from < 0 && !this.link.present(host)) return
    const busy = old && old.phase !== 'end'
    if (busy) {
      // Two people started at the same moment. The earlier one keeps the table; the later one moves over or joins in.
      if (next.phase !== 'gather' || old.phase !== 'gather' || this.referee(old) !== this.me) {
        if (this.referee(old) !== -1 || !this.seated(old)) if (now - table.heardAt < SILENT || this.referee(old) === this.me) return
      } else if (this.keeps(old, next, host)) {
        table.sent = ''
        return
      } else {
        const other = this.tables.find(each => each !== table && (!each.round || each.round.phase === 'end'))
        if (other && old.game !== next.game) Object.assign(other, { round: old, memory: table.memory, heardAt: now, sent: '' })
        else {
          table.round = next
          table.heardAt = now
          this.chosen = tagOf(next)
          this.ask(this.tables.indexOf(table), next.id, 'join')
          this.noticePhase()
          return
        }
      }
    }
    // Keep my own card up until I have read it.
    if (old?.phase === 'end' && this.seated(old) && next.phase !== 'gather') return
    Object.assign(table, { round: next, memory: blankMemory(), heardAt: now, sent: '' })
    this.noticePhase()
  }

  /** As referee: act on what a player says about themselves. */
  private heed({ table: index, round: id, ask, value, name }: NonNullable<ReturnType<typeof readClaim>>) {
    const table = this.tables[index]
    const round = table?.round
    if (!round || round.id !== id || this.referee(round) !== this.me) return
    const row = round.rows.find(each => each.name === name)
    if (ask === 'join') {
      if (row && round.phase !== 'end') mark(row, FLAG.gone, false)
      else if (!row && joinable(round, this.link.now())) this.seat(round, name)
    } else if (ask === 'rename') {
      const seat = round.rows.find(each => each.name === value)
      if (seat && !row && value !== this.me && !this.link.present(value)) seat.name = name
    } else if (row && ask === 'leave') mark(row, FLAG.gone)
    else if (row && round.phase === 'play' && !has(row, FLAG.gone)) RULES[round.game].hear?.(round, row, value, this.link.now())
    // Even when nothing changed: they may have missed the answer.
    table.sent = ''
    if (this.referee(round) === this.me) return
    // Whoever had the job before me is back in their old seat, and has it again. They only know once I say so.
    table.sentAt = -Infinity
    this.publish(table)
  }

  private seat(round: Round, name: number) {
    // People come and go while it waits. Nobody has a score to keep yet.
    if (round.phase === 'gather' && round.rows.length >= MOST) round.rows = playing(round)
    const row = newRow(name)
    // Once full, a newcomer takes the place of someone who left, but never one ahead of the referee.
    const spare = round.rows.length < MOST ? round.rows.length : round.rows.map(each => has(each, FLAG.gone)).lastIndexOf(true)
    if (spare <= round.rows.findIndex(each => each.name === this.me)) return
    round.rows[spare] = row
    if (round.phase === 'play') RULES[round.game].late?.enter?.(round, row)
    else if (round.phase === 'ready' && round.game === 'hide') RULES.hide.late?.enter?.(round, row)
  }

  // Moving on

  private advance(table: Table, phase: Round['phase']) {
    const round = table.round!
    round.phase = phase
    round.at = this.link.now()
    if (phase === 'ready') {
      round.rows = playing(round)
      if (round.rows.length === 1) for (let i = 0; i < RULES[round.game].bots; i++) round.rows.push(newRow(BOT + ((round.seed + i) % 8)))
      this.rulesOf(table, 0, () => null, ref => RULES[round.game].begin(ref))
      round.rows.forEach((row, i) => {
        if (!isBot(row.name)) return
        const { at, look } = startOf(round, i, this.land)
        this.bots.set(row.name, newBot(...at, Math.atan2(-(look[0] - at[0]), -(look[1] - at[1]))))
      })
    }
    // The shelf only carries whole numbers, and everyone should be reading the same card.
    if (phase === 'end') for (const row of round.rows) row.b = Math.round(row.b)
    table.sent = ''
    this.noticePhase()
  }

  private rulesOf<T>(table: Table, delta: number, eyes: Eyes, ask: (ref: Ref) => T) {
    return ask({ round: table.round!, land: this.land, eyes, now: this.link.now(), delta, memory: table.memory })
  }

  /** `eyes` answers for real people; the session knows where its own bots are. */
  step(delta: number, eyes: Eyes) {
    const now = this.link.now()
    this.keepSeat()
    if (this.stepped > 0 && now - this.stepped > NAP) this.backAt = now
    this.stepped = now
    // Nobody has gone quiet: we can't hear. Deciding anything now would leave two games where there was one.
    if (this.link.away || this.cutOff(now)) {
      this.backAt = now
      return void this.tables.forEach(table => (table.heardAt = now))
    }
    this.chase(now)
    const { me } = this
    const own = eyes(me)
    const fair = own && this.link.together && !this.bots.size ? this.earlier(own, now) : own
    for (const table of this.tables) {
      const { round } = table
      if (!round) continue
      if (!this.seated(round)) {
        // Somebody else's. It clears itself away if they all vanish, or if nobody has mentioned it for a while.
        if (this.lost && this.lost === tagOf(round) && this.lost === this.chosen && !this.asked && this.sure) this.comeBack(table, round, now)
        this.deny(table, round)
        const quiet = now - table.heardAt
        if (now - round.at > lastsFor(round) + 5000 || quiet > SILENT * 1.6 || (this.referee(round) < 0 && quiet > SILENT)) table.round = null
        continue
      }
      this.lost = ''
      const held = onHold(round) && this.link.together && this.referee(round) === me
      if (onHold(round)) {
        const { length } = playing(round)
        if (length > this.sat) this.lastIn = now
        this.sat = length
      }
      if (!held && now - round.at > lastsFor(round) + 9000) {
        table.round = null
        this.bots.clear()
        this.noticePhase()
        continue
      }
      if (own) this.countFlags(round, own, now)
      this.passOver(table, round, now)
      // Whoever has the job after me gets their full time to say something.
      if (this.referee(round) === this.me) table.heardAt = now
      if (this.referee(round) !== me || !this.sure) continue
      // In the scooter race everybody else is already shown where they are by now, so the referee is too.
      const mine = round.game === 'prix' ? own : fair
      this.keepScore(table, delta, name => (isBot(name) ? this.bots.get(name) ?? null : name === me ? mine : eyes(name)), now)
    }
  }

  /** The line has been down for so long that nobody has a name any more. A game that waits for people can wait for us too. */
  private cutOff(now: number) {
    if (!this.paired || this.link.together) return false
    const table = this.tables.find(({ round }) => round && onHold(round) && tagOf(round) === this.chosen)
    if (!table) return false
    if (now - table.round!.at < PATIENCE) return true
    table.round = null
    this.chosen = ''
    return false
  }

  /** Asked to join, gave up, and then they heard us after all. They would be waiting for somebody who isn't coming. */
  private deny(table: Table, round: Round) {
    const tag = tagOf(round)
    if (tag === this.chosen || tag === this.denied || this.asked || !this.link.together || this.referee(round) === this.me) return
    if (!playing(round).some(({ name }) => name === this.me)) return
    this.denied = tag
    this.ask(this.tables.indexOf(table), round.id, 'leave')
  }

  /** We were passed over while we were away, sending somebody the link most likely. We never said that we were leaving. */
  private comeBack(table: Table, round: Round, now: number) {
    const row = round.rows.find(each => each.name === this.me)
    if (onHold(round) && row && this.referee(round) < 0) {
      // Whoever took over has gone as well, so it is ours again.
      mark(row, FLAG.gone, false)
      table.sent = ''
    } else if (joinable(round, now)) this.ask(this.tables.indexOf(table), round.id, 'join')
    else if (!onHold(round)) {
      this.chosen = this.lost = ''
      this.told.say?.('they started without you. there will be another')
    }
  }

  /** While one referee is gone and the next hasn't noticed yet, nobody is watching the flags. I know which ones I passed. */
  private countFlags(round: Round, own: Body, now: number) {
    const { counted, row, asked } = this
    const course = COURSES[round.game]
    if (!course || !row || round.phase !== 'play' || has(row, FLAG.done)) return
    const tag = tagOf(round)
    if (counted.round !== tag) Object.assign(counted, { round: tag, flags: 0, agreed: now })
    counted.flags = Math.max(counted.flags, row.a)
    if (passing(course, counted.flags, own, secondsIn(round, now))) counted.flags++
    if (counted.flags === row.a) counted.agreed = now
    else if (now - counted.agreed > UNNOTICED && !(asked?.ask === 'flags' && asked.value === counted.flags)) this.claim('flags', counted.flags)
  }

  private earlier(own: Body, now: number) {
    const { trail } = this
    const newest = trail[trail.length - 1]
    if (now - newest.at > 25) {
      const spare = trail.shift()!
      Object.assign(spare.body, own)
      spare.at = now
      trail.push(spare)
    }
    for (const each of trail) if (now - each.at <= LATE) return each.body
    return own
  }

  /** The referee has gone quiet but still seems to be here: pass over them. */
  private passOver(table: Table, round: Round, now: number) {
    const referee = this.referee(round)
    if (referee === this.me || referee < 0 || round.phase === 'end' || now - table.heardAt < SILENT) return
    const row = round.rows.find(each => each.name === referee)
    if (row) mark(row, FLAG.gone)
    // One at a time, so the next in line has a chance to speak up.
    table.heardAt = now - SILENT * 0.7
  }

  private keepScore(table: Table, delta: number, eyes: Eyes, now: number) {
    const round = table.round!
    const waited = now - round.at
    for (const row of round.rows) {
      if (isBot(row.name) || row.name === this.me || has(row, FLAG.gone) || this.link.present(row.name)) {
        table.memory.since.delete(-1 - row.name)
        continue
      }
      // A dropped connection often comes straight back.
      const missing = table.memory.since.get(-1 - row.name) ?? now
      table.memory.since.set(-1 - row.name, missing)
      if (now - missing > MISSED) mark(row, FLAG.gone)
    }
    if (onHold(round) && this.link.together) {
      const { length } = playing(round)
      if (length >= MOST || (length > 1 && now - this.lastIn > PATIENCE)) this.advance(table, 'ready')
      else if (waited > FRESH) {
        round.at = now
        table.sent = ''
      }
    } else if (round.phase === 'gather') {
      const around = this.link.together ? this.link.others() : 0
      const wait = !around ? SOLO_WAIT : playing(round).length > around ? ALL_IN : LASTS.gather
      if (waited > wait || playing(round).length >= MOST) this.advance(table, 'ready')
    } else if (round.phase === 'ready') {
      if (waited > LASTS.ready) this.advance(table, 'play')
    } else if (round.phase === 'play') {
      this.moveBots(round, eyes, now, delta)
      const over = this.rulesOf(table, delta, eyes, ref => RULES[round.game].step(ref))
      if (over || secondsIn(round, now) > RULES[round.game].seconds) this.advance(table, 'end')
    } else if (waited > LASTS.end) {
      table.round = null
      this.bots.clear()
      this.noticePhase()
      return
    }
    this.publish(table)
  }

  private moveBots(round: Round, eyes: Eyes, now: number, delta: number) {
    const edge = EDGE[round.game]
    for (const row of round.rows) {
      const bot = this.bots.get(row.name)
      if (!bot) continue
      const said: Say | null = think(bot, row, round, this.land, eyes, now, delta, this.blocked, this.told.way)
      if (said) RULES[round.game].hear?.(round, row, said.value, now)
      if (edge) pullIn(bot, edge)
    }
  }

  private publish(table: Table) {
    const { round } = table
    if (!round || !this.link.together) return
    const now = this.link.now()
    const next = signature(round)
    const wait = next !== table.sent ? URGENT : HEARTBEAT
    if (now - table.sentAt < wait) return
    if (!this.link.write(table.key, writeRound(round))) return
    table.sentAt = now
    table.sent = next
  }

  private noticePhase() {
    const { round } = this
    const now = round ? `${tagOf(round)} ${round.phase}` : ''
    if (now === this.known) return
    this.known = now
    if (round) this.finished = round.phase === 'end' ? { ...round, rows: round.rows.map(row => ({ ...row })) } : null
    if (round) this.told.phase?.(round)
  }

  dispose() {
    this.leave()
    this.forget()
  }
}
