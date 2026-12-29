import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { landing, partOf } from '../../app/ssn/arrive'
import { placeOf } from '../../app/ssn/read'
import type { World } from '../../lib/ssn-world'
import { standBack, type Spot } from '../../lib/ssn-world/directory'
import { CONFESS } from '../../lib/ssn-world/fun-place'
import { DEPART } from '../../lib/ssn-world/interior-library-plan'
import type { Point } from '../../lib/ssn-world/types'

/** As much of a campus as landing needs: people standing at some spots, and walls wherever `wall` says. */
const campusWith = (people: Point[], wall: (x: number, z: number) => boolean = () => false) => ({
  stage: { remotes: new Map() }, blocked: wall, walker: { obstacles: [] },
  people: { taken: (x: number, z: number) => people.some(([px, pz]) => Math.hypot(px - x, pz - z) < 0.9) },
}) as unknown as World
const board: Point = [CONFESS.x, CONFESS.z]
const [sin, cos] = [Math.sin(CONFESS.yaw), Math.cos(CONFESS.yaw)]
const before = (across: number, out: number): Point => [board[0] + across * cos + out * sin, board[1] - across * sin + out * cos]
const outOf = ([x, z]: Point) => (x - board[0]) * sin + (z - board[1]) * cos
const away = ([x, z]: Point) => Math.hypot(x - board[0], z - board[1])

test('with nobody there you stand where you were meant to', () => {
  assert.deepEqual(landing(campusWith([]), before(0, 2), board), before(0, 2))
})

test('with people reading the board you still land in front of it, near enough to read it too', () => {
  for (const people of [[before(-0.35, 1.25)], [before(-0.35, 1.25), before(0.55, 1.4)], [before(0, 2)]]) {
    const at = landing(campusWith(people), before(0, 2), board)
    assert.ok(outOf(at) > 0.8, `${outOf(at)} m in front`)
    assert.ok(away(at) < 2.7, `${away(at)} m off, and the prompt reaches 2.7`)
    assert.ok(people.every(([x, z]) => Math.hypot(at[0] - x, at[1] - z) >= 0.9))
  }
})

test('with no room at all in front it still finds somewhere', () => {
  const at = landing(campusWith([], (x, z) => away([x, z]) < 6), before(0, 2), board)
  assert.ok(away(at) >= 6 && away(at) < 14)
})

test('a building is looked at from where nothing stands in between', () => {
  const spot: Spot = { id: 'mess', label: 'mess', group: 'hostels and messes', middle: [0, -5], door: [0, 0], face: [0, 1] }
  assert.deepEqual(standBack(spot, () => false).at, [0, 15])
  const trunk = standBack(spot, (x, z) => Math.hypot(x, z - 9) < 0.5).at
  assert.ok(Math.abs(trunk[0]) === 3 && trunk[1] === 15, 'a tree is stepped round')
  assert.ok(standBack(spot, (_, z) => z > 11 && z < 13).at[1] < 11, 'a wall is stood in front of')
  assert.deepEqual(standBack(spot, (_, z) => z < 4).at, [0, 22], 'with no clear view from anywhere, far enough back to see what is in the way')
})

test('going to the library lands you outside its doors, near enough to go in', () => {
  const { at, look } = placeOf(campusWith([]), 'library')!
  assert.ok(Math.hypot(at[0] - DEPART.at[0], at[1] - DEPART.at[1]) < 2)
  assert.ok(look[1] < at[1], 'facing the building')
})

test('a place that is fetched after the campus says what it is waiting for', () => {
  assert.equal(partOf({ kind: 'spot', label: 'confession board', at: [0, 0], part: 'confess' }), 'confess')
  assert.equal(partOf({ kind: 'room', id: 'library', label: 'library' }), 'library')
  assert.equal(partOf({ kind: 'spot', label: 'here', at: [0, 0] }), undefined)
  assert.equal(partOf({ kind: 'place', id: 'library', label: 'central library' }), 'library')
  assert.equal(partOf({ kind: 'place', id: 'tower', label: 'clock tower' }), undefined)
})

test('the confession board in the list asks for its part', () => {
  const list = readFileSync(new URL('../../app/ssn/goto.tsx', import.meta.url), 'utf8')
  assert.match(list, /label: 'confession board'[^\n]*part: 'confess'/)
})
