import * as THREE from 'three'
import { packAvatar, randomAvatar } from '../ssn-live/avatar'
import { nameOf as visitorName, NUDGES } from '../ssn-live/protocol'
import type { Social } from '../ssn-live/social'
import { codesOf } from './controls-keys'
import { directory } from './directory'
import { clearNear } from './footing'
import { createBeat } from './games-beat'
import { createWay, EDGE, MOVES, pullIn, type Ways } from './games-bots'
import { Feet } from './games-feet'
import { createGhost } from './games-ghost'
import { createLink } from './games-link'
import { createLook, NEEDS } from './games-look'
import { along, beside, further, guide, PACE, PRIX, ROUND_FLAGS, tucked } from './games-prix'
import { FLAG, has, isBot, LASTS, type GameId, type Round } from './games-round'
import {
  ACCUSE, beatAt, CARRY, cardOf, carrierOf, decoys, HIDING, legLeft, legLimit, onHold, playing, POINT, PROPS, routineOf, RULES, secondsIn, SIT, START, tempoOf, timetable, type Beat, type Body, type Land,
} from './games-rules'
import { createScene } from './games-scene'
import { Session, startOf } from './games-session'
import { sayWhat } from './games-words'
import { random } from './geo'
import { indoors } from './interior-room'
import { hush } from './music-engine'
import { FLOOR } from './music-place'
import type { People } from './people'
import { GARDEN, TOWER } from './places'
import { purseOf } from './purse'
import type { Ride } from './rides'
import { roomsOf } from './semester'
import { shopAt } from './shop-spots'
import type { Prompt, Remote, Stage, System, Tag, View } from './stage'
import type { Point } from './types'
import { createVehicle } from './vehicles'
import { Walker, type Mount } from './walker'

const GHOST = 59_000
/** Slow enough to count as standing still. Nothing, exactly, would be a division somewhere. */
const STILL = 0.001
/** How often the score is kept and the bots think, in seconds. Between times they are only drawn moving. */
const TURN = 1 / 31
const IDLE = 0.2
/** Chalk circles further away than this are not worth drawing. */
const SEEN = 110
/** Closer to it than this, the arrow points straight at the door. */
const NEARLY = 14
const PLACES_TO_START: readonly GameId[] = ['lock', 'panic', 'hide', 'race', 'dance', 'monkey', 'prix']
/** What each of the races is ridden on. The other games are played on foot. */
const RIDDEN: Partial<Record<GameId, Mount>> = { race: 'cycle', prix: 'scooter' }
/** How long being out of the wind lasts once you pull out to pass, in seconds. */
const SLING = 1.1
const [PLAY_TOGETHER, RACE_ME] = [NUDGES.indexOf('play together'), NUDGES.indexOf('race me')]
const ASKED_FOR = 20
/** How long one no lasts. */
const NO = 60
const CARD = 45
/** Long enough to read the card, and far enough to have gone off to do something else. */
const [READ, OFF] = [8, 20]
/** How long there is to mean it, having asked once to leave a race. */
const SURE = 4
/** Nearer than anything else can be: during a game, the button is the game's. */
const MINE = -1

export type GamesOptions = {
  /** Anything else the player might be in the middle of, dropped when a game starts. */
  before?: () => void
  /** True while they are in the middle of something that ends a game: a cricket match. */
  busy?: () => boolean
  /** True while a semester is on. It keeps nobody from being invited, but they are asked before it is dropped. */
  studying?: () => boolean
  /** Where the player's cycle or scooter comes from in a race. Without it they still ride, on faith. */
  rides?: () => { rides: Ride[]; readonly mine: Ride | null; adopt: (ride: Ride) => void } | undefined
  /** Keeps the buses and the staff cars off the college roads while there is a race on them. */
  closeRoad?: (closed: boolean) => void
  /** Whether the visitor has the sound on. */
  sounding?: () => boolean
  /** For the dance off: a few people to dance along at the edges, and the beat to keep them on, 0 to 1. */
  gather?: People['gather']
  pulse?: People['dance']
  /** The paths of the campus, once they have been learned, so the bots don't run into the library. */
  ways?: () => Ways
}

/** Everything the page needs to draw the game in progress. */
export type GameView = {
  game: GameId
  title: string
  phase: Round['phase']
  /** Seconds left of this phase, or of this class in attendance panic, and how many there were to begin with. */
  left: number
  of: number
  line: string
  /** Where to go, for the arrow. */
  target: Point | null
  people: number
  /** It waits for the word to go, so there are no seconds to count. */
  held: boolean
  /** Started by me, so I may start it early. */
  mine: boolean
  /** Eyes covered: seconds until the seeker may look. */
  covered: number
  /** What I am hiding as, while that can still be changed. */
  guise: number | null
  dancing: boolean
}
/** A game somebody else would like us in: one they have started, or one they have asked us for. */
export type Invite = {
  game: GameId
  title: string
  /** Whose idea it was. */
  from: string
  /** The round to join, or null when saying yes starts one. */
  round: number | null
  people: number
  /** It hasn't begun yet. */
  gathering: boolean
  /** Whole seconds until it starts, or null when it waits for the word to go, when it has started already or is waiting for us. */
  left: number | null
}
/** The dance as it stands: the beat it is on, the steps, and how the last one went. */
export type Dancing = { beat: number; steps: readonly Beat[]; marked: (beat: number) => number | null; word: string; since: number }

function landOf(stage: Stage): Land {
  const rooms = roomsOf(directory(stage.campus))
  const { x, z } = shopAt('snowcube')
  const names = ['cse', 'it', 'annexe', 'ece', 'cdc', 'admin', 'library'] as const
  return {
    rooms: names.map(id => ({ name: rooms[id].name, at: clearNear(stage, ...rooms[id].at) })),
    shop: clearNear(stage, x + 6, z),
    // The way in to the theatre lawn, so the last few steps are open ground.
    feast: clearNear(stage, FLOOR.at[0] - 5.5, FLOOR.at[1] - 5.5),
    stage: FLOOR.at,
  }
}

export type Games = System & {
  readonly session: Session
  readonly feet: Feet
  readonly land: Land
  /** The game in progress, or null. */
  view: () => GameView | null
  /** What someone is called, bots included. */
  nameOf: (name: number) => string
  /** The one invitation worth showing right now. */
  readonly invite: Invite | null
  /** Says yes to it, or not now. */
  answer: (yes: boolean) => void
  /** Every game that can still be joined, ours not included. */
  offers: () => Invite[]
  dance: () => Dancing | null
  /** True while a game is on or its card is up, when nobody else should be offering a seat or a semester. */
  readonly holding: boolean
  /** Who is being a thing at the moment, by their number in `stage.remotes`. Nothing should point at them. */
  readonly hiding: ReadonlySet<number>
  /** False when now is not the time: indoors, or already playing. */
  begin: (game: GameId) => boolean
  join: (round: Round) => boolean
  again: () => boolean
  leave: () => void
  /** The same for a key or a button: in a race the first press only asks. */
  out: () => void
  /** Who to ask before a semester is dropped for a game. They run `go` once the answer is yes. Without anybody to ask it is dropped. */
  askFirst: (ask: ((go: () => void) => void) | null) => void
  press: (step: number) => void
  hideAs: (prop: number) => void
  /** Told when a round I was in ends. */
  onOver: (listener: (round: Round, me: number) => void) => () => void
}

/** Seven games for one to eight people. The rules are in games-rules.ts, who keeps score in games-session.ts; this is the campus side of it. */
export function createGames(stage: Stage, live: () => Social | null, options: GamesOptions = {}): Games {
  const { player, bus, remotes } = stage
  const walker = player instanceof Walker ? player : null
  const land = landOf(stage)
  const scene = createScene(stage)
  const ghosts: Partial<Record<GameId, ReturnType<typeof createGhost>>> = { race: createGhost(), prix: createGhost('games-ghost-prix') }
  const feet = new Feet()
  const beat = createBeat()
  const connection = createLink(live, () => stage.now())
  const { link } = connection
  const listeners = new Set<(round: Round, me: number) => void>()
  const say = (text: string, tone: 'good' | 'bad' | 'plain' = 'plain') => bus.emit('say', { text, tone })
  const height = (x: number, z: number) => stage.ground.heightAt(x, z)
  const ghostly: Remote = { id: GHOST, name: 'you, at your best', look: packAvatar(randomAvatar(random(9))), position: new THREE.Vector3(), yaw: 0, speed: 0, riding: 'cycle', emote: -1, emoteAt: 0 }

  let kept: View | null = null
  let slowed = false
  let bike: Ride | null = null
  let riding: Mount | null = null
  /** Until when the last person in front is still worth something. */
  let tow = 0
  /** The round I have been put in my place for. */
  let placed = -1
  let astray = 0
  /** The next bit of path towards wherever I should be, for the arrow: straight at it is often straight at a wall. */
  let lead: Point | null = null
  /** When the card at the end puts itself away. */
  let shut = 0
  const ended = new THREE.Vector3()
  let asked: { who: number; game: GameId; until: number } | null = null
  let invite: Invite | null = null
  /** People we said no to, and until when they need not ask again. */
  const declined = new Map<string, number>()
  const refused = (name: string) => (declined.get(name) ?? 0) > stage.time
  /** What was last said about me, so a change is said once. */
  const last = { flags: 0, carrier: -1, bites: 0, found: 0, class: '', lap: 0, count: 0 }
  /** Sends the people watching home. */
  let fans: (() => void)[] = []

  const nameOf = (name: number) => session.nameless(name) ?? (name === session.me ? 'you' : connection.called(name) ?? visitorName(name))

  const goHome = () => {
    for (const send of fans) send()
    fans = []
  }
  /** A few people either side of the dancers, where they are in nobody's way. */
  const goDancing = () => {
    const [x, z] = land.stage
    for (const side of [-1, 1]) {
      const send = options.gather?.([x + side * 5.6, z - side * 5.6], 2.4, stage.tier === 'low' ? 2 : 4, 'dance', land.stage)
      if (typeof send === 'function') fans.push(send)
    }
  }

  /** People just past the line, on the verge either side, where the whole grid can see them. */
  const goCheering = () => {
    for (const side of [-1, 1]) {
      const send = options.gather?.(beside(7, side * 7), 2.4, stage.tier === 'low' ? 3 : 6, 'dance', beside(4, 0))
      if (typeof send === 'function') fans.push(send)
    }
  }

  const over = (round: Round) => {
    const { row } = session
    release()
    shut = stage.time + CARD
    ended.copy(player.position)
    if (!row) return
    if (has(row, FLAG.done) && ghosts[round.game]?.keep(row.b / 100)) say('your quickest yet. it will be waiting for you next time', 'good')
    const first = cardOf(round).rows[0]?.name === row.name
    bus.emit('crowd', { mood: first || has(row, FLAG.won) ? 'cheer' : 'groan' })
    purseOf(stage).earn(first ? 4 : 2)
    for (const listener of listeners) listener(round, row.name)
  }

  /** Everyone to their places. */
  const ready = (round: Round) => {
    placed = round.id
    options.before?.()
    asked = null
    goHome()
    const { row } = session
    const { at, look } = startOf(round, Math.max(0, row ? round.rows.indexOf(row) : 0), land)
    if (player.riding) walker?.alight()
    const steed = RIDDEN[round.game]
    stage.place(steed ? at : clearNear(stage, ...at), look)
    feet.follow(round)
    ghosts[round.game]?.clear()
    tow = 0
    Object.assign(last, { flags: row?.flags ?? 0, carrier: round.a, bites: round.b, found: 0, class: '', lap: 0, count: 0 })
    if (round.game === 'dance') {
      watch('third')
      goDancing()
    }
    if (round.game === 'prix') {
      options.closeRoad?.(true)
      goCheering()
    }
    if (steed) mount(steed, at, look)
    if (session.bots.size && round.game === 'monkey') way(land.feast, ...at)
    if (session.bots.size && round.game === 'panic') way(land.rooms[timetable(round.seed, land)[0]].at, ...at)
    // The line at the top has the rest of it.
    const { brief } = RULES[round.game]
    if (round.game !== 'dance') say(row && has(row, FLAG.it) ? brief.it ?? brief.rest : brief.tip ?? brief.rest)
  }

  const way = createWay(() => options.ways?.(), stage.ground.blocked)
  const session = new Session(link, land, stage.ground.blocked, {
    phase(round) {
      if (round.phase === 'ready' || (round.phase === 'play' && placed !== round.id)) ready(round)
      if (round.phase === 'play') bus.emit('bell')
      else if (round.phase === 'end') over(round)
    },
    say: text => say(text),
    way,
  })

  const watch = (view: View) => {
    kept ??= player.view
    player.view = view
  }
  const unwatch = () => {
    if (kept) player.view = kept
    kept = null
  }
  /** Gives back everything a game borrowed. */
  function release() {
    if (riding && player.riding === riding) walker?.alight()
    riding = null
    if (walker) {
      walker.racing = 0
      walker.guide = null
    }
    if (slowed) player.pace = 1
    slowed = false
    unwatch()
    if (player.emote === SIT) player.emote = -1
    remotes.delete(GHOST)
    beat.stop()
    placed = -1
    astray = 0
  }

  // The races

  /** On the line, on a cycle or a scooter of our own. Last time's is left where it was until now. */
  const mount = (kind: Mount, [x, z]: Point, [lx, lz]: Point) => {
    if (!walker) return
    const yaw = Math.atan2(-(lx - x), -(lz - z))
    if (player.riding !== kind) bus.emit('ride', { kind })
    walker.board(kind, x, z, yaw)
    riding = kind
    const garage = options.rides?.()
    if (!garage || !Array.isArray(garage.rides) || (bike?.kind === kind && garage.mine === bike)) return
    if (garage.mine) garage.mine.taken = false
    if (bike) garage.rides.splice(garage.rides.indexOf(bike), 1)
    bike = { ...createVehicle(kind, '#b5402f', '#33475b'), kind, racked: false, taken: true, goal: null, crew: false, x, z, yaw, y: height(x, z) }
    garage.rides.push(bike)
    garage.adopt(bike)
  }
  const remount: Prompt = {
    text: '', distance: MINE, run() {
      const { yaw, position: { x, z } } = player
      const kind = session.round && RIDDEN[session.round.game]
      if (kind) mount(kind, [x, z], [x - Math.sin(yaw), z - Math.cos(yaw)])
    },
  }
  /** Close behind somebody there is less wind. It lasts just long enough to pull out and pass them. */
  const draught = (round: Round) => {
    for (const { name } of playing(round)) {
      const other = name === session.me ? null : placeOf(name)
      if (other && tucked({ x: player.position.x, z: player.position.z, yaw: player.yaw, speed: player.speed }, other)) tow = stage.time + SLING
    }
    return stage.time < tow ? PACE.tow : PACE.alone
  }
  const race = (kind: Mount, round: Round, waiting: boolean) => {
    const { row } = session
    const ghost = ghosts[round.game]
    if (!walker || !row || !ghost) return
    if (waiting) {
      // Held on the line: getting on again every frame costs nothing and lets nobody creep.
      const { at, look } = startOf(round, round.rows.indexOf(row), land)
      return mount(kind, at, look)
    }
    if (round.game === 'prix') {
      walker.racing = has(row, FLAG.done) ? 0 : draught(round)
      walker.guide = guide
    }
    if (player.riding !== kind && !has(row, FLAG.done)) {
      remount.text = `back on the ${kind}`
      stage.offer(remount)
    }
    const seconds = secondsIn(round, link.now())
    if (!has(row, FLAG.done)) ghost.record(seconds, [player.position.x, player.position.z])
    const past = ghost.at(seconds)
    // Neck and neck with yourself is a very close view of your own elbow.
    if (!past || Math.hypot(past.x - player.position.x, past.z - player.position.z) < 2.4) return void remotes.delete(GHOST)
    ghostly.position.set(past.x, height(past.x, past.z), past.z)
    ghostly.yaw = past.yaw
    ghostly.speed = past.speed
    ghostly.riding = kind
    remotes.set(GHOST, ghostly)
  }

  // How everyone looks to the rules

  /** How far on we have moved each rider from where they were last seen. It changes smoothly, whatever the line does. */
  const moved = new Map<number, { x: number; z: number; yaw: number }>()
  /** Half a second at racing speed is seven metres, and everybody would think they were in front. So show riders where they are by now. */
  stage.foresee = (remote, old, delta) => {
    const { round } = session
    if (round?.game !== 'prix' || round.phase === 'gather' || remote.riding !== 'scooter' || !round.rows.some(row => row.name === remote.id - 1)) return void moved.delete(remote.id)
    const { position: { x, z }, yaw, speed } = remote
    const there = further({ x, z, yaw, speed }, old)
    let by = moved.get(remote.id)
    if (!by) moved.set(remote.id, by = { x: 0, z: 0, yaw: 0 })
    const ease = 1 - Math.exp(-delta * 9)
    by.x += (there.x - x - by.x) * ease
    by.z += (there.z - z - by.z) * ease
    by.yaw += (there.yaw - yaw - by.yaw) * ease
    remote.position.set(x + by.x, height(x + by.x, z + by.z), z + by.z)
    remote.yaw = yaw + by.yaw
  }

  const bodies = new Map<number, Body>()
  const bodyOf = (name: number, { x, z }: THREE.Vector3, from: { yaw: number; speed: number; emote: number; emoteAt: number }) => {
    let body = bodies.get(name)
    if (!body) bodies.set(name, body = { x, z, yaw: 0, speed: 0, emote: -1, emoteAt: 0 })
    body.x = x
    body.z = z
    body.yaw = from.yaw
    body.speed = from.speed
    body.emote = from.emote
    body.emoteAt = from.emoteAt
    return body
  }
  const eyes = (name: number): Body | null => {
    if (name === session.me) return bodyOf(name, player.position, player)
    const remote = remotes.get(name + 1)
    return remote ? bodyOf(name, remote.position, remote) : null
  }
  const placeOf = (name: number) => session.bots.get(name) ?? eyes(name)
  const look = createLook({ stage, scene, land, now: link.now, me: () => session.me, placeOf, nameOf, troop: () => session.troop })

  const showBots = (delta: number) => {
    const close = 1 - Math.exp(-delta * 20)
    for (const [id, bot] of session.bots) {
      let remote = remotes.get(id)
      if (!remote) {
        remote = { id, name: nameOf(id), look: packAvatar(randomAvatar(random(id * 77))), position: new THREE.Vector3(bot.x, 0, bot.z), yaw: bot.yaw, speed: 0, riding: null, emote: -1, emoteAt: 0 }
        remotes.set(id, remote)
      }
      const { position } = remote
      // They think less often than they are drawn, so ease between one thought and the next.
      const far = Math.abs(bot.x - position.x) + Math.abs(bot.z - position.z) > 6
      position.x += (bot.x - position.x) * (far ? 1 : close)
      position.z += (bot.z - position.z) * (far ? 1 : close)
      position.y = height(position.x, position.z)
      remote.yaw = bot.yaw
      remote.speed = bot.speed
      remote.emote = bot.emote
      remote.emoteAt = bot.emote < 0 ? 0 : stage.time - (link.now() - bot.emoteAt) / 1000
      remote.riding = (session.round && RIDDEN[session.round.game]) ?? null
    }
    for (const id of remotes.keys()) if (isBot(id) && !session.bots.has(id)) remotes.delete(id)
  }

  // What the game does to the player

  const hold = (pace: number) => {
    player.pace = pace
    slowed = true
  }
  /** Keeps people inside the chalk. False once somebody has clearly gone to do something else. */
  const fence = (round: Round, delta: number) => {
    const edge = EDGE[round.game]
    if (!edge) return true
    const { position } = player
    if (Math.hypot(position.x - edge.at[0], position.z - edge.at[1]) > edge.radius + 12) return (astray += delta) < 4
    astray = 0
    pullIn(position, edge)
    return true
  }
  const gesture = (emote: number) => {
    player.emote = emote
    player.emoteAt = stage.time
    bus.emit('emote', { index: emote })
  }
  const settle: Prompt = { text: '', distance: MINE, run: () => gesture(SIT) }

  let around: { id: number; list: ReturnType<typeof decoys> } = { id: -1, list: [] }
  /** What the seeker is standing by: a thing, or somebody being one. */
  const suspect = { kind: -1, real: false }
  let accused: { at: number; kind: number; real: boolean } | null = null
  const accuse: Prompt = {
    text: '', distance: MINE, run() {
      gesture(POINT)
      accused = { at: stage.time, ...suspect }
    },
  }
  const seek = (round: Round) => {
    if (accused) {
      if (stage.time - accused.at < 0.8) return
      // Being right is announced when the referee agrees.
      if (!accused.real) say(['a bin. a real one', 'a hedge. just a hedge', 'a stone ball. it has always been there'][accused.kind], 'bad')
      accused = null
    }
    const { x, z } = player.position
    if (around.id !== round.seed) around = { id: round.seed, list: decoys(round) }
    suspect.kind = -1
    let near = ACCUSE
    for (const thing of around.list) {
      const away = Math.hypot(thing.x - x, thing.z - z)
      if (away >= near) continue
      near = away
      suspect.kind = thing.kind
      suspect.real = false
    }
    for (const row of round.rows) {
      if (!has(row, FLAG.prop) || has(row, FLAG.gone)) continue
      const body = placeOf(row.name)
      const away = body ? Math.hypot(body.x - x, body.z - z) : Infinity
      if (away >= near) continue
      near = away
      suspect.kind = row.a
      suspect.real = true
    }
    if (suspect.kind < 0) return
    accuse.text = `point at the ${PROPS[suspect.kind] ?? 'bin'}`
    stage.offer(accuse)
  }

  const rule = (round: Round, delta: number) => {
    const { row } = session
    const waiting = round.phase === 'ready'
    if (!row || (round.phase !== 'play' && !waiting)) return
    if (!fence(round, delta)) {
      leave()
      return say('you wandered off, so that is you out of the game')
    }
    const alone = session.bots.size > 0
    switch (round.game) {
      case 'lock': {
        const catcher = has(row, FLAG.it)
        // The catchers give the runners a moment. Bots are on foot like anyone else, so alone everyone is a little slower.
        hold(waiting || has(row, FLAG.done) || (catcher && secondsIn(round, link.now()) < 2) ? STILL : (catcher ? 1 : 0.92) * (alone ? 0.84 : 1))
        break
      }
      case 'hide': {
        const seeker = has(row, FLAG.it)
        hold(waiting || (seeker && !round.a) ? STILL : alone ? 0.85 : 1)
        if (waiting) break
        if (seeker) {
          if (round.a) seek(round)
        } else if (!has(row, FLAG.done)) {
          // From outside, or being a bin would look like nothing at all.
          if (player.emote === SIT) watch('third')
          else if (player.speed < 1) {
            settle.text = `be a ${PROPS[row.a] ?? 'bin'}`
            stage.offer(settle)
          }
        } else unwatch()
        break
      }
      case 'race': case 'prix':
        race(RIDDEN[round.game]!, round, waiting)
        break
      case 'panic':
        hold(waiting || round.b ? STILL : 0.92)
        break
      case 'dance':
        hold(waiting ? STILL : 0.3)
        // A song from the jukebox is louder than we are, and the crowd goes with that.
        if (waiting || hush.level > 0.2) break
        options.pulse?.((1 - (beatAt(round, link.now()) % 1)) ** 2)
        if (options.sounding?.() === true) beat.play(beatAt(round, link.now()), tempoOf(round) / 60, routineOf(round.seed))
        break
      case 'monkey':
        hold(waiting ? STILL : carrierOf(round) === row ? CARRY : alone ? 0.86 : 0.95)
    }
  }

  /** Says once what has just happened to me. */
  const notice = (round: Round) => {
    const { row } = session
    if (row && round.phase === 'ready' && round.game === 'prix') {
      // Three, two, one. The bell is go.
      const left = Math.ceil(LASTS.ready / 1000 - secondsIn(round, link.now()))
      if (left !== last.count && left > 0 && left < 4) bus.emit('sound', { kind: 'clink', at: player.position })
      last.count = left
    }
    if (!row || round.phase !== 'play') return
    const now = (flag: number) => has(row, flag) && !(last.flags & flag)
    const no = (flag: number) => !has(row, flag) && (last.flags & flag) !== 0
    if (round.game === 'lock') {
      if (now(FLAG.it)) say('the lock is yours now. go and touch someone', 'bad')
      else if (no(FLAG.it)) say('somebody else has the lock. run', 'good')
      else if (now(FLAG.done)) say('locked. a friend can let you out', 'bad')
      else if (no(FLAG.done)) say('unlocked. off you go', 'good')
    } else if (round.game === 'hide' && now(FLAG.done)) say(`found, as a ${PROPS[row.a] ?? 'bin'}. it was a good ${PROPS[row.a] ?? 'bin'}`, 'bad')
    else if (round.game === 'panic') {
      const key = `${round.a} ${round.b}`
      if (round.b && key !== last.class && !has(row, FLAG.done)) say('absent. they have already closed the register', 'bad')
      if (round.b && key !== last.class) bus.emit('bell')
      last.class = key
    } else if (round.game === 'monkey') {
      const carrier = carrierOf(round)
      const at = carrier && remotes.get(isBot(carrier.name) ? carrier.name : carrier.name + 1)?.position
      if (round.b < last.bites) {
        bus.emit('sound', { kind: 'crunch', at: at ?? player.position })
        if (carrier === row) say(round.b ? `a monkey has had some. ${round.b} ${round.b === 1 ? 'bite' : 'bites'} left` : 'and that was the last of it', 'bad')
      }
      if (round.a !== last.carrier) {
        if (carrier === row) say('you have the snack. go', 'good')
        else if (round.rows[last.carrier] === row && carrier) say(`${nameOf(carrier.name)} has your snack`, 'bad')
      }
      last.carrier = round.a
      last.bites = round.b
    }
    if (round.game === 'prix') {
      const lap = Math.floor(row.a / ROUND_FLAGS.length)
      if (now(FLAG.done)) bus.emit('crowd', { mood: 'cheer' })
      else if (lap > last.lap && row.a < PRIX.length) {
        bus.emit('bell')
        bus.emit('crowd', { mood: 'cheer' })
        say('last lap', 'good')
      }
      last.lap = lap
    }
    if (round.game === 'hide' && has(row, FLAG.it)) {
      if (row.a > last.found) say('found one. they came quietly', 'good')
      last.found = row.a
    }
    last.flags = row.flags
  }

  // The circles on the ground

  const circles = PLACES_TO_START.map(game => {
    const spots: Record<GameId, Point> = {
      lock: [TOWER[0] + 36, TOWER[1] + 16], panic: [TOWER[0] + 31, TOWER[1] + 27], hide: [GARDEN[0] + 5, GARDEN[1] + 28],
      race: [START[0] - 4, START[1] + 8], dance: [FLOOR.at[0] - 7, FLOOR.at[1] - 1], monkey: [land.shop[0] + 1, land.shop[1] - 5],
      prix: beside(-9, 8),
    }
    const [x, z] = clearNear(stage, ...spots[game])
    const prompt: Prompt = { text: '', distance: 0, run: () => void begin(game) }
    const tag: Tag = { text: RULES[game].title, at: new THREE.Vector3(x, height(x, z) + 1.5, z), kind: 'place', reach: 30 }
    return { game, x, z, prompt, tag, waiting: false }
  })
  const showCircles = () => {
    const busy = !!session.round
    for (const circle of circles) {
      const { game, x, z, prompt, tag, waiting } = circle
      if (Math.hypot(x - stage.camera.position.x, z - stage.camera.position.z) > SEEN) continue
      look.ring(x, z, 1.7, waiting ? 1 : 0.75)
      look.ring(x, z, 1.35, waiting ? 1 : 0.4)
      if (busy) continue
      tag.text = waiting ? `${RULES[game].title} · starting` : RULES[game].title
      stage.tags.push(tag)
      const away = Math.hypot(x - player.position.x, z - player.position.z)
      if (away > 2.2 || !player.enabled || player.riding) continue
      prompt.text = waiting ? `join ${RULES[game].title}` : `play ${RULES[game].title}`
      prompt.distance = away * 0.5
      stage.offer(prompt)
    }
  }
  const once: Prompt = { text: 'once more', distance: MINE, run: () => void again() }

  const start: Prompt = { text: 'start now', distance: MINE, run: () => session.hurry() }

  const free = () => player.enabled && !indoors.room && (!session.round || session.round.phase === 'end')
  let ask: ((go: () => void) => void) | null = null
  /** Runs what starts a game, having looked at who is about first. */
  const from = (start: () => boolean, sure = false): boolean => {
    if (indoors.room) say('not indoors. go outside and try again')
    if (!free()) return false
    if (!sure && ask && options.studying?.()) {
      ask(() => void from(start, true))
      return false
    }
    connection.refresh(false, true)
    const started = start()
    connection.refresh(started)
    if (started) options.before?.()
    if (started && session.round) scene.prepare(NEEDS[session.round.game])
    return started
  }
  const begin = (game: GameId) => from(() => session.begin(game))
  const join = (round: Round) => from(() => {
    scene.prepare(NEEDS[round.game])
    const joined = session.join(round)
    if (!joined) say('too late. they have started without you')
    return joined
  })
  const again = () => from(() => session.again())
  const leave = () => {
    session.leave()
    session.dismiss()
    release()
    goHome()
  }
  let sure = 0
  const out = () => {
    const { round } = session
    const racing = !!round && !!RIDDEN[round.game] && (round.phase === 'ready' || round.phase === 'play')
    if (!racing || stage.time < sure) {
      sure = 0
      return leave()
    }
    sure = stage.time + SURE
    say('once more to leave the race')
  }

  /** The nearest game to where somebody is standing. */
  const handiest = () => circles.reduce((best, each) =>
    (Math.hypot(each.x - player.position.x, each.z - player.position.z) < Math.hypot(best.x - player.position.x, best.z - player.position.z) ? each : best)).game
  const forget = connection.onNudge((from, kind) => {
    if (kind !== PLAY_TOGETHER && kind !== RACE_ME) return
    if (!free() || refused(from.name)) return
    asked = { who: from.id - 1, game: kind === RACE_ME ? 'race' : handiest(), until: stage.time + ASKED_FOR }
  })

  // The three buttons

  const press = (move: number) => {
    const { round } = session
    if (round?.game !== 'dance' || round.phase !== 'play') return
    const points = feet.press(round, move, link.now())
    player.emote = MOVES[move] ?? MOVES[0]
    player.emoteAt = stage.time
    if (points > 1) bus.emit('sound', { kind: 'clink', at: player.position })
    session.claim('score', feet.score)
  }
  const STEP_KEYS = codesOf('step-1', 'step-2', 'step-3')
  const GUISE_KEYS = codesOf('guise-1', 'guise-2', 'guise-3')
  const LEAVE_KEYS = codesOf('leave')
  const ANSWER_KEYS = codesOf('accept', 'decline')
  const keydown = (event: KeyboardEvent) => {
    const { round } = session
    if ((!round && !session.card && !invite) || event.metaKey || event.ctrlKey || event.altKey || !player.enabled) return
    if (event.target instanceof HTMLElement && event.target.closest('input, textarea, dialog')) return
    const { code } = event
    const { row } = session
    let act: (() => void) | null = null
    if (round?.phase === 'play' && round.game === 'dance' && STEP_KEYS[code]) act = () => press(Number(STEP_KEYS[code].slice(-1)) - 1)
    else if (round?.phase === 'play' && round.game === 'hide' && GUISE_KEYS[code] && row && !has(row, FLAG.it) && !has(row, FLAG.done)) act = () => session.claim('guise', Number(GUISE_KEYS[code].slice(-1)) - 1)
    else if (!round && !session.card && invite && ANSWER_KEYS[code]) act = () => answer(ANSWER_KEYS[code] === 'accept')
    else if ((round || session.card) && LEAVE_KEYS[code]) act = out
    if (!act) return
    // Heard before the walker does, so a step isn't also a step.
    event.preventDefault()
    event.stopImmediatePropagation()
    if (!event.repeat) act()
  }
  if (typeof window !== 'undefined') window.addEventListener('keydown', keydown, { capture: true })

  const offers = () => session.open.map((round): Invite => {
    const people = playing(round)
    return {
      game: round.game, title: RULES[round.game].title, from: nameOf(people[0]?.name ?? -1), round: round.id, people: people.length,
      gathering: round.phase === 'gather', left: round.phase === 'gather' && !onHold(round) ? Math.max(0, Math.ceil(LASTS.gather / 1000 - secondsIn(round, link.now()))) : null,
    }
  })
  /** One at a time: whoever asked us in person, then whatever is about to start. */
  const inviting = (): Invite | null => {
    if (indoors.room || session.round || session.card || options.busy?.() === true) return null
    if (asked) return { game: asked.game, title: RULES[asked.game].title, from: nameOf(asked.who), round: null, people: 1, gathering: false, left: null }
    return offers().find(offer => offer.gathering && !refused(offer.from)) ?? null
  }
  const answer = (yes: boolean) => {
    const offer = invite
    invite = null
    if (!offer) return
    if (offer.round === null) asked = null
    // Something that waits is still waiting a minute later. Once is enough to say no to that.
    if (!yes) return void declined.set(offer.from, stage.time + (offer.gathering && offer.left === null ? 10 * NO : NO))
    const round = session.open.find(each => each.id === offer.round && each.game === offer.game)
    if (offer.round === null) begin(offer.game)
    else if (round) join(round)
  }

  /** In the scooter race the arrow follows the road, or it would point across the grass at every bend. */
  const roadOn = (round: Round): Point | null => (round.game === 'prix' && round.phase === 'play' ? beside(along(player.position.x, player.position.z) + 22, 0) : null)

  const lookForPath = ({ game, phase, seed, a, b }: Round, holding: boolean) => {
    const { x, z } = player.position
    const to = phase !== 'play' ? null : game === 'panic' && !b ? land.rooms[timetable(seed, land)[a]].at : game === 'monkey' && holding ? land.feast : null
    const next = to && Math.hypot(to[0] - x, to[1] - z) > NEARLY ? way(to, x, z) : null
    lead = next && [next[0], next[1]]
  }

  /** What only needs looking at now and then. */
  const lookAbout = () => {
    connection.refresh(!!session.round && session.round.phase !== 'end')
    session.keepSeat()
    // Open again only once the card is gone: until then everybody is still sitting on the road.
    options.closeRoad?.((session.round?.phase !== 'gather' && session.round?.game === 'prix') || session.over?.game === 'prix')
    const { open } = session
    for (const circle of circles) circle.waiting = open.some(round => round.game === circle.game)
    if (asked && stage.time > asked.until) asked = null
    if (session.card && (stage.time > shut || (stage.time > shut - CARD + READ && player.position.distanceTo(ended) > OFF))) session.dismiss()
    invite = inviting()
    const { round } = session
    if (fans.length && !round && !session.card) goHome()
    if (!round || round.phase === 'end') return
    lookForPath(round, carrierOf(round) === session.row)
    if (indoors.room) {
      leave()
      say('you went indoors, so that is you out of the game')
    } else if (round.phase === 'play' && options.busy?.() === true) {
      leave()
      say('one thing at a time. you are out of the game')
    }
  }

  let owed = 0
  let waited = Infinity
  let wasIn = false
  return {
    session, feet, land, nameOf, begin, join, again, leave, out, press, offers, answer, hiding: look.hiding,
    get invite() {
      return invite
    },
    askFirst(next) {
      ask = next
    },
    get holding() {
      return !!session.round || !!session.card
    },
    dance() {
      const { round } = session
      if (round?.game !== 'dance' || round.phase !== 'play') return null
      const now = link.now()
      return { beat: beatAt(round, now), steps: routineOf(round.seed), marked: beat => feet.marked(beat), word: feet.word, since: (now - feet.wordAt) / 1000 }
    },
    view() {
      const { round, row } = session
      if (!round || !row || round.phase === 'end') return null
      const now = link.now()
      const inside = secondsIn(round, now)
      const { title, seconds } = RULES[round.game]
      // Only when somebody reads them: half the page asks for this just to know which game is on.
      let said: ReturnType<typeof sayWhat> | null = null
      const words = () => (said ??= sayWhat({ round, row, land, together: link.together, nameOf, placeOf, feet, tow: stage.time < tow }))
      const play = round.phase === 'play'
      const held = onHold(round) && link.together
      const has15 = round.game === 'hide' && play && !round.a
      const of = round.phase === 'gather' ? (link.together && link.others() ? LASTS.gather / 1000 : 1.2) : !play ? LASTS.ready / 1000 : has15 ? HIDING : round.game === 'dance' ? (106 / tempoOf(round)) * 60 : seconds
      const leg = play && round.game === 'panic' ? legLeft(round, land, now) : null
      return {
        game: round.game, title, phase: round.phase, get line() { return words().line }, get target() { return words().target && (roadOn(round) ?? lead ?? words().target) }, people: playing(round).length,
        held, left: held ? 0 : Math.max(0, leg === null ? of - inside : round.b ? 0 : leg), of: leg === null ? of : legLimit(round, land),
        mine: session.refereeing, covered: has15 && has(row, FLAG.it) ? Math.max(0, HIDING - inside) : 0,
        guise: round.game === 'hide' && play && !has(row, FLAG.it) && !has(row, FLAG.done) ? row.a : null,
        dancing: round.game === 'dance' && play,
      }
    },
    hideAs: prop => session.claim('guise', prop),
    onOver(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    update(delta) {
      // First of all: with a new name we would look like somebody who isn't playing.
      session.keepSeat()
      if ((waited += delta) > 0.25 || (indoors.room && session.round)) {
        waited = 0
        lookAbout()
      }
      owed += delta
      if (owed >= (session.round ? TURN : IDLE)) {
        session.step(owed, eyes)
        owed = 0
      }
      const { round } = session
      if (wasIn && !round) release()
      wasIn = !!round
      if (session.bots.size || remotes.size) showBots(delta)
      look.begin()
      if (!indoors.room) {
        showCircles()
        if (round) {
          rule(round, delta)
          notice(round)
          // Leaving is one of the things that can happen in there.
          if (session.round) look.draw(round, session.row, delta)
        }
        if (session.card && free()) stage.offer(once)
      }
      // Whoever called it needn't wait for the clock.
      if (round?.phase === 'gather' && session.round === round && session.mayStart && (onHold(round) && link.together || round.rows.length > 1 || secondsIn(round, link.now()) > 2)) {
        start.text = playing(round).length > 1 ? 'start now' : 'start without them'
        stage.offer(start)
      }
      if (!round || !RIDDEN[round.game]) remotes.delete(GHOST)
      // Bins don't wear name badges.
      if (look.unseen.size) for (let i = stage.tags.length - 1; i >= 0; i--) if (stage.tags[i].kind === 'person' && look.unseen.has(stage.tags[i].text)) stage.tags.splice(i, 1)
      look.end()
    },
    dispose() {
      if (typeof window !== 'undefined') window.removeEventListener('keydown', keydown, { capture: true })
      forget()
      release()
      options.closeRoad?.(false)
      goHome()
      session.dispose()
      for (const id of remotes.keys()) if (isBot(id)) remotes.delete(id)
      delete stage.foresee
      connection.dispose()
      beat.dispose()
      scene.dispose()
      listeners.clear()
    },
  }
}
