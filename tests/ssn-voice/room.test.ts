/** The campus's part in people talking: who may be in the call, and what is passed on to whom. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SIGNAL_LARGEST, VOICE_SEATS } from '../../lib/ssn-live/protocol'
import { Room, type Person } from '../../lib/ssn-live/room'
import { carried, Meter, readLimit } from '../../lib/ssn-live/voice-meter'
import { apart, inReach, loudness } from '../../lib/ssn-live/voice-range'
import { encodeAccuse, encodeMic, encodePass, encodeProfile, encodeSignal, encodeState, encodeVoice, encodeVoices, readClient, readServer, type FromServer, type Pass } from '../../lib/ssn-live/wire'
import { at, setUp } from './../ssn/place'

const PASS: Pass = { servers: [{ urls: ['turn:relay.example'], username: 'u', credential: 'c' }], relay: true, until: 5 }

/** A campus with a relay that answers when the test says so. */
function withVoice({ party = false } = {}) {
  let now = 1_000_000
  const asking: Person[] = []
  const torn: string[] = []
  const room: Room = new Room({ now: () => now, later() {}, score() {}, keep() {}, remember() {}, admit: person => void asking.push(person), tearUp: user => void torn.push(user) }, { party })
  const join = (key: string, x: number | null = 0, address = key, speaks = true) => {
    const heard: FromServer[] = []
    const person = room.join({ send: bytes => void heard.push(readServer(new Uint8Array(bytes).buffer) as FromServer), close() {} }, key, address, null, speaks)
    assert.ok(person)
    const says = (bytes: Uint8Array) => room.hear(person.slot, bytes)
    if (x !== null) says(encodeState(at({ x, z: 10 })))
    const all = <T extends FromServer['type']>(type: T) => heard.filter((message): message is Extract<FromServer, { type: T }> => message.type === type)
    const enter = () => {
      says(encodeVoice(true))
      const mine = asking.indexOf(person)
      if (mine >= 0) room.admit(asking.splice(mine, 1)[0], { pass: PASS, user: `relay-${key}` })
    }
    return { person, says, all, enter, talkers: () => all('voices').at(-1)?.refs }
  }
  return { room, join, asking, torn, wait: (ms: number) => void (now += ms) }
}

test('the messages survive the trip', () => {
  assert.deepEqual(readClient(encodeVoice(true)), { type: 'voice', on: true })
  assert.deepEqual([true, false].map(on => readClient(encodeMic(on))), [{ type: 'mic', on: true }, { type: 'mic', on: false }])
  assert.deepEqual(readClient(encodeSignal(4_000_000_000, 'வணக்கம்')), { type: 'signal', ref: 4_000_000_000, text: 'வணக்கம்' })
  assert.deepEqual(readServer(encodeVoices([1, 4_000_000_000]).buffer), { type: 'voices', refs: [1, 4_000_000_000] })
  assert.deepEqual(readServer(encodePass(PASS).buffer as ArrayBuffer), { type: 'pass', pass: PASS, no: 'down' })
  assert.deepEqual(readServer(encodePass(null, 'full').buffer as ArrayBuffer), { type: 'pass', pass: null, no: 'full' })
  assert.equal(readServer(new Uint8Array([15, 123, 1]).buffer), null, 'half a pass is no pass')
})

test('without a relay nobody is told of any voice, and asking for it does nothing', () => {
  const { join } = setUp()
  const a = join()
  a.says(encodeVoice(true))
  assert.equal(a.all('voices').length + a.all('pass').length, 0)
})

test('nobody is in the call before they have their pass, and everybody hears when they come and go', () => {
  const { join, room, asking, torn } = withVoice()
  const [a, b] = [join('a'), join('b')]
  assert.deepEqual(a.talkers(), [])
  a.says(encodeVoice(true))
  a.says(encodeVoice(true))
  assert.equal(asking.length, 1, 'asking twice is asking once')
  assert.deepEqual(b.talkers(), [])
  room.admit(asking[0], { pass: PASS, user: 'relay-a' })
  assert.deepEqual(a.all('pass').map(({ pass }) => pass?.servers.length), [1])
  assert.deepEqual(b.talkers(), [a.person.ref])
  room.leave(a.person.slot)
  assert.deepEqual([b.talkers(), torn], [[], ['relay-a']], 'their pass is torn up when the line drops')
})

test('a page from before there was voice hears nothing of it, so what it says it has read still adds up', () => {
  const { join } = withVoice()
  const [old, a] = [join('old', 0, 'old', false), join('a')]
  const before = old.person.sent
  for (let i = 0; i < 3; i++) {
    a.enter()
    a.says(encodeVoice(false))
  }
  old.says(encodeVoice(true))
  assert.deepEqual([old.all('voices').length, old.all('pass').length, old.person.sent], [0, 0, before])
  assert.ok(a.all('voices').length > 6)
})

test('a pass for somebody who has gone meanwhile is torn up', () => {
  const { join, room, asking, torn } = withVoice()
  const [a, b] = [join('a'), join('b')]
  a.says(encodeVoice(true))
  b.says(encodeVoice(true))
  a.says(encodeVoice(false))
  room.leave(b.person.slot)
  for (const person of asking) room.admit(person, { pass: PASS, user: person.key })
  assert.deepEqual([torn, room.lines().open, a.person.voice], [['a', 'b'], 0, false])
})

test('the call holds so many, and says why to the next', () => {
  const { join } = withVoice()
  const people = Array.from({ length: VOICE_SEATS + 1 }, (_, i) => join(`p${i}`))
  people.forEach(person => person.enter())
  assert.equal(people[0].talkers()?.length, VOICE_SEATS)
  assert.equal(people.at(-1)?.all('pass')[0].no, 'full')
})

test('strangers can only reach whoever is near them, and friends anybody', () => {
  for (const party of [false, true]) {
    const { join, room } = withVoice({ party })
    const [a, near, far, silent] = [join('a', 0), join('near', 20), join('far', 300), join('silent', 5)]
    for (const each of [a, near, far]) each.enter()
    for (const each of [near, far, silent]) a.says(encodeSignal(each.person.ref, 'psst'))
    silent.says(encodeSignal(a.person.ref, 'psst'))
    assert.deepEqual([near, far, silent].map(each => each.all('signal').length), [1, party ? 1 : 0, 0])
    assert.equal(near.all('signal')[0].ref, a.person.ref, 'and it says who it is from')
    assert.equal(a.all('signal').length, 0, 'whoever is not in the call reaches nobody')
    assert.equal(room.lines().open, party ? 6 : 2)
  }
})

test('somebody in their own room is near nobody', () => {
  const { join, room } = withVoice()
  const [a, b] = [join('a'), join('b')]
  a.enter()
  b.enter()
  assert.equal(room.lines().open, 2)
  b.says(encodeProfile({ look: b.person.look, where: 3, closed: false, listening: true }))
  assert.equal(room.lines().open, 0)
})

test('three reports about a voice put it out of the call, and it can\'t come straight back', () => {
  const { join, wait } = withVoice()
  const rude = join('rude')
  const others = ['x', 'y', 'z'].map(key => join(key))
  rude.enter()
  wait(61_000)
  others.forEach(other => other.says(encodeAccuse(rude.person.ref)))
  assert.deepEqual([others[0].talkers(), rude.all('pass').at(-1)?.no], [[], 'muted'])
  rude.says(encodeVoice(true))
  assert.equal(rude.all('pass').at(-1)?.no, 'muted')
  wait(301_000)
  rude.enter()
  assert.deepEqual(others[0].talkers(), [rude.person.ref])
})

test('only the messages of a call may be long, and not endlessly', () => {
  const { join } = withVoice()
  const [a, b] = [join('a'), join('b')]
  a.enter()
  b.enter()
  a.says(encodeSignal(b.person.ref, 'x'.repeat(6000)))
  a.says(encodeSignal(b.person.ref, 'x'.repeat(SIGNAL_LARGEST)))
  assert.deepEqual(b.all('signal').map(({ text }) => text.length), [6000])
})

test('when the month is spent the call ends for everybody', () => {
  const { join, room } = withVoice()
  const [a, b] = [join('a'), join('b')]
  a.enter()
  b.enter()
  room.endCall('spent')
  assert.deepEqual([a, b].map(each => each.all('pass').at(-1)?.no), ['spent', 'spent'])
  assert.deepEqual(a.talkers(), [])
})

test('voices fade with distance, and friends never quite lose each other', () => {
  assert.equal(loudness(3, false), 1)
  assert.equal(loudness(100, false), 0)
  assert.equal(loudness(null, false), 0)
  assert.ok(loudness(10, false) > loudness(20, false) && loudness(20, false) > loudness(35, false) && loudness(40, false) > 0.4)
  assert.ok(loudness(900, true) > 0.2 && loudness(null, true) > 0.2 && loudness(3, true) === 1)
  assert.ok(inReach(95, false) && !inReach(110, false) && inReach(110, false, true) && !inReach(125, false, true) && inReach(null, true) && !inReach(null, false, true))
  assert.equal(apart({ where: 0, at: { x: 0, z: 0 } }, { where: 2, at: { x: 0, z: 0 } }), null)
})

test('only a mic that is on counts as talking, and so does one nobody has heard about', () => {
  const { join, room } = withVoice()
  const [a, b, c] = [join('a'), join('b'), join('c')]
  a.says(encodeMic(false))
  for (const each of [a, b, c]) each.enter()
  assert.deepEqual(room.lines(), { open: 6, talking: 6 }, 'said before they were in the call, so not heard')
  for (const each of [a, b, c]) each.says(encodeMic(false))
  assert.deepEqual(room.lines(), { open: 6, talking: 0 })
  b.says(encodeMic(true))
  assert.deepEqual(room.lines(), { open: 6, talking: 2 })
  c.says(encodeState(at({ x: 500, z: 10 })))
  b.says(encodeVoice(false))
  b.enter()
  assert.equal(b.person.mic, true, 'a new call starts from nothing')
  assert.equal(carried({ open: 0, talking: 0 }, 15), 0)
  assert.ok(carried({ open: 6, talking: 6 }, 15) > 20 * carried({ open: 6, talking: 0 }, 15))
})

test('the meter adds up a month, closes at the limit and starts again on the first', () => {
  const [december, january] = [Date.UTC(2026, 11, 31, 23), Date.UTC(2027, 0, 1, 1)]
  const meter = new Meter(readLimit('2'))
  meter.add(1.5e9, december)
  assert.equal(meter.isSpent(december), false)
  meter.add(-5e9, december)
  meter.add(0.5e9, december)
  assert.equal(new Meter(2e9, meter.state).isSpent(december), true)
  assert.equal(meter.isSpent(january), false)
  assert.deepEqual([readLimit(undefined), readLimit(''), readLimit('lots'), readLimit('0')], [800e9, 800e9, 800e9, 0])
  assert.equal(new Meter(0).isSpent(december), true)
})
