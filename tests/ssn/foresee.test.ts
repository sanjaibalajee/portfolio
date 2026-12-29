/** Two real clients through a real server: how far from where they are does each see the other in a race? */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { further, spotAt } from '../../lib/ssn-world/games-prix'
import { startServer } from '../../scripts/ssn/live-server'
import { until } from './visitor'
import { actAsBrowser, openWorld } from './world'

test('a rider at full speed is shown close to where they really are', async () => {
  const server = startServer({ port: 0, host: '127.0.0.1' })
  const base = `http://127.0.0.1:${await server.ready}`
  const page = actAsBrowser()
  const [a, b] = [openWorld(base), openWorld(base)]
  try {
    for (const { player } of [a, b]) player.enabled = true
    const began = performance.now()
    const at = () => 640 + ((performance.now() - began) / 1000) * 13
    const ride = setInterval(() => {
      const { x, z, yaw } = spotAt(at())
      b.player.position.set(x, 0, z)
      Object.assign(b.player, { yaw, speed: 13, riding: 'scooter' })
    }, 1000 / 120)
    try {
      const other = await until(() => [...a.stage.remotes.values()].find(({ riding }) => riding === 'scooter'), 8000)
      const off = async () => {
        await new Promise(resolve => setTimeout(resolve, 900))
        let [sum, count] = [0, 0]
        for (let i = 0; i < 60; i++) {
          await new Promise(resolve => setTimeout(resolve, 20))
          const { x, z } = spotAt(at())
          sum += Math.hypot(other.position.x - x, other.position.z - z)
          count++
        }
        return sum / count
      }
      const before = await off()
      a.stage.foresee = (remote, old) => {
        const there = further({ x: remote.position.x, z: remote.position.z, yaw: remote.yaw, speed: remote.speed }, old)
        remote.position.set(there.x, 0, there.z)
      }
      const after = await off()
      if (process.env.SHOW) console.log('DBG', before.toFixed(2), after.toFixed(2))
      assert.ok(before > 2.5 && after < 1.2, `${before.toFixed(1)} m out as it comes, ${after.toFixed(1)} m as shown`)
    } finally {
      clearInterval(ride)
    }
  } finally {
    a.stop()
    b.stop()
    page.restore()
    server.stop()
  }
})
