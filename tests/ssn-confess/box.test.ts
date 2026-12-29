/** The box itself, on a clock the test controls. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { A_DAY, ALL_PUSHES, APART, Box, ENOUGH_REPORTS, MOST_SLIPS, MOST_WAITING, PUSHES, readAsk, REPORTS_A_DAY, type Ask, type Knock, type Pinned, type Told } from '../../lib/ssn-live/confessions'
import type { ChatMode } from '../../lib/ssn-live/protocol'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const SECRET = 'a long enough secret'
async function* bytes(text: string) {
  yield new TextEncoder().encode(text)
}

function setUp(mode: ChatMode = 'on') {
  const world = { now: Date.UTC(2026, 11, 29, 9), mode, secret: SECRET as string | undefined, box: new Box(), changed: false }
  const knock = (method: string, path: string, address = '10.0.0.1', body?: unknown, authorization: string | null = null): Knock =>
    ({ method, path: `/confessions${path}`, address, body: body === undefined ? null : bytes(typeof body === 'string' ? body : JSON.stringify(body)), authorization, salt: 'salt', secret: world.secret, now: world.now })
  const send = async (...args: Parameters<typeof knock>) => {
    const ask = await readAsk(knock(...args))
    if (typeof ask === 'number') return { status: ask, body: null as unknown }
    // As the worker's front door passes it on.
    const { status, body, changed } = world.box.answer(JSON.parse(JSON.stringify(ask)) as Ask, world.mode, world.now)
    world.changed = changed
    return { status, body: JSON.parse(JSON.stringify(body)) as unknown }
  }
  const told = async () => (await send('GET', '')).body as Told
  let count = 0
  const letters = (n: number) => [...String(n)].map(digit => 'abcdefghij'[Number(digit)]).join('')
  const pin = async (address = '10.0.0.1', text = `i hid the duster ${letters(count++)} times`) => {
    const { status, body } = await send('POST', '', address, { text, who: [0, 0] })
    return { status, ...(body as Partial<{ slip: { id: string; text: string } } & Extract<Pinned, { why: string }>>) }
  }
  return { world, send, told, pin }
}

test('a confession goes up first, with nothing about who wrote it', async () => {
  const { world, send, told } = setUp()
  const { status, body } = await send('POST', '', '10.0.0.1', { text: '  i copied   the <b>graph</b> ', who: [3, 3], name: 'x', key: 'y' })
  assert.equal(status, 200)
  const [slip] = (await told()).slips
  assert.deepEqual(Object.keys(slip).sort(), ['id', 'knew', 'same', 'text', 'who'])
  assert.equal(slip.text, 'i copied the <b>graph</b>')
  assert.deepEqual((body as { slip: unknown }).slip, slip)
  const kept = JSON.stringify(world.box.state)
  assert.ok(!kept.includes('10.0.0.1'))
  // The limit's list and the slips say nothing that would join them up: no shared id, and only the day.
  assert.ok(world.box.state.slips.every(({ day }) => day < 100_000))
  assert.ok(!JSON.stringify(world.box.state.pins).includes(slip.id))
})

test('one every few minutes from an address, and a daily limit a hostel can live with', async () => {
  const { world, pin } = setUp()
  assert.equal((await pin()).status, 200)
  world.now += 60_000
  const early = await pin()
  assert.deepEqual([early.status, early.why, early.wait], [429, 'soon', APART], 'and how long ago the last one was is not given away')
  assert.equal((await pin('10.0.0.2')).status, 200, 'the next address is not held up')
  world.now += APART
  // A refused one costs nothing.
  assert.equal((await pin('10.0.0.1', 'see www.example.com')).why, 'contact')
  assert.equal((await pin()).status, 200)
  for (let i = 2; i < A_DAY; i++) {
    world.now += APART
    assert.equal((await pin()).status, 200, `number ${i + 1}`)
  }
  world.now += APART
  const enough = await pin()
  assert.equal(enough.why, 'enough')
  assert.equal(enough.wait! % HOUR, 0)
  world.now += enough.wait!
  assert.equal((await pin()).status, 200)
})

test('midnight, when the hashes change, forgives nobody', async () => {
  const { world, pin } = setUp()
  world.now = Date.UTC(2026, 11, 29, 23, 59, 30)
  assert.equal((await pin()).status, 200)
  world.now += 60_000
  assert.equal((await pin()).why, 'soon')
})

test('a phone does not get a new allowance with every ipv6 address it makes up', async () => {
  const { pin } = setUp()
  assert.equal((await pin('2001:db8:1:2:aaaa::1')).status, 200)
  assert.equal((await pin('2001:db8:1:2:bbbb::9')).why, 'soon')
  assert.equal((await pin('2001:db8:1:3::1')).status, 200)
  // The first 64 bits of this one are written with fewer colons, and it used to count as another network for every address.
  assert.equal((await pin('2001:db8::1')).status, 200)
  assert.equal((await pin('2001:db8::2')).why, 'soon')
  assert.equal((await pin('2001:0db8:0:0:9::2')).why, 'soon')
  assert.equal((await pin('::ffff:10.0.0.1')).status, 200)
  assert.equal((await pin('10.0.0.1')).why, 'soon')
})

test('the board starts bare', async () => {
  const { world, told } = setUp()
  assert.deepEqual(await told(), { mode: 'on', slips: [] })
  assert.ok(world.box.isEmpty && !world.changed)
})

test('the same words are not pinned twice', async () => {
  const { pin } = setUp()
  assert.equal((await pin('10.0.0.1', 'i hid the duster')).status, 200)
  assert.equal((await pin('10.0.0.2', 'I hid the duster...')).why, 'up already')
})

test('three networks hide a slip from everybody, one never does, however many addresses it has', async () => {
  const { world, send, told, pin } = setUp()
  const { slip } = await pin()
  const report = (address: string) => send('POST', `/${slip!.id}/report`, address, {})
  for (let day = 0; day < 5; day++) {
    assert.equal((await report('10.0.0.7')).status, 200)
    world.now += DAY
  }
  assert.equal((await told()).slips.length, 1, 'the same person on five days is one person')
  world.box = new Box(JSON.parse(JSON.stringify(world.box.state)))
  for (let i = 1; i < ENOUGH_REPORTS; i++) {
    assert.equal((await told()).slips.length, 1)
    await report(`10.0.1.${i}`)
  }
  assert.equal((await told()).slips.length, 0)
  assert.equal((await report('10.0.2.9')).status, 404)
})

test('a report leaves a mark too short to lead back to anybody, and different on every slip', async () => {
  const { world, send, pin } = setUp()
  for (const address of ['10.0.0.1', '10.0.0.2']) await send('POST', `/${(await pin(address)).slip!.id}/report`, '10.0.0.7', {})
  const [a, b] = Object.values(world.box.state.marks)
  assert.match(a.report, /^[0-9a-f]{4}$/)
  assert.notEqual(a.report, b.report)
})

test('three addresses in one /64 are one reporter', async () => {
  const { send, told, pin } = setUp()
  const { slip } = await pin()
  for (const n of [1, 2, 3, 4]) assert.equal((await send('POST', `/${slip!.id}/report`, `2001:db8::${n}`, {})).status, 200)
  assert.equal((await told()).slips.length, 1)
})

test('what reports hid is kept aside for the owner, who puts it back for good or removes it', async () => {
  const { world, send, told, pin } = setUp()
  const owner = (method: string, path: string, secret = SECRET) => send(method, path, '10.0.0.1', undefined, `Bearer ${secret}`)
  const hide = async (id: string) => {
    for (let i = 0; i < ENOUGH_REPORTS; i++) await send('POST', `/${id}/report`, `10.3.0.${i}`, {})
  }
  const [a, b] = [(await pin('10.0.0.1', 'i hid the duster')).slip!, (await pin('10.0.0.2', 'i hid the chalk')).slip!]
  await send('POST', `/${a.id}/same`, '10.0.0.5', {})
  await hide(a.id)
  await hide(b.id)
  assert.equal((await told()).slips.length, 0)
  assert.equal((await pin('10.0.0.3', 'i hid the duster')).why, 'taken down', 'and it cannot simply be written again')

  for (const [method, path] of [['GET', '/hidden'], ['POST', `/${a.id}/restore`]]) {
    assert.equal((await send(method, path)).status, 403)
    assert.equal((await owner(method, path, `${SECRET}x`)).status, 403)
    world.secret = undefined
    assert.equal((await owner(method, path, 'undefined')).status, 404)
    world.secret = SECRET
  }
  const { slips } = (await owner('GET', '/hidden')).body as { slips: { id: string; text: string; up: string }[] }
  assert.deepEqual(slips.map(({ id, text, up }) => [id, text, up]), [[b.id, 'i hid the chalk', '2026-12-29'], [a.id, 'i hid the duster', '2026-12-29']])

  assert.deepEqual((await owner('POST', `/${a.id}/restore`)).body, { restored: 1 })
  world.box = new Box(JSON.parse(JSON.stringify(world.box.state)))
  await hide(a.id)
  assert.deepEqual((await told()).slips.map(({ id, same }) => [id, same]), [[a.id, 1]], 'no report takes it down again')
  await send('POST', `/${a.id}/same`, '10.0.0.5', {})
  assert.equal((await told()).slips[0].same, 1, 'and who had pressed what still counts')
  assert.equal((await owner('POST', `/${a.id}/restore`)).status, 404)

  assert.deepEqual((await owner('DELETE', `/${b.id}`)).body, { removed: 1 })
  assert.deepEqual((await owner('GET', '/hidden')).body, { slips: [] })
})

test('a hidden slip goes after its thirty days like any other', async () => {
  const { world, send, pin } = setUp()
  const { slip } = await pin()
  for (let i = 0; i < ENOUGH_REPORTS; i++) await send('POST', `/${slip!.id}/report`, `10.3.0.${i}`, {})
  world.now += 29 * DAY
  world.box.tidy(world.now)
  assert.equal(world.box.state.hidden.length, 1)
  assert.ok(!world.box.isEmpty)
  world.now += DAY
  assert.ok(world.box.tidy(world.now))
  assert.ok(world.box.isEmpty)
  assert.deepEqual(world.box.state.marks, {})
})

test('no hidden slip goes to make room: when nobody looks after them, no more free text is taken', async () => {
  const { world, send, told, pin } = setUp()
  const owner = (method: string, path: string) => send(method, path, '10.0.0.1', undefined, `Bearer ${SECRET}`)
  const ids: string[] = []
  for (let i = 0; i < MOST_WAITING; i++) {
    if (i % 8 === 0) world.now += DAY
    ids.push((await pin(`10.1.${i >> 8}.${i & 255}`)).slip!.id)
    for (let k = 0; k < ENOUGH_REPORTS; k++) assert.equal((await send('POST', `/${ids[i]}/report`, `10.${3 + k}.${i >> 8}.${i & 255}`, {})).status, 200)
  }
  assert.equal((await pin('10.9.0.1')).why, 'ready-made only')
  assert.equal((await told()).mode, 'phrases', 'and the page says so before anybody starts writing')
  assert.equal((await send('POST', '', '10.9.0.2', { first: 0, second: 0, who: [0, 0] })).status, 200)
  const [made] = (await told()).slips
  for (let k = 0; k < ENOUGH_REPORTS; k++) await send('POST', `/${made.id}/report`, `10.8.0.${k}`, {})
  assert.equal(((await owner('GET', '/hidden')).body as { slips: unknown[] }).slips.length, MOST_WAITING + 1)
  assert.equal((await owner('POST', `/${ids[0]}/restore`)).status, 200, 'the first is still there on day 25')
  assert.equal((await owner('DELETE', `/${ids[1]}`)).status, 200)
  assert.equal((await pin('10.9.0.1')).status, 200)
})

test('one network has only so many reports in a day, whatever else it presses', async () => {
  const { world, send, pin } = setUp()
  const ids: string[] = []
  for (let i = 0; i <= REPORTS_A_DAY; i++) ids.push((await pin(`10.1.0.${i}`)).slip!.id)
  for (let i = 0; i < 60; i++) await send('POST', `/${ids[0]}/same`, '10.0.0.7', {})
  const report = (id: string) => send('POST', `/${id}/report`, '10.0.0.7', {})
  for (const id of ids.slice(0, REPORTS_A_DAY)) assert.equal((await report(id)).status, 200)
  assert.equal((await report(ids[0])).status, 200, 'the same one again costs nothing')
  const refused = await report(ids[REPORTS_A_DAY])
  assert.deepEqual([refused.status, (refused.body as { why: string }).why], [429, 'enough'])
  world.box = new Box(JSON.parse(JSON.stringify(world.box.state)))
  assert.equal((await report(ids[REPORTS_A_DAY])).status, 429, 'nor does a restart help')
  world.now += (refused.body as { wait: number }).wait
  assert.equal((await report(ids[REPORTS_A_DAY])).status, 200)
})

test('a reaction counts once for each network, and what is kept of it says neither who nor how the two buttons go together', async () => {
  const { world, send, told, pin } = setUp()
  const { slip } = await pin()
  for (let i = 0; i < 20; i++) assert.equal((await send('POST', `/${slip!.id}/same`, '10.0.0.7', {})).status, 200)
  world.now += 3 * DAY
  world.box = new Box(JSON.parse(JSON.stringify(world.box.state)))
  await told()
  assert.deepEqual((await send('POST', `/${slip!.id}/same`, '10.0.0.7', {})).body, { same: 1, knew: 0 })
  assert.ok(!world.changed, 'nothing to write down')
  await send('POST', `/${slip!.id}/knew`, '10.0.0.7', {})
  assert.deepEqual([(await told()).slips[0].same, (await told()).slips[0].knew], [1, 1])
  const marks = world.box.state.marks[slip!.id]
  assert.match(marks.same + marks.knew, /^[0-9a-f]{8}$/)
  assert.notEqual(marks.same, marks.knew)
})

test('nothing written down puts a slip and a network side by side, or says when', async () => {
  const { world, pin } = setUp()
  const order: string[] = []
  for (let i = 0; i < 8; i++) {
    const seen = new Set(Object.values(world.box.state.pins).flatMap(day => Object.keys(day)))
    assert.equal((await pin(`10.0.7.${i}`)).status, 200)
    order.push(...Object.values(world.box.state.pins).flatMap(day => Object.keys(day)).filter(key => !seen.has(key)))
    world.now += 7 * 60_000 + i
  }
  const kept = JSON.stringify(world.box.state)
  const days = Object.values((JSON.parse(kept) as typeof world.box.state).pins)
  assert.equal(days.length, 1)
  assert.deepEqual(Object.keys(days[0]), [...order].sort(), 'in the order of the alphabet, not of arriving')
  assert.deepEqual(new Set(Object.values(days[0])), new Set([1]))
  assert.doesNotMatch(kept, /[1-9]\d{8,}(?![0-9a-f"])/, 'no time of any kind')
})

test('what an older version wrote down loses its times and keeps its slips', () => {
  const old = { slips: [{ id: '0000000a', text: 'i hid the duster', who: [0, 0], same: 2, knew: 0, day: 20816 }], reports: { '0000000a': ['abcd'] }, pins: { aaaa: [1798534800000] } }
  const box = new Box(old as unknown as ConstructorParameters<typeof Box>[0])
  const { changed, body } = box.answer({ kind: 'read' }, 'on', 20816 * DAY + HOUR)
  assert.ok(changed, 'and is written over at once')
  assert.equal((body as Told).slips.length, 1)
  assert.ok(!JSON.stringify(box.state).includes('1798534800000'))
})

test('two networks cannot push everything off a full board, and a busy evening still fits', async () => {
  const { world, told, pin } = setUp()
  const first = new Set<string>()
  for (let i = 0; i < MOST_SLIPS; i++) first.add((await pin(`10.1.0.${i}`)).slip!.id)
  const left = async () => (await told()).slips.filter(({ id }) => first.has(id)).length
  // Everything they have, day and night.
  const waits: number[] = []
  const push = async (until: number) => {
    for (; world.now < until; world.now += APART) for (const address of ['10.2.0.1', '2001:db8::9']) {
      const { why, wait } = await pin(address)
      if (why === 'enough') waits.push(wait!)
    }
    return left()
  }
  const start = world.now
  assert.equal(await push(Date.UTC(2026, 11, 30)), MOST_SLIPS - 2 * PUSHES)
  assert.ok(await push(start + 2 * DAY) > 0, 'and some are still up two days later')
  assert.ok(waits.length && waits.every(wait => wait % HOUR === 0))

  const evening = setUp()
  for (let i = 0; i < MOST_SLIPS + ALL_PUSHES; i++) assert.equal((await evening.pin(`10.4.0.${i}`)).status, 200, `the evening's number ${i + 1}, from a bare board`)
  const late = await evening.pin('10.4.1.1')
  assert.deepEqual([late.status, late.why, late.wait! % HOUR], [429, 'full', 0])
  evening.world.now += late.wait!
  assert.equal((await evening.pin('10.4.1.1')).status, 200)
})

test('midnight gives a crowd no second go at a full board', async () => {
  const { world, told, pin } = setUp()
  world.now = Date.UTC(2026, 11, 29, 12)
  const first = new Set<string>()
  for (let i = 0; i < MOST_SLIPS; i++) first.add((await pin(`10.1.0.${i}`)).slip!.id)
  world.now = Date.UTC(2026, 11, 30) - 1000
  for (let i = 0; i < ALL_PUSHES; i++) assert.equal((await pin(`10.2.0.${i}`)).status, 200)
  world.now += 2000
  const left = async () => (await told()).slips.filter(({ id }) => first.has(id)).length
  for (let i = 0; i < 20; i++) assert.equal((await pin(`10.3.0.${i}`)).why, 'full')
  assert.equal(await left(), MOST_SLIPS - ALL_PUSHES)
  world.box = new Box(JSON.parse(JSON.stringify(world.box.state)))
  assert.equal((await pin('10.3.0.30')).why, 'full', 'nor does a restart')
  assert.deepEqual(Object.values(world.box.state.pushes).map(day => Object.entries(day)), [[['', ALL_PUSHES]]], 'and of the networks nothing is kept')
  // It comes back a little at a time.
  world.now += 12 * HOUR
  let more = 0
  while ((await pin(`10.4.0.${more}`)).status === 200) more++
  assert.ok(more > 15 && more <= ALL_PUSHES / 2 + 1, `${more} by noon`)
  world.now += 2 * DAY
  await told()
  assert.deepEqual(world.box.state.pushes, {})
})

test('reactions count up', async () => {
  const { send, told, pin } = setUp()
  const { slip } = await pin()
  await send('POST', `/${slip!.id}/same`, '10.0.0.2', {})
  await send('POST', `/${slip!.id}/same`, '10.0.0.3', {})
  await send('POST', `/${slip!.id}/knew`, '10.0.0.3', {})
  const { slips } = await told()
  assert.deepEqual([slips[0].same, slips[0].knew], [2, 1])
  assert.equal((await send('POST', '/00000000/same', '10.0.0.3', {})).status, 404)
  assert.equal((await send('POST', '/__proto__/same', '10.0.0.3', {})).status, 404)
})

test('hammering at it is stopped, whatever is pressed', async () => {
  const { send, pin } = setUp()
  const { slip } = await pin()
  const answers = await Promise.all(Array.from({ length: 60 }, () => send('POST', `/${slip!.id}/same`, '10.0.0.3', {})))
  assert.ok(answers.some(({ status }) => status === 429))
  assert.equal((await send('POST', `/${slip!.id}/same`, '10.0.0.4', {})).status, 200)
})

test('slips are gone after thirty days, addresses after one, and never more than sixty are kept', async () => {
  const { world, told, pin } = setUp()
  for (let i = 0; i < MOST_SLIPS + 5; i++) assert.equal((await pin(`10.1.0.${i}`)).status, 200)
  const { slips } = await told()
  assert.equal(slips.length, MOST_SLIPS)
  assert.match(slips[0].text, /i hid the duster ge times/)
  world.now += DAY + 1
  await told()
  assert.ok(world.changed, 'and it is written down')
  assert.deepEqual(world.box.state.pins, {})
  world.now += 27 * DAY
  assert.equal((await told()).slips.length, MOST_SLIPS)
  world.now += 2 * DAY
  assert.equal((await told()).slips.length, 0)
  assert.ok(world.box.isEmpty)
})

test('what is kept has a limit, however many addresses confess', async () => {
  const { world } = setUp()
  for (let i = 0; i < 2100; i++) world.box.answer({ kind: 'pin', who: [0, 0], text: `i hid it ${[...String(i)].map(n => 'abcdefghij'[+n]).join('')}`, from: [`a${i}`, `b${i}`], tag: 'aaaa' }, 'on', world.now)
  assert.ok(Object.keys(world.box.state.pins).length <= 2000)
  assert.ok(JSON.stringify(world.box.state).length < 120_000)
})

test('only the owner can take one down, and only with a proper secret set', async () => {
  const { world, send, told, pin } = setUp()
  const { slip } = await pin()
  const remove = (id: string, secret: string | null) => send('DELETE', `/${id}`, '10.0.0.1', undefined, secret && `Bearer ${secret}`)
  assert.equal((await remove(slip!.id, null)).status, 403)
  assert.equal((await remove(slip!.id, `${SECRET}x`)).status, 403)
  world.secret = undefined
  assert.equal((await remove(slip!.id, 'undefined')).status, 404)
  world.secret = 'short'
  assert.equal((await remove(slip!.id, 'short')).status, 404)
  world.secret = SECRET
  assert.equal((await told()).slips.length, 1)
  assert.deepEqual(await remove(slip!.id, SECRET), { status: 200, body: { removed: 1 } })
  assert.equal((await remove(slip!.id, SECRET)).status, 404)
  await pin('10.0.0.8')
  await pin('10.0.0.9')
  assert.deepEqual((await remove('all', SECRET)).body, { removed: 2 })
  assert.deepEqual((await told()).slips, [])
})

test('the box carries on from what was written down', async () => {
  const { world, told, pin } = setUp()
  await pin()
  world.box = new Box(JSON.parse(JSON.stringify(world.box.state)))
  assert.equal((await told()).slips.length, 1)
  // When somebody last confessed is only ever in memory, so a restart forgives the few minutes, but not the day.
  for (let i = 1; i < A_DAY; i++) {
    world.box = new Box(JSON.parse(JSON.stringify(world.box.state)))
    assert.equal((await pin()).status, 200)
  }
  world.box = new Box(JSON.parse(JSON.stringify(world.box.state)))
  assert.equal((await pin()).why, 'enough')
})
