/** The page's part: who rings whom, over a pretend campus and pretend phones. */
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import type { NoVoice } from '../../lib/ssn-live/protocol'
import type { Person, Social, VoiceLine } from '../../lib/ssn-live/social'
import { createVoice, type VoiceKit } from '../../lib/ssn-live/voice'
import type { Pass } from '../../lib/ssn-live/wire'

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
async function until(check: () => unknown, ms = 4000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(10)) if (check()) return
  assert.fail(`waited too long: ${check}`)
}
globalThis.MediaStream ??= class {
  constructor(readonly tracks: unknown[]) {}
} as never

type Track = { enabled: boolean; readyState: string; onended: null; stop: () => void }
/** Connects as soon as it has an answer, like a phone on a very good day. */
class Phone {
  static all: Phone[] = []
  connectionState = 'new'
  signalingState = 'stable'
  iceGatheringState = 'complete'
  localDescription: { type: string; sdp: string } | null = null
  onconnectionstatechange: (() => void) | null = null
  ontrack: ((event: unknown) => void) | null = null
  onicecandidate = null
  closed = false
  sender = { track: null as Track | null, replaceTrack: async (track: Track | null) => void (this.sender.track = track), getParameters: () => ({ encodings: [] }) }
  constructor(readonly config: RTCConfiguration) {
    Phone.all.push(this)
  }
  addTransceiver() {}
  getTransceivers = () => [{ sender: this.sender, direction: '' }]
  createOffer = async () => ({ type: 'offer', sdp: 'o' })
  createAnswer = async () => ({ type: 'answer', sdp: 'a' })
  async setLocalDescription(what: { type: string; sdp: string }) {
    this.localDescription = what
    if (what.type === 'offer') this.signalingState = 'have-local-offer'
    else this.connect()
  }
  async setRemoteDescription({ type }: { type: string }) {
    if (type === 'answer') this.connect()
  }
  connect() {
    this.signalingState = 'stable'
    this.become('connected')
    this.ontrack?.({ track: {} })
  }
  become(state: string) {
    this.connectionState = state
    this.onconnectionstatechange?.()
  }
  close() {
    this.closed = true
  }
}

function campus({ code = 'ccccc' } = {}) {
  type Seat = { person: Person; line: VoiceLine; pass: Set<(pass: Pass | null, no: NoVoice) => void>; heard: Set<(ref: number, text: string) => void>; changed: Set<() => void> }
  const seats = new Map<number, Seat>()
  const talkers: number[] = []
  const world = { code, signals: 0, refuse: null as NoVoice | null, lose: false }
  const tellAll = () => seats.forEach(({ changed }) => changed.forEach(listener => listener()))
  const join = (ref: number, x = 1) => {
    const muted = new Set<number>()
    const [pass, heard, changed] = [new Set(), new Set(), new Set()] as unknown as [Seat['pass'], Seat['heard'], Seat['changed']]
    const said: string[] = []
    const volumes: number[] = []
    const mic: Track = { enabled: false, readyState: 'live', onended: null, stop: () => void (mic.readyState = 'ended') }
    const asked = { mic: 0, allow: true }
    const mics: boolean[] = []
    const visit = { count: 1 }
    const line: VoiceLine = {
      get talkers() { return talkers }, get visit() { return visit.count },
      onChange: listener => (changed.add(listener), () => void changed.delete(listener)),
      set(on) {
        if (on && world.refuse) return pass.forEach(listener => listener(null, world.refuse ?? 'down'))
        const at = talkers.indexOf(ref)
        if (at >= 0) talkers.splice(at, 1)
        if (on) {
          pass.forEach(listener => listener({ servers: [{ urls: ['turn:x'] }], relay: true, until: Date.now() + 9e6 }, 'down'))
          talkers.push(ref)
        }
        tellAll()
      },
      mic: on => void mics.push(on),
      onPass: listener => (pass.add(listener), () => void pass.delete(listener)),
      signal(to, text) {
        world.signals++
        if (!world.lose) setTimeout(() => seats.get(to)?.heard.forEach(listener => listener(ref, text)))
      },
      onSignal: listener => (heard.add(listener), () => void heard.delete(listener)),
    }
    const person = { id: ref, ref, name: `n${ref}`, at: { x, z: 1 }, where: 'campus', me: false, closed: false } as Person
    seats.set(ref, { person, line, pass, heard, changed })
    const social = {
      together: true, voice: line, now: Date.now, onPeople: () => () => {}, isMuted: (one: number) => muted.has(one),
      people: () => [...seats.values()].map(each => ({ ...each.person, me: each.person.ref === ref })), party: () => ({ code: world.code, link: '', private: world.code.length === 9 }),
    } as unknown as Social
    const kit: VoiceKit = {
      ring: config => new Phone(config) as unknown as RTCPeerConnection,
      microphone: async () => {
        asked.mic++
        if (!asked.allow) throw Object.assign(new Error('no'), { name: 'NotAllowedError' })
        mic.readyState = 'live'
        return { getAudioTracks: () => [mic], getTracks: () => [mic] } as unknown as MediaStream
      },
      speakers: () => ({ listen: (_, aloud) => ({ volume: loud => void (aloud && volumes.push(loud)), level: () => 0, stop() {} }), wake() {}, close() {} }),
    }
    const voice = createVoice(social, kit, text => void said.push(text))
    const hears = (from: number, text: string) => heard.forEach(listener => listener(from, text))
    everyone.push({ voice })
    return { ref, hears, voice, person, muted, said, volumes, mic, mics, asked, visit, changed }
  }
  return { join, world, talkers }
}
const everyone: { voice: { dispose: () => void } }[] = []
const stopAll = (...people: typeof everyone) => people.forEach(({ voice }) => voice.dispose())
// A test that fails halfway mustn't leave a call going.
afterEach(() => stopAll(...everyone.splice(0)))

test('three people near each other end up on the line to one another, by the relay only, and nobody\'s mic is touched', async () => {
  Phone.all = []
  const { join } = campus()
  const people = [join(3), join(1), join(2)]
  people.forEach(({ voice }) => voice.join())
  await until(() => people.every(({ voice, ref }) => people.every(other => other.ref === ref || voice.reaches(other.ref))))
  assert.equal(Phone.all.length, 6, 'one phone each a call, and nobody rang twice')
  assert.ok(Phone.all.every(({ config, sender }) => config.iceTransportPolicy === 'relay' && sender.track === null))
  assert.deepEqual(people.map(({ asked }) => asked.mic), [0, 0, 0])
  stopAll(...people)
  assert.ok(Phone.all.every(({ closed }) => closed))
})

test('the mic is on only while the key is down or it was left on, and is let go of on leaving', async () => {
  Phone.all = []
  const { join } = campus()
  const [a, b] = [join(1), join(2)]
  a.voice.join()
  b.voice.join()
  await until(() => a.voice.reaches(2))
  a.voice.hold(true)
  await until(() => a.voice.micOn)
  assert.ok(a.mic.enabled && Phone.all.some(({ sender }) => sender.track !== null))
  a.voice.hold(false)
  assert.ok(!a.voice.micOn && !a.mic.enabled && Phone.all.every(({ sender }) => sender.track === null))
  a.voice.latch(true)
  await until(() => a.voice.micOn)
  a.voice.hold(true)
  a.voice.hold(false)
  assert.ok(a.voice.micOn, 'letting go of the key leaves on what was left on')
  assert.equal(a.asked.mic, 1)
  a.voice.leave()
  assert.deepEqual([a.mic.readyState, a.voice.micOn, a.voice.status], ['ended', false, 'off'])
  stopAll(a, b)
})

test('letting go before the browser has asked leaves the mic off', async () => {
  const { join } = campus()
  const a = join(1)
  a.voice.join()
  a.voice.hold(true)
  a.voice.hold(false)
  await wait(20)
  assert.ok(!a.voice.micOn && !a.mic.enabled)
  stopAll(a)
})

test('whoever refuses the microphone can still listen', async () => {
  const { join } = campus()
  const [a, b] = [join(1), join(2)]
  a.asked.allow = false
  a.voice.join()
  b.voice.join()
  a.voice.latch(true)
  await until(() => a.said.length)
  assert.match(a.said[0], /still listen/)
  await until(() => a.voice.reaches(2))
  assert.deepEqual([a.voice.status, a.voice.micOn, a.voice.latched], ['on', false, false])
  stopAll(a, b)
})

test('strangers are rung as they come near and hung up on as they go, and friends stay', async () => {
  for (const code of ['ccccc', 'ccccccccc']) {
    const { join } = campus({ code })
    const [a, b] = [join(1), join(2, 300)]
    a.voice.join()
    b.voice.join()
    await wait(400)
    assert.equal(a.voice.reaches(2), code.length === 9)
    b.person.at.x = 20
    await until(() => a.voice.reaches(2) && b.voice.reaches(1))
    b.person.at.x = 300
    await wait(400)
    assert.equal(a.voice.reaches(2), code.length === 9)
    if (code.length === 9) assert.ok(Math.abs((a.volumes.at(-1) ?? 0) - 0.35) < 0.01)
    stopAll(a, b)
  }
})

test('a call that gets nowhere from far off is rung afresh once they have come closer', async () => {
  const { join, world } = campus()
  const [a, b] = [join(1), join(2, 95)]
  world.lose = true
  a.voice.join()
  b.voice.join()
  await until(() => world.signals > 0)
  await wait(3200)
  assert.equal(a.voice.reaches(2), false)
  world.lose = false
  b.person.at.x = 8
  await until(() => a.voice.reaches(2) && b.voice.reaches(1), 1000)
  stopAll(a, b)
})

test('nothing is sent to a stranger too far off to hear it, and the campus is told only when the mic changes', async () => {
  Phone.all = []
  const { join } = campus()
  const [a, b] = [join(1), join(2)]
  a.voice.join()
  b.voice.join()
  await until(() => a.voice.reaches(2) && b.voice.reaches(1))
  a.voice.latch(true)
  const sending = () => Phone.all.filter(({ sender, closed }) => sender.track && !closed).length
  await until(() => sending() === 1)
  b.person.at.x = 110
  await until(() => sending() === 0)
  assert.ok(a.voice.reaches(2) && a.voice.micOn, 'the line and the mic stay as they were')
  b.person.at.x = 20
  await until(() => sending() === 1)
  a.voice.latch(false)
  assert.equal(sending(), 0)
  assert.deepEqual([a.mics, b.mics], [[false, true, false], [false]])
})

test('somebody you mute is off the line at once and can\'t ring you', async () => {
  const { join } = campus()
  const [a, b] = [join(1), join(2)]
  a.voice.join()
  b.voice.join()
  await until(() => a.voice.reaches(2))
  b.muted.add(1)
  await until(() => !b.voice.reaches(1))
  a.voice.leave()
  a.voice.join()
  await wait(500)
  assert.equal(b.voice.reaches(1), false)
  stopAll(a, b)
})

test('a line that breaks is rung again', async () => {
  Phone.all = []
  const { join } = campus()
  const [a, b] = [join(1), join(2)]
  a.voice.join()
  b.voice.join()
  await until(() => a.voice.reaches(2) && b.voice.reaches(1))
  Phone.all.forEach(phone => phone.become('failed'))
  assert.ok(!a.voice.reaches(2))
  await until(() => a.voice.reaches(2) && b.voice.reaches(1), 6000)
  stopAll(a, b)
})

test('a mic never follows its owner to another campus, but does survive a dropped line', async () => {
  const { join, world } = campus()
  const a = join(1)
  a.voice.join()
  a.voice.latch(true)
  await until(() => a.voice.micOn)
  a.visit.count++
  a.changed.forEach(listener => listener())
  await until(() => a.voice.status === 'on' && a.voice.micOn)
  world.code = 'ddddd'
  await until(() => a.voice.status === 'off')
  assert.deepEqual([a.voice.micOn, a.mic.readyState], [false, 'ended'])
  assert.match(a.said.at(-1) ?? '', /changed campus/)
  stopAll(a)
})

test('being turned away says why and leaves nothing running', () => {
  const { join, world } = campus()
  world.refuse = 'full'
  const a = join(1)
  a.voice.join()
  assert.equal(a.voice.status, 'off')
  assert.match(a.said[0], /full/)
  stopAll(a)
})

test('rubbish from another page is ignored', async () => {
  const { join } = campus()
  const [a, b] = [join(1), join(2)]
  a.voice.join()
  b.voice.join()
  await until(() => a.voice.reaches(2))
  for (const text of ['', '{', 'null', '[]', '{"k":"offer"}', '{"k":"answer","id":1,"sdp":2}', '{"k":"offer","id":"z","sdp":"o"}']) a.hears(2, text)
  await wait(50)
  assert.ok(a.voice.reaches(2))
  stopAll(a, b)
})
