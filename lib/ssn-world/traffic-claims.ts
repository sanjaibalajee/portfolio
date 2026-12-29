import { createBox, touching, Track, type Box, type Pose } from './traffic-track'

const NOWHERE = new Track([{ rear: [[0, 0], [0, 1], [0, 2]] }], { length: 1, width: 1, back: 0, front: 0, rear: 0 })

/** Something that has to open before anyone may pass: a barrier, or a gap in the highway traffic. `s` is the first pose beyond it. */
export type Bar = { s: number; ask: (who: Traveller) => boolean }

/** A vehicle on a track. It owns the ground from where it is to `end`, and nobody else may touch that. */
export class Traveller implements Pose {
  x = 0
  z = 0
  yaw = 0
  s = 0
  v = 0
  /** The last pose it has claimed. */
  end = 0
  bars: Bar[] = []
  /** Which of the track's stops comes next, and how long it has stood there. */
  halt = 0
  stood = 0
  /** Standing at a stop right now. */
  waiting = false
  /** A person is in its way. */
  held = false
  /** Seconds since it last got anywhere. */
  stuck = 0
  boldness = 1
  /** Its journey ends on campus, where it will then stand in the way; and it is standing there now, with nowhere to go. */
  stays = false
  parked = false
  /** Never past this, whatever it has claimed: the back of somebody on the highway. */
  leash = Infinity
  /** Seconds before it asks again for ground it was refused. */
  sulk = 0

  track: Track

  constructor(track: Track | null) {
    this.track = track ?? NOWHERE
    this.track.at(0, this)
  }

  get done() {
    return this.s >= this.track.length - 0.05
  }

  /** Start another journey from where the last one ended. */
  follow(track: Track, s = 0, stays = false) {
    this.track = track
    this.stays = stays
    this.parked = false
    this.s = s
    this.end = Math.min(track.count - 1, Math.ceil(s))
    this.v = 0
    this.bars = []
    this.halt = track.halts.findIndex(halt => halt.s > s + 0.5)
    if (this.halt < 0) this.halt = track.halts.length
    this.stood = this.stuck = this.sulk = 0
    this.waiting = false
    track.at(s, this)
  }
}

/** People, and things left lying about. */
export type Thing = { x: number; z: number; yaw: number; halfLength: number; halfWidth: number; person: boolean }

/** As many as fit in the bits of a number. */
const MOST = 30
const SLACK = 0.22
const BRAKE = 1.7
const SLAM = 6
const box = createBox()
const scratch = createBox()

/**
 * Decides who goes when. A vehicle claims the ground in front of it a metre at a time, never ground that is
 * already claimed, and never if that would leave some of them waiting for each other in a ring:
 * after every step there must still be an order in which each of them could drive all the way home.
 * So nothing can touch and nothing can jam, however many roads cross.
 */
export class RightOfWay {
  readonly travellers: Traveller[] = []
  things: readonly Thing[] = []
  /** For each vehicle, a bit for every other one that has to be out of its way first. */
  private blocks = new Int32Array(32)

  private outline(track: Track, i: number, into: Box, slack = 0) {
    const { frame } = track
    into.yaw = track.yaw[i]
    into.x = track.x[i] + Math.sin(into.yaw) * frame.back
    into.z = track.z[i] + Math.cos(into.yaw) * frame.back
    into.along = frame.length / 2 + slack
    into.across = frame.width / 2 + slack
    into.reach = Math.hypot(into.along, into.across)
    return into
  }

  /** Would a vehicle standing at one pose of a track touch anybody's ground? */
  free(track: Track, i: number, but: Traveller | null = null) {
    this.outline(track, i, box, SLACK)
    for (const other of this.travellers) if (other !== but && other.track.meets(Math.floor(other.s), other.end, box, SLACK) >= 0) return false
    return true
  }

  /** Put a vehicle on the road, if there is room and nobody will be stuck because of it. */
  admit(who: Traveller) {
    const known = this.travellers.includes(who)
    if (known) this.enter(who)
    if (this.travellers.length >= MOST || !this.free(who.track, Math.floor(who.s), who) || !this.free(who.track, who.end, who)) return false
    if (!known) {
      this.travellers.push(who)
      this.enter(who)
    }
    if (this.safe) return true
    if (!known) this.leave(who)
    return false
  }

  leave(who: Traveller) {
    const { travellers, blocks } = this
    const at = travellers.indexOf(who)
    if (at < 0) return
    travellers.splice(at, 1)
    // Close the gap in the table, both ways.
    const below = (1 << at) - 1
    for (let i = at; i < travellers.length; i++) blocks[i] = blocks[i + 1]
    for (let i = 0; i < travellers.length; i++) blocks[i] = (blocks[i] & below) | ((blocks[i] >>> (at + 1)) << at)
  }

  /** It has got where it was going and will stand there until it is given another journey. */
  park(who: Traveller) {
    who.parked = true
    // The last few centimetres, or it would still be holding on to the metre behind it.
    who.s = who.track.length
    who.track.at(who.s, who)
    this.enter(who)
  }

  /** Is there an order in which everyone gets home? */
  get safe() {
    if (this.solves()) return true
    this.refresh()
    return this.solves()
  }

  /** Would a vehicle's journey from here on touch the ground another one holds? */
  private crosses(track: Track, end: number, other: Traveller) {
    if (end >= track.count - 1) return false
    for (let k = Math.floor(other.s); ; k = Math.min(other.end, k + 3)) {
      if (track.meets(end + 1, track.count - 1, this.outline(other.track, k, box, SLACK), SLACK) >= 0) return true
      if (k >= other.end) return false
    }
  }

  /** Does one have to wait for the other to be out of the way? */
  private needs(who: Traveller, other: Traveller) {
    const { track, end } = who
    if (this.crosses(track, end, other)) return true
    // Whoever stops here for good has to let everyone who needs this spot go past first.
    return who.stays && !who.parked && other.track.meets(other.end + 1, other.track.count - 1, this.outline(track, track.count - 1, box, SLACK), SLACK) >= 0
  }

  /** Somebody new, or on a new journey: work out who they wait for, and who waits for them. */
  private enter(who: Traveller) {
    const { travellers: all, blocks } = this
    const me = all.indexOf(who)
    if (me < 0) return
    blocks[me] = 0
    for (let i = 0; i < all.length; i++) {
      if (i === me) continue
      if (this.needs(who, all[i])) blocks[me] |= 1 << i
      if (this.needs(all[i], who)) blocks[i] |= 1 << me
      else blocks[i] &= ~(1 << me)
    }
  }

  /** The table only ever gains entries as ground is claimed. This strikes out those that no longer hold. */
  private refresh() {
    const { travellers: all, blocks } = this
    for (let i = 0; i < all.length; i++) for (let j = 0; j < all.length; j++) {
      if (blocks[i] & (1 << j) && !this.needs(all[i], all[j])) blocks[i] &= ~(1 << j)
    }
  }

  private solves() {
    const { travellers: all, blocks } = this
    let left = 0
    let fixed = 0
    for (let i = 0; i < all.length; i++) {
      if (all[i].parked) fixed |= 1 << i
      else left |= 1 << i
    }
    for (let moved = true; moved && left;) {
      moved = false
      for (let i = 0; i < all.length; i++) {
        // Something parked never moves out of the way, so nobody may count on it.
        if (!(left & (1 << i)) || blocks[i] & (left | fixed)) continue
        left &= ~(1 << i)
        moved = true
      }
    }
    return left === 0
  }

  private claim(who: Traveller, next: number) {
    const { travellers: all, things, blocks } = this
    this.outline(who.track, next, box, SLACK)
    for (const thing of things) {
      if ((thing.x - box.x) ** 2 + (thing.z - box.z) ** 2 > 100) continue
      this.wrap(thing, who)
      if (!touching(scratch.x, scratch.z, scratch.yaw, scratch.along, scratch.across, box)) continue
      who.held ||= thing.person
      return false
    }
    const me = 1 << all.indexOf(who)
    let contested = 0
    for (let i = 0; i < all.length; i++) {
      const other = all[i]
      if (other === who) continue
      if (other.track.meets(Math.floor(other.s), other.end, box, SLACK) >= 0) return false
      if (other.end < other.track.count - 1 && !(blocks[i] & me) && other.track.meets(other.end + 1, other.track.count - 1, box, SLACK) >= 0) contested |= 1 << i
    }
    const before = who.end
    who.end = next
    if (!contested) return true
    for (let i = 0; i < all.length; i++) if (contested & (1 << i)) blocks[i] |= me
    if (this.safe) return true
    who.end = before
    for (let i = 0; i < all.length; i++) if (contested & (1 << i)) blocks[i] &= ~me
    who.sulk = 0.3
    return false
  }

  /** A person or a parked cycle, with a little room round it: less for somebody already alongside, or a bus could never leave a stop. */
  private wrap({ x, z, yaw, halfLength, halfWidth, person }: Thing, who: Traveller) {
    const { length, back } = who.track.frame
    const isAlongside = -(x - who.x) * Math.sin(who.yaw) - (z - who.z) * Math.cos(who.yaw) < length / 2 - back
    const room = !person ? 0.3 : isAlongside ? 0.12 : 0.75
    scratch.x = x
    scratch.z = z
    scratch.yaw = yaw
    scratch.along = halfLength + room
    scratch.across = halfWidth + room
    scratch.reach = Math.hypot(scratch.along, scratch.across)
  }

  /** Metres to the nearest thing standing on ground this vehicle has already claimed. */
  private ahead(who: Traveller) {
    let gap = Infinity
    for (const thing of this.things) {
      if ((thing.x - who.x) ** 2 + (thing.z - who.z) ** 2 > 45 * 45) continue
      this.wrap(thing, who)
      const at = who.track.meets(Math.floor(who.s), who.end, scratch, 0)
      if (at < 0 || at - who.s >= gap) continue
      gap = Math.max(0, at - who.s - 0.3)
      who.held ||= thing.person
    }
    return gap
  }

  /** Claims as much of the way ahead as a vehicle needs to drive at this speed and still be able to stop. */
  reserve(who: Traveller, v: number) {
    const { track } = who
    const wanted = Math.min(track.count - 1, who.s + 2.5 + v * 1.1 + (v * v) / (2 * BRAKE))
    while (who.end < wanted && who.sulk <= 0) {
      const next = who.end + 1
      const bar = who.bars[0]
      if (bar && next >= bar.s) {
        if (!bar.ask(who)) break
        who.bars.shift()
      }
      if (!this.claim(who, next)) break
    }
  }

  /** Move one vehicle on. Returns how hard it is braking, 0 to 1. */
  drive(who: Traveller, delta: number) {
    const { track } = who
    who.held = false
    const halt = track.halts[who.halt]
    if (who.waiting) {
      who.stood += delta
      if (who.stood < halt.wait) return 1
      who.waiting = false
      who.stood = 0
      who.halt++
    }
    const stop = track.halts[who.halt]?.s ?? track.length
    who.sulk -= delta
    this.reserve(who, who.v)
    // Coming out into the highway it just keeps going; the highway takes over at the end.
    const limit = who.end === track.count - 1 && !who.stays && stop >= track.length ? track.length + 40 - who.s : Math.min(who.end, stop) - who.s
    const near = Math.min(this.ahead(who), Math.max(0, who.leash - who.s))
    const want = Math.min(track.paceAt(who.s) * who.boldness, track.paceAt(who.s + who.v * 0.4) * who.boldness + 0.6,
      Math.sqrt(2 * BRAKE * Math.max(0, limit)) + 0.05, Math.sqrt(2 * SLAM * 0.6 * near))
    const before = who.v
    who.v = Math.max(0, Math.max(before - SLAM * delta, Math.min(want, before + 1.5 * delta)))
    const move = Math.min(who.v * delta, Math.max(0, limit), near)
    who.s += move
    if (move < who.v * delta) who.v = delta > 0 ? move / delta : 0
    who.stuck = move > 0.01 * delta ? 0 : who.stuck + delta
    track.at(who.s, who)
    if (halt && !who.waiting && halt === track.halts[who.halt] && halt.s - who.s < 0.06) {
      who.waiting = true
      who.v = who.stuck = 0
    }
    return who.v < before - 0.6 * delta || who.v < 0.15 ? 1 : 0
  }
}
