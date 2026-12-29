/** Chat, songs, games, the shelf and friends' campuses, under everything we could think of to break them. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { packAvatar, randomAvatar } from '../../lib/ssn-live/avatar'
import { campusCode, CHAT_PHRASES, CLOSE, COMMON_ROOM, isParty, LARGEST, MY_ROOM, PLACES_TO_BE, SEATS, SHELF_SIZE } from '../../lib/ssn-live/protocol'
import type { Line, Social } from '../../lib/ssn-live/social'
import {
  encodeGame, encodeGames, encodeHello, encodeJukebox, encodeLine, encodeName, encodeNudge, encodeNudged, encodePhrase, encodePlay, encodePlayed, encodeProfile, encodeReport, encodeResult, encodeSay,
  encodeScore, encodeShelf, encodeShelved, encodeSilenced, encodeSong, encodeState, encodeTick, PLAY_SIZE, stillState, type GameAct, type SongAct,
} from '../../lib/ssn-live/wire'
import { startServer } from '../../scripts/ssn/live-server'
import { browser, cleanups, impostor, key, serve, wait, world } from './bench'
import { arrival, setUp } from './place'
import { until, Visitor } from './visitor'

const random = (below: number) => Math.floor(Math.random() * below)
const bytes = (size: number) => crypto.getRandomValues(new Uint8Array(size))
const odd = ['hi', 'ஆமா', '\u202eabc', 'a\u0301\u0302\u0303', '\u0000', '<img src=x onerror=alert(1)>', '😀'.repeat(60), ' ', 'null', '__proto__', '\ufdfa'.repeat(40)]
const profile = (where: number, look = 0) => encodeProfile({ look, where, closed: Math.random() < 0.5, listening: Math.random() < 0.7 })
const anything: (() => Uint8Array)[] = [
  () => encodeState({ ...stillState(), x: random(50), z: random(50), speed: 3 }),
  () => profile(random(PLACES_TO_BE.length), packAvatar(randomAvatar())),
  () => encodeSay(Math.random() < 0.5, `${odd[random(odd.length)]} ${random(1000)}`),
  () => encodePhrase(Math.random() < 0.5, random(20)),
  () => encodeReport(random(400)),
  () => encodeNudge(random(500), random(9)),
  () => encodeSong((['add', 'vote', 'remove', 'skip'] as SongAct[])[random(4)], [1, 2, 1e5, 1e5, 1e5, 1e5, 1e5, 1e5, 1e9, -1, 0.5, Number.NaN][random(12)] + random(30)),
  () => encodeGame((['open', 'join', 'leave', 'start'] as GameAct[])[random(4)], random(10)),
  () => encodePlay(bytes(1 + random(PLAY_SIZE))),
  () => encodeResult(random(300_000)),
  () => encodeName(random(420)),
  () => encodeShelf(random(16), bytes(random(SHELF_SIZE + 1))),
  () => encodeScore('coffee', random(20)),
  () => bytes(random(40)),
]

test('40,000 of everything at once, with naps and clock jumps, and it all still adds up', t => {
  let campus = setUp()
  let people: ReturnType<typeof campus.join>[] = []
  let [naps, sessions, longest] = [0, 0, 0]
  const check = () => {
    const { chat, jukebox, games, shelf } = campus.room.memory()
    assert.ok(jukebox.queue.length <= 20 && jukebox.queue.every(({ track }) => Number.isSafeInteger(track) && track > 0))
    const each = new Map<string, number>()
    for (const { key = '' } of jukebox.queue) each.set(key, (each.get(key) ?? 0) + 1)
    assert.ok([...each.values()].every(count => count <= 2))
    assert.ok(games.length <= 12 && games.every(({ players }) => players.length >= 1 && players.length <= 8))
    const names = [...campus.room.people.values()].map(person => person.name)
    assert.equal(new Set(names).size, names.length, 'no two share a name')
    const playing = games.filter(game => !game.doneAt).flatMap(game => game.players.map(player => player.key))
    assert.equal(new Set(playing).size, playing.length, 'nobody is in two games')
    assert.ok(Object.values(shelf).every(note => note.length > 0 && note.length <= SHELF_SIZE))
    assert.ok(chat.authors.length <= 200 && chat.silenced.length <= 200 && chat.reports.length <= 100)
    for (const person of campus.room.people.values()) if (person.where === MY_ROOM) assert.deepEqual([person.placed, person.state.x], [false, 0])
    sessions = Math.max(sessions, games.length)
    longest = Math.max(longest, JSON.stringify([chat, jukebox, games]).length)
  }
  for (let i = 0; i < 40_000; i++) {
    const roll = Math.random()
    const someone = people[random(people.length)]
    if (roll < 0.02) {
      const newcomer = campus.join(key(random(60)))
      if (newcomer.person) people.push(newcomer)
    } else if (roll < 0.028 && someone) campus.room.leave(someone.slot)
    else if (roll < 0.9 && someone) someone.says(anything[random(anything.length)]())
    else if (roll < 0.9004) campus.world.now += (Math.random() < 0.5 ? -1 : 1) * 3_600_000
    else if (roll < 0.901) {
      campus.pass(200)
      const old = campus
      campus = setUp({}, structuredClone(old.room.memory()))
      campus.world.now = old.world.now
      people = people.filter(({ person }) => person && old.room.people.get(person.slot) === person)
      const { room, world: { kept } } = old
      people = people.map(visitor => {
        const seat = visitor.person?.seat
        const saved = kept.get(visitor.slot)
        assert.ok(seat && saved && room.people.has(visitor.slot))
        campus.world.kept.set(visitor.slot, saved)
        const person = campus.room.restore(seat, structuredClone(saved))
        return { ...visitor, person, says: (data: Uint8Array) => campus.room.hear(visitor.slot, data) }
      })
      naps++
    } else if (roll < 0.905) {
      for (const visitor of people) if (Math.random() < 0.95) campus.room.touch(visitor.slot)
      campus.room.sweep()
    } else campus.pass(random(130))
    if (i % 50 === 0) {
      people = people.filter(({ person }) => person && campus.room.people.get(person.slot) === person)
      check()
      for (const visitor of people) {
        assert.ok(visitor.heard.every(Boolean), 'every message can be read')
        visitor.heard.length = 0
        // Reading keeps them in.
        if (visitor.person) visitor.person.read = visitor.person.sent
      }
    }
  }
  assert.ok(naps > 5 && sessions > 2 && campus.room.people.size > 5)
  t.diagnostic(`${naps} naps, up to ${sessions} games at once, at most ${(longest / 1024).toFixed(1)} KB to remember`)
})

test('floods of every kind, over real sockets, reach nobody and slow nobody', { timeout: 30_000 }, async t => {
  const { server, base } = await serve()
  const code = campusCode()
  const [a, b] = [new Visitor(base, code), new Visitor(base, code)]
  await Promise.all([a.ready(), b.ready()])
  for (const visitor of [a, b]) visitor.send(encodeProfile({ look: 0, where: COMMON_ROOM, closed: false, listening: true }))
  let x = 0
  const walking = setInterval(() => b.move({ x: (x += 0.3), speed: 2 }), 100)
  cleanups.push(() => clearInterval(walking))
  const floods: Record<string, () => Uint8Array> = {
    say: () => encodeSay(false, `spam ${random(1e6)}`), shelf: () => encodeShelf(9, bytes(SHELF_SIZE)), 'big shelf': () => encodeShelf(9, bytes(600)), 'huge text': () => encodeSay(false, 'a'.repeat(LARGEST - 2)),
    song: () => encodeSong('add', 100_000 + random(1e6)), vote: () => encodeSong('vote', 5), game: () => encodeGame(Math.random() < 0.5 ? 'open' : 'leave', 5), play: () => encodePlay(bytes(16)),
    clothes: () => profile(COMMON_ROOM, packAvatar(randomAvatar())), 'in and out': () => profile(random(4)), nudge: () => encodeNudge((a.hello?.name ?? 0) + 1, 0), report: () => encodeReport(1 + random(5)),
  }
  const lines: string[] = []
  for (const [kind, make] of Object.entries(floods)) {
    const rude = new Visitor(base, code, { keep: false })
    await rude.ready()
    const [before, from] = [a.bytes, performance.now()]
    let last = performance.now()
    let gap = 0
    a.onTick = () => {
      gap = Math.max(gap, performance.now() - last)
      last = performance.now()
    }
    for (let i = 0; i < 1500 && !rude.closed; i++) {
      if (rude.socket.readyState === 1) rude.send(make())
      if (i % 150 === 149) await wait(10)
    }
    await until(() => rude.closed)
    assert.ok(rude.closed === CLOSE.noisy || rude.closed === 1009, `${kind}: ${rude.closed}`)
    await wait(200)
    const rate = (a.bytes - before) / ((performance.now() - from) / 1000)
    assert.ok(gap < 500, `${kind}: nothing for ${gap} ms`)
    assert.ok(rate < 12_000, `${kind}: ${rate} bytes a second`)
    lines.push(`${kind} ${Math.round(rate)}`)
  }
  assert.ok(!a.closed && !b.closed)
  assert.equal(server.rooms.get(code)?.people.size, 2)
  t.diagnostic(`bytes a second reaching others meanwhile: ${lines.join(', ')}`)
})

test('a full campus, all chatting, playing and moving at once', { timeout: 30_000 }, async t => {
  const { base } = await serve()
  const code = campusCode()
  const crowd = Array.from({ length: SEATS }, () => new Visitor(base, code))
  await Promise.all(crowd.map(visitor => visitor.ready()))
  crowd.forEach((visitor, i) => {
    visitor.send(encodeProfile({ look: 0, where: COMMON_ROOM, closed: false, listening: true }))
    visitor.move({ x: i })
    if (i % 8 === 0) visitor.send(encodeGame('open', 0))
  })
  const games = await until(() => {
    const open = crowd[0].all('games').at(-1)?.games
    return open?.length === 4 && open
  })
  crowd.forEach((visitor, i) => i % 8 && visitor.send(encodeGame('join', games[Math.floor(i / 8)].id)))
  await until(() => crowd[0].all('games').at(-1)?.games.every(game => game.players.length === 8))
  const before = crowd.map(visitor => visitor.bytes)
  const [cpu, started] = [process.cpuUsage(), performance.now()]
  const delays: number[] = []
  for (let step = 0; step < 40; step++) {
    crowd.forEach((visitor, i) => {
      visitor.move({ x: i + step / 5, speed: 2 })
      if (step % 2 === 0) visitor.send(encodePlay(bytes(8)))
      if (step % 20 === i % 20) visitor.send(encodeSay(false, `line ${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + step % 26)}${i > 25 ? 'x' : ''}`))
      if (step % 4 === 0) visitor.send(encodeShelf(i % 16, bytes(32)))
    })
    await wait(100)
    const newest = crowd[0].all('line').at(-1)
    if (newest) delays.push(Date.now() - newest.at)
  }
  await wait(300)
  const seconds = (performance.now() - started) / 1000
  const used = process.cpuUsage(cpu)
  assert.ok(crowd.every(visitor => !visitor.closed && !visitor.bye), 'nobody dropped')
  const heard = crowd.map(visitor => visitor.all('line').map(line => line.id))
  assert.ok(heard[0].length >= 60, `${heard[0].length} lines`)
  for (const lines of heard) assert.deepEqual(lines, heard[0], 'everyone hears the same lines in the same order')
  const rate = crowd.reduce((sum, visitor, i) => sum + visitor.bytes - before[i], 0) / SEATS / seconds
  assert.ok(rate < 30_000)
  t.diagnostic(`${heard[0].length} lines in ${seconds.toFixed(1)} s, ${(rate / 1000).toFixed(1)} KB/s to each, ${Math.round((used.user + used.system) / 1e4 / seconds)}% of a core for the server and all 32 visitors`)
})

// The real client

const place = () => ({ shelf: [] as [number, number[], number][], nudges: [] as [string, number][], told: [] as number[][] })
function listen(social: Social) {
  const heard = place()
  // The empty ones are only said on the way into the common room.
  social.onShelf((shelf, note, from) => {
    if (note.length) heard.shelf.push([shelf, [...note], from])
  })
  social.onNudge((from, kind) => heard.nudges.push([from.name, kind]))
  social.onGameTold((_, move) => heard.told.push([...move]))
  return heard
}
async function pair(base: string) {
  const a = world(base)
  await until(() => a.live.status === 'on')
  const b = world(`${base}?campus=${a.live.campus}`)
  await until(() => b.live.status === 'on' && a.live.online === 2)
  a.player.enabled = b.player.enabled = true
  await until(() => a.stage.remotes.size === 1 && b.stage.remotes.size === 1)
  return { a, b, as: a.live.social, bs: b.live.social }
}

test('two pages together: people, places, chat, songs, notes and a race', { timeout: 30_000 }, async () => {
  const { base } = await serve()
  browser()
  const { a, b, as, bs } = await pair(base)
  const [ah, bh] = [listen(as), listen(bs)]
  const [me, you] = [as.people().find(person => person.me), as.people().find(person => !person.me)]
  assert.ok(me && you && as.together)
  assert.deepEqual([...a.stage.remotes.keys()], [you.id])
  assert.equal(bs.people().find(person => person.me)?.id, you.id)

  const avatar = { ...randomAvatar(), costume: 3 }
  bs.setAvatar(avatar)
  bs.setClosed(true)
  await until(() => as.people().some(person => person.id === you.id && person.closed && person.avatar.costume === 3))
  assert.equal(a.stage.remotes.get(you.id)?.look, packAvatar(avatar))

  assert.equal(as.say('hello   there', 'all'), 'sent')
  assert.equal(as.say('again', 'all'), 'too fast')
  assert.equal(as.say('see example.com', 'all'), 'not allowed')
  await until(() => bs.lines().length === 1 && as.lines().length === 1)
  assert.deepEqual([bs.lines()[0].text, bs.lines()[0].from, bs.lines()[0].name], ['hello there', me.id, me.name])

  bs.setWhere('library')
  await until(() => a.stage.remotes.size === 0)
  assert.equal(as.people().find(person => person.id === you.id)?.where, 'library')
  bs.setWhere('my room')
  await until(() => as.people().find(person => person.id === you.id)?.where === 'my room')
  await wait(400)
  assert.deepEqual(as.people().find(person => person.id === you.id)?.at, { x: 0, z: 0 })
  assert.equal(as.setShelf(4, new Uint8Array([1])), 'not allowed')
  as.setWhere('common room')
  bs.setWhere('common room')
  await until(() => a.stage.remotes.size === 1 && b.stage.remotes.size === 1)

  assert.equal(as.setShelf(4, new Uint8Array([1, 2, 3])), 'sent')
  await until(() => bh.shelf.length === 1)
  assert.deepEqual([bh.shelf, ah.shelf, [...(bs.shelf(4) ?? [])]], [[[4, [1, 2, 3], me.id]], [], [1, 2, 3]])
  bs.setWhere('campus')
  assert.equal(bs.shelf(4), null)
  await wait(200)
  bs.setWhere('common room')
  await until(() => bh.shelf.length === 2)
  assert.deepEqual(bh.shelf[1], [4, [1, 2, 3], 0])

  assert.equal(as.addSong(100_123), 'sent')
  await until(() => bs.jukebox().playing?.track === 100_123)
  assert.equal(bs.addSong(100_456), 'sent')
  await until(() => as.jukebox().queue.length === 1 && bs.jukebox().playing?.track === 100_123)
  assert.deepEqual([bs.jukebox().queue[0], as.jukebox().queue[0]].map(({ votes, voted }) => [votes, voted]), [[1, true], [1, false]], 'asking is the first vote')
  assert.deepEqual([bs.jukebox().queue[0].mine, as.jukebox().queue[0].mine, bs.jukebox().playing?.by], [true, false, me.name])
  assert.equal(as.jukebox().playing?.startedAt, bs.jukebox().playing?.startedAt)
  assert.ok(Math.abs(as.now() - bs.now()) < 40)
  as.voteSkip()
  await until(() => bs.jukebox().skips === 1)
  bs.voteSkip()
  await until(() => as.jukebox().playing?.track === 100_456)

  assert.equal(as.nudge(you.id, 3), 'sent')
  await until(() => bh.nudges.length === 1)
  assert.deepEqual(bh.nudges, [[me.name, 3]])
  assert.equal(as.openGame(1), 'sent')
  const game = await until(() => bs.games()[0])
  assert.equal(as.startGame(), 'alone')
  assert.equal(bs.joinGame(game.id), 'sent')
  await until(() => as.games()[0].players.length === 2)
  assert.equal(bs.startGame(), 'not allowed')
  assert.equal(as.startGame(), 'sent')
  await until(() => as.games()[0].phase === 'countdown' && bs.games()[0].phase === 'countdown')
  assert.deepEqual([as.games()[0].startsAt, as.games()[0].seed], [bs.games()[0].startsAt, bs.games()[0].seed])
  await until(() => bs.games()[0].phase === 'running', 6000)
  assert.equal(as.tellGame(new Uint8Array([7, 7])), 'sent')
  await until(() => bh.told.length === 1)
  assert.equal(as.finishGame(2), 'not allowed')
  await until(() => as.now() - as.games()[0].startsAt > 5100, 8000)
  assert.equal(bs.finishGame(as.now() - as.games()[0].startsAt), 'sent')
  await until(() => as.games()[0].players[0].result !== null)
  assert.equal(as.games()[0].players[0].id, you.id, 'whoever finished is first')

  as.mute(as.people().find(person => person.id === you.id)!.ref)
  assert.equal(a.stage.remotes.size === 0 || (await until(() => a.stage.remotes.size === 0)), true)
  bs.say('can you hear me', 'all')
  await until(() => bs.lines().length === 2)
  await wait(100)
  assert.equal(as.lines().length, 1)
  assert.deepEqual(as.people().find(person => person.id === you.id)?.at, { x: 0, z: 0 })
})

test('friends by link: together at once, full with a kind word, and never handed to strangers', { timeout: 30_000 }, async () => {
  const { server, base } = await serve({ perAddress: 12 })
  browser()
  const a = world(base)
  await until(() => a.live.status === 'on')
  const link = await a.live.social.startParty()
  const code = new URL(link, 'http://x').searchParams.get('with') ?? ''
  assert.ok(isParty(code) && a.live.social.party().private && a.live.campus === code)
  assert.equal(await a.live.social.startParty(), link, 'asking again gives the same place')
  const friend = world(`${base}?campus=${code}`)
  await until(() => friend.live.status === 'on')
  assert.equal(friend.live.campus, code)
  a.player.enabled = true
  const by = Number(new URL(link, 'http://x').searchParams.get('by'))
  const sender = await until(() => friend.live.social.people().find(({ id }) => id === by))
  assert.deepEqual([sender.me, sender.name], [false, a.live.social.people()[0].name], 'the link says who sent it')
  for (let i = 0; i < 6; i++) {
    const stranger = world(base)
    await until(() => stranger.live.status === 'on')
    assert.notEqual(stranger.live.campus, code)
    stranger.stop()
  }
  const crowd = Array.from({ length: SEATS - 2 }, () => new Visitor(base, code, { keep: false }))
  await Promise.all(crowd.map(visitor => visitor.ready()))
  const late = world(`${base}?campus=${code}`)
  await until(() => late.live.status === 'on')
  assert.ok(!isParty(late.live.campus))
  assert.deepEqual(late.heard, ['the party is full. you are among strangers for now'])
  assert.equal(server.rooms.get(code)?.people.size, SEATS)
  friend.live.social.leaveParty()
  await until(() => friend.live.status === 'on' && !isParty(friend.live.campus))
})

test('a restart mid-song, mid-game and mid-party: the same friends find each other again', { timeout: 40_000 }, async t => {
  browser()
  const first = startServer({ port: 0, host: '127.0.0.1' })
  const port = await first.ready
  const base = `http://127.0.0.1:${port}`
  const a = world(base)
  await until(() => a.live.status === 'on')
  const code = new URL(await a.live.social.startParty(), 'http://x').searchParams.get('with') ?? ''
  const b = world(`${base}?campus=${code}`)
  await until(() => b.live.status === 'on' && a.live.online === 2)
  a.player.enabled = b.player.enabled = true
  const [as, bs] = [a.live.social, b.live.social]
  as.setWhere('common room')
  bs.setClosed(true)
  as.addSong(100_099)
  as.openGame(1)
  await until(() => bs.games().length === 1 && bs.jukebox().playing?.track === 100_099)
  bs.joinGame(bs.games()[0].id)
  await until(() => as.games()[0].players.length === 2)

  // One line cut, which the room outlives.
  const room = first.rooms.get(code)
  const startedAt = as.jukebox().playing?.startedAt
  for (const person of room?.people.values() ?? []) if (person.name === b.live.me.name) person.seat.close(1012)
  await until(() => b.live.status === 'lost')
  await until(() => as.games()[0].players.some(player => player.away))
  await until(() => b.live.status === 'on', 8000)
  await until(() => as.games()[0].players.every(player => !player.away))
  assert.deepEqual([bs.jukebox().playing?.track, bs.jukebox().playing?.startedAt, bs.games()[0].players.length], [100_099, startedAt, 2])

  await first.stop()
  await until(() => !as.together && !bs.together)
  assert.equal(as.say('anyone', 'all'), 'alone')
  assert.equal(as.addSong(100_005), 'sent')
  assert.equal(as.people().length, 1)
  const { server } = await serve({ port })
  const begun = performance.now()
  await until(() => as.together && bs.together && a.live.online === 2, 20_000)
  t.diagnostic(`party back together ${Math.round(performance.now() - begun)} ms after the server returned`)
  assert.deepEqual([a.live.campus, b.live.campus, server.rooms.size], [code, code, 1])
  await until(() => as.people().some(person => !person.me && person.closed), 3000)
  // The new server hears where everyone is.
  await until(() => bs.people().find(person => !person.me)?.where === 'common room', 3000)
  assert.deepEqual(as.games(), [])
})

test('friends whose server is away: an honest answer, and no surprise later', { timeout: 30_000 }, async () => {
  browser()
  const first = startServer({ port: 0, host: '127.0.0.1' })
  const port = await first.ready
  const a = world(`http://127.0.0.1:${port}`)
  await until(() => a.live.status === 'on')
  await first.stop()
  assert.equal(await a.live.social.startParty(), '')
  await serve({ port })
  await until(() => a.live.status === 'on', 15_000)
  assert.ok(!isParty(a.live.campus))
})

test('names: yours if it is free, another if it is not, and never one of your own making', { timeout: 20_000 }, async () => {
  const { server, base } = await serve()
  const page = browser()
  page.saved.set('ssn-name', '77')
  const a = world(base)
  assert.equal(a.live.me.name, 77, 'before the server has a say')
  await until(() => a.live.status === 'on')
  assert.equal(a.live.me.name, 77)
  const b = world(`${base}?campus=${a.live.campus}`)
  await until(() => b.live.status === 'on')
  assert.notEqual(b.live.me.name, 77, 'taken')
  a.player.enabled = b.player.enabled = true
  const id = b.live.me.name + 1
  await until(() => a.stage.remotes.has(id))
  a.live.social.mute(a.live.social.people().find(person => person.id === id)!.ref)
  b.live.social.addSong(100_008)
  b.live.social.addSong(100_009)
  await until(() => a.live.social.jukebox().queue.length === 1)
  for (const bad of ['"<b>"', '400', '-1', '7.5', '{}', 'null', '99999999999']) page.saved.set('ssn-name', bad)
  await wait(1200)
  assert.ok(a.live.me.name === 77 && b.live.me.name === id - 1)
  page.saved.set('ssn-name', '123')
  await until(() => [a, b].filter(({ live }) => live.me.name === 123).length === 1)
  // Both pages share this storage, so whoever asked first has it.
  const [quick, slow] = [a, b].sort((one, other) => Number(other.live.me.name === 123) - Number(one.live.me.name === 123))
  await until(() => slow.live.social.people().some(person => person.id === 124 && !person.me))
  assert.notEqual(slow.live.me.name, 123)
  assert.equal(new Set(server.rooms.get(a.live.campus)?.people.values().map(person => person.name)).size, 2)
  assert.ok(quick.live.social.people().some(person => person.me && person.id === 124))
  if (quick === b) {
    await until(() => a.live.social.jukebox().queue[0].by === quick.live.social.people()[0].name)
    assert.equal(a.stage.remotes.size, 0, 'still muted under the new name')
  }
  assert.deepEqual([b.live.social.jukebox().queue[0].mine, b.live.social.removeSong(100_009)], [true, 'sent'])
  await until(() => a.live.social.jukebox().queue.length === 0)
})

test('a page that has been silenced can type again when the time is up', async () => {
  browser()
  const { base } = await impostor(send => {
    send(encodeHello({ now: Date.now(), slot: 1, name: 3, ref: 3, look: 0, online: 1, chat: 0, people: [] }))
    send(encodeSilenced(1000))
  })
  const { live } = world(base)
  await until(() => live.status === 'on' && live.social.say('hello there', 'all') === 'muted')
  assert.notEqual(live.social.say('hi', 'all'), 'muted')
  await wait(1700)
  assert.notEqual(live.social.say('hello there', 'all'), 'muted')
})

test('alone, everything still answers', async () => {
  const { live, player } = world('')
  const { social } = live
  const lines: Line[] = []
  social.onLine(line => lines.push(line))
  social.onLine(() => {
    throw new Error('a panel with a bug')
  })
  const heard = listen(social)
  social.setAvatar({ ...randomAvatar(), hair: 2 })
  assert.equal(social.people().length, 1)
  assert.deepEqual([social.people()[0].avatar.hair, social.people()[0].at.x, social.together, social.chat], [2, player.position.x, false, 'on'])
  assert.equal(social.say('hello', 'near'), 'alone')
  assert.equal(social.say(`${'a'.repeat(500)}`, 'near'), 'too fast')
  assert.deepEqual(lines.map(({ text, from }) => [text, from]), [['hello', social.people()[0].id]])
  assert.equal(social.addSong(100_041), 'sent')
  assert.equal(social.addSong(Number.NaN), 'not allowed')
  assert.equal(social.jukebox().playing?.track, 100_041)
  social.addSong(100_042)
  assert.equal(social.voteSkip(), 'sent')
  assert.equal(social.jukebox().playing?.track, 100_042)
  social.voteSkip()
  assert.equal(social.jukebox().playing?.by, '', 'back to the setlist')
  assert.equal(social.setShelf(0, new Uint8Array(3)), 'not allowed')
  social.setWhere('common room')
  assert.equal(social.setShelf(0, new Uint8Array(3)), 'sent')
  assert.equal(social.setShelf(0, new Uint8Array(65)), 'not allowed')
  assert.equal(social.shelf(0)?.length, 3)
  assert.deepEqual(heard.shelf, [])
  assert.equal(social.openGame(1), 'sent')
  assert.equal(social.startGame(), 'alone', 'no races with nobody')
  social.leaveGame()
  assert.deepEqual(social.games(), [])
  assert.equal(social.openGame(5), 'sent')
  assert.equal(social.startGame(), 'sent')
  assert.equal(social.games()[0].phase, 'countdown')
  assert.equal(await social.startParty(), '')
  assert.equal(social.nudge(5, 1), 'alone')
  social.mute(5)
  social.report({ id: 1, from: 3, name: '', text: '', reach: 'all', at: 0 })
})

test('an unwelcome server: strangers who are nobody, songs and games that do not exist', async () => {
  browser()
  const now = Date.now()
  const { base } = await impostor(send => {
    send(encodeHello({ now, slot: 1, name: 3, ref: 3, look: 0, online: 2, chat: 9, people: [arrival({ slot: 9, name: 65_000 }), arrival({ slot: 8, name: 4, placed: false })] }))
    send(encodeLine({ id: 1, who: 60_000, ref: 1, called: '', at: Number.NaN, near: true, text: '\u202e<b>hi</b>'.repeat(3000), phrase: 0 }))
    send(encodeLine({ id: 2, who: 0, ref: 0, called: '', at: now, near: false, text: null, phrase: 200 }))
    send(encodeNudged(9999, 200))
    send(encodePlayed(12, new Uint8Array(0)))
    send(encodeShelved(200, 3, bytes(300)))
    send(encodeJukebox({ playing: { track: -5, by: 60_000, startedAt: Infinity }, rest: { at: Number.NaN, index: -1 }, queue: Array.from({ length: 300 }, () => ({ track: 0.5, by: 9, votes: 3 })), skips: 9, skipsNeeded: 0 }))
    send(encodeGames([{ id: 1, kind: 250, seed: 1, startsAt: Number.NaN, endsAt: Infinity, done: false, players: [] }, { id: 2, kind: 1, seed: 1, startsAt: Number.NaN, endsAt: Infinity, done: false, players: [] }]))
    for (let type = 1; type < 16; type++) for (let size = 0; size < 60; size += 3) send(new Uint8Array([type === 5 ? 77 : type === 1 ? 78 : type, ...bytes(size)]))
    send(encodeTick({ now: Date.now(), online: 2, left: [], arrived: [], changed: [{ slot: 200, look: 0, where: 1, closed: true, listening: true }], moved: [{ slot: 9, age: 0, state: { ...stillState(), x: 50 } }] }))
  })
  const { live, stage } = world(base)
  await until(() => live.status === 'on')
  await wait(500)
  const { social } = live
  assert.equal(live.status, 'on', 'still connected')
  assert.equal(social.chat, 'off')
  assert.ok(social.people().every(({ name }) => !name.includes('undefined') && !name.includes('NaN')))
  for (const { name, text } of social.lines()) assert.ok(!name.includes('undefined') && text.length <= 140 && !text.includes('\u202e'))
  social.jukebox()
  social.games()
  assert.ok(stage.remotes.size <= 2)
})

test('an old page and a new server: everything carries on alone', async () => {
  browser()
  const { base } = await impostor(send => send(new Uint8Array([5, CLOSE.version >> 8, CLOSE.version & 255])))
  const { live } = world(base)
  await until(() => live.status === 'lost')
  assert.equal(live.social.say(CHAT_PHRASES[0], 'all'), 'alone')
  assert.equal(live.social.addSong(100_003), 'sent')
  assert.equal(live.social.people().length, 1)
})
