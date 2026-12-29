/** The box itself, on a clock the test controls. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { A_DAY, APART, Box, ENOUGH_REPORTS, MOST_SLIPS, readAsk, type Ask, type Knock, type Pinned, type Told } from '../../lib/ssn-live/confessions'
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
  assert.deepEqual([early.status, early.why, early.wait], [429, 'soon', APART - 60_000])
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

test('three addresses take a slip down for everybody, one address never does', async () => {
  const { world, send, told, pin } = setUp()
  const { slip } = await pin()
  const report = (address: string) => send('POST', `/${slip!.id}/report`, address, {})
  for (let day = 0; day < 5; day++) {
    assert.equal((await report('10.0.0.7')).status, 200)
    world.now += DAY
  }
  assert.equal((await told()).slips.length, 1, 'the same person on five days is one person')
  for (let i = 1; i < ENOUGH_REPORTS; i++) {
    assert.equal((await told()).slips.length, 1)
    await report(`10.0.1.${i}`)
  }
  assert.equal((await told()).slips.length, 0)
  assert.equal(world.box.state.reports[slip!.id], undefined)
  assert.equal((await report('10.0.2.9')).status, 404)
})

test('a report leaves a mark too short to lead back to anybody, and different on every slip', async () => {
  const { world, send, pin } = setUp()
  for (const address of ['10.0.0.1', '10.0.0.2']) await send('POST', `/${(await pin(address)).slip!.id}/report`, '10.0.0.7', {})
  const [a, b] = Object.values(world.box.state.reports)
  assert.match(a[0], /^[0-9a-f]{4}$/)
  assert.notEqual(a[0], b[0])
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
  assert.equal((await pin()).why, 'soon')
})
