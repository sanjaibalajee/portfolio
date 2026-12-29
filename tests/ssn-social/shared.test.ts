/** What happens to a move the server never took: everybody ends up with the same board. */
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type { WebSocket } from 'ws'
import type { Social } from '../../lib/ssn-live/social'
import { ChessTable, type Desk } from '../../lib/ssn-world/common-room-tables'
import { freshGame, packGame } from '../../lib/ssn-world/common-room-chess'
import { CHESS_SEATS } from '../../lib/ssn-world/common-room-plan'
import { SHELF } from '../../lib/ssn-world/common-room-sync'
import { startServer } from '../../scripts/ssn/live-server'
import { until } from '../ssn/visitor'
import { actAsBrowser, openWorld } from '../ssn/world'
import { pretendCampus } from './friends'

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const desk = (social: Social): Desk => ({ social, say() {}, mutter() {}, knock() {}, time: () => 0 })
const [E2, E4, D2, D4, E7, E5] = [52, 36, 51, 35, 12, 28]
let server: ReturnType<typeof startServer>
let page: ReturnType<typeof actAsBrowser>
let base = ''
const worlds: ReturnType<typeof openWorld>[] = []
/** In the order they were opened. */
const sockets: WebSocket[] = []
before(async () => {
  page = actAsBrowser()
  globalThis.WebSocket = new Proxy(globalThis.WebSocket, {
    construct(Real, [url]) {
      const socket = new Real(url)
      sockets.push(socket as unknown as WebSocket)
      return socket
    },
  })
  server = startServer({ port: 0, host: '127.0.0.1' })
  base = `ws://127.0.0.1:${await server.ready}?campus=bcdfg2345`
  for (let i = 0; i < 2; i++) worlds.push(openWorld(base))
  await until(() => worlds.every(({ live }) => live.online === 2))
})
after(async () => {
  worlds.forEach(world => world.stop())
  await server.stop()
  page.restore()
})

test('a write that could not be sent changes nothing here either', () => {
  const social = pretendCampus().join(1, 'a')
  social.setWhere('common room')
  Object.assign(social.person.at, CHESS_SEATS[0])
  const table = new ChessTable(desk(social))
  table.sit(0)
  const { setShelf } = social
  for (const answer of ['too fast', 'not allowed'] as const) {
    social.setShelf = () => answer
    assert.equal(table.move(E2, E4), false)
    assert.equal(table.game.position.ply, 0)
  }
  social.setShelf = setShelf
  assert.ok(table.move(E2, E4))
  assert.equal(table.game.position.ply, 1)
})

test('a move the server refuses is taken back, and the game goes on from the true board', async () => {
  const [a, b] = worlds
  const socials = [a, b].map(({ live }) => live.social)
  for (const [i, world] of [a, b].entries()) {
    socials[i].setWhere('common room')
    world.player.enabled = true
    world.player.position.set(CHESS_SEATS[i].x, 0, CHESS_SEATS[i].z)
  }
  await until(() => socials.every(social => social.people().filter(({ at }) => Math.abs(at.z - CHESS_SEATS[0].z) < 0.3).length === 2))
  const tables = socials.map(social => new ChessTable(desk(social)))
  tables.forEach((table, i) => table.sit(i as 0 | 1))
  assert.ok(tables[0].move(E2, E4))
  await until(() => tables[1].game.position.ply === 1)
  await wait(1600)
  // White's page believes it is still its turn, and plays again.
  const mistaken = new ChessTable(desk(socials[0]))
  mistaken.sit(0)
  mistaken.shared.read()
  mistaken.shared.state = { ...mistaken.game, position: { ...freshGame(0).position } }
  mistaken.shared.state.round = tables[0].game.round
  socials[1].setShelf(SHELF.chess, packGame({ ...tables[1].game }))
  assert.ok(tables[1].move(E7, E5))
  assert.ok(mistaken.move(D2, D4))
  await until(() => [mistaken, ...tables].every(table => table.game.position.ply === 2), 3000)
  assert.deepEqual(mistaken.game.position.board, tables[1].game.position.board)
  assert.ok(mistaken.myTurn && mistaken.move(D2, D4), 'and can be played on')
  await until(() => tables[1].game.position.ply === 3)
})

test('a line that dies in the middle of a move, at once or without a word', { timeout: 40_000 }, async () => {
  const [a, b] = worlds
  const tables = worlds.map(({ live }) => new ChessTable(desk(live.social)))
  const step = setInterval(() => tables.forEach(table => table.update(0)), 50)
  tables.forEach((table, i) => {
    table.shared.read()
    table.sit(i as 0 | 1)
  })
  const agree = (ply: number) => {
    const [white, black] = tables.map(({ game }) => [...packGame(game)].join())
    return white === black && tables[0].game.position.ply === ply
  }
  const isBack = ({ live }: typeof a, had: number) => () => sockets.length > had && live.status === 'on'
  try {
    tables[0].again()
    await until(() => agree(0))
    assert.ok(tables[0].move(E2, E4))
    sockets[0].terminate()
    await until(isBack(a, 2), 10_000)
    await until(() => agree(1), 2000)

    // Still open as far as anyone can tell, with nothing getting through either way.
    sockets[1].pause()
    sockets[1].send = () => {}
    assert.ok(tables[1].move(E7, E5))
    await until(isBack(b, 3), 15_000)
    await until(() => agree(2), 2000)
  } finally {
    clearInterval(step)
    tables.forEach(table => table.dispose())
  }
})

test('a refused shelf that was never written means an empty table', () => {
  const social = pretendCampus().join(1, 'a')
  social.setWhere('common room')
  let correct: (bytes: Uint8Array) => void = () => {}
  social.onShelf = listener => {
    correct = bytes => listener(SHELF.chess, bytes, -1)
    return () => {}
  }
  const table = new ChessTable(desk(social))
  table.sit(0)
  assert.ok(table.move(E2, E4))
  correct(new Uint8Array())
  assert.equal(table.game.position.ply, 0)
})
