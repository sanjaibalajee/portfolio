import { STROLL } from './paths'
import { ACT, POSTURE } from './people-acts'
import type { Agent, Around, CrowdSite } from './people-crowd'
import type { Plan } from './people-day'
import type { Role } from './people-looks'
import { GARDEN, GATE, GATE_FACING, TOWER } from './places'
import type { Seat } from './seats'

/**
 * The people who are not going anywhere: two on a bench, friends on the steps, a pair walking slowly round the tower,
 * the guards at the gate and the gardeners. Each little scene looks after two to four of the crowd.
 */
type Scene = {
  kind: 'pair' | 'friends' | 'stroll' | 'guard' | 'gardener'
  members: Agent[]
  /** How full the benches must be before this one is taken, 0 to 1. */
  need: number
  id: number
  on: boolean
  seat: Seat | null
  x: number; z: number
  theme: number
  /** For the strollers: where they are round the ring, which way they go, and how far into meeting up they are. */
  angle: number; turn: number; stage: number; since: number
  glance: number
}

const TAU = Math.PI * 2
/** Past this many metres nobody can tell one bench from another. */
const FAR_BENCH = 120
const facing = (dx: number, dz: number) => Math.atan2(-dx, -dz)
const hash = (n: number) => {
  const value = Math.sin(n * 127.1) * 43758.5453
  return value - Math.floor(value)
}
const wrap = (angle: number) => ((angle + Math.PI * 3) % TAU) - Math.PI
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))

const LAYOUT = {
  low: { guards: 1, gardeners: 0, strolls: 1, pairs: 1, friends: [] as number[], loners: 1 },
  mid: { guards: 2, gardeners: 1, strolls: 2, pairs: 3, friends: [3], loners: 2 },
  high: { guards: 2, gardeners: 2, strolls: 3, pairs: 7, friends: [4, 4, 3], loners: 1 },
}

export function createScenes(agents: Agent[], site: CrowdSite, seats: readonly Seat[], redress: (agent: Agent, role?: Role) => void, next: () => number) {
  const layout = LAYOUT[site.tier]
  const scenes: Scene[] = []
  const taken = new Set<Seat>()
  let free = 0
  const scene = (kind: Scene['kind'], size: number, need: number) => {
    const members = agents.slice(free, free + size)
    free += members.length
    if (members.length < size) return
    for (const member of members) member.group = null
    scenes.push({ kind, members, need, id: scenes.length + 1, on: false, seat: null, x: 0, z: 0, theme: 0, angle: next() * TAU, turn: next() < 0.5 ? 1 : -1, stage: 0, since: 0, glance: 0 })
  }
  for (let k = 0; k < layout.guards; k++) scene('guard', 1, k ? 0.3 : -1)
  for (let k = 0; k < layout.gardeners; k++) scene('gardener', 1, 0)
  // Thresholds are spread out so that the benches fill one by one as the evening comes on.
  const seated = layout.pairs + layout.friends.length + layout.loners
  let order = 0
  const turnOf = () => (0.04 + (0.9 * order++) / Math.max(1, seated)) % 1
  for (let k = 0; k < Math.max(layout.pairs, layout.friends.length, layout.strolls); k++) {
    if (k < layout.pairs) scene('pair', 2, turnOf())
    if (k < layout.strolls) scene('stroll', 2, 0.05 + k * 0.3)
    if (k < layout.friends.length) scene('friends', layout.friends[k], turnOf())
  }
  for (let k = 0; k < layout.loners; k++) scene('friends', 1, turnOf())

  const hide = (one: Scene) => {
    for (const member of one.members) Object.assign(member, { here: false, fixed: false })
    if (one.seat) taken.delete(one.seat)
    one.seat = null
    one.on = false
  }

  /** Sits the members of a scene side by side on a bench or a step, turned a little towards the middle. */
  const sit = (one: Scene, seat: Seat) => {
    const [fx, fz] = [-Math.sin(seat.yaw), -Math.cos(seat.yaw)]
    const [rx, rz] = [-fz, fx]
    const step = seat.height < 0.3
    const top = site.height(seat.x, seat.z) + seat.height
    const count = one.members.length
    one.members.forEach((member, k) => {
      const across = (k - (count - 1) / 2) * (count === 2 ? 0.5 : 0.58)
      // On a step you sit on its edge, a little behind the spot your feet are on.
      const [x, z] = [seat.x + rx * across - fx * (step ? 0.3 : 0.04), seat.z + rz * across - fz * (step ? 0.3 : 0.04)]
      redress(member, 'student')
      Object.assign(member, {
        here: true, leaving: false, fresh: true, fixed: true, scale: 1, wantX: x, wantZ: z, lift: top - site.height(x, z), posture: step ? POSTURE.step : POSTURE.bench,
        faceYaw: seat.yaw + (count > 1 ? clamp(-across * 0.9, -0.32, 0.32) : 0), side: across < 0 ? -1 : 1, mood: one.kind === 'pair' ? 'pair' : 'friends',
        rest: ACT.none, full: 1, gazeYaw: 0, gazePitch: 0, pushX: 0, pushZ: 0,
      })
    })
    one.seat = seat
    one.x = seat.x
    one.z = seat.z
    one.on = true
    one.theme = Math.floor(next() * 5)
    taken.add(seat)
  }

  const findSeat = (one: Scene, around: Around, first: boolean) => {
    let found: Seat | null = null
    let best = 0
    for (const seat of seats) {
      if (taken.has(seat) || seat.places < one.members.length || (one.kind === 'pair' && seat.height < 0.3 && seat.places > 3)) continue
      if (!first && Math.hypot(seat.x - around.ex, seat.z - around.ez) < 34) continue
      const weight = (seat.where === 'tower' ? 3 : seat.where === 'path' ? 1.6 : 1.2) * (one.kind === 'friends' && seat.height < 0.3 ? 2.5 : 1) * next()
        // Few benches are taken at once, so mostly the ones somebody will walk past.
        / (1 + Math.hypot(seat.x - around.px, seat.z - around.pz) / 40)
      if (weight > best) [found, best] = [seat, weight]
    }
    return found
  }

  /** Who does what on a bench or a step just now. Changes every few seconds, and the whole mood every half minute or so. */
  const occupy = (one: Scene, around: Around, time: number, dusk: boolean, quiet: boolean) => {
    const beat = Math.floor((time + one.id * 3.7) / 6.5)
    const mood = one.kind === 'pair' ? Math.floor(hash(one.id * 7.3 + Math.floor((time + one.id * 11) / 38)) * 5) : one.theme
    const roll = hash(beat * 1.37 + one.id * 9.1)
    one.members.forEach((member, k) => {
      const lead = k === 0
      let [act, full, yaw, pitch] = [ACT.none as number, 1, 0, 0]
      if (one.kind === 'pair') {
        const turn = (beat + k) % 2 === 0
        if (mood === 0) [act, yaw, pitch] = lead ? [ACT.share, 0, 0] : [roll < 0.3 ? ACT.laugh : ACT.none, 0.5 * member.side, -0.25]
        else if (mood === 1) act = turn || roll < 0.4 ? ACT.cone : ACT.chat
        else if (mood === 2) [act, yaw] = turn ? [roll < 0.3 ? ACT.laugh : ACT.chat, 0.3 * member.side] : [ACT.none, 0.55 * member.side]
        else if (mood === 3) [act, full] = [ACT.rest, 0.42]
        else if (dusk) [act, pitch] = lead ? [ACT.rest, 0] : [roll < 0.5 ? ACT.none : ACT.phone, 0]
        else [act, yaw] = turn ? [ACT.chat, 0.4 * member.side] : [ACT.none, 0.5 * member.side]
      } else if (one.members.length === 1) act = one.theme % 2 ? ACT.read : roll < 0.6 ? ACT.phone : ACT.watch
      else if (mood === 0) act = lead ? ACT.strum : roll < 0.25 && k === 1 ? ACT.clap : ACT.none
      else if (mood === 1) act = roll < 0.18 && k === beat % one.members.length ? ACT.laugh : ACT.cards
      else if (mood === 2) act = lead ? ACT.cake : roll < 0.3 ? ACT.cheer : ACT.clap
      else if (mood === 3) [act, full] = lead ? [ACT.rest, 1] : [k % 2 ? ACT.read : ACT.phone, 1]
      else act = k === beat % one.members.length && roll < 0.5 ? ACT.chat : ACT.read
      if (quiet) {
        // Somebody has walked right up: stop, and look round at them.
        const towards = wrap(facing(around.px - member.x, around.pz - member.z) - member.yaw)
        ;[act, yaw, pitch] = [act === ACT.cake || act === ACT.strum || act === ACT.cards ? act : ACT.none, time < one.glance ? clamp(towards, -1.1, 1.1) : 0, 0.08]
        member.quiet = time + 4
      }
      member.rest = act
      member.full = full
      member.gazeYaw += (yaw - member.gazeYaw) * 0.12
      member.gazePitch += (pitch - member.gazePitch) * 0.12
    })
  }

  const ringAt = (angle: number, radius: number) => [TOWER[0] + Math.cos(angle) * radius, TOWER[1] + Math.sin(angle) * radius] as const

  /** Two meeting by the tower and then walking slowly round it: one waits and checks the time, the other turns up and waves. */
  const stroll = (one: Scene, delta: number, around: Around, time: number, wet: number) => {
    const [a, b] = one.members
    const [wx, wz] = ringAt(one.angle, STROLL + 0.2)
    const unseen = Math.hypot(wx - around.ex, wz - around.ez) > 30
    if (!one.on) {
      if (!unseen && one.since > 0) return
      for (const member of one.members) redress(member, 'student')
      a.carries = true
      b.carries = false
      one.angle = hash(time + one.id) * TAU
      one.stage = wet > 0.3 ? 3 : 0
      one.since = time + 12 + hash(one.id + time) * 26
      one.on = true
      const [x, z] = ringAt(one.angle, STROLL + 0.2)
      Object.assign(a, { here: !site.blocked(x, z), fresh: true, fixed: false, scale: 1, wantX: x, wantZ: z, faceYaw: facing(TOWER[0] - x, TOWER[1] - z), posture: POSTURE.stand, lift: 0, mood: 'pair', pace: 1.2, full: 1 })
      Object.assign(b, { here: false, fixed: false, posture: POSTURE.stand, lift: 0, mood: 'pair', full: 1 })
      if (!a.here) one.on = false
      return
    }
    const gap = 0.6 * one.turn
    if (one.stage === 0) {
      a.rest = Math.floor(time / 5 + one.id) % 3 ? ACT.watch : ACT.phone
      const [x, z] = ringAt(one.angle + gap, STROLL)
      if (time > one.since && Math.hypot(x - around.ex, z - around.ez) > 26 && !site.blocked(x, z)) {
        Object.assign(b, { here: true, fresh: true, scale: 1, wantX: x, wantZ: z, faceYaw: 0, pace: 1.35, rest: ACT.none })
        one.stage = 1
        one.since = one.angle + gap
      }
    } else if (one.stage === 1) {
      // `since` is where the latecomer has got to round the ring.
      one.since -= (Math.sign(gap) * 1.3 * delta) / STROLL
      const left = Math.abs(one.since - one.angle) * STROLL
      const [x, z] = ringAt(one.since, STROLL + 0.2)
      Object.assign(b, { wantX: x, wantZ: z, rest: left < 10 ? ACT.wave : ACT.none })
      a.rest = left < 11 ? ACT.wave : ACT.watch
      a.faceYaw = facing(b.x - a.x, b.z - a.z)
      if (left < 0.75) [one.stage, one.since] = [2, time + 6]
    } else if (one.stage === 2) {
      a.faceYaw = facing(b.x - a.x, b.z - a.z)
      b.faceYaw = facing(a.x - b.x, a.z - b.z)
      a.rest = ACT.laugh
      b.rest = ACT.chat
      if (time > one.since) [one.stage, one.since] = [3, time + 90]
    } else {
      one.angle += (one.turn * 0.72 * delta) / STROLL
      const close = wet > 0.3 ? 0.24 : 0.32
      const holding = one.id % 3 !== 0 && wet < 0.3
      one.members.forEach((member, k) => {
        const [x, z] = ringAt(one.angle, STROLL + (k ? close : -close))
        const inner = (k ? -1 : 1) * one.turn
        Object.assign(member, { here: true, wantX: x, wantZ: z, pace: 1.15, side: inner, rest: holding ? ACT.hand : Math.floor(time / 6 + k) % 2 ? ACT.chat : ACT.none, faceYaw: facing(-Math.sin(one.angle) * one.turn, Math.cos(one.angle) * one.turn) })
      })
      if (time > one.since && unseen && wet < 0.3) hide(one)
    }
  }

  const post = (one: Scene, around: Around, hour: number, wet: number, time: number) => {
    const [member] = one.members
    if (one.kind === 'guard') {
      const wanted = one.need < 0 || (hour > 6 && hour < 21.5)
      if (wanted === one.on) return
      if (!wanted) return hide(one)
      // One either side of the gate road, a few steps inside, watching who comes in.
      const side = one.id % 2 ? 1 : -1
      for (const out of [5.2, 6.4, 4, 7.5]) {
        const [x, z] = [GATE[0] - GATE_FACING[0] * 6 - GATE_FACING[1] * out * side, GATE[1] - GATE_FACING[1] * 6 + GATE_FACING[0] * out * side]
        if (site.blocked(x, z)) continue
        if (member.role !== 'guard') redress(member, 'guard')
        Object.assign(member, { here: true, fresh: true, fixed: true, scale: 1, wantX: x, wantZ: z, faceYaw: facing(GATE_FACING[0] * 0.6 + GATE_FACING[1] * side, GATE_FACING[1] * 0.6 - GATE_FACING[0] * side), rest: ACT.guard, mood: 'guard', posture: POSTURE.stand, lift: 0 })
        one.on = true
        return
      }
      return
    }
    const wanted = hour > 7.5 && hour < 16.6 && wet < 0.2
    const far = Math.hypot(member.x - around.ex, member.z - around.ez) > 34
    if (!wanted && one.on && far) return hide(one)
    if (wanted && !one.on) {
      const angle = one.id * 2.4 + hash(one.id + Math.floor(time / 600)) * 2
      const [x, z] = [GARDEN[0] + Math.cos(angle) * 23, GARDEN[1] + Math.sin(angle) * 23]
      if (site.blocked(x, z) || (one.since > 0 && Math.hypot(x - around.ex, z - around.ez) < 34)) return
      if (member.role !== 'gardener') redress(member, 'gardener')
      Object.assign(member, { here: true, fresh: true, fixed: false, scale: 1, wantX: x, wantZ: z, faceYaw: angle, pace: 0.8, mood: 'walk', posture: POSTURE.stand, lift: 0 })
      one.on = true
      one.since = 1
    }
    if (!one.on) return
    // Weed for a while, stand up and stretch, move along a little.
    const spell = Math.floor((time + one.id * 13) / 9)
    const kind = spell % 4
    member.rest = kind < 2 ? ACT.crouch : kind === 2 ? ACT.hips : ACT.none
    if (kind === 3 && member.speed < 0.05 && hash(spell) < 0.04) {
      const [x, z] = [member.wantX + (hash(spell * 3.1) - 0.5) * 5, member.wantZ + (hash(spell * 5.3) - 0.5) * 5]
      if (!site.blocked(x, z)) [member.wantX, member.wantZ] = [x, z]
    }
  }

  let started = false
  return {
    update(delta: number, around: Around, plan: Plan, time: number) {
      const wet = clamp((around.rain - 0.12) * 3, 0, 1)
      const dusk = around.hour > 17.6 && around.hour < 21
      const near = seats.some(seat => Math.hypot(seat.x - around.px, seat.z - around.pz) < FAR_BENCH / 2)
      for (const one of scenes) {
        if (one.kind === 'guard' || one.kind === 'gardener') post(one, around, around.hour, wet, time)
        else if (one.kind === 'stroll') {
          if (one.need < plan.pairs + 0.02 || one.on) stroll(one, delta, around, time, wet)
          if (one.on && one.need >= plan.pairs + 0.02 && Math.hypot(one.members[0].x - around.ex, one.members[0].z - around.ez) > 34) hide(one)
        } else {
          const wanted = one.need < plan.pairs
          if (wanted !== one.on) {
            if (!wanted) {
              if (Math.hypot(one.x - around.ex, one.z - around.ez) > 34 || wet > 0.5) hide(one)
            } else {
              const seat = findSeat(one, around, !started)
              if (seat) sit(one, seat)
            }
          }
          if (!one.on) continue
          // Left far behind, with a bench nearer to hand: get up from here and sit down there.
          if (near && Math.hypot(one.x - around.px, one.z - around.pz) > FAR_BENCH) {
            hide(one)
            continue
          }
          const close = around.playerOn && Math.hypot(one.x - around.px, one.z - around.pz) < 2.7
          if (close && time > one.glance + 6) one.glance = time + 1.6
          occupy(one, around, time, dusk, close || time < one.glance + 2.4)
        }
      }
      started = true
    },
  }
}
