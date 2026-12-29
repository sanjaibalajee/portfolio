import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { waysOf } from '../../app/ssn/read'
import { watchFrames } from '../../app/ssn/safety'
import type { World } from '../../lib/ssn-world'
import '../ssn-traffic/fake-page'
import { guard } from '../../lib/ssn-world/guard'
import type { System } from '../../lib/ssn-world/stage'
import { Wayfinder } from '../../lib/ssn-world/wayfinding'

const land = { blocked: () => false, isWild: () => false }

test('the paths are only offered once they are really here', () => {
  const quests = guard('quests', () => ({ update() {}, ways: new Wayfinder(land) }) as System, true)
  const world = { quests } as unknown as World
  // The stand-in is truthy and answers to anything, which is what used to fool the page.
  assert.ok((quests as unknown as { ways: unknown }).ways)
  assert.equal(waysOf(world), null)
  const real = new Wayfinder(land)
  assert.equal(waysOf({ quests: { ways: real } } as unknown as World), real)
})

test('a graphics card that lets go for a while is not a world that has stopped', () => {
  let now = 0
  mock.method(performance, 'now', () => now)
  mock.timers.enable({ apis: ['setInterval'] })
  const pass = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000
      mock.timers.tick(1000)
    }
  }
  let stopped = 0
  const frames = watchFrames(() => {
    stopped++
    frames.stop()
  })
  frames.start()
  frames.pause()
  pass(60)
  assert.equal(stopped, 0, 'nothing is expected while the card is away')
  frames.start()
  pass(5)
  assert.equal(stopped, 0, 'and it gets its full time again afterwards')
  pass(10)
  assert.equal(stopped, 1, 'after which a stopped world is noticed, once')
  mock.timers.reset()
  mock.restoreAll()
})
