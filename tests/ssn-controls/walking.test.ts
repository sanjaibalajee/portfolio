import assert from 'node:assert/strict'
import { test } from 'node:test'
import '../ssn-traffic/fake-page'
import { readHandling } from '../../lib/ssn-world/controls-settings'
import { createWalk } from '../ssn-traffic/walks'

function start() {
  const { walker, camera } = createWalk(() => false)
  walker.enabled = true
  walker.stand([0, 200], [0, 0])
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) walker.update(1 / 60)
  }
  return { walker, camera, run }
}

test('letting go stops you within a step', () => {
  const { walker, run } = start()
  walker.stick.y = 1
  run(1.5)
  assert.ok(walker.speed > 5)
  walker.release()
  const from = walker.position.clone()
  run(1)
  assert.ok(walker.position.distanceTo(from) < 1, `slid ${walker.position.distanceTo(from).toFixed(2)} m`)
})

test('keeps walking by itself until released or stopped', () => {
  const { walker, run } = start()
  walker.onwards()
  run(1)
  assert.ok(walker.speed > 3)
  walker.onwards()
  run(1)
  assert.ok(walker.speed < 0.1)
  walker.onwards()
  walker.release()
  run(1)
  assert.ok(walker.speed < 0.1)
})

test('odd settings go back to normal and good ones stay', () => {
  const plain = readHandling(null)
  assert.equal(plain.grab, false, 'the pointer is never taken unasked')
  assert.deepEqual(readHandling({ look: 'fast', size: 'huge', invert: 1, left: true }), { ...plain, left: true })
  assert.equal(readHandling({ look: 9 }).look, 1)
  assert.equal(readHandling({ look: 1.6, size: 'large' }).look, 1.6)
  assert.equal(readHandling({}, true).buzz, false)
})
