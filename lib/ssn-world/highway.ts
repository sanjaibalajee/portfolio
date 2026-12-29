import * as THREE from 'three'
import { atOnce, type InSteps } from './bit-by-bit'
import { random } from './geo'
import { GATE } from './places'
import { Route } from './route'
import type { Stage } from './stage'
import { evenly, nearestOn } from './traffic-roads'
import { soften } from './traffic-track'
import type { Campus, Point } from './types'
import { createVehicle, SIZE, type Fleet, type Kind, type Vehicle } from './vehicles'

type Manner = {
  /** Metres a second on an open road, from the slowest driver to the fastest. */
  pace: [number, number]
  pull: number
  /** How common they are by day and in the small hours. */
  day: number
  late: number
  /** The chance of pulling in at the college gate for passengers. */
  halts: number
  horn: 'bus' | 'auto' | 'car'
}

const MANNERS: Partial<Record<Kind, Manner>> = {
  motorbike: { pace: [11, 19], pull: 3, day: 24, late: 12, halts: 0, horn: 'auto' },
  scooter: { pace: [9, 14], pull: 2.2, day: 14, late: 3, halts: 0, horn: 'auto' },
  car: { pace: [12, 21], pull: 2.3, day: 24, late: 16, halts: 0, horn: 'car' },
  auto: { pace: [8, 12], pull: 1.7, day: 17, late: 5, halts: 0.22, horn: 'auto' },
  share: { pace: [9, 13], pull: 1.6, day: 13, late: 2, halts: 0.45, horn: 'auto' },
  bus: { pace: [10, 14], pull: 1.1, day: 7, late: 1, halts: 0.5, horn: 'bus' },
  tempo: { pace: [11, 16], pull: 1.5, day: 5, late: 4, halts: 0, horn: 'bus' },
  lorry: { pace: [8, 12], pull: 0.9, day: 5, late: 13, halts: 0, horn: 'bus' },
  tanker: { pace: [8, 12], pull: 0.9, day: 3, late: 2, halts: 0, horn: 'bus' },
}
const MIX = Object.keys(MANNERS) as Kind[]

const PAINTS: Partial<Record<Kind, string[]>> = {
  auto: ['#e6b012', '#e9b91c', '#dba50f'],
  share: ['#e5b521', '#e3e2da', '#d9ab1a', '#b9bec0', '#e6bd2e'],
  bus: ['#a81e22', '#2a5f9e', '#e4e6e3', '#a81e22', '#2d7d62'],
  tempo: ['#eeeeea', '#e8e6dc', '#cfd3d5', '#eeeeea'],
  lorry: ['#d9801f', '#2c6d8f', '#c9a227', '#a8322a', '#3a7a4c'],
  tanker: ['#2c6d8f', '#d9801f', '#3a7a4c'],
  car: ['#eceeee', '#d9dcdd', '#eceeee', '#8c9296', '#3a3f45', '#8a1d1f', '#23406b', '#5a4636', '#c9c4b4'],
  motorbike: ['#17181a', '#8d1a1c', '#1c2f57', '#17181a', '#3d4144'],
  scooter: ['#e3e1d8', '#8b2030', '#26282c', '#5f7f92', '#c8a24a', '#6e3b57'],
}
const SHIRTS = ['#5a7d9c', '#c9c5b6', '#8c3b3b', '#3f5a45', '#d8d6cc', '#50466e', '#b98a3c', '#2f3b4c', '#a35d4b', '#7b8a94']
const TRIMS: Partial<Record<Kind, string[]>> = {
  auto: ['#a2905f', '#9a8a58', '#8d9196'],
  bus: ['#e9e4d2', '#f0d27a', '#2a4f9c', '#e9e4d2'],
  tempo: ['#a8322a', '#2a5f9e', '#3f7f56', '#d99a1f'],
  lorry: ['#c63a2b', '#e0b32a', '#2f7a57', '#28548c'],
  tanker: ['#d8dcdc', '#8fb6c9', '#e4e0d2'],
}

/** Left lane, right lane, and for two-wheelers the kerb and the gap between lanes. */
const LANES = [3.4, 0.4, -2.6]
const GAPS = [4.6, 1.9, -1.1, 3.4, 0.4, -2.6]
/** Where vehicles bound for the college keep, and where those coming out join. */
export const KERB = LANES[0]
const TALL = 60
/** Nobody comes closer than this, side to side or end to end. */
const SIDE = 0.16
const END = 0.45
/** How far over the line somebody may stop who was asked to keep a stretch of road clear. */
const LINE = 0.3
/** Slower than this round a bend and the lanes merge into one. */
const TIGHT = 11.5
/** How near a spot must be to count as on or beside the road, and how near something must be for drivers to mind it. */
const REACH = 30
const WATCHED = 13

export type Driver = Vehicle & {
  s: number
  left: number
  slide: number
  target: number
  v: number
  want: number
  think: number
  wander: number
  half: { length: number; width: number }
  /** Half the road it takes up across, allowing for being turned a little. */
  broad: number
  /** How far it is turned from the road. */
  skew: number
  /** 1 on the way to the gate stop, 2 standing at it, 0 otherwise. */
  halting: 0 | 1 | 2
  wait: number
  /** Leaves the highway here, once the college road has room for it. */
  exit: number
  cleared: boolean
}

/** Something on the road that the drivers can see but don't control: you, or a college bus turning in. */
export type Hazard = { x: number; z: number; yaw: number; speed: number; halfWidth: number; halfLength: number; person: boolean }
/** A stretch of the left lane kept empty so that somebody can come out into it. */
type Zone = { from: number; to: number; low: number; who: object }

/** How busy the road is at each hour, 0 to 1. */
export function bustle(hour: number) {
  const bump = (centre: number, width: number) => Math.exp(-(((hour - centre) / width) ** 2))
  const awake = THREE.MathUtils.smoothstep(hour, 4.6, 7.5) * (1 - THREE.MathUtils.smoothstep(hour, 20, 23.6))
  return Math.min(1, 0.1 + awake * (0.42 + 0.55 * bump(9, 1.5) + 0.6 * bump(18.5, 1.9)))
}

const blank = (kind: Kind): Driver => ({
  ...createVehicle(kind), s: 0, left: 0, slide: 0, target: 0, v: 0, want: 0, think: 0, wander: 0, half: { length: 1, width: 1 }, broad: 1, skew: 0, halting: 0, wait: 0, exit: Infinity, cleared: false,
})

/**
 * One carriageway. Everybody keeps a sensible distance by choice, and on top of that no move is ever made
 * that would bring two of them together: each goes in turn, front first, and only as far as there is room.
 */
export class Side {
  private drivers: Driver[] = []
  private spare: Driver[] = []
  private entry = 0
  private seen = { s: 0, left: 0 }
  private spot = { x: 0, z: 0, yaw: 0 }
  private hazards: { s: number; left: number; speed: number; broad: number; long: number; person: boolean }[] = []
  private inPlay = 0
  private asked = -1
  private zones: Zone[] = []
  private push = 0
  private hold = Infinity
  /** Coming up to a side road nobody squeezes up the inside, where they would be cut off by whoever turns in. */
  private turning = { from: Infinity, to: -Infinity }
  /** Somebody is being held up by a person standing in the road. */
  blockedBy: Driver | null = null

  constructor(readonly route: Route, private gate: number, private room: number, private next: () => number) {}

  /** Is a spot on or beside this carriageway? Asked often, so it looks near the last answer first. */
  near(x: number, z: number) {
    if (!this.route.reaches(x, z, REACH)) return false
    if (this.asked < 0 || this.route.locate(x, z, this.seen, this.asked) > 60) this.route.locate(x, z, this.seen)
    this.asked = this.seen.s
    this.route.at(this.seen.s, 0, this.spot)
    return (this.spot.x - x) ** 2 + (this.spot.z - z) ** 2 < REACH * REACH
  }

  get list(): readonly Driver[] {
    return this.drivers
  }

  /** There is a side road here: stop for passengers well before it, and keep the kerb clear. */
  minds(mouth: number) {
    this.gate = Math.max(20, mouth - 62)
    this.turning = { from: mouth - 85, to: mouth + 40 }
  }

  private dress(driver: Driver, kind: Kind) {
    const { length, width } = SIZE[kind]
    driver.kind = kind
    driver.half.length = length / 2
    driver.half.width = driver.broad = width / 2
    driver.wander = this.next() * 100
    driver.travelled = this.next() * 100
    driver.think = this.next()
    driver.plate = Math.floor(this.next() * 64)
    driver.dust = 0.25 + this.next() * 0.75
    driver.slide = driver.brake = driver.steer = driver.skew = driver.signal = driver.halting = 0
    driver.exit = Infinity
    driver.cleared = false
    return driver
  }

  private recruit(night: number): Driver {
    const total = MIX.reduce((sum, kind) => sum + THREE.MathUtils.lerp(MANNERS[kind]!.day, MANNERS[kind]!.late, night), 0)
    let roll = this.next() * total
    const kind = MIX.find(k => (roll -= THREE.MathUtils.lerp(MANNERS[k]!.day, MANNERS[k]!.late, night)) <= 0) ?? 'car'
    const pick = (list: string[]) => list[Math.floor(this.next() * list.length)]
    const manner = MANNERS[kind]!
    const driver = this.dress(this.spare.pop() ?? blank(kind), kind)
    driver.body.set(pick(PAINTS[kind]!))
    driver.second.set(pick(TRIMS[kind] ?? SHIRTS))
    driver.extra = this.next() < (kind === 'share' ? 0.6 : kind === 'motorbike' ? 0.35 : 0.5) ? 1 : 0
    driver.want = manner.pace[0] + (manner.pace[1] - manner.pace[0]) * this.next()
    driver.v = driver.want * 0.8
    driver.halting = this.next() < manner.halts ? 1 : 0
    driver.wait = 3 + this.next() * 5
    const slim = driver.half.width < 0.5
    driver.target = driver.left = slim ? GAPS[Math.floor(this.next() * GAPS.length)] : LANES[Math.min(2, Math.floor(this.next() * 1.8 + (driver.want > 13 ? 0.9 : 0)))]
    return driver
  }

  /** Start again with the road already full. */
  fill(share: number, night: number) {
    this.spare.push(...this.drivers.splice(0))
    this.zones.length = 0
    const count = Math.round(this.room * share)
    const space = this.route.length / Math.max(1, count)
    let taken = 0
    for (let i = 0; i < count; i++) {
      const driver = this.recruit(night)
      driver.s = Math.max((i + this.next() * 0.5) * space, taken + driver.half.length + 1.5)
      if (driver.s > this.route.length - 12) {
        this.spare.push(driver)
        break
      }
      taken = driver.s + driver.half.length
      driver.v = Math.min(driver.v, this.route.paceAt(driver.s))
      if (driver.s > this.gate - 5) driver.halting = 0
      this.place(driver, 1)
      this.drivers.push(driver)
    }
  }

  /** Bring in a college vehicle at the far end, to turn off at `exit`. Null while there is no room yet. */
  send(vehicle: Vehicle, exit: number): Driver | null {
    const { length } = SIZE[vehicle.kind]
    const first = this.drivers[0]
    if (first && first.s - first.half.length < length + 4) return null
    const driver = this.dress(this.spare.pop() ?? blank(vehicle.kind), vehicle.kind)
    driver.body.copy(vehicle.body)
    driver.second.copy(vehicle.second)
    Object.assign(driver, { plate: vehicle.plate, dust: vehicle.dust, extra: vehicle.extra, s: length / 2, left: KERB, target: KERB, want: 11, v: 8, exit, wait: 0 })
    this.place(driver, 1)
    this.drivers.unshift(driver)
    return driver
  }

  /** It has turned off. */
  drop(driver: Driver) {
    const at = this.drivers.indexOf(driver)
    if (at >= 0) this.spare.push(...this.drivers.splice(at, 1))
  }

  /** Somebody coming out of the college road wants this stretch of the left lane. True once it is empty and everyone behind can stop. */
  ask(who: object, from: number, to: number, low: number) {
    let zone = this.zones.find(each => each.who === who)
    if (!zone) this.zones.push(zone = { from, to, low, who })
    return !this.drivers.some(({ left, broad, s, half, v }) => {
      if (left + broad <= low - SIDE || s - half.length >= to + 1) return false
      const front = s + half.length
      // Standing with its nose a hand's breadth over the line is as good as waiting behind it.
      return front + (front < from + LINE ? (v > 0.2 ? this.stopping(v) : -LINE) : 0) > from
    })
  }

  private stopping = (v: number) => (v * v) / 9 + v * 0.12 + 0.6

  /** How far along the road something in the kerb lane may come before it meets the back of whoever is in front. */
  roomAhead(s: number, halfWidth: number, halfLength: number) {
    let room = Infinity
    for (const driver of this.drivers) {
      if (driver.s < s || driver.s - s > 60 || Math.abs(driver.left - KERB) > driver.broad + halfWidth + SIDE) continue
      room = Math.min(room, driver.s - driver.half.length - halfLength - END - 0.3)
    }
    return room
  }

  /** It is on the highway now, and one of the crowd. */
  join(vehicle: Vehicle, who: object, s: number, left: number, v: number) {
    this.forget(who)
    const driver = this.dress(this.spare.pop() ?? blank(vehicle.kind), vehicle.kind)
    const { body, second, x, y, z, yaw, travelled, plate, dust, extra, signal } = vehicle
    driver.body.copy(body)
    driver.second.copy(second)
    Object.assign(driver, { x, y, z, yaw, travelled, plate, dust, extra, signal, s, left, target: KERB, want: 11 + this.next() * 3, v, think: 3 })
    let at = this.drivers.findIndex(other => other.s > s)
    if (at < 0) at = this.drivers.length
    this.drivers.splice(at, 0, driver)
    return driver
  }

  forget(who: object) {
    const at = this.zones.findIndex(zone => zone.who === who)
    if (at >= 0) this.zones.splice(at, 1)
  }

  private tight = (s: number) => this.route.paceAt(s) < TIGHT

  /** Would two things side by side touch? In a tight bend everyone goes in single file. */
  private beside(driver: Driver, left: number, broad: number, otherLeft: number, otherBroad: number) {
    return Math.abs(otherLeft - left) < broad + otherBroad + SIDE || this.tight(driver.s)
  }

  private clear(driver: Driver, index: number, left: number, reach: number) {
    for (let j = index + 1; j < this.drivers.length && this.drivers[j].s - driver.s < TALL; j++) {
      const other = this.drivers[j]
      if (Math.abs(other.left - left) < other.broad + driver.broad + 0.3 && other.s - driver.s < reach + other.half.length + driver.half.length) return false
    }
    for (let j = index - 1; j >= 0 && driver.s - this.drivers[j].s < 30; j--) {
      const other = this.drivers[j]
      const room = other.half.length + driver.half.length + 1.5 + Math.max(0, other.v - driver.v) * 1.4
      if (Math.abs(other.left - left) < other.broad + driver.broad + 0.3 && driver.s - other.s < room) return false
    }
    for (let j = 0; j < this.inPlay; j++) {
      const hazard = this.hazards[j]
      const away = hazard.s - driver.s
      if (Math.abs(hazard.left - left) < hazard.broad + driver.half.width + 0.6 && away > -driver.half.length - hazard.long - 2 && away < reach + driver.half.length + hazard.long) return false
    }
    for (const zone of this.zones) if (left + driver.broad > zone.low - SIDE && driver.s < zone.to + driver.half.length && driver.s + reach + driver.half.length > zone.from) return false
    return true
  }

  /** Keep a sensible distance from something ahead: the closer and slower it is, the harder the brakes. */
  private heed(driver: Driver, pull: number, want: number, gap: number, speed: number, room: number) {
    const wish = room + Math.max(0, driver.v * (driver.half.width < 0.5 ? 0.6 : 0.95) + (driver.v * (driver.v - speed)) / (2 * Math.sqrt(pull * 3)))
    this.push = Math.min(this.push, pull * (1 - (driver.v / Math.max(0.5, want)) ** 4 - (wish / Math.max(0.3, gap)) ** 2))
  }

  /** Would the driver touch anyone at this spot across the road? */
  private rubs(driver: Driver, index: number, left: number, broad: number) {
    const { drivers } = this
    for (const way of [1, -1]) for (let j = index + way; j >= 0 && j < drivers.length; j += way) {
      const other = drivers[j]
      const away = Math.abs(other.s - driver.s)
      if (away > 14) break
      if (away < other.half.length + driver.half.length + END * 0.8 && Math.abs(other.left - left) < broad + other.broad + SIDE) return true
    }
    for (let j = 0; j < this.inPlay; j++) {
      const hazard = this.hazards[j]
      if (Math.abs(hazard.s - driver.s) < hazard.long + driver.half.length + END * 0.8 && Math.abs(hazard.left - left) < broad + hazard.broad + SIDE && Math.abs(hazard.left - left) < Math.abs(hazard.left - driver.left)) return true
    }
    return false
  }

  private survey(hazards: readonly Hazard[]) {
    const { route } = this
    this.inPlay = 0
    for (const hazard of hazards) {
      // Most of what is out there is nowhere near this road, and that is quick to tell.
      if (!route.reaches(hazard.x, hazard.z, WATCHED) || route.locate(hazard.x, hazard.z, this.seen) > WATCHED) continue
      const slot = this.hazards[this.inPlay] ??= { s: 0, left: 0, speed: 0, broad: 0, long: 0, person: false }
      route.at(this.seen.s, 0, this.spot)
      const turn = hazard.yaw - this.spot.yaw
      const [sin, cos] = [Math.abs(Math.sin(turn)), Math.abs(Math.cos(turn))]
      slot.s = this.seen.s
      slot.left = this.seen.left
      slot.speed = Math.max(0, hazard.speed * Math.cos(turn))
      slot.broad = hazard.halfWidth * cos + hazard.halfLength * sin
      slot.long = hazard.halfLength * cos + hazard.halfWidth * sin
      slot.person = hazard.person
      this.inPlay++
    }
  }

  update(delta: number, share: number, night: number, crawl: number, hazards: readonly Hazard[], time: number) {
    const { drivers, route } = this
    this.blockedBy = null
    this.survey(hazards)

    this.entry -= delta
    if (this.entry <= 0 && drivers.length < this.room * share) {
      this.entry = (0.5 + this.next()) * route.length / (Math.max(4, this.room * share) * 13)
      if (!drivers.length || drivers[0].s - drivers[0].half.length > 14) {
        const driver = this.recruit(night)
        driver.s = driver.half.length
        this.place(driver, 1)
        drivers.unshift(driver)
      }
    }

    for (let i = drivers.length - 1; i >= 0; i--) this.move(drivers[i], i, delta, crawl, time)

    while (drivers.length && drivers[drivers.length - 1].s >= route.length - 1) this.spare.push(drivers.pop()!)
    for (let i = 1; i < drivers.length; i++) {
      for (let j = i; j > 0 && drivers[j - 1].s > drivers[j].s; j--) {
        const swap = drivers[j]
        drivers[j] = drivers[j - 1]
        drivers[j - 1] = swap
      }
    }
  }

  private move(driver: Driver, i: number, delta: number, crawl: number, time: number) {
    const { drivers, route } = this
    const manner = MANNERS[driver.kind] ?? MANNERS.car!
    const slim = driver.half.width < 0.5
    const leaving = driver.exit < Infinity
    const want = Math.min(driver.want * (slim ? (1 + crawl) / 2 : crawl), route.paceAt(driver.s), route.paceAt(driver.s + driver.v * 1.2),
      leaving && driver.exit - driver.s < 45 ? 8 : 40)
    this.push = manner.pull * (1 - (driver.v / Math.max(0.5, want)) ** 4)
    this.hold = Infinity
    for (let j = i + 1; j < drivers.length; j++) {
      const other = drivers[j]
      const gap = other.s - driver.s - other.half.length - driver.half.length
      if (gap > TALL) break
      if (!this.beside(driver, driver.left, driver.broad, other.left, other.broad)) continue
      if (gap > -END) this.hold = Math.min(this.hold, gap - (this.tight(driver.s) ? 1.6 : END))
      this.heed(driver, manner.pull, want, Math.max(0.05, gap), other.v, slim ? 1.1 : 1.8)
    }
    for (let j = 0; j < this.inPlay; j++) {
      const hazard = this.hazards[j]
      const away = hazard.s - driver.s
      const gap = away - hazard.long - driver.half.length
      if (away < 0 || gap > 70 || Math.abs(hazard.left - driver.left) >= hazard.broad + driver.broad + (hazard.person ? 0.7 : SIDE)) continue
      this.hold = Math.min(this.hold, gap - END)
      this.heed(driver, manner.pull, want, Math.max(0.05, gap), hazard.speed, hazard.person ? 3 : 2)
      if (hazard.person && gap < 7) this.blockedBy = driver
    }
    for (const zone of this.zones) {
      const gap = zone.from - driver.s - driver.half.length
      if (gap < -LINE || gap > TALL || driver.left + driver.broad < zone.low - SIDE) continue
      // Too close to stop for: carry on through, and they will wait for you.
      if (gap < this.stopping(driver.v) - 0.6 && driver.v > 1.5) continue
      this.hold = Math.min(this.hold, gap - 0.1)
      this.heed(driver, manner.pull, want, Math.max(0.05, gap), 0, 0.6)
    }
    if (leaving && !driver.cleared) {
      const gap = driver.exit - driver.s
      this.hold = Math.min(this.hold, gap)
      this.heed(driver, manner.pull, want, Math.max(0.05, gap), 0, 0)
    }

    if (driver.halting === 1) {
      const gap = this.gate - driver.s
      if (gap < 90) driver.target = 4.4 - (driver.half.width - 0.7) * 0.5
      if (gap < 60) this.heed(driver, manner.pull, want, Math.max(0.05, gap), 0, 0)
      if (gap < 1.5 && driver.v < 0.6) driver.halting = 2
      else if (gap < -3) driver.halting = 0
    } else if (driver.halting === 2) {
      driver.wait -= delta
      if (driver.wait < 0) {
        driver.halting = 0
        driver.target = LANES[0]
      }
    }

    const push = Math.max(-9, this.push)
    const move = driver.halting === 2 ? 0 : Math.min(Math.max(0, driver.v + push * delta) * delta, Math.max(0, this.hold))
    driver.v = delta > 0 ? move / delta : driver.v
    driver.brake += ((push < -0.7 || driver.v < 0.3 ? 1 : 0) - driver.brake) * (1 - Math.exp(-delta * 9))
    driver.s += move
    driver.travelled += move
    driver.speed = driver.v

    driver.think -= delta
    if (driver.think < 0 && !driver.halting && !leaving) this.choose(driver, i, want, slim)

    if (driver.target > KERB && !driver.halting && driver.s > this.turning.from && driver.s < this.turning.to) driver.target = KERB
    const drift = Math.sin(time * 0.37 + driver.wander) * 0.2 + Math.sin(time * 0.83 + driver.wander * 1.7) * (slim ? 0.2 : 0.07)
    const slideTo = THREE.MathUtils.clamp((driver.target + drift - driver.left) * 0.9, -1, 1) * Math.min(slim ? 2 : 1.35, driver.v * (slim ? 0.2 : 0.1))
    driver.slide += (slideTo - driver.slide) * (1 - Math.exp(-delta * 2.6))
    const left = driver.left + driver.slide * delta
    const skew = Math.atan2(driver.slide, Math.max(3, driver.v)) * 0.9
    const broad = driver.half.width + driver.half.length * Math.abs(Math.sin(skew))
    if (!this.rubs(driver, i, left, broad)) {
      driver.left = left
      driver.skew = skew
      driver.broad = broad
    } else {
      driver.slide = 0
      driver.target = driver.left
      const straight = driver.skew * Math.exp(-delta * 4)
      driver.skew = straight
      driver.broad = driver.half.width + driver.half.length * Math.abs(Math.sin(straight))
    }
    const aside = driver.target - driver.left
    driver.signal = driver.halting === 2 ? 3 : leaving && driver.exit - driver.s < 60 ? 1 : Math.abs(aside) > 1.2 && !slim ? (aside > 0 ? 1 : 2) : 0
    // Heavy things nod when they brake.
    driver.pitch += ((slim ? 0 : THREE.MathUtils.clamp(push * 0.0035, -0.022, 0.01)) - driver.pitch) * (1 - Math.exp(-delta * 5))
    this.place(driver, delta)
  }

  /** Stuck behind something: is there a better lane? Otherwise drift back towards the kerb, the way it is meant to work. */
  private choose(driver: Driver, i: number, want: number, slim: boolean) {
    driver.think = 0.6 + this.next() * 1.4
    const stuck = this.hold < 14 + driver.v * 1.6 && driver.v < want * 0.93
    if (stuck) {
      let found = driver.target
      for (const lane of slim ? GAPS : LANES) {
        if (lane === driver.target || (lane > KERB && driver.s > this.turning.from - 40 && driver.s < this.turning.to) || Math.abs(lane - driver.target) > 3.6) continue
        if (this.clear(driver, i, lane, 12 + driver.v) && this.clear(driver, i, (lane + driver.left) / 2, 1)) found = lane
      }
      driver.target = found
    } else if (this.next() < 0.12 && driver.want < 16) {
      const inside = driver.target < -1 ? LANES[1] : LANES[0]
      if (inside > driver.target && this.clear(driver, i, inside, 26)) driver.target = inside
    }
  }

  private place(driver: Driver, delta: number) {
    const slim = driver.half.width < 0.5
    const yaw = driver.yaw
    this.route.at(driver.s, driver.left, driver)
    driver.yaw += driver.skew
    const turning = Math.atan2(Math.sin(driver.yaw - yaw), Math.cos(driver.yaw - yaw)) / Math.max(delta, 1e-3)
    if (Math.abs(turning) > 3) return
    driver.steer += (THREE.MathUtils.clamp((turning * driver.half.length * 1.3) / Math.max(2, driver.v), -0.5, 0.5) - driver.steer) * (1 - Math.exp(-delta * 6))
    const lean = slim ? THREE.MathUtils.clamp((turning * driver.v) / 9.8, -0.5, 0.5) : THREE.MathUtils.clamp((-turning * driver.v) / 140, -0.03, 0.03)
    driver.lean += (lean - driver.lean) * (1 - Math.exp(-delta * 5))
  }
}

const [SOUTHMOST, NORTHMOST] = [720, -510]

/**
 * The two carriageways of the highway, nearest the college first, each in the direction it is driven.
 * The map has them in pieces, joined here by which one starts where another ends, by way of the roundabout if there is one.
 */
function* carriageways(campus: Campus): InSteps<Point[][]> {
  const gap = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const pieces = campus.roads.filter(road => road.kind === 'primary').map(road => road.line)
  const ends = (line: Point[]) => [line[0], line[line.length - 1]] as const
  const ring = pieces.find(line => line.length > 8 && gap(...ends(line)) < 2)
  const open = pieces.filter(line => line !== ring)
  const onRing = (p: Point) => ring?.reduce((best, q, i) => (gap(p, q) < gap(p, ring[best]) ? i : best), 0) ?? 0
  const round = (from: Point, to: Point) => {
    if (!ring) return []
    const [a, b] = [onRing(from), onRing(to)]
    return a <= b ? ring.slice(a, b + 1) : [...ring.slice(a), ...ring.slice(1, b + 1)]
  }
  /** The piece that carries on from here, and the way round to it. */
  const beyond = (p: Point, end: 0 | 1, used: Point[][]): [Point[], Point[]] | null => {
    const others = open.filter(line => !used.includes(line))
    const straight = others.find(line => gap(ends(line)[end], p) < 9)
    if (straight) return [straight, []]
    if (!ring || gap(ring[onRing(p)], p) > 12) return null
    const across = others.find(line => gap(ring[onRing(ends(line)[end])], ends(line)[end]) < 12)
    return across ? [across, end ? round(ends(across)[1], p) : round(p, ends(across)[0])] : null
  }
  const made: Point[][] = []
  for (const { line } of open.map(line => ({ line, away: nearestOn(line, GATE).away })).sort((a, b) => a.away - b.away).slice(0, 2)) {
    yield
    const next = beyond(ends(line)[1], 0, [line])
    const last = beyond(ends(line)[0], 1, [line])
    const whole = [...(last ? [...last[0], ...last[1]] : []), ...line, ...(next ? [...next[1], ...next[0]] : [])]
    const kept = whole.filter(([, z]) => z > NORTHMOST && z < SOUTHMOST)
    const even = evenly(kept.filter((p, i) => !i || gap(p, kept[i - 1]) > 0.5), 2)
    yield
    // Nobody turns into a roundabout on the spot.
    made.push(soften(even, 6))
  }
  return made
}

/** The highway in one go. */
export const createHighway = (stage: Stage, fleet: Pick<Fleet, 'show'>) => atOnce(startHighway(stage, fleet))
export type Highway = ReturnType<typeof createHighway>

/** The same, a little at a time. */
export function* startHighway(stage: Stage, fleet: Pick<Fleet, 'show'>) {
  const { campus, tier } = stage
  const next = random(91)
  const room = tier === 'low' ? 34 : tier === 'mid' ? 72 : 110
  const [first, second] = yield* carriageways(campus)
  yield
  const north = new Route(first)
  yield
  const south = new Route(second)
  yield
  const mark = { s: 0, left: 0 }
  /** Buses and autos pull in a little way before the college road, on either side. */
  const stopFor = (route: Route) => {
    route.locate(...GATE, mark)
    return Math.max(20, mark.s - 60)
  }
  const sides = [north, south].map(route => new Side(route, stopFor(route), room, next))
  yield
  /** Beyond this nobody can make out a vehicle, so it is not drawn and the road is thought about less often. */
  const sight = tier === 'low' ? 330 : tier === 'mid' ? 620 : 1100
  const middle = north.length / 2
  const centre = { x: 0, z: 0, yaw: 0 }
  north.at(middle, 0, centre)
  let lastHour = -10
  let honk = 2
  let patience = 0
  let nextSay = 0
  let owed = 0
  let turn = 0
  const ear = stage.camera.position

  const horn = (driver: Driver) => stage.bus.emit('horn', { at: new THREE.Vector3(driver.x, 1.2, driver.z), kind: MANNERS[driver.kind]?.horn ?? 'bus' })

  const complain = (delta: number, share: number) => {
    honk -= delta
    const held = sides[0].blockedBy ?? sides[1].blockedBy
    patience = held ? patience + delta : 0
    if (held && patience > 1.1) {
      patience = -3 - next() * 3
      horn(held)
      if (stage.time > nextSay) {
        nextSay = stage.time + 70
        stage.bus.emit('say', { text: ['omr is not a footpath', 'the driver has some feedback', 'there is a footpath. in theory'][Math.floor(next() * 3)] })
      }
    }
    if (honk > 0) return
    honk = (3 + next() * 8) / (0.35 + share)
    // Whoever is braking near you is the likeliest to complain about it.
    let loudest: Driver | null = null
    let best = 0
    for (const side of sides) for (const driver of side.list) {
      const away = Math.hypot(driver.x - ear.x, driver.z - ear.z)
      if (away > 240) continue
      const urge = (driver.brake + 0.25) * (1 - away / 260) * next()
      if (urge > best) {
        best = urge
        loudest = driver
      }
    }
    if (loudest) horn(loudest)
  }

  return {
    sides, north, south,
    /** True when the hands of the clock were moved, and everyone was put back in their places. */
    jumped: false,
    update(delta: number, hazards: readonly Hazard[]) {
      const { hour, rain, night } = stage.air
      const share = bustle(hour)
      const late = hour > 22 || hour < 5 ? 1 : 0
      this.jumped = Math.min(Math.abs(hour - lastHour), 24 - Math.abs(hour - lastHour)) > 0.6
      lastHour = hour
      if (this.jumped) for (const side of sides) side.fill(share, late)
      // Far inside the campus the road is only a murmur, so it moves on a few frames at a time.
      const away = Math.hypot(ear.x - centre.x, ear.z - centre.z) - middle
      const every = away > sight ? 6 : away > 120 && tier === 'low' ? 2 : 1
      owed += delta
      if (++turn >= every) {
        turn = 0
        // Everyone slows down a little when it is busy, and more when it rains.
        const crawl = (1 - 0.38 * share) * (1 - 0.22 * rain)
        const steps = Math.ceil(owed / 0.07)
        for (let i = 0; i < steps; i++) for (const side of sides) side.update(owed / steps, share, late, crawl, hazards, stage.time)
        owed = 0
      }
      const lit = night > 0.25 || rain > 0.5
      for (const side of sides) for (const driver of side.list) {
        const [dx, dz] = [driver.x - ear.x, driver.z - ear.z]
        if (dx * dx + dz * dz > sight * sight) continue
        driver.lit = lit
        fleet.show(driver, Math.min(1, driver.s / 24, (side.route.length - driver.s) / 24))
      }
      complain(delta, share)
    },
  }
}
