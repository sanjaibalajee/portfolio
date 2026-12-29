import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { startServer } from '../../scripts/ssn/live-server'
import { CARROM_SEATS, CHESS_SEATS } from '../../lib/ssn-world/common-room-plan'
import { unpackGame } from '../../lib/ssn-world/common-room-chess'
import { SHELF } from '../../lib/ssn-world/common-room-sync'
import { CarromTable, ChessTable, type Desk } from '../../lib/ssn-world/common-room-tables'
import { actAsBrowser, openWorld } from '../ssn/world'

/** Two real clients through the real server, playing at the same tables. */
type World = ReturnType<typeof openWorld>
let server: ReturnType<typeof startServer>
let page: ReturnType<typeof actAsBrowser>
const worlds: World[] = []
const wait = async (what: string, ready: () => unknown, longest = 6000) => {
  const from = Date.now()
  while (!ready()) {
    if (Date.now() - from > longest) assert.fail(`waited too long: ${what}`)
    await new Promise(resolve => setTimeout(resolve, 15))
  }
}
const social = (world: World) => world.live.social
const desk = (world: World): Desk => ({ social: social(world), say() {}, mutter() {}, knock() {}, time: () => world.stage.time })

before(async () => {
  page = actAsBrowser()
  server = startServer({ port: 0, host: '127.0.0.1' })
  const port = await server.ready
  for (let i = 0; i < 4; i++) worlds.push(openWorld(`ws://127.0.0.1:${port}?campus=bcdfg2345`))
  for (const world of worlds) world.player.enabled = true
  await wait('everyone to meet', () => worlds.every(world => social(world).people().length === 4))
})
after(async () => {
  for (const world of worlds) world.stop()
  await server.stop()
  page.restore()
})

test('two people play chess in the common room, and nobody else can touch the board', async () => {
  const [a, b, c] = worlds
  const boards = [new ChessTable(desk(a)), new ChessTable(desk(b))]
  ;[a, b].forEach((world, i) => {
    social(world).setWhere('common room')
    world.player.position.set(CHESS_SEATS[i].x, 0, CHESS_SEATS[i].z)
  })
  await wait('both to be seen sitting', () => boards.every((_, i) => social([a, b][i]).people().filter(person => person.where === 'common room' && Math.abs(person.at.z - CHESS_SEATS[0].z) < 0.3).length === 2))
  boards.forEach((board, i) => board.sit(i as 0 | 1))
  assert.ok(boards[0].opponent && boards[1].opponent)
  assert.ok(boards[0].move(52, 36))
  await wait('white\'s move to arrive', () => boards[1].game.position.ply === 1)
  assert.ok(boards[1].myTurn && boards[1].move(12, 28))
  await wait('the answer', () => boards[0].game.position.ply === 2)

  // Someone outside the room can't write at all; someone inside but not seated is put right by the players.
  assert.equal(social(c).setShelf(SHELF.chess, new Uint8Array(44)), 'not allowed')
  social(c).setWhere('common room')
  c.player.position.set(-179, 0, 176)
  await wait('the third to come in', () => social(a).people().some(person => person.id === social(c).people().find(me => me.me)!.id && person.where === 'common room'))
  await new Promise(resolve => setTimeout(resolve, 300))
  social(c).setShelf(SHELF.chess, new Uint8Array(44).fill(255))
  await wait('the true game to come back', () => {
    const bytes = social(c).shelf(SHELF.chess)
    return bytes && unpackGame(bytes)?.position.ply === 2
  })
  assert.equal(boards[0].game.position.ply, 2)
  assert.equal(boards[1].game.position.ply, 2)
  for (const board of boards) board.dispose()
})

test('one carrom shot ends the same way on both boards', async () => {
  const [a, b] = worlds
  const boards = [new CarromTable(desk(a)), new CarromTable(desk(b))]
  ;[a, b].forEach((world, i) => world.player.position.set(CARROM_SEATS[i].x, 0, CARROM_SEATS[i].z))
  await wait('both to change seats', () => [a, b].every(world => social(world).people().filter(person => Math.abs(person.at.x - CARROM_SEATS[0].x) < 0.3).length === 2))
  boards.forEach((board, i) => board.sit(i as 0 | 1))
  boards[0].setAim({ angle: 0.03, power: 0.95 })
  assert.ok(boards[0].shoot())
  await wait('the shot to arrive', () => boards[1].rolling)
  for (let i = 0; i < 1200; i++) for (const board of boards) board.update(1 / 60)
  assert.ok(boards.every(board => !board.rolling && board.rack.shot === 1))
  assert.deepEqual([...boards[0].rack.coins], [...boards[1].rack.coins])
  assert.deepEqual([...boards[0].shown.slice(0, 38)], [...boards[1].shown.slice(0, 38)])
  for (const board of boards) board.dispose()
})

test('nobody is drawn to or from a hostel room, though all of them are at the same spot', async () => {
  const [a, b, c] = worlds
  const seen = (world: World, of: World) => world.stage.remotes.has(social(of).people().find(person => person.me)!.id)
  for (const world of [a, b, c]) social(world).setWhere('campus')
  await new Promise(resolve => setTimeout(resolve, 400))
  await wait('all three to be out in the open', () => seen(a, b) && seen(b, a) && seen(c, a) && seen(c, b) && seen(b, c) && seen(a, c))
  social(a).setWhere('my room')
  await wait('the door to close', () => !seen(b, a) && !seen(c, a) && !seen(a, b) && !seen(a, c))
  assert.ok(seen(b, c), 'the others still see each other')
  social(b).setWhere('my room')
  await wait('the other door to close', () => !seen(c, b))
  for (const world of [a, b]) world.player.position.set(3, 0, 3)
  await new Promise(resolve => setTimeout(resolve, 500))
  assert.ok(!seen(a, b) && !seen(b, a), 'two rooms are two rooms')
  assert.deepEqual(social(c).people().filter(person => person.where === 'my room').map(({ at }) => [at.x, at.z]), [[0, 0], [0, 0]], 'and where they stand is not told')
  for (const world of [a, b]) social(world).setWhere('campus')
  await wait('both to come back out', () => seen(a, b) && seen(b, a) && seen(c, a))
})

test('markup travels as plain words, and three reports quieten someone', async () => {
  const [a, b, c, d] = worlds
  // Only people on different addresses, a minute into their visit, count as separate reports.
  let home = 0
  for (const person of server.rooms.get('bcdfg2345')!.people.values()) Object.assign(person, { address: `home ${home++}`, joinedAt: 0 })
  const text = '<img src=x onerror=alert(1)> hello'
  const heard = [b, c, d].map(world => {
    const lines: { id: number; from: number; name: string; text: string; reach: 'near' | 'all'; at: number }[] = []
    social(world).onLine(line => void lines.push(line))
    return lines
  })
  assert.equal(social(a).say(text, 'all'), 'sent')
  await wait('everyone to hear it', () => heard.every(lines => lines.length))
  for (const [line] of heard) assert.equal(line.text, text)
  ;[b, c, d].forEach((world, i) => social(world).report(heard[i][0]))
  let turn = 0
  await wait('the reports to count', () => {
    // Letters only: a long number would be turned away as somebody's phone number.
    turn++
    return social(a).say(`still here ${'abcdefghij'[turn % 10]}${'klmnopqrst'[Math.floor(turn / 10) % 10]}`, 'all') === 'muted'
  }, 9000)
  assert.notEqual(social(a).say('hi', 'all'), 'muted', 'the ready-made lines still work')
})
