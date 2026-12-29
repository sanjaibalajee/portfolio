/** Arriving at the clock tower: somebody is there, at any hour, in view and out of the way. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { bounds, inside } from '../../lib/ssn-world/geo'
import { TERRACE, terraceHeight } from '../../lib/ssn-world/landmark-terrace'
import { createCrowd, type Around, type CrowdSite } from '../../lib/ssn-world/people-crowd'
import type { DayKind } from '../../lib/ssn-world/people-day'
import { TOWER } from '../../lib/ssn-world/places'
import { PLAZA } from '../../lib/ssn-world/plaza'
import { STONE_SEATS } from '../../lib/ssn-world/seats'
import type { Campus } from '../../lib/ssn-world/types'

const campus = JSON.parse(readFileSync(new URL('../../public/ssn/campus.json', import.meta.url), 'utf8')) as Campus
const walls = campus.buildings.map(building => ({ ring: building.outer, box: bounds(building.outer) }))
const solid = (x: number, z: number) => walls.some(({ ring, box }) => x >= box.x0 && x <= box.x1 && z >= box.z0 && z <= box.z1 && inside([x, z], ring))
const height = (x: number, z: number) => {
  const r = Math.hypot(x - TOWER[0], z - TOWER[1])
  return r < TERRACE.foot ? terraceHeight(r) : 0
}
const site: CrowdSite = { campus, solid, blocked: solid, height, tier: 'low' }
/** Half of what an upright phone shows across. */
const HALF = (19 * Math.PI) / 180

/** Lands on each spot in turn, from far away each time, and looks up at the clock. */
function arrivals(hour: number, kind: DayKind, rain = 0) {
  const crowd = createCrowd(site, STONE_SEATS)
  let time = 0
  const step = (px: number, pz: number, fx: number, fz: number) => {
    const around: Around = { time: (time += 0.1), hour, rain, px, pz, playerOn: true, ex: px, ez: pz, fx, fz, hazards: [], kind, gesture: 0 }
    crowd.step(0.1, around)
  }
  return PLAZA.map(([x, z]) => {
    step(400, 300, 1, 0)
    const away = Math.hypot(TOWER[0] - x, TOWER[1] - z)
    const [fx, fz] = [(TOWER[0] - x) / away, (TOWER[1] - z) / away]
    for (let i = 0; i < 8; i++) step(x, z, fx, fz)
    const pair = crowd.turns().find(({ turn }) => turn === 'steps' || turn === 'late')
    const out = crowd.agents.filter(one => one.here).map(one => ({ ahead: (one.x - x) * fx + (one.z - z) * fz, aside: Math.abs((one.x - x) * fz - (one.z - z) * fx), fixed: one.fixed, sat: !!pair && Math.hypot(one.x - pair.x, one.z - pair.z) < 0.5 }))
    return { seen: out.filter(({ ahead, aside }) => ahead > 2 && ahead < 30 && Math.atan2(aside, ahead) < HALF), out }
  })
}

test('whoever arrives on the plaza sees two or three people, by day and by night, on a phone held upright', () => {
  for (const kind of ['working', 'holiday', 'exam'] as const) {
    for (const hour of [3, 7, 11, 15, 18.5, 21, 23.5]) {
      const all = arrivals(hour, kind)
      assert.ok(all.every(({ seen }) => seen.length >= 1), `nobody at all at ${hour} on a ${kind} day`)
      assert.ok(all.filter(({ seen }) => seen.length >= 2).length > all.length * 0.9, `alone too often at ${hour} on a ${kind} day`)
    }
  }
})

test('those who sit there are neither on the way up nor on a spot somebody lands on', () => {
  for (const hour of [3, 11]) {
    for (const { out } of arrivals(hour, 'working')) {
      assert.equal(out.filter(({ sat }) => sat).length, 2, 'two of them sit side by side')
      for (const { ahead, aside, sat } of out) {
        if (sat) assert.ok(aside > 0.45, `${aside.toFixed(2)} m from the middle of the way`)
        assert.ok(Math.hypot(ahead, aside) > 1.7, 'on top of whoever has just arrived')
      }
    }
  }
})

test('a phone still has thirty-one people and no more, and nobody sits out in the rain', () => {
  const crowd = createCrowd(site, STONE_SEATS)
  assert.equal(crowd.agents.length, 31)
  assert.ok(arrivals(3, 'working', 0.9).every(({ out }) => out.every(({ fixed, ahead }) => !fixed || ahead > 30 || ahead < 0)))
})
