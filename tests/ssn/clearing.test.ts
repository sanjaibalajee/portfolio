/** Leaving, or failing, while the world is being built. */
import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { careful, type Clearing } from '../../lib/ssn-world/clearing'

afterEach(() => mock.restoreAll())
const build = (log: string[], fail = false) => careful(function* (clearing: Clearing) {
  clearing.add('renderer', () => log.push('renderer'))
  yield 'roads'
  clearing.add('timer', () => log.push('timer'))
  yield 'trees'
  if (fail) throw new Error('no memory')
  clearing.add('listener', () => log.push('listener'))
  return { dispose: clearing.run }
})

test('stopped halfway, it puts away what there is, last first', () => {
  const log: string[] = []
  const steps = build(log)
  steps.next()
  steps.next()
  steps.return(undefined as never)
  assert.deepEqual(log, ['timer', 'renderer'])
})

test('so does a failure of its own, and one bad job does not stop the rest', () => {
  mock.method(console, 'error', () => {})
  const log: string[] = []
  assert.throws(() => [...build(log, true)], /no memory/)
  assert.deepEqual(log, ['timer', 'renderer'])
  const steps = careful(function* (clearing: Clearing) {
    clearing.add('good', () => log.push('good'))
    clearing.add('bad', () => { throw new Error('stuck') })
    yield 1
  })
  steps.next()
  steps.return(undefined as never)
  assert.equal(log.at(-1), 'good')
})

test('once whole it is left alone, and is put away once however often that is asked', () => {
  const log: string[] = []
  const steps = build(log)
  let step = steps.next()
  while (!step.done) step = steps.next()
  steps.return(undefined as never)
  assert.deepEqual(log, [])
  step.value.dispose()
  step.value.dispose()
  assert.deepEqual(log, ['listener', 'timer', 'renderer'])
})
