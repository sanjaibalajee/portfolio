import assert from 'node:assert/strict'
import test from 'node:test'
import { CONFESS, LOST } from '../../lib/ssn-world/fun-place'
import { FANS, TERRACE } from '../../lib/ssn-world/landmark-terrace'
import { BANNERS, placeOf } from '../../lib/ssn-world/maker-banners'
import { TOWER } from '../../lib/ssn-world/places'

const fromTower = (x: number, z: number) => Math.hypot(x - TOWER[0], z - TOWER[1])
const apart = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))

test('one banner names who made the campus and the other asks for help, and both lead somewhere real', () => {
  assert.deepEqual(BANNERS.map(banner => banner.big), ['sanjai balajee', 'help build it'])
  for (const { href } of BANNERS) assert.match(href, /^https:\/\/github\.com\/sanjaibalajee/)
})

test('the poles stand in the planters, and each banner is answered from open ground in front of it', () => {
  for (const banner of BANNERS) {
    const { x, z, yaw, foot } = placeOf(banner)
    assert.ok(FANS.some(fan => apart(fan, Math.atan2(z - TOWER[1], x - TOWER[0])) < 0.01))
    const turn = Math.atan2(foot[1] - TOWER[1], foot[0] - TOWER[0])
    assert.ok(FANS.every(fan => apart(fan, turn) > 0.2), 'not in among the hedges')
    assert.ok(fromTower(...foot) < TERRACE.ring, 'before the road')
    assert.ok(Math.sin(yaw) * (foot[0] - x) + Math.cos(yaw) * (foot[1] - z) > 5, 'on the side with the words')
    // 3.4 m is as far as a banner answers, and 2.7 m the confession board.
    for (const other of [CONFESS, LOST]) assert.ok(Math.hypot(foot[0] - other.x, foot[1] - other.z) > 6.1)
  }
})
