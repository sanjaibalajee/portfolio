import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRoute } from '../../lib/ssn-world/controls-journey'
import type { Point } from '../../lib/ssn-world/types'
import { Wayfinder } from '../../lib/ssn-world/wayfinding'

/** A long wall with one gap in it, paved all over. */
const wall = (x: number, z: number) => Math.abs(z) < 1.5 && x < 60 && !(x > 18 && x < 26)
function land(blocked = wall) {
  const ways = new Wayfinder({ blocked, isWild: () => false })
  ways.survey(1e9)
  return createRoute(ways, blocked)
}

/** Walks as told until it is over. `blocked` stops you, as walls do. */
function walk(route: ReturnType<typeof createRoute>, [x, z]: Point, blocked = wall, seconds = 90) {
  const position = { x, z }
  const step = 1 / 30
  let far = 0
  for (let t = 0; t < seconds; t += step) {
    const wish = route.steer(step, { position, speed: 4 })
    if (typeof wish === 'string') return { end: wish, position, far, t }
    assert.ok(Math.abs(Math.hypot(wish.x, wish.z) - 1) < 1e-6)
    const [nx, nz] = [position.x + wish.x * wish.push * 4 * step, position.z + wish.z * wish.push * 4 * step]
    if (!blocked(nx, position.z)) position.x = nx
    if (!blocked(position.x, nz)) position.z = nz
    far += 4 * step
  }
  return { end: 'walking', position, far, t: seconds }
}

test('walks round by the gap and gets there', () => {
  const route = land()
  assert.equal(route.begin([0, 20], 'the other side', 0, -20), true)
  assert.ok(route.journey && route.journey.metres > 50, 'the way round is longer than the way through')
  const { end, position, far } = walk(route, [0, -20])
  assert.equal(end, 'there')
  assert.ok(Math.hypot(position.x, position.z - 20) < 1.6)
  assert.ok(far < 90, `took ${far.toFixed(0)} m`)
})

test('runs when it is far and walks the last bit', () => {
  const route = land(() => false)
  route.begin([60, 0], 'over there', 0, 0)
  const wish = route.steer(1 / 30, { position: { x: 0, z: 0 }, speed: 4 })
  assert.ok(typeof wish === 'object' && wish.push === 1)
  const near = route.steer(1, { position: { x: 52, z: 0 }, speed: 4 })
  assert.ok(typeof near === 'object' && near.push < 1)
})

test('called off, it is over at once', () => {
  const route = land()
  route.begin([0, 20], 'the other side', 0, -20)
  route.steer(1 / 30, { position: { x: 0, z: -20 }, speed: 0 })
  route.end()
  assert.equal(route.journey, null)
  assert.equal(route.points, 0)
  assert.equal(route.steer(1 / 30, { position: { x: 0, z: -20 }, speed: 0 }), 'there')
})

test('says so when there is no way', () => {
  const sealed = (x: number, z: number) => Math.max(Math.abs(x - 100), Math.abs(z - 100)) < 22 && Math.max(Math.abs(x - 100), Math.abs(z - 100)) > 15
  assert.equal(land(sealed).begin([100, 100], 'the vault', 0, 0), false)
})

test('gives up on something the paths know nothing about, after trying round it', () => {
  const route = land(() => false)
  route.begin([30, 0], 'over there', 0, 0)
  // Held by the collar.
  const { end, t } = walk(route, [0, 0], () => true, 30)
  assert.equal(end, 'stuck')
  assert.ok(t > 4 && t < 15, `${t.toFixed(1)} s`)
})
