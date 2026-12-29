import * as THREE from 'three'
import { random } from './geo'
import { KERB, type Driver, type Hazard, type Highway } from './highway'
import type { Stage } from './stage'
import { RightOfWay, Traveller, type Bar, type Thing } from './traffic-claims'
import { Plan, type Errand, type Work } from './traffic-plan'
import { createBox, type Track } from './traffic-track'
import type { Point } from './types'
import type { Solids } from './walk-ground'
import { createVehicle, SIZE, type Fleet, type Kind, type Vehicle } from './vehicles'

/** One round trip every four minutes, by the clock, so everyone on campus sees the same bus in the same place. */
const EVERY = 240
/** How long a bus takes from the far end of the highway to the college road, about. */
const APPROACH = 55
/** Nothing appears closer than this to somebody on a road that has just been opened, in metres. */
const ROOM = 40
const YELLOW = '#e9ab1c'

type Role = 'shuttle' | 'commuter' | 'faculty' | 'errand' | 'tanker' | 'rider'
/** Off the map, on the highway on its way, on the campus roads, or standing in its place. */
type State = 'away' | 'sent' | 'driving' | 'parked'
export type Mover = Vehicle & {
  role: Role
  state: State
  who: Traveller
  /** Which slot in the yard or bay on the plaza is its own, and which journeys it makes. */
  place: number
  way: string
  errand: Errand | null
  driver: Driver | null
  /** Seconds until it next sets out. */
  idle: number
  /** Time saved up between updates when it is far away. */
  owed: number
  patience: number
  age: number
  /** The player is in it, and rides.ts draws it. */
  ridden: boolean
}

type Numbers = { shuttles: number; buses: number; cars: number; errands: [Kind, string][]; tanker: boolean; riders: number }
const NUMBERS: Record<Stage['tier'], Numbers> = {
  low: { shuttles: 2, buses: 3, cars: 3, errands: [['scooter', 'tower'], ['car', 'hostels']], tanker: false, riders: 1 },
  mid: { shuttles: 2, buses: 5, cars: 6, errands: [['scooter', 'tower'], ['scooter', 'hostels'], ['car', 'hostels'], ['motorbike', 'tower']], tanker: true, riders: 2 },
  high: { shuttles: 3, buses: 6, cars: 8, errands: [['scooter', 'tower'], ['scooter', 'hostels'], ['car', 'hostels'], ['motorbike', 'tower'], ['car', 'tower']], tanker: true, riders: 3 },
}

/** When things happen, in hours. */
const DAY = {
  shuttle: [6.5, 21.5], errand: [5.8, 22.8], rider: [11, 22.5],
  busIn: 7.6, busOut: 16.5, busGap: 0.045, carIn: 8.15, carOut: 16.8, carGap: 0.16,
  tanker: [[6.4, 8], [14, 15.5]],
} as const
const between = (hour: number, [from, to]: readonly [number, number]) => hour >= from && hour < to

/** Seconds from the start of a journey to a point along it, stops included, or the other way about. */
function timeTo(track: Track, s: number) {
  let time = 0
  for (let i = 1; i <= s && i < track.count; i++) time += 2 / (track.pace[i] + track.pace[i - 1])
  for (const halt of track.halts) if (halt.s < s) time += halt.wait
  return time
}
function reachedIn(track: Track, seconds: number) {
  let time = 0
  let next = 0
  for (let i = 1; i < track.count; i++) {
    if (track.halts[next]?.s === i - 1) time += track.halts[next++].wait
    time += 2 / (track.pace[i] + track.pace[i - 1])
    if (time > seconds) return i - 1
  }
  return track.count - 1
}

export function createCampusTraffic(stage: Stage, fleet: Pick<Fleet, 'show' | 'place'>, highway: Highway, solids: Pick<Solids, 'at'>) {
  const { tier, camera } = stage
  const next = random(57)
  const numbers = NUMBERS[tier]
  const side = highway.sides[0]
  const road = new RightOfWay()
  const booms: { open: number; wanted: number }[] = []
  const plan = new Plan(stage.campus, highway.north, solids.at)
  /** The map of journeys is a good deal of work to draw up, so it is done a little each frame. */
  let drawing: Work<void> | null = plan.draw()
  /** Carries on with it for about so many milliseconds. True once it is there. */
  const draw = (milliseconds: number) => {
    const until = performance.now() + milliseconds
    while (drawing) {
      if (drawing.next().done) {
        drawing = null
        side.minds(plan.mouth)
        for (let i = 0; i < plan.booms.length; i++) booms.push({ open: 0, wanted: 0 })
      } else if (performance.now() >= until) return false
    }
    return true
  }
  /** For whoever can't wait. */
  const need = () => {
    draw(Infinity)
    return plan
  }
  const movers: Mover[] = []
  const hazards: Hazard[] = []
  const slots: Hazard[] = []
  let work: Work<void> | null = null
  let nextSay = 0
  let trip = -1
  let turn = 0
  /** For a race: nobody drives, though whoever is parked stays parked. */
  let closed = false
  /** The road is just open again, with somebody quite possibly sitting on it. */
  let opening = false

  const add = (role: Role, kind: Kind, body: string, second: string, place = 0, way = '') => {
    const mover: Mover = {
      ...createVehicle(kind, body, second), role, state: 'away', who: new Traveller(need().journey('shuttle')?.track ?? null), place, way, errand: null, driver: null,
      idle: next() * 40, owed: 0, patience: 0, age: 0, ridden: false,
    }
    mover.plate = Math.floor(next() * 64)
    mover.dust = role === 'faculty' ? 0.15 + next() * 0.4 : 0.35 + next() * 0.5
    mover.extra = kind === 'scooter' && role === 'rider' ? 1 : next() < 0.3 ? 1 : 0
    movers.push(mover)
    slots.push({ x: 0, z: 0, yaw: 0, speed: 0, halfLength: SIZE[kind].length / 2, halfWidth: SIZE[kind].width / 2, person: false })
  }
  const recruit = () => {
    for (let i = 0; i < numbers.shuttles; i++) add('shuttle', 'bus', YELLOW, '#2a4f9c')
    for (let i = 0; i < need().slots; i++) add('commuter', 'bus', YELLOW, '#2a4f9c', i)
    const paints = ['#e9ebeb', '#8a1d1f', '#c9cdd0', '#23406b', '#e9ebeb', '#3a3f45', '#d8d2c0', '#8c9296']
    for (let i = 0; i < need().bays.length; i++) add('faculty', 'car', paints[i % paints.length], '#33475b', i)
    const colours: Partial<Record<Kind, string[]>> = { scooter: ['#5f7f92', '#e3e1d8'], car: ['#8a1d1f', '#c9cdd0'], motorbike: ['#17181a'] }
    numbers.errands.forEach(([kind, way], i) => add('errand', kind, colours[kind]![i % colours[kind]!.length], ['#b98a3c', '#c9c5b6', '#5a7d9c', '#8c3b3b'][i % 4], 0, way))
    if (numbers.tanker) add('tanker', 'tanker', '#2c6d8f', '#d8dcdc', 0, 'hostels')
    for (let i = 0; i < numbers.riders; i++) add('rider', 'scooter', '#26282c', ['#c4532a', '#7a3a6b', '#2f7a57'][i], i)
  }

  /** The journey a mover would make next to get where it belongs. */
  const journeyOf = ({ role, kind, place, way }: Mover, going: boolean) =>
    need().journey(role === 'shuttle' ? 'shuttle' : role === 'commuter' ? `${going ? 'leave' : 'arrive'} ${place}` : role === 'faculty' ? `${going ? 'unpark' : 'park'} ${place}`
      : role === 'rider' ? `deliver ${place}` : `${kind} ${way}`)
  const stays = ({ role }: Mover) => role === 'commuter' || role === 'faculty'

  /** Everything it has to wait for on the way: barriers, and a gap in the traffic at the end. */
  const barsFor = (mover: Mover, errand: Errand, from = 0) => {
    const bars: Bar[] = errand.booms.filter(({ s }) => s > from).map(({ s, boom }) => ({ s, ask: () => {
      booms[boom].wanted = 1.5
      return booms[boom].open > 0.92
    } }))
    const { merge } = errand
    if (merge) bars.push({ s: merge.s, ask: () => side.ask(mover, merge.zone.from, merge.zone.to, merge.zone.low) })
    return bars.sort((a, b) => a.s - b.s)
  }

  const assign = (mover: Mover, errand: Errand, s = 0) => {
    mover.errand = errand
    mover.who.follow(errand.track, s, stays(mover) && errand.on === null)
    mover.who.bars = barsFor(mover, errand, s)
  }

  /** Put somebody straight on their journey, or in their place, as if they had been here all along. */
  const drop = (mover: Mover, errand: Errand | null, s: number) => {
    if (!errand) return false
    if (opening && s < errand.track.length) {
      const i = Math.min(errand.track.count - 1, Math.round(s))
      const { x, z } = stage.player.position
      if (Math.hypot(errand.track.x[i] - x, errand.track.z[i] - z) < ROOM) return false
    }
    assign(mover, errand, s)
    if (!road.admit(mover.who)) return false
    mover.state = 'driving'
    mover.age = 0
    if (s >= errand.track.length) {
      mover.state = 'parked'
      road.park(mover.who)
    }
    pose(mover, 0, 0)
    return true
  }

  const homeHours = ({ role, place }: Mover): [number, number] => (role === 'commuter' ? [DAY.busIn + place * DAY.busGap * 2.2, DAY.busOut + place * DAY.busGap]
    // Not in the order they are parked in, or it would look like a drill.
    : [DAY.carIn + ((place * 5) % 8) * DAY.carGap, DAY.carOut + ((place * 3) % 8) * DAY.carGap])

  /** Everyone where they should be at this hour. */
  const reset = () => {
    const { hour } = stage.air
    const now = stage.now() / 1000
    while (road.travellers.length) road.leave(road.travellers[0])
    trip = Math.floor(now / EVERY)
    let bus = 0
    for (const mover of movers) {
      if (mover.driver) side.drop(mover.driver)
      side.forget(mover)
      mover.driver = null
      mover.state = 'away'
      mover.who.v = 0
      const { role } = mover
      if (stays(mover)) {
        const errand = journeyOf(mover, false)
        if (between(hour, homeHours(mover)) && errand) drop(mover, errand, errand.track.length)
      } else if (closed) {
        // It will be somewhere on its way again once the road is open.
      } else if (role === 'shuttle') {
        const errand = journeyOf(mover, false)
        const seconds = now - (trip - bus++) * EVERY - APPROACH
        if (errand && between(hour, DAY.shuttle) && seconds > 0) {
          const s = reachedIn(errand.track, seconds)
          // Only ever further on when somebody is in the way there.
          for (let on = s; on < errand.track.length - 130 && on < s + 4 * ROOM && mover.state === 'away'; on += opening ? ROOM : Infinity) drop(mover, errand, on)
        }
      } else if (role === 'errand' && between(hour, DAY.errand)) {
        const errand = journeyOf(mover, false)
        for (let go = 0; errand && go < 4 && mover.state === 'away'; go++) drop(mover, errand, Math.round(160 + next() * (errand.track.length - 420)))
      }
      if (mover.state === 'away') mover.idle = role === 'rider' ? 5 + next() * 60 : 3 + next() * 50
    }
    // The one that should be coming down the highway now hasn't been sent: let it be.
    if (now - trip * EVERY < APPROACH) trip--
  }

  /** Is it time for this one to set out from the highway? */
  const due = (mover: Mover, i: number) => {
    const { hour } = stage.air
    if (mover.idle > 0) return false
    switch (mover.role) {
      // In turn, so that each finds the ones before it already further up the line.
      case 'commuter': return between(hour, homeHours(mover)) && (mover.place === 0 || movers[i - 1].state === 'parked' || movers[i - 1].state === 'driving')
      case 'faculty': return between(hour, homeHours(mover))
      case 'errand': return between(hour, DAY.errand)
      case 'tanker': return DAY.tanker.some(span => between(hour, span))
      case 'rider': return between(hour, DAY.rider)
      default: return false
    }
  }

  const sendIn = (mover: Mover) => {
    const errand = journeyOf(mover, false)
    if (!errand || errand.off === null) return
    mover.driver = side.send(mover, errand.off)
    if (!mover.driver) return
    mover.state = 'sent'
    mover.errand = errand
  }

  /** On the highway, coming up to the turning: find room on the college road, then leave the one for the other. */
  const turnIn = (mover: Mover, delta: number) => {
    const { driver, errand, who } = mover
    if (!driver || !errand) return
    if (driver.exit - driver.s > 50) return
    if (!road.travellers.includes(who)) {
      mover.patience -= delta
      if (mover.patience > 0) return
      mover.patience = 0.25
      assign(mover, errand)
      if (!road.admit(who)) return
    }
    if (!driver.cleared) {
      who.sulk -= delta
      road.reserve(who, 7.5)
      driver.cleared = who.end >= Math.min(20, who.track.count - 1)
    }
    if (!driver.cleared || driver.s < driver.exit) return
    const { travelled, steer, lean, pitch, brake } = driver
    Object.assign(mover, { travelled, steer, lean, pitch, brake, state: 'driving', driver: null, age: 9 })
    // The highway may have gone on several steps at once, so not always at the very start.
    who.s = Math.min(who.end, driver.s - driver.exit)
    who.v = driver.v
    who.track.at(who.s, who)
    pose(mover, 0, 0)
    side.drop(driver)
  }

  const finish = (mover: Mover) => {
    const { who, errand } = mover
    if (who.stays) {
      mover.state = 'parked'
      mover.signal = 0
      road.park(who)
      return
    }
    side.join(mover, mover, (errand?.on ?? 0) + who.s - who.track.length, KERB, who.v)
    road.leave(who)
    mover.state = 'away'
    mover.idle = mover.role === 'tanker' ? 1500 : mover.role === 'rider' ? 40 + next() * 160 : 25 + next() * 70
  }

  let asking = 0
  const goHome = (mover: Mover, i: number) => {
    if (between(stage.air.hour, homeHours(mover))) return
    if (mover.role === 'commuter' && mover.place > 0) {
      const before = movers[i - 1]
      if (before.state === 'parked' || (before.state === 'driving' && before.who.s < 22)) return
    }
    // One at a time: working out whether there is a way home for somebody takes a moment.
    if (asking > 0) return
    asking = 0.2 + next() * 0.3
    const errand = journeyOf(mover, true)
    if (!errand) return
    const home = mover.who.track
    assign(mover, errand)
    if (road.admit(mover.who)) {
      mover.state = 'driving'
      return
    }
    mover.who.follow(home, home.length, true)
    road.park(mover.who)
  }

  /** How far a wheel is lifted by a speed bump under it. */
  const bumpAt = (x: number, z: number) => {
    for (const bump of need().bumps) {
      const [dx, dz] = [x - bump.x, z - bump.z]
      if (dx * dx + dz * dz > 30) continue
      const along = Math.abs(dx * Math.sin(bump.yaw) + dz * Math.cos(bump.yaw))
      if (along < 0.75 && Math.abs(dx * Math.cos(bump.yaw) - dz * Math.sin(bump.yaw)) < bump.width / 2) return 0.07 * Math.cos((along / 0.75) * Math.PI / 2) ** 2
    }
    return 0
  }

  /** Makes the drawn vehicle match the one on the road: lean, steer, nod, and going over bumps. */
  const pose = (mover: Mover, delta: number, braking: number) => {
    const { who } = mover
    const { track, s, v } = who
    const { front, rear } = track.frame
    const ease = (rate: number) => 1 - Math.exp(-delta * rate)
    mover.x = who.x
    mover.z = who.z
    mover.yaw = who.yaw
    mover.speed = v
    const steer = track.steerAt(s)
    mover.steer += (steer - mover.steer) * (delta ? ease(8) : 1)
    const bend = Math.tan(steer) / (front - rear)
    const slim = SIZE[mover.kind].width < 1
    const lean = slim ? Math.atan((bend * v * v) / 9.8) : THREE.MathUtils.clamp(-bend * v * v * 0.012, -0.03, 0.03)
    mover.lean += (lean - mover.lean) * ease(6)
    mover.brake += (braking - mover.brake) * ease(9)
    const [fx, fz] = [-Math.sin(who.yaw), -Math.cos(who.yaw)]
    const [a, b] = [bumpAt(who.x + fx * front, who.z + fz * front), bumpAt(who.x + fx * rear, who.z + fz * rear)]
    const nod = slim ? 0 : braking * -0.008
    mover.pitch += (nod + (a - b) / (front - rear) - mover.pitch) * ease(18)
    mover.y += ((a * -rear + b * front) / (front - rear) - mover.y) * ease(18)
    const turning = track.yaw[Math.min(track.count - 1, Math.round(s) + 16)] - track.yaw[Math.round(s)]
    const halt = track.halts[who.halt]
    mover.signal = who.waiting ? (mover.role === 'rider' ? 0 : 3) : halt && halt.s - s < 30 ? 1 : Math.abs(turning) > 0.55 ? (turning > 0 ? 1 : 2) : 0
  }

  const complain = (mover: Mover, delta: number) => {
    const { who, kind } = mover
    mover.patience = who.held && who.v < 0.4 ? mover.patience + delta : Math.min(0, mover.patience + delta)
    if (mover.patience < 1.4) return
    // One polite honk, then another a good while later.
    mover.patience = -5 - next() * 3
    stage.bus.emit('horn', { at: new THREE.Vector3(mover.x, 1.2, mover.z), kind: kind === 'bus' || kind === 'tanker' ? 'bus' : kind === 'car' ? 'car' : 'auto' })
    const { position } = stage.player
    if (stage.time < nextSay || Math.hypot(mover.x - position.x, mover.z - position.z) > 14) return
    nextSay = stage.time + 60
    stage.bus.emit('say', { text: kind === 'bus' ? 'the bus would like the road back' : 'someone is waiting, politely for now' })
  }

  const drive = (mover: Mover, delta: number) => {
    const { who } = mover
    const from = who.s
    const off = mover.errand?.off
    who.leash = typeof off === 'number' && from < 26 ? side.roomAhead(off + from, SIZE[mover.kind].width / 2, SIZE[mover.kind].length / 2) - off : Infinity
    const braking = road.drive(who, delta)
    const at = Math.min(who.track.count - 1, Math.round(who.s))
    mover.travelled += (who.s - from) * who.track.gear[at]
    pose(mover, delta, braking)
    complain(mover, delta)
    if (who.done) finish(mover)
  }

  const liftBooms = (delta: number) => {
    for (const mover of movers) {
      if (mover.state !== 'driving' || !mover.errand) continue
      const { who, errand } = mover
      // Never lowered on to somebody's roof.
      for (const { s, boom } of errand.booms) if (who.end >= s - 1 && who.s < s + SIZE[mover.kind].length + 2) booms[boom].wanted = Math.max(booms[boom].wanted, 0.6)
    }
    for (const boom of booms) {
      boom.wanted -= delta
      boom.open = THREE.MathUtils.clamp(boom.open + (boom.wanted > 0 ? delta / 1.1 : -delta / 1.8), 0, 1)
    }
  }

  const dispatch = (delta: number) => {
    const latest = Math.floor(stage.now() / 1000 / EVERY)
    const isRunning = between(stage.air.hour, DAY.shuttle)
    asking -= delta
    movers.forEach((mover, i) => {
      mover.idle -= delta
      if (mover.state === 'parked') return goHome(mover, i)
      if (mover.state === 'sent') return turnIn(mover, delta)
      if (mover.state !== 'away') return
      if (mover.role === 'shuttle') {
        if (latest <= trip || !isRunning) return
        sendIn(mover)
        if (mover.driver) trip = latest
      } else if (due(mover, i)) sendIn(mover)
    })
    if (!isRunning) trip = latest
  }

  const show = () => {
    const lit = stage.air.night > 0.25 || stage.air.rain > 0.5
    hazards.length = 0
    movers.forEach((mover, i) => {
      if (mover.state !== 'driving' && mover.state !== 'parked') return
      const parked = mover.state === 'parked'
      mover.lit = lit && !parked
      const slot = slots[i]
      slot.x = mover.x
      slot.z = mover.z
      slot.yaw = mover.yaw
      slot.speed = mover.speed
      hazards.push(slot)
      if (!mover.ridden) fleet.show(mover, Math.min(1, 0.02 + mover.age * 2))
    })
    need().booms.forEach(({ x, z, yaw, width }, i) => {
      const { open } = booms[i]
      fleet.place('boom', x, 0, z, yaw, width / 5.2, open * open * (3 - 2 * open) * 1.4)
    })
    for (const { x, z, yaw, width } of need().bumps) fleet.place('bump', x, 0, z, yaw, width)
  }

  /**
   * Somewhere close by, out of the way of every journey and of the highway, for something left at a spot.
   * Null when it is out of the way already.
   */
  const aside = (x: number, z: number, yaw: number, halfLength: number, halfWidth: number): Point | null => {
    const box = Object.assign(createBox(), { yaw, along: halfLength + 0.35, across: halfWidth + 0.35, reach: Math.hypot(halfLength + 0.35, halfWidth + 0.35) })
    const tracks = need().tracks()
    const mark = { s: 0, left: 0 }
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)]
    const clear = (px: number, pz: number) => {
      box.x = px
      box.z = pz
      for (const { route } of highway.sides) if (route.locate(px, pz, mark) < 6.4 + halfWidth) return false
      if (tracks.some(track => track.meets(0, track.count - 1, box, 0.3) >= 0)) return false
      for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) if (solids.at(px + a * halfWidth * cos + b * halfLength * sin, pz - a * halfWidth * sin + b * halfLength * cos)) return false
      return true
    }
    if (clear(x, z)) return null
    for (let away = 0.6; away < 16; away += 0.6) for (let i = 0; i < 16; i++) {
      const [px, pz] = [x + Math.cos(i * 0.3927) * away, z + Math.sin(i * 0.3927) * away]
      if (clear(px, pz)) return [px, pz]
    }
    return null
  }

  return {
    get plan() {
      return need()
    },
    get booms() {
      need()
      return booms
    },
    road, aside, movers,
    /** The ones on the roads or parked right now, for walking round and for highway drivers to give way to. */
    hazards: hazards as readonly Hazard[],
    /** True once every journey has been worked out. */
    get ready() {
      return movers.length > 0
    },
    /** Buses you can catch. */
    isBus: (mover: Mover) => mover.role === 'shuttle' && mover.state === 'driving',
    stopName: ({ who }: Mover) => who.track.halts[who.halt]?.name ?? null,
    /** Seconds until the next bus comes through the gate. */
    nextBus() {
      const errand = plan.journey('shuttle')
      if (!errand) return EVERY
      const reach = APPROACH + timeTo(errand.track, errand.booms[0]?.s ?? 0)
      return (((reach - stage.now() / 1000) % EVERY) + EVERY) % EVERY
    },
    /** Shuts the college roads to everything with a timetable, or opens them again. Saying the same thing twice is fine. */
    close(on: boolean) {
      if (closed === on) return
      closed = on
      opening = !on
      if (movers.length) reset()
      opening = false
    },
    update(delta: number, things: readonly Thing[]) {
      if (!movers.length) {
        // A little of the planning each frame, so nobody notices it happening.
        if (!draw(1)) return
        work ??= plan.prepare(numbers.buses, numbers.cars, [...numbers.errands.map(([kind, way]) => `${kind} ${way}`), ...(numbers.tanker ? ['tanker hostels'] : [])], numbers.riders)
        const until = performance.now() + 1
        let done = false
        while (!done && performance.now() < until) done = !!work.next().done
        if (!done) return
        recruit()
        reset()
      }
      if (highway.jumped) reset()
      road.things = things
      if (!closed) dispatch(delta)
      liftBooms(delta)
      turn++
      for (let i = 0; i < movers.length; i++) {
        const mover = movers[i]
        if (mover.state === 'away' || mover.state === 'sent') continue
        mover.age += delta
        if (mover.state === 'parked') continue
        mover.owed += delta
        const far = (mover.x - camera.position.x) ** 2 + (mover.z - camera.position.z) ** 2 > 170 * 170
        if (far && (turn + i) % 4) continue
        const steps = Math.min(6, Math.ceil(mover.owed / 0.07))
        const share = Math.min(0.07, mover.owed / steps)
        for (let k = 0; k < steps && mover.state === 'driving'; k++) drive(mover, share)
        mover.owed = 0
      }
      show()
    },
  }
}
export type CampusTraffic = ReturnType<typeof createCampusTraffic>
