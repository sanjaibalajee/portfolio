/** Everything we could think of to break the live campus. Each case has to end with nobody missing, no ghosts and nothing left running. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { campusCode, CLOSE, SEATS, SWEEP_EVERY, UNREAD, VERSION } from '../../lib/ssn-live/protocol'
import { Room, type Keepsake } from '../../lib/ssn-live/room'
import { encodeHello, encodeSeen, encodeState, encodeTick, readServer, stillState } from '../../lib/ssn-live/wire'
import { startServer } from '../../scripts/ssn/live-server'
import { browser, cleanups, frame, impostor, key, rawSocket, serve, wait, world } from './bench'
import { arrival } from './place'
import { until, Visitor } from './visitor'

// The room by itself, on a clock we control

type Watcher = { slot: number; key: string; read: number; reads: boolean; closed: number; hello: boolean; seen: Set<number> }

function campus() {
  const kept = new Map<number, Keepsake>()
  const place = { now: 5_000_000, due: 0, waiting: false, kept, room: null as unknown as Room, watchers: [] as Watcher[] }
  const build = () => new Room({
    now: () => place.now,
    later: ms => {
      assert.ok(!place.waiting, 'one flush at a time')
      assert.ok(ms >= 0 && ms <= 125)
      place.waiting = true
      place.due = ms
    },
    score() {},
    keep: ({ seat, ...person }) => void kept.set(person.slot, structuredClone(person)),
    remember() {},
  })
  place.room = build()
  const seatFor = (watcher: Watcher) => ({
    send(bytes: Uint8Array) {
      if (Math.random() < 0.001) throw new Error('socket is closing')
      const message = readServer(new Uint8Array(bytes).buffer)
      assert.ok(message)
      if (message.type !== 'hello') watcher.read++
      if (message.type === 'hello') {
        watcher.slot = message.slot
        watcher.hello = true
        watcher.seen = new Set(message.people.map(person => person.slot))
      } else if (message.type === 'tick') {
        message.left.forEach(slot => watcher.seen.delete(slot))
        message.arrived.forEach(({ slot }) => watcher.seen.add(slot))
      }
    },
    close(code: number) {
      watcher.closed = code
    },
  })
  const pass = (ms: number) => {
    place.now += ms
    if (!place.waiting) return
    place.waiting = false
    place.room.flush()
  }
  const join = (who = key(Math.floor(Math.random() * 2 ** 40)), reads = true) => {
    const watcher: Watcher = { slot: -1, key: who, read: 0, reads, closed: 0, hello: false, seen: new Set() }
    const person = place.room.join(seatFor(watcher), who, who)
    if (!person) return null
    watcher.slot = person.slot
    place.watchers.push(watcher)
    return watcher
  }
  const leave = (watcher?: Watcher) => {
    if (!watcher) return
    place.room.leave(watcher.slot)
    watcher.closed = 1000
  }
  const present = () => place.watchers.filter(watcher => !watcher.closed && place.room.people.get(watcher.slot)?.key === watcher.key)
  const catchUp = () => {
    for (const watcher of present()) if (watcher.reads) place.room.hear(watcher.slot, encodeSeen(watcher.read))
  }
  /** What happens when the object holding the room is put to sleep and later woken. */
  const sleep = () => {
    const awake = present()
    place.waiting = false
    place.room = build()
    for (const watcher of awake) place.room.restore(seatFor(watcher), kept.get(watcher.slot) as Keepsake)
  }
  return { place, pass, join, leave, present, catchUp, sleep }
}

/** Everyone still here agrees on who is here. */
function agree({ place, present }: ReturnType<typeof campus>) {
  const shown = [...place.room.people.values()].filter(person => person.shown).map(person => person.slot).sort()
  for (const watcher of present()) if (watcher.hello) assert.deepEqual([...watcher.seen].sort(), shown)
}

test('30,000 random events, with clock jumps, naps and nonsense, and everyone still agrees', t => {
  const crowd = campus()
  const { place, pass, join, leave, present, catchUp, sleep } = crowd
  const chance = Math.random
  // Lost messages are tested separately; here a socket either works or is gone.
  let jumps = 0
  let naps = 0
  Math.random = () => Math.max(0.002, chance())
  try {
    for (let i = 0; i < 30_000; i++) {
      const roll = chance()
      const here = present()
      const someone = here[Math.floor(chance() * here.length)]
      if (roll < 0.03) join()
      else if (roll < 0.032 && someone) join(someone.key)
      else if (roll < 0.045) leave(someone)
      else if (roll < 0.75 && someone) place.room.hear(someone.slot, encodeState({ ...stillState(), x: chance() * 50, z: chance() * 50, speed: 3 }))
      else if (roll < 0.78 && someone) place.room.hear(someone.slot, crypto.getRandomValues(new Uint8Array(Math.floor(chance() * 30))))
      else if (roll < 0.781) place.room.hear(Math.floor(chance() * 300), null)
      else if (roll < 0.783) {
        place.now += (chance() < 0.5 ? -1 : 1) * 3_600_000
        jumps++
      } else if (roll < 0.785) {
        pass(200)
        sleep()
        naps++
      } else if (roll < 0.79) {
        here.forEach(watcher => chance() < 0.97 && place.room.touch(watcher.slot))
        place.room.sweep()
      } else pass(chance() * 130)
      if (i % 40 === 0) catchUp()
      assert.ok(place.room.people.size <= SEATS)
    }
    pass(130)
    agree(crowd)
    assert.equal(place.watchers.filter(watcher => !watcher.closed).length, place.room.people.size, 'nobody lost, no ghosts')
    assert.ok(place.room.people.size > 0)
    t.diagnostic(`${place.watchers.length} visitors, ${jumps} clock jumps of an hour, ${naps} naps, ${present().length} here at the end`)
  } finally {
    Math.random = chance
  }
})

test('a storm: all 32 drop and rejoin, forty times over', () => {
  const crowd = campus()
  const { place, pass, join, leave, present } = crowd
  const step = () => present().forEach((watcher, i) => place.room.hear(watcher.slot, encodeState({ ...stillState(), x: i })))
  for (let i = 0; i < SEATS; i++) assert.ok(join(key(i)))
  step()
  for (let round = 0; round < 40; round++) {
    // Half say goodbye, half come back before their old connection is noticed to be dead.
    for (let i = 0; i < SEATS; i += 2) leave(present().find(watcher => watcher.key === key(i)))
    for (let i = 0; i < SEATS; i++) assert.ok(join(key(i)), `round ${round}: ${i} was refused`)
    step()
    // Several rounds land inside one batch.
    if (round % 8 === 7) pass(130)
  }
  pass(130)
  assert.equal(place.room.people.size, SEATS)
  assert.equal(present().length, SEATS)
  agree(crowd)
})

test('clock jumps empty nobody out, freeze nobody, and spare no ghosts', () => {
  const crowd = campus()
  const { place, pass, join, present } = crowd
  const [talker, ghost] = [join(), join()]
  assert.ok(talker && ghost)
  let x = 0
  const walk = () => {
    x += 0.7
    place.room.hear(talker.slot, encodeState({ ...stillState(), x, speed: 4 }))
    pass(160)
    assert.ok(Math.abs((place.room.people.get(talker.slot)?.state.x ?? -1) - x) < 0.05)
  }
  walk()
  for (const jump of [3_600_000, -7_200_000, 86_400_000]) {
    place.now += jump
    walk()
    place.room.sweep()
    assert.ok(present().includes(talker))
  }
  assert.equal(ghost.closed, CLOSE.gone)
  assert.equal(place.room.people.size, 1)
})

test('someone who never reads is let go, and someone slow is not', () => {
  const { place, pass, join, catchUp } = campus()
  const [reader, never] = [join(), join(undefined, false)]
  assert.ok(reader && never)
  let ticks = 0
  for (; !never.closed && ticks < 1000; ticks++) {
    place.room.hear(reader.slot, encodeState({ ...stillState(), x: ticks / 10, speed: 1 }))
    pass(130)
    if (ticks % 200 === 0) catchUp()
  }
  assert.equal(never.closed, CLOSE.behind)
  assert.ok(ticks >= UNREAD - 10 && ticks < UNREAD + 20)
  assert.equal(reader.closed, 0)
})

// The local server, over real connections

test('malformed, oversized and hostile connections bother nobody else', async t => {
  const { server, port, base } = await serve()
  const code = campusCode()
  const [a, b] = [new Visitor(base, code), new Visitor(base, code)]
  await Promise.all([a.ready(), b.ready()])
  const gaps: number[] = []
  let last = performance.now()
  a.onTick = () => {
    gaps.push(performance.now() - last)
    last = performance.now()
  }
  let x = 0
  const walking = setInterval(() => b.move({ x: (x += 0.5), speed: 3 }), 100)
  cleanups.push(() => clearInterval(walking))

  const path = `/campus/${code}?v=${VERSION}&me=${key(77)}`
  for (const bad of ['//', '/campus/%%%', `/campus/${'z'.repeat(9000)}`, '/campus/../../etc', '*', '/campus/bbbbb/extra']) {
    assert.notEqual((await rawSocket(port, bad)).status, '101')
  }
  const rude: Awaited<ReturnType<typeof rawSocket>>[] = []
  const attack = async (...frames: Buffer[]) => {
    const raw = await rawSocket(port, path.replace(key(77), key(100 + rude.length)))
    assert.equal(raw.status, '101')
    frames.forEach(each => raw.socket.write(each))
    rude.push(raw)
  }
  await attack(frame(2, Buffer.alloc(60_000)))
  await attack(frame(1, Buffer.from([0xff, 0xfe, 0xfd])))
  await attack(frame(7, Buffer.from('odd')))
  await attack(Buffer.from([0x82, 0x05, 1, 2, 3, 4, 5]))
  await attack(Buffer.from([0x82, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]))
  await attack(crypto.getRandomValues(Buffer.alloc(5000)))
  await attack(...Array.from({ length: 3000 }, (_, i) => frame(2, Buffer.from(encodeState({ ...stillState(), x: i % 900 })))))
  await attack(...Array.from({ length: 3000 }, () => frame(1, Buffer.from('hello'))))
  await until(() => rude.every(raw => raw.isClosed()))
  await until(() => a.online === 2 && b.online === 2)
  await wait(400)
  assert.ok(!a.closed && !b.closed && a.people.get(b.hello?.slot ?? -1))
  assert.ok(Math.max(...gaps.slice(1)) < 600, `longest pause ${Math.max(...gaps.slice(1))}`)
  assert.equal(server.rooms.size, 1)
  t.diagnostic(`longest gap between batches for others: ${Math.round(Math.max(...gaps.slice(1)))} ms`)
})

test('half-open and never-reading sockets are cleared out', async t => {
  const { server, port, base } = await serve({ sweepEvery: 400, unread: 24 })
  const code = campusCode()
  const good = new Visitor(base, code, { keep: false })
  await good.ready()
  let ticks = 0
  let x = 0
  const busy = setInterval(() => {
    good.move({ x: (x += 0.3), speed: 3 })
    good.socket.send(encodeSeen(good.read))
  }, 100)
  cleanups.push(() => clearInterval(busy))
  const silent = await rawSocket(port, `/campus/${code}?v=${VERSION}&me=${key(1)}`)
  const deaf = await rawSocket(port, `/campus/${code}?v=${VERSION}&me=${key(2)}`)
  silent.socket.pause()
  deaf.socket.pause()
  const chatting = setInterval(() => deaf.socket.write(frame(1, Buffer.from('ping'))), 100)
  cleanups.push(() => clearInterval(chatting))
  const room = server.rooms.get(code)
  assert.equal(room?.people.size, 3)
  const started = performance.now()
  await until(() => room?.people.size === 2, 3000)
  const swept = performance.now() - started
  assert.ok([...(room?.people.values() ?? [])].every(person => person.key !== key(1)), 'the silent one first')
  await until(() => room?.people.size === 1, 6000)
  await until(() => good.online === 1)
  ticks = good.read
  assert.ok(!good.closed && ticks > 20)
  t.diagnostic(`silent gone after ${(swept / 400).toFixed(1)} sweeps (${((swept / 400) * SWEEP_EVERY / 1000).toFixed(0)} s in real life), deaf gone after ${ticks} batches`)
})

test('all 32 drop and rejoin within a second, over real sockets', async t => {
  const { server, base } = await serve()
  const code = campusCode()
  const arrive = () => Array.from({ length: SEATS }, (_, i) => new Visitor(base, code, { key: key(i + 1) }))
  let people = arrive()
  await Promise.all(people.map(visitor => visitor.ready()))
  const names = people.map(visitor => visitor.hello?.name)
  let slowest = 0
  for (let round = 0; round < 5; round++) {
    const started = performance.now()
    const old = people
    // Some lines are cut, some linger while their owner is already back.
    old.forEach((visitor, i) => i % 2 && visitor.socket.terminate())
    people = arrive()
    await Promise.all(people.map(visitor => visitor.ready()))
    people.forEach((visitor, i) => visitor.move({ x: i }))
    await until(() => people.every(visitor => visitor.people.size === SEATS))
    slowest = Math.max(slowest, performance.now() - started)
    await until(() => old.every(visitor => visitor.closed))
  }
  assert.ok(people.every(visitor => !visitor.closed && !visitor.bye))
  assert.equal(server.rooms.get(code)?.people.size, SEATS)
  assert.equal(names.filter((name, i) => people[i].hello?.name === name).length > SEATS / 2, true)
  people.forEach(visitor => visitor.socket.terminate())
  await until(() => server.rooms.get(code)?.people.size === 0)
  t.diagnostic(`everyone back and seeing everyone within ${Math.round(slowest)} ms at worst`)
})

test('stopping the server leaves nothing running', async () => {
  const timers = () => process.getActiveResourcesInfo().filter(kind => kind === 'Timeout' || kind === 'TCPSocketWrap' || kind === 'TCPServerWrap').length
  const before = timers()
  const server = startServer({ port: 0, host: '127.0.0.1', bots: 40 })
  const base = `http://127.0.0.1:${await server.ready}`
  const visitors = Array.from({ length: 8 }, () => new Visitor(base, 'bcdfg'))
  await Promise.all(visitors.map(visitor => visitor.ready()))
  visitors.forEach(visitor => visitor.move({ x: 1 }))
  await server.stop()
  await until(() => visitors.every(visitor => visitor.closed))
  await until(() => timers() <= before)
})

// The real client, when things go wrong around it

test('the server restarts mid-walk: play on alone, then back together', { timeout: 20_000 }, async t => {
  browser()
  const first = startServer({ port: 0, host: '127.0.0.1' })
  const port = await first.ready
  const base = `http://127.0.0.1:${port}`
  const a = world(base)
  await until(() => a.live.status === 'on')
  const b = world(`${base}?campus=${a.live.campus}`)
  a.player.enabled = b.player.enabled = true
  await until(() => a.stage.remotes.size === 1 && b.stage.remotes.size === 1)
  const names = [a.live.me.name, b.live.me.name]
  const campusBefore = a.live.campus
  await first.stop()
  await until(() => a.live.status === 'lost' && a.stage.remotes.size === 0 && a.live.online === 1)
  a.player.speed = 4
  const x = a.player.position.x
  await wait(300)
  assert.ok(a.player.position.x < x, 'still walking')
  const { server } = await serve({ port })
  const started = performance.now()
  await until(() => a.stage.remotes.size === 1 && b.stage.remotes.size === 1, 15_000)
  assert.deepEqual([a.live.me.name, b.live.me.name, a.live.campus, b.live.campus], [...names, campusBefore, campusBefore])
  assert.equal(server.rooms.get(campusBefore)?.people.size, 2)
  t.diagnostic(`together again ${Math.round(performance.now() - started)} ms after the server came back`)
})

test('lobby down, slow or talking nonsense: a campus is found anyway', { timeout: 20_000 }, async t => {
  const { base } = await serve()
  const page = browser()
  const answers: Record<string, NonNullable<typeof page.lobby>> = {
    down: () => Promise.reject(new TypeError('fetch failed')),
    broken: async () => new Response('<h1>502</h1>', { status: 502 }),
    lying: async () => Response.json({ campus: '../../admin' }),
    slow: (_, init) => new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))),
  }
  for (const [kind, lobby] of Object.entries(answers)) {
    page.lobby = lobby
    const started = performance.now()
    const lone = world(base)
    await until(() => lone.live.status === 'on')
    assert.match(lone.live.campus, /^zz/)
    t.diagnostic(`${kind}: in after ${Math.round(performance.now() - started)} ms`)
    lone.stop()
  }
})

test('invited to a full campus: told once, and found another', async () => {
  const { base } = await serve()
  browser()
  const code = campusCode()
  const crowd = Array.from({ length: SEATS }, () => new Visitor(base, code, { keep: false }))
  await Promise.all(crowd.map(visitor => visitor.ready()))
  const late = world(`${base}?campus=${code}`)
  await until(() => late.live.status === 'on')
  assert.notEqual(late.live.campus, code)
  assert.deepEqual(late.heard, ['that campus is full. found you another'])
  assert.ok(crowd.every(visitor => !visitor.closed))
})

test('a copied tab becomes a second person instead of a fight', async () => {
  const { server, base } = await serve()
  browser({ store: true })
  const a = world(`${base}?campus=ccccc`)
  await until(() => a.live.status === 'on')
  const b = world(`${base}?campus=ccccc`)
  await until(() => b.live.status === 'on' && a.live.status === 'on' && a.live.online === 2, 8000)
  await wait(1500)
  assert.ok(a.live.status === 'on' && b.live.status === 'on')
  assert.notEqual(a.live.me.name, b.live.me.name)
  assert.equal(server.rooms.get('ccccc')?.people.size, 2)
})

test('an old tab and a new server leave each other alone', async () => {
  const { server, base } = await serve()
  const old = new Visitor(base, 'fffff', { version: VERSION + 1 })
  await until(() => old.closed)
  assert.deepEqual([old.bye, old.closed, old.hello], [CLOSE.version, CLOSE.version, undefined])
  assert.equal(server.rooms.size, 0)

  browser()
  const future = await impostor(send => send(new Uint8Array([5, CLOSE.version >> 8, CLOSE.version & 255])))
  const tab = world(future.base)
  await until(() => tab.live.status === 'lost')
  await wait(3000)
  assert.equal(future.visits(), 1, 'no hammering')
  assert.deepEqual(tab.heard, [])
})

test('messages from the future, half messages and rubbish are ignored', async () => {
  browser()
  const person = arrival({ slot: 9, name: 60_000, state: { ...stillState(), x: 5 } })
  const odd = await impostor(send => {
    send(encodeHello({ now: Date.now(), slot: 1, name: 3, ref: 3, look: 4, online: 2, chat: 0, people: [person] }))
    send('hello?')
    send(new Uint8Array([99, 1, 2, 3]))
    send(new Uint8Array(0))
    send(encodeTick({ now: Date.now(), online: 2, left: [200], arrived: [], changed: [], moved: [person, { ...person, slot: 77 }] }).slice(0, 17))
    for (let i = 0; i < 300; i++) send(crypto.getRandomValues(new Uint8Array(12)).map((byte, at) => (at ? byte : 60 + (byte % 100))))
    send(encodeTick({ now: Date.now() + 200, online: 2, left: [], arrived: [], changed: [], moved: [{ ...person, state: { ...person.state, x: 6 } }] }))
  })
  const { stage, live } = world(odd.base)
  const other = await until(() => [...stage.remotes.values()][0])
  await until(() => other.position.x > 5.9)
  assert.ok(live.status === 'on' && other.look === 0 && !other.name.includes('undefined'))
})

test('a server clock put back an hour does not freeze anyone', async () => {
  browser()
  let jump = 0
  const state = (x: number) => arrival({ slot: 9, state: { ...stillState(), x, speed: 3 } })
  const server = await impostor(send => {
    send(encodeHello({ now: Date.now(), slot: 1, name: 3, ref: 3, look: 4, online: 2, chat: 0, people: [state(0)] }))
    let x = 0
    const timer = setInterval(() => send(encodeTick({ now: Date.now() + jump, online: 2, left: [], arrived: [], changed: [], moved: [state((x += 0.4))] })), 130)
    cleanups.push(() => clearInterval(timer))
  })
  const { stage } = world(server.base)
  const other = await until(() => [...stage.remotes.values()][0])
  await until(() => other.position.x > 1)
  for (jump of [-3_600_000, 3_600_000]) {
    const x = other.position.x
    await until(() => other.position.x > x + 2, 2500)
  }
})

test('a dead line is noticed after a change of network, and a hidden tab goes quiet', { timeout: 20_000 }, async t => {
  const page = browser()
  // Says hello, then nothing ever again: what a phone sees after walking out of wifi.
  const dead = await impostor(send => send(encodeHello({ now: Date.now(), slot: 1, name: 3, ref: 3, look: 4, online: 5, chat: 0, people: [] })))
  const { live, player } = world(dead.base)
  await until(() => live.status === 'on')
  await wait(50)
  const started = performance.now()
  page.window.dispatchEvent(new Event('online'))
  await until(() => live.status !== 'on', 9000)
  assert.equal(live.online, 1)
  t.diagnostic(`noticed after ${((performance.now() - started) / 1000).toFixed(1)} s`)
  page.window.dispatchEvent(new Event('pagehide'))
  page.hide(true)
  const visits = dead.visits()
  player.speed = 5
  await wait(2500)
  assert.equal(dead.visits(), visits, 'no attempts while hidden')
  page.hide(false)
  await until(() => dead.visits() > visits)
})

test('nothing listening at all: solo, silent, and patient', async () => {
  browser()
  const nowhere = world('http://127.0.0.1:9')
  const wrong = world('not a url')
  await wait(1200)
  assert.equal(wrong.live.status, 'off')
  assert.notEqual(nowhere.live.status, 'on')
  assert.deepEqual([nowhere.heard, nowhere.live.online, nowhere.stage.remotes.size], [[], 1, 0])
  assert.deepEqual(await nowhere.live.top('cricket'), [])
  nowhere.live.submit('cricket', 20)
  nowhere.live.submit('cricket', Number.NaN)
})

test('pretend visitors walk about but are never counted as people', async () => {
  const { server, base } = await serve({ bots: 5 })
  const [code] = [...server.rooms.keys()]
  const a = new Visitor(base, code)
  const b = new Visitor(base, code)
  await Promise.all([a.ready(), b.ready()])
  await until(() => a.online === 2 && b.online === 2)
  await until(() => a.people.size >= 5)
  assert.equal(server.rooms.get(code)?.people.size, 7)
  b.socket.close()
  await until(() => a.online === 1)
})

test('two who would get the same name keep the ones they were given, whoever comes back first', { timeout: 30_000 }, async () => {
  const page = browser()
  page.saved.set('ssn-name', '50')
  const first = startServer({ port: 0, host: '127.0.0.1' })
  const port = await first.ready
  const a = world(`http://127.0.0.1:${port}?campus=ggggg`)
  await until(() => a.live.status === 'on')
  const b = world(`http://127.0.0.1:${port}?campus=ggggg`)
  await until(() => b.live.status === 'on')
  const names = [a.live.me.name, b.live.me.name]
  assert.ok(names[0] === 50 && names[1] !== 50)
  await first.stop()
  await until(() => a.live.status === 'lost' && b.live.status === 'lost')
  await serve({ port })
  await until(() => a.live.status === 'on' && b.live.status === 'on', 15_000)
  assert.deepEqual([a.live.me.name, b.live.me.name], names)
})
