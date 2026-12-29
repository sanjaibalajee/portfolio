import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as THREE from 'three'
import type { Ground } from '../../lib/ssn-world/ground'
import { fountainGarden } from '../../lib/ssn-world/landmark-garden'
import type { Forest } from '../../lib/ssn-world/trees'
import type { Campus, Point } from '../../lib/ssn-world/types'

/** How far a spot is from the line between two others. */
function gap([x, z]: Point, [ax, az]: Point, [bx, bz]: Point) {
  const [dx, dz] = [bx - ax, bz - az]
  const along = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(x - ax - dx * along, z - az - dz * along)
}

test('nothing in the garden stands in the way from the fountain road, past admin, to snow cube', () => {
  const solid: ((at: Point) => number)[] = []
  const ground = new Proxy({
    blockLine: (line: Point[], width: number) => void line.slice(1).forEach((to, i) => solid.push(at => gap(at, line[i], to) - width / 2)),
    blockCircle: (x: number, z: number, radius: number) => void solid.push(at => Math.hypot(at[0] - x, at[1] - z) - radius),
  } as Partial<Ground>, { get: (known, key) => known[key as keyof Ground] ?? (() => 0) }) as Ground
  const forest = new Proxy({}, { get: () => () => 0 }) as Forest
  for (const step of fountainGarden(ground, forest, new THREE.Group())) void step
  assert.ok(solid.length > 8, 'the hedges and the planter are known')

  const campus = JSON.parse(readFileSync(new URL('../../public/ssn/campus.json', import.meta.url), 'utf8')) as Campus
  const path = campus.roads.find(({ line }) => line.some(([x, z]) => x === -131.4 && z === 106.6))!.line
  path.slice(1).forEach((to, i) => {
    for (let t = 0; t <= 1; t += 0.05) {
      const at: Point = [path[i][0] + (to[0] - path[i][0]) * t, path[i][1] + (to[1] - path[i][1]) * t]
      const room = Math.min(...solid.map(away => away(at)))
      assert.ok(room > 0.6, `${room.toFixed(2)} m to spare at ${at.map(Math.round)}`)
    }
  })
})
