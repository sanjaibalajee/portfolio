/** A lift in a buggy through a real server, which knows nothing about back seats. */
import { canvas } from '../ssn-traffic/fake-page'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PerspectiveCamera } from 'three'
import { createBackseat } from '../../lib/ssn-world/backseat'
import type { Prompt } from '../../lib/ssn-world/stage'
import { Walker } from '../../lib/ssn-world/walker'
import { startServer } from '../../scripts/ssn/live-server'
import { until } from './visitor'
import { actAsBrowser, openWorld } from './world'

test('a rider stays on their seat while the buggy crosses the campus', async () => {
  const server = startServer({ port: 0, host: '127.0.0.1' })
  const base = `http://127.0.0.1:${await server.ready}`
  const page = actAsBrowser()
  const worlds = [openWorld(base)]
  try {
    const [a] = worlds
    await until(() => a.live.status === 'on')
    const b = openWorld(`${base}?campus=${a.live.campus}`)
    worlds.push(b)
    await until(() => b.live.status === 'on')
    a.player.position.set(700, 0, 100)
    Object.assign(a.player, { riding: 'buggy' })
    // The rider needs legs that can sit down.
    const legs = new Walker(canvas, b.stage.ground, b.bus)
    b.player.position.set(701.4, 0, 101)
    b.player.enabled = legs.enabled = true
    a.player.enabled = true
    legs.position.copy(b.player.position)
    const offers: Prompt[] = []
    const [first, second] = [a, b].map(({ stage, live }) => {
      Object.assign(stage, { tags: [], offer: (prompt: Prompt) => void (stage === b.stage && offers.push(prompt)) })
      return createBackseat(stage === b.stage ? Object.assign(stage, { player: legs, camera: new PerspectiveCamera() }) : stage, { social: () => live.social })
    })
    let going = false
    const timer = setInterval(() => {
      if (going) a.player.position.z -= 10 / 60
      a.player.speed = going ? 10 : 0
      offers.length = 0
      first.update(1 / 60)
      second.update(1 / 60)
      b.player.position.copy(legs.position)
    }, 1000 / 60)
    try {
      await until(() => offers.some(({ text }) => text.startsWith('hop in')))
      offers.find(({ text }) => text.startsWith('hop in'))!.run()
      await until(() => a.stage.passengers?.size === 1)
      going = true
      await until(() => a.player.position.z < 85)
      // As on every frame of the page: seats come after whatever the line says.
      first.update(1 / 60)
      second.update(1 / 60)
      const [rider] = a.stage.remotes.values()
      assert.ok(second.riding)
      assert.ok(Math.abs(rider.position.distanceTo(a.player.position) - 1.1) < 0.2, `${rider.position.distanceTo(a.player.position)} m behind the driver`)
      const [driver] = b.stage.remotes.values()
      assert.ok(Math.abs(legs.position.distanceTo(driver.position) - 1.1) < 0.5)
    } finally {
      clearInterval(timer)
    }
  } finally {
    for (const world of worlds) world.stop()
    page.restore()
    server.stop()
  }
})
