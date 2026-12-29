/** Who stops at the confession board on a working morning: nobody, until there is something to read. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, test } from 'node:test'
import { CONFESS } from '../../lib/ssn-world/fun-place'
import { createCrowd } from '../../lib/ssn-world/people-crowd'
import { confessed } from '../../lib/ssn-world/people-rhythm'
import { STONE_SEATS } from '../../lib/ssn-world/seats'
import type { Campus } from '../../lib/ssn-world/types'

const campus = JSON.parse(readFileSync(new URL('../../public/ssn/campus.json', import.meta.url), 'utf8')) as Campus
const [px, pz] = [CONFESS.x + Math.sin(CONFESS.yaw) * 2, CONFESS.z + Math.cos(CONFESS.yaw) * 2]
after(() => void (confessed.slips = 0))

const crowd = createCrowd({ campus, solid: () => false, blocked: () => false, height: () => 0, tier: 'low' }, STONE_SEATS)
let time = 0
const wait = (seconds: number) => {
  // Looking the other way, as nobody comes or goes while they are watched.
  for (const until = time + seconds; time < until; time += 0.1) crowd.step(0.1, { time, hour: 10.2, rain: 0, px, pz, playerOn: true, ex: px, ez: pz + 40, hazards: [], kind: 'working', gesture: 0 })
  return crowd.turns().some(({ turn, x, z }) => turn === 'board' && x === CONFESS.x && z === CONFESS.z)
}

test('nobody stands reading a bare board, and they leave one that has been cleared', () => {
  confessed.slips = 40
  assert.ok(wait(20), 'with plenty up they do')
  confessed.slips = 0
  assert.ok(!wait(20))
  confessed.slips = 2
  assert.ok(!wait(20), 'three people over two slips is a queue')
})
