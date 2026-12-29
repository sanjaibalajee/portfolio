import * as THREE from 'three'
import { PLACES_TO_BE } from '../ssn-live/protocol'
import type { Line, Person, Sent, Social, Where } from '../ssn-live/social'
import { placeOf } from '../ssn-live/whereabouts'
import { ROOM, ROOM_ID } from './common-room-plan'
import { createSolo, socialIn } from './company-solo'
import { onAny, onRoads, spotBeside, spotOutside } from './company-spot'
import { createTeller, howFar } from './company-where'
import { codesOf } from './controls-keys'
import { basketballCourts, cricketField, footballField, fromField } from './fields'
import { indoors, interiorOf } from './interior'
import { recall, remember } from './memory'
import { SHOPS } from './shop-spots'
import type { Player, Remote, Stage, System } from './stage'
import type { Point } from './types'

/** Someone else on this campus, ready to be listed. */
export type Neighbour = Person & {
  words: string
  /** Metres away, or -1 when that would mean nothing. */
  metres: number
  far: string
  followed: boolean
  muted: boolean
  /** Whether going to them could work, and if not, why. */
  visit: string
  /** The latest thing they said, which is what a report is about. */
  said: Line | null
}

/** Something floating over the view, measured in shares of the screen. Kept and reused from frame to frame. */
export type Bubble = { key: number; text: string; x: number; y: number; fade: number; size: number }
export type Pointer = { key: number; name: string; metres: number; x: number; y: number; /** Off the screen: which way, in radians, 0 being right. */ turn: number | null }

export type Company = System & {
  readonly social: Social
  neighbours: () => Neighbour[]
  /** Hops over to someone. Says why when it can't. */
  goTo: (id: number) => string
  /** Walks along behind someone until you move, or stops when given null. */
  follow: (id: number | null) => string
  readonly following: number | null
  wave: (id: number) => string
  /** Off to the common room, wherever you are. */
  toRoom: () => void
  /** Whether people may hop over to you. Remembered between visits. */
  readonly closed: boolean
  setClosed: (closed: boolean) => void
  /** By Person.ref, which never passes to anybody else. */
  mute: (person: { ref?: number; name: string }) => void
  readonly muted: readonly string[]
  report: (line: Line) => Sent
  /** For the name they typed, whether or not they have said anything. */
  reportName: (person: { ref: number; name: string }) => Sent
  /** For what they say in the call. */
  reportVoice: (person: { ref: number; name: string }) => Sent
  /** Whoever is muted but whose report never went out, by Person.ref. */
  readonly unsent: readonly { ref: number; name: string }[]
  reportAgain: (ref: number) => void
  say: (text: string, reach: Line['reach']) => Sent
  /** Lets something in the world talk: a bubble at a place, with no name and nobody behind it. */
  speak: (key: number, text: string, at: THREE.Vector3) => void
  /** Told when someone says something you can hear, you included. For the regulars, who like to answer. */
  onHeard: (listener: (line: Line) => void) => () => void
  readonly bubbles: readonly Bubble[]
  readonly pointers: readonly Pointer[]
  /** 0 in view, 1 while the paper plane has the whole screen. */
  readonly hop: number
  /** Lines not seen yet. `seen` clears it. */
  readonly unread: number
  seen: () => void
}

/** `key` is the Person.ref of whoever is talking, or below zero for the regulars; `id` is the number they are drawn under just now. */
type Speech = { key: number; id: number; text: string; until: number; from: number; at: THREE.Vector3 | null; loud: boolean }
type Legs = Player & { stick?: { x: number; y: number } }

const WALKING = codesOf('forward', 'left', 'back', 'right', 'jump')
const BUBBLES = 4
const PRIVATE: Where = 'my room'
const POINTERS = 5
/** How far away a bubble can be read, said aloud and said to everyone. */
const HEARD = { near: 26, all: 60 }
const HOP = { out: 0.34, in: 0.42 }
const KEEP_UP = 2.3
/** A gap in someone's trail longer than this means that they hopped. */
const LEAP = 9

const smooth = THREE.MathUtils.smoothstep
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
const lasts = (text: string) => 3.4 + text.length * 0.055

/** Which room of the interior host someone is in, going by what they tell the server. */
const HOUSE: Partial<Record<Where, string>> = { library: 'library', 'common room': ROOM_ID }
const whereOf = (id: string | null): Where => PLACES_TO_BE[placeOf(id)]

/** Other people: where they are, getting to them, walking with them and hearing what they say. */
export function createCompany(stage: Stage, live?: { social?: Social }): Company {
  const social = socialIn(live) ?? createSolo(stage)
  const { player, camera, bus, remotes, campus } = stage
  const host = interiorOf(stage)
  const tell = createTeller(campus, SHOPS.map(({ name, x, z }) => ({ label: name, middle: [x, z], door: [x, z] })))

  const pitches = [footballField(campus), cricketField(campus), ...basketballCourts(campus)].flatMap(field => (field ? [field.ring.map(([x, z]): Point => fromField(field, x, z))] : []))
  const onPitch = onAny(pitches)
  const onHighway = onRoads(campus.roads.filter(({ kind }) => /primary|secondary|trunk|tertiary/.test(kind)), 2.5)
  const onRoad = onRoads(campus.roads.filter(({ kind }) => /main|service|residential/.test(kind)), 0.3)

  const speeches = new Map<number, Speech>()
  const listeners = new Set<(line: Line) => void>()
  const bubbles: Bubble[] = []
  const pointers: Pointer[] = []
  const spareBubbles = Array.from({ length: BUBBLES }, (): Bubble => ({ key: 0, text: '', x: 0, y: 0, fade: 0, size: 1 }))
  const sparePointers = Array.from({ length: POINTERS }, (): Pointer => ({ key: 0, name: '', metres: 0, x: 0, y: 0, turn: null }))
  const v = new THREE.Vector3()
  const ahead = new THREE.Vector3()

  let unread = 0
  let unsent: { ref: number; name: string; send: () => Sent }[] = []
  let closed = recall('closed', false, (value): value is boolean => typeof value === 'boolean')
  if (closed) social.setClosed(true)
  let me = 0
  let where: Where | null = null
  let hop: { id: number; t: number; landed: boolean } | null = null
  const chase = { id: null as number | null, ref: 0, trail: [] as Point[], set: { x: 0, y: 0 }, stuck: 0 }
  /** Friends who opened a link want to land beside whoever sent it, once. */
  let meeting = typeof location !== 'undefined' && (new URLSearchParams(location.search).get('with')?.length ?? 0) > 5
  let landed = -1
  let campusCode = ''

  const people = () => {
    const all = social.people()
    me = all.find(person => person.me)?.id ?? 0
    // Whoever has left takes their words along: the number they were drawn under may be somebody else's next.
    for (const speech of speeches.values()) if (speech.key > 0) {
      const speaker = all.find(person => person.ref === speech.key)
      if (speaker) speech.id = speaker.id
      else speeches.delete(speech.key)
    }
    // Still the same friend, under another number.
    if (chase.id !== null) chase.id = all.find(person => person.ref === chase.ref)?.id ?? chase.id
    return all
  }
  const find = (id: number) => people().find(person => person.id === id && !person.me)
  /** Whatever they were saying, and any walk with them. */
  const forget = (ref: number) => {
    speeches.delete(ref)
    if (chase.ref === ref) stopFollowing()
  }
  const note = (text: string, tone: 'good' | 'bad' | 'plain' = 'plain') => {
    bus.emit('say', { text, tone })
    return text
  }
  /** Mutes them either way, and never says that a report went out when it didn't. */
  const accuse = (ref: number, name: string, send: () => Sent, done: string) => {
    forget(ref)
    const sent = send()
    unsent = unsent.filter(one => one.ref !== ref)
    if (sent === 'too fast' || sent === 'alone') unsent.push({ ref, name, send: () => accuse(ref, name, send, done) })
    note(sent === 'sent' ? done
      : sent === 'too fast' ? `${name} is muted for you, but not reported yet. that was many reports at once, so send it again in a moment`
      : sent === 'alone' ? `${name} is muted for you, but the report didn't get out. send it again in a moment`
      : `nothing left to report. ${name} has gone, or has dropped that name`, sent === 'sent' ? 'plain' : 'bad')
    return sent
  }
  /** The smooth place someone is drawn at, or failing that the last one heard. */
  const at = (person: Person): { x: number; z: number; yaw: number } | null => {
    // Every hostel room is at the same spot on the map, so a position in one means nothing to anybody else.
    if (person.where === PRIVATE) return null
    const remote = remotes.get(person.id)
    if (remote) return { x: remote.position.x, z: remote.position.z, yaw: remote.yaw }
    return person.at.x || person.at.z ? { ...person.at, yaw: 0 } : null
  }

  const refusal = (person: Person | undefined, name = 'they') => {
    if (!person) return `${name} just left`
    if (social.isMuted(person.ref)) return 'you have muted them'
    if (person.closed) return `${person.name} would rather not be visited just now`
    if (person.where === PRIVATE) return `${person.name} is in their own room. knock later`
    if (!at(person)) return `${person.name} hasn't said where they are yet`
    return ''
  }

  const others = () => [...remotes.values()].map(({ position }) => position)

  /** Where to land beside someone and what to say about it, or only why not. */
  const landing = (person: Person): { spot: Point; look: Point; house: string | null; words: string } | string => {
    const friend = at(person)
    if (!friend) return `${person.name} hasn't said where they are yet`
    const look: Point = [friend.x, friend.z]
    const house = HOUSE[person.where] ?? null
    if (house) {
      const room = house === ROOM_ID ? ROOM : indoors.id === house ? indoors.room : null
      const spot = room && spotBeside(friend, { blocked: room.blocked, others: others(), near: 1.1, far: 3.2, open: house === ROOM_ID })
      return { spot: spot ?? [NaN, NaN], look, house, words: spot ? `there you are. ${person.name}, in person` : `${person.name} is in here somewhere` }
    }
    const blocked = (x: number, z: number, width: number) => solid(x, z, width)
    const keepOff = (x: number, z: number) => onPitch(x, z) || onHighway(x, z)
    const around = { blocked, keepOff, others: others() }
    const spot = spotBeside(friend, { ...around, keepOff: (x, z) => keepOff(x, z) || onRoad(x, z) }) ?? spotBeside(friend, around)
    if (spot) return { spot, look, house: null, words: `there you are. ${person.name}, in person` }
    const edge = spotOutside(friend, around)
    if (!edge) return `there is no room to stand near ${person.name}. try again in a moment`
    const place = onPitch(friend.x, friend.z) ? 'is on the pitch. you are at the edge of it' : onHighway(friend.x, friend.z) ? 'is out on the road. you are beside it' : 'is just over there'
    return { spot: edge, look, house: null, words: `${person.name} ${place}` }
  }
  /** The campus itself, whatever room we happen to be asking from. */
  const solid = (x: number, z: number, width: number) => stage.ground.blockedOutside?.(x, z, width) ?? stage.ground.blocked(x, z, width)

  /** The rooms start a little after the campus does, so an early visitor is let in as soon as there is a door. */
  let going: { house: string; instant: boolean; arrive?: { at: Point; look: Point }; left: number } | null = null
  const goIn = (house: string, instant: boolean, arrive?: { at: Point; look: Point }) => {
    going = { house, instant, arrive, left: 12 }
    knock(0)
  }
  const knock = (delta: number) => {
    if (!going) return
    if (indoors.id !== going.house) host.enter(going.house, going.instant, going.arrive)
    if (indoors.id === going.house) going = null
    else if ((going.left -= delta) <= 0) {
      going = null
      note('nobody has found the key to that room yet. try again in a minute', 'bad')
    }
  }

  const land = (id: number) => {
    const person = find(id)
    const no = refusal(person, 'they')
    if (no || !person) return note(no, 'bad')
    const found = landing(person)
    if (typeof found === 'string') return note(found, 'bad')
    const { spot, look, house, words } = found
    const known = Number.isFinite(spot[0])
    if (house) {
      if (host.inside === house && known) stage.place(spot, look)
      else if (host.inside !== house) goIn(house, true, known ? { at: spot, look } : undefined)
    } else if (host.inside) host.leave(true, { at: spot, look })
    else stage.place(spot, look)
    return note(words, 'good')
  }

  const goTo = (id: number) => {
    const person = find(id)
    const no = refusal(person)
    if (no || !person) return note(no, 'bad')
    if (hop) return ''
    const friend = at(person)
    if (friend && person.where === whereOf(indoors.id) && Math.hypot(friend.x - player.position.x, friend.z - player.position.z) < 4) {
      player.yaw = Math.atan2(player.position.x - friend.x, player.position.z - friend.z)
      return note(`${person.name} is right in front of you`)
    }
    stopFollowing()
    hop = { id, t: 0, landed: false }
    return ''
  }

  const stopFollowing = () => {
    if (chase.id === null) return
    chase.id = null
    chase.trail.length = 0
    const { stick } = player as Legs
    if (stick && stick.x === chase.set.x && stick.y === chase.set.y) stick.x = stick.y = 0
  }
  const follow = (id: number | null) => {
    if (id === null || chase.id === id) {
      stopFollowing()
      return ''
    }
    const person = find(id)
    const no = refusal(person)
    if (no || !person) return note(no, 'bad')
    const friend = at(person)
    if (!friend || person.where !== whereOf(indoors.id) || Math.hypot(friend.x - player.position.x, friend.z - player.position.z) > 40) return note(`${person.name} is too far to walk with. go to them first`, 'bad')
    stopFollowing()
    chase.id = id
    chase.ref = person.ref
    chase.stuck = 0
    chase.set.x = chase.set.y = 0
    return note(`walking with ${person.name}. move to stop`)
  }

  /** Walks where the friend walked, so there is always a way through. */
  const walkAlong = (delta: number) => {
    const { id, trail, set } = chase
    if (id === null || hop) return
    const legs = player as Legs
    const friend = remotes.get(id)
    if (!legs.stick) return stopFollowing()
    // Any push that isn't ours means that the player has somewhere else to be.
    if (Math.abs(legs.stick.x - set.x) + Math.abs(legs.stick.y - set.y) > 0.01) return stopFollowing()
    if (!friend) {
      stopFollowing()
      return void note('they have gone where you can\'t follow')
    }
    const { x, z } = friend.position
    const end = trail[trail.length - 1] ?? [player.position.x, player.position.z]
    const moved = Math.hypot(x - end[0], z - end[1])
    if (trail.length && moved > LEAP) {
      stopFollowing()
      return void note(`${friend.name} hopped off somewhere`)
    }
    if (moved > 0.7 || !trail.length) trail.push([x, z])
    if (trail.length > 400) trail.shift()
    const [px, pz] = [player.position.x, player.position.z]
    const gap = Math.hypot(x - px, z - pz)
    while (trail.length > 1 && Math.hypot(trail[0][0] - px, trail[0][1] - pz) < 0.9) trail.shift()
    // Cut a corner when the friend is close and nothing is in between.
    const [tx, tz] = gap < 5 || trail.length < 2 ? [x, z] : trail[0]
    const going = gap > KEEP_UP
    const wish = Math.atan2(px - tx, pz - tz)
    player.yaw += wrap(wish - player.yaw) * (1 - Math.exp(-delta * (going ? 5 : 2.5)))
    const push = going ? (friend.speed > 5 || gap > 9 ? 1 : Math.min(0.94, 0.3 + (gap - KEEP_UP) * 0.35)) : 0
    // Looking down from above, up is north whichever way you face.
    set.x = player.view === 'above' ? -Math.sin(player.yaw) * push : 0
    set.y = player.view === 'above' ? Math.cos(player.yaw) * push : push
    legs.stick.x = set.x
    legs.stick.y = set.y
    chase.stuck = going && player.speed < 0.4 ? chase.stuck + delta : 0
    if (chase.stuck > 3.5) {
      stopFollowing()
      note('lost them. blame the hedge')
    }
  }

  const keys = (event: KeyboardEvent) => {
    if (chase.id === null || !(event.code in WALKING)) return
    if (event.target instanceof HTMLElement && event.target.closest('input, textarea')) return
    stopFollowing()
  }
  if (typeof window !== 'undefined') window.addEventListener('keydown', keys)

  const hear = (line: Line) => {
    if (social.isMuted(line.ref)) return
    const key = line.ref ?? 0
    speeches.set(key, { key, id: line.from, text: line.text, until: stage.time + lasts(line.text), from: stage.time, at: null, loud: line.reach === 'all' })
    if (!line.mine) unread++
    for (const listener of listeners) listener(line)
  }
  const cleanups = [
    social.onLine(hear),
    social.onPeople(() => void people()),
    social.onNudge((from, kind) => {
      const words = ['waves at you', '', '', '', 'has kept you a seat', '', 'says follow me'][kind]
      if (!words) return
      note(`${from.name} ${words}`, 'good')
      if (kind === 0) speeches.set(from.ref, { key: from.ref, id: from.id, text: 'hi', until: stage.time + 3, from: stage.time, at: null, loud: false })
    }),
    () => typeof window !== 'undefined' && window.removeEventListener('keydown', keys),
  ]
  people()

  /** Puts something over the view. False when it is behind the camera. */
  const project = (point: THREE.Vector3) => {
    v.copy(point).project(camera)
    return v.z < 1
  }
  const above = (remote: Remote) => ahead.copy(remote.position).setY(remote.position.y + (player.view === 'first' ? 2.18 : 2.24))

  const drawBubbles = () => {
    bubbles.length = 0
    for (const [key, speech] of speeches) if (stage.time > speech.until) speeches.delete(key)
    if (!speeches.size || where === PRIVATE) return
    const near: { speech: Speech; away: number }[] = []
    for (const speech of speeches.values()) {
      const remote = remotes.get(speech.id)
      const point = speech.at ?? (remote ? above(remote) : speech.id === me && player.view !== 'first' ? ahead.copy(player.position).setY(player.position.y + player.lift + 2.2) : null)
      if (!point) continue
      const away = point.distanceTo(camera.position)
      if (away < (speech.loud ? HEARD.all : HEARD.near)) near.push({ speech, away })
    }
    near.sort((a, b) => a.away - b.away)
    for (const { speech, away } of near) {
      if (bubbles.length === BUBBLES) break
      const remote = remotes.get(speech.id)
      const point = speech.at ?? (remote ? above(remote) : ahead.copy(player.position).setY(player.position.y + player.lift + 2.2))
      if (!project(point) || Math.abs(v.x) > 1.05 || v.y < -1 || v.y > 1.5) continue
      const bubble = spareBubbles[bubbles.length]
      bubble.key = speech.key
      bubble.text = speech.text
      bubble.x = (v.x + 1) / 2
      bubble.y = (1 - v.y) / 2
      bubble.size = THREE.MathUtils.clamp(1.12 - away / 55, 0.72, 1)
      bubble.fade = Math.min(smooth(stage.time, speech.from, speech.from + 0.18), smooth(speech.until - stage.time, 0, 0.7))
      bubbles.push(bubble)
    }
  }

  /** Friends to keep an eye on: whoever you walk with, and everyone on a private campus. */
  const drawPointers = () => {
    pointers.length = 0
    const party = social.party().private
    if ((!party && chase.id === null) || !player.enabled || indoors.hidden || where === PRIVATE) return
    for (const remote of remotes.values()) {
      if (pointers.length === POINTERS) break
      if (!party && remote.id !== chase.id) continue
      const metres = Math.hypot(remote.position.x - player.position.x, remote.position.z - player.position.z)
      // Closer than this their own name tag does the job, as long as you are looking at them.
      const shown = project(above(remote))
      const inView = shown && Math.abs(v.x) < 0.94 && Math.abs(v.y) < 0.9
      if (inView && metres < 32) continue
      const pointer = sparePointers[pointers.length]
      pointer.key = remote.id
      pointer.name = remote.name
      pointer.metres = metres
      if (inView) {
        pointer.x = (v.x + 1) / 2
        pointer.y = (1 - v.y) / 2
        pointer.turn = null
      } else {
        // Behind you everything is mirrored; which side to turn to is all that matters.
        const turn = wrap(Math.atan2(player.position.x - remote.position.x, player.position.z - remote.position.z) - player.yaw)
        const side = -Math.sign(turn) || 1
        pointer.turn = Math.abs(turn) > 2.6 ? Math.PI / 2 : side > 0 ? 0 : Math.PI
        pointer.x = pointer.turn === Math.PI / 2 ? 0.5 - Math.sin(turn) * 0.3 : side > 0 ? 1 : 0
        pointer.y = pointer.turn === Math.PI / 2 ? 1 : 0.46
      }
      pointers.push(pointer)
    }
  }

  const meet = () => {
    if (!player.enabled || hop) return
    if (landed < 0) landed = stage.time
    // Gone indoors already: they have their own plans.
    if (where !== 'campus') return void (meeting = false)
    // Everyone starts from the same spot at the gate, so step aside for whoever is there already.
    if (stage.time - landed < 1.5 && player.speed < 0.2) for (const other of remotes.values()) {
      if (Math.hypot(other.position.x - player.position.x, other.position.z - player.position.z) > 0.7) continue
      const spot = spotBeside({ x: other.position.x, z: other.position.z, yaw: player.yaw + Math.PI / 2 }, { blocked: solid, others: others(), near: 1.1, far: 3 })
      if (spot) stage.place(spot, [spot[0] - Math.sin(player.yaw) * 10, spot[1] - Math.cos(player.yaw) * 10])
      break
    }
    if (!meeting) return
    if (stage.time - landed > 25) meeting = false
    if (stage.time - landed < 1.2 || !social.party().private) return
    const friends = people().filter(person => !person.me && !refusal(person))
    if (!friends.length) return
    meeting = false
    const nearest = friends.map(person => ({ person, away: Math.hypot(at(person)!.x - player.position.x, at(person)!.z - player.position.z) })).sort((a, b) => a.away - b.away)[0]
    if (nearest.away > 25) goTo(nearest.person.id)
    else note(`${nearest.person.name} is here`, 'good')
  }

  return {
    social,
    neighbours() {
      const lines = social.lines()
      return people().filter(person => !person.me).map((person): Neighbour => {
        const spot = at(person)
        const quiet = social.isMuted(person.ref)
        const metres = spot && where !== PRIVATE && !quiet ? Math.hypot(spot.x - player.position.x, spot.z - player.position.z) : -1
        return {
          ...person, metres, muted: quiet, followed: chase.id === person.id,
          words: quiet ? 'muted' : tell(spot ?? person.at, person.where), far: metres < 0 ? '' : howFar(metres),
          visit: refusal(person), said: lines.findLast?.(line => line.ref === person.ref) ?? null,
        }
      }).sort((a, b) => Number(a.muted) - Number(b.muted) || (a.metres < 0 ? 1e9 : a.metres) - (b.metres < 0 ? 1e9 : b.metres))
    },
    goTo, follow,
    get following() {
      return chase.id
    },
    wave(id) {
      const person = find(id)
      if (!person) return note('they just left', 'bad')
      if (!player.riding) {
        player.emote = 0
        player.emoteAt = stage.time
        bus.emit('emote', { index: 0 })
      }
      const sent = social.nudge(id, 0)
      return note(sent === 'sent' ? `you wave at ${person.name}` : sent === 'too fast' ? 'your arm is tired' : `${person.name} didn't see it`)
    },
    toRoom() {
      if (indoors.id === ROOM_ID) return
      stopFollowing()
      if (host.inside) host.leave(true)
      goIn(ROOM_ID, false)
    },
    get closed() {
      return closed
    },
    setClosed(next) {
      closed = next
      remember('closed', closed)
      social.setClosed(closed)
    },
    mute({ ref, name }) {
      if (ref === undefined) return
      forget(ref)
      social.mute(ref)
      note(`${name} is muted for you. they won't be told`)
    },
    get muted() {
      return social.muted()
    },
    report(line) {
      return line.ref === undefined ? 'not allowed' : accuse(line.ref, line.name, () => social.report(line), `${line.name} is reported, and muted for you`)
    },
    reportVoice({ ref, name }) {
      return accuse(ref, name, () => social.reportName(ref), `${name} is reported for what they said, and muted for you`)
    },
    reportName({ ref, name }) {
      return accuse(ref, name, () => social.reportName(ref), `${name} is reported for that name, and muted for you`)
    },
    get unsent() {
      return unsent
    },
    reportAgain(ref) {
      unsent.find(one => one.ref === ref)?.send()
    },
    say(text, reach) {
      return social.say(text, reach)
    },
    speak(key, text, point) {
      // Regulars are numbered below zero, so they can never be mistaken for a person.
      const id = -1 - Math.abs(key)
      speeches.set(id, { key: id, id, text, until: stage.time + lasts(text), from: stage.time, at: point, loud: false })
    },
    onHeard(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    bubbles, pointers,
    get hop() {
      if (!hop) return 0
      return hop.landed ? 1 - smooth(hop.t, HOP.out, HOP.out + HOP.in) : smooth(hop.t, 0, HOP.out)
    },
    get unread() {
      return unread
    },
    seen() {
      unread = 0
    },
    update(delta) {
      const { code } = social.party()
      if (code && code !== campusCode) {
        // Another campus has other people under the same numbers.
        if (campusCode) {
          speeches.clear()
          stopFollowing()
          unread = 0
          unsent = []
        }
        campusCode = code
      }
      const now = whereOf(indoors.id)
      if (now !== where) {
        if (where !== null) stopFollowing()
        where = now
        social.setWhere(now)
      }
      if (hop) {
        hop.t += Math.min(delta, 0.1)
        if (!hop.landed && hop.t >= HOP.out) {
          hop.landed = true
          land(hop.id)
        } else if (hop.t > HOP.out + HOP.in) hop = null
      }
      knock(delta)
      meet()
      walkAlong(delta)
      drawBubbles()
      drawPointers()
    },
    dispose() {
      stopFollowing()
      for (const cleanup of cleanups) cleanup()
      listeners.clear()
    },
  }
}
