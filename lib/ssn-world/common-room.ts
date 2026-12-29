import * as THREE from 'three'
import type { Social } from '../ssn-live/social'
import { FIRST_PINS, believePins, packPins, pinUp, unpackPins, type Pin, type Pinned } from './common-room-pins'
import {
  ARRIVE, BOARD, CARROM, CARROM_SEATS, CHESS, CHESS_SEATS, COOLER, DEPART, DOOR, PONG, PONG_ENDS, REST_SEATS, ROOM, ROOM_ID, SEAT_TOP, SOUTH, SPEAKER, SWITCHES,
} from './common-room-plan'
import { answerTo, COOLER_LINES, DOG_LINES, GUITAR_LINES, HALLO, REGULARS, type Doing, type Post } from './common-room-regulars'
import { buildSet, DOG, type RoomSet } from './common-room-set'
import { dressDoor } from './common-room-door'
import { Shared, SHELF } from './common-room-sync'
import { CarromTable, ChessTable, PongTable, REACH, whoIsAt, type Desk, type Side } from './common-room-tables'
import type { Company } from './company'
import { ACT, blankDraw, Figures, POSTURE, SEAT } from './figure'
import { interiorOf, type Fittings } from './interior'
import { isNumber, recall, remember } from './memory'
import { engineFor } from './music-engine'
import { someone } from './people-looks'
import { createInput } from './play'
import type { Prompt, Stage, System } from './stage'

/** What the page should be showing over the room: a game to play or the notice board to pin on. */
export type Table = 'chess' | 'carrom' | 'pins'
export type CommonRoom = System & {
  readonly open: Table | null
  readonly chess: ChessTable
  readonly carrom: CarromTable
  readonly pong: PongTable
  readonly pins: readonly Pin[]
  pin: (pin: Pin) => boolean
  /** Gets up from the table, or stops looking at the board. */
  leave: () => void
  /** Who has the other side of the table you are at: a person's name, or 'a regular'. */
  against: (table: 'chess' | 'carrom') => string
}

/** Lamps from bright to off, and what the switch would do next. */
const DIMS = [
  { lamp: 1, bulbs: 1, tube: 1, people: 1, next: 'turn off the tube light' },
  { lamp: 1, bulbs: 0.85, tube: 0, people: 0.62, next: 'turn the lights down' },
  { lamp: 0.8, bulbs: 0.28, tube: 0, people: 0.36, next: 'turn the lights off' },
  { lamp: 0, bulbs: 0.05, tube: 0, people: 0.12, next: 'turn the lights on' },
]
type Dimmed = { serial: number; level: number }
const LAMPS = 0x1a

const ACTS: Record<Doing, number> = { play: ACT.none, phone: ACT.phone, sleep: ACT.rest, read: ACT.read, sip: ACT.sip, chat: ACT.chat, strum: ACT.strum, look: ACT.folded }
const CROWD = { low: 4, mid: 6, high: 8 }
const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]

type Body = { post: Post | null; shown: Post | null; scale: number; head: THREE.Vector3; seed: number }

/** Somewhere to sit about with other people, or with the regulars when there are none. */
export function createCommonRoom(stage: Stage, company: Company): CommonRoom {
  const { player, bus } = stage
  const social: Social = company.social
  const host = interiorOf(stage)
  const music = engineFor(stage)
  const say = (text: string, tone: 'good' | 'bad' | 'plain' = 'plain') => bus.emit('say', { text, tone })
  const here = () => host.inside === ROOM_ID
  const door = dressDoor(stage)

  let set: RoomSet | null = null
  let figures: Figures | null = null
  let open: Table | null = null
  /** The shelf can only be read once the server knows that we have come in. */
  let greeted = false
  let checkAt = 0
  let chatterAt = 0
  let answer: { at: number; by: number; text: string } | null = null
  let input: ReturnType<typeof createInput> | null = null
  let knocks = 0
  const light = { day: 1, lamps: 1, always: 0.6 }
  const bodies: Body[] = REGULARS.slice(0, CROWD[stage.tier]).map((_, i) => ({ post: null, shown: null, scale: 0, head: new THREE.Vector3(), seed: (i * 0.618) % 1 }))
  const partner = { chess: bodies.findIndex((_, i) => REGULARS[i].role === 'chess'), carrom: bodies.findIndex((_, i) => REGULARS[i].role === 'carrom') }

  const spot = new THREE.Vector3()
  const desk: Desk = {
    social, say, time: () => stage.time,
    mutter: (table, line) => company.speak(partner[table], line, bodies[partner[table]].head),
    knock(kind, power) {
      // A roomful of clicks at once is only noise.
      if (!here() || power < 0.12 || stage.time - knocks < 0.05) return
      knocks = stage.time
      if (kind === 'ball') spot.set(PONG.x, PONG.top, PONG.z)
      else if (kind === 'piece') spot.set(CHESS.x, CHESS.top, CHESS.z)
      else spot.set(CARROM.x, CARROM.top, CARROM.z)
      bus.emit('sound', { kind: kind === 'pocket' ? 'coin' : 'clink', at: spot })
    },
  }
  const chess = new ChessTable(desk)
  const carrom = new CarromTable(desk)
  const pong = new PongTable(desk, rally => remember('pong', rally))
  pong.best = recall('pong', 0, isNumber)
  const inRoom = () => true
  const pins = new Shared<Pinned>(social, { key: SHELF.pins, start: FIRST_PINS, pack: packPins, unpack: unpackPins, believe: believePins, may: inRoom, mayWe: () => false })
  const dimmed = new Shared<Dimmed>(social, {
    key: SHELF.lamps, start: { serial: 0, level: 0 }, may: inRoom, mayWe: () => false,
    pack: ({ serial, level }) => new Uint8Array([LAMPS, serial >> 8, serial & 255, level]),
    unpack: bytes => (bytes.length === 4 && bytes[0] === LAMPS && bytes[3] < DIMS.length ? { serial: (bytes[1] << 8) | bytes[2], level: bytes[3] } : null),
    believe: believePins,
  })
  const everything = [chess.shared, carrom.shared, pong.shared, pins, dimmed]

  // Seats and who is in them

  /** Where the people you have muted are. They aren't drawn, but they have their seats. */
  let unseen: { x: number; z: number }[] = []
  const personOn = ({ x, z }: { x: number; z: number }) => {
    if (Math.hypot(player.position.x - x, player.position.z - z) < 0.45) return true
    for (const { position } of stage.remotes.values()) if (Math.hypot(position.x - x, position.z - z) < 0.55) return true
    return unseen.some(spot => Math.hypot(spot.x - x, spot.z - z) < 0.55)
  }
  /** Everyone finds the best place that no person wants, in order of importance. */
  const settle = () => {
    // With real people about, the ones who only sit there go home.
    const guests = stage.remotes.size
    unseen = social.people().flatMap(({ where, stands }) => (stands && where === 'common room' ? [stands] : []))
    const wanted = Math.max(2, (stage.air.hour < 6 ? 3 : bodies.length) - Math.max(0, guests - 2))
    const used = new Set<Post>()
    const spots: Post[] = []
    bodies.forEach((body, i) => {
      const post = i >= wanted ? undefined : REGULARS[i].posts.find(post => !used.has(post) && !personOn(post) && spots.every(other => Math.hypot(other.x - post.x, other.z - post.z) > 0.4))
      if (post) {
        used.add(post)
        spots.push(post)
      }
      body.post = post ?? null
    })
  }

  const sit = (table: 'chess' | 'carrom') => {
    const seats = table === 'chess' ? CHESS_SEATS : CARROM_SEATS
    const free = seats.filter(seat => !whoIsAt(social, seat))
    if (!free.length) return say('both seats are taken. you could watch')
    const { x, z } = player.position
    // Unless there is somebody to play, take the side that goes first.
    const seat = free.length === 1 ? free[0] : seats[Math.hypot(seats[0].x - x, seats[0].z - z) < Math.hypot(seats[1].x - x, seats[1].z - z) + 0.9 ? 0 : 1]
    leave()
    player.position.set(seat.x, 0, seat.z)
    player.yaw = seat.yaw
    player.pitch = -0.62
    player.seated = true
    settle()
    open = table
    ;(table === 'chess' ? chess : carrom).sit(seat.side as Side)
  }

  const play = () => {
    const free = ([0, 1] as const).filter(side => !whoIsAt(social, PONG_ENDS[side], REACH.end))
    if (!free.length) return say('there is a game on. next one is yours')
    const { x, z } = player.position
    const away = (side: Side) => Math.hypot(PONG_ENDS[side].x - x, PONG_ENDS[side].z - z)
    const side = free.length === 1 ? free[0] : away(0) < away(1) ? 0 : 1
    leave()
    const end = PONG_ENDS[side]
    stage.place([end.x, end.z], [PONG.x, PONG.z])
    player.pitch = -0.36
    pong.join(side)
    input ??= createInput(stage, () => {
      if (pong.side === null || open) return false
      pong.press()
      return true
    }, () => {})
    const other = pong.opponent
    say(other ? `you against ${other.name}. hit it as it reaches you` : 'half the table folds up. hit the ball as it comes back', 'good')
  }
  const stopPong = () => {
    if (pong.side === null) return
    pong.leave()
    input?.dispose()
    input = null
  }

  function leave() {
    const table = open
    open = null
    if (chess.side !== null || carrom.side !== null) player.seated = false
    chess.rise()
    carrom.rise()
    stopPong()
    if (table === 'chess' || table === 'carrom') settle()
  }

  // Things to do

  type Thing = Prompt & { x: number; z: number; reach: number; words: () => string }
  const thing = (x: number, z: number, reach: number, words: string | (() => string), run: () => void): Thing =>
    ({ x, z, reach, run, text: '', distance: 0, words: typeof words === 'string' ? () => words : words })
  const watched = (seats: { x: number; z: number }[]) => seats.every(seat => whoIsAt(social, seat))
  const things = [
    thing(CHESS.x, CHESS.z, 1.6, () => (watched(CHESS_SEATS) ? '' : 'play chess'), () => sit('chess')),
    thing(CARROM.x, CARROM.z, 1.75, () => (watched(CARROM_SEATS) ? '' : 'play carrom'), () => sit('carrom')),
    ...PONG_ENDS.map(end => thing(end.x, end.z, 1.25, 'play table tennis', play)),
    thing(BOARD.x, SOUTH - 0.75, 1.3, 'look at the notice board', () => {
      leave()
      open = 'pins'
    }),
    thing(SWITCHES[0], SWITCHES[1] + 0.4, 0.95, () => DIMS[dimmed.state.level].next, () => {
      const { serial, level } = dimmed.state
      if (!dimmed.put({ serial: (serial + 1) & 0xffff, level: (level + 1) % DIMS.length })) return
      bus.emit('sound', { kind: 'shutter', at: player.position })
    }),
    thing(COOLER[0], COOLER[1] + 0.6, 0.7, 'drink some water', () => {
      bus.emit('sound', { kind: 'sip', at: player.position })
      say(pick(COOLER_LINES))
    }),
    thing(SPEAKER[0], SPEAKER[1] + 0.6, 0.85, () => (music.view().hearing !== 'off' ? 'choose the next song' : 'switch on the speaker'), () => {
      // From the press itself, or the browser won't let it make a sound.
      music.listen(true)
      window.dispatchEvent(new CustomEvent('ssn-open', { detail: 'music' }))
    }),
    thing(DOG.x, DOG.z, 0.95, 'scratch the dog', () => {
      bus.emit('sound', { kind: 'woof', at: player.position })
      say(pick(DOG_LINES))
    }),
    thing(-177.86, SOUTH - 0.6, 0.6, 'try the guitar', () => {
      bus.emit('sound', { kind: 'strum', at: player.position })
      say(pick(GUITAR_LINES))
    }),
  ]
  const hitting: Prompt = { text: '', distance: -1, run: () => pong.press() }
  const OFFERS = { serve: 'serve', hit: 'hit it', again: 'play again' }

  const offer = () => {
    if (!player.enabled || open || host.seat >= 0) return
    if (pong.side !== null) {
      if (!pong.offer) return
      hitting.text = OFFERS[pong.offer as keyof typeof OFFERS]
      return stage.offer(hitting)
    }
    const { x, z } = player.position
    for (const each of things) {
      each.distance = Math.hypot(each.x - x, each.z - z)
      if (each.distance > each.reach) continue
      each.text = each.words()
      if (each.text) stage.offer(each)
    }
  }

  // The regulars

  const draw = blankDraw()
  const showRegulars = (delta: number) => {
    if (!figures) return
    figures.begin(stage.camera)
    bodies.forEach((body, i) => {
      // Changing places is a quick shrink here and growth there; nobody has to climb over the sofa.
      const moving = body.shown !== body.post
      body.scale = Math.max(0, Math.min(1, body.scale + (moving ? -delta : delta) * (stage.still ? 60 : 4.5)))
      if (moving && body.scale === 0) body.shown = body.post
      const post = body.shown
      if (!post) return
      const playing = post.doing === 'play'
      const asleep = post.doing === 'sleep'
      const tall = figures!.heightOf(i, body.seed) * body.scale
      draw.x = post.x
      draw.z = post.z
      draw.ground = 0
      draw.y = post.seated ? SEAT_TOP - SEAT * tall : 0
      draw.yaw = post.yaw
      draw.look = i
      draw.seed = body.seed
      draw.act = post.seated && ACTS[post.doing] === ACT.none ? ACT.seat : ACTS[post.doing]
      draw.posture = post.seated ? POSTURE.bench : POSTURE.stand
      draw.weight = 1
      draw.scale = body.scale
      draw.gazePitch = asleep ? -0.6 : playing ? -0.42 : post.doing === 'phone' || post.doing === 'read' ? -0.4 : 0
      // People look up when you come close, except the one who is asleep.
      const [dx, dz] = [player.position.x - post.x, player.position.z - post.z]
      const turn = Math.atan2(-dx, -dz) - post.yaw
      const glance = Math.atan2(Math.sin(turn), Math.cos(turn))
      draw.gazeYaw = !asleep && Math.hypot(dx, dz) < 1.9 && Math.abs(glance) < 1.1 && open === null ? glance * 0.8 : asleep ? 0.25 : 0
      figures!.add(draw)
      body.head.set(post.x, (post.seated ? 1.32 : 1.78) * body.scale + 0.18, post.z)
    })
    figures.end()
  }

  const chatter = () => {
    if (answer && stage.time > answer.at) {
      company.speak(answer.by, answer.text, bodies[answer.by].head)
      chatterAt = stage.time + 14
      answer = null
    }
    if (stage.time < chatterAt) return
    chatterAt = stage.time + 13 + Math.random() * 16
    // People talking to each other don't need the help.
    if (stage.remotes.size > 2 || open) return
    const awake = bodies.map((body, i) => ({ body, i })).filter(({ body }) => body.shown && body.scale > 0.9)
    if (!awake.length) return
    const { body, i } = pick(awake)
    company.speak(i, pick(REGULARS[i].lines), body.head)
  }
  const stopListening = company.onHeard(line => {
    if (!here() || stage.remotes.size || !social.people().some(person => person.me && person.id === line.from)) return
    const near = bodies.map((body, i) => ({ i, body, away: body.head.distanceTo(player.position) })).filter(({ body }) => body.shown).sort((a, b) => a.away - b.away)
    // Whoever is nearest answers, unless they are asleep.
    const by = near.find(({ body }) => body.shown?.doing !== 'sleep') ?? near[0]
    if (by) answer = { at: stage.time + 0.9 + Math.random() * 0.9, by: by.i, text: answerTo(line.text) }
  })

  // The room

  const update = (delta: number) => {
    if (!set) return
    if (!greeted && social.people().some(person => person.me && person.where === 'common room')) {
      greeted = true
      for (const shared of everything) shared.read()
    }
    if (stage.time > checkAt) {
      checkAt = stage.time + 0.5
      settle()
    }
    // Getting up by walking off.
    if ((open === 'chess' || open === 'carrom') && !player.seated) leave()
    if (open === 'pins' && Math.hypot(player.position.x - BOARD.x, player.position.z - SOUTH) > 2.6) open = null
    if (pong.side !== null && Math.hypot(player.position.x - PONG_ENDS[pong.side].x, player.position.z - PONG_ENDS[pong.side].z) > REACH.end) stopPong()
    input?.tick()
    chess.update(delta)
    carrom.update(delta)
    pong.update(delta)

    const { lamp, bulbs, tube, people } = DIMS[dimmed.state.level]
    light.lamps += (people - light.lamps) * Math.min(1, delta * 6)
    set.dim(lamp, bulbs, tube)
    set.chess(chess.game, chess.before, stage.still ? 9 : stage.time - chess.movedAt)
    set.carrom(carrom.shown)
    set.pong(pong, pong.side ?? pong.match.stroke?.by ?? pong.match.server)
    set.pins(pins.state.pins)
    set.update(delta, stage.time, host.light, stage.still)
    showRegulars(delta)
    chatter()
    music.relay(0.2 + 0.45 * Math.max(0, 1 - Math.hypot(SPEAKER[0] - player.position.x, SPEAKER[1] - player.position.z) / 8))
    offer()
  }

  const outside = () => {
    leave()
    music.relay(null)
    greeted = false
    answer = null
    for (const shared of everything) shared.forget()
    if (!figures) return
    figures.begin(stage.camera)
    figures.end()
  }

  host.add({
    id: ROOM_ID, room: ROOM, light, arrive: ARRIVE, depart: DEPART,
    door: { at: [DOOR[0], DOOR[1] - 0.9], text: 'go into the common room', reach: 2.6 },
    exit: { at: [DOOR[0], DOOR[1] + 0.75], text: 'go back out', reach: 1.1 },
    seats: REST_SEATS,
    *build(group, tools): Generator<unknown, Fittings> {
      const built = yield* buildSet(group, stage.tier, tools.windows)
      yield
      const crowd = new Figures(stage.scene, bodies.length, stage.tier)
      bodies.forEach((_, i) => crowd.setLook(i, someone('student', REGULARS[i].who)))
      set = built
      figures = crowd
      return {
        update, roof: built.roof, left: outside,
        entered() {
          checkAt = chatterAt = 0
          chatterAt = stage.time + 5
          for (const body of bodies) {
            body.shown = null
            body.scale = 0
          }
          settle()
          for (const body of bodies) {
            body.shown = body.post
            body.scale = 1
          }
          say(stage.remotes.size ? 'shoes off, if you like. there are people here' : pick(HALLO))
        },
        taken: seat => open !== null || pong.side !== null || personOn(REST_SEATS[seat]) || bodies.some(({ post }) => !!post && Math.hypot(post.x - REST_SEATS[seat].x, post.z - REST_SEATS[seat].z) < 0.3),
        dispose() {
          crowd.dispose()
          built.dispose()
          set = null
          figures = null
        },
      }
    },
  })

  return {
    get open() {
      return open
    },
    chess, carrom, pong,
    get pins() {
      return pins.state.pins
    },
    pin(pin) {
      if (!here() || !pins.put(pinUp(pins.state, pin))) return false
      bus.emit('sound', { kind: 'paper', at: player.position })
      return true
    },
    leave,
    against: table => (table === 'chess' ? chess : carrom).opponent?.name ?? 'a regular',
    update: () => door.update(),
    dispose() {
      outside()
      stopListening()
      door.dispose()
      for (const table of [chess, carrom, pong, pins, dimmed]) table.dispose()
    },
  }
}
