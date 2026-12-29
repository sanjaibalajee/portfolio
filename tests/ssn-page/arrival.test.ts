import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createLegs } from '../../app/ssn/legs'
import { EARSHOT } from '../../lib/ssn-live/protocol'
import { TERRACE, terraceHeight } from '../../lib/ssn-world/landmark-terrace'
import { TOWER } from '../../lib/ssn-world/places'
import { PLAZA, plazaSpot } from '../../lib/ssn-world/plaza'
import { STONE_BENCHES } from '../../lib/ssn-world/seats'
import type { Remote, Stage } from '../../lib/ssn-world/stage'

const walkerOf = (legs: ReturnType<typeof createLegs>) => {
  const walker = { enabled: true, stop: () => void (walker.enabled = false) }
  /** As the world does it: legs off, over there, legs on, and one frame drawn before returning. */
  const jump = () => {
    walker.stop()
    walker.enabled = true
    legs.check(walker)
  }
  return { walker, jump }
}

test('picking a place on the open map leaves you able to walk', () => {
  const legs = createLegs()
  const { walker, jump } = walkerOf(legs)
  legs.hold(true)
  legs.check(walker)
  assert.equal(walker.enabled, false)
  legs.leave(jump)
  assert.equal(walker.enabled, true)
})

test('landing while a panel is open waits for it to close', () => {
  const legs = createLegs()
  const { walker, jump } = walkerOf(legs)
  legs.hold(true)
  jump()
  assert.equal(walker.enabled, false)
})

const stageWith = (blocked: Stage['ground']['blocked'] = () => false) => {
  const remotes = new Map<number, Remote>()
  return { remotes, ground: { blocked, isSolid: blocked, isWild: () => false, heightAt: () => 0 } }
}
const away = ([x, z]: readonly [number, number], at: readonly [number, number]) => Math.hypot(x - at[0], z - at[1])

test('every arrival is on the flat, off the benches and facing the clock', () => {
  const stage = stageWith()
  for (let i = 0; i < 300; i++) {
    const { at, look, pitch = 0 } = plazaSpot(stage)
    assert.equal(terraceHeight(away(at, TOWER)), 0)
    assert.ok(away(at, TOWER) < TERRACE.ring - 1)
    assert.ok(STONE_BENCHES.every(({ x, z }) => away(at, [x, z]) > 2))
    assert.deepEqual(look, TOWER)
    assert.ok(pitch > 0.1 && pitch < 0.4)
  }
})

test('thirty people arriving together all get a spot of their own', () => {
  const stage = stageWith()
  const spots = Array.from({ length: 30 }, (_, id) => {
    const { at } = plazaSpot(stage)
    stage.remotes.set(id, { id, position: new THREE.Vector3(at[0], 0, at[1]) } as Remote)
    return at
  })
  spots.forEach((a, i) => spots.slice(i + 1).forEach(b => assert.ok(away(a, b) >= 1.7)))
})

test('friends who walk in at the same moment can hear each other', () => {
  const spots = Array.from({ length: 200 }, () => plazaSpot(stageWith()).at)
  spots.forEach((a, i) => spots.slice(i + 1).forEach(b => assert.ok(away(a, b) < EARSHOT)))
})

test('a full plaza still lets you in', () => {
  const crowded = plazaSpot(stageWith(), () => true).at
  assert.ok(PLAZA.some(at => away(at, crowded) < 0.01))
  assert.ok(away(plazaSpot(stageWith(() => true)).at, TOWER) < TERRACE.ring + 1)
})
