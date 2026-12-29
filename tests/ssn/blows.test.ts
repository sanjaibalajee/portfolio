/** Punching and kicking a friend: two pages that only share a shelf. */
import { canvas } from '../ssn-traffic/fake-page'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Vector3 } from 'three'
import type { Person, Social } from '../../lib/ssn-live/social'
import { BLOW_SHELF, createBlows, type Blow } from '../../lib/ssn-world/blows'
import { ACT, swingOf } from '../../lib/ssn-world/people-acts'
import { createBus, type Remote, type Stage } from '../../lib/ssn-world/stage'
import { Walker } from '../../lib/ssn-world/walker'

const ground = { blocked: () => false, isSolid: () => false, isWild: () => true, heightAt: () => 0 }
type Hear = (key: number, bytes: Uint8Array, from: number) => void
type Page = {
  id: number; person: { name: string; closed: boolean }; walker: Walker; stage: Stage; blows: ReturnType<typeof createBlows>
  said: string[]; hits: Blow[]; muted: Set<number>; state: { busy: boolean }; others: Page[]; hear: Hear; learn: () => void
}

function open(id: number, name: string, x: number, wall: (x: number, z: number) => boolean = () => false): Page {
  const bus = createBus()
  const walker = new Walker(canvas, { ...ground, blocked: wall }, bus)
  walker.enabled = true
  walker.view = 'third'
  walker.position.set(x, 0, 0)
  const said: string[] = []
  const hits: Blow[] = []
  bus.on('say', ({ text }) => void said.push(text))
  bus.on('hit', ({ kind }) => void hits.push(kind))
  const stage = { time: 10, player: walker, bus, remotes: new Map<number, Remote>(), tags: [] } as unknown as Stage
  const person = { id, name, closed: false, ref: id }
  const muted = new Set<number>()
  const state = { busy: false }
  let heard: Hear = () => {}
  let changed = () => {}
  const others: Page[] = []
  const social = {
    together: true,
    people: () => [{ ...person, me: true }, ...others.map(other => ({ ...other.person, me: false }))] as unknown as Person[],
    isMuted: (ref: number) => muted.has(ref),
    onPeople: (listener: () => void) => {
      changed = listener
      return () => {}
    },
    onShelf: (listener: Hear) => {
      heard = listener
      return () => {}
    },
    setShelf: (key: number, bytes: Uint8Array) => {
      for (const other of others) other.hear(key, bytes, id)
      return 'sent'
    },
  } as unknown as Social
  const blows = createBlows(stage, { social: () => social, busy: () => state.busy })
  return { id, person, walker, stage, blows, said, hits, muted, state, others, hear: (key, bytes, from) => heard(key, bytes, from), learn: () => changed() }
}
/** The first looks along +x at the second, who stands 1.2 m away. */
function pair(wall?: (x: number, z: number) => boolean) {
  const [a, b] = [open(3, 'one', 0), open(7, 'two', 1.2, wall)]
  a.others.push(b)
  b.others.push(a)
  a.walker.yaw = -Math.PI / 2
  b.walker.yaw = Math.PI / 2
  const step = (seconds: number) => {
    for (let left = seconds; left > 1e-6; left -= 1 / 60) for (const [page, other] of [[a, b], [b, a]]) {
      page.stage.time += 1 / 60
      page.stage.tags.length = 0
      const { position, yaw, speed, riding, emote, emoteAt } = other.walker
      page.stage.remotes.set(other.id, { id: other.id, name: other.person.name, look: 0, position: new Vector3().copy(position), yaw, speed, riding, emote, emoteAt })
      page.walker.update(1 / 60)
      page.blows.update(1 / 60)
    }
  }
  step(0.1)
  return { a, b, step }
}

test('a punch reaches whoever is in front, on both pages, and knocks them back a step', () => {
  const { a, b, step } = pair()
  assert.equal(a.blows.near?.name, 'two')
  a.blows.hit('punch')
  step(0.05)
  assert.equal(a.stage.stunts?.get(0)?.act, ACT.punch)
  assert.equal(b.stage.stunts?.get(3)?.act, ACT.punch)
  assert.equal(b.walker.position.x, 1.2, 'not before it lands')
  step(0.15)
  assert.equal(b.stage.stunts?.get(0)?.act, ACT.ouch)
  assert.equal(a.stage.stunts?.get(7)?.act, ACT.ouch)
  assert.ok(a.stage.tags.some(({ text }) => text === 'pow'))
  step(1.5)
  const flown = b.walker.position.x - 1.2
  assert.ok(flown > 0.6 && flown < 1.6, `${flown.toFixed(2)} m`)
  assert.equal(b.walker.emote, -1, 'still on their feet')
  assert.deepEqual([a.said, b.said, a.hits, b.hits], [['you punched two'], ['one punched you'], ['punch'], ['punch']])
  assert.equal(a.stage.stunts?.size, 0)
})

test('a kick puts them on the ground, and they get up by themselves', () => {
  const { a, b, step } = pair()
  a.blows.hit('kick')
  step(0.8)
  assert.equal(b.walker.emote, 2)
  assert.ok(b.walker.position.x > 2, `${b.walker.position.x}`)
  step(1.6)
  assert.equal(b.walker.emote, -1)
})

test('somebody on the ground can simply walk off', () => {
  const { a, b, step } = pair()
  a.blows.hit('kick')
  step(0.8)
  b.walker.stick.y = 1
  step(0.4)
  assert.equal(b.walker.emote, -1)
  assert.ok(b.walker.speed > 1)
})

test('nobody is knocked through a wall, or again and again', () => {
  const walled = pair(x => x > 2)
  walled.a.blows.hit('kick')
  walled.step(1)
  assert.ok(walled.b.walker.position.x < 2)

  const { a, b, step } = pair()
  a.blows.hit('punch')
  step(0.9)
  const { x } = b.walker.position
  a.walker.position.x = x - 1.2
  step(0.02)
  a.blows.hit('punch')
  step(0.5)
  assert.ok(b.walker.position.x - x < 0.1, 'the second only looks like one')
})

test('some people are left alone: muted, seated, in a game, away or closed', () => {
  const spared: ((victim: Page, other: Page) => void)[] = [
    (b, a) => void b.muted.add(a.id),
    b => void (b.state.busy = true),
    b => void (b.walker.seated = true),
    b => void (b.walker.enabled = false),
  ]
  for (const spare of spared) {
    const { a, b, step } = pair()
    spare(b, a)
    a.blows.hit('kick')
    step(1)
    assert.ok(Math.abs(b.walker.position.x - 1.2) < 0.01)
    assert.equal(b.walker.emote, -1)
    assert.deepEqual(b.said, [])
  }
  const { a, b, step } = pair()
  b.person.closed = true
  for (const page of [a, b]) page.learn()
  step(0.02)
  assert.equal(a.blows.near, null)
  b.hear(BLOW_SHELF, new Uint8Array([1, 1, 0, 7, 1]), 3)
  step(1)
  assert.equal(b.walker.position.x, 1.2, 'even by a page that does not ask')
})

test('a note from far away, an old one or a broken one does nothing', () => {
  const { a, b, step } = pair()
  const note = new Uint8Array([1, 1, 0, 7, 1])
  b.hear(BLOW_SHELF, note, 0)
  b.hear(BLOW_SHELF, note.slice(0, 3), 3)
  b.hear(BLOW_SHELF, new Uint8Array([1, 9, 0, 7, 1]), 3)
  b.hear(BLOW_SHELF + 1, note, 3)
  a.walker.position.x = -9
  step(0.02)
  b.hear(BLOW_SHELF, note, 3)
  step(1)
  assert.equal(b.walker.position.x, 1.2)
  assert.deepEqual(b.said, [])
})

test('with nobody there it is a swing at the air, and not faster than an arm can go', () => {
  const { a, b, step } = pair()
  b.walker.position.x = 30
  step(0.02)
  a.blows.hit('punch')
  const first = a.stage.stunts?.get(0)?.at
  step(0.2)
  a.blows.hit('punch')
  assert.equal(a.stage.stunts?.get(0)?.at, first)
  assert.deepEqual(a.said, [])
  assert.equal(swingOf({ act: 1, at: 0, lasts: 1 }, 0.4), 1)
  assert.equal(swingOf({ act: 1, at: 0, lasts: 1 }, 1.1), 0)
})
