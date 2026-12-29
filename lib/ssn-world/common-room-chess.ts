/** The rules of chess, a regular who plays it badly, and the bytes that carry a game to the other player. No three.js, no DOM. */

/** 0 is empty, 1 to 6 are white's pawn, knight, bishop, rook, queen and king, and 7 to 12 are black's. */
export type Piece = number
export const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6

export type Over = '' | 'white wins' | 'black wins' | 'stalemate' | 'too little left' | 'fifty quiet moves' | 'same position three times' | 'gave up'

export type Position = {
  /** Square 0 is a8, 63 is h1: read like a page, with white at the bottom. */
  board: Uint8Array
  white: boolean
  /** Who may still castle: 1 white short, 2 white long, 4 black short, 8 black long. */
  castle: number
  /** The square a pawn just skipped, or -1. */
  skipped: number
  /** Half moves since a capture or a pawn move, for the fifty move rule. */
  quiet: number
  ply: number
}
export type Move = { from: number; to: number; promote: number }

const BACK = [ROOK, KNIGHT, BISHOP, QUEEN, KING, BISHOP, KNIGHT, ROOK]
const KNIGHT_STEPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]
const STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const SLANTED = [[1, 1], [1, -1], [-1, 1], [-1, -1]]
const EVERY_WAY = [...STRAIGHT, ...SLANTED]

export const isWhite = (piece: Piece) => piece > 0 && piece < 7
export const kindOf = (piece: Piece) => (piece > 6 ? piece - 6 : piece)
const mine = (piece: Piece, white: boolean) => piece > 0 && isWhite(piece) === white
const make = (kind: number, white: boolean) => (white ? kind : kind + 6)

export function opening(): Position {
  const board = new Uint8Array(64)
  for (let i = 0; i < 8; i++) {
    board[i] = make(BACK[i], false)
    board[8 + i] = make(PAWN, false)
    board[48 + i] = make(PAWN, true)
    board[56 + i] = make(BACK[i], true)
  }
  return { board, white: true, castle: 15, skipped: -1, quiet: 0, ply: 0 }
}

/** True when `square` could be taken by the side given. */
export function attacked(board: Uint8Array, square: number, byWhite: boolean) {
  const [x, y] = [square % 8, square >> 3]
  const at = (dx: number, dy: number) => {
    const [cx, cy] = [x + dx, y + dy]
    return cx < 0 || cx > 7 || cy < 0 || cy > 7 ? -1 : board[cy * 8 + cx]
  }
  // White pawns move up the page, so one that attacks this square stands below it.
  const pawn = make(PAWN, byWhite)
  const below = byWhite ? 1 : -1
  if (at(-1, below) === pawn || at(1, below) === pawn) return true
  if (KNIGHT_STEPS.some(([dx, dy]) => at(dx, dy) === make(KNIGHT, byWhite))) return true
  if (EVERY_WAY.some(([dx, dy]) => at(dx, dy) === make(KING, byWhite))) return true
  for (const [ways, kind] of [[STRAIGHT, ROOK], [SLANTED, BISHOP]] as const) for (const [dx, dy] of ways) {
    for (let far = 1; far < 8; far++) {
      const piece = at(dx * far, dy * far)
      if (piece === 0) continue
      if (piece === make(kind, byWhite) || piece === make(QUEEN, byWhite)) return true
      break
    }
  }
  return false
}

export const kingOf = (board: Uint8Array, white: boolean) => board.indexOf(make(KING, white))
export const inCheck = ({ board, white }: Position) => attacked(board, kingOf(board, white), !white)

/** Moves by how the pieces go, before asking whether they leave the king in check. */
function reachable({ board, white, castle, skipped }: Position, from: number, add: (to: number, promote?: number) => void) {
  const [x, y] = [from % 8, from >> 3]
  const kind = kindOf(board[from])
  const free = (cx: number, cy: number) => {
    if (cx < 0 || cx > 7 || cy < 0 || cy > 7) return false
    const to = cy * 8 + cx
    if (mine(board[to], white)) return false
    add(to)
    return board[to] === 0
  }
  if (kind === PAWN) {
    const way = white ? -1 : 1
    const last = white ? 0 : 7
    const step = (to: number) => {
      if (to >> 3 === last) for (const promote of [QUEEN, ROOK, BISHOP, KNIGHT]) add(to, promote)
      else add(to)
    }
    const ahead = from + way * 8
    if (board[ahead] === 0) {
      step(ahead)
      if (y === (white ? 6 : 1) && board[ahead + way * 8] === 0) add(ahead + way * 8)
    }
    for (const dx of [-1, 1]) {
      if (x + dx < 0 || x + dx > 7) continue
      const to = ahead + dx
      if ((board[to] > 0 && !mine(board[to], white)) || to === skipped) step(to)
    }
  } else if (kind === KNIGHT) {
    for (const [dx, dy] of KNIGHT_STEPS) free(x + dx, y + dy)
  } else if (kind === KING) {
    for (const [dx, dy] of EVERY_WAY) free(x + dx, y + dy)
    const home = white ? 60 : 4
    if (from !== home || attacked(board, home, !white)) return
    const rook = make(ROOK, white)
    if (castle & (white ? 1 : 4) && board[home + 3] === rook && !board[home + 1] && !board[home + 2] && !attacked(board, home + 1, !white)) add(home + 2)
    if (castle & (white ? 2 : 8) && board[home - 4] === rook && !board[home - 1] && !board[home - 2] && !board[home - 3] && !attacked(board, home - 1, !white)) add(home - 2)
  } else {
    for (const [dx, dy] of kind === ROOK ? STRAIGHT : kind === BISHOP ? SLANTED : EVERY_WAY) {
      for (let far = 1; free(x + dx * far, y + dy * far); far++);
    }
  }
}

/** The corners and kings' squares: anything leaving or landing there ends a right to castle. */
const RIGHTS: Record<number, number> = { 60: 3, 63: 1, 56: 2, 4: 12, 7: 4, 0: 8 }

/** The position after a move. Does not check that the move is allowed. */
export function after(position: Position, { from, to, promote }: Move): Position {
  const board = position.board.slice()
  const { white, skipped } = position
  const piece = board[from]
  const kind = kindOf(piece)
  const took = board[to] > 0 || (kind === PAWN && to === skipped)
  board[to] = promote ? make(promote, white) : piece
  board[from] = 0
  if (kind === PAWN && to === skipped) board[to + (white ? 8 : -8)] = 0
  if (kind === KING && Math.abs(to - from) === 2) {
    const [corner, beside] = to > from ? [from + 3, from + 1] : [from - 4, from - 1]
    board[beside] = board[corner]
    board[corner] = 0
  }
  return {
    board, white: !white,
    castle: position.castle & ~(RIGHTS[from] ?? 0) & ~(RIGHTS[to] ?? 0),
    skipped: kind === PAWN && Math.abs(to - from) === 16 ? (from + to) / 2 : -1,
    quiet: took || kind === PAWN ? 0 : position.quiet + 1,
    ply: position.ply + 1,
  }
}

/** Every move the side to play is allowed, or only those of the piece on `only`. */
export function moves(position: Position, only = -1): Move[] {
  const out: Move[] = []
  for (let from = only < 0 ? 0 : only; from < (only < 0 ? 64 : only + 1); from++) {
    if (!mine(position.board[from], position.white)) continue
    reachable(position, from, (to, promote = 0) => {
      const move = { from, to, promote }
      const { board } = after(position, move)
      if (!attacked(board, kingOf(board, position.white), !position.white)) out.push(move)
    })
  }
  return out
}

/** Neither side can ever mate: bare kings, one bishop or knight, or bishops that share a colour. */
function tooLittle(board: Uint8Array) {
  const left: { kind: number; shade: number }[] = []
  for (let i = 0; i < 64; i++) {
    const kind = kindOf(board[i])
    if (!kind || kind === KING) continue
    if (kind !== KNIGHT && kind !== BISHOP) return false
    left.push({ kind, shade: ((i >> 3) + i) & 1 })
  }
  return left.length < 2 || left.every(({ kind, shade }) => kind === BISHOP && shade === left[0].shade)
}

export function verdict(position: Position): Over {
  if (tooLittle(position.board)) return 'too little left'
  if (!moves(position).length) return !inCheck(position) ? 'stalemate' : position.white ? 'black wins' : 'white wins'
  return position.quiet >= 100 ? 'fifty quiet moves' : ''
}

/** Two positions with the same fingerprint are the same for the purpose of repeating yourself. */
export const fingerprint = ({ board, white, castle, skipped }: Position) => `${board.join('')}${Number(white)}${castle}.${skipped}`

const WORTH = [0, 1, 3, 3, 5, 9, 0]

/** The regular at the chess table: likes taking things, forgets to look at what you will take back, and is proud of odd moves. */
export function badMove(position: Position, random = Math.random): Move | null {
  const all = moves(position)
  if (!all.length) return null
  // One move in five is just the first thing that came to hand.
  if (random() < 0.2) return all[Math.floor(random() * all.length)]
  let best = all[0]
  let most = -Infinity
  for (const move of all) {
    const next = after(position, move)
    let score = WORTH[kindOf(position.board[move.to])] * 0.9 + (move.promote === QUEEN ? 6 : 0) + random() * 2.4
    if (inCheck(next)) score += 0.7
    // Notices about half of the time that the piece will simply be taken.
    if (random() < 0.5 && attacked(next.board, move.to, next.white)) score -= WORTH[kindOf(position.board[move.from])] * 0.7
    if (kindOf(position.board[move.from]) === KING && Math.abs(move.to - move.from) !== 2) score -= 0.8
    if (score > most) [best, most] = [move, score]
  }
  return best
}

const FILES = 'abcdefgh'
export const squareName = (square: number) => `${FILES[square % 8]}${8 - (square >> 3)}`
export const PIECE_NAMES = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king']

export function describe(position: Position, move: Move) {
  const kind = kindOf(position.board[move.from])
  if (kind === KING && Math.abs(move.to - move.from) === 2) return move.to > move.from ? 'castles short' : 'castles long'
  const took = position.board[move.to] || (kind === PAWN && move.to === position.skipped ? make(PAWN, !position.white) : 0)
  return `${PIECE_NAMES[kind]} ${took ? `takes ${PIECE_NAMES[kindOf(took)]}` : 'to'} ${squareName(move.to)}${move.promote ? `, now a ${PIECE_NAMES[move.promote]}` : ''}`
}

// Travelling

/** A game on the table: which one it is since the campus woke, the position, the last move, and how it ended. */
export type Game = { round: number; position: Position; last: Move | null; over: Over }
const OVERS: Over[] = ['', 'white wins', 'black wins', 'stalemate', 'too little left', 'fifty quiet moves', 'same position three times', 'gave up']
const MARK = 0xc5
export const CHESS_BYTES = 44
/** Fifty quiet moves end a game long before this, and the count travels in two bytes. */
const MOST_PLY = 12000

export const freshGame = (round: number): Game => ({ round: round & 0xffff, position: opening(), last: null, over: '' })

export function packGame({ round, position, last, over }: Game) {
  const bytes = new Uint8Array(CHESS_BYTES)
  const { board, white, castle, skipped, quiet, ply } = position
  bytes.set([MARK, round >> 8, round & 255, ply >> 8, ply & 255, castle | (white ? 16 : 0), skipped + 1, Math.min(255, quiet), OVERS.indexOf(over)])
  bytes.set(last ? [last.from + 1, last.to + 1, last.promote] : [0, 0, 0], 9)
  for (let i = 0; i < 32; i++) bytes[12 + i] = board[i * 2] | (board[i * 2 + 1] << 4)
  return bytes
}

/** Null for anything that could not be a game of chess, since it may come from anyone. */
export function unpackGame(bytes: Uint8Array): Game | null {
  if (bytes.length !== CHESS_BYTES || bytes[0] !== MARK || bytes[5] > 31 || bytes[6] > 64 || bytes[8] >= OVERS.length || bytes[9] > 64 || bytes[10] > 64 || bytes[11] > 5) return null
  const board = new Uint8Array(64)
  const count = new Uint8Array(13)
  for (let i = 0; i < 64; i++) {
    const piece = (bytes[12 + (i >> 1)] >> (i % 2 ? 4 : 0)) & 15
    if (piece > 12) return null
    if (kindOf(piece) === PAWN && (i < 8 || i > 55)) return null
    board[i] = piece
    count[piece]++
  }
  if (count[KING] !== 1 || count[KING + 6] !== 1 || count[PAWN] > 8 || count[PAWN + 6] > 8) return null
  if (count.slice(1, 7).reduce((sum, n) => sum + n) > 16 || count.slice(7).reduce((sum, n) => sum + n) > 16) return null
  const white = (bytes[5] & 16) > 0
  // The side that has just moved can't have left its king to be taken.
  if (attacked(board, kingOf(board, !white), white)) return null
  const skipped = bytes[6] - 1
  if (skipped >= 0 && (skipped >> 3 !== (white ? 2 : 5) || board[skipped] || board[skipped + (white ? 8 : -8)] !== make(PAWN, !white))) return null
  const position = { board, white, castle: bytes[5] & 15, skipped, quiet: bytes[7], ply: (bytes[3] << 8) | bytes[4] }
  // Further on than any game can get, or stuck with no word that it has ended: nobody could play on from either.
  if (position.ply > MOST_PLY || (!OVERS[bytes[8]] && !moves(position).length)) return null
  const last = bytes[9] && bytes[10] ? { from: bytes[9] - 1, to: bytes[10] - 1, promote: bytes[11] } : null
  return { round: (bytes[1] << 8) | bytes[2], position, last, over: OVERS[bytes[8]] }
}

const same = (a: Uint8Array, b: Uint8Array) => a.every((value, i) => value === b[i])

/**
 * Whether a game heard from someone else should replace ours. A later round wins; within a round, one that is exactly
 * one move on must be a move that is allowed; more than that means some were missed, so it is taken on trust.
 */
export function believe(ours: Game, theirs: Game) {
  const rounds = (theirs.round - ours.round) & 0xffff
  if (rounds) return rounds < 0x8000
  const ahead = theirs.position.ply - ours.position.ply
  if (ahead < 0) return false
  if (ahead === 0) return !ours.over && !!theirs.over && same(ours.position.board, theirs.position.board)
  if (ours.over) return false
  if (ahead > 1) return true
  const { last } = theirs
  if (!last) return false
  const move = moves(ours.position, last.from).find(({ to, promote }) => to === last.to && promote === last.promote)
  return !!move && same(after(ours.position, move).board, theirs.position.board)
}
