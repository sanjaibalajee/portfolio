import assert from 'node:assert/strict'
import test from 'node:test'
import {
  after, badMove, believe, freshGame, inCheck, kindOf, moves, opening, packGame, squareName, unpackGame, verdict, type Move, type Position,
} from '../../lib/ssn-world/common-room-chess'

/** Reads the usual one-line notation for a position. */
function read(text: string): Position {
  const [rows, turn, castle, skipped, quiet = '0'] = text.split(' ')
  const board = new Uint8Array(64)
  let i = 0
  for (const letter of rows.replaceAll('/', '')) {
    if (/\d/.test(letter)) i += Number(letter)
    else board[i++] = ' pnbrqk'.indexOf(letter.toLowerCase()) + (letter === letter.toLowerCase() ? 6 : 0)
  }
  const square = (name: string) => (name === '-' ? -1 : (8 - Number(name[1])) * 8 + 'abcdefgh'.indexOf(name[0]))
  return { board, white: turn === 'w', castle: [...'KQkq'].reduce((sum, letter, k) => sum + (castle.includes(letter) ? 1 << k : 0), 0), skipped: square(skipped), quiet: Number(quiet), ply: 20 }
}
function count(position: Position, depth: number): number {
  const all = moves(position)
  return depth === 1 ? all.length : all.reduce((sum, move) => sum + count(after(position, move), depth - 1), 0)
}
const play = (position: Position, ...names: string[]) => names.reduce((now, name) => {
  const move = moves(now).find(({ from, to }) => squareName(from) + squareName(to) === name)
  assert.ok(move, `${name} is allowed`)
  return after(now, move)
}, position)
const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647

test('it finds exactly the moves the rules allow (known counts)', () => {
  assert.deepEqual([1, 2, 3].map(depth => count(opening(), depth)), [20, 400, 8902])
  // Castling, taking in passing and pins all at once.
  const busy = read('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -')
  assert.deepEqual([1, 2].map(depth => count(busy, depth)), [48, 2039])
  assert.deepEqual([1, 2, 3, 4].map(depth => count(read('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -'), depth)), [14, 191, 2812, 43238])
  // Every kind of promotion.
  assert.deepEqual([1, 2, 3].map(depth => count(read('n1n5/PPPk4/8/8/8/8/4Kppp/5N1N b - -'), depth)), [24, 496, 9483])
})

test('mate, stalemate and draws are called', () => {
  assert.equal(verdict(play(opening(), 'f2f3', 'e7e5', 'g2g4', 'd8h4')), 'black wins')
  assert.equal(verdict(play(opening(), 'e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7')), 'white wins')
  assert.equal(verdict(read('7k/5Q2/6K1/8/8/8/8/8 b - -')), 'stalemate')
  assert.equal(verdict(read('7k/8/6K1/8/8/8/8/2B5 b - -')), 'too little left')
  assert.equal(verdict(read('7k/8/6K1/8/8/8/P7/2B5 b - -')), '')
  assert.equal(verdict(read('7k/8/6K1/8/8/8/8/R7 w - - 100')), 'fifty quiet moves')
})

test('the king may not castle out of, through or into check', () => {
  const castles = (text: string) => moves(read(text)).filter(({ from, to }) => from === 60 && Math.abs(to - from) === 2).map(({ to }) => squareName(to))
  assert.deepEqual(castles('4k3/8/8/8/8/8/8/R3K2R w KQ -').sort(), ['c1', 'g1'])
  assert.deepEqual(castles('4kr2/8/8/8/8/8/8/R3K2R w KQ -'), ['c1'])
  assert.deepEqual(castles('4r1k1/8/8/8/8/8/8/R3K2R w KQ -'), [])
  // The rook may pass an attacked square; the king may not.
  assert.deepEqual(castles('1r2k3/8/8/8/8/8/8/R3K3 w Q -'), ['c1'])
  assert.deepEqual(castles('4k3/8/8/8/8/8/8/R3K2R w - -'), [])
})

test('the regular plays only allowed moves, finishes games, and is bad at it', () => {
  const next = dice(7)
  let lost = 0
  for (let round = 0; round < 12; round++) {
    let position = opening()
    for (let turn = 0; turn < 400 && !verdict(position); turn++) {
      let move: Move | null
      if (position.white) {
        // A careful beginner: takes the best thing that isn't defended, mates when it can.
        const all = moves(position)
        const worth = [0, 1, 3, 3, 5, 9, 0]
        const score = (option: Move) => {
          const then = after(position, option)
          if (verdict(then) === 'white wins') return 1000
          if (verdict(then)) return -50
          const risk = Math.max(0, ...moves(then).map(({ to }) => worth[kindOf(then.board[to])]))
          return worth[kindOf(position.board[option.to])] * 1.1 + (option.promote === 5 ? 9 : 0) - risk + (inCheck(then) ? 0.3 : 0) + next() * 0.2 + (kindOf(position.board[option.from]) === 1 ? 0.15 : 0)
        }
        move = all.map(option => ({ option, value: score(option) })).sort((a, b) => b.value - a.value)[0].option
      } else {
        move = badMove(position, next)
        assert.ok(move && moves(position).some(({ from, to, promote }) => from === move!.from && to === move!.to && promote === move!.promote))
      }
      position = after(position, move)
    }
    const end = verdict(position)
    assert.notEqual(end, 'black wins')
    lost += Number(end === 'white wins')
  }
  assert.ok(lost >= 5, `lost ${lost} of 12`)
})

test('a game survives the trip, and nonsense does not get in', () => {
  const next = dice(99)
  let game = freshGame(3)
  for (let turn = 0; turn < 120; turn++) {
    const all = moves(game.position)
    if (!all.length) break
    const move = all[Math.floor(next() * all.length)]
    const position = after(game.position, move)
    const heard = unpackGame(packGame({ ...game, position, last: move }))
    assert.deepEqual(heard, { ...game, position, last: move })
    assert.ok(believe(game, heard!))
    assert.ok(!believe(heard!, game))
    game = heard!
  }
  let accepted = 0
  for (let i = 0; i < 20000; i++) {
    const bytes = i % 2 ? packGame(game) : new Uint8Array(44)
    for (let k = 0; k < (i % 2 ? 3 : 44); k++) bytes[Math.floor(next() * 44)] = Math.floor(next() * 256)
    const heard = unpackGame(bytes)
    if (!heard) continue
    accepted++
    // Whatever is let through can be played on without a crash.
    moves(heard.position)
    verdict(heard.position)
  }
  assert.ok(accepted < 10000)
  assert.equal(unpackGame(new Uint8Array(0)), null)
})

test('a cheat cannot move a piece where it does not go', () => {
  const ours = freshGame(1)
  const position = after(ours.position, { from: 59, to: 11, promote: 0 })
  const theirs = unpackGame(packGame({ ...ours, position, last: { from: 59, to: 11, promote: 0 } }))
  assert.ok(theirs && !believe(ours, theirs))
})
