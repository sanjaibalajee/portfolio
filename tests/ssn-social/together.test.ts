import assert from 'node:assert/strict'
import test from 'node:test'
import { after, believe, freshGame, moves, packGame, squareName, unpackGame, type Game } from '../../lib/ssn-world/common-room-chess'
import { CHESS_SEATS } from '../../lib/ssn-world/common-room-plan'
import { believePins, FIRST_PINS, MOST_PINS, packPins, pinUp, unpackPins } from '../../lib/ssn-world/common-room-pins'
import { believeMatch, freshMatch, miss, packMatch, serve, swing, unpackMatch, windowOf, ballAt, receiver, TO_WIN, type Match } from '../../lib/ssn-world/common-room-pong'
import { Shared, SHELF } from '../../lib/ssn-world/common-room-sync'
import type { Person, Social } from '../../lib/ssn-live/social'
import { pretendCampus } from './friends'

const seated = ({ at, where }: Person) => where === 'common room' && CHESS_SEATS.some(({ x, z }) => Math.hypot(at.x - x, at.z - z) < 0.6)
let clock = 0
const table = (social: Social & { person: Person }) => new Shared<Game>(social, {
  key: SHELF.chess, start: freshGame(0), pack: packGame, unpack: unpackGame, believe, may: seated, mayWe: () => seated(social.person),
}, () => clock)
const play = (shared: Shared<Game>, name: string) => {
  const { position } = shared.state
  const move = moves(position).find(({ from, to }) => squareName(from) + squareName(to) === name)!
  shared.put({ ...shared.state, position: after(position, move), last: move })
}
const sitDown = (social: Social & { person: Person }, side: number) => {
  social.setWhere('common room')
  social.person.at = side < 0 ? { x: -179, z: 176 } : { x: CHESS_SEATS[side].x, z: CHESS_SEATS[side].z }
}

test('two people play chess and a third sees it, even one who comes in late', () => {
  const { join } = pretendCampus()
  const [ann, ben, cat] = [join(5, 'late dosa'), join(6, 'quiet crow'), join(7, 'lost poet')]
  const [a, b] = [table(ann), table(ben)]
  sitDown(ann, 0)
  sitDown(ben, 1)
  play(a, 'e2e4')
  play(b, 'e7e5')
  play(a, 'g1f3')
  assert.equal(b.state.position.ply, 3)
  assert.deepEqual(a.state.position.board, b.state.position.board)
  const c = table(cat)
  sitDown(cat, -1)
  c.read()
  assert.equal(c.state.position.ply, 3)
  play(b, 'b8c6')
  assert.equal(c.state.position.ply, 4)
})

test('someone not at the table cannot touch the game, and what they wrote is put right', () => {
  const { join, shelf } = pretendCampus()
  const [ann, ben, imp] = [join(5, 'a'), join(6, 'b'), join(7, 'c')]
  const [a, b] = [table(ann), table(ben)]
  sitDown(ann, 0)
  sitDown(ben, 1)
  sitDown(imp, -1)
  play(a, 'e2e4')
  clock += 5000
  imp.setShelf(SHELF.chess, packGame(freshGame(60000)))
  assert.equal(a.state.position.ply, 1)
  assert.equal(b.state.position.ply, 1)
  assert.equal(unpackGame(shelf.get(SHELF.chess)!)?.position.ply, 1, 'the shelf holds the true game again')
  imp.setShelf(SHELF.chess, new Uint8Array([1, 2, 3]))
  imp.setShelf(SHELF.chess, new Uint8Array(64).fill(255))
  play(b, 'e7e5')
  assert.equal(a.state.position.ply, 2)
})

test('a false game left on the shelf gives way to the first real move', () => {
  const { join, shelf } = pretendCampus()
  const [ann, ben] = [join(5, 'a'), join(6, 'b')]
  sitDown(ann, 0)
  const a = table(ann)
  play(a, 'd2d4')
  shelf.set(SHELF.chess, packGame(freshGame(60000)))
  sitDown(ben, 1)
  const b = table(ben)
  b.read()
  assert.equal(b.state.round, 60000)
  a.put(a.state)
  assert.equal(b.state.position.ply, 1)
})

test('table tennis: a rally, a miss, a match, and back again', () => {
  let [a, b] = [freshMatch(3), freshMatch(3)]
  const pass = (from: Match, to: Match) => {
    const heard = unpackMatch(packMatch(from))
    assert.ok(heard && believeMatch(to, heard), 'the other side takes it')
    return heard
  }
  assert.equal(serve(a, 1), a, 'not their serve')
  let points = 0
  while (a.phase !== 'over') {
    const server = a.server
    if (server === 0) b = pass((a = serve(a, 0, 0.3)), b)
    else a = pass((b = serve(b, 1, -0.3)), a)
    for (let hits = 0; hits < 5; hits++) {
      const side = receiver(a)!
      const before = side === 0 ? a : b
      assert.equal(swing(before, side, 1 - windowOf(before) * 1.2, 0.5).swing, 'early')
      const { match, swing: how } = swing(before, side, 1 + windowOf(before) * 0.5, 0.5)
      assert.equal(how, 'hit')
      if (side === 0) b = pass((a = match), b)
      else a = pass((b = match), a)
    }
    if (receiver(a) === 0) b = pass((a = miss(a, 0)), b)
    else a = pass((b = miss(b, 1)), a)
    points++
    assert.equal(a.score[0] + a.score[1], points)
  }
  assert.equal(Math.max(...a.score), TO_WIN)
  assert.deepEqual(a.score, b.score)
})

test('the ball stays over the table, clears the net and comes down on the right side', () => {
  const ball = { u: 0, v: 0, y: 0 }
  for (const wall of [false, true]) for (const side of [0, 1] as const) {
    const match = serve({ ...freshMatch(0, wall, side) }, side, 0.8)
    assert.ok(match.stroke)
    const way = side === 0 ? 1 : -1
    let last = Infinity
    for (let t = 0; t <= 1; t += 0.01) {
      ballAt(match, t, ball)
      assert.ok(ball.y > 0 && Math.abs(ball.u) <= 0.62)
      if (!wall && Math.abs(ball.v) < 0.02) assert.ok(ball.y > 0.14, 'over the net')
      if (!wall) assert.ok(ball.v * way <= last + 1e-9)
      else assert.ok(ball.v * way > 0, 'never through the wall')
      last = ball.v * way
    }
    assert.equal(receiver(match), wall ? side : 1 - side)
  }
})

test('the notice board keeps the newest, and rubbish stays off it', () => {
  let board = FIRST_PINS
  for (let i = 0; i < 40; i++) board = pinUp(board, { kind: i % 2 ? 'stamp' : 'note', which: i % 12, x: 2, y: -3, paper: i % 6, lean: 0.5 })
  assert.equal(board.pins.length, MOST_PINS)
  const heard = unpackPins(packPins(board))
  assert.ok(heard && believePins(FIRST_PINS, heard))
  assert.equal(heard.pins.length, MOST_PINS)
  assert.ok(heard.pins.every(({ x, y }) => x === 1 && y === 0))
  assert.equal(unpackPins(new Uint8Array(63).fill(200)), null)
  let kept = 0
  for (let i = 0; i < 5000; i++) {
    const bytes = new Uint8Array(63).map(() => Math.random() * 256)
    bytes[0] = 0xb0
    kept += Number(!!unpackPins(bytes))
  }
  assert.equal(kept, 0)
})
