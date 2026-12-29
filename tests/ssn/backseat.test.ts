/** Riding along in a friend's buggy: several pages that only share a shelf. */
import { canvas } from '../ssn-traffic/fake-page'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PerspectiveCamera, Vector3 } from 'three'
import type { Person, Social } from '../../lib/ssn-live/social'
import { BACKSEAT_SHELF, createBackseat } from '../../lib/ssn-world/backseat'
import { createBus, type Prompt, type Remote, type Stage } from '../../lib/ssn-world/stage'
import { Walker } from '../../lib/ssn-world/walker'

const ground = { blocked: () => false, isSolid: () => false, isWild: () => true, heightAt: () => 0 }
type Hear = (key: number, bytes: Uint8Array, from: number) => void

/** Pages on one campus. Notes wait in `post` until the next step, as they would on their way through a server. */
function campus() {
  const pages: ReturnType<typeof open>[] = []
  const post: (() => void)[] = []
  const open = (id: number, x: number, z: number, closed = false) => {
    const bus = createBus()
    const walker = new Walker(canvas, ground, bus)
    walker.enabled = true
    walker.view = 'third'
    walker.position.set(x, 0, z)
    const said: string[] = []
    bus.on('say', ({ text }) => void said.push(text))
    const offers: Prompt[] = []
    const stage = { time: 10, player: walker, camera: new PerspectiveCamera(), bus, remotes: new Map<number, Remote>(), tags: [], offer: (prompt: Prompt) => void offers.push(prompt) } as unknown as Stage
    let heard: Hear = () => {}
    const social = {
      together: true, isMuted: () => false,
      people: () => pages.map(page => ({ id: page.id, ref: page.id * 10, name: `n${page.id}`, closed: page.closed, me: page.id === id })) as unknown as Person[],
      onPeople: () => () => {},
      onShelf: (listener: Hear) => {
        heard = listener
        return () => {}
      },
      setShelf(key: number, bytes: Uint8Array) {
        assert.equal(key, BACKSEAT_SHELF)
        for (const page of pages) if (page.id !== id) post.push(() => page.hear(key, bytes, id))
        return 'sent'
      },
    } as unknown as Social
    const seats = createBackseat(stage, { social: () => social })
    return { id, closed, walker, stage, seats, said, offers, here: true, hear: (...note: Parameters<Hear>) => heard(...note) }
  }
  const join = (id: number, x: number, z: number, closed = false) => {
    const page = open(id, x, z, closed)
    pages.push(page)
    return page
  }
  const step = (seconds: number) => {
    for (let left = seconds; left > 1e-6; left -= 1 / 30) {
      post.splice(0).forEach(deliver => deliver())
      for (const page of pages) {
        page.stage.time += 1 / 30
        page.offers.length = 0
        page.stage.remotes.clear()
        for (const other of pages) if (other !== page && other.here) {
          const { position, yaw, speed, riding, emote, emoteAt } = other.walker
          page.stage.remotes.set(other.id, { id: other.id, name: `n${other.id}`, look: 0, position: new Vector3().copy(position), yaw, speed, riding, emote, emoteAt })
        }
        page.walker.update(1 / 30)
        page.seats.update(1 / 30)
      }
    }
  }
  return { join, step }
}
type Page = ReturnType<ReturnType<typeof campus>['join']>
const hopIn = (page: Page) => {
  const offer = page.offers.find(({ text }) => text.startsWith('hop in'))
  assert.ok(offer, `nothing on offer for ${page.id}`)
  offer.run()
}
const away = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)

test('four people fit behind the driver, everybody sees them on their seats, and a fifth is not asked', () => {
  const { join, step } = campus()
  const driver = join(1, 0, 0)
  driver.walker.board('buggy', 0, 0, 0)
  const riders = [2, 3, 4, 5].map((id, i) => join(id, i % 2 ? 1.4 : -1.4, 1 + i * 0.3))
  const last = join(6, 1.5, 0.5)
  step(0.1)
  for (const rider of riders) {
    hopIn(rider)
    step(0.1)
  }
  assert.ok(riders.every(({ seats, walker }) => seats.riding && walker.carried))
  assert.equal(last.offers.length, 0, 'full')
  assert.deepEqual(driver.said, ['n2 hopped in', 'n3 hopped in', 'n4 hopped in', 'n5 hopped in'])
  driver.walker.stick.y = 1
  step(5)
  assert.ok(driver.walker.position.z < -15, `${driver.walker.position.z}`)
  for (const page of [driver, last, ...riders]) {
    const buggy = page === driver ? driver.walker.position : page.stage.remotes.get(1)!.position
    const spots = riders.map(({ id, walker }) => (page.id === id ? walker.position : page.stage.remotes.get(id)!.position))
    for (const [i, spot] of spots.entries()) {
      assert.ok(away(spot, buggy) < 2, `${page.id} sees ${riders[i].id} ${away(spot, buggy).toFixed(1)} m from the driver`)
      for (const other of spots.slice(i + 1)) assert.ok(away(spot, other) > 0.5, 'nobody on a lap')
    }
    assert.equal(page.stage.passengers?.size, 4)
  }
})

test('hopping off puts you on your feet beside the buggy, and frees the seat', () => {
  const { join, step } = campus()
  const [driver, rider] = [join(1, 0, 0), join(2, 1.4, 1)]
  driver.walker.board('buggy', 0, 0, 0)
  step(0.1)
  hopIn(rider)
  step(0.5)
  assert.equal(driver.stage.passengers?.size, 1)
  rider.offers.find(({ text }) => text === 'hop off the buggy')!.run()
  step(0.2)
  assert.ok(!rider.walker.carried && !rider.walker.seated && !rider.seats.riding)
  assert.ok(Math.abs(rider.walker.position.x) > 1.1 && away(rider.walker.position, driver.walker.position) < 3)
  assert.equal(driver.stage.passengers?.size, 0)
  rider.walker.stick.y = 1
  step(0.5)
  assert.ok(rider.walker.speed > 1)
})

test('when the driver parks or vanishes everybody is let off, but not for a hiccup on the line', () => {
  for (const how of ['parks', 'vanishes'] as const) {
    const { join, step } = campus()
    const [driver, rider] = [join(1, 0, 0), join(2, 1.4, 1)]
    driver.walker.board('buggy', 0, 0, 0)
    step(0.1)
    hopIn(rider)
    step(0.5)
    driver.here = false
    step(1)
    driver.here = true
    step(0.2)
    assert.ok(rider.seats.riding, 'still in it')
    if (how === 'parks') driver.walker.alight()
    else driver.here = false
    step(3)
    assert.ok(!rider.seats.riding && !rider.walker.carried)
    assert.match(rider.said.at(-1) ?? '', how === 'parks' ? /parked/ : /vanished/)
  }
})

test('two who take the same seat at once end up on two', () => {
  const { join, step } = campus()
  const [driver, a, b] = [join(1, 0, 0), join(2, 1.4, 1), join(3, 1.4, 1.1)]
  driver.walker.board('buggy', 0, 0, 0)
  step(0.1)
  hopIn(a)
  hopIn(b)
  step(0.3)
  assert.ok(a.seats.riding && b.seats.riding)
  const [first, second] = [2, 3].map(id => driver.stage.remotes.get(id)!.position)
  assert.ok(away(first, second) > 0.5)
  assert.ok(away(a.walker.position, first) < 0.2 && away(b.walker.position, second) < 0.2)
})

test('somebody who arrives later sees them seated too, and a rider who goes quiet is forgotten', () => {
  const { join, step } = campus()
  const [driver, rider] = [join(1, 0, 0), join(2, 1.4, 1)]
  driver.walker.board('buggy', 0, 0, 0)
  step(0.1)
  hopIn(rider)
  step(1)
  const late = join(3, 5, 5)
  step(3)
  assert.equal(late.stage.passengers?.size, 1)
  rider.here = false
  rider.seats.update = () => {}
  step(9)
  assert.equal(late.stage.passengers?.size, 0)
})

test('going somewhere else from the back seat leaves it, and an open panel does not', () => {
  const { join, step } = campus()
  const [driver, rider] = [join(1, 0, 0), join(2, 1.4, 1)]
  driver.walker.board('buggy', 0, 0, 0)
  step(0.1)
  hopIn(rider)
  driver.walker.stick.y = 1
  step(1)
  rider.walker.stop()
  step(2)
  assert.ok(rider.seats.riding && away(rider.walker.position, driver.walker.position) < 2.5)
  rider.walker.enabled = true
  step(0.1)
  rider.walker.stand([50, 50], [0, 0])
  step(0.2)
  assert.ok(!rider.seats.riding && Math.hypot(rider.walker.position.x - 50, rider.walker.position.z - 50) < 1)
  assert.equal(driver.stage.passengers?.size, 0)
})

test('nobody is offered the buggy of somebody who wants to be left alone, or one going by at speed', () => {
  const { join, step } = campus()
  const [driver, rider] = [join(1, 0, 0, true), join(2, 1.4, 1)]
  driver.walker.board('buggy', 0, 0, 0)
  step(0.1)
  assert.equal(rider.offers.length, 0)
  const other = campus()
  const [fast, by] = [other.join(1, 0, 30), other.join(2, 1.4, 0)]
  fast.walker.board('buggy', 0, 30, 0)
  fast.walker.stick.y = 1
  let offered = false
  for (let i = 0; i < 60; i++) {
    other.step(0.1)
    offered ||= by.offers.length > 0
  }
  assert.ok(fast.walker.position.z < 0)
  assert.equal(offered, false)
})
