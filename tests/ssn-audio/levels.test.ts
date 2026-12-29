import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CALM, gainOf, levels, readLevels, setLevel } from '../../lib/ssn-world/sound-levels'

test('odd or missing levels fall back to calm', () => {
  assert.deepEqual(readLevels(null), CALM)
  assert.deepEqual(readLevels('loud'), CALM)
  assert.deepEqual(readLevels({ music: 7, around: -1, effects: NaN }), CALM)
  assert.deepEqual(readLevels({ music: 0, around: 1, effects: '1' }), { music: 0, around: 1, effects: CALM.effects })
})

test('a level is kept on the device, and the others are left alone', () => {
  const kept = new Map<string, string>()
  Object.assign(globalThis, { localStorage: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) } })
  assert.deepEqual(levels(), CALM)
  setLevel('around', 0.25)
  assert.deepEqual(levels(), { ...CALM, around: 0.25 })
  assert.deepEqual(readLevels(JSON.parse(kept.get('ssn-levels')!)), { ...CALM, around: 0.25 })
  assert.equal(gainOf('around'), 0.0625)
  setLevel('around', 40)
  assert.equal(levels().around, CALM.around)
})

test('it still works where nothing can be kept', () => {
  Object.assign(globalThis, { localStorage: { getItem() { throw new Error('no') }, setItem() { throw new Error('no') } } })
  setLevel('music', 0)
  assert.equal(gainOf('music'), 0)
})
