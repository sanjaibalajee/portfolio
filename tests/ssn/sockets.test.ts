/** The same checks run against the local server, or a real worker with SSN_TEST_URL and SSN_TEST_ORIGIN set. */
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type { Live } from '../../lib/ssn-live/client'
import { CAMPUS_CODE, campusCode, CLOSE, COMMON_ROOM, PER_ADDRESS, SEATS, SETTLE } from '../../lib/ssn-live/protocol'
import { encodeGame, encodeNudge, encodeProbe, encodeProfile, encodeReport, encodeSay, encodeScore, encodeShelf, encodeSong } from '../../lib/ssn-live/wire'
import { startServer } from '../../scripts/ssn/live-server'
import { ORIGIN, until, Visitor } from './visitor'
import { actAsBrowser, openWorld } from './world'

const elsewhere = process.env.SSN_TEST_URL
let base = elsewhere ?? ''
let server: ReturnType<typeof startServer> | undefined
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

before(async () => {
  if (elsewhere) return
  server = startServer({ port: 0, host: '127.0.0.1' })
  base = `http://127.0.0.1:${await server.ready}`
})
after(() => server?.stop())

test('only pages from the right place get in, and only to real campuses', async () => {
  for (const origin of ['https://evil.example', 'http://localhost.evil.example', 'http://10.evil.example', 'null']) {
    assert.equal((await fetch(`${base}/campus`, { headers: { Origin: origin } })).status, 403)
    const visitor = new Visitor(base, campusCode(), { origin })
    await until(() => visitor.closed)
    assert.equal(visitor.hello, undefined)
  }
  const wrong = new Visitor(base, 'not-a-campus')
  await until(() => wrong.closed)
  assert.equal((await fetch(`${base}/campus`)).status, 403)
  assert.equal((await fetch(`${base}/boards/passwords`, { headers: { Origin: ORIGIN } })).status, 404)
  const answer = (await (await fetch(`${base}/campus`, { headers: { Origin: ORIGIN } })).json()) as { campus: string }
  assert.match(answer.campus, CAMPUS_CODE)
})

test('two visitors on one campus, and a rude third', async () => {
  const code = campusCode()
  const [a, b, rude] = [new Visitor(base, code), new Visitor(base, code), new Visitor(base, code)]
  await Promise.all([a.ready(), b.ready(), rude.ready()])
  b.move({ x: 700, z: 101, speed: 4, emote: 1 })
  const seen = await until(() => a.people.get(b.hello?.slot ?? -1))
  assert.equal(seen.name, b.hello?.name)
  assert.equal(seen.state.emote, 1)

  a.socket.send(encodeProbe(123))
  const clock = await until(() => a.messages.find(message => message.type === 'clock'))
  assert.ok(clock.stamp === 123 && Math.abs(clock.now - Date.now()) < 2000)

  rude.socket.send('{"name":"<script>"}')
  rude.socket.send(Buffer.alloc(900))
  for (let i = 0; i < 300; i++) rude.socket.send(crypto.getRandomValues(new Uint8Array(9)))
  await until(() => rude.closed)
  assert.equal(rude.closed, CLOSE.noisy)
  await until(() => a.online === 2)

  b.move({ x: 702, z: 101, speed: 0 })
  await until(() => a.people.get(b.hello?.slot ?? -1)?.state.x === 702)
  b.socket.terminate()
  await until(() => a.people.size === 0)
  a.socket.close()
})

test('one address cannot fill a campus', async () => {
  const code = campusCode()
  const crowd: Visitor[] = []
  for (let i = 0; i < PER_ADDRESS + 2; i++) crowd.push(new Visitor(base, code))
  await Promise.all(crowd.map(visitor => visitor.ready()))
  await wait(100)
  assert.equal(crowd.filter(visitor => visitor.closed === CLOSE.full).length, 2)
  assert.ok(PER_ADDRESS < SEATS)
  crowd.forEach(visitor => visitor.socket.close())
})

test('the real client: finding a campus, friends by code, movement, clock, scores and coming back', { timeout: 50_000 }, async () => {
  const page = actAsBrowser()
  const worlds: ReturnType<typeof openWorld>[] = []
  const open = (endpoint: string) => {
    const world = openWorld(endpoint)
    worlds.push(world)
    return world
  }
  const on = (live: Live) => until(() => live.status === 'on')
  try {
    const off = open('')
    assert.equal(off.live.status, 'off')
    assert.deepEqual(await off.live.top('coffee'), [])

    const a = open(base)
    await on(a.live)
    const b = open(`${base}?campus=${a.live.campus}`)
    await on(b.live)
    assert.equal(a.live.campus, b.live.campus)
    await until(() => a.live.online === 2)
    await wait(300)
    assert.equal(a.stage.remotes.size, 0, 'not there until they step onto the ground')

    b.player.enabled = true
    const remote = await until(() => [...a.stage.remotes.values()][0])
    assert.equal(remote.position.y, 0.5)
    b.player.speed = 5
    await wait(700)
    const from = remote.position.x
    const steps: number[] = []
    for (let i = 0; i < 40; i++) {
      const last = remote.position.x
      await wait(33)
      steps.push(last - remote.position.x)
    }
    assert.ok(from - remote.position.x > 4.5, `moved ${from - remote.position.x}`)
    assert.ok(Math.max(...steps) < 0.6, `biggest step ${Math.max(...steps)}`)
    b.player.speed = 0
    b.player.emote = 1
    b.player.emoteAt = 7
    await until(() => remote.emote === 1 && remote.speed === 0)
    assert.ok(Math.abs(remote.position.x - b.player.position.x) < 0.3)
    const firstWave = remote.emoteAt
    b.player.emoteAt = 8
    await until(() => remote.emoteAt > firstWave)
    assert.ok(Math.abs(a.stage.now() - b.stage.now()) < 30)

    // A cut line, as opposed to a goodbye.
    if (server) {
      const campus = b.live.campus
      const name = b.live.me.name
      const room = server.rooms.get(campus)
      ;[...(room?.people.values() ?? [])].forEach(person => person.name === name && person.seat.close(1012))
      await until(() => b.live.status === 'lost')
      await until(() => a.stage.remotes.size === 0)
      await on(b.live)
      assert.equal(b.live.campus, campus)
      await until(() => a.stage.remotes.size === 1)
    }

    b.live.submit('football', 7)
    b.live.submit('football', 0.2)
    await until(() => a.heard.some(line => line.includes('football board with 7')), SETTLE + 6000)
    const other = open(base)
    const [row] = await rowsOf(() => other.live.top('football'))
    assert.deepEqual([row.value, row.name], [7, b.live.me.name])
    b.live.dispose?.()
    await until(() => a.stage.remotes.size === 0)
  } finally {
    worlds.forEach(world => world.stop())
    page.restore()
  }
})

async function rowsOf<T>(check: () => Promise<T[]>) {
  for (let i = 0; i < 20; i++) {
    const rows = await check()
    if (rows.length) return rows
    await wait(1000)
  }
  throw new Error('waited too long')
}

test('a score straight after arriving does not count', async () => {
  const visitor = new Visitor(base, campusCode())
  await visitor.ready()
  visitor.socket.send(encodeScore('cricket', 35))
  await wait(300)
  const rows = (await (await fetch(`${base}/boards/cricket`, { headers: { Origin: ORIGIN } })).json()) as { value: number }[]
  assert.ok(rows.every(row => row.value !== 35))
  visitor.socket.close()
})

test('chat, songs, a game and the shelf, and all but the words are still there for whoever comes back', { timeout: 20_000 }, async () => {
  const code = campusCode(Math.random, 9)
  // More than one address may bring to a public campus.
  const friends = Array.from({ length: 14 }, () => new Visitor(base, code))
  await Promise.all(friends.map(visitor => visitor.ready()))
  assert.ok(friends.every(visitor => visitor.hello && !visitor.closed))
  const [a, b, c, d] = friends
  assert.equal(a.hello?.chat, 0, 'these checks need SSN_CHAT=on')
  a.send(encodeSay(false, 'வணக்கம் all'))
  await until(() => friends.every(visitor => visitor.all('line')[0]?.text === 'வணக்கம் all'))
  const { id, who } = b.all('line')[0]
  assert.equal(who, (a.hello?.name ?? 0) + 1)
  b.send(encodeNudge(who, 2))
  await until(() => a.all('nudged').length === 1)
  // Three tabs on one machine are one voice. Here we can say they came from elsewhere, a while ago.
  for (const visitor of [b, c, d]) visitor.send(encodeReport(id))
  await wait(300)
  assert.equal(a.all('silenced').length, 0)
  if (server) {
    let home = 0
    for (const person of server.rooms.get(code)?.people.values() ?? []) Object.assign(person, { address: `home ${home++}`, joinedAt: 0 })
    d.send(encodeReport(id))
    await until(() => a.all('silenced').length === 1)
  }
  a.send(encodeSong('add', 100_321))
  a.send(encodeProfile({ look: 7, where: COMMON_ROOM, closed: true, listening: true }))
  a.send(encodeShelf(4, new Uint8Array([4, 5])))
  a.send(encodeShelf(12, new Uint8Array([6])))
  b.send(encodeGame('open', 5))
  await until(() => c.all('shelf').length === 1 && c.all('games').at(-1)?.games.length === 1 && c.all('jukebox').at(-1)?.jukebox.playing?.track === 100_321)
  const seen = await until(() => c.people.get(a.hello?.slot ?? -1))
  assert.deepEqual([seen.look, seen.where, seen.closed], [7, COMMON_ROOM, true])
  friends.forEach(visitor => visitor.socket.terminate())
  await wait(1000)

  const later = new Visitor(base, code)
  await later.ready()
  await until(() => later.online === 1)
  await until(() => later.all('shelf').length === 1 && later.all('jukebox').length > 0)
  assert.equal(later.all('jukebox')[0].jukebox.playing?.track, 100_321)
  assert.deepEqual([...later.all('shelf')[0].bytes], [6])
  assert.equal(later.all('line').length, 0)
  later.socket.close()
})
