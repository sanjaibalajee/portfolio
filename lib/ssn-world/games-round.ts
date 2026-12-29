import { NAME_FIRST, NAME_SECOND, NAMES } from '../ssn-live/protocol'

/**
 * One round of a game, small enough to share. No three.js and no DOM.
 *
 * Whoever starts a round referees it and writes the whole of it to the shared shelf whenever something changes.
 * Everyone else only reads, so a lost or late message puts itself right with the next one. Any visitor can write
 * to the shelf, so nothing in here is believed until `readRound` or `readClaim` has been through it.
 */

/** New ones go on the end: rounds are shared by number, and a page from yesterday ignores a number it doesn't know. */
export const GAMES = ['lock', 'hide', 'race', 'panic', 'dance', 'monkey', 'prix'] as const
export type GameId = (typeof GAMES)[number]
export const PHASES = ['gather', 'ready', 'play', 'end'] as const
export type Phase = (typeof PHASES)[number]

export const MOST = 8
/** People are known by the position of their name in the lists, which is the same on every page. Bots start here. */
export const BOT = 60_000
export const isBot = (name: number) => name >= BOT

export const FLAG = {
  /** The one with the job: the catcher, the seeker. */
  it: 1,
  /** Locked, found, finished, arrived. */
  done: 2,
  prop: 4,
  gone: 8,
  won: 16,
} as const

/** What `flags`, `a` and `b` mean is up to each game; see games-rules.ts. */
export type Row = { name: number; flags: number; a: number; b: number }
export type Round = {
  game: GameId
  id: number
  phase: Phase
  /** When this phase began, in milliseconds on the shared clock. */
  at: number
  seed: number
  a: number
  b: number
  c: number
  rows: Row[]
}

export const has = (row: Row, flag: number) => (row.flags & flag) !== 0
export const mark = (row: Row, flag: number, on = true) => {
  row.flags = on ? row.flags | flag : row.flags & ~flag
}
export const newRow = (name: number): Row => ({ name, flags: 0, a: 0, b: 0 })

const names = new Map<string, number>()
/** The number behind a visitor's name, or -1 for one that isn't from the lists. */
export function codeOf(name: string) {
  if (!names.size) {
    for (let j = 0; j < NAME_SECOND.length; j++) for (let i = 0; i < NAME_FIRST.length; i++) names.set(`${NAME_FIRST[i]} ${NAME_SECOND[j]}`, i + j * NAME_FIRST.length)
  }
  return names.get(name) ?? -1
}

/** Longest each phase can last, in milliseconds. A record older than this is left over from people who went home. */
export const LASTS: Record<Phase, number> = { gather: 10_000, ready: 4_000, play: 130_000, end: 30_000 }
/** Two laps take longer than anything else does. */
const LONG: Partial<Record<GameId, number>> = { prix: 210_000 }
export const lastsFor = ({ game, phase }: Pick<Round, 'game' | 'phase'>) => (phase === 'play' ? LONG[game] : undefined) ?? LASTS[phase]

const ROUND = 0xa7
const CLAIM = 0xc3
const HEAD = 14
const ROW = 6
const WIDE = 2 ** 32
const u16 = (value: number) => Math.max(0, Math.min(0xffff, Math.round(value)))
const u8 = (value: number) => Math.max(0, Math.min(0xff, Math.round(value)))

/** At most 62 bytes. Bots stay at home: only a player on their own ever has any. */
export function writeRound(round: Round) {
  const rows = round.rows.filter(row => !isBot(row.name)).slice(0, MOST)
  const bytes = new Uint8Array(HEAD + rows.length * ROW)
  const view = new DataView(bytes.buffer)
  bytes[0] = ROUND
  bytes[1] = GAMES.indexOf(round.game)
  bytes[2] = round.id
  bytes[3] = PHASES.indexOf(round.phase)
  view.setUint16(4, round.seed)
  view.setUint32(6, ((Math.round(round.at) % WIDE) + WIDE) % WIDE)
  bytes[10] = u8(round.a)
  bytes[11] = u8(round.b)
  view.setUint16(12, u16(round.c))
  rows.forEach((row, i) => {
    const o = HEAD + i * ROW
    view.setUint16(o, row.name)
    bytes[o + 2] = row.flags
    bytes[o + 3] = u8(row.a)
    view.setUint16(o + 4, u16(row.b))
  })
  return bytes
}

/** The time within half the clock's range of `now` whose low 32 bits these are. */
const unwrap = (low: number, now: number) => now + ((((low - now) % WIDE) + WIDE * 1.5) % WIDE) - WIDE / 2

/** Null for anything that isn't a sensible round happening about now. */
export function readRound(bytes: Uint8Array, now: number): Round | null {
  const count = (bytes.length - HEAD) / ROW
  if (bytes[0] !== ROUND || !Number.isInteger(count) || count < 1 || count > MOST) return null
  const game = GAMES[bytes[1]]
  const phase = PHASES[bytes[3]]
  if (!game || !phase) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const at = unwrap(view.getUint32(6), now)
  if (at > now + 3000 || now - at > lastsFor({ game, phase }) + 5000) return null
  const rows: Row[] = []
  for (let i = 0; i < count; i++) {
    const o = HEAD + i * ROW
    const row = { name: view.getUint16(o), flags: bytes[o + 2], a: bytes[o + 3], b: view.getUint16(o + 4) }
    if (row.name >= NAMES || row.flags > 31 || rows.some(other => other.name === row.name)) return null
    rows.push(row)
  }
  return { game, id: bytes[2], phase, at, seed: view.getUint16(4), a: bytes[10], b: bytes[11], c: view.getUint16(12), rows }
}

/** What a player tells the referee, who can see where people are but not which buttons they press. `rename` is the same person by another name, and its value is the old one. `flags` is how many somebody racing has passed, for when the referee wasn't looking. */
export const ASKS = ['join', 'leave', 'score', 'guise', 'rename', 'flags'] as const
export type Ask = (typeof ASKS)[number]
export type Claim = { table: number; round: number; ask: Ask; value: number; name: number }

export function writeClaim({ table, round, ask, value, name }: Claim) {
  const bytes = new Uint8Array(8)
  const view = new DataView(bytes.buffer)
  bytes[0] = CLAIM
  bytes[1] = table
  bytes[2] = round
  bytes[3] = ASKS.indexOf(ask)
  view.setUint16(4, u16(value))
  view.setUint16(6, name)
  return bytes
}

export function readClaim(bytes: Uint8Array): Claim | null {
  if (bytes.length !== 8 || bytes[0] !== CLAIM || !ASKS[bytes[3]]) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const name = view.getUint16(6)
  if (name >= NAMES) return null
  return { table: bytes[1], round: bytes[2], ask: ASKS[bytes[3]], value: view.getUint16(4), name }
}

/** Numbers that come out the same on every page, from a seed and a counter. */
export function dice(seed: number, n: number) {
  let t = (Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(n + 1, 0x85ebca6b)) >>> 0
  t = Math.imul(t ^ (t >>> 15), 0x2c1b3c6d)
  t = Math.imul(t ^ (t >>> 12), 0x297a2d39)
  return ((t ^ (t >>> 15)) >>> 0) / WIDE
}
