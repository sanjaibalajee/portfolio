/** Leaving while the campus is being built, and building another while the last one is still being put away. */
import assert from 'node:assert/strict'
import { before, beforeEach, test } from 'node:test'
import * as THREE from 'three'
import type { WorldOptions } from '../../lib/ssn-world'
import { oneByOne, orNothing, unlessCalledOff } from '../../lib/ssn-world/called-off'
import { campus, canvas, fakeCard, held, openPage } from './fake-card'

const tick = (ms = 0) => new Promise(done => setTimeout(done, ms))
let world: typeof import('../../lib/ssn-world')
let shared: typeof import('../../lib/ssn-world/materials').shared
let skylight: typeof import('../../lib/ssn-world/sky').skylight
before(async () => {
  openPage()
  world = await import('../../lib/ssn-world')
  ;({ shared } = await import('../../lib/ssn-world/materials'))
  ;({ skylight } = await import('../../lib/ssn-world/sky'))
})
beforeEach(() => void Object.assign(held, { listeners: 0, timers: 0, observers: 0 }))

const options: WorldOptions = { tier: 'low', still: true, live: '', onFrame() {} }
/** Starts a build and stops when every shader has been asked for and none has come. */
async function stuck(more: Partial<WorldOptions> = {}) {
  const { card, context } = fakeCard()
  card.ready = false
  const off = new AbortController()
  let warming = false
  const run = world.loadWorld(canvas(context), campus, { ...options, ...more, signal: off.signal }, (_, doing) => (warming ||= doing === 'warming up'))
  const end = run.then(() => 'built', (error: Error) => error.name)
  while (!warming) await tick(20)
  await tick(150)
  return { card, off, end }
}

test('a wait is over the moment the work is called off, and lets go of the signal', async () => {
  const off = new AbortController()
  const never = unlessCalledOff(off.signal, new Promise(() => {}))
  off.abort()
  await assert.rejects(never, { name: 'AbortError' })
  await assert.rejects(unlessCalledOff(off.signal, Promise.resolve(1)), { name: 'AbortError' })
  assert.equal(await unlessCalledOff(new AbortController().signal, Promise.resolve(2)), 2)
  assert.equal(await orNothing(5, new Promise(() => {})), null)
  assert.equal(await orNothing(1000, Promise.resolve(3)), 3)
})

test('nothing more is fetched once the page is left, wherever in the queue it was', async () => {
  for (const leave of ['resting', 'fetching'] as const) {
    const off = new AbortController()
    const fetched: string[] = []
    const job = (name: string) => async () => {
      fetched.push(name)
      if (name === 'second' && leave === 'fetching') off.abort()
      if (name === 'first') throw new Error('no signal')
    }
    let rests = 0
    const rest = async () => {
      if (++rests === 3 && leave === 'resting') off.abort()
    }
    await oneByOne(off.signal, [job('first'), job('second'), job('third'), job('fourth')], rest)
    assert.deepEqual(fetched, ['first', 'second'])
  }
})

test('called off while the shaders are being made, a build is put away there and then', async () => {
  const { card, off, end } = await stuck()
  const drawn = card.draws
  assert.ok(held.listeners > 0 && held.observers === 1)
  off.abort()
  assert.equal(await Promise.race([end, tick(30).then(() => 'still waiting')]), 'AbortError')
  assert.deepEqual(held, { listeners: 0, timers: 0, observers: 0 })
  assert.equal(shared.tint.value, null)
  assert.equal(skylight.cube.value, null)
  // The shaders turning up afterwards wakes nothing.
  card.ready = true
  await tick(60)
  assert.equal(card.draws, drawn)
})

test('a build that has been called off already does not begin', async () => {
  await assert.rejects(world.loadWorld(canvas(fakeCard().context), campus, { ...options, signal: AbortSignal.abort() }), { name: 'AbortError' })
  assert.deepEqual(held, { listeners: 0, timers: 0, observers: 0 })
})

test('putting a world away late takes nothing from the one that has followed it', async () => {
  for (const tier of ['low', 'mid'] as const) {
    const old = await stuck({ tier })
    const next = await world.loadWorld(canvas(fakeCard().context), campus, { ...options, tier })
    const mine = { tint: shared.tint.value, sky: skylight.cube.value }
    const taken: string[] = []
    const watch = (thing: THREE.Material | THREE.Texture | null, name: string) => thing?.addEventListener('dispose', () => taken.push(name))
    watch(mine.tint, 'tint')
    watch(mine.sky, 'sky')
    next.stage.scene.traverse(object => {
      if (object instanceof THREE.Mesh) for (const material of [object.material].flat() as THREE.Material[]) watch(material, material.customProgramCacheKey())
    })
    old.off.abort()
    assert.equal(await old.end, 'AbortError')
    assert.ok(mine.tint && mine.sky)
    assert.deepEqual(taken, [])
    assert.deepEqual({ tint: shared.tint.value, sky: skylight.cube.value }, mine)
    next.dispose()
    assert.equal(shared.tint.value, null)
    assert.equal(skylight.cube.value, null)
    assert.ok((taken as string[]).includes('tint'))
  }
})
