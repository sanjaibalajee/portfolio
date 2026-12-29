import assert from 'node:assert/strict'
import test from 'node:test'
import { badMove } from '../../lib/ssn-world/common-room-chess'
import { badShot, isOut, QUEEN } from '../../lib/ssn-world/common-room-carrom'
import { CARROM_SEATS, CHESS_SEATS, PONG_ENDS } from '../../lib/ssn-world/common-room-plan'
import { CarromTable, ChessTable, PongTable, type Desk } from '../../lib/ssn-world/common-room-tables'
import { createSolo, socialIn } from '../../lib/ssn-world/company-solo'
import { windowOf } from '../../lib/ssn-world/common-room-pong'
import type { Social } from '../../lib/ssn-live/social'
import { pretendCampus } from './friends'

const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
const desk = (social: Social, seed = 3) => {
  const heard: string[] = []
  let clock = 0
  const made: Desk & { heard: string[]; tick: (delta: number) => void } = {
    social, heard, time: () => clock, say: text => void heard.push(text), mutter: (_, line) => void heard.push(line), knock() {}, random: dice(seed), tick: delta => void (clock += delta),
  }
  return made
}
const alone = () => {
  const social = createSolo({ player: { position: { x: -179, y: 0, z: 178 } } } as unknown as Parameters<typeof createSolo>[0])
  social.setWhere('common room')
  return social
}

test('with no server at all there is still a you, and talking to nobody is fine', () => {
  const social = alone()
  assert.equal(social.together, false)
  assert.equal(social.people().length, 1)
  assert.equal(social.say('hi', 'all'), 'alone')
  assert.equal(social.lines().length, 1)
  assert.equal(social.setShelf(0, new Uint8Array(3)), 'sent')
  // What a part that failed to start looks like from outside.
  const nothing: object = new Proxy(() => {}, { get: () => nothing, apply: () => nothing })
  assert.equal(socialIn(nothing as { social: Social }), null)
})

test('alone, a whole game of chess can be played against the regular, on either side', () => {
  for (const side of [0, 1] as const) {
    const now = desk(alone(), 5 + side)
    const table = new ChessTable(now)
    table.sit(side)
    const next = dice(8 + side)
    let mine = 0
    for (let beat = 0; beat < 60_000 && !table.game.over; beat++) {
      now.tick(0.25)
      table.update(0.25)
      if (!table.myTurn) continue
      const move = badMove(table.game.position, next)!
      assert.ok(table.move(move.from, move.to, move.promote))
      mine++
    }
    assert.ok(table.game.over, 'it ends')
    assert.ok(mine > 5 && now.heard.length > 1)
    assert.equal(table.move(52, 36), false)
    table.again()
    assert.equal(table.game.over, '')
    table.dispose()
  }
})

test('the regular lets you take a move back, a person does not', () => {
  const now = desk(alone())
  const table = new ChessTable(now)
  table.sit(0)
  assert.ok(!table.move(12, 28), 'not your pieces')
  for (const [from, to] of [[52, 36], [51, 35]]) {
    assert.ok(table.move(from, to))
    for (let i = 0; i < 40 && !table.myTurn; i++) table.update(0.25)
  }
  assert.ok(table.canTakeBack)
  table.takeBack()
  assert.equal(table.game.position.ply, 2)
  assert.ok(table.myTurn)
  assert.ok(table.move(50, 34))
})

test('alone, a whole board of carrom can be played', () => {
  const now = desk(alone(), 21)
  const table = new CarromTable(now)
  table.sit(0)
  const next = dice(4)
  let shots = 0
  for (let beat = 0; beat < 400_000 && table.rack.won < 0; beat++) {
    table.update(1 / 20)
    assert.ok(table.shown.every(Number.isFinite))
    if (!table.myTurn) continue
    table.setAim(badShot(table.rack, next))
    assert.ok(table.shoot())
    assert.ok(!table.shoot(), 'one shot at a time')
    shots++
  }
  assert.ok(table.rack.won >= 0 && shots > 5)
  for (let i = 0; i < 400; i++) table.update(1 / 20)
  assert.ok(isOut(table.rack, QUEEN))
  table.again()
  assert.equal(table.rack.won, -1)
})

/** Plays the ball at the right moment, give or take. */
const hitter = (table: PongTable, skill: () => number) => {
  const { match, side } = table
  if (match.phase === 'waiting' && table.myServe) return table.press()
  if (table.offer !== 'hit' || !match.stroke) return
  const share = ((table as unknown as { flown: number }).flown * 1000) / match.stroke.ms
  void side
  if (share > 1 + windowOf(match) * skill()) table.press()
}

test('alone, the wall sends the ball back until you miss', () => {
  let best = 0
  const now = desk(alone())
  const table = new PongTable(now, rally => (best = rally))
  table.join(0)
  assert.ok(table.match.wall)
  assert.equal(table.offer, 'serve')
  let misses = 0
  for (let beat = 0; beat < 60 * 60 * 3 && misses < 3; beat++) {
    const before = table.match.phase
    table.update(1 / 60)
    if (before === 'rally' && table.match.phase === 'waiting') misses++
    hitter(table, () => (table.match.hits > 6 ? 9 : -0.4))
    assert.ok(Number.isFinite(table.ball.u + table.ball.v + table.ball.y))
  }
  assert.equal(misses, 3)
  assert.equal(best, 6)
  // Swinging wildly gets you nowhere, politely.
  for (let i = 0; i < 60 * 20; i++) {
    table.press()
    table.update(1 / 60)
    assert.ok(table.match.phase !== 'rally' || table.match.hits < 4, `${table.match.hits} hits`)
  }
})

test('two people play a match of table tennis to the end, with the line between them taking its time', () => {
  const { join } = pretendCampus()
  const [ann, ben] = [join(5, 'late dosa'), join(6, 'quiet crow')]
  for (const [person, end] of [[ann, 0], [ben, 1]] as const) {
    person.setWhere('common room')
    person.person.at = { x: PONG_ENDS[end].x, z: PONG_ENDS[end].z }
  }
  const [a, b] = [new PongTable(desk(ann, 5)), new PongTable(desk(ben, 6))]
  a.join(0)
  b.join(1)
  const next = dice(12)
  let points = -1
  for (let beat = 0; beat < 60 * 60 * 12 && a.match.phase !== 'over'; beat++) {
    a.update(1 / 60)
    b.update(1 / 60)
    for (const table of [a, b]) hitter(table, () => (next() < 0.002 ? 9 : next() - 0.5 + (table.match.hits > 9 ? 5 : 0)))
    points = a.match.score[0] + a.match.score[1]
  }
  assert.equal(a.match.phase, 'over')
  assert.ok(!a.match.wall && points >= 7)
  assert.deepEqual(a.match.score, b.match.score)
  for (let i = 0; i < 60; i++) a.update(1 / 60)
  a.press()
  assert.equal(b.match.phase, 'waiting')
})

test('two people play carrom and see the same board', () => {
  const { join } = pretendCampus()
  const [ann, ben] = [join(5, 'a'), join(6, 'b')]
  const tables = [ann, ben].map((person, side) => {
    person.setWhere('common room')
    person.person.at = { x: CARROM_SEATS[side].x, z: CARROM_SEATS[side].z }
    const table = new CarromTable(desk(person, 30 + side))
    return table
  })
  tables.forEach((table, side) => table.sit(side as 0 | 1))
  const next = dice(40)
  for (let beat = 0; beat < 9000; beat++) {
    for (const table of tables) {
      table.update(1 / 30)
      if (!table.myTurn) continue
      table.setAim(badShot(table.rack, next))
      table.shoot()
    }
  }
  assert.ok(tables[0].rack.shot > 8)
  for (let i = 0; i < 300; i++) tables.forEach(table => table.rolling && table.update(1 / 30))
  assert.deepEqual([...tables[0].rack.coins], [...tables[1].rack.coins])
})

test('someone sitting down opposite takes over from the regular', () => {
  const { join } = pretendCampus()
  const [ann, ben] = [join(5, 'a'), join(6, 'b')]
  ann.setWhere('common room')
  ann.person.at = CHESS_SEATS[0]
  const now = desk(ann)
  const table = new ChessTable(now)
  table.sit(0)
  table.move(52, 36)
  ben.setWhere('common room')
  ben.person.at = CHESS_SEATS[1]
  for (let i = 0; i < 100; i++) table.update(0.25)
  assert.equal(table.game.position.ply, 1, 'the regular leaves it to them')
  const other = new ChessTable(desk(ben))
  other.shared.read()
  other.sit(1)
  assert.ok(other.move(12, 28))
  assert.equal(table.game.position.ply, 2)
})
