/** Parts that are started over several frames, and the odd jobs done beside them. */
import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { createChores, type Chore, type InSteps } from '../../lib/ssn-world/bit-by-bit'
import { begin, guard } from '../../lib/ssn-world/guard'
import { createLate } from '../../lib/ssn-world/late'
import type { System } from '../../lib/ssn-world/stage'

beforeEach(() => void mock.method(console, 'error', () => {}))
afterEach(() => mock.restoreAll())

/** Something that listens from its first step on, and is whole after three. */
function slow(trouble = false) {
  const seen = { steps: 0, listening: 0, updates: 0 }
  const part = guard('slow', function* (): InSteps<System & { size: number }> {
    seen.listening++
    for (let i = 0; i < 3; i++) {
      seen.steps++
      if (trouble && i === 1) throw new Error('half way')
      yield
    }
    return { size: 7, update: () => void seen.updates++, dispose: () => void seen.listening-- }
  }, true)
  return { part, seen }
}

test('a part made in steps stops when its time is up, and is nothing until it is whole', () => {
  const { part, seen } = slow()
  for (let i = 1; i <= 3; i++) {
    assert.equal(begin(part, 0), 'going')
    assert.equal(seen.steps, i)
    part.update(1)
    assert.notEqual(part.size, 7)
  }
  assert.equal(begin(part, 0), true)
  part.update(1)
  assert.deepEqual([part.size, seen.updates], [7, 1])
  assert.equal(begin(part, 0), true)
  assert.equal(seen.steps, 3)
})

test('leaving while a part is half made leaves nothing of it listening', () => {
  const { part, seen } = slow()
  begin(part, 0)
  assert.equal(seen.listening, 1)
  part.dispose?.()
  assert.equal(seen.listening, 0)
  part.update(1)
  assert.equal(seen.updates, 0)
  assert.equal(begin(part, 0), false)
})

test('a part that fails half way is off, like one that fails at once', () => {
  const { part } = slow(true)
  assert.equal(begin(part, 0), 'going')
  assert.equal(begin(part, 0), false)
  part.dispose?.()
  part.update(1)
})

test('nobody is told that a part is up before it is whole, and nothing else starts meanwhile', async () => {
  const { part, seen } = slow()
  const order: string[] = []
  const late = createLate([
    { name: 'slow', fetch: async () => {}, start: () => begin(part, 0) },
    { name: 'next', fetch: async () => {}, start: () => void order.push('next') },
  ], () => true)
  late.when('slow', () => order.push('slow'))
  late.land()
  for (let now = 1; now < 6; now++) {
    late.pump(now)
    await new Promise(done => setTimeout(done))
  }
  assert.ok(late.next())
  assert.ok(late.going)
  assert.equal(late.state('slow'), 'starting')
  const wanted = late.want('slow')
  while (late.going) late.next()
  assert.equal(await wanted, true)
  assert.equal(seen.steps, 3)
  late.next()
  assert.deepEqual(order, ['slow', 'next'])
})

test('odd jobs take turns, one a frame, and one that fails is dropped', () => {
  const told: string[] = []
  const done: string[] = []
  const chores = createChores(what => void told.push(what))
  chores.add('waits', (function* (): Chore { yield 'wait'; done.push('waits') })())
  chores.add('fails', (function* () { yield; throw new Error('no') })())
  chores.add('long', (function* () { yield; yield; done.push('long') })())
  chores.run(1000)
  assert.deepEqual([told, done], [[], []])
  chores.run(1000)
  assert.deepEqual(told, ['fails'])
  chores.run(1000)
  assert.deepEqual(done, ['long'])
  chores.run(1000)
  assert.deepEqual(done, ['long', 'waits'])
  chores.run(1000)
})
