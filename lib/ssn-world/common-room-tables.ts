import type { Person, Social } from '../ssn-live/social'
import { badShot, believeRack, coinsLeft, COINS, fixShot, freePlace, freshRack, packRack, playOut, roll, strike, strikerAt, unpackRack, type Rack, type Run, type Shot } from './common-room-carrom'
import { after, badMove, believe, describe, fingerprint, freshGame, inCheck, moves, packGame, unpackGame, verdict, type Game, type Move } from './common-room-chess'
import { ballAt, believeMatch, freshMatch, miss, packMatch, receiver, serve, swing, TO_WIN, unpackMatch, windowOf, type Ball, type Match } from './common-room-pong'
import { CARROM_SEATS, CHESS_SEATS, PONG_ENDS } from './common-room-plan'
import { REFUSED, Shared, SHELF } from './common-room-sync'

/** The three games as played at the tables, against a person, a regular or the wall. No three.js, no DOM. */

export type Side = 0 | 1
export type Desk = {
  social: Social
  /** Seconds, running on whatever else happens. */
  time: () => number
  say: (text: string, tone?: 'good' | 'bad' | 'plain') => void
  /** The regular opposite has something to say. */
  mutter: (table: 'chess' | 'carrom', line: string) => void
  knock: (kind: 'piece' | 'coin' | 'ball' | 'pocket', power: number) => void
  random?: () => number
}

const at = ({ where, at, stands: { x, z } = at }: Person, spot: { x: number; z: number }, reach: number) =>
  where === 'common room' && Math.hypot(x - spot.x, z - spot.z) < reach
/** How near counts as being at a seat, or at an end of the table-tennis table. The same for us and for everyone we see, or a player could have left by their own count and still be there by ours. */
export const REACH = { seat: 0.7, end: 1 }

/** Which side of a table someone other than us has. */
const sideOf = (person: Person, spots: { x: number; z: number }[], reach: number) => spots.findIndex(spot => at(person, spot, reach))
export function whoIsAt(social: Social, spot: { x: number; z: number }, reach = REACH.seat) {
  return social.people().find(person => !person.me && at(person, spot, reach)) ?? null
}

const pick = <T,>(list: readonly T[], random: () => number) => list[Math.floor(random() * list.length)]

const CHESS_TALK = {
  start: ['white goes first. so i\'ve heard', 'i learnt this from a poster', 'touch move. for you, i mean'],
  took: ['that was free, right', 'i\'ll be keeping that', 'thank you, thank you'],
  lost: ['i never liked that one', 'part of the plan', 'hm. was that mine'],
  check: ['check. or is it', 'mind your king'],
  odd: ['strong move', 'you won\'t see why', 'the book says otherwise. what book'],
  won: ['wait. did i win', 'sorry. that was an accident'],
  beaten: ['good game. i let you', 'again. i was warming up', 'my coach will hear about this'],
  slow: ['no hurry. my next class was at two', 'i\'ll just rest my eyes'],
}
const CARROM_TALK = {
  start: ['no thumbing', 'who took the powder'], in: ['see that', 'all wrist'], miss: ['the board is tilted', 'wind', 'i was going for the other one'],
  foul: ['doesn\'t count', 'the pocket moved'], beaten: ['best of eleven', 'the striker is cracked, look'], won: ['years of bunking, right there'],
}

/** After a move of ours that never counted, or a while without the others. */
const CORRECTED = 'this is the board everyone else has'

/** Which half moves ago the same position came up, for the draw by repetition. */
class Echo {
  private seen = new Map<string, number>()
  private round = -1
  private ply = -1
  /** True when this position has now been on the board three times. */
  add({ round, position }: Game) {
    if (round !== this.round || position.ply < this.ply) this.seen.clear()
    else if (position.ply === this.ply) return (this.seen.get(fingerprint(position)) ?? 0) >= 3
    this.round = round
    this.ply = position.ply
    const mark = fingerprint(position)
    const times = (this.seen.get(mark) ?? 0) + 1
    this.seen.set(mark, times)
    return times >= 3
  }
}

export class ChessTable {
  side: Side | null = null
  readonly shared: Shared<Game>
  /** The board as it was before the last move, for showing the move being made. */
  before: Game | null = null
  movedAt = -10
  words = ''
  private echo = new Echo()
  private thinking = 0
  private patience = 0
  /** For taking a move back, which only a regular allows. */
  private past: Game[] = []

  constructor(private desk: Desk) {
    this.shared = new Shared<Game>(desk.social, {
      key: SHELF.chess, start: freshGame(0), pack: packGame, unpack: unpackGame, believe,
      may: person => sideOf(person, CHESS_SEATS, REACH.seat) >= 0, mayWe: () => this.side !== null,
    })
    this.shared.onChange((game, from) => {
      if (from === REFUSED) this.corrected(game)
      else if (from) this.arrived(game)
    })
  }

  get game() {
    return this.shared.state
  }
  get opponent() {
    return this.side === null ? null : whoIsAt(this.desk.social, CHESS_SEATS[1 - this.side])
  }
  get myTurn() {
    return this.side !== null && !this.game.over && this.game.position.white === (this.side === 0)
  }
  /** Only a game with a regular can be taken back: they don't mind, and don't notice. */
  get canTakeBack() {
    return this.side !== null && !this.opponent && this.past.length > 1 && this.myTurn
  }

  private seen: Game | null = null
  /** Our move never counted, or we were away: this is the board the others have. */
  private corrected(game: Game) {
    this.seen = game
    this.before = null
    this.past = []
    this.words = CORRECTED
  }
  private arrived(game: Game) {
    this.before = this.seen?.round === game.round && this.seen.position.ply === game.position.ply - 1 ? this.seen : null
    this.seen = game
    this.movedAt = this.desk.time()
    this.words = this.before && game.last ? describe(this.before.position, game.last) : ''
    this.desk.knock('piece', 0.6)
  }

  sit(side: Side) {
    this.side = side
    this.past = []
    this.patience = 0
    this.thinking = 1.4
    if (this.game.over) this.again()
    else if (!this.opponent && this.game.position.ply === 0) this.talk('start')
  }
  rise() {
    this.side = null
    this.past = []
  }

  legal(from: number): Move[] {
    return this.myTurn ? moves(this.game.position, from) : []
  }

  private make(move: Move) {
    const { game } = this
    const position = after(game.position, move)
    const next: Game = { ...game, position, last: move, over: verdict(position) }
    if (this.echo.add(next) && !next.over) next.over = 'same position three times'
    this.patience = 0
    this.thinking = 1.1 + this.random() * 2.2
    if (!this.shared.put(next)) return false
    this.before = game
    this.words = describe(game.position, move)
    this.movedAt = this.desk.time()
    this.seen = next
    this.desk.knock('piece', 1)
    return true
  }

  move(from: number, to: number, promote = 0) {
    const move = this.legal(from).find(option => option.to === to && option.promote === promote)
    if (!move) return false
    const { game } = this
    const took = game.position.board[to] > 0
    if (!this.make(move)) return false
    this.past.push(game)
    if (this.game.over) this.finished()
    else if (took && !this.opponent && this.random() < 0.6) this.talk('lost')
    return true
  }

  takeBack() {
    if (!this.canTakeBack) return
    const back = this.past[this.past.length - 1]
    // A fresh round number, or everyone watching would think it was an old message.
    if (!this.shared.put({ ...back, round: (this.game.round + 1) & 0xffff })) return
    this.past.pop()
    this.seen = this.game
    this.past = this.past.map(game => ({ ...game, round: this.game.round }))
    this.before = null
    this.words = 'nobody saw that'
  }

  again() {
    if (this.side === null) return
    if (!this.shared.put(freshGame(this.game.round + 1))) return
    this.seen = this.game
    this.before = null
    this.words = ''
    this.past = []
    this.thinking = 1.6
    if (!this.opponent) this.talk('start')
  }

  giveUp() {
    if (this.side === null || this.game.over) return
    this.shared.put({ ...this.game, over: 'gave up' })
  }

  private random() {
    return (this.desk.random ?? Math.random)()
  }
  private talk(kind: keyof typeof CHESS_TALK) {
    this.desk.mutter('chess', pick(CHESS_TALK[kind], () => this.random()))
  }
  private finished() {
    if (this.opponent) return
    const { over } = this.game
    const mine = this.side === 0 ? 'white wins' : 'black wins'
    if (over === mine) this.talk('beaten')
    else if (/wins/.test(over)) this.talk('won')
  }

  update(delta: number) {
    this.shared.settle()
    if (this.side === null || this.game.over || this.opponent) return
    if (this.myTurn) {
      this.patience += delta
      if (this.patience > 55) {
        this.patience = -60
        this.talk('slow')
      }
      return
    }
    this.thinking -= delta
    if (this.thinking > 0) return
    const { position } = this.game
    const move = badMove(position, () => this.random())
    if (!move) return
    const took = position.board[move.to] > 0
    if (!this.make(move)) return
    if (this.game.over) return this.finished()
    if (this.random() > 0.45) return
    this.talk(inCheck(this.game.position) ? 'check' : took ? 'took' : 'odd')
  }

  dispose() {
    this.shared.dispose()
  }
}

export class CarromTable {
  side: Side | null = null
  readonly shared: Shared<Rack>
  /** Where everything is right now, striker last, while a shot is rolling or not. */
  readonly shown = new Float64Array(COINS * 2 + 2).fill(9)
  aim: Shot = { place: 0, angle: 0, power: 0.55 }
  words = ''
  private run: Run | null = null
  /** The board the rolling shot started from. */
  private from: Rack
  private clicks = 0
  private drops = 0
  private thinking = 0
  private rested = 0

  constructor(private desk: Desk) {
    this.shared = new Shared<Rack>(desk.social, {
      key: SHELF.carrom, start: freshRack(0), pack: packRack, unpack: unpackRack, believe: believeRack,
      may: person => sideOf(person, CARROM_SEATS, REACH.seat) >= 0, mayWe: () => this.side !== null,
    })
    this.from = this.shared.state
    this.lay()
    this.shared.onChange((rack, from) => {
      if (from === REFUSED) {
        this.run = null
        this.next = ''
        this.words = CORRECTED
        return this.lay()
      }
      const one = from > 0 && rack.last && rack.round === this.from.round && ((this.from.shot + 1) & 255) === rack.shot
      if (one) this.start(rack.last!)
      else if (this.shared.state !== this.from && !this.run) this.lay()
    })
  }

  get rack() {
    return this.shared.state
  }
  get rolling() {
    return this.run !== null
  }
  get opponent() {
    return this.side === null ? null : whoIsAt(this.desk.social, CARROM_SEATS[1 - this.side])
  }
  get myTurn() {
    return this.side !== null && !this.run && this.rack.won < 0 && this.rack.turn === this.side
  }
  left(side: Side) {
    return coinsLeft(this.rack, side)
  }

  /** Shows the board as it stands, with the striker where it is being held. */
  private lay() {
    this.from = this.rack
    this.shown.set(this.rack.coins)
    this.hold()
  }
  private hold() {
    const place = this.rack.turn === this.side ? this.aim.place : 0
    const [x, y] = this.rack.won >= 0 ? [9, 9] : strikerAt(this.rack.turn, place)
    this.shown[COINS * 2] = x
    this.shown[COINS * 2 + 1] = y
  }

  sit(side: Side) {
    this.side = side
    this.thinking = 1.8
    if (this.rack.won >= 0) this.again()
    else if (!this.opponent && this.rack.shot === 0) this.talk('start')
    this.setAim(this.aim)
  }
  rise() {
    this.side = null
  }

  /** Moves the striker along its line, or turns the shot. It never comes to rest on top of a coin. */
  setAim(aim: Partial<Shot>) {
    const next = { ...this.aim, ...aim }
    this.aim = { place: freePlace(this.rack, Math.max(-1, Math.min(1, next.place))), angle: Math.max(-1.35, Math.min(1.35, next.angle)), power: Math.max(0.08, Math.min(1, next.power)) }
    if (!this.run) this.hold()
  }

  shoot() {
    if (!this.myTurn) return false
    return this.go(fixShot(this.aim))
  }
  private go(shot: Shot) {
    const from = this.rack
    const { rack, words } = playOut(from, shot)
    // The answer is known at once, and sent at once; the picture catches up.
    if (!this.shared.put(rack)) return false
    this.from = from
    this.next = words
    this.start(shot)
    return true
  }
  private next = ''
  private start(shot: Shot) {
    this.run = strike(this.from, shot)
    this.clicks = this.drops = 0
    this.desk.knock('coin', shot.power)
  }

  again() {
    if (this.side === null) return
    const starts = this.rack.won < 0 ? 0 : ((1 - this.rack.won) as Side)
    if (!this.shared.put(freshRack((this.rack.round + 1) & 0xffff, starts))) return
    this.run = null
    this.words = ''
    this.thinking = 1.8
    this.lay()
    if (!this.opponent) this.talk('start')
  }

  private random() {
    return (this.desk.random ?? Math.random)()
  }
  private talk(kind: keyof typeof CARROM_TALK) {
    this.desk.mutter('carrom', pick(CARROM_TALK[kind], () => this.random()))
  }

  update(delta: number) {
    this.shared.settle()
    if (this.run) {
      const { run } = this
      roll(run, Math.min(delta, 0.1))
      this.shown.set(run.at)
      if (run.clicks > this.clicks) this.desk.knock('coin', Math.min(1, (run.clicks - this.clicks) * 0.25))
      if (run.pocketed.length > this.drops) this.desk.knock('pocket', 1)
      this.clicks = run.clicks
      this.drops = run.pocketed.length
      if (!run.done) return
      this.run = null
      const theirs = this.from.turn !== this.side
      const foul = run.pocketed.includes(COINS)
      this.words = this.next
      this.next = ''
      this.rested = 0
      this.lay()
      this.setAim({})
      this.thinking = 1.3 + this.random() * 1.8
      if (this.side === null || this.opponent) return
      if (this.rack.won >= 0) this.talk(this.rack.won === this.side ? 'beaten' : 'won')
      else if (theirs && this.random() < 0.6) this.talk(foul ? 'foul' : run.pocketed.length ? 'in' : 'miss')
      return
    }
    if (this.rack !== this.from) this.lay()
    this.rested += delta
    if (this.side === null || this.rack.won >= 0 || this.rack.turn === this.side || this.opponent) return
    this.thinking -= delta
    if (this.thinking <= 0) this.go(badShot(this.rack, () => this.random()))
  }

  dispose() {
    this.shared.dispose()
  }
}

export class PongTable {
  side: Side | null = null
  readonly shared: Shared<Match>
  readonly ball: Ball = { u: 0.2, v: 0.4, y: 0.02 }
  /** Where each bat is, across the table, and how far through its swing, 1 falling to 0. */
  readonly bats = [{ u: 0.15, swing: 0 }, { u: -0.15, swing: 0 }]
  best = 0
  /** Seconds the ball has been in the air on this stroke. */
  private flown = 0
  private stiff = 0
  private bounced = false
  private waved = false
  private quiet = 0
  words = ''

  constructor(private desk: Desk, private remember: (rally: number) => void = () => {}) {
    this.shared = new Shared<Match>(desk.social, {
      key: SHELF.pong, start: freshMatch(0, true), pack: packMatch, unpack: unpackMatch, believe: believeMatch,
      may: person => sideOf(person, PONG_ENDS, REACH.end) >= 0, mayWe: () => this.side !== null,
    })
    this.shared.onChange((match, from) => {
      if (!from) return
      if (match.stroke) this.takeOff(match.stroke.by)
      else this.flown = 0
      this.quiet = 0
    })
  }

  get match() {
    return this.shared.state
  }
  get opponent() {
    return this.side === null ? null : whoIsAt(this.desk.social, PONG_ENDS[1 - this.side], REACH.end)
  }
  get myServe() {
    return this.side !== null && this.match.phase === 'waiting' && (this.match.wall || this.match.server === this.side)
  }
  /** What a press would do now, for the prompt. */
  get offer() {
    const { match, side } = this
    if (side === null) return ''
    if (match.phase === 'over') return 'again'
    if (match.phase === 'waiting') return this.myServe ? 'serve' : ''
    return receiver(match) === side ? 'hit' : ''
  }

  private takeOff(by: Side) {
    this.flown = 0
    this.bounced = this.waved = false
    this.bats[by].swing = 1
    this.desk.knock('ball', 0.9)
  }

  join(side: Side) {
    this.side = side
    this.words = ''
    this.stiff = 0
    const wall = !this.opponent
    if (wall !== this.match.wall || this.match.phase === 'over' || wall) this.shared.put(freshMatch(this.match.serial + 1, wall, side))
  }
  leave() {
    if (this.side !== null && this.match.phase === 'rally') this.shared.put(freshMatch(this.match.serial + 1, true, this.side))
    this.side = null
  }

  private put(match: Match) {
    if (!this.shared.put(match)) return false
    this.quiet = 0
    if (match.stroke) this.takeOff(match.stroke.by)
    return true
  }

  press() {
    const { side, match } = this
    if (side === null || this.stiff > 0) return
    const random = this.desk.random ?? Math.random
    if (match.phase === 'over') return void this.put(freshMatch(match.serial + 1, !this.opponent, side))
    if (match.phase === 'waiting') {
      if (this.myServe) this.put(serve(match, side, random() - 0.5))
      return
    }
    const how = swing(match, side, this.share, random())
    if (how.swing === 'nothing') return
    this.bats[side].swing = 1
    if (how.swing === 'hit') {
      this.words = ''
      return void this.put(how.match)
    }
    // Too soon: a moment to recover, and with luck there is still time. Twice for the same ball is just waving.
    this.stiff = this.waved ? 1.2 : 0.35
    this.waved = true
    this.words = how.swing === 'early' ? 'too early' : 'too late'
  }

  /** How far the ball is through its flight. On its way to someone else it takes its time, to cover the trip there and back. */
  private get share() {
    const { match, side } = this
    if (!match.stroke) return 0
    const slack = !match.wall && receiver(match) !== side ? 260 : 0
    return (this.flown * 1000) / (match.stroke.ms + slack)
  }

  update(delta: number) {
    this.shared.settle()
    this.stiff = Math.max(0, this.stiff - delta)
    for (const bat of this.bats) bat.swing = Math.max(0, bat.swing - delta * 4.5)
    const { match, side } = this
    const flying = match.phase === 'rally' && !!match.stroke
    if (flying) {
      this.flown += Math.min(delta, 0.1)
      const { share } = this
      ballAt(match, share, this.ball)
      if (!this.bounced && share > (match.wall ? 0.7 : 0.74)) {
        this.bounced = true
        this.desk.knock('ball', 0.5)
      }
      if (side !== null && receiver(match) === side && share > 1 + windowOf(match)) this.dropped(side)
      // The other side should have answered by now. Perhaps they have gone.
      if (side !== null && !match.wall && receiver(match) !== side && share > 4) this.put(freshMatch(match.serial + 1, !this.opponent, side))
    } else if (match.phase === 'waiting') {
      const server = match.wall && side !== null ? side : match.server
      const way = server === 0 ? 1 : -1
      this.ball.u = this.bats[server].u * 0.8
      this.ball.v = way * 1.2
      this.ball.y = 0.24
      this.quiet += delta
    }
    // Someone has come to the other end, or left it.
    if (side !== null && match.phase !== 'rally' && match.wall === !!this.opponent) {
      if (this.put(freshMatch(match.serial + 1, !this.opponent, side))) this.desk.say(this.opponent ? `${this.opponent.name} is at the other end. first to ${TO_WIN}` : 'just you and the wall again')
    }
    const coming = flying ? receiver(match) : null
    for (const k of [0, 1] as const) {
      const wish = coming === k && match.stroke ? match.stroke.to : flying && match.stroke?.by === k ? match.stroke.from * 0.4 : 0.12 * (k ? -1 : 1)
      this.bats[k].u += Math.max(-2.6 * delta, Math.min(2.6 * delta, wish - this.bats[k].u))
    }
  }

  private dropped(side: Side) {
    const { match } = this
    if (!this.put(miss(match, side))) return
    this.stiff = 0.35
    if (match.wall) {
      const rally = match.hits - 1
      const record = rally > this.best
      if (record) {
        this.best = rally
        this.remember(rally)
      }
      this.words = rally < 2 ? 'the wall is unbeaten' : record ? `${rally} in a row. your best` : `${rally} in a row. best ${this.best}`
      this.desk.say(this.words, record ? 'good' : 'plain')
    }
  }

  dispose() {
    this.shared.dispose()
  }
}
