import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AVATAR_CODES, packAvatar, randomAvatar, unpackAvatar } from '../../lib/ssn-live/avatar'
import { COUNTDOWN, Games, KEEP_PLACE } from '../../lib/ssn-live/games'
import { Jukebox, NOBODY, SONG_TURN } from '../../lib/ssn-live/jukebox'
import { Lobby } from '../../lib/ssn-live/lobby'
import { campusCode, CAMPUS_CODE, CHAT_PHRASES, COMMON_ROOM, COMMON_SHELVES, isParty, MY_ROOM, readChatMode, REFUSED, SEATS, SHELF_SIZE, TAKEN } from '../../lib/ssn-live/protocol'
import { ambientAt, QUEUE_MOST } from '../../lib/ssn-live/setlist'
import {
  encodeGame, encodeNudge, encodePhrase, encodePlay, encodeProfile, encodeReport, encodeResult, encodeSay, encodeShelf, encodeSong, encodeState, PLAY_SIZE, readClient,
  type Profile,
} from '../../lib/ssn-live/wire'
import { freshRack, packRack, playOut, unpackRack, type Rack } from '../../lib/ssn-world/common-room-carrom'
import { after, freshGame, moves, packGame, unpackGame, type Game } from '../../lib/ssn-world/common-room-chess'
import { CARROM_SEATS, CHESS_SEATS, PONG_ENDS } from '../../lib/ssn-world/common-room-plan'
import { freshMatch, packMatch, unpackMatch } from '../../lib/ssn-world/common-room-pong'
import { SHELF } from '../../lib/ssn-world/common-room-sync'
import { at, setUp } from './place'

const profile = (part: Partial<Profile> = {}) => encodeProfile({ look: 0, where: 0, closed: false, listening: true, ...part })
const words = (...letters: number[]) => letters.map(letter => String.fromCharCode(97 + letter)).join('')
type Visitor = ReturnType<ReturnType<typeof setUp>['join']>
const heardBy = (visitor: Visitor) => visitor.all('line').map(line => line.text ?? CHAT_PHRASES[line.phrase])

test('an avatar crosses whole, and numbers that are nobody do not', () => {
  for (let i = 0; i < 2000; i++) {
    const look = packAvatar(randomAvatar())
    const message = readClient(profile({ look, where: 1, closed: true, listening: false }))
    assert.deepEqual(message, { type: 'profile', look, where: 1, closed: true, listening: false })
    assert.equal(packAvatar(unpackAvatar(look)), look)
  }
  for (const look of [AVATAR_CODES, AVATAR_CODES + 1, 2 ** 53 - 1, 2 ** 55]) assert.equal(readClient(profile({ look })), null)
  assert.equal(readClient(profile({ where: 4 })), null)

  const { room, pass, join } = setUp()
  const [a, b] = [join(), join()]
  assert.equal(b.all('hello')[0].look, join(b.person?.key).all('hello')[0].look, 'dressed the same way each time until they choose')
  const again = [...room.people.values()].at(-1)
  assert.ok(again)
  const look = packAvatar(randomAvatar())
  room.hear(again.slot, profile({ look }))
  room.hear(again.slot, encodeState(at({ x: 1 })))
  pass(200)
  assert.equal(a.ticks().at(-1)?.arrived[0].look, look)
  a.heard.length = 0
  let last = 0
  for (let i = 0; i < 100; i++) {
    last = packAvatar(randomAvatar())
    room.hear(again.slot, profile({ look: last }))
    pass(100)
  }
  const outfits = a.ticks().flatMap(tick => tick.changed.map(change => change.look))
  assert.ok(new Set(outfits).size <= 14, `${new Set(outfits).size} changes of clothes in ten seconds`)
  pass(3000)
  assert.equal(a.ticks().flatMap(tick => tick.changed).at(-1)?.look, last, 'and ends in the last one chosen')
})

test('people elsewhere are listed, and nobody learns anything about your own room', () => {
  const { room, world, pass, join } = setUp()
  const [a, b] = [join(), join()]
  a.says(encodeState(at({ x: 1 })))
  b.says(encodeState(at({ x: 700, z: 90 })))
  pass(200)
  a.heard.length = 0
  b.says(profile({ where: MY_ROOM }))
  b.says(encodeState(at({ x: 123, z: 45 })))
  pass(500)
  b.says(encodeState(at({ x: 124, z: 45 })))
  pass(500)
  assert.deepEqual(a.ticks().flatMap(tick => tick.moved), [])
  assert.equal(a.ticks().at(-1)?.changed[0].where, MY_ROOM)
  assert.equal(world.kept.get(b.slot)?.state.x, 0, 'not even written down')
  const late = join()
  const seen = late.all('hello')[0].people.find(person => person.slot === b.slot)
  assert.deepEqual([seen?.where, seen?.placed, seen?.state.x], [MY_ROOM, false, 0])

  b.says(profile({ where: COMMON_ROOM }))
  b.says(encodeState(at({ x: 5, z: 6 })))
  pass(200)
  assert.equal(a.ticks().at(-1)?.moved[0].state.x, 5)
  // Straight into their own room without ever having been seen outside.
  const shy = join()
  shy.says(profile({ where: MY_ROOM, closed: true }))
  pass(200)
  const arrived = a.ticks().at(-1)?.arrived[0]
  assert.deepEqual([arrived?.slot, arrived?.placed, arrived?.closed], [shy.slot, false, true])
  assert.equal(room.people.get(shy.slot)?.placed, false)
})

test('near reaches those in earshot in the same place, all reaches everyone', () => {
  const { pass, join } = setUp()
  const [speaker, close, far, upstairs] = [join(), join(), join(), join()]
  speaker.says(encodeState(at({ x: 100 })))
  close.says(encodeState(at({ x: 120 })))
  far.says(encodeState(at({ x: 130 })))
  upstairs.says(profile({ where: COMMON_ROOM }))
  upstairs.says(encodeState(at({ x: 100 })))
  pass(2000)
  speaker.says(encodeSay(true, 'psst'))
  pass(2000)
  speaker.says(encodeSay(false, 'hello   campus\n'))
  pass(2000)
  speaker.says(encodePhrase(true, 5))
  assert.deepEqual([speaker, close, far, upstairs].map(heardBy), [['psst', 'hello campus', 'chai?'], ['psst', 'hello campus', 'chai?'], ['hello campus'], ['hello campus']])
  const [line] = close.all('line')
  assert.deepEqual([line.who, line.near, close.all('line').map(({ id }) => id - line.id)], [speaker.id, true, [0, 1, 2]])
})

test('chat keeps to the pace, the manners and the setting', () => {
  const free = setUp()
  const [a, b] = [free.join(), free.join()]
  for (let i = 0; i < 40; i++) {
    a.says(encodeSay(false, `line ${words(i % 26, i % 7)}`))
    free.pass(500)
  }
  assert.ok(heardBy(b).length <= 12 && heardBy(b).length >= 10, `${heardBy(b).length} lines in 20 seconds`)
  free.pass(60_000)
  b.heard.length = 0
  for (const text of ['look at example.com', 'call 98765 43210', '\u202e\u200b', 'z'.repeat(9000)]) {
    a.says(encodeSay(false, text))
    free.pass(2000)
  }
  assert.deepEqual(heardBy(b), [])
  a.says(encodeSay(false, 'z'.repeat(400)))
  assert.equal(heardBy(b)[0]?.length, 140)
  a.says(new Uint8Array([6, 0, 0xff, 0xfe, 0x41]))
  assert.equal(heardBy(b).length, 1, 'broken text is not text')

  const ready = setUp({ chat: 'phrases' })
  const [c, d] = [ready.join(), ready.join()]
  assert.equal(c.all('hello')[0].chat, 1)
  for (const say of [encodeSay(false, 'free text'), encodeSay(false, 'bunk?'), encodeSay(false, 'Bunk?'), encodePhrase(false, 250), encodePhrase(false, 0)]) {
    c.says(say)
    ready.pass(2000)
  }
  assert.deepEqual(heardBy(d), ['bunk?', 'hi'])
  const off = setUp({ chat: 'off' })
  const [e, f] = [off.join(), off.join()]
  e.says(encodePhrase(false, 0))
  e.says(encodeSay(false, 'hi'))
  assert.deepEqual(heardBy(f), [])
  assert.deepEqual([readChatMode(undefined, 'phrases'), readChatMode('ON', 'phrases'), readChatMode(' on ', 'phrases'), readChatMode('off', 'on')], ['phrases', 'phrases', 'on', 'off'])
})

test('three reporters from different places take someone\'s free text away for five minutes', () => {
  const { room, world, pass, join } = setUp()
  const [bad, ...rest] = [join('bad', 'bad place'), join('r1'), join('r2'), join('r3'), join('r4')]
  pass(60_000)
  bad.says(encodeSay(false, 'something nasty'))
  const [line] = rest[0].all('line')
  for (let i = 0; i < 4; i++) rest[0].says(encodeReport(line.id))
  rest[1].says(encodeReport(line.id))
  bad.says(encodeReport(line.id))
  rest[1].says(encodeReport(4_000_000_000))
  assert.equal(bad.all('silenced').length, 0, 'one person cannot do it alone')
  rest[2].says(encodeReport(line.id))
  assert.deepEqual(bad.all('silenced').map(({ left }) => left), [300_000])
  pass(2000)
  bad.says(encodeSay(false, 'still here'))
  pass(2000)
  bad.says(encodePhrase(false, 1))
  assert.deepEqual(heardBy(rest[3]), ['something nasty', 'attendance?'], 'ready-made lines are harmless')
  room.leave(bad.slot)
  const back = join('bad', 'bad place')
  assert.deepEqual(back.all('silenced').map(({ left }) => left), [296_000], 'coming back does not return it')
  assert.equal(join('another name', 'bad place').all('silenced').length, 1, 'nor does a new key')
  assert.equal(join('someone else').all('silenced').length, 0)
  const awake = setUp({}, { ...structuredClone(room.memory()), emptyAt: world.now })
  awake.world.now = world.now
  assert.equal(awake.join('bad').all('silenced').length, 1, 'nor does the campus going to sleep')

  pass(296_000)
  back.says(encodeSay(false, 'sorry about that'))
  assert.equal(heardBy(rest[3]).at(-1), 'sorry about that', 'then it ends by itself')
  for (const person of rest.slice(0, 3)) person.says(encodeReport(line.id))
  assert.equal(back.all('silenced').length, 1, 'the same line does not count twice')
  assert.equal(join('bad 2', 'bad place').all('silenced').length, 0)
})

test('many tabs behind one address, or people who have only just come, silence nobody', () => {
  const { pass, join } = setUp()
  const [good, friend] = [join('good'), join('friend')]
  const tabs = Array.from({ length: 12 }, (_, i) => join(`tab ${i}`, 'one place'))
  pass(60_000)
  good.says(encodeSay(false, 'hello all'))
  const [{ id }] = friend.all('line')
  const late = join('late')
  for (const person of [...tabs, friend, late]) person.says(encodeReport(id))
  pass(2000)
  good.says(encodeSay(false, 'two places and a newcomer'))
  assert.equal(good.all('silenced').length, 0)
  assert.equal(heardBy(friend).length, 2)
  pass(60_000)
  good.says(encodeSay(false, 'by now there are three'))
  assert.equal(good.all('silenced').length, 1, 'a report by a newcomer counts once they have been here a while')
  assert.equal(heardBy(friend).length, 2)
})

test('the jukebox: two each, twenty in all, most wanted first, nonsense refused', () => {
  const { room, pass, join } = setUp()
  const people = Array.from({ length: 14 }, () => join())
  const box = () => people[0].all('jukebox').at(-1)?.jukebox
  for (const track of [0, -1, 1.5, Number.NaN, Infinity, 1e15, 99_999]) people[0].says(encodeSong('add', track))
  pass(200)
  assert.equal(box()?.playing, null)
  people.forEach((person, i) => [1, 2, 3].forEach(n => person.says(encodeSong('add', 101_000 + i * 10 + n))))
  pass(200)
  assert.equal(box()?.playing?.track, 101_001)
  assert.equal(box()?.queue.length, QUEUE_MOST)
  assert.ok(Math.max(...people.map(({ id }) => box()?.queue.filter(song => song.by === id).length ?? 9)) <= 2)
  for (const person of [people[1], people[2], people[2], people[3]]) person.says(encodeSong('vote', 101_032))
  people[4].says(encodeSong('add', 101_022))
  people[4].says(encodeSong('remove', 101_011))
  pass(200)
  assert.deepEqual(box()?.queue.slice(0, 2).map(({ track, votes }) => [track, votes]), [[101_032, 3], [101_022, 2]])
  assert.ok(box()?.queue.some(song => song.track === 101_011), 'only your own can be taken back')
  people[1].says(encodeSong('remove', 101_011))
  pass(200)
  assert.ok(!box()?.queue.some(song => song.track === 101_011))
  assert.equal(room.memory().jukebox.queue.length, QUEUE_MOST - 1)
})

test('skipping takes more than a third of those listening, at least two, or just you when alone', () => {
  const { pass, join, room } = setUp()
  const people = [join()]
  const box = () => people[0].all('jukebox').at(-1)?.jukebox
  const skip = (i: number) => people[i].says(encodeSong('skip', 0))
  ;[100_501, 100_502].forEach(track => people[0].says(encodeSong('add', track)))
  pass(200)
  skip(0)
  pass(200)
  assert.equal(box()?.playing?.track, 100_502, 'alone')
  while (people.length < 9) people.push(join())
  ;[100_503, 100_504].forEach(track => people[1].says(encodeSong('add', track)))
  pass(2000)
  assert.equal(box()?.skipsNeeded, 4)
  skip(1)
  skip(1)
  skip(2)
  skip(3)
  pass(200)
  assert.deepEqual([box()?.playing?.track, box()?.skips], [100_502, 3])
  // Those who aren't listening don't count, either way.
  for (let i = 4; i < 9; i++) people[i].says(profile({ listening: false }))
  skip(8)
  pass(200)
  assert.equal(box()?.playing?.track, 100_503)
  assert.equal(box()?.skips, 0)
  room.leave(people[1].slot)
  room.leave(people[2].slot)
  pass(200)
  assert.equal(box()?.skipsNeeded, 2)
})

test('songs follow the clock: nothing is sent when one ends, and latecomers hear the same moment', () => {
  const { world, room, pass, join } = setUp()
  const a = join()
  ;[100_011, 100_012].forEach(track => a.says(encodeSong('add', track)))
  pass(500)
  const [heard, saved] = [a.heard.length, world.remembered]
  const page = new Jukebox()
  page.load(structuredClone(a.all('jukebox').at(-1)?.jukebox) as Jukebox['state'], world.now)
  const started = page.playing(world.now)?.startedAt ?? 0
  pass(SONG_TURN + 2000)
  assert.deepEqual([a.heard.length, world.remembered], [heard, saved], 'no messages and nothing to write down')
  assert.equal(world.due, null, 'no timer keeping it awake')
  const late = new Jukebox()
  late.load(join().all('jukebox')[0].jukebox, world.now)
  for (const box of [page, late]) assert.deepEqual(box.playing(world.now), { track: 100_012, by: a.id, ref: a.person!.ref, startedAt: started + SONG_TURN })
  pass(SONG_TURN)
  // Then the setlist, the same for everyone, for as long as you like, with no memory needed.
  for (let i = 0; i < 50; i++) {
    pass(SONG_TURN * 0.7)
    assert.deepEqual(page.playing(world.now), late.playing(world.now))
    assert.equal(page.playing(world.now)?.by, NOBODY)
    const { startedAt = 0 } = page.playing(world.now) ?? {}
    assert.ok(world.now >= startedAt && world.now < startedAt + SONG_TURN)
  }
  const untouched = new Jukebox().playing(world.now)
  assert.deepEqual([untouched?.track, untouched?.startedAt], [ambientAt(world.now).track, ambientAt(world.now).startedAt], 'the same setlist on every campus')

  const jumped = new Jukebox()
  jumped.add(7, 1, 'k', world.now)
  assert.ok((jumped.playing(world.now - 3_600_000)?.startedAt ?? Infinity) <= world.now - 3_600_000, 'a clock put back does not leave an hour of silence')
  const empty = new Jukebox(undefined, [])
  assert.equal(empty.playing(5), null)
  assert.ok(!empty.skip('k', new Set(['k']), 5))
})

test('a game: gather, start together, one believable result each', () => {
  const { world, pass, join } = setUp()
  const people = Array.from({ length: 10 }, () => join())
  const [host, guest, watcher] = people
  const games = () => watcher.all('games').at(-1)?.games ?? []
  host.says(encodeGame('open', 1))
  pass(200)
  const [{ id, seed }] = games()
  host.says(encodeGame('open', 1))
  host.says(encodeGame('start'))
  pass(200)
  assert.deepEqual([games().length, games()[0].startsAt], [1, 0], 'one game each, and nobody races alone')
  people.slice(1).forEach(person => person.says(encodeGame('join', id)))
  guest.says(encodeGame('start'))
  pass(200)
  assert.deepEqual([games()[0].players.length, games()[0].startsAt, games()[0].seed], [8, 0, seed])
  guest.says(encodeResult(20_000))
  host.says(encodeGame('start'))
  const startsAt = world.now + COUNTDOWN
  pass(200)
  assert.equal(games()[0].startsAt, startsAt)
  host.says(encodeResult(20_000))
  pass(COUNTDOWN + 29_800)
  for (const result of [5, 10_000, 60_000, 30_000, 25_000]) host.says(encodeResult(result))
  pass(200)
  assert.deepEqual(games()[0].players.map(player => player.result), [30_000, ...Array.from({ length: 7 }, () => null)])
  people.slice(1, 7).forEach(person => person.says(encodeGame('leave')))
  pass(200)
  assert.equal(games()[0].done, false)
  people[7].says(encodeResult(30_400))
  pass(200)
  assert.equal(games()[0].done, true)
  host.says(encodeGame('open', 250))
  host.says(encodeGame('open', 5))
  pass(200)
  assert.deepEqual(games().map(game => game.kind), [1, 5])
})

test('losing the line mid-game keeps your place for a while', () => {
  const { room, pass, join } = setUp()
  const [a, b] = [join('a'), join('b')]
  a.says(encodeGame('open', 1))
  pass(200)
  const id = b.all('games').at(-1)?.games[0].id ?? 0
  b.says(encodeGame('join', id))
  a.says(encodeGame('start'))
  pass(5000)
  room.leave(a.slot)
  pass(200)
  assert.equal(b.all('games').at(-1)?.games[0].players[0].away, true)
  const back = join('a')
  pass(200)
  assert.deepEqual(back.all('games').at(-1)?.games[0].players.map(player => player.away), [false, false])
  room.leave(back.slot)
  pass(KEEP_PLACE + 1000)
  room.sweep()
  pass(200)
  assert.deepEqual(b.all('games').at(-1)?.games[0].players.map(player => player.who), [b.id])
  const games = new Games()
  games.open(1, 'k', 1, 1000)
  games.settle(700_000)
  assert.equal(games.sessions.length, 0, 'a game nobody starts is cleared away')
})

test('moves go to the other players only, at five a second', () => {
  const { world, pass, join } = setUp()
  const [a, b, c] = [join(), join(), join()]
  a.says(encodePlay(new Uint8Array([1])))
  a.says(encodeGame('open', 0))
  pass(200)
  b.says(encodeGame('join', b.all('games').at(-1)?.games[0].id ?? 0))
  pass(200)
  const from = world.now
  for (let i = 0; i < 80; i++) {
    a.says(encodePlay(new Uint8Array(PLAY_SIZE).fill(i)))
    pass(50)
  }
  const played = b.all('played')
  assert.ok(played.length <= 10 + ((world.now - from) / 1000) * 5 + 1 && played.length >= 25, `${played.length} in four seconds`)
  assert.deepEqual([played[0].who, played[0].bytes.length], [a.id, PLAY_SIZE])
  assert.deepEqual([a.all('played').length, c.all('played').length], [0, 0])
  assert.equal(readClient(encodePlay(new Uint8Array(PLAY_SIZE + 1))), null)
  c.says(encodeNudge(a.id, 1))
  c.says(encodeNudge(a.id, 99))
  c.says(encodeNudge(c.id, 1))
  assert.deepEqual(a.all('nudged').map(({ who, kind }) => [who, kind]), [[c.id, 1]])
  for (let i = 0; i < 50; i++) c.says(encodeNudge(b.id, 0))
  assert.ok(b.all('nudged').length <= 5)
})

/** People at the two sides of a table, and one standing about. */
function atTable(seats: { x: number; z: number }[]) {
  const place = setUp()
  const sit = (visitor: ReturnType<typeof place.join>, spot: { x: number; z: number }) => {
    visitor.says(profile({ where: COMMON_ROOM }))
    visitor.says(encodeState(at({ x: spot.x, z: spot.z })))
    place.pass(200)
  }
  const [white, black, third] = [place.join('white'), place.join('black'), place.join('third')]
  sit(white, seats[0])
  sit(third, { x: -179, z: 176 })
  const shelf = (key: number) => place.room.memory().shelf[key]
  return { ...place, sit, white, black, third, shelf }
}

test('a chess board is only taken from those sitting at it, each in turn', () => {
  const { room, pass, sit, white, black, third, shelf } = atTable(CHESS_SEATS)
  const put = (visitor: typeof white, game: Game) => visitor.says(encodeShelf(SHELF.chess, packGame(game)))
  const next = (game: Game): Game => ({ ...game, position: after(game.position, moves(game.position)[0]), last: moves(game.position)[0] })
  const ply = () => unpackGame(shelf(SHELF.chess))?.position.ply

  third.says(encodeShelf(SHELF.chess, packGame(freshGame(9))))
  assert.equal(shelf(SHELF.chess), undefined, 'not from someone standing about')
  assert.deepEqual(third.all('shelf').slice(COMMON_SHELVES).map(({ who, bytes }) => [who, bytes.length]), [[REFUSED, 0]], 'who is told what is there')
  // With a regular opposite, white moves for both.
  let game = freshGame(1)
  for (let i = 0; i < 3; i++) put(white, (game = next(game)))
  assert.equal(ply(), 3)

  sit(black, CHESS_SEATS[1])
  pass(2000)
  put(white, next(game))
  assert.equal(ply(), 3, 'it is black\'s move now')
  put(white, next(next(next(game))))
  assert.equal(ply(), 3, 'nor the one after next')
  put(black, (game = next(game)))
  assert.equal(ply(), 4)
  assert.equal(white.all('shelf').at(-1)?.who, black.id)
  put(black, next(game))
  assert.equal(ply(), 4)
  put(white, (game = next(game)))
  assert.equal(ply(), 5)

  const missed = after(after(freshGame(1).position, moves(freshGame(1).position)[3]), moves(after(freshGame(1).position, moves(freshGame(1).position)[3]))[0])
  put(black, { ...freshGame(1), position: missed })
  assert.equal(ply(), 5, 'a page that has missed a move is told, not believed')
  assert.equal(black.all('shelf').at(-1)?.who, REFUSED)
  const [before, wrong] = [game, { ...next(game), last: null }]
  put(black, wrong)
  assert.equal(ply(), 6)
  put(white, before)
  assert.equal(ply(), 5, 'a move against the rules is taken back by the other page')

  const true5 = [...shelf(SHELF.chess)]
  sit(third, CHESS_SEATS[1])
  put(third, next(game))
  assert.deepEqual([...shelf(SHELF.chess)], true5, 'standing on a taken seat is not sitting in it')
  for (const rubbish of [new Uint8Array(0), new Uint8Array(3), new Uint8Array(SHELF_SIZE).fill(255)]) black.says(encodeShelf(SHELF.chess, rubbish))
  assert.deepEqual([...shelf(SHELF.chess)], true5)
  assert.deepEqual([...third.all('shelf').at(-1)?.bytes ?? []], true5)

  put(black, { ...game, over: 'gave up' })
  assert.equal(unpackGame(shelf(SHELF.chess))?.over, 'gave up', 'either may give up')
  put(black, freshGame(2))
  assert.equal(unpackGame(shelf(SHELF.chess))?.round, 2, 'and start again')
  black.says(encodeState(at({ x: -179, z: 177 })))
  put(black, freshGame(3))
  assert.equal(unpackGame(shelf(SHELF.chess))?.round, 2, 'but not from across the room')
  room.leave(black.slot)
  assert.equal(room.people.get(third.slot)?.spot, 2)
  put(third, freshGame(4))
  assert.equal(unpackGame(shelf(SHELF.chess))?.round, 4, 'the seat goes to the next one there')
})

test('a carrom board follows the turns too, and table tennis only the two ends', () => {
  const { pass, sit, white, black, third, shelf } = atTable(CARROM_SEATS)
  const put = (visitor: typeof white, rack: Rack) => visitor.says(encodeShelf(SHELF.carrom, packRack(rack)))
  const shot = () => unpackRack(shelf(SHELF.carrom))?.shot
  const rack = freshRack(1)
  put(third, rack)
  assert.equal(shelf(SHELF.carrom), undefined)
  put(white, rack)
  sit(black, CARROM_SEATS[1])
  pass(2000)
  const one = playOut(rack, { place: 0, angle: 0, power: 0.1 }).rack
  assert.equal(one.turn, 1)
  put(black, one)
  assert.equal(shot(), 0)
  put(white, one)
  assert.equal(shot(), 1)
  put(white, playOut(one, { place: 0, angle: 0, power: 0.1 }).rack)
  assert.equal(shot(), 1)
  put(black, playOut(one, { place: 0, angle: 0, power: 0.1 }).rack)
  assert.equal(shot(), 2)

  const match = packMatch(freshMatch(1, true))
  third.says(encodeShelf(SHELF.pong, match))
  assert.equal(shelf(SHELF.pong), undefined)
  sit(third, { x: PONG_ENDS[0].x + 1, z: PONG_ENDS[0].z })
  third.says(encodeShelf(SHELF.pong, match))
  assert.deepEqual([...shelf(SHELF.pong)], [...match])
  sit(white, PONG_ENDS[1])
  pass(2000)
  const serial = () => unpackMatch(shelf(SHELF.pong))?.serial
  white.says(encodeShelf(SHELF.pong, packMatch(freshMatch(2, false))))
  third.says(encodeShelf(SHELF.pong, packMatch(freshMatch(2, true))))
  assert.deepEqual([serial(), unpackMatch(shelf(SHELF.pong))?.wall], [2, false], 'of two next words the first counts')
  assert.equal(third.all('shelf').at(-1)?.who, REFUSED)
})

test('the shelf: the common room\'s stays in the common room, and nobody can flood it', () => {
  const { room, world, pass, join } = setUp()
  const [a, b, outside] = [join(), join(), join()]
  const note = (key: number, ...bytes: number[]) => encodeShelf(key, new Uint8Array(bytes))
  const shelved = (visitor: Visitor) => visitor.all('shelf').map(({ key, who, bytes }) => [key, who, ...bytes])
  a.says(note(4, 9))
  assert.deepEqual(room.memory().shelf, {}, 'not from outside')
  for (const person of [a, b]) person.says(profile({ where: COMMON_ROOM }))
  a.says(note(4, 1, 2))
  a.says(note(9, 7))
  const empty = Array.from({ length: COMMON_SHELVES }, (_, key) => [key, 0])
  assert.deepEqual([shelved(a), shelved(b), shelved(outside)], [
    [[4, REFUSED], ...empty, [4, TAKEN, 1, 2]], [...empty, [4, a.id, 1, 2], [9, a.id, 7]], [[9, a.id, 7]],
  ], 'every write in the common room is answered, and only there are the empty ones told')
  const late = join()
  assert.deepEqual(shelved(late), [[9, 0, 7]])
  late.says(profile({ where: COMMON_ROOM }))
  assert.deepEqual(shelved(late), [[9, 0, 7], ...empty.slice(0, 4), [4, 0, 1, 2]])
  b.says(note(4))
  assert.deepEqual(Object.keys(room.memory().shelf), ['9'])
  assert.equal(readClient(encodeShelf(16, new Uint8Array(1))), null)
  assert.equal(readClient(encodeShelf(1, new Uint8Array(SHELF_SIZE + 1))), null)
  assert.ok(readClient(encodeShelf(15, new Uint8Array(SHELF_SIZE))))
  pass(5000)
  b.heard.length = 0
  for (let i = 0; i < 200; i++) {
    a.says(encodeShelf(9, new Uint8Array(SHELF_SIZE).fill(i)))
    pass(50)
  }
  const got = b.all('shelf').length
  assert.ok(got <= 12 + 6 * 10 + 1 && got >= 60, `${got} in ten seconds`)
  assert.equal(a.closed, 0)

  for (const person of [...room.people.keys()]) room.leave(person)
  assert.ok(room.memory().shelf[9], 'a reload does not clear the board')
  assert.ok(!room.isForgotten())
  pass(61_000)
  assert.ok(room.isForgotten())
  room.sweep()
  assert.deepEqual([room.memory().shelf, room.memory().chat.authors, room.memory().games], [{}, [], []])
  assert.equal(world.due, null)
})

test('friends\' campuses are never offered, and one address can fill one', () => {
  const code = campusCode(Math.random, 9)
  assert.ok(CAMPUS_CODE.test(code) && isParty(code) && !isParty(campusCode()))
  assert.ok(!CAMPUS_CODE.test(code.slice(1)))
  const lobby = new Lobby()
  lobby.report(code, 5, 1000)
  assert.deepEqual(lobby.listings(), [])
  assert.notEqual(lobby.offer(1000), code)
  const { room, join } = setUp({ party: true })
  for (let i = 0; i < SEATS; i++) assert.ok(join(`f${i}`, 'one hostel').person)
  assert.ok(room.isFull('late', 'elsewhere'))
  assert.ok(!room.isFull('f3', 'elsewhere'), 'your own seat is still yours')
})

test('everything the campus remembers survives being put to sleep', () => {
  const first = setUp()
  const [a, b] = [first.join('a'), first.join('b')]
  a.says(profile({ where: COMMON_ROOM, closed: true, look: 5 }))
  a.says(encodeSong('add', 100_077))
  b.says(encodeGame('open', 5))
  a.says(encodeShelf(4, new Uint8Array([3])))
  first.pass(200)
  const second = setUp({}, structuredClone(first.room.memory()))
  second.world.now = first.world.now
  for (const kept of first.world.kept.values()) second.room.restore({ send() {}, close() {} }, structuredClone(kept))
  const late = second.join('c')
  const people = late.all('hello')[0].people
  assert.deepEqual(people.map(({ where, closed, look }) => [where, closed, look]), [[COMMON_ROOM, true, 5]])
  assert.equal(late.all('jukebox')[0].jukebox.playing?.track, 100_077)
  assert.equal(late.all('games')[0].games[0].players[0].who, b.id)
  assert.equal(late.closed, 0)
})
