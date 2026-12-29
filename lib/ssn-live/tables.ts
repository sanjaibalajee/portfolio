/** Who may change the games on the common room's tables. Knows where the seats are and whose turn a board says it is, and no other rules. */
import { CARROM_SEATS, CHESS_SEATS, PONG_ENDS } from '../ssn-world/common-room-plan'

/** `alone`: only one person at a time can have this place, and they have to be right on it. */
type Spot = { table: number; side: number; x: number; z: number; reach: number; alone: boolean }
type Board = {
  size: number
  /** Which game since the campus woke. */
  round: (bytes: Uint8Array) => number
  /** Turns from one board to a later one of the same game, or 0. */
  ahead: (from: Uint8Array, to: Uint8Array) => number
  /** The side that made the last of `ahead` turns, or -1 when that can't be told. */
  mover: (from: Uint8Array, to: Uint8Array, ahead: number) => number
  /** A byte that may change without a turn being taken: giving up a game of chess. */
  free?: number
}

const round = (bytes: Uint8Array) => (bytes[1] << 8) | bytes[2]
const ply = (bytes: Uint8Array) => (bytes[3] << 8) | bytes[4]

/** By shelf. The bytes are those of packGame, packRack and packMatch in ssn-world. */
const BOARDS: Record<number, Board> = {
  0: { size: 44, round, ahead: (from, to) => Math.max(0, ply(to) - ply(from)), mover: (_, to) => (to[5] & 16 ? 1 : 0), free: 8 },
  // Whoever pockets a coin goes again, so only the board just before the shot knows whose it was.
  1: { size: 57, round, ahead: (from, to) => (((to[3] - from[3]) & 255) < 128 ? (to[3] - from[3]) & 255 : 0), mover: (from, _, ahead) => (ahead === 1 ? from[4] & 1 : -1) },
  // Either end may have the next word at table tennis, but two different ones can't both count.
  2: { size: 11, round: () => 0, ahead: (from, to) => ((round(to) - round(from)) & 0xffff) % 0x8000, mover: () => -1 },
}
/** Shelves 0 to 2: chess, carrom and table tennis. */
export const TABLES = 3

const SPOTS: Spot[] = [CHESS_SEATS, CARROM_SEATS, PONG_ENDS].flatMap((ends, table) =>
  ends.map(({ x, z }, side) => ({ table, side, x, z, reach: table < 2 ? 0.25 : 1.5, alone: table < 2 })))

/** The seat or end of a table at this point in the common room, counted from 1, or 0. */
export const spotAt = (x: number, z: number) => SPOTS.findIndex(spot => Math.hypot(spot.x - x, spot.z - z) < spot.reach) + 1

export type Sitter = { spot: number; /** Since when. */ spotAt: number }

/** Pages need a moment to see that someone has sat down, and until then they play the empty side themselves. */
const NOTICED = 1500

const same = (a: Uint8Array | undefined, b: Uint8Array, free = -1) => a?.length === b.length && a.every((value, i) => i === free || value === b[i])

/** `earlier` is the board before the one there now, if it is still known. */
export function mayPlay(me: Sitter, everyone: Iterable<Sitter>, table: number, before: Uint8Array | undefined, after: Uint8Array, now: number, earlier?: Uint8Array) {
  const mine = SPOTS[me.spot - 1]
  if (mine?.table !== table) return false
  let opposite = false
  for (const other of everyone) {
    if (other === me || !other.spot) continue
    if (mine.alone && other.spot === me.spot && other.spotAt < me.spotAt) return false
    opposite ||= SPOTS[other.spot - 1].table === table && other.spot !== me.spot && Math.abs(now - other.spotAt) > NOTICED
  }
  const board = BOARDS[table]
  if (after.length !== board.size) return false
  // Alone, you move for the regular opposite as well. A new game, or giving up, is anyone's to ask for.
  if (!opposite || before?.length !== board.size) return true
  const rounds = (board.round(after) - board.round(before)) & 0xffff
  if (rounds && rounds < 0x8000) return true
  const ahead = rounds ? 0 : board.ahead(before, after)
  // Not a turn, so either the same board again or a page that has missed something, and must be told instead of believed.
  // Only the board just before this one may come back: that is the other page refusing a move against the rules.
  if (!ahead) return same(before, after, board.free) || same(earlier, after)
  // Several turns at once means some were missed, after a lost connection say. The other page takes that on trust as well.
  const mover = board.mover(before, after, ahead)
  return mover < 0 || mover === mine.side
}
