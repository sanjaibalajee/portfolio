/** Whatever happens to a move on its way, both players and everyone watching end up looking at the same board. */
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { after, freshGame, moves, packGame } from '../../lib/ssn-world/common-room-chess'
import { packRack } from '../../lib/ssn-world/common-room-carrom'
import { packMatch } from '../../lib/ssn-world/common-room-pong'
import { believePins } from '../../lib/ssn-world/common-room-pins'
import { CARROM_SEATS, CHESS_SEATS, PONG_ENDS } from '../../lib/ssn-world/common-room-plan'
import { Shared, SHELF } from '../../lib/ssn-world/common-room-sync'
import { CarromTable, ChessTable, PongTable } from '../../lib/ssn-world/common-room-tables'
import { openRoom } from './line'

const [E2, E4, D2, D4, G1, F3, E7, E5, D7, D5] = [52, 36, 51, 35, 62, 45, 12, 28, 11, 27]
/** "Within a couple of seconds." */
const SOON = 2000
const CORNER = { x: -179, z: 176 }
let open: ReturnType<typeof openRoom> | null = null
afterEach(() => {
  open?.done()
  open = null
})

function atChess(watcher = true) {
  const place = (open = openRoom())
  const [a, b, c] = [place.join('white', CHESS_SEATS[0]), place.join('black', CHESS_SEATS[1]), place.join('watcher', watcher ? CORNER : { x: -178, z: 176 })]
  place.pass(400)
  const boards = [a, b, c].map(page => {
    const table = new ChessTable(page.desk)
    page.tables.push(table)
    return table
  })
  boards[0].sit(0)
  boards[1].sit(1)
  place.pass(2000)
  const onTable = () => place.room.memory().shelf[SHELF.chess] ?? packGame(freshGame(0))
  const agree = (ply?: number) => {
    for (const [i, board] of boards.entries()) assert.deepEqual([...packGame(board.game)], [...onTable()], `${['white', 'black', 'the watcher'][i]} at ply ${board.game.position.ply}`)
    if (ply !== undefined) assert.equal(boards[0].game.position.ply, ply)
  }
  return { ...place, a, b, c, boards, white: boards[0], black: boards[1], agree }
}

test('a flood of lamps does not cost a move', () => {
  const { a, white, pass, agree } = atChess()
  let sent = 0
  while (a.social.setShelf(SHELF.lamps, Uint8Array.of(0x1a, 0, sent, sent % 4)) === 'sent') sent++
  assert.ok(sent > 5 && sent < 20)
  assert.ok(white.move(E2, E4))
  pass(SOON)
  agree(1)
})

test('nor when a stuck line lets go of all of it at once', () => {
  const { a, white, pass, agree } = atChess()
  a.blocked = true
  for (let i = 0; i < 12; i++) {
    a.social.setShelf(SHELF.lamps, Uint8Array.of(0x1a, 0, i, i % 4))
    pass(200)
  }
  assert.ok(white.move(E2, E4))
  a.blocked = false
  pass(SOON)
  agree(1)
})

test('a move in excess of what the server reads at all is still answered, and can be made again', () => {
  const { a, white, black, pass, agree } = atChess()
  for (let i = 0; i < 65; i++) a.locate(true)
  assert.ok(white.move(E2, E4))
  pass(SOON)
  agree(0)
  assert.ok(white.move(E2, E4))
  pass(SOON)
  agree(1)
  assert.ok(black.move(E7, E5))
  pass(SOON)
  agree(2)
})

test('a move from a page that has missed something gives way to the true board', () => {
  const { white, black, pass, agree } = atChess()
  assert.ok(white.move(E2, E4))
  pass(500)
  assert.ok(black.move(E7, E5))
  pass(500)
  black.shared.state = { ...white.game, position: { ...white.game.position, white: false, ply: 1 } }
  assert.ok(black.move(D7, D5))
  pass(SOON)
  agree(2)
  assert.ok(white.move(G1, F3))
  pass(SOON)
  agree(3)
})

test('two games that have parted, each odd to the other, become one again', () => {
  const { white, black, pass, agree } = atChess()
  assert.ok(white.move(E2, E4))
  pass(500)
  // Black has somehow seen another first move, and answers that.
  const queens = moves(freshGame(0).position, D2).find(({ to }) => to === D4)
  assert.ok(queens)
  black.shared.state = { ...freshGame(0), position: after(freshGame(0).position, queens), last: queens }
  assert.ok(black.move(E7, E5))
  pass(SOON)
  agree(1)
  assert.ok(black.move(E7, E5), 'the same move, made on the true board')
  pass(SOON)
  agree(2)
})

test('a line cut in the middle of a move: whoever comes back shows the others, or is shown', () => {
  for (const lost of ['the move', 'the answer', 'nothing yet'] as const) {
    const { a, white, black, pass, agree } = atChess()
    if (lost === 'nothing yet') a.dead = true
    const moved = white.move(E2, E4)
    assert.equal(moved, lost !== 'nothing yet', 'what can\'t be sent isn\'t played')
    if (lost === 'the answer') pass(60)
    a.cut()
    pass(600)
    a.connect()
    pass(SOON)
    agree(moved ? 1 : 0)
    if (!moved) assert.ok(white.move(E2, E4))
    pass(500)
    assert.ok(black.move(E7, E5))
    pass(SOON)
    agree(2)
    open?.done()
  }
})

test('both go on alone while the server is away, and it comes back knowing nothing', () => {
  const { a, b, c, room, white, black, pass, agree } = atChess()
  assert.ok(white.move(E2, E4))
  pass(500)
  assert.ok(black.move(E7, E5))
  pass(500)
  for (const page of [a, b, c]) page.cut()
  assert.ok(white.move(D2, D4))
  pass(5000)
  delete room.memory().shelf[SHELF.chess]
  for (const page of [c, b, a]) page.connect()
  pass(SOON + 2500)
  agree()
  assert.ok(white.game.position.ply >= 3, 'the game further on is the one kept')
})

test('two moves at once, before the pages know of each other', () => {
  const { a, b, white, black, pass, agree } = atChess()
  // Both have come back this moment and take the seat opposite to be a regular's.
  for (const page of [a, b]) page.cut()
  pass(4000)
  for (const page of [a, b]) page.connect()
  pass(SOON + 2500)
  agree()
  // And both ask for a new game in the same instant.
  white.again()
  black.again()
  pass(SOON)
  agree(0)
  assert.ok(white.move(E2, E4))
  pass(SOON)
  agree(1)
})

test('muting whoever sits opposite costs neither of them a move', () => {
  const { a, b, white, black, pass, agree } = atChess()
  assert.ok(white.move(E2, E4))
  pass(1200)
  a.social.mute(b.person!.ref)
  assert.deepEqual(a.social.people().find(({ ref }) => ref === b.person!.ref)?.at, { x: 0, z: 0 }, 'they are out of sight')
  assert.ok(white.opponent, 'and still in their seat')
  assert.ok(black.move(E7, E5))
  pass(SOON)
  agree(2)
  assert.ok(white.move(D2, D4))
  pass(SOON)
  agree(3)
  // Getting up still counts as getting up.
  b.spot = CORNER
  pass(500)
  assert.equal(white.opponent, null)
  open?.done()

  const place = (open = openRoom())
  const seats = CARROM_SEATS.slice(0, 2).map((seat, i) => place.join(`c${i}`, seat))
  place.pass(400)
  const racks = seats.map(page => {
    const rack = new CarromTable(page.desk)
    page.tables.push(rack)
    return rack
  })
  racks.forEach((rack, i) => rack.sit(i as 0 | 1))
  place.pass(2000)
  assert.ok(racks[0].shoot())
  place.pass(6500)
  const next = racks[0].myTurn ? 0 : 1
  seats[1 - next].social.mute(seats[next].person!.ref)
  assert.ok(racks[next].shoot())
  place.pass(6500)
  for (const { rack } of racks) {
    assert.equal(rack.shot, 2)
    assert.deepEqual([...packRack(rack)], [...place.room.memory().shelf[SHELF.carrom]])
  }
})

test('two hands on the light switch', () => {
  const place = (open = openRoom())
  const pages = [place.join('a', CORNER), place.join('b', { x: -178, z: 176 }), place.join('c', { x: -177, z: 176 })]
  place.pass(400)
  type Dimmed = { serial: number; level: number }
  const lamps = pages.map(({ social }) => new Shared<Dimmed>(social, {
    key: SHELF.lamps, start: { serial: 0, level: 0 }, may: () => true, mayWe: () => false, believe: believePins,
    pack: ({ serial, level }) => Uint8Array.of(0x1a, serial >> 8, serial & 255, level), unpack: bytes => (bytes.length === 4 ? { serial: (bytes[1] << 8) | bytes[2], level: bytes[3] } : null),
  }))
  lamps[0].put({ serial: 1, level: 1 })
  lamps[1].put({ serial: 1, level: 2 })
  place.pass(SOON)
  const level = place.room.memory().shelf[SHELF.lamps][3]
  assert.deepEqual(lamps.map(({ state }) => state.level), [level, level, level])
  // One of them is thrown while the line is down.
  pages[0].cut()
  lamps[0].put({ serial: 2, level: 3 })
  place.pass(500)
  pages[0].connect()
  place.pass(SOON)
  assert.equal(lamps[0].state.level, place.room.memory().shelf[SHELF.lamps][3])
})

test('carrom and table tennis keep in step the same way', () => {
  const place = (open = openRoom())
  const { room, pass } = place
  const pages = CARROM_SEATS.slice(0, 2).map((seat, i) => place.join(`c${i}`, seat))
  const ends = PONG_ENDS.map((end, i) => place.join(`p${i}`, end))
  pass(400)
  const racks = pages.map(page => new CarromTable(page.desk))
  racks.forEach((rack, i) => pages[i].tables.push(rack))
  const bats = ends.map(page => new PongTable(page.desk))
  bats.forEach((bat, i) => ends[i].tables.push(bat))
  racks.forEach((rack, i) => rack.sit(i as 0 | 1))
  bats.forEach((bat, i) => bat.join(i as 0 | 1))
  pass(2500)
  const agree = () => {
    const { shelf } = room.memory()
    for (const { rack } of racks) assert.deepEqual([...packRack(rack)], [...(shelf[SHELF.carrom] ?? packRack(rack))])
    for (const { match } of bats) assert.deepEqual([...packMatch(match)], [...shelf[SHELF.pong]])
  }
  agree()
  for (const page of [pages[0], ends[0]]) for (let i = 0; i < 65; i++) page.locate(true)
  assert.ok(racks[0].shoot())
  bats.forEach(bat => bat.press())
  pass(8000)
  agree()
  // Both ends speak at once.
  bats.forEach(bat => bat.press())
  pages[0].cut()
  ends[1].cut()
  pass(1000)
  pages[0].connect()
  ends[1].connect()
  pass(8000)
  agree()
})

test('any mixture of moves, floods, stalls and cuts ends in one board', () => {
  for (let seed = 1; seed <= 15; seed++) {
    const { a, b, c, boards, pass, agree } = atChess()
    let turn = seed
    const random = () => ((turn = (turn * 48271) % 2147483647) / 2147483647)
    const pages = [a, b, c]
    for (let step = 0; step < 60; step++) {
      const i = Math.floor(random() * 3)
      const [page, act] = [pages[i], random()]
      page.lag = 20 + Math.floor(random() * 300)
      if (act < 0.5) {
        const board = boards[Math.floor(random() * 2)]
        const from = Array.from({ length: 64 }, (_, square) => square).filter(square => board.legal(square).length)
        const [move] = from.length ? board.legal(from[Math.floor(random() * from.length)]) : []
        if (move) board.move(move.from, move.to, move.promote)
      } else if (act < 0.6) for (let k = 0; k < 12; k++) page.social.setShelf(SHELF.lamps, Uint8Array.of(0x1a, 0, step, k % 4))
      else if (act < 0.65) for (let k = 0; k < 65; k++) page.locate(true)
      else if (act < 0.75) page.blocked = !page.blocked
      else if (act < 0.85 && page.on) page.cut()
      else if (!page.on) page.connect()
      else if (act > 0.98) boards[i % 2].again()
      pass(Math.floor(random() * 700))
    }
    // What was held up may still be more than the server puts up with, and then they have to come back once more.
    for (const wait of [1000, SOON + 2500]) {
      for (const page of pages) {
        page.blocked = false
        page.lag = 60
        if (!page.on) page.connect()
      }
      pass(wait)
    }
    try {
      agree()
    } catch (error) {
      throw new Error(`seed ${seed}`, { cause: error })
    }
    open?.done()
  }
})
