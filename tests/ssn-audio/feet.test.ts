import assert from 'node:assert/strict'
import { test } from 'node:test'
import '../ssn-traffic/fake-page'
import { stepOf } from '../../lib/ssn-world/people-acts'
import type { Happenings } from '../../lib/ssn-world/stage'
import { createWalk } from '../ssn-traffic/walks'

type Step = Happenings['step'] & { at: number }

/** Walks with the stick held like this for so many seconds, and gives every footfall. */
function walk(seconds: number, x: number, y: number, { solid = () => false, yaw = 0, before }: { solid?: (x: number, z: number) => boolean; yaw?: number; before?: (walker: ReturnType<typeof createWalk>['walker']) => void } = {}) {
  const { walker, stage } = createWalk(solid)
  walker.enabled = true
  walker.stand([0, 200], [0, 0])
  walker.yaw = yaw
  before?.(walker)
  Object.assign(walker.stick, { x, y })
  const steps: Step[] = []
  let time = 0
  let landings = 0
  stage.bus.on('step', step => steps.push({ ...step, at: time }))
  stage.bus.on('land', () => landings++)
  for (; time < seconds; time += 1 / 60) walker.update(1 / 60)
  return { steps, landings, walker }
}

test('left and right take turns, evenly, at a pace a person could keep up', () => {
  for (const push of [0.9, 1]) {
    const { steps, walker } = walk(12, 0, push)
    const steady = steps.slice(6)
    const expected = stepOf(walker.speed) / walker.speed
    steady.forEach((step, i) => {
      if (!i) return
      assert.notEqual(step.foot, steady[i - 1].foot)
      assert.ok(Math.abs(step.at - steady[i - 1].at - expected) < 0.02)
    })
    assert.ok(1 / expected < 3.7, `${(1 / expected).toFixed(1)} a second`)
  }
})

test('no steps while standing, turning, sitting, riding or in the air, and one landing for a jump', () => {
  assert.equal(walk(4, 0, 0).steps.length, 0)
  assert.equal(walk(4, 0, 0, { before: walker => void (walker.seated = true) }).steps.length, 0)
  assert.equal(walk(4, 0, 0.9, { before: walker => walker.board('cycle', 0, 200, 0) }).steps.length, 0)
  const { steps, landings } = walk(1.5, 0, 0, { before: walker => walker.hop() })
  assert.equal(steps.length, 0)
  assert.equal(landings, 1)
})

test('walking into a wall is silent, and so is being dragged along it', () => {
  const solid = (_: number, z: number) => z < 199
  assert.ok(walk(6, 0, 0.9, { solid }).steps.length <= 1)
  // Mostly into the wall and a little along it.
  const slide = walk(6, 0, 0.9, { solid, yaw: 0.35 })
  assert.ok(Math.abs(slide.walker.position.x) > 1, 'it does move')
  assert.ok(slide.steps.length <= 1, `${slide.steps.length} steps`)
})
