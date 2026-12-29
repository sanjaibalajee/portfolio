/** Parts of the world that come late: ones that hang, ones that won't start, and leaving while they are on their way. */
import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { begin, guard } from '../../lib/ssn-world/guard'
import { createLate, type Entry } from '../../lib/ssn-world/late'
import type { System } from '../../lib/ssn-world/stage'

const DEADLINE = 40
const tick = (ms = 0) => new Promise(done => setTimeout(done, ms))
beforeEach(() => void mock.method(console, 'error', () => {}))
afterEach(() => mock.restoreAll())

type Name = 'live' | 'music' | 'people'
function deck(changes: Partial<Record<Name, Partial<Entry<Name>>>>) {
  const started: Name[] = []
  const entry = (name: Name, more: Partial<Entry<Name>> = {}): Entry<Name> => ({ name, fetch: async () => {}, start: () => void started.push(name), ...more, ...changes[name] })
  const late = createLate([entry('live'), entry('music', { after: 'live' }), entry('people')], () => true, DEADLINE)
  let now = 1
  late.land()
  const run = async (ms: number) => {
    for (const end = now + ms; now < end;) {
      late.pump(now += 10)
      late.next()
      await tick(10)
    }
  }
  return { late, started, run }
}

test('a download that hangs lets the others past, and is still welcome when it turns up', async () => {
  let arrive = () => {}
  const { late, started, run } = deck({ live: { fetch: () => new Promise<void>(done => (arrive = done)) } })
  const wanted = late.want('live')
  await run(120)
  assert.equal(late.state('live'), 'failed')
  assert.equal(await wanted, false)
  assert.deepEqual(started, ['people'])
  arrive()
  await run(60)
  assert.deepEqual(started, ['people', 'live', 'music'])
})

test('a part that will not start is never called up, and those after it carry on without', async () => {
  const system = guard('live', (): System => { throw new Error('no such thing') }, true)
  const { late, started, run } = deck({ live: { start: () => begin(system) } })
  let told = 0
  late.when('live', () => told++)
  const wanted = late.want('live')
  await run(80)
  assert.equal(late.state('live'), 'broken')
  assert.equal(await wanted, false)
  assert.equal(await late.want('live'), false)
  assert.equal(told, 0)
  assert.deepEqual(started, ['music', 'people'])
})

test('one listener throwing does not keep the news from the next', async () => {
  const { late, run } = deck({})
  let told = 0
  late.when('people', () => { throw new Error('mine') })
  late.when('people', () => told++)
  await run(80)
  assert.equal(late.state('people'), 'on')
  assert.equal(told, 1)
})

test('leaving answers whoever was waiting, and nothing starts after it', async () => {
  let arrive = () => {}
  const { late, started, run } = deck({ live: { fetch: () => new Promise<void>(done => (arrive = done)) }, people: { patient: true } })
  const [coming, behind] = [late.want('live'), late.want('music')]
  await run(20)
  const here = late.want('people')
  await tick()
  late.dispose()
  arrive()
  assert.deepEqual(await Promise.all([coming, behind, here]), [false, false, false])
  await run(60)
  assert.deepEqual(started, [])
  assert.equal(await late.want('people'), false)
})

test('nothing starts while a room is got ready, but a room that hangs is not waited for', async () => {
  const started: string[] = []
  const late = createLate([{ name: 'live', fetch: async () => {}, start: () => void started.push('live') }, { name: 'people', fetch: async () => {}, start: () => void started.push('people') }], () => true)
  late.land()
  const at = async (now: number, busy: boolean) => {
    late.pump(now, busy)
    await tick()
    return late.next()
  }
  assert.equal(await at(1000, true), false)
  assert.equal(await at(9000, true), false)
  assert.equal(await at(9100, false), true)
  // A new room starts the count again.
  assert.equal(await at(9200, true), false)
  assert.equal(await at(19_100, true), false)
  assert.equal(await at(19_300, true), true)
  assert.deepEqual(started, ['live', 'people'])
})

test('whoever asked for a part that is still coming down hears at once that the world has gone, and no timer is left', async () => {
  const late = createLate([{ name: 'live', fetch: () => new Promise(() => {}), start: () => {} }, { name: 'music', after: 'live', fetch: () => new Promise(() => {}), start: () => {} }], () => true, 60_000)
  const answers = Promise.all([late.want('live'), late.want('music')])
  await tick()
  const timers = () => process.getActiveResourcesInfo().filter(name => name === 'Timeout').length
  const running = timers()
  late.dispose()
  assert.deepEqual(await Promise.race([answers, tick(30)]), [false, false])
  await tick(40)
  assert.equal(timers(), running - 2)
})
