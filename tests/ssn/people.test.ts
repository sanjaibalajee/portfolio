/** The crowd, run without a screen: nobody ends up inside a wall, nobody gets stuck, and nobody jumps about. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { packAvatar, randomAvatar, AVATAR_PARTS, type Avatar } from '../../lib/ssn-live/avatar'
import { bounds, inside, random } from '../../lib/ssn-world/geo'
import { TERRACE, terraceHeight } from '../../lib/ssn-world/landmark-terrace'
import { sample, walkways } from '../../lib/ssn-world/paths'
import { ACT, gait } from '../../lib/ssn-world/people-acts'
import { createCrowd, type Around, type CrowdSite } from '../../lib/ssn-world/people-crowd'
import { dayPlan, WANTS } from '../../lib/ssn-world/people-day'
import { FEATURE, featuresOf, GROUP, LOOK_WIDTH, lookFromAvatar, someone, writeLook } from '../../lib/ssn-world/people-looks'
import { everyLine, smallTalk } from '../../lib/ssn-world/people-talk'
import { TOWER } from '../../lib/ssn-world/places'
import { STONE_SEATS } from '../../lib/ssn-world/seats'
import type { Campus } from '../../lib/ssn-world/types'

const campus = JSON.parse(readFileSync(new URL('../../public/ssn/campus.json', import.meta.url), 'utf8')) as Campus
const walls = campus.buildings.map(building => ({ ring: building.outer, box: bounds(building.outer) }))
const solid = (x: number, z: number) => walls.some(({ ring, box }) => x >= box.x0 && x <= box.x1 && z >= box.z0 && z <= box.z1 && inside([x, z], ring))
const height = (x: number, z: number) => {
  const r = Math.hypot(x - TOWER[0], z - TOWER[1])
  return r < TERRACE.foot ? terraceHeight(r) : 0
}
const site = (tier: CrowdSite['tier']): CrowdSite => ({ campus, solid, blocked: solid, height, tier })
const around = (hour: number, time: number, at: [number, number] = [-1.5, -10.7], rain = 0): Around =>
  ({ time, hour, rain, px: at[0], pz: at[1], playerOn: true, ex: at[0], ez: at[1] + 4, hazards: [] })

test('the paths join up and the doors open onto them', () => {
  const ways = walkways(site('high'))
  assert.ok(ways.size > 400, `a network of ${ways.size} points`)
  assert.ok(ways.doors.length >= 30, `${ways.doors.length} doors`)
  const classes = ways.doors.filter(door => door.kind === 'class')
  const hostels = ways.doors.filter(door => door.kind === 'hostel')
  let joined = 0
  for (const from of hostels.slice(0, 6)) for (const to of classes.slice(0, 6)) {
    const passed = ways.path(from.node, to.node)
    if (!passed) continue
    joined++
    const route = ways.route(passed)
    const spot = { x: 0, z: 0, dx: 0, dz: 0, half: 0 }
    for (let s = 0; s <= route.length; s += 0.9) assert.ok(!solid(sample(route, s, spot).x, spot.z), `the way from ${from.name} to ${to.name} goes through a wall`)
  }
  assert.ok(joined > 20, `${joined} of 36 hostel to class walks exist`)
})

test('a morning hour: nobody in a wall, nobody stuck, nobody jumping about', () => {
  const crowd = createCrowd(site('high'), STONE_SEATS)
  const last = crowd.agents.map(() => ({ x: 0, z: 0, here: false, dressed: 0, at: 0 }))
  const dt = 0.05
  let [most, turned, strode] = [0, 0, 0]
  for (let tick = 0; tick < 72000; tick++) {
    const time = tick * dt
    // The player wanders in a wide circle, so that people come and go around them.
    const angle = time / 240
    crowd.step(dt, around(8 + time / 3600, time, [-20 + Math.cos(angle) * 90, 40 + Math.sin(angle) * 90]))
    for (const one of crowd.agents) {
      const was = last[one.id]
      if (one.here && was.here && was.dressed === one.dressed && !one.fixed) {
        const moved = Math.hypot(one.x - was.x, one.z - was.z)
        // People far from the camera are moved every few frames, so what counts is how fast they went since they last moved.
        if (moved > 0) assert.ok(moved <= 6 * (time - was.at) + 1e-6, `agent ${one.id} went ${moved.toFixed(2)} m in ${(time - was.at).toFixed(2)} s at ${time.toFixed(1)} s`)
        if (one.speed > 0.8 && moved > 0.03) {
          strode++
          const heading = Math.atan2(-(one.x - was.x), -(one.z - was.z))
          if (Math.abs(((heading - one.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 1.1) turned++
        }
      }
      if (one.x !== was.x || one.z !== was.z || one.here !== was.here || !one.here) was.at = time
      Object.assign(was, { x: one.x, z: one.z, here: one.here, dressed: one.dressed })
    }
    if (tick % 1200 !== 1199) continue
    const count = crowd.census()
    most = Math.max(most, count.out)
    assert.equal(count.walled, 0, `${count.walled} people inside a wall at ${Math.round(time)} s`)
    assert.equal(count.stuck, 0, `${count.stuck} people stuck at ${Math.round(time)} s`)
  }
  assert.ok(most >= 60, `at most ${most} people out in the morning rush`)
  assert.ok(turned / strode > 0.97, `only ${((turned / strode) * 100).toFixed(1)}% of strides face the way they go`)
})

test('the day has a shape', () => {
  assert.equal(dayPlan(3).busy, 0)
  assert.ok(dayPlan(8.2).busy > dayPlan(11.4).busy)
  assert.ok(dayPlan(18).pairs > dayPlan(11).pairs * 3)
  assert.ok(dayPlan(18, 1).pairs < 0.1)
  assert.ok(dayPlan(13).to.mess > dayPlan(13).to.class)
  for (let hour = 0; hour < 24; hour += 0.1) {
    const plan = dayPlan(hour)
    assert.ok(WANTS.some(want => plan.to[want] > 0) && WANTS.some(want => plan.from[want] > 0), `somewhere to go at ${hour.toFixed(1)}`)
  }
})

test('nights are quiet, and so is the rain', () => {
  const night = createCrowd(site('high'), STONE_SEATS)
  for (let tick = 0; tick < 3000; tick++) night.step(0.1, around(2, tick * 0.1))
  assert.ok(night.census().out <= 4, `${night.census().out} people out at two in the morning`)
  const dry = createCrowd(site('high'), STONE_SEATS)
  const wet = createCrowd(site('high'), STONE_SEATS)
  for (let tick = 0; tick < 6000; tick++) {
    dry.step(0.1, around(18, tick * 0.1))
    wet.step(0.1, around(18, tick * 0.1, undefined, 0.9))
  }
  const seated = (crowd: typeof dry) => crowd.agents.filter(one => one.here && one.posture !== 0).length
  assert.ok(seated(dry) >= 10, `${seated(dry)} sitting round the tower on a dry evening`)
  assert.ok(seated(wet) <= 2, `${seated(wet)} sitting in the rain`)
  assert.ok(wet.census().out < dry.census().out, 'fewer out in the rain')
})

test('a phone gets thirty-one people and no more', () => {
  const crowd = createCrowd(site('low'), STONE_SEATS)
  assert.equal(crowd.agents.length, 31)
  const leave = crowd.gather([81, -70], 2, 6, 'stand')
  for (let tick = 0; tick < 1200; tick++) crowd.step(0.1, around(17.5, tick * 0.1))
  assert.ok(crowd.census().out <= 31)
  assert.equal(crowd.census().walled, 0)
  leave()
})

test('feet cover the ground they stand on', () => {
  let before = 0
  for (let speed = 0.1; speed < 7; speed += 0.1) {
    const stride = gait(speed)
    assert.ok(stride >= before && stride <= 4.2, `stride ${stride} at ${speed}`)
    before = stride
  }
  assert.equal(gait(0), 0)
  // A stroll is about two steps a second.
  assert.ok(Math.abs(1.4 / gait(1.4) - 0.95) < 0.25)
})

test('small talk stays small', () => {
  for (const text of everyLine()) {
    assert.equal(text, text.toLowerCase())
    assert.ok(text.length <= 60 && !/[!\u{1F300}-\u{1FAFF}]/u.test(text), text)
  }
  const evening = new Set(Array.from({ length: 200 }, (_, i) => smallTalk('pair', 19.66, 0, i / 200)))
  assert.ok(evening.has('five more minutes'))
  for (let i = 0; i < 200; i++) assert.notEqual(smallTalk('pair', 15, 0, i / 200), 'five more minutes')
})

test('every avatar choice turns into something to draw', () => {
  const data = new Float32Array(LOOK_WIDTH * 4)
  const base = randomAvatar(random(3))
  for (const part of Object.keys(AVATAR_PARTS) as (keyof Avatar)[]) {
    for (let choice = 0; choice < AVATAR_PARTS[part].length; choice++) {
      const look = lookFromAvatar(packAvatar({ ...base, costume: 0, [part]: choice }))
      writeLook(data, 0, look)
      assert.ok(data.every(Number.isFinite), `${part} ${choice}`)
      for (const feature of featuresOf(look)) assert.ok(feature > 0 && feature < 75)
    }
  }
  const hairOf = (hair: number) => [...featuresOf(lookFromAvatar({ ...base, costume: 0, wear: 0, hairColour: 0, hair }))].filter(f => f < FEATURE.beard || f >= GROUP.capShort).join()
  const known = ['short', 'side part', 'messy', 'curly', 'buzz', 'bun', 'ponytail', 'long', 'plait', 'bob', 'afro', 'man bun', 'spikes', 'bald']
  const names: readonly string[] = AVATAR_PARTS.hair
  const drawn = known.filter(name => names.includes(name)).map(name => hairOf(names.indexOf(name)))
  assert.equal(new Set(drawn).size, drawn.length, 'every hairstyle is its own')
  // A style that is no longer drawn, or a code from an older list, comes out as ordinary short hair.
  names.forEach((name, hair) => assert.ok(known.includes(name) || hairOf(hair) === hairOf(0), name))
  assert.equal(hairOf(names.length + 3), hairOf(0))
  assert.ok(lookFromAvatar(-5).tall > 0)
  for (let k = 1; k < 60; k++) assert.ok(someone(k % 9 ? 'student' : 'staff', k).has.length > 2)
  assert.ok(ACT.kuthu > 0)
})
