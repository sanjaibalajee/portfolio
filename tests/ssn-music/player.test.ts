import { test } from 'node:test'
import assert from 'node:assert/strict'
import { attends, loudnessAt } from '../../lib/ssn-world/music-clock'
import { createPlayer } from '../../lib/ssn-world/music-player'
import { soloBooth } from '../../lib/ssn-world/music-queue'
import { PONG_ENDS } from '../../lib/ssn-world/common-room-plan'
import { REACH, whoIsAt } from '../../lib/ssn-world/common-room-tables'
import type { Person, Social } from '../../lib/ssn-live/social'
import type { Track } from '../../lib/ssn-world/music-track'

/** Stand-ins for the browser's audio: enough to count what the player makes and to raise its events by hand. */
type Listener = () => void
class FakeAudio {
  static made: FakeAudio[] = []
  src = ''
  crossOrigin: string | null = null
  preload = ''
  volume = 1
  paused = true
  seeking = false
  readyState = 4
  currentTime = 0
  duration = 30
  playbackRate = 1
  plays = 0
  private listeners = new Map<string, Listener>()
  constructor() {
    FakeAudio.made.push(this)
  }
  addEventListener(kind: string, listener: Listener) { this.listeners.set(kind, listener) }
  removeEventListener(kind: string) { this.listeners.delete(kind) }
  removeAttribute() { this.src = '' }
  load() {}
  pause() { this.paused = true }
  play() {
    this.plays++
    this.paused = false
    return Promise.resolve()
  }
  raise(kind: string) { this.listeners.get(kind)?.() }
}
const node = () => ({ connect: <T,>(next: T) => next, gain: param(), frequency: param(), pan: param(), type: '', fftSize: 0, smoothingTimeConstant: 0, frequencyBinCount: 64, getByteFrequencyData() {} })
const param = () => ({ value: 0, setTargetAtTime() {} })
class FakeContext {
  static made: FakeContext[] = []
  state = 'running'
  resumes = 0
  currentTime = 0
  destination = {}
  constructor() {
    FakeContext.made.push(this)
  }
  createMediaElementSource = node
  createBiquadFilter = node
  createGain = node
  createAnalyser = node
  createStereoPanner = node
  resume() {
    this.resumes++
    this.state = 'running'
    return Promise.resolve()
  }
  close() {
    this.state = 'closed'
    return Promise.resolve()
  }
}
Object.assign(globalThis, { Audio: FakeAudio, AudioContext: FakeContext, document: { hidden: false } })

const song = (id: number): Track => ({ id, title: `song ${id}`, artist: 'someone', album: '', art: '', preview: `https://audio-ssl.itunes.apple.com/${id}.m4a`, link: '' })
const latest = () => FakeAudio.made.at(-1) as FakeAudio
const fresh = () => {
  FakeAudio.made = []
  FakeContext.made = []
  const player = createPlayer(() => {})
  player.cue(song(100001), 0, 30)
  player.start()
  return player
}

test('a phone call leaves the sound switched off underneath, and the next touch switches it on again', () => {
  const player = fresh()
  const context = FakeContext.made[0]
  const before = context.resumes
  player.wake()
  assert.equal(context.resumes, before, 'nothing to do while it is running')
  context.state = 'interrupted'
  player.wake()
  assert.equal(context.resumes, before + 1)
  assert.equal(context.state, 'running')
  player.dispose()
  player.wake()
})

test('one song that will not load does not end listening in for the visit', () => {
  const player = fresh()
  assert.equal(latest().crossOrigin, 'anonymous')
  latest().raise('error')
  assert.equal(latest().crossOrigin, null, 'this song goes on plainly')
  assert.equal(FakeAudio.made.length, 2)
  // The next song is tried the proper way again.
  player.cue(song(100002), 31500, 30)
  assert.equal(FakeAudio.made.length, 3)
  assert.equal(latest().crossOrigin, 'anonymous')
  assert.match(latest().src, /100002/)
  latest().raise('playing')
  assert.equal(player.state, 'playing')
  player.dispose()
})

test('the line coming back has another go, at listening in and at a song that failed outright', () => {
  const player = fresh()
  latest().raise('error')
  latest().raise('error')
  assert.equal(player.state, 'failed')
  const made = FakeAudio.made.length
  player.retry()
  assert.equal(FakeAudio.made.length, made + 1)
  assert.equal(latest().crossOrigin, 'anonymous')
  assert.notEqual(player.state, 'failed')
  player.dispose()
})

test('a browser that never allows listening in is not asked for ever, until listen is pressed again', () => {
  const player = fresh()
  for (let i = 0; i < 3; i++) {
    assert.equal(latest().crossOrigin, 'anonymous', `try ${i + 1}`)
    latest().raise('error')
    player.cue(song(100010 + i), 31500 * (i + 1), 30)
  }
  assert.equal(latest().crossOrigin, null)
  const made = FakeAudio.made.length
  player.cue(song(100020), 200000, 30)
  player.retry()
  assert.equal(FakeAudio.made.length, made, 'no more rebuilding')
  // A plain song that fails is still asked for again when the line returns.
  latest().raise('error')
  assert.equal(player.state, 'failed')
  player.retry()
  assert.equal(player.state, 'waiting')
  player.stop()
  player.start()
  assert.equal(latest().crossOrigin, 'anonymous')
  player.dispose()
})

test('only someone who can really hear it counts as listening, without flickering at the edge', () => {
  assert.equal(attends(false, 0), false)
  assert.equal(attends(false, loudnessAt(5) * 0.5), true)
  assert.equal(attends(false, 0.02), false)
  assert.equal(attends(true, 0.02), true)
  assert.equal(attends(true, 0.005), false)
  assert.equal(attends(true, loudnessAt(5) * 0), false, 'music turned right down')
  assert.doesNotThrow(() => soloBooth(() => 0).setListening(true))
})

test('at the table-tennis table, there is one distance for having an end', () => {
  const person = (x: number, z: number): Person => ({ id: 2, ref: 2, name: 'late crow', avatar: {} as Person['avatar'], at: { x, z }, where: 'common room', me: false, closed: false })
  const social = (one: Person) => ({ people: () => [one] }) as unknown as Social
  const end = PONG_ENDS[0]
  assert.equal(REACH.end, 1)
  assert.ok(whoIsAt(social(person(end.x + 0.9, end.z)), end, REACH.end))
  // Stepped back by more than we ourselves would be allowed: gone, for everyone.
  assert.equal(whoIsAt(social(person(end.x + 1.2, end.z)), end, REACH.end), null)
})

test('the engine tells the connection when you start and stop really listening, and only listeners may skip', async () => {
  const heard: string[] = []
  const on = (kind: string) => heard.push(`+${kind}`)
  const off = (kind: string) => heard.push(`-${kind}`)
  Object.assign(globalThis, { window: Object.assign(globalThis, { addEventListener: on, removeEventListener: off }) })
  Object.assign(globalThis.document, { addEventListener: on, removeEventListener: off })
  const { engineFor, endEngine, SPEAKERS } = await import('../../lib/ssn-world/music-engine')
  const camera = { position: { x: SPEAKERS.x + 4, y: SPEAKERS.y, z: SPEAKERS.z }, matrixWorld: { elements: new Array(16).fill(0) } }
  const stage = { now: () => 50_000, camera, still: false, scene: { children: [1] } } as never
  const told: boolean[] = []
  let skips = 0
  const solo = soloBooth(() => 50_000)
  const booth = { ...solo, together: true, setListening: (now: boolean) => void told.push(now), voteSkip: () => (skips++, 'sent' as const) }
  const engine = engineFor(stage)
  engine.use(booth)
  assert.deepEqual(told, [false], 'nobody is listening until they are')
  assert.equal(engine.skip(), 'not allowed')
  engine.listen(true)
  engine.step(0.1)
  assert.deepEqual(told, [false, true])
  assert.equal(engine.skip(), 'sent')
  // Walking out of earshot is the same as switching off.
  camera.position.x = SPEAKERS.x + 900
  engine.step(0.1)
  assert.deepEqual(told, [false, true, false])
  camera.position.x = SPEAKERS.x + 4
  engine.step(0.1)
  engine.listen(false)
  assert.deepEqual(told, [false, true, false, true, false])
  assert.equal(skips, 1)
  assert.ok(heard.includes('+online') && heard.includes('+pointerdown') && heard.lastIndexOf('-online') > heard.lastIndexOf('+online'), 'listeners come off again')
  endEngine(stage)
})

test('a song goes on behind another window on a computer, and stops in a pocket', () => {
  const page = globalThis.document as unknown as { hidden: boolean }
  for (const mouse of [true, false]) {
    Object.assign(globalThis, { matchMedia: () => ({ matches: mouse }) })
    const player = fresh()
    latest().raise('playing')
    player.update(5000, 1, 0, 19000, 0.2)
    assert.equal(latest().paused, false)
    page.hidden = true
    player.update(5200, 1, 0, 19000, 0.2)
    player.update(5400, 1, 0, 19000, 0.2)
    assert.equal(latest().paused, !mouse)
    page.hidden = false
    player.dispose()
  }
  Reflect.deleteProperty(globalThis, 'matchMedia')
})
