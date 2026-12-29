import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { pickTier } from '../../app/ssn/settings'

let coarse = false
let stored: Record<string, string> = {}
const device = { deviceMemory: 16, hardwareConcurrency: 12 }
Object.assign(globalThis, {
  matchMedia: () => ({ matches: coarse }),
  screen: { width: 1920, height: 1080 },
  devicePixelRatio: 1,
  localStorage: { getItem: (key: string) => stored[key] ?? null, setItem: (key: string, value: string) => void (stored[key] = value) },
})
Object.defineProperty(globalThis, 'navigator', { value: device, configurable: true })

const asked = (chip: string | null) => {
  let times = 0
  return { chipOf: () => (times++, chip), get times() { return times } }
}
beforeEach(() => {
  coarse = false
  stored = {}
})

test('a phone starts light without its graphics chip being asked for', () => {
  coarse = true
  const chip = asked('some fast chip')
  assert.equal(pickTier('auto', chip.chipOf), 'low')
  assert.equal(chip.times, 0)
})

test('a quality that was chosen is kept, unasked', () => {
  const chip = asked('swiftshader')
  assert.equal(pickTier('high', chip.chipOf), 'high')
  assert.equal(pickTier('low', chip.chipOf), 'low')
  assert.equal(chip.times, 0)
})

test('a computer is still judged by its chip, as before', () => {
  assert.equal(pickTier('auto', asked('nvidia geforce rtx').chipOf), 'high')
  assert.equal(pickTier('auto', asked('intel iris xe').chipOf), 'mid')
  assert.equal(pickTier('auto', asked('google swiftshader').chipOf), 'low')
  assert.equal(pickTier('auto', asked(null).chipOf), null, 'no webgl at all')
})
