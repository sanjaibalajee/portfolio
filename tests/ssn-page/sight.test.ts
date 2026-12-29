import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createSight } from '../../app/ssn/sight'
import type { World } from '../../lib/ssn-world'
import { readCampus } from '../../lib/ssn-world/campus-pack'

const campus = readCampus(JSON.parse(readFileSync(new URL('../../public/ssn/campus.json', import.meta.url), 'utf8')))
const from = (x: number, y: number, z: number) => {
  const sight = createSight({ stage: { campus, camera: { position: { x, y, z } } } } as unknown as World)
  return (text: string) => {
    sight.begin()
    return sight.hides(text, 0)
  }
}

test('in front of the library, the sign of the block behind it stays out of the way', () => {
  const hides = from(-64, 2.6, 180)
  assert.equal(hides('ece new block'), true)
  assert.equal(hides('central library'), false)
  assert.equal(hides('no such place'), false)
})

test('from beside its own building, or from high up, the same sign shows', () => {
  assert.equal(from(-60, 2, 275)('ece new block'), false)
  assert.equal(from(-64, 60, 180)('ece new block'), false)
})
