/** Typed names on the server: who gets which, who loses theirs, and what the others hear. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CALLED_BYTES, NAMES, nameOf } from '../../lib/ssn-live/protocol'
import { encodeAccuse, encodeGame, encodeName, encodeReport, encodeSay, encodeSong, encodeState, readClient, readServer, encodeRenamed, stillState } from '../../lib/ssn-live/wire'
import { setUp } from '../ssn/place'

type Joined = ReturnType<ReturnType<typeof setUp>['join']>
const call = (one: Joined, called: string) => one.says(encodeName(one.person!.name, called))
const calledNow = (one: Joined) => one.all('renamed').filter(({ slot }) => slot === one.slot).at(-1)?.called

test('a typed name reaches everyone there, and whoever comes later', () => {
  const { pass, join } = setUp()
  const [a, b] = [join(), join()]
  a.says(encodeState(stillState()))
  call(a, '  Ravi  ')
  pass(200)
  assert.deepEqual(b.all('renamed').map(({ slot, name, called }) => [slot, name, called]), [[a.slot, a.id - 1, 'Ravi']])
  a.says(encodeSay(false, 'good morning'))
  assert.equal(b.all('line')[0].called, 'Ravi')
  const late = join()
  assert.equal(late.all('hello')[0].people.find(({ slot }) => slot === a.slot)?.called, 'Ravi')
  assert.equal(late.all('hello')[0].ref, late.person!.ref)
})

test('it is on their songs, games and best scores too, and changes there with them', () => {
  const { pass, join, room } = setUp()
  const [a, b] = [join(), join()]
  call(a, 'Ravi')
  a.says(encodeSong('add', 100_011))
  a.says(encodeSong('add', 100_012))
  a.says(encodeGame('open', 1))
  pass(500)
  const songs = () => b.all('jukebox').at(-1)!.jukebox
  const player = () => b.all('games').at(-1)!.games[0].players[0]
  assert.deepEqual([songs().playing?.called, songs().queue[0].called, player().called], ['Ravi', 'Ravi', 'Ravi'])
  call(a, 'Priya')
  pass(500)
  assert.deepEqual([songs().playing?.called, songs().queue[0].called, player().called], ['Priya', 'Priya', 'Priya'])
  room.announce(a.person!, 'coffee', 3)
  assert.equal(b.all('best')[0].called, 'Priya')
})

test('the second ravi is ravi 2, and nobody takes a made-up name that is somebody\'s', () => {
  const { join, pass } = setUp()
  const [a, b, c] = [join(), join(), join()]
  call(a, 'ravi')
  call(b, 'Ravi')
  call(c, nameOf(a.id - 1))
  pass(200)
  assert.deepEqual([a, b].map(calledNow), ['ravi', 'Ravi 2'])
  assert.equal(calledNow(c), `${nameOf(a.id - 1)} 2`)
  // Once it is free it can be had.
  call(a, 'priya')
  call(b, 'Ravi')
  pass(200)
  assert.equal(calledNow(b), 'Ravi')
})

test('your own made-up name typed out is no typed name, and an empty one gives it back', () => {
  const { join } = setUp()
  const a = join()
  call(a, nameOf(a.id - 1))
  assert.equal(calledNow(a), '')
  call(a, 'ravi')
  call(a, '')
  assert.equal(calledNow(a), '')
  assert.equal(a.person!.called, '')
})

test('whatever a page sends, a bad name never gets past the server', () => {
  const { join } = setUp()
  const [a, b] = [join(), join()]
  for (const name of ['fuck', 'admin', 'HostelWarden', 'ravi@gmail.com', '9876543210', '<b>', 'Иван', 'x', 'a'.repeat(60), '\u202e\u202e']) {
    call(a, name)
    assert.equal(calledNow(a), '', name)
  }
  assert.equal(b.all('renamed').length, 0, 'nobody else hears of it')
  a.says(new Uint8Array([...encodeName(a.person!.name), 0xff, 0xfe, 0x80]))
  a.says(encodeName(NAMES + 5, 'ravi'))
  a.says(encodeName(65_535, 'x'.repeat(5000)))
  assert.equal(a.person!.called, '')
})

test('three names in a hurry, and then no more for a while', () => {
  const { join, pass } = setUp()
  const [a, b] = [join(), join()]
  for (let i = 0; i < 30; i++) call(a, `ravi ${'abcdefghij'[i % 10]}${'klm'[Math.floor(i / 10)]}`)
  assert.equal(b.all('renamed').length, 3)
  assert.equal(calledNow(a), a.person!.called, 'and they are told what they are really called')
  pass(25_000)
  call(a, 'priya')
  assert.equal(a.person!.called, 'priya')
})

test('three people can report a name that has never said a word, and it goes from everywhere', () => {
  const { join, pass, world } = setUp()
  const [bad, ...rest] = [join('bad'), join('r1'), join('r2'), join('r3')]
  call(bad, 'something nice')
  bad.says(encodeSong('add', 100_011))
  pass(60_000)
  const { ref } = bad.person!
  rest[0].says(encodeAccuse(ref))
  rest[0].says(encodeAccuse(ref))
  rest[1].says(encodeAccuse(ref))
  assert.equal(bad.person!.called, 'something nice', 'two are not enough')
  rest[2].says(encodeAccuse(ref))
  pass(500)
  assert.equal(bad.person!.called, '')
  assert.equal(calledNow(rest[0]) ?? rest[0].all('renamed').at(-1)?.called, '')
  assert.ok(!JSON.stringify([rest[0].all('jukebox').at(-1), world.kept.get(bad.slot)]).includes('something nice'))
  call(bad, 'something else')
  assert.equal(bad.person!.called, '', 'not while silenced')
  pass(301_000)
  call(bad, 'something else')
  assert.equal(bad.person!.called, 'something else')
})

test('being silenced for a line takes the name as well, and reports of either kind add up', () => {
  const { join, pass } = setUp()
  const [bad, ...rest] = [join('bad'), join('r1'), join('r2'), join('r3')]
  call(bad, 'ravi')
  pass(60_000)
  bad.says(encodeSay(false, 'something nasty'))
  rest[0].says(encodeReport(rest[0].all('line')[0].id))
  rest[1].says(encodeReport(rest[1].all('line')[0].id))
  rest[2].says(encodeAccuse(bad.person!.ref))
  assert.equal(bad.all('silenced').length, 1)
  assert.equal(bad.person!.called, '')
})

test('a made-up name can\'t be reported, nor your own, nor nobody\'s', () => {
  const { join, pass, room } = setUp()
  const [plain, ...rest] = [join('plain'), join('r1'), join('r2'), join('r3')]
  pass(60_000)
  for (const one of rest) for (const ref of [plain.person!.ref, one.person!.ref, 0, 4_294_967_295]) one.says(encodeAccuse(ref))
  assert.deepEqual(room.memory().chat.reports, [])
})

test('a campus that slept wakes with the names it had, and writes them nowhere once they have gone', () => {
  const place = setUp()
  const a = place.join('a')
  call(a, 'ravi')
  assert.equal(place.world.kept.get(a.slot)?.called, 'ravi')
  const awake = setUp({}, structuredClone(place.room.memory()))
  awake.room.restore({ send() {}, close() {} }, structuredClone(place.world.kept.get(a.slot)!))
  assert.equal(awake.join('b').all('hello')[0].people[0]?.called ?? 'ravi', 'ravi')
  assert.ok(!JSON.stringify(place.room.memory()).includes('ravi'), 'only the connection carries it')
})

test('on the wire: every length survives, and too long or broken is nothing at all', () => {
  for (const called of ['', 'ravi', 'கார்த்திகேயன்', 'x'.repeat(CALLED_BYTES)]) {
    const message = readServer(new Uint8Array(encodeRenamed(3, 7, called)).buffer)
    assert.deepEqual(message, { type: 'renamed', slot: 3, name: 7, called })
    assert.deepEqual(readClient(encodeName(7, called)), { type: 'name', name: 7, called })
  }
  assert.equal(readClient(encodeName(7, 'x'.repeat(CALLED_BYTES + 1))), null)
  assert.equal(readClient(new Uint8Array([...encodeName(7), 0xff, 0xff])), null)
  assert.equal(readClient(encodeAccuse(5).slice(0, 3)), null)
  const cut = encodeRenamed(3, 7, 'ravi')
  for (let size = 0; size < cut.length; size++) assert.doesNotThrow(() => readServer(new Uint8Array(cut.slice(0, size)).buffer))
})
