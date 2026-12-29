import * as THREE from 'three'
import { randomAvatar, type Avatar } from '../ssn-live/avatar'
import { startAnimals, PERCHES } from './animals'
import type { Beast } from './animals-ground'
import type { InSteps } from './bit-by-bit'
import { ACT, blankDraw, DANCES, emoteAct, Figures, gait, LOOK_ROWS, POSTURE, SEAT, setDance } from './figure'
import { swingOf, type Stunt } from './people-acts'
import { stepOf } from './people-acts'
import { random } from './geo'
import { startCrowd, ease, hash, type Agent, type Around, type Gathering, type Hazard } from './people-crowd'
import { dayKind } from './people-day'
import { dateOf, dayOf, isExamWeek } from './festival-calendar'
import { someone } from './people-looks'
import { shared } from './materials'
import { seatAt } from './common-room-plan'
import { indoors } from './interior-room'
import { halves, REMARKS, smallTalk, type Doing } from './people-talk'
import { STONE_SEATS } from './seats'
import type { Player, RideKind, Stage, System, Tag } from './stage'
import type { Point } from './types'

/**
 * Where a rider's hips go, for whoever draws the vehicle: `seat` is the top of the saddle or bench above the ground,
 * `back` is how far behind the rider's position it sits. The cycle's pedals turn once every `gear` metres.
 */
export const RIDER: Record<RideKind | 'passenger', { seat: number; back: number; gear: number }> = {
  cycle: { seat: 0.93, back: 0.12, gear: 5.4 },
  buggy: { seat: 0.62, back: 0.2, gear: 1 },
  scooter: { seat: 0.83, back: 0.26, gear: 1 },
  /** On one of the benches behind a buggy's driver, whose place is worked out in backseat.ts. */
  passenger: { seat: 0.62, back: 0, gear: 1 },
}
const RIDING: Record<string, number> = { cycle: ACT.cycle, buggy: ACT.buggy, scooter: ACT.scooter, passenger: ACT.passenger }
/** Two wheels lean in a turn, and whoever is on them leans too. */
const LEANS = new Set<string>(['cycle', 'scooter'])

export type { Gathering, Hazard }
export { DANCES }

export type People = System & {
  /**
   * Asks for up to `count` students around a spot, for a shop or a stall. A queue starts at `at` and runs
   * away from `towards`; everyone else finds room within `radius` and faces `towards` if it is given.
   * Fewer turn up at quiet hours and in the rain. Returns a way to send them home.
   */
  gather: (at: Point, radius: number, count: number, pose: Gathering, towards?: Point) => () => void
  /** True if one of the crowd is already sitting or standing on this spot (within about half a metre). */
  taken: (x: number, z: number) => boolean
  /** What the nearest of the crowd within `reach` metres of a spot is visibly holding, if it can be shared. */
  holding: (x: number, z: number, reach?: number) => 'cone' | 'cup' | 'plate' | null
  /**
   * Pass the beat on to anybody dancing, every frame there is music: 0 to 1, peaking on the beat, as the
   * analyser or fakeBeat gives it. Without it, or with null, they only sway.
   */
  dance: (beat: number | null) => void
  /** Dresses the player's own body, in third person and selfie view, in the avatar they chose. Call it again whenever that changes. */
  wear: (avatar: Avatar | number) => void
  /** The same, under its first name. */
  setAvatar: (avatar: Avatar | number) => void
  /** Hand over a list of things on wheels, kept up to date by whoever moves them, and people on foot will keep out of their way. */
  avoid: (hazards: readonly Hazard[]) => void
  /**
   * Where everybody on foot is, for anything on wheels that should slow down for them: x and z for each of
   * the first `count` people, in one array that is written again every frame and never replaced.
   */
  readonly afoot: { readonly spots: Float32Array; count: number }
  /** The animals on legs, for tests and benches. */
  readonly beasts: readonly Beast[]
  /** How many figures were drawn last frame. */
  readonly drawn: number
  /** The set pieces of the hour that are on near the player: what, where and how many in each. */
  turns: () => { turn: string; x: number; z: number; size: number }[]
  /** Counts for tests and benches: who is out, and whether anyone is stuck or inside a wall. */
  census: () => { out: number; walled: number; stuck: number; sitting: number; guests: number; doors: number; network: number; spots: number; seated: number[] }
}

type Body = { x: number; z: number; phase: number; stride: number; act: number; weight: number; fresh: boolean; scale: number }
type Visitor = Body & { tag: Tag; seen: number; row: number; code: number; yaw: number; heading: number; lean: number }

const VISITORS = 64
/** How high a bench or low wall is taken to be when the player sits. */
const BENCH = 0.42
const body = (): Body => ({ x: 0, z: 0, phase: 0, stride: 0, act: 0, weight: 0, fresh: true, scale: 0 })

/** Students, staff, other visitors, and the animals, a little at a time. */
export function* startPeople(stage: Stage): InSteps<People> {
  const { ground } = stage
  const crowd = yield* startCrowd({ campus: stage.campus, solid: ground.isSolid, blocked: ground.blocked, height: ground.heightAt, tier: stage.tier }, STONE_SEATS.filter(seat => !PERCHES.includes(seat)))
  const { agents } = crowd
  yield
  const figures = new Figures(stage.scene, agents.length + VISITORS + 2, stage.tier)
  yield
  const animals = yield* startAnimals(stage)
  yield
  // Rows in the table of looks: the crowd first, then the visitors, and the last one is the player's.
  const OWN = LOOK_ROWS - 1
  const dressed = new Int32Array(agents.length)
  const rows = Array.from({ length: VISITORS }, (_, i) => agents.length + VISITORS - 1 - i)
  figures.setAvatar(OWN, randomAvatar(random(77)))
  const draw = blankDraw()
  let hazards: readonly Hazard[] = []
  const music = { pulse: 0, energy: 0.35, heard: -9 }
  let frame = 0

  const showAgent = (one: Agent) => {
    if (dressed[one.id] !== one.dressed) {
      dressed[one.id] = one.dressed
      figures.setLook(one.id, someone(one.role, one.person))
    }
    const tall = figures.heightOf(one.id, one.seed)
    const sitting = one.posture === POSTURE.bench || one.posture === POSTURE.step
    draw.x = one.x
    draw.z = one.z
    draw.y = one.y + (sitting ? one.lift - SEAT * tall : 0)
    draw.ground = one.y
    draw.yaw = one.yaw
    draw.look = one.id
    draw.seed = one.seed
    draw.phase = one.phase
    draw.stride = one.stride / tall
    draw.act = one.act
    draw.weight = one.weight
    draw.umbrella = one.umbrella
    draw.selfie = 0
    draw.gazeYaw = one.gazeYaw
    draw.gazePitch = one.gazePitch
    draw.side = one.side
    draw.scale = 0.35 + 0.65 * one.scale
    draw.posture = one.posture
    figures.add(draw)
  }

  /** Moves a body to a new spot and works out the stride from how far it really went, or from the steps it says it took. */
  const carry = (one: Body, x: number, z: number, elapsed: number, tall: number, cadence = 0, steps?: number) => {
    const moved = Math.hypot(x - one.x, z - one.z)
    one.x = x
    one.z = z
    if (one.fresh || moved > 4 || elapsed <= 0) {
      // Somebody who has just arrived, or jumped across the campus, grows into place rather than sliding there.
      one.scale = one.fresh ? 0 : 0.2
      one.fresh = false
      return
    }
    one.scale = Math.min(1, one.scale + elapsed / 0.35)
    const speed = moved / elapsed
    const length = steps === undefined || speed < 0.7 ? gait(speed) : 2 * stepOf(speed)
    one.stride += (length / tall - one.stride) * ease(9, elapsed)
    if (steps !== undefined) one.phase = (steps / 2) % 1
    else if (cadence || length) one.phase = (one.phase + moved / (cadence || length)) % 1
  }

  const perform = (one: Body, act: number, delta: number) => {
    if (act === one.act) one.weight = Math.min(1, one.weight + delta * 4.5)
    else {
      one.weight = Math.max(0, one.weight - delta * 6)
      if (one.weight === 0) one.act = act
    }
  }

  const self = body()
  let pose = 0
  const showVisitor = (one: Body, at: THREE.Vector3, yaw: number, riding: keyof typeof RIDER | null, emote: number, emoteAt: number, lift: number, row: number, delta: number, seated = false, lean = 0, stunt: Stunt | null = null) => {
    const ride = riding ? RIDER[riding] : null
    const tall = figures.heightOf(row, 0.5)
    const [x, z] = ride ? [at.x + Math.sin(yaw) * ride.back, at.z + Math.cos(yaw) * ride.back] : [at.x, at.z]
    // Your own feet land when the walker says so, which is also when they are heard.
    carry(one, x, z, delta, tall, ride?.gear, one === self && !ride ? (stage.player as Player & { stride?: number }).stride : undefined)
    const entry = emoteAct(emote)
    const since = stage.time - emoteAt
    const emoting = entry && since >= 0 && since < entry.seconds ? entry.act : ACT.none
    const act = riding ? RIDING[riding] : seated ? ACT.seat : lift > 0.03 ? ACT.jump : emoting
    const swing = stunt && !riding && !seated ? swingOf(stunt, stage.time) : 0
    if (ride) [one.act, one.weight] = [act, 1]
    else if (stunt && swing) [one.act, one.weight] = [stunt.act, swing]
    else perform(one, act, delta)
    const y = at.y + lift + (ride ? ride.seat - SEAT * tall : seated ? (BENCH - SEAT * tall) * (one.act === ACT.seat ? one.weight : 0) : 0)
    Object.assign(draw, blankDraw())
    draw.x = one.x
    draw.y = y
    draw.z = one.z
    draw.ground = ground.heightAt(one.x, one.z)
    draw.yaw = yaw
    draw.look = row
    draw.seed = 0.5
    draw.phase = one.phase
    draw.stride = one.stride
    draw.act = one.act
    draw.weight = one.weight
    draw.selfie = one === self ? pose : 0
    draw.scale = 0.35 + 0.65 * one.scale
    draw.lean = riding && LEANS.has(riding) ? lean : 0
    figures.add(draw)
    return y + 1.72 * tall
  }

  const visitors = new Map<number, Visitor>()
  const updateVisitors = (delta: number) => {
    const { camera, player } = stage
    for (const remote of stage.remotes.values()) {
      let visitor = visitors.get(remote.id)
      if (!visitor) {
        const row = rows.pop()
        if (row === undefined) continue
        visitor = { ...body(), seen: 0, row, code: -1, yaw: remote.yaw, heading: remote.yaw, lean: 0, tag: { text: remote.name, at: new THREE.Vector3(), kind: 'person', reach: 34 } }
        visitors.set(remote.id, visitor)
      }
      visitor.seen = frame
      if (visitor.code !== remote.look) figures.setAvatar(visitor.row, (visitor.code = remote.look))
      // Turn smoothly between updates, the short way round.
      visitor.yaw += (((remote.yaw - visitor.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * ease(14, delta)
      // The same sum the vehicle under them does, so rider and bike tip over together.
      const turned = Math.atan2(Math.sin(remote.yaw - visitor.heading), Math.cos(remote.yaw - visitor.heading)) / Math.max(delta, 1e-3)
      visitor.heading = remote.yaw
      visitor.lean += ((remote.riding === 'cycle' ? THREE.MathUtils.clamp((turned * remote.speed) / 9.8, -0.5, 0.5) : 0) - visitor.lean) * ease(6, delta)
      const bench = stage.passengers?.get(remote.id)
      if (bench) visitor.yaw = bench.yaw
      const seated = remote.speed < 0.1 && indoors.id === 'common-room' && !!seatAt(remote.position.x, remote.position.z)
      const top = showVisitor(visitor, remote.position, visitor.yaw, bench ? 'passenger' : remote.riding, remote.emote, remote.emoteAt, 0, visitor.row, delta, seated, visitor.lean, stage.stunts?.get(remote.id) ?? null)
      visitor.tag.text = remote.name
      visitor.tag.at.set(visitor.x, top + 0.22, visitor.z)
      if (visitor.tag.at.distanceToSquared(camera.position) < 34 * 34) stage.tags.push(visitor.tag)
    }
    if (visitors.size > stage.remotes.size) {
      for (const [id, visitor] of visitors) {
        if (visitor.seen === frame) continue
        rows.push(visitor.row)
        visitors.delete(id)
      }
    }
    const posing = player.view === 'selfie' && player.emote < 0
    pose = Math.max(0, Math.min(1, pose + (posing ? delta : -delta) * 4))
    if (player.view !== 'first' && player.enabled) {
      // A scooter passes for a buggy in `riding` until that list knows about scooters; the walker says which it really is.
      const { mount = player.riding, lean = 0 } = player as Player & { mount?: keyof typeof RIDER | null; lean?: number }
      const bench = stage.passengers?.get(0)
      showVisitor(self, player.position, bench?.yaw ?? player.yaw, bench ? 'passenger' : player.riding && mount, player.emote, player.emoteAt, player.lift, OWN, delta, player.seated, lean, stage.stunts?.get(0) ?? null)
      self.scale = 1
    } else self.fresh = true
  }

  // Now and then somebody near the player says something, and it hangs over their head for a moment. Nothing is said twice in a visit.
  const line = { tag: { text: '', at: new THREE.Vector3(), kind: 'person', reach: 16 } as Tag, by: null as Agent | null, until: 0, next: 3, back: '', to: null as Agent | null }
  const said = new Set<string>()
  /** Whoever is close enough to answer: a friend in the same group, or somebody standing with them. */
  const beside = (one: Agent) => {
    let found: Agent | null = null
    let least = 2.6
    for (const other of agents) {
      if (other === one || !other.here || other.mood !== one.mood) continue
      const away = Math.hypot(other.x - one.x, other.z - one.z)
      if (away < least) [found, least] = [other, away]
    }
    return found
  }
  const speak = (by: Agent, text: string, to: Agent | null) => {
    const [first, back = ''] = halves(text)
    said.add(text)
    line.tag.text = first
    Object.assign(line, { by, back: to ? back : '', to, until: stage.time + (back ? 2.5 : 3.6), next: stage.time + 7.5 + hash(stage.time) * 5 })
  }
  /** What the player is up to that somebody nearby might remark on, or null. */
  const doing = (): Doing | null => {
    const { player, air, time } = stage
    if (player.riding) return player.speed < 5 ? null : (player as Player & { mount?: string | null }).mount === 'scooter' ? 'scooter' : player.riding === 'cycle' ? 'cycle' : null
    if (around.gesture === ACT.wave) return 'wave'
    if (around.gesture === ACT.dance || around.gesture === ACT.shuffle || around.gesture === ACT.kuthu) return 'dance'
    if (player.speed > 4.5) return around.kind === 'working' && air.hour > 8.3 && air.hour < 9.3 ? 'late' : 'run'
    if (player.speed > 0.2) still = time
    return !player.seated && time - still > 12 ? 'stand' : null
  }
  let still = 0
  const talk = () => {
    const { player, air, time } = stage
    if (line.by && time < line.until && line.by.here && line.by.quiet < time) {
      line.tag.at.set(line.by.x, line.by.y + (line.by.posture ? 1.25 + line.by.lift : 1.95), line.by.z)
      stage.tags.push(line.tag)
      return
    }
    if (line.by && line.back && line.to?.here) {
      line.tag.text = line.back
      Object.assign(line, { by: line.to, back: '', to: null, until: time + 3 })
      return
    }
    line.by = null
    const cue = crowd.cue()
    if (cue && player.enabled) return speak(cue.by, cue.text, null)
    const remark = doing()
    const noted = remark && !said.has(REMARKS[remark]) ? REMARKS[remark] : ''
    if ((time < line.next && !(noted && time > line.next - 6)) || !player.enabled) return
    line.next = time + 1.5
    let best: Agent | null = null
    let least = 10.5
    for (const one of agents) {
      if (!one.here || one.quiet > time || one.speed > 2 || (one.mood === 'walk' && (one.group?.members.length ?? 1) < 2)) continue
      if (noted && (one.role === 'guard' || one.mood === 'call')) continue
      const away = Math.hypot(one.x - player.position.x, one.z - player.position.z) + hash(one.id + Math.floor(time)) * 4
      if (away > 1.6 && away < least) [best, least] = [one, away]
    }
    if (!best) return
    const friend = beside(best)
    if (noted && (friend || !noted.includes(' / '))) return speak(best, noted, friend)
    const text = smallTalk(best.mood, air.hour, air.rain, hash(time * 3.3 + best.id), around.kind, said, !friend)
    if (text) speak(best, text, friend)
  }

  const spots = new Float32Array(agents.length * 2)
  const afoot = { spots, count: 0 }
  const wear = (avatar: Avatar | number) => figures.setAvatar(OWN, avatar)
  const gaze = new THREE.Vector3()
  const around: Around = { time: 0, hour: 12, rain: 0, px: 0, pz: 0, playerOn: true, ex: 0, ez: 0, fx: 0, fz: 0, hazards, kind: 'working', gesture: 0 }
  /** What kind of day it is by the campus calendar. Looked up now and then: it only changes at midnight. */
  let dated = -99
  const today = () => {
    if (stage.time - dated < 20) return
    dated = stage.time
    const day = dayOf(stage.now())
    around.kind = dayKind(dateOf(day).weekday, isExamWeek(day))
    shared.owls.value = around.kind === 'exam' ? 0.35 : 0.1
  }
  return {
    update(delta) {
      frame++
      const { camera, player, air } = stage
      around.time = stage.time
      around.hour = air.hour
      around.rain = air.rain
      around.px = player.position.x
      around.pz = player.position.z
      around.playerOn = player.enabled
      around.ex = camera.position.x
      around.ez = camera.position.z
      const level = Math.hypot(camera.getWorldDirection(gaze).x, gaze.z) || 1
      around.fx = gaze.x / level
      around.fz = gaze.z / level
      around.hazards = hazards
      today()
      const emoting = emoteAct(player.emote)
      around.gesture = emoting && stage.time - player.emoteAt < emoting.seconds && !player.riding ? emoting.act : 0
      // With reduced motion the crowd keeps its places but only ambles.
      crowd.step(stage.still ? delta * 0.35 : delta, around)
      // The beat fades out by itself if nobody has passed it on for a moment.
      const playing = stage.time - music.heard < 0.5 && !stage.still
      music.energy += ((stage.still ? 0.25 : playing ? 1 : 0.35) - music.energy) * ease(2, delta)
      setDance(playing ? music.pulse : 0, music.energy)
      figures.begin(camera)
      afoot.count = 0
      for (const one of agents) {
        if (!one.here) continue
        if (!one.posture) {
          spots[afoot.count * 2] = one.x
          spots[afoot.count * 2 + 1] = one.z
          afoot.count++
        }
        if (figures.sees(one.x, one.y, one.z)) showAgent(one)
      }
      updateVisitors(delta)
      talk()
      figures.end()
      animals.update(delta)
    },
    dispose() {
      figures.dispose()
      animals.dispose?.()
    },
    gather: crowd.gather,
    taken: (x, z) => crowd.taken(x, z) || animals.taken(x, z),
    holding: crowd.holding,
    dance(beat) {
      if (beat === null) return
      music.pulse = Math.max(0, Math.min(1, beat))
      music.heard = stage.time
    },
    wear,
    setAvatar: wear,
    avoid(list) {
      hazards = list
    },
    census: crowd.census,
    turns: crowd.turns,
    afoot,
    beasts: animals.beasts,
    get drawn() {
      return figures.drawn
    },
  }
}
