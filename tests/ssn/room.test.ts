import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Boards, chennaiDay } from '../../lib/ssn-live/boards'
import { Clock } from '../../lib/ssn-live/clock'
import { Lobby } from '../../lib/ssn-live/lobby'
import { CAMPUS_CODE, CLOSE, EMOTES, FILL_TO, RIDES, SEATS, SETTLE, spareCampus, SWEEP_EVERY, campusCode, type Board } from '../../lib/ssn-live/protocol'
import type { Keepsake } from '../../lib/ssn-live/room'
import { Track } from '../../lib/ssn-live/track'
import { encodeProbe, encodeScore, encodeState, encodeTick, readClient, readServer, type FromServer } from '../../lib/ssn-live/wire'
import { arrival, at, setUp } from './place'

test('messages survive the trip, and nonsense does not', () => {
  const state = at({ x: -751.25, z: 52.5, yaw: 6.2, speed: 12.9, lift: 0.5, ride: 1, emote: 3, again: 15 })
  const back = readClient(encodeState(state))
  assert.ok(back?.type === 'state')
  assert.ok(Math.abs(back.state.x - state.x) < 0.02 && Math.abs(back.state.z - state.z) < 0.02 && Math.abs(back.state.yaw - state.yaw) < 0.02)
  assert.deepEqual([back.state.ride, back.state.emote, back.state.again, back.state.lift, back.state.speed], [1, 3, 15, 0.5, 12.9])
  const far = readClient(encodeState(at({ x: 1e9, z: -1e9, speed: 1e9 })))
  assert.ok(far?.type === 'state')
  assert.deepEqual([far.state.x, far.state.z, far.state.speed], [950, -440, 10.5])

  const tick = { now: 1.7e12, online: 3, left: [4, 255], arrived: [arrival({ slot: 9, name: 399, age: 40, state })], changed: [], moved: [{ slot: 1, age: 2, state }] }
  const read = readServer(encodeTick(tick).buffer)
  assert.ok(read?.type === 'tick')
  assert.deepEqual([read.now, read.online, read.left, read.arrived[0].name, read.moved[0].slot, read.moved[0].age], [1.7e12, 3, [4, 255], 399, 1, 2])
  for (let i = 0; i < 20_000; i++) {
    const junk = crypto.getRandomValues(new Uint8Array(Math.floor(Math.random() * 40)))
    const message = readClient(junk)
    if (message?.type === 'state') assert.ok(Object.values(message.state).every(Number.isFinite) && message.state.ride < RIDES.length && message.state.emote <= EMOTES.length)
    readServer(junk.buffer)
  }
})

test('people see each other arrive, move and leave, in shared batches', () => {
  const { room, pass, join } = setUp()
  const [a, b] = [join(), join()]
  pass(200)
  assert.equal(b.heard.filter(message => message.type === 'hello').length, 1)
  assert.equal(a.ticks().at(-1)?.online, 2)
  assert.equal(a.ticks().at(-1)?.arrived.length, 0, 'nobody is shown before they step onto the ground')

  room.hear(b.slot, encodeState(at({ x: 700, z: 100, speed: 4 })))
  pass(200)
  assert.equal(a.ticks().at(-1)?.arrived[0].slot, b.slot)
  a.heard.length = 0
  for (let i = 0; i < 24; i++) {
    room.hear(b.slot, encodeState(at({ x: 700 + i * 0.25, z: 100, speed: 4 })))
    pass(42)
  }
  assert.ok(a.ticks().length <= 9, `${a.ticks().length} messages in a second`)
  a.heard.length = 0
  pass(5000)
  assert.equal(a.heard.length, 0, 'silence when nobody moves')

  const late = join()
  assert.ok(late.heard[0].type === 'hello' && late.heard[0].people.length === 1)
  room.leave(b.slot)
  pass(200)
  assert.deepEqual(a.ticks().at(-1)?.left, [b.slot])
})

test('a campus holds 32, and only so many from one address', () => {
  const { join, room } = setUp({ perAddress: 5 })
  for (let i = 0; i < 5; i++) assert.ok(join(`n${i}`, 'same').person)
  assert.equal(join('n9', 'same').person, null)
  while (room.people.size < SEATS) assert.ok(join().person)
  assert.equal(join().person, null)
  assert.equal(new Set([...room.people.values()].map(person => person.name)).size, SEATS, 'no two share a name')
})

test('coming back replaces your own ghost and keeps your name', () => {
  const { join, room } = setUp()
  const first = join('abc')
  const second = join('abc')
  assert.equal(first.closed, CLOSE.replaced)
  assert.equal(room.people.size, 1)
  assert.equal(first.person?.name, second.person?.name)
})

test('impossible speed is ignored, being moved now and then is not', () => {
  const { room, pass, join } = setUp()
  const cheat = join()
  const x = () => room.people.get(cheat.slot)?.state.x
  room.hear(cheat.slot, encodeState(at({ x: 0 })))
  pass(160)
  room.hear(cheat.slot, encodeState(at({ x: 700 })))
  assert.equal(x(), 700)
  let moved = 0
  for (let i = 0; i < 40; i++) {
    const before = x()
    room.hear(cheat.slot, encodeState(at({ x: i % 2 ? 700 : -700 })))
    if (x() !== before) moved++
    pass(160)
  }
  assert.ok(moved <= 7, `${moved} jumps got through`)
  room.hear(cheat.slot, encodeState(at({ x: 333 })))
  pass(3000)
  assert.equal(x(), 333, 'where they ended up is not forgotten')
})

test('noise gets you removed without anyone else noticing', () => {
  const { room, pass, join } = setUp()
  const [good, bad] = [join(), join()]
  for (let i = 0; i < 200; i++) room.hear(bad.slot, i % 2 ? null : new Uint8Array(500))
  assert.equal(bad.closed, CLOSE.noisy)
  const flood = join()
  for (let i = 0; i < 500; i++) room.hear(flood.slot, encodeState(at({ x: i / 100 })))
  assert.equal(flood.closed, CLOSE.noisy)
  pass(300)
  assert.ok(good.closed === 0 && good.ticks().length <= 3)
  room.hear(99, encodeState(at({})))
})

test('the silent are swept out, pings keep you in, and sleep loses nobody', () => {
  const { world, room, pass, join } = setUp()
  const [quiet, alive] = [join(), join()]
  room.hear(alive.slot, encodeState(at({ x: 12, z: 5 })))
  for (let i = 0; i < 3; i++) {
    room.touch(alive.slot)
    pass(SWEEP_EVERY)
    room.sweep()
  }
  assert.equal(quiet.closed, CLOSE.gone)
  assert.deepEqual([...room.people.keys()], [alive.slot])

  const woken = setUp()
  woken.world.now = world.now
  const saved = world.kept.get(alive.slot) as Keepsake
  let pinged = 1
  woken.room.restore({ send() {}, close() {}, lastPing: () => pinged++ }, saved)
  for (let i = 0; i < 4; i++) woken.room.sweep()
  const next = woken.join()
  assert.ok(next.heard[0].type === 'hello' && next.heard[0].people[0].state.x === 12)
  assert.notEqual(next.slot, alive.slot)
})

test('scores need a believable value, some time on campus, and patience', () => {
  const { world, room, pass, join } = setUp()
  const runner = join()
  room.hear(runner.slot, encodeScore('attendance', 90_000))
  assert.equal(world.scores.length, 0, 'too soon')
  pass(SETTLE)
  room.hear(runner.slot, encodeScore('attendance', 10))
  room.hear(runner.slot, encodeScore('cricket', 4_000_000))
  assert.equal(world.scores.length, 0)
  for (let i = 0; i < 10; i++) room.hear(runner.slot, encodeScore('attendance', 90_000))
  assert.equal(world.scores.length, 3)
  room.hear(runner.slot, encodeProbe(4_000_000_000))
  const reply = runner.heard.at(-1)
  assert.ok(reply?.type === 'clock' && reply.stamp === 4_000_000_000 && reply.now === world.now)
})

test('boards keep one row each, ten in all, and start again at midnight in Chennai', () => {
  const midnight = Date.UTC(2026, 0, 1, 18, 30)
  assert.equal(chennaiDay(midnight) - chennaiDay(midnight - 1), 1)
  const now = midnight - 3_600_000
  const boards = new Boards(now)
  const give = (key: string, value: number, board: Board = 'attendance') => boards.submit(board, { key, name: 1, look: 1, value }, now)
  for (let i = 0; i < 12; i++) give(`p${i}`, 80_000 + i * 1000)
  assert.equal(boards.top('attendance', now).length, 10)
  assert.equal(give('p3', 76_000), 0)
  assert.equal(give('p3', 78_000), -1)
  assert.equal(give('new', 100), -1)
  assert.deepEqual(boards.top('attendance', now).slice(0, 2).map(row => row.value), [76_000, 80_000])
  give('a', 10, 'cricket')
  assert.equal(give('b', 20, 'cricket'), 0, 'more runs is better')
  assert.equal(boards.top('cricket', now)[0].value, 20)
  assert.ok(!('key' in boards.top('cricket', now)[0]))
  assert.equal(boards.top('attendance', midnight).length, 0)
})

test('the lobby fills one campus before opening the next, and forgets dead ones', () => {
  const lobby = new Lobby()
  const now = 1_000_000
  const given = Array.from({ length: 1000 }, () => lobby.offer(now))
  const counts = new Map<string, number>()
  for (const code of given) counts.set(code, (counts.get(code) ?? 0) + 1)
  assert.equal(counts.size, Math.ceil(1000 / FILL_TO))
  assert.ok([...counts.values()].every(count => count <= FILL_TO) && given.every(code => CAMPUS_CODE.test(code)))
  for (const [code, people] of counts) lobby.report(code, people, now + 500)
  lobby.report(given[0], 5, now + 1000)
  lobby.report(given[999], 3, now + 1000)
  assert.equal(lobby.offer(now + 20_000), given[0], 'the fullest with space')
  assert.notEqual(lobby.offer(now + 20_000, [given[0]]), given[0])
  assert.ok(!counts.has(lobby.offer(now + 200_000)))
  assert.equal(new Lobby(lobby.listings()).offer(now + 200_001), lobby.offer(now + 200_001), 'picks up after a restart')
})

test('without a lobby people still meet, and spread out when it is busy', () => {
  assert.ok(new Set(Array.from({ length: 200 }, () => spareCampus(0))).size <= 4)
  assert.ok(new Set(Array.from({ length: 5000 }, () => spareCampus(5))).size === 128)
  for (let i = 0; i < 500; i++) assert.ok(CAMPUS_CODE.test(spareCampus(i % 20)) && CAMPUS_CODE.test(campusCode()))
})

test('the clock believes the quickest reply and never jumps', () => {
  let local = 5000
  const clock = new Clock(() => local, () => 1_000_000)
  assert.equal(clock.now(), 1_000_000)
  const reply = (out: number, back: number) => {
    const sentAt = local
    local += out + back
    clock.heard(2_000_000 + sentAt + out, sentAt)
  }
  reply(300, 20)
  reply(20, 22)
  reply(500, 20)
  for (let i = 0; i < 300; i++) clock.update(1 / 60)
  assert.ok(Math.abs(clock.now() - (2_000_000 + local)) < 2)
  let before = clock.now()
  for (let i = 0; i < 600; i++) {
    if (i === 100) {
      clock.restart()
      clock.heard(2_000_000 + local + 900, local)
    }
    local += 16
    clock.update(0.016)
    const step = clock.now() - before
    before = clock.now()
    assert.ok(step > 14 && step < 18)
  }
})

test('movement between updates is smooth, late or not', () => {
  const track = new Track()
  // Walking east at 5 m/s, updates every 160 ms with jitter, drawn at 60 frames a second 200 ms behind.
  let sent = 0
  let previous: number | null = null
  let worst = 0
  for (let now = 0; now < 6000; now += 16) {
    while (sent <= now) {
      track.push(at({ x: (sent / 1000) * 5, speed: 5, yaw: Math.PI * 2 - 0.02 }), sent)
      sent += 130 + Math.random() * 60
    }
    track.follow(now - 200, 0.016)
    if (now > 1000 && previous !== null) worst = Math.max(worst, Math.abs(track.now.x - previous - 0.08))
    previous = track.now.x
  }
  assert.ok(worst < 0.03, `worst step was off by ${worst}`)
  assert.ok(!track.lost)
  track.follow(sent + 5000, 0.016)
  assert.ok(track.lost, 'someone who goes silent mid-stride is hidden')
})

test('turning past north goes the short way, jumps snap, and a rest is not a slow drift', () => {
  const track = new Track()
  track.push(at({ yaw: 6.2 }), 0)
  track.push(at({ yaw: 0.1 }), 160)
  track.follow(80, 1)
  assert.ok(Math.cos(track.now.yaw - 0.01) > 0.99)

  track.push(at({ x: 1, speed: 4 }), 10_000)
  track.follow(9000, 1)
  assert.ok(track.now.x < 0.01, 'still standing a second before setting off')

  track.push(at({ x: 600 }), 10_160)
  track.follow(9960, 0.016)
  assert.equal(track.now.x, 600)
})
