/** Nobody outside may ever learn where someone stands inside a private room, whatever else on the page has failed. */
import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { indoors } from '../../lib/ssn-world/interior-room'
import { COMMON_ROOM, MY_ROOM } from '../../lib/ssn-live/protocol'
import { startServer } from '../../scripts/ssn/live-server'
import { until, Visitor } from './visitor'
import { actAsBrowser, openWorld } from './world'

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const INSIDE = 3
let server: ReturnType<typeof startServer>
let page: ReturnType<typeof actAsBrowser>
let base = ''

before(async () => {
  page = actAsBrowser()
  server = startServer({ port: 0, host: '127.0.0.1' })
  base = `http://127.0.0.1:${await server.ready}`
})
beforeEach(() => {
  indoors.id = null
})
after(async () => {
  indoors.id = null
  await server.stop()
  page.restore()
})

/** A page whose company part never started, so nobody calls setWhere, and someone outside listening to all of it. */
async function watched(code: string) {
  const world = openWorld(`${base}?campus=${code}`)
  const watcher = new Visitor(base, code)
  await Promise.all([until(() => world.live.status === 'on'), watcher.ready()])
  world.player.enabled = true
  world.player.position.set(100, 0, 100)
  const [slot] = await until(() => [...watcher.people].find(([, person]) => person.state.x === 100))
  const goIn = () => {
    indoors.id = 'some-hostel-room'
    world.player.position.set(INSIDE, 0, INSIDE)
  }
  /** Every place anyone was ever told about. */
  const told = () => watcher.messages.flatMap(message =>
    message.type === 'tick' ? [...message.moved, ...message.arrived].map(({ state }) => Math.round(state.x)) : message.type === 'hello' ? message.people.map(({ state }) => Math.round(state.x)) : [])
  return { world, watcher, goIn, told, seen: () => watcher.people.get(slot), stop: () => (world.stop(), watcher.socket.close()) }
}

test('walking about in a private room is told to nobody, even when the company part never came', async () => {
  const { world, goIn, told, seen, stop } = await watched('ccccc')
  goIn()
  for (let i = 0; i < 12; i++) {
    world.player.position.z += 0.5
    world.player.yaw += 0.4
    world.player.emote = i % 3
    world.player.emoteAt = i
    await wait(50)
  }
  assert.deepEqual([...new Set(told())], [100])
  assert.equal(seen()?.where, MY_ROOM, 'only that they are in it')

  world.player.position.set(60, 0, 60)
  indoors.id = null
  await until(() => seen()?.where === 0 && seen()?.state.x === 60)
  stop()
})

test('nor by a line cut in there, a hidden tab, or a note on the shelf', async () => {
  const { world, goIn, told, stop } = await watched('ddddd')
  world.player.speed = 2
  await wait(300)
  world.player.speed = 0
  goIn()
  // Before the page has had a frame to notice.
  world.live.social.setShelf(9, new Uint8Array([1]))
  world.live.social.setShelf(4, new Uint8Array([1]))
  page.hide(true)
  await wait(200)
  page.hide(false)
  for (const person of server.rooms.get('ddddd')!.people.values()) if (person.name === world.live.me.name) person.seat.close(1012)
  await until(() => world.live.status === 'lost')
  await until(() => world.live.status === 'on', 8000)
  await wait(400)
  assert.ok(!told().includes(INSIDE), String(told()))
  const me = [...server.rooms.get('ddddd')!.people.values()].find(person => person.name === world.live.me.name)
  assert.deepEqual([me?.where, me?.placed], [MY_ROOM, false])
  stop()
})

test('a shared room is followed too, and a claim to be outside does not open a private one', async () => {
  const { world, goIn, told, seen, stop } = await watched('fffff')
  indoors.id = 'common-room'
  world.player.position.set(-179, 0, 176)
  await until(() => seen()?.where === COMMON_ROOM && seen()?.state.x === -179)
  goIn()
  world.live.social.setWhere('campus')
  await wait(400)
  assert.ok(!told().includes(INSIDE))
  assert.equal(seen()?.where, MY_ROOM)
  stop()
})
