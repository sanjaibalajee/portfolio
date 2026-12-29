import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { directory } from '../../lib/ssn-world/directory'
import { GRACE, PASS, roomsOf, Semester, SEMESTERS } from '../../lib/ssn-world/semester'
import type { Campus } from '../../lib/ssn-world/types'

const campus = JSON.parse(readFileSync(new URL('../../public/ssn/campus.json', import.meta.url), 'utf8')) as Campus
const spots = directory(campus)
const rooms = roomsOf(spots)

/** Plays a semester. `arrives` says how many seconds into each class the player gets there, or null for never. */
function play(arrives: (index: number, limit: number) => number | null, metres = 300) {
  const said: string[] = []
  const run = new Semester(0, rooms, { say: text => void said.push(text), ring() {}, aim: () => metres }, () => 0)
  let clock = 0
  for (let i = 0; i < 40_000 && !run.result; i++) {
    clock = run.phase === 'go' || run.phase === 'late' ? clock + 0.05 : 0
    const due = arrives(run.index, run.limit)
    run.tick(0.05, due !== null && clock >= due ? 0 : 100)
  }
  assert.ok(run.result, 'the semester ends')
  return { result: run.result, said }
}

test('being early every time is full attendance', () => {
  const { result } = play(() => 5)
  assert.equal(result.attendance, 100)
  assert.deepEqual(result.marks, Array(5).fill('present'))
  assert.ok(result.score)
})

test('never turning up is detention, and not a score', () => {
  const { result, said } = play(() => null)
  assert.equal(result.attendance, PASS - 8 * 5)
  assert.equal(result.score, null)
  assert.ok(said.some(line => line.startsWith('short of attendance')))
})

test('a late arrival inside the grace time is marked late', () => {
  const { result } = play((_, limit) => limit + GRACE / 2)
  assert.equal(result.marks[0], 'late')
})

test('an od slip, earned above 90, covers one miss', () => {
  const { result } = play(index => (index < 3 ? 2 : null))
  assert.deepEqual(result.marks, ['present', 'present', 'present', 'od', 'absent'])
})

test('jumping there is a proxy', () => {
  const run = new Semester(0, rooms, { say() {}, ring() {}, aim: () => 300 })
  run.tick(4, 100)
  run.jumped()
  assert.deepEqual(run.marks, ['absent'])
})

test('the limit always leaves room to make it on foot', () => {
  for (const metres of [30, 150, 300, 700, 1200]) {
    const run = new Semester(0, rooms, { say() {}, ring() {}, aim: () => metres })
    assert.ok(run.limit > metres / 8, `${metres} m in ${run.limit} s`)
  }
})

test('every class is somewhere real, with a way in', () => {
  for (const lesson of SEMESTERS.flat()) assert.ok(rooms[lesson[1]].at.every(Number.isFinite), lesson[1])
  assert.equal(new Set(spots.map(({ id }) => id)).size, spots.length, 'ids are unique')
})
