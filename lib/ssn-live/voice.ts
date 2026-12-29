/** Talking out loud. The pages ring each other through a relay; the campus only says who is in the call and passes on how to reach them. */
import { isParty, type NoVoice, PLACES_TO_BE } from './protocol'
import type { Social } from './social'
import { apart, inReach, loudness } from './voice-range'
import { BITRATE, slimmer } from './voice-slim'
import type { Pass } from './wire'

export type Voice = ReturnType<typeof createVoice>
export type VoiceStatus = 'off' | 'joining' | 'on'

/** What the browser provides, so that tests can do without one. */
export type VoiceKit = {
  ring: (config: RTCConfiguration) => RTCPeerConnection
  microphone: () => Promise<MediaStream>
  /** Makes room for sound. Called from a press, or the browser won't allow any. */
  speakers: () => Speakers
}
export type Ear = { /** From 0 to 1. */ volume: (loud: number) => void; /** How loud it is at the source just now, 0 to 1. */ level: () => number; stop: () => void }
export type Speakers = { listen: (stream: MediaStream, aloud: boolean) => Ear; wake: () => void; close: () => void }

type Call = { ref: number; id: string; peer: RTCPeerConnection; ear: Ear | null; since: number; up: boolean; /** How loud they were when it began. */ loud: number; /** Near enough to hear us. The line stays up a little further than that, and carries nothing. */ near: boolean; /** Since when the line has been bad, or 0. */ badSince: number }
type Note = { k: 'offer' | 'answer'; id: string; sdp: string } | { k: 'again' }

const TICK = 150
/** How long a call may take to get through, and how long a bad line gets to mend itself. */
const UP_BY = 15_000
const MEND_BY = 6000
/** After the first way through turns up, how much longer to look for others, and how long to look at all. */
const LOOK_ON = 350
const LOOK_FOR = 6000
/** Whoever waits to be rung asks for it after this long. */
const ASK_AFTER = 5000
/** From the far edge a call may not get through, so one that hasn't is tried afresh once they are this much louder, and not before this long. */
const NEARER = 0.25
const GIVE_IT = 3000
/** Talking, and not just breathing. */
const TALKING = 0.045
const RENEW_BEFORE = 60_000
/** How long the campus may take to let us in. */
const JOIN_BY = 12_000

const WORDS: Record<NoVoice, string> = {
  full: 'the call is full. try again when somebody leaves',
  muted: 'a few people reported you, so you are out of the call for five minutes',
  spent: 'voice has used up its month. it is back on the first',
  later: 'that was many tries at once. give it a minute',
  down: 'the call can\'t be reached just now. try again in a minute',
}

const isNote = (value: unknown): value is Note => {
  const note = value as Record<string, unknown> | null
  return note?.k === 'again' || ((note?.k === 'offer' || note?.k === 'answer') && typeof note.id === 'string' && typeof note.sdp === 'string')
}

/** Every way through that turns up quickly, so that one message each way is enough. */
function lookAround(peer: RTCPeerConnection) {
  return new Promise<void>(resolve => {
    let soon: ReturnType<typeof setTimeout> | undefined
    const done = () => {
      clearTimeout(soon)
      clearTimeout(late)
      peer.onicecandidate = null
      resolve()
    }
    const late = setTimeout(done, LOOK_FOR)
    peer.onicecandidate = ({ candidate }) => {
      if (!candidate) return done()
      soon ??= setTimeout(done, LOOK_ON)
    }
    if (peer.iceGatheringState === 'complete') done()
  })
}

export function createVoice(social: Social, kit: VoiceKit, tell: (text: string, bad?: boolean) => void) {
  const { voice: line } = social
  const listeners = new Set<() => void>()
  const calls = new Map<number, Call>()
  /** Not before then, and how often it has gone wrong. */
  const waits = new Map<number, { until: number; times: number; loud: number }>()
  /** Since when somebody has been due to ring us. */
  const due = new Map<number, number>()
  let status: VoiceStatus = 'off'
  let pass: Pass | null = null
  /** The campus the call is on. A mic never follows its owner to other people. */
  let campus = ''
  let visit = 0
  let askedAt = 0
  let speakers: Speakers | null = null
  let stream: MediaStream | null = null
  let ownEar: Ear | null = null
  let asking: Promise<boolean> | null = null
  let held = false
  let latched = false
  let beat: ReturnType<typeof setInterval> | undefined
  let marks = ''
  /** What the campus last heard about our mic. It takes one that says nothing to be on. */
  let told: boolean | null = null

  const changed = () => listeners.forEach(listener => listener())
  const track = () => stream?.getAudioTracks()[0] ?? null
  const live = () => status === 'on' && (held || latched) && track() !== null
  const party = () => isParty(campus)
  const now = () => performance.now()

  const whereabouts = () => {
    const people = social.people()
    const spot = ({ where, at }: (typeof people)[number]) => ({ where: PLACES_TO_BE.indexOf(where), at: at.x || at.z ? at : null })
    const me = people.find(person => person.me)
    return { people, me, metres: (person: (typeof people)[number]) => (me ? apart(spot(me), spot(person)) : null) }
  }

  // The microphone

  const send = (call: Call) => {
    const sender = call.peer.getTransceivers()[0]?.sender
    const wanted = live() && call.near ? track() : null
    if (sender && sender.track !== wanted) void sender.replaceTrack(wanted).catch(() => {})
  }
  const applyMic = () => {
    const mic = track()
    if (mic) mic.enabled = live()
    calls.forEach(send)
    if (status === 'on' && told !== live()) line.mic((told = live()))
    changed()
  }

  /** Asked for the first time somebody wants to talk, not before: listening needs no permission. */
  const openMic = () => {
    if (track()?.readyState === 'live') return Promise.resolve(true)
    return (asking ??= kit.microphone().then(found => {
      if (status === 'off') {
        found.getTracks().forEach(each => each.stop())
        return false
      }
      stream = found
      const mic = track()
      if (mic) mic.onended = () => {
        closeMic()
        tell('the microphone went away', true)
      }
      ownEar?.stop()
      ownEar = speakers?.listen(found, false) ?? null
      return true
    }, (error: unknown) => {
      const refused = error instanceof Error && error.name === 'NotAllowedError'
      tell(refused ? 'the browser said no to the microphone. you can still listen' : 'no microphone found. you can still listen', true)
      return false
    }).finally(() => {
      asking = null
    }))
  }
  const closeMic = () => {
    held = latched = false
    stream?.getTracks().forEach(each => {
      each.onended = null
      each.stop()
    })
    stream = null
    ownEar?.stop()
    ownEar = null
    applyMic()
  }
  const talk = async () => {
    speakers?.wake()
    if (status === 'off' || !(await openMic())) held = latched = false
    applyMic()
  }

  // The calls

  const drop = (ref: number) => {
    const call = calls.get(ref)
    if (!call) return
    calls.delete(ref)
    call.ear?.stop()
    call.peer.onconnectionstatechange = call.peer.ontrack = call.peer.onicecandidate = null
    call.peer.close()
  }
  const failed = (ref: number) => {
    drop(ref)
    const times = (waits.get(ref)?.times ?? 0) + 1
    waits.set(ref, { until: now() + Math.min(30_000, 1500 * 2 ** times), times, loud: wanted().found.get(ref) ?? 0 })
    changed()
  }

  const begin = (ref: number, id: string) => {
    drop(ref)
    due.delete(ref)
    const { servers = [], relay = true } = pass ?? {}
    const peer = kit.ring({ iceServers: servers, iceTransportPolicy: relay ? 'relay' : 'all', bundlePolicy: 'max-bundle' })
    const loud = wanted().found.get(ref) ?? 0
    const call: Call = { ref, id, peer, ear: null, since: now(), up: false, loud, near: loud > 0, badSince: 0 }
    calls.set(ref, call)
    peer.ontrack = ({ track: sound }) => {
      if (calls.get(ref) !== call || !speakers) return
      call.ear?.stop()
      call.ear = speakers.listen(new MediaStream([sound]), true)
      call.ear.volume(0)
    }
    peer.onconnectionstatechange = () => {
      if (calls.get(ref) !== call) return
      const { connectionState: state } = peer
      if (state === 'connected') {
        call.up = true
        call.badSince = 0
        waits.delete(ref)
        send(call)
        changed()
      } else if (state === 'failed') failed(ref)
      else if (state === 'disconnected') call.badSince ||= now()
    }
    return call
  }
  const current = (call: Call) => calls.get(call.ref) === call
  const slim = (call: Call) => {
    const sender = call.peer.getTransceivers()[0]?.sender
    const settings = sender?.getParameters()
    if (!sender || !settings?.encodings?.length) return
    settings.encodings[0].maxBitrate = BITRATE
    void sender.setParameters(settings).catch(() => {})
  }
  const note = (ref: number, what: Note) => line.signal(ref, JSON.stringify(what))

  const ring = async (ref: number) => {
    const call = begin(ref, Math.random().toString(36).slice(2, 10))
    const { peer } = call
    try {
      peer.addTransceiver('audio', { direction: 'sendrecv' })
      await peer.setLocalDescription(await peer.createOffer())
      await lookAround(peer)
      if (current(call)) note(ref, { k: 'offer', id: call.id, sdp: peer.localDescription?.sdp ?? '' })
    } catch {
      if (current(call)) failed(ref)
    }
  }
  const pickUp = async (ref: number, id: string, sdp: string) => {
    const call = begin(ref, id)
    const { peer } = call
    try {
      await peer.setRemoteDescription({ type: 'offer', sdp: slimmer(sdp) })
      const [audio] = peer.getTransceivers()
      if (audio) audio.direction = 'sendrecv'
      await peer.setLocalDescription(await peer.createAnswer())
      await lookAround(peer)
      if (!current(call)) return
      slim(call)
      note(ref, { k: 'answer', id, sdp: peer.localDescription?.sdp ?? '' })
    } catch {
      if (current(call)) failed(ref)
    }
  }

  /** Whoever we should be on the line to, and how loud they are. */
  const wanted = () => {
    const talkers = new Set(line.talkers ?? [])
    const { people, me, metres } = whereabouts()
    const found = new Map<number, number>()
    for (const person of people) {
      if (person.me || person.ref === me?.ref || !talkers.has(person.ref) || social.isMuted(person.ref)) continue
      const far = metres(person)
      if (inReach(far, party(), calls.has(person.ref))) found.set(person.ref, loudness(far, party()))
    }
    return { found, me: me?.ref ?? 0 }
  }

  const heard = (ref: number, text: string) => {
    if (status !== 'on' || !pass) return
    let said: unknown
    try {
      said = JSON.parse(text)
    } catch {}
    if (!isNote(said)) return
    const { me } = wanted()
    if (said.k === 'answer') {
      const call = calls.get(ref)
      if (call?.id === said.id && call.peer.signalingState === 'have-local-offer') call.peer.setRemoteDescription({ type: 'answer', sdp: slimmer(said.sdp) }).then(() => slim(call), () => current(call) && failed(ref))
      return
    }
    // The one with the lower number rings, so that two never ring each other at once.
    if (said.k === 'again') {
      if (me < ref && !waits.has(ref)) {
        drop(ref)
        tick()
      }
      return
    }
    const person = whereabouts().people.find(one => one.ref === ref)
    // They may know a moment before we do that we are near.
    if (ref >= me || !person || social.isMuted(ref) || !inReach(whereabouts().metres(person), party(), true)) return
    void pickUp(ref, said.id, said.sdp)
  }

  const tick = () => {
    if (status === 'joining' && now() - askedAt > JOIN_BY) return leave(WORDS.down)
    if (status !== 'on' || !pass) return
    if (social.party().code !== campus) return social.together ? leave('you changed campus, so you have left the call') : undefined
    if (social.now() > pass.until - RENEW_BEFORE) return again()
    const time = now()
    const { found, me } = wanted()
    for (const [ref, call] of [...calls]) {
      if (!found.has(ref)) drop(ref)
      else if (!call.up && me < ref && time - call.since > GIVE_IT && (found.get(ref) ?? 0) > call.loud + NEARER) drop(ref)
      else if ((!call.up && time - call.since > UP_BY) || (call.badSince && time - call.badSince > MEND_BY)) failed(ref)
      else {
        const loud = found.get(ref) ?? 0
        call.ear?.volume(loud)
        if (call.near === loud > 0) continue
        call.near = loud > 0
        send(call)
      }
    }
    for (const ref of [...due.keys()]) if (!found.has(ref) || calls.has(ref)) due.delete(ref)
    for (const ref of [...waits.keys()]) if (!found.has(ref)) waits.delete(ref)
    for (const [ref, loud] of found) {
      const wait = waits.get(ref)
      if (calls.has(ref) || (wait && time < wait.until && loud <= wait.loud + NEARER)) continue
      if (me < ref) void ring(ref)
      else if (!due.has(ref)) due.set(ref, time)
      else if (time - (due.get(ref) ?? 0) > ASK_AFTER) {
        due.set(ref, time)
        note(ref, { k: 'again' })
      }
    }
    // Only when something worth drawing has changed.
    const next = [...calls.values()].map(({ ref, up }) => `${ref}${up}${talking(ref)}`).join() + (live() && (ownEar?.level() ?? 0) > TALKING)
    if (next !== marks) {
      marks = next
      changed()
    }
  }
  const talking = (ref: number) => (calls.get(ref)?.ear?.level() ?? 0) > TALKING

  const hangUp = () => {
    for (const ref of [...calls.keys()]) drop(ref)
    waits.clear()
    due.clear()
    pass = null
  }
  /** A fresh pass: the old one is running out, or the campus was gone for a moment and has forgotten us. */
  const again = () => {
    hangUp()
    status = 'joining'
    askedAt = now()
    line.set(false)
    line.set(true)
    changed()
  }

  const leave = (why = '') => {
    if (status === 'off') return
    status = 'off'
    hangUp()
    line.set(false)
    closeMic()
    clearInterval(beat)
    speakers?.close()
    speakers = null
    if (why) tell(why)
    changed()
  }

  const stops = [
    line.onPass((given, no) => {
      if (status === 'off') return
      if (!given) return leave(WORDS[no] ?? WORDS.down)
      pass = given
      status = 'on'
      told = null
      applyMic()
      tick()
    }),
    line.onSignal(heard),
    line.onChange(() => {
      // Said hello again: whatever the campus knew about our call is gone.
      if (status !== 'off' && line.visit !== visit && line.talkers) {
        visit = line.visit
        if (social.party().code === campus) return again()
        return leave('you changed campus, so you have left the call')
      }
      tick()
      changed()
    }),
    social.onPeople(tick),
  ]

  return {
    get status() { return status },
    /** There is such a thing here. */
    get offered() { return line.talkers !== null },
    get micOn() { return live() },
    get latched() { return latched },
    /** You can be heard this moment, if anybody is listening. */
    get speaking() { return live() && (ownEar?.level() ?? 0) > TALKING },
    talking,
    /** Whether somebody is on the line to us, and not only in the call. */
    reaches: (ref: number) => calls.get(ref)?.up === true,
    /** From a press, or the browser won't let anything be heard. */
    join() {
      if (status !== 'off' || !line.talkers) return
      speakers = kit.speakers()
      campus = social.party().code
      visit = line.visit
      status = 'joining'
      askedAt = now()
      // Before asking: the answer may be no, and that stops it again.
      beat = setInterval(tick, TICK)
      line.set(true)
      changed()
    },
    leave: () => leave(),
    /** For as long as a key or a finger is down. */
    hold(on: boolean) {
      if (status === 'off' || held === on) return
      held = on
      if (on) void talk()
      else applyMic()
    },
    /** On until it is turned off. */
    latch(on: boolean) {
      if (status === 'off') return
      latched = on
      if (on) void talk()
      else applyMic()
    },
    onChange(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    dispose() {
      leave()
      stops.forEach(stop => stop())
      listeners.clear()
    },
  }
}
