import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Wayfinder } from '../../lib/ssn-world/wayfinding'

type Solid = (x: number, z: number) => boolean
/** Feet have a width, and a trunk is something the quick question about walls doesn't mention. */
function land(solid: Solid, trunk: Solid = () => false) {
  const blocked: Solid = (x, z) => solid(x + 0.38, z) || solid(x - 0.38, z) || solid(x, z + 0.38) || solid(x, z - 0.38) || trunk(x, z)
  const ways = new Wayfinder({ blocked, isSolid: solid, isWild: () => false })
  ways.survey(1e9)
  /** A shoulder may brush a corner. */
  const through: Solid = (x, z) => solid(x + 0.3, z) || solid(x - 0.3, z) || solid(x, z + 0.3) || solid(x, z - 0.3) || trunk(x, z)
  const clear = (ax: number, az: number, bx: number, bz: number) => {
    for (let t = 0; t <= 1; t += 0.02) if (through(ax + (bx - ax) * t, az + (bz - az) * t)) return false
    return true
  }
  /** Follows the path to the end, a stretch at a time, and gives back its length. Fails if it goes through anything. */
  const follow = (x: number, z: number) => {
    const line = new Float32Array(16)
    let far = 0
    for (let go = 0; go < 200; go++) {
      const points = ways.trace(x, z, line)
      assert.ok(points > 0)
      const last = Math.min(points - 1, 3)
      for (let i = 1; i <= last; i++) {
        const [ax, az, bx, bz] = line.subarray(i * 2 - 2, i * 2 + 2)
        assert.ok(clear(ax, az, bx, bz), `through something between ${ax.toFixed(1)},${az.toFixed(1)} and ${bx.toFixed(1)},${bz.toFixed(1)}`)
        far += Math.hypot(bx - ax, bz - az)
      }
      if (points <= 4) return far
      ;[x, z] = [line[last * 2], line[last * 2 + 1]]
    }
    assert.fail('never got there')
  }
  return { ways, follow }
}

// The middles of the cells are at 1.25, 3.75 and so on, so a wall here stands between two rows of them.
const hedge = (gate: Solid): Solid => (x, z) => z > 2.2 && z < 2.8 && Math.abs(x) < 60 && !gate(x, z)

test('a wall thinner than a cell is still a wall', () => {
  const { ways, follow } = land(hedge(() => false))
  ways.aim([0, 12])
  assert.ok(ways.distance(0, -8) > 110, `${ways.distance(0, -8).toFixed(0)} m`)
  assert.ok(follow(0, -8) > 100)
})

test('a gate that does not line up with the cells is still a gate, wherever it is', () => {
  for (let x = 10; x < 15; x += 0.25) {
    const { ways, follow } = land(hedge(at => Math.abs(at - x) < 0.9))
    ways.aim([0, 12])
    assert.ok(ways.distance(0, -8) < 50, `gate at ${x}: ${ways.distance(0, -8).toFixed(0)} m`)
    follow(0, -8)
  }
})

test('nothing gets into a yard with a thin fence all round', () => {
  const { ways } = land((x, z) => {
    const out = Math.max(Math.abs(x - 101), Math.abs(z - 101))
    return out > 12 && out < 12.7
  })
  ways.aim([101, 101])
  assert.equal(ways.distance(0, 0), Infinity)
})

test('standing against a wall counts as being on your own side of it', () => {
  const { ways } = land(hedge(() => false))
  ways.aim([0, 12])
  assert.ok(ways.distance(0, 3.3) < 15)
  assert.ok(ways.distance(0, 1.7) > 90)
})

test('goes round a tree that stands right on the path', () => {
  const tree: Solid = (x, z) => Math.hypot(x - 10, z - 1.25) < 0.6
  const { ways, follow } = land(() => false, tree)
  ways.aim([30, 1.25])
  assert.ok(follow(-20, 1.25) < 55)
})
