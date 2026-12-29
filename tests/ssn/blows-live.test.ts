/** A kick on its way through a real server, which knows nothing about kicks. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createBlows } from '../../lib/ssn-world/blows'
import { ACT } from '../../lib/ssn-world/people-acts'
import { startServer } from '../../scripts/ssn/live-server'
import { until } from './visitor'
import { actAsBrowser, openWorld } from './world'

test('a kick given on one page lands on the other', async () => {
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
    const shoves: number[][] = []
    // Both look along -z; the first stands a metre behind the second.
    a.player.position.set(700, 0, 101)
    b.player.position.set(700, 0, 100)
    const said: string[] = []
    b.bus.on('say', ({ text }) => void said.push(text))
    Object.assign(b.player, { shove: (x: number, z: number) => shoves.push([x, z]) })
    const [first, second] = [a, b].map(({ stage, live, player }) => {
      stage.tags = []
      player.enabled = true
      return createBlows(stage, { social: () => live.social })
    })
    const timer = setInterval(() => {
      first.update(1 / 60)
      second.update(1 / 60)
    }, 1000 / 60)
    try {
      await until(() => first.near)
      await until(() => b.stage.remotes.size === 1)
      first.hit('kick')
      await until(() => shoves.length)
      assert.ok(shoves[0][1] < -5 && Math.abs(shoves[0][0]) < 0.5, `${shoves[0]}`)
      assert.equal(b.stage.stunts?.get(0)?.act, ACT.ouch)
      assert.match(said[0], / kicked you$/)
      await until(() => [...a.stage.remotes.values()][0].emote === 2)
    } finally {
      clearInterval(timer)
    }
  } finally {
    for (const world of worlds) world.stop()
    page.restore()
    server.stop()
  }
})
