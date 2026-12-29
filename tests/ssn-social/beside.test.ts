import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { cricketField, footballField, fromField } from '../../lib/ssn-world/fields'
import { distanceToSegment, inside, random } from '../../lib/ssn-world/geo'
import { onAny, onRoads, sees, spotBeside, spotOutside } from '../../lib/ssn-world/company-spot'
import { createTeller, howFar } from '../../lib/ssn-world/company-where'
import { ROOM, SEATS } from '../../lib/ssn-world/common-room-plan'
import type { Campus, Point } from '../../lib/ssn-world/types'

const campus = JSON.parse(readFileSync(new URL('../../public/ssn/campus.json', import.meta.url), 'utf8')) as Campus
const next = random(77)

/** The real buildings, with a few thousand trees and parked cars thrown about. */
const walls = campus.buildings.map(({ outer, holes = [] }) => {
  const xs = outer.map(([x]) => x)
  const zs = outer.map(([, z]) => z)
  return { outer, holes, x0: Math.min(...xs) - 1, x1: Math.max(...xs) + 1, z0: Math.min(...zs) - 1, z1: Math.max(...zs) + 1 }
})
const trees = Array.from({ length: 9000 }, () => ({ x: next() * 1700 - 850, z: next() * 800 - 350, r: 0.2 + next() * 0.5 }))
const cars = Array.from({ length: 1500 }, () => ({ x: next() * 1700 - 850, z: next() * 800 - 350 }))
const grid = new Map<string, { x: number; z: number; r: number }[]>()
const cell = (x: number, z: number) => `${Math.floor(x / 8)},${Math.floor(z / 8)}`
for (const thing of [...trees, ...cars.map(car => ({ ...car, r: 2.2 }))]) grid.set(cell(thing.x, thing.z), [...(grid.get(cell(thing.x, thing.z)) ?? []), thing])
const solid = (x: number, z: number) => walls.some(({ outer, holes, x0, x1, z0, z1 }) =>
  x > x0 && x < x1 && z > z0 && z < z1 && inside([x, z], outer) && !holes.some(hole => inside([x, z], hole)))
const blocked = (x: number, z: number, width: number) => {
  for (const [dx, dz] of [[width, 0], [-width, 0], [0, width], [0, -width]]) if (solid(x + dx, z + dz)) return true
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    if (grid.get(cell(x + i * 8, z + j * 8))?.some(thing => Math.hypot(thing.x - x, thing.z - z) < thing.r + width)) return true
  }
  return false
}
const pitchRings = [footballField(campus)!, cricketField(campus)!].map(field => field.ring.map(([x, z]): Point => fromField(field, x, z)))
const onPitch = onAny(pitchRings)
const highway = campus.roads.filter(({ kind }) => /primary|secondary|trunk/.test(kind))
const onHighway = onRoads(highway, 2)
const keepOff = (x: number, z: number) => onPitch(x, z) || onHighway(x, z)

test('thousands of friends all over the campus: never in a wall, a tree, a car, a pitch, or out of sight', () => {
  let [found, none] = [0, 0]
  for (let i = 0; i < 6000; i++) {
    const friend = { x: next() * 1700 - 850, z: next() * 800 - 350, yaw: next() * 7 }
    // Half of them hug a building, where it is tightest.
    if (i % 2) {
      const { outer } = walls[Math.floor(next() * walls.length)]
      const k = Math.floor(next() * outer.length)
      const [a, b] = [outer[k], outer[(k + 1) % outer.length]]
      const t = next()
      friend.x = a[0] + (b[0] - a[0]) * t + (next() - 0.5) * 3
      friend.z = a[1] + (b[1] - a[1]) * t + (next() - 0.5) * 3
    }
    if (blocked(friend.x, friend.z, 0.38)) continue
    const others = [{ x: friend.x, z: friend.z }, { x: friend.x + next() * 4 - 2, z: friend.z + next() * 4 - 2 }]
    const spot = spotBeside(friend, { blocked, keepOff, others })
    if (!spot) {
      none++
      const edge = spotOutside(friend, { blocked, keepOff, others })
      if (edge) assert.ok(!blocked(...edge, 0.38) && !keepOff(...edge))
      continue
    }
    found++
    const [x, z] = spot
    const away = Math.hypot(x - friend.x, z - friend.z)
    assert.ok(away >= 2 - 1e-9 && away <= 4 + 1e-9, `${away} m`)
    assert.ok(!blocked(x, z, 0.38), 'stands clear')
    assert.ok(!onPitch(x, z) && !onHighway(x, z))
    assert.ok(sees(blocked, spot, [friend.x, friend.z]))
    assert.ok(others.every(other => Math.hypot(other.x - x, other.z - z) >= 0.8))
    // No wall between them: a straight line never enters a building.
    for (let k = 1; k < 20; k++) assert.ok(!solid(friend.x + ((x - friend.x) * k) / 20, friend.z + ((z - friend.z) * k) / 20) || k < 4)
  }
  assert.ok(found > 3000, `${found} found, ${none} not`)
})

test('a friend in the middle of a match is watched from the edge', () => {
  const field = footballField(campus)!
  for (let i = 0; i < 60; i++) {
    const [x, z] = fromField(field, (next() - 0.5) * field.across * 1.8, (next() - 0.5) * field.along * 1.8)
    assert.equal(spotBeside({ x, z, yaw: 0 }, { blocked: () => false, keepOff }) !== null && onPitch(x, z), spotBeside({ x, z, yaw: 0 }, { blocked: () => false, keepOff }) !== null)
    const spot = spotOutside({ x, z }, { blocked: () => false, keepOff })
    assert.ok(spot && !onPitch(...spot))
    const ring = pitchRings[0]
    assert.ok(Math.min(...ring.map((p, k) => distanceToSegment(spot, p, ring[(k + 1) % ring.length]))) < 4, 'close to the line')
  }
})

test('someone walled in gets a clear no', () => {
  assert.equal(spotBeside({ x: 0, z: 0, yaw: 0 }, { blocked: (x, z, width) => Math.hypot(x, z) > 1.4 - width }), null)
})

test('indoors there is always room beside anyone, sitting or standing', () => {
  const spots = SEATS.map(({ x, z, yaw }) => ({ x, z, yaw }))
  while (spots.length < 800) {
    const spot = { x: -184 + next() * 14, z: 174.8 + next() * 7, yaw: next() * 7 }
    if (!ROOM.blocked(spot.x, spot.z, 0.38)) spots.push(spot)
  }
  for (const friend of spots) {
    const spot = spotBeside(friend, { blocked: ROOM.blocked, near: 1.1, far: 3.2, open: true })
    assert.ok(spot, `beside ${friend.x.toFixed(1)}, ${friend.z.toFixed(1)}`)
    assert.ok(!ROOM.blocked(...spot, 0.38))
  }
})

test('places are said the way people say them', () => {
  const tell = createTeller(campus, [{ label: 'rishabs', middle: [-178, 147], door: [-178, 147] }])
  assert.equal(tell({ x: -174, z: 146 }, 'campus'), 'rishabs')
  assert.match(tell({ x: -30, z: -10 }, 'campus'), /clock tower/)
  assert.equal(tell({ x: -64, z: 210 }, 'library'), 'in the library')
  assert.equal(tell({ x: 0, z: 0 }, 'my room'), 'in their own room')
  const { x, z } = footballField(campus)!
  assert.equal(tell({ x, z }, 'campus'), 'on the football ground')
  assert.equal(tell({ x: 900, z: -300 }, 'campus'), 'out on the highway')
  for (let i = 0; i < 2000; i++) assert.ok(tell({ x: next() * 1900 - 950, z: next() * 900 - 400 }, 'campus').length > 1)
  assert.deepEqual([2, 14.4, 312, 1234].map(howFar), ['right here', '14 m', '310 m', '1.2 km'])
})
