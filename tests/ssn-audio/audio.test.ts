import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { createAudio } from '../../lib/ssn-world/audio'
import { indoors, type Room } from '../../lib/ssn-world/interior-room'
import { hush } from '../../lib/ssn-world/music-engine'
import { setFootsteps, wish } from '../../lib/ssn-world/sound-levels'
import type { Stage } from '../../lib/ssn-world/stage'
import { actAsPage, FakeContext, openStage } from './helpers'

const page = actAsPage()

/** Runs the sound for so many seconds, doing `each` along the way, and gives what was played. */
function listen(stage: Stage, seconds: number, each?: (time: number) => void) {
  const audio = createAudio(stage)
  audio.setOn(true)
  const context = FakeContext.last!
  const step = 1 / 30
  for (let time = 0; time < seconds; time += step) {
    context.tick(step)
    stage.time += step
    each?.(time)
    audio.update(step)
  }
  return { context, audio }
}

beforeEach(() => {
  hush.level = 0
  indoors.room = null
  page.hide(false)
})

const TEN = 600

test('crickets at night: heard, but for well under a third of the time, one at a time and softly', () => {
  const { context, audio } = listen(openStage(), TEN)
  const crickets = context.heard('cricket')
  assert.ok(crickets.length > 10, `${crickets.length}`)
  assert.ok(crickets.reduce((sum, one) => sum + one.long, 0) < TEN * 0.2)
  crickets.forEach((one, i) => i && assert.ok(one.at - crickets[i - 1].at >= 8))
  assert.ok(crickets.every(one => one.gain < 0.08))
  assert.ok(!context.started.some(one => one.loop && /cricket|bird/.test(one.clip)), 'no insect ever runs on a loop')
  audio.dispose?.()
})

test('no crickets by day, in rain, indoors, over music, while people talk, or away from the wild', () => {
  const none = (what: string, change: (stage: Stage) => void, stage = openStage()) => {
    change(stage)
    const { context } = listen(stage, TEN)
    assert.equal(context.heard('cricket').length, 0, what)
  }
  none('day', stage => void (stage.air.night = 0))
  none('rain', stage => void (stage.air.rain = 0.5))
  none('talk', stage => stage.tags.push({ text: 'hi', at: new Vector3(3, 0, 0), kind: 'person', reach: 16 }))
  none('road', () => {}, openStage({ wild: false }))
  none('music', () => void (hush.level = 1))
  hush.level = 0
  none('indoors', () => void (indoors.room = {} as Room))
})

test('birds keep to a few a minute even at dawn, and are not heard indoors', () => {
  const dawn = () => {
    const stage = openStage()
    Object.assign(stage.air, { hour: 6.5, night: 0 })
    return stage
  }
  const birds = ({ started }: FakeContext) => started.filter(one => /koel|mynah|crow|tweet|dove/.test(one.clip)).length
  const outside = birds(listen(dawn(), TEN).context)
  assert.ok(outside > 10 && outside <= 80, `${outside} in ten minutes`)
  indoors.room = {} as Room
  assert.equal(birds(listen(dawn(), TEN).context), 0)
})

test('horns are rare however much the road honks, and your own always answers', () => {
  const stage = openStage()
  stage.air.night = 0
  const at = new Vector3(30, 1, 0)
  const { context } = listen(stage, TEN, () => stage.bus.emit('horn', { at, kind: 'bus' }))
  const horns = context.heard('horn')
  assert.ok(horns.length >= 8 && horns.length <= 30, `${horns.length} in ten minutes`)

  const rider = openStage()
  rider.player.riding = 'buggy'
  let last = 0
  const own = listen(rider, 20, time => {
    if (time - last < 1) return
    last = time
    rider.bus.emit('horn', { at: rider.player.position, kind: 'car' })
  })
  assert.ok(own.context.heard('horn').length >= 17)
})

test('cheers and frogs are thinned out too', () => {
  const stage = openStage()
  Object.assign(stage.air, { wet: 1 })
  const { context } = listen(stage, 120, () => {
    stage.bus.emit('crowd', { mood: 'cheer' })
  })
  assert.ok(context.heard('cheer').length <= 120 / 5 + 1)
  const frogs = context.heard('frog').length + context.heard('tok').length
  assert.ok(frogs > 0 && frogs < 40, `${frogs} croaks in two minutes`)
})

test('footsteps: one for each footfall, no two alike in a row, fading as you walk on and back after a rest', () => {
  const stage = openStage()
  let next = 0
  let foot: 0 | 1 = 0
  const { context } = listen(stage, 42, time => {
    if (time < next || (time > 25 && time < 30)) return
    next = time + 0.4
    foot = foot ? 0 : 1
    stage.bus.emit('step', { surface: 'paved', running: false, foot })
  })
  const steps = context.heard('stone')
  assert.ok(Math.abs(steps.length - 37 / 0.4) < 8, `${steps.length} steps`)
  steps.forEach((one, i) => i && assert.notEqual(one.clip, steps[i - 1].clip))
  const loud = (from: number, to: number) => {
    const some = steps.filter(({ at }) => at > from && at < to)
    return some.reduce((sum, one) => sum + one.gain, 0) / some.length
  }
  assert.ok(loud(15, 25) < 0.7 * loud(0, 4))
  assert.ok(loud(30, 33) > 1.3 * loud(15, 25))
})

test('each ground has its own step, and they can be turned off', () => {
  const kinds = (surface: 'grass' | 'paved' | 'wet') => {
    const stage = openStage()
    const { context } = listen(stage, 4, () => stage.bus.emit('step', { surface, running: false }))
    return ['stone', 'grass', 'wet', 'floor'].filter(name => context.heard(name).length)
  }
  assert.deepEqual([kinds('paved'), kinds('grass'), kinds('wet')], [['stone'], ['grass'], ['wet']])
  indoors.room = {} as Room
  assert.deepEqual(kinds('paved'), ['floor'])
  indoors.room = null
  setFootsteps(false)
  assert.deepEqual(kinds('paved'), [])
  setFootsteps(true)
})

test('it comes in from silence, and rests while the page is hidden', () => {
  const { context, audio } = listen(openStage(), 1)
  const master = context.gains[1].gain
  assert.equal(master.from, 0)
  assert.equal(master.value, 1)
  page.hide(true)
  assert.equal(master.value, 0)
  assert.equal(context.state, 'suspended')
  master.from = null
  page.hide(false)
  assert.equal(context.state, 'running')
  assert.equal(master.from, 0)
  assert.equal(master.value, 1)
  audio.setOn(false)
  assert.equal(context.state, 'suspended')
  page.hide(true)
  page.hide(false)
  assert.equal(context.state, 'suspended', 'muted stays muted')
})

test('on a computer it goes on while you look at another screen, without whatever you were riding', () => {
  Object.assign(globalThis, { matchMedia: () => ({ matches: true }) })
  try {
    const { context, audio } = listen(openStage(), 1)
    const master = context.gains[1].gain
    page.hide(true)
    assert.equal(master.value, 1)
    assert.equal(context.state, 'running')
    page.hide(false)
    assert.equal(context.state, 'running')
    audio.setOn(false)
    assert.equal(context.state, 'suspended', 'mute is still mute')
  } finally {
    Reflect.deleteProperty(globalThis, 'matchMedia')
  }
})

test('sound asked for before it was ready comes on by itself', () => {
  wish.on = true
  const audio = createAudio(openStage())
  wish.on = false
  assert.ok(audio.on)
  audio.dispose?.()
})

test('a slow device gets fewer things running at once', () => {
  const beds = (tier: Stage['tier']) => {
    const stage = openStage({ tier })
    Object.assign(stage.air, { rain: 0.8, wet: 1 })
    return new Set(listen(stage, 10).context.started.filter(one => one.loop)).size
  }
  assert.ok(beds('low') < beds('mid'))
})
