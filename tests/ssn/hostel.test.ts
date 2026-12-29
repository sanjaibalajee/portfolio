/** Many people behind one address: they all get in somewhere, and nobody hammers the door. */
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { Lobby } from '../../lib/ssn-live/lobby'
import { CLOSE } from '../../lib/ssn-live/protocol'
import { startServer, type ServerOptions } from '../../scripts/ssn/live-server'
import { ORIGIN, until, Visitor } from './visitor'
import { actAsBrowser, openWorld } from './world'

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const cleanups: (() => unknown)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})
async function serve(options: ServerOptions = {}) {
  const server = startServer({ port: 0, host: '127.0.0.1', ...options })
  cleanups.push(() => server.stop())
  return { server, base: `http://127.0.0.1:${await server.ready}` }
}
const browser = () => {
  const page = actAsBrowser()
  cleanups.push(() => page.restore())
  return page
}
const world = (endpoint: string) => {
  const made = openWorld(endpoint)
  cleanups.push(() => made.stop())
  return made
}

test('turned away from two campuses in a row, a page goes to a third instead of back and forth', async () => {
  const { base } = await serve({ perAddress: 1 })
  const page = browser()
  const first = [world(`${base}?campus=ccccc`), world(`${base}?campus=ddddd`)]
  await until(() => first.every(({ live }) => live.status === 'on'))
  let asked = 0
  const real = globalThis.fetch
  page.lobby = (url, init) => {
    asked++
    const { lobby } = page
    page.lobby = undefined
    const answer = real(url, init)
    page.lobby = lobby
    return answer
  }
  const late = world(base)
  await until(() => late.live.status === 'on', 6000)
  assert.ok(!['ccccc', 'ddddd'].includes(late.live.campus))
  assert.ok(asked <= 3, `${asked} times`)
})

test('a lobby that keeps offering full campuses is not listened to for ever', async () => {
  const { base } = await serve({ perAddress: 1 })
  const page = browser()
  const codes = ['ccccc', 'ddddd', 'fffff', 'ggggg', 'hhhhh', 'jjjjj', 'kkkkk', 'mmmmm']
  const crowd = codes.map(code => new Visitor(base, code, { keep: false }))
  await Promise.all(crowd.map(visitor => visitor.ready()))
  let asked = 0
  page.lobby = async () => Response.json({ campus: codes[asked++ % codes.length] })
  const late = world(base)
  await until(() => late.live.status === 'on', 12_000)
  assert.ok(asked <= 5, `${asked} times`)
})

test('the lobby leaves out every campus somebody was refused by', () => {
  const lobby = new Lobby()
  lobby.report('ccccc', 20, 0)
  lobby.report('ddddd', 12, 0)
  lobby.report('fffff', 5, 0)
  assert.equal(lobby.offer(1), 'ccccc')
  assert.equal(lobby.offer(1, ['ccccc', 'ddddd']), 'fffff')
  assert.ok(!['ccccc', 'ddddd', 'fffff'].includes(lobby.offer(1, ['ccccc', 'ddddd', 'fffff'])))
})

test('told to slow down, a page waits instead of trying another door', async () => {
  const { server, base } = await serve()
  const page = browser()
  let asked = 0
  page.lobby = async () => {
    asked++
    return new Response('null', { status: 429 })
  }
  const late = world(base)
  await until(() => asked)
  await wait(2500)
  // Coming back to the tab is no reason to push in.
  page.hide(true)
  page.hide(false)
  await wait(500)
  assert.equal(asked, 1)
  assert.equal(server.rooms.size, 0)
  assert.equal(late.live.status, 'lost')
})

test('the server says when an address is arriving too fast, lobby questions included', async () => {
  const { base } = await serve({ joins: 3 })
  const ask = () => fetch(`${base}/campus`, { headers: { Origin: ORIGIN } })
  assert.equal((await ask()).status, 200)
  const first = new Visitor(base, 'ccccc')
  await first.ready()
  assert.equal((await ask()).status, 200)
  assert.equal((await ask()).status, 429)
  const refused = new Visitor(base, 'ccccc')
  await until(() => refused.closed)
  assert.equal(refused.bye, CLOSE.busy)
  first.socket.close()
})
