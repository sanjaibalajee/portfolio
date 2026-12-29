import assert from 'node:assert/strict'
import test from 'node:test'
import { createGreeting, visitable } from '../../app/ssn/greeting'
import type { World } from '../../lib/ssn-world'

type Somebody = { ref: number; muted: boolean; visit: string }
const near = (ref: number, rest: Partial<Somebody> = {}): Somebody => ({ ref, muted: false, visit: '', ...rest })
const campus = ({ friends = false, inside = null as string | null } = {}) => {
  const people: Somebody[] = []
  const social = { people: () => [], party: () => ({ private: friends }) }
  const world = { interior: { inside }, quests: {}, live: { social }, company: { bubbles: [], neighbours: () => [...people] } } as unknown as World
  return { people, world }
}
const landed = { walked: 0, busy: false }

test('only people who can be visited are offered', () => {
  const { people, world } = campus()
  people.push(near(1), near(2, { muted: true }), near(3, { visit: 'they would rather not be visited just now' }))
  assert.deepEqual(visitable(world).map(({ ref }) => ref), [1])
  assert.deepEqual(visitable({} as World), [], 'nobody, while that part is still on its way')
})

test('the question waits for somebody to turn up, and a moment longer for the rest', () => {
  const { people, world } = campus()
  const greet = createGreeting()
  assert.equal(greet(world, landed, 0), 'wait')
  assert.equal(greet(world, landed, 3000), 'wait')
  people.push(near(1))
  assert.equal(greet(world, landed, 3300), 'wait')
  assert.equal(greet(world, landed, 3600), 'wait')
  assert.equal(greet(world, landed, 4100), 'ask')
})

test('nobody is asked who has walked off, or once nobody has turned up for a while', () => {
  const { people, world } = campus()
  people.push(near(1))
  assert.equal(createGreeting()(world, { ...landed, walked: 13 }, 0), 'never')
  people.length = 0
  const greet = createGreeting()
  assert.equal(greet(world, landed, 1000), 'wait')
  assert.equal(greet(world, landed, 22_000), 'never')
})

test('a slow phone is still asked, however long the part that knows about people takes to come down', () => {
  const { people, world } = campus()
  people.push(near(1))
  const [greet, bare] = [createGreeting(), { ...world, company: null } as unknown as World]
  for (let now = 0; now < 60_000; now += 1000) assert.equal(greet(bare, landed, now), 'wait')
  assert.equal(greet(world, landed, 60_000), 'wait')
  assert.equal(greet(world, landed, 61_000), 'ask')
})

test('it does not come up over something that is already open', () => {
  const { people, world } = campus()
  people.push(near(1))
  const greet = createGreeting()
  for (let now = 0; now < 5000; now += 300) assert.equal(greet(world, { ...landed, busy: true }, now), 'wait')
  assert.equal(greet(world, landed, 5000), 'wait')
  assert.equal(greet(world, landed, 5800), 'ask')
})

test('friends on a campus of their own land beside each other without being asked, and so it is indoors', () => {
  for (const where of [{ friends: true }, { inside: 'library' }]) {
    const { people, world } = campus(where)
    people.push(near(1))
    assert.equal(createGreeting()(world, landed, 0), 'never')
  }
})
