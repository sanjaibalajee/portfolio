/** The animals, run without a screen: none ends up inside a wall, none bolts faster than it can run, and feet keep pace with the ground. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createBeasts, duty, KINDS, NATURE, strideOf, swingOf, type Home, type Near } from '../../lib/ssn-world/animals-ground'
import { bounds, inside } from '../../lib/ssn-world/geo'
import type { Campus } from '../../lib/ssn-world/types'

const campus = JSON.parse(readFileSync(new URL('../../public/ssn/campus.json', import.meta.url), 'utf8')) as Campus
const walls = campus.buildings.map(building => ({ ring: building.outer, box: bounds(building.outer) }))
const solid = (x: number, z: number) => walls.some(({ ring, box }) => x >= box.x0 && x <= box.x1 && z >= box.z0 && z <= box.z1 && inside([x, z], ring))
const HOMES: Home[] = KINDS.flatMap((kind, i): Home[] => [{ kind, x: -109 + i * 7, z: 134 }, { kind, x: 56 + i * 5, z: 168 - i * 3 }])
const near = (px: number, pz: number, extra: Partial<Near> = {}): Near => ({ px, pz, playerOn: true, riding: false, running: false, hour: 10, night: 0, rain: 0, still: false, ...extra })

test('ten minutes with somebody walking through them', () => {
  const world = createBeasts({ solid, blocked: solid }, HOMES)
  const before = world.beasts.map(one => [one.x, one.z])
  let moved = 0
  for (let step = 0; step < 12000; step++) {
    const t = step * 0.05
    world.step(0.05, near(-100 + Math.sin(t * 0.05) * 90, 150 + Math.cos(t * 0.031) * 20, { running: step % 900 > 700 }))
    world.beasts.forEach((one, i) => {
      const far = Math.hypot(one.x - before[i][0], one.z - before[i][1])
      assert.ok(far <= NATURE[one.kind].run * 0.05 + 1e-6, `a ${one.kind} jumped ${far.toFixed(2)} m in one step`)
      assert.ok(!solid(one.x, one.z), `a ${one.kind} is inside a wall`)
      assert.ok([one.x, one.z, one.yaw, one.phase, one.swing, one.lie, one.sit].every(Number.isFinite), `a ${one.kind} has lost its place`)
      moved += far
      before[i] = [one.x, one.z]
    })
  }
  assert.ok(moved > 200, `they only went ${moved.toFixed(0)} m between them`)
  for (const one of world.beasts) assert.ok(Math.hypot(one.x - one.homeX, one.z - one.homeZ) < 80, `a ${one.kind} strayed from home`)
})

test('a petted dog follows, then goes home', () => {
  const world = createBeasts({ solid: () => false, blocked: () => false }, [{ kind: 'dog', x: 0, z: 0 }])
  const [dog] = world.beasts
  world.pet(dog)
  world.pet(dog)
  for (let step = 0; step < 200; step++) world.step(0.05, near(12 + step * 0.1, 0))
  assert.equal(dog.state, 'follow')
  assert.ok(dog.x > 15, 'it came along')
  assert.ok(dog.trot > 0.5, 'at a trot')
  for (let step = 0; step < 2400; step++) world.step(0.05, near(32, 0))
  assert.ok(Math.hypot(dog.x, dog.z) < 14, 'and went back where it lives')
})

test('shy animals keep their distance and nothing moves under reduced motion faster than a walk', () => {
  const world = createBeasts({ solid: () => false, blocked: () => false }, [{ kind: 'squirrel', x: 0, z: 0 }, { kind: 'peacock', x: 20, z: 0 }])
  const [squirrel, peacock] = world.beasts
  for (let step = 0; step < 100; step++) world.step(0.05, near(squirrel.x + 1, squirrel.z))
  assert.ok(Math.hypot(squirrel.x, squirrel.z) > 2, 'the squirrel ran off')
  for (let step = 0; step < 200; step++) {
    world.step(0.05, near(peacock.x + 1, peacock.z, { still: true }))
    assert.ok(peacock.speed <= NATURE.peacock.walk * 0.5 + 1e-6)
  }
})

test('feet cover the ground they stand on', () => {
  for (const kind of KINDS) {
    if (NATURE[kind].bounds) continue
    const speed = NATURE[kind].walk
    const planted = 2 * NATURE[kind].leg * Math.sin(swingOf(kind, speed, 0))
    assert.ok(Math.abs(planted - duty(0) * strideOf(kind, speed)) < 0.02, `a ${kind} slides at a walk`)
  }
})
