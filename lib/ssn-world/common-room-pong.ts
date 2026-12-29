import { PONG } from './common-room-plan'

/**
 * Table tennis where timing is everything: the bat finds the ball by itself and you say when. Early sends it one way, late
 * the other. With nobody opposite, half of the table is folded up and you play the wall. No three.js, no DOM.
 * `u` runs across the table and `v` along it; side 0 stands at the +v end.
 */

export const TO_WIN = 7
/** How far past the end of the table the ball is met, and how high above it. */
export const MEET = { out: 0.16, high: 0.25 }
const END = PONG.long + MEET.out
const WIDE = PONG.wide * 0.86

export type Stroke = { by: 0 | 1; from: number; to: number; /** Milliseconds in the air. */ ms: number }
export type Match = {
  /** Goes up with every change, so the later of two is always known. */
  serial: number
  phase: 'waiting' | 'rally' | 'over'
  /** Whose serve it is. */
  server: 0 | 1
  /** Playing the wall instead of a person. */
  wall: boolean
  score: [number, number]
  /** Hits in this rally so far. */
  hits: number
  stroke: Stroke | null
}

export const freshMatch = (serial = 0, wall = false, server: 0 | 1 = 0): Match =>
  ({ serial: serial & 0xffff, phase: 'waiting', server, wall, score: [0, 0], hits: 0, stroke: null })

export const flightOf = (hits: number) => Math.max(640, 1060 - hits * 14)
/** How far either side of the perfect moment still counts, as a share of the flight. A ball sent wide leaves less. */
export function windowOf({ hits, stroke }: Match) {
  const stretch = stroke ? Math.abs(stroke.to - stroke.from) / (WIDE * 2) : 0
  return Math.max(0.12, 0.21 - hits * 0.003) * (1 - 0.3 * stretch)
}

const other = (side: 0 | 1) => (1 - side) as 0 | 1
const clamp = (value: number) => Math.max(-WIDE, Math.min(WIDE, value))
const next = (match: Match, change: Partial<Match>): Match => ({ ...match, serial: (match.serial + 1) & 0xffff, ...change })

/** Who has to hit the ball now: the wall sends it straight back to whoever hit it. */
export const receiver = ({ wall, stroke }: Match) => (!stroke ? null : wall ? stroke.by : other(stroke.by))

export function serve(match: Match, side: 0 | 1, aim = 0): Match {
  if (match.phase !== 'waiting' || (!match.wall && match.server !== side)) return match
  return next(match, { phase: 'rally', hits: 1, stroke: { by: side, from: 0, to: clamp(aim * WIDE), ms: flightOf(0) } })
}

export type Swing = 'hit' | 'early' | 'late' | 'nothing'
/** Swings when the ball is `t` of the way here, 1 being the perfect moment. */
export function swing(match: Match, side: 0 | 1, t: number, luck: number): { match: Match; swing: Swing } {
  if (match.phase !== 'rally' || !match.stroke || receiver(match) !== side) return { match, swing: 'nothing' }
  const width = windowOf(match)
  const off = (t - 1) / width
  if (off < -1) return { match, swing: 'early' }
  if (off > 1) return { match, swing: 'late' }
  // Seen from your own end, early goes left and late goes right.
  const way = side === 0 ? 1 : -1
  const to = clamp((off * way * 1.05 + (luck - 0.5) * 0.5) * WIDE)
  return { match: next(match, { hits: Math.min(255, match.hits + 1), stroke: { by: side, from: match.stroke.to, to, ms: flightOf(match.hits) } }), swing: 'hit' }
}

/** `side` let it go. */
export function miss(match: Match, side: 0 | 1): Match {
  if (match.phase !== 'rally') return match
  if (match.wall) return next(match, { phase: 'waiting', stroke: null })
  const score: [number, number] = [match.score[0], match.score[1]]
  score[other(side)]++
  const played = score[0] + score[1]
  const won = score[other(side)] >= TO_WIN
  // The serve changes hands every two points.
  return next(match, { score, phase: won ? 'over' : 'waiting', stroke: null, server: won ? other(side) : played % 2 ? match.server : other(match.server) })
}

export type Ball = { u: number; v: number; y: number }
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const arc = (from: number, to: number, high: number, k: number) => mix(from, to, k) + 4 * high * k * (1 - k)

/** Where the ball is, `t` of the way through its flight. `y` is above the table top. Past 1 it is on its way to the floor. */
export function ballAt({ wall, stroke }: Match, t: number, out: Ball): Ball {
  if (!stroke) return out
  const way = stroke.by === 0 ? 1 : -1
  const { high } = MEET
  t = Math.max(0, t)
  if (wall) {
    const middle = mix(stroke.from, stroke.to, 0.5)
    if (t < 0.36) {
      const k = t / 0.36
      out.u = mix(stroke.from, middle, k)
      out.v = mix(END, 0.05, k) * way
      out.y = arc(high, 0.36, 0.06, k)
      return out
    }
    out.u = mix(middle, stroke.to, (t - 0.36) / 0.64)
    if (t < 0.7) {
      const k = (t - 0.36) / 0.34
      out.v = mix(0.05, PONG.long * 0.5, k) * way
      out.y = arc(0.36, 0.02, 0.05, k)
    } else {
      const k = (t - 0.7) / 0.3
      out.v = mix(PONG.long * 0.5, END, k) * way
      out.y = k <= 1 ? arc(0.02, high, 0.08, k) : Math.max(0.02 - PONG.top, high - (k - 1) * 0.35 - (k - 1) ** 2 * 0.5)
    }
    return out
  }
  out.u = mix(stroke.from, stroke.to, t)
  if (t < 0.74) {
    const k = t / 0.74
    out.v = mix(END, -PONG.long * 0.55, k) * way
    out.y = arc(high, 0.02, 0.22, k)
  } else {
    const k = (t - 0.74) / 0.26
    out.v = mix(-PONG.long * 0.55, -END, k) * way
    out.y = k <= 1 ? arc(0.02, high, 0.09, k) : Math.max(0.02 - PONG.top, high - (k - 1) * 0.3 - (k - 1) ** 2 * 0.4)
  }
  return out
}

const MARK = 0x77
export const PONG_BYTES = 11
const PHASES = ['waiting', 'rally', 'over'] as const
const small = (value: number) => Math.round((value / WIDE) * 100) + 100

export function packMatch({ serial, phase, server, wall, score, hits, stroke }: Match) {
  return new Uint8Array([
    MARK, serial >> 8, serial & 255, PHASES.indexOf(phase) | (server << 2) | (wall ? 8 : 0) | (stroke ? 16 : 0) | ((stroke?.by ?? 0) << 5),
    score[0], score[1], hits, small(stroke?.from ?? 0), small(stroke?.to ?? 0), stroke ? Math.round(stroke.ms / 10) : 0, 0,
  ])
}

export function unpackMatch(bytes: Uint8Array): Match | null {
  if (bytes.length !== PONG_BYTES || bytes[0] !== MARK || bytes[3] > 63 || (bytes[3] & 3) === 3 || bytes[4] > TO_WIN || bytes[5] > TO_WIN || bytes[7] > 200 || bytes[8] > 200) return null
  const flying = (bytes[3] & 16) > 0
  const phase = PHASES[bytes[3] & 3]
  if (flying !== (phase === 'rally') || (flying && (bytes[9] < 60 || bytes[9] > 110))) return null
  if ((phase === 'over') !== (bytes[4] === TO_WIN || bytes[5] === TO_WIN)) return null
  return {
    serial: (bytes[1] << 8) | bytes[2], phase, server: ((bytes[3] >> 2) & 1) as 0 | 1, wall: (bytes[3] & 8) > 0, score: [bytes[4], bytes[5]], hits: bytes[6],
    stroke: flying ? { by: ((bytes[3] >> 5) & 1) as 0 | 1, from: ((bytes[7] - 100) / 100) * WIDE, to: ((bytes[8] - 100) / 100) * WIDE, ms: bytes[9] * 10 } : null,
  }
}

export function believeMatch(ours: Match, theirs: Match) {
  const ahead = (theirs.serial - ours.serial) & 0xffff
  return ahead > 0 && ahead < 0x8000
}
