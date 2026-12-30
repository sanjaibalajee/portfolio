/** A scooter turns like something with hands on it, though a key is only ever down or not. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import '../ssn-traffic/fake-page'
import { along, guide, PACE, spotAt } from '../../lib/ssn-world/games-prix'
import type { Mount } from '../../lib/ssn-world/walker'
import { createWalk } from '../ssn-traffic/walks'

const STEP = 1 / 60
const KEYS = { left: 'KeyA', right: 'KeyD', forward: 'KeyW' }
/** What only the walker itself gets to touch: the keys held down, and how fast the wheels go round. */
type Inside = { held: Set<string>; drive: number }

/** On the move at a steady speed, which is written down with how fast it comes round, frame by frame. */
function riding(speed: number, kind: Mount = 'scooter') {
  const { walker, camera } = createWalk(() => false)
  const inside = walker as unknown as Inside
  walker.enabled = true
  walker.board(kind, 0, 200, 0)
  inside.held.add(KEYS.forward)
  /** Radians a second to the left. */
  const rates: number[] = []
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds / STEP); i++) {
      if (speed) inside.drive = speed
      const was = walker.yaw
      walker.update(STEP)
      rates.push((walker.yaw - was) / STEP)
    }
  }
  const press = (key: keyof typeof KEYS, down = true) => void (down ? inside.held.add(KEYS[key]) : inside.held.delete(KEYS[key]))
  run(0.5)
  return { walker, camera, rates, run, press }
}
/** The hardest it was ever pushed from one rate to another, in radians a second, a second. */
const hardest = (rates: number[]) => Math.max(...rates.slice(1).map((rate, i) => Math.abs(rate - rates[i]) / STEP))
/** And how suddenly that push itself came on. */
const suddenest = (rates: number[]) => hardest(rates.slice(1).map((rate, i) => (rate - rates[i]) / STEP))

test('a turn starts gently and builds up, for a key and for a thumb', () => {
  for (const speed of [2, 3, 5, 7, 11]) for (const thumb of [false, true]) {
    const { walker, rates, run, press } = riding(speed)
    const from = rates.length
    if (thumb) walker.stick.x = -1
    else press('left')
    run(2)
    const turn = rates.slice(from)
    const full = turn[turn.length - 1]
    const at = (seconds: number) => turn[Math.round(seconds / STEP)] / full
    assert.ok(at(0.05) < 0.1, `${speed} m/s: ${at(0.05).toFixed(2)} of it at once`)
    assert.ok(at(0.25) > 0.35 && at(0.8) > 0.9, `${speed} m/s: it does answer`)
    for (let i = 1; i < turn.length; i++) assert.ok(turn[i] >= turn[i - 1] - 1e-6, `${speed} m/s: never the other way`)
    assert.ok(hardest(turn) < 5, `${speed} m/s: ${hardest(turn).toFixed(1)} rad/s²`)
    assert.ok(suddenest(turn) < 50, `${speed} m/s: ${suddenest(turn).toFixed(0)} rad/s³`)
  }
})

test('a tap is a nudge', () => {
  for (const speed of [1, 3, 5, 11]) {
    const { walker, rates, run, press } = riding(speed)
    const [from, yaw] = [rates.length, walker.yaw]
    press('left')
    run(0.1)
    press('left', false)
    run(1.5)
    const turned = walker.yaw - yaw
    assert.ok(turned > 0.02 && turned < 0.15, `${speed} m/s: ${turned.toFixed(2)} rad`)
    assert.ok(Math.max(...rates.slice(from)) < 0.4, `${speed} m/s`)
    assert.ok(hardest(rates.slice(from)) < 3, `${speed} m/s`)
  }
})

test('let go and it straightens up, without swinging past', () => {
  for (const speed of [3, 6, 11]) {
    const { walker, rates, run, press } = riding(speed)
    press('right')
    run(1.5)
    press('right', false)
    const from = rates.length
    run(1.5)
    const back = rates.slice(from)
    assert.ok(back.every(rate => rate < 1e-6), `${speed} m/s: never to the left`)
    assert.ok(Math.abs(back[Math.round(0.7 / STEP)]) < Math.abs(back[0]) * 0.1, `${speed} m/s: soon straight`)
    assert.ok(Math.abs(walker.steer) < 0.001 && Math.abs(walker.lean) < 0.01)
  }
})

test('from one side straight to the other is one sweep', () => {
  const { rates, run, press } = riding(6)
  press('left')
  run(1.5)
  const from = rates.length
  press('left', false)
  press('right')
  run(1.5)
  const over = rates.slice(from)
  for (let i = 1; i < over.length; i++) assert.ok(over[i] <= over[i - 1] + 1e-6)
  assert.ok(over[0] > 1 && over[over.length - 1] < -1)
  assert.ok(suddenest(over) < 80, `${suddenest(over).toFixed(0)} rad/s³`)
})

test('full lock is a steady circle, never a spin, and still tight enough to turn round in the road', () => {
  let last = Infinity
  for (const speed of [3, 4, 5, 7, 9, 11, 14]) {
    const { walker, rates, run, press } = riding(speed)
    press('left')
    run(3)
    const steady = rates.slice(-30)
    const rate = steady[0]
    assert.ok(Math.max(...steady) - Math.min(...steady) < 0.001, `${speed} m/s wavers`)
    assert.ok(rate <= 1.6 + 1e-3 && rate <= last + 1e-3, `${speed} m/s: ${rate.toFixed(2)} rad/s`)
    assert.ok(speed / rate < (speed < 5 ? 3 : 32), `${speed} m/s: ${(speed / rate).toFixed(1)} m round`)
    assert.ok(walker.lean > 0.3 && walker.lean <= 0.62, 'leaning into it')
    last = rate
  }
})

test('slow and straight is straight, though a cycle still wobbles', () => {
  const wander = (kind: Mount) => {
    const { walker, run } = riding(1, kind)
    let most = 0
    for (let i = 0; i < 180; i++) {
      run(STEP)
      most = Math.max(most, Math.abs(walker.yaw))
    }
    return most
  }
  assert.equal(wander('scooter'), 0)
  assert.ok(wander('cycle') > 0.001)
})

test('the camera behind comes round after the scooter, and catches up', () => {
  const { walker, camera, run, press } = riding(6)
  walker.view = 'third'
  const behind = () => {
    walker.pose(camera, false)
    const way = camera.getWorldDirection(new THREE.Vector3())
    const off = walker.yaw - Math.atan2(-way.x, -way.z)
    return Math.atan2(Math.sin(off), Math.cos(off))
  }
  const go = (seconds: number) => {
    for (let t = 0; t < seconds; t += STEP) {
      run(STEP)
      walker.pose(camera, false)
    }
  }
  go(1)
  assert.ok(Math.abs(behind()) < 0.001)
  press('left')
  go(1.5)
  assert.ok(behind() > 0.05 && behind() < 0.31, `${behind().toFixed(2)} rad behind`)
  press('left', false)
  go(1.5)
  assert.ok(Math.abs(behind()) < 0.01, `${behind().toFixed(3)} rad still to go`)
})

test('it turns as far on a slow screen as on a quick one', () => {
  const turned = [1 / 144, 1 / 60, 1 / 30, 1 / 15].map(step => {
    const { walker } = createWalk(() => false)
    walker.enabled = true
    walker.board('scooter', 0, 200, 0)
    walker.stick.y = 1
    walker.stick.x = -0.7
    for (let i = 0; i < Math.round(2 / step); i++) walker.update(step)
    return walker.yaw
  })
  assert.ok(Math.max(...turned) - Math.min(...turned) < 0.1, turned.map(yaw => yaw.toFixed(2)).join())
})

test('in a race a push to the side is as gentle, and the road still has them', () => {
  const { walker, rates, run } = riding(0)
  const start = spotAt(660)
  walker.board('scooter', start.x, start.z, start.yaw)
  walker.racing = PACE.alone
  walker.guide = guide
  run(3)
  const from = rates.length
  for (const way of [1, 0, -1, 0]) {
    walker.stick.x = way
    run(0.4)
  }
  run(2)
  assert.ok(hardest(rates.slice(from)) < 5, `${hardest(rates.slice(from)).toFixed(1)} rad/s²`)
  const { x, z } = walker.position
  const road = spotAt(along(x, z))
  assert.ok(Math.hypot(x - road.x, z - road.z) < 4)
  assert.ok(Math.cos(walker.yaw - road.yaw) > 0.95, 'the way the road goes')
})
