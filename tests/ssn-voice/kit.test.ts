/** Being heard at all: what a phone is told about the call, and what makes room for it. */
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { browserKit } from '../../lib/ssn-live/voice-kit'
import { chatter, createWay } from '../../lib/ssn-world/chatter'

const session = { type: 'auto' }
const mic = { allow: true, during: '' }
const contexts: { state: string }[] = []
const page = Object.assign(new EventTarget(), { hidden: false })
const names = ['navigator', 'window', 'document', 'AudioContext'] as const
const before = names.map(name => Object.getOwnPropertyDescriptor(globalThis, name))
const fakes = {
  navigator: {
    audioSession: session,
    mediaDevices: { getUserMedia: async () => {
      mic.during = session.type
      if (!mic.allow) throw new Error('no')
      return {}
    } },
  },
  window: new EventTarget(), document: page,
  AudioContext: class {
    state = 'suspended'
    constructor() { contexts.push(this) }
    async resume() { this.state = 'running' }
    async close() { this.state = 'closed' }
  },
}
names.forEach(name => Object.defineProperty(globalThis, name, { value: fakes[name], configurable: true, writable: true }))
after(() => names.forEach((name, i) => before[i] ? Object.defineProperty(globalThis, name, before[i]) : Reflect.deleteProperty(globalThis, name)))

test('a phone is told that this is a call, so its silent switch leaves it alone, and is told when it is over', async () => {
  const speakers = browserKit.speakers()
  assert.equal(session.type, 'playback')
  mic.allow = false
  await assert.rejects(browserKit.microphone())
  assert.deepEqual([mic.during, session.type], ['play-and-record', 'playback'], 'told before the mic is asked for, and put back when it is refused')
  mic.allow = true
  await browserKit.microphone()
  assert.equal(session.type, 'play-and-record')
  speakers.close()
  assert.equal(session.type, 'auto')
})

test('sound that a phone has put away comes back with any press, but not on a hidden page or after the call', () => {
  const speakers = browserKit.speakers()
  const context = contexts.at(-1)!
  assert.equal(context.state, 'running')
  const press = () => fakes.window.dispatchEvent(new Event('pointerdown'))
  context.state = 'interrupted'
  page.hidden = true
  press()
  assert.equal(context.state, 'interrupted')
  page.hidden = false
  page.dispatchEvent(new Event('visibilitychange'))
  assert.equal(context.state, 'running')
  context.state = 'suspended'
  press()
  assert.equal(context.state, 'running')
  speakers.close()
  press()
  assert.equal(context.state, 'closed')
})

test('the music steps aside while somebody talks, holds through a pause, and comes back', () => {
  const way = createWay()
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) way.step(1 / 60)
    return way.music
  }
  assert.equal(run(1), 1)
  chatter.on = true
  assert.ok(run(0.4) < 0.25, 'quickly down')
  chatter.on = false
  assert.ok(run(1) < 0.25, 'a pause between words doesn\'t count')
  assert.ok(run(4) > 0.95, 'and back')
})
