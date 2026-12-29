/** What a campus must not forget when it is put to sleep, and must not mix up when it wakes. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createCompany, type Member } from '../../lib/ssn-live/company'
import { nameOf } from '../../lib/ssn-live/protocol'
import { encodeName, encodeReport, encodeSay, encodeSong, encodeState, stillState } from '../../lib/ssn-live/wire'
import { setUp } from './place'

type Place = ReturnType<typeof setUp>
/** The same campus after a sleep: only what was written down and what the sockets carry comes back. */
function wake(place: Place, memory = structuredClone(place.room.memory())) {
  const awake = setUp({}, memory)
  awake.world.now = place.world.now
  for (const kept of place.world.kept.values()) awake.room.restore({ send() {}, close() {} }, structuredClone(kept))
  return awake
}

test('a report about a line from before the campus emptied touches nobody there now', () => {
  const { room, pass, join } = setUp()
  const old = [join('old'), join('friend')]
  old[0].says(encodeSay(false, 'an old line'))
  const [{ id }] = old[1].all('line')
  for (const { slot } of old) room.leave(slot)
  pass(61_000)
  const [fresh, ...others] = [join('fresh'), join('r1'), join('r2'), join('r3')]
  pass(60_000)
  fresh.says(encodeSay(false, 'a new line'))
  assert.notEqual(others[0].all('line')[0].id, id)
  for (const other of others) other.says(encodeReport(id))
  assert.equal(fresh.all('silenced').length, 0)
})

test('nor does a line number come round again after a crash lost the last few seconds', () => {
  const place = setUp()
  const [a, b] = [place.join('a'), place.join('b')]
  const saved = structuredClone(place.room.memory())
  a.says(encodeSay(false, 'never written down'))
  const awake = wake(place, saved)
  const c = awake.join('c')
  awake.pass(100)
  c.says(encodeSay(false, 'after the crash'))
  assert.notEqual(c.all('line')[0].id, b.all('line')[0].id)
})

test('a silence outlives a sleep for the address too, and is over when it is over', () => {
  const place = setUp()
  const [bad, ...rest] = [place.join('bad', 'bad place'), place.join('r1'), place.join('r2'), place.join('r3')]
  place.pass(60_000)
  bad.says(encodeSay(false, 'something nasty'))
  for (const one of rest) one.says(encodeReport(one.all('line')[0].id))
  assert.equal(bad.all('silenced').length, 1)
  const awake = wake(place)
  assert.equal(awake.join('new key', 'bad place').all('silenced').length, 1)
  awake.pass(300_001)
  assert.equal(awake.join('newer key', 'bad place').all('silenced').length, 0)
  assert.ok(!JSON.stringify(awake.room.memory()).includes('bad place'), 'and the address is not kept a moment longer')
})

test('votes to skip a song outlive a sleep, and nobody votes twice', () => {
  const place = setUp()
  const people = Array.from({ length: 6 }, (_, i) => place.join(`p${i}`))
  people[0].says(encodeSong('add', 100_001))
  place.pass(3000)
  people[2].says(encodeSong('skip', 0))
  place.pass(200)
  assert.deepEqual([people[0].all('jukebox').at(-1)?.jukebox.skips, people[0].all('jukebox').at(-1)?.jukebox.skipsNeeded], [1, 3])
  const awake = wake(place)
  const again = (slot: number) => {
    awake.room.hear(slot, encodeSong('skip', 0))
    awake.pass(200)
    return awake.room.memory().jukebox
  }
  assert.equal(again(people[2].slot).skips, 1)
  assert.equal(again(people[3].slot).skips, 2)
  assert.equal(again(people[4].slot).playing, null)
})

test('a silence that waited for a newcomer is written down like any other', () => {
  const { world, pass, join } = setUp()
  const bad = join('bad')
  const early = [join('r1'), join('r2')]
  pass(50_000)
  const late = join('r3')
  pass(20_000)
  bad.says(encodeSay(false, 'something nasty'))
  for (const one of [...early, late]) one.says(encodeReport(one.all('line')[0].id))
  assert.equal(bad.all('silenced').length, 0)
  pass(50_000)
  const before = world.remembered
  bad.says(encodeSay(false, 'and again'))
  assert.equal(bad.all('silenced').length, 1)
  assert.ok(world.remembered > before)
})

test('reports from another quarter of an hour do not add up', () => {
  const { pass, join } = setUp()
  const [bad, ...rest] = [join('bad'), join('r1'), join('r2'), join('r3')]
  pass(60_000)
  bad.says(encodeSay(false, 'something doubtful'))
  const [{ id }] = rest[0].all('line')
  rest[0].says(encodeReport(id))
  rest[1].says(encodeReport(id))
  pass(16 * 60_000)
  rest[2].says(encodeReport(id))
  assert.equal(bad.all('silenced').length, 0)
  rest[0].says(encodeReport(id))
  rest[1].says(encodeReport(id))
  assert.equal(bad.all('silenced').length, 1, 'though three together still do')
})

/** The page's side, hearing exactly what the room sends. */
function listen(place: Place, key: string, wish: number | null = null) {
  const members = new Map<number, Member>()
  const visitor = place.join(key, key, wish)
  let read = 0
  const mine = { name: visitor.id - 1, called: '' }
  const company = createCompany({
    send: bytes => visitor.says(bytes), together: () => true, now: () => place.world.now, name: () => mine.name, called: () => mine.called, position: () => ({ x: 0, z: 0 }), locate() {}, place: () => 0,
    members: () => members.values(), campus: () => 'ccccc', move: async () => false,
  })
  const catchUp = () => {
    place.pass(200)
    for (; read < visitor.heard.length; read++) {
      const message = visitor.heard[read]
      if (company.hear(message)) continue
      if (message.type === 'hello') {
        for (const person of message.people) members.set(person.slot, { ...person, id: person.name + 1, at: null })
        company.greeted(message, false)
      }
      else if (message.type === 'tick') {
        for (const slot of message.left) members.delete(slot)
        for (const person of message.arrived) members.set(person.slot, { ...person, id: person.name + 1, at: null })
      } else if (message.type === 'renamed') {
        if (message.slot === visitor.slot) {
          Object.assign(mine, { name: message.name, called: message.called })
          company.renamedMe()
          continue
        }
        const member = members.get(message.slot)
        if (!member) continue
        Object.assign(member, { id: message.name + 1, called: message.called })
        company.renamed(member)
      }
    }
  }
  return { ...visitor, company, catchUp, words: () => company.social.lines().map(({ text }) => text) }
}

test('reporting an old line mutes whoever said it, not whoever has the name now', () => {
  const place = setUp()
  const me = listen(place, 'me')
  const [rude, kind] = [place.join('rude'), place.join('kind')]
  for (const one of [rude, kind]) one.says(encodeState(stillState()))
  me.catchUp()
  rude.says(encodeSay(false, 'something nasty'))
  me.catchUp()
  const [line] = me.company.social.lines()
  // One hands the name to the other.
  const name = rude.id - 1
  rude.says(encodeName((name + 50) % 400))
  kind.says(encodeName(name))
  me.catchUp()
  me.company.social.report(line)
  place.pass(2000)
  rude.says(encodeSay(false, 'more of it'))
  kind.says(encodeSay(false, 'good morning'))
  me.catchUp()
  assert.deepEqual(me.words(), ['good morning'])
})

test('a mute stays with the person when they drop and come back under another name', () => {
  const place = setUp()
  const me = listen(place, 'me')
  const rude = place.join('rude')
  rude.says(encodeState(stillState()))
  me.catchUp()
  me.company.social.mute(rude.person!.ref)
  place.room.leave(rude.slot)
  me.catchUp()
  const kind = place.join('kind', 'kind', rude.id - 1)
  const back = place.join('rude', 'rude', rude.id - 1)
  assert.equal(kind.id, rude.id)
  me.catchUp()
  back.says(encodeSay(false, 'more of it'))
  kind.says(encodeSay(false, 'good morning'))
  me.catchUp()
  assert.deepEqual(me.words(), ['good morning'])
})

test('muting from an old line, and knowing your own, go by the person and not by a name that has changed hands', () => {
  const place = setUp()
  const me = listen(place, 'me')
  const [rude, kind] = [place.join('rude'), place.join('kind')]
  for (const one of [rude, kind]) one.says(encodeState(stillState()))
  const number = rude.id - 1
  rude.says(encodeName(number, 'ravi'))
  me.says(encodeSay(false, 'mine'))
  rude.says(encodeSay(false, 'something nasty'))
  me.catchUp()
  const [mine, line] = me.company.social.lines()
  assert.deepEqual([mine.mine, line.mine, line.name], [true, false, 'ravi'])
  // The number, what was typed, and then my own number, all go to somebody else.
  rude.says(encodeName((number + 50) % 400, 'priya'))
  kind.says(encodeName(number, 'ravi'))
  me.catchUp()
  assert.equal(me.company.social.people().find(({ ref }) => ref === kind.person!.ref)?.name, 'ravi')
  me.company.social.mute(line.ref!)
  assert.deepEqual([rude, kind].map(one => me.company.social.isMuted(one.person!.ref)), [true, false])
  assert.deepEqual(me.company.social.muted(), ['priya'])
  place.pass(2000)
  rude.says(encodeSay(false, 'more of it'))
  kind.says(encodeSay(false, 'good morning'))
  me.catchUp()
  assert.deepEqual(me.words(), ['mine', 'good morning'])
  me.says(encodeName((number + 90) % 400, 'sanjana'))
  kind.says(encodeName(me.id - 1, 'ravi'))
  place.pass(2000)
  kind.says(encodeSay(false, 'and good night'))
  me.catchUp()
  assert.deepEqual(me.company.social.lines().map(({ mine }) => mine), [true, false, false])
})

test('a report says whether it went out, whatever becomes of the mute', () => {
  const place = setUp()
  const me = listen(place, 'me')
  const rude = Array.from({ length: 7 }, (_, i) => place.join(`rude${i}`))
  for (const [i, one] of rude.entries()) {
    one.says(encodeState(stillState()))
    one.says(encodeName(one.id - 1, `ravi ${'abcdefg'[i]}`))
    one.says(encodeSay(false, `something nasty, ${'abcdefg'[i]}`))
  }
  me.catchUp()
  const { social } = me.company
  const reports = () => place.room.memory().chat.reports.length
  assert.deepEqual(rude.slice(0, 6).map(({ person }) => social.reportName(person!.ref)), ['sent', 'sent', 'sent', 'sent', 'sent', 'too fast'])
  assert.equal(social.report(social.lines()[0]), 'too fast')
  assert.deepEqual([social.muted().length, reports()], [7, 5])
  place.room.leave(rude[0].slot)
  me.catchUp()
  assert.equal(social.reportName(rude[0].person!.ref), 'not allowed')
})

test('a song stays with whoever asked for it when their made-up name goes to somebody else', () => {
  const place = setUp()
  const anu = place.join('anu')
  anu.says(encodeSong('add', 100_011))
  anu.says(encodeSong('add', 100_012))
  place.pass(200)
  const back = listen(place, 'watcher')
  back.catchUp()
  assert.equal(back.company.social.jukebox().queue[0].by, nameOf(anu.id - 1))
  place.room.leave(anu.slot)
  const next = listen(place, 'next', anu.id - 1)
  assert.equal(next.id, anu.id)
  next.catchUp()
  const { social } = next.company
  assert.deepEqual(social.jukebox().queue, [{ track: 100_012, by: 'someone who left', votes: 1, mine: false, voted: false }])
  assert.equal(social.jukebox().playing?.by, 'someone who left')
  assert.equal(social.voteSong(100_012), 'sent')
  next.catchUp()
  assert.deepEqual(social.jukebox().queue.map(({ votes, mine, voted }) => [votes, mine, voted]), [[2, false, true]])
  // Whoever did ask has it back when they are, whatever they are called by now.
  const again = listen(place, 'anu')
  assert.notEqual(again.id, anu.id)
  again.catchUp()
  assert.equal(again.company.social.jukebox().queue[0].mine, true)
})
