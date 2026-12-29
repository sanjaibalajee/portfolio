import * as THREE from 'three'
import type { CampusTraffic, Mover } from './campus-traffic'
import { inside, random } from './geo'
import { RIDER } from './people'
import { GATE, GATE_FACING, PLACES } from './places'
import type { Prompt, Remote, Stage } from './stage'
import { evenly, nearestOn } from './traffic-roads'
import type { Point } from './types'
import { RACK } from './vehicle-models'
import { createVehicle, SIZE, type Fleet, type Vehicle } from './vehicles'
import type { Mount, Obstacle, Walker } from './walker'

/** Slow enough to step off, in metres a second. */
const SAFE = 2
const PEDALS = (Math.PI * 2) / RIDER.cycle.gear
const SLOTS = 7
/** Beyond this a parked ride is not worth drawing. */
const SEEN = 170
/** Somebody who sets off in a buggy this close to one of ours has taken that one, in metres. */
const LENT = 3.5
const SETTING_OFF = 3
const FRAMES = ['#17181b', '#17181b', '#5c1a20', '#1d3563', '#17181b', '#1f4a37', '#26282d']
const SCOOTERS = ['#8b2030', '#e3e1d8', '#5f7f92', '#c8a24a']
const NAMES: Record<Mount, [string, string]> = {
  cycle: ['ride the cycle', 'get off the cycle'], scooter: ['ride the scooter', 'park the scooter'], buggy: ['drive the buggy', 'park the buggy'],
}

export type Ride = Vehicle & {
  kind: Mount
  /** Nosed into a rack, until somebody takes it out. */
  racked: boolean
  taken: boolean
  /** Being wheeled to the side of the road, because of where it was left. */
  goal: Point | null
}
type Stand = { x: number; y: number; z: number; yaw: number }

const heading = ([x, z]: Point) => Math.atan2(-x, -z)

/** Finds room beside the roads for racks and carts: on open ground, off every road and path, facing the traffic. */
class Verges {
  private used: Point[] = []
  constructor(private stage: Stage, private solid: (x: number, z: number) => boolean) {}

  private free([x, z]: Point, yaw: number, width: number, depth: number, roads: Stage['campus']['roads']) {
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)]
    for (let a = -width / 2; a <= width / 2 + 0.01; a += width / Math.ceil(width / 0.5)) for (let b = -depth / 2; b <= depth / 2 + 0.01; b += depth / Math.ceil(depth / 0.5)) {
      const p: Point = [x + a * cos + b * sin, z - a * sin + b * cos]
      if (this.solid(...p) || this.stage.ground.heightAt(...p) || roads.some(road => nearestOn(road.line, p).away < road.width / 2 + 0.15)) return false
    }
    return true
  }

  /** The nearest such spot to a place, or null. */
  find(near: Point, width: number, depth: number): Stand | null {
    const { campus } = this.stage
    const about = campus.roads.filter(road => nearestOn(road.line, near).away < 130)
    const parking = campus.areas.filter(area => area.kind === 'parking').map(area => area.ring)
    const spots = about.filter(road => (road.kind === 'main' || road.kind === 'service') && road.width > 3).flatMap(road => {
      const points = evenly(road.line, 3)
      return points.slice(1, -1).map((at, i) => ({ at, half: road.width / 2, along: [points[i + 2][0] - points[i][0], points[i + 2][1] - points[i][1]] as Point }))
    }).map(spot => ({ ...spot, away: Math.hypot(spot.at[0] - near[0], spot.at[1] - near[1]) })).filter(({ away }) => away > 5 && away < 130).sort((a, b) => a.away - b.away)
    for (const { at, half, along } of spots) for (const side of [1, -1]) {
      const length = Math.hypot(...along) || 1
      const out: Point = [(along[1] / length) * side, (-along[0] / length) * side]
      const reach = half + depth / 2 + 0.5
      const spot: Point = [at[0] + out[0] * reach, at[1] + out[1] * reach]
      // Not on the apron outside the gate, where everything turns in.
      if ((spot[0] - GATE[0]) * GATE_FACING[0] + (spot[1] - GATE[1]) * GATE_FACING[1] > -12) continue
      if (this.used.some(p => Math.hypot(p[0] - spot[0], p[1] - spot[1]) < 8) || parking.some(ring => inside(spot, ring))) continue
      const yaw = heading([-out[0], -out[1]])
      if (!this.free(spot, yaw, width, depth, about)) continue
      this.used.push(spot)
      return { x: spot[0], y: 0, z: spot[1], yaw }
    }
    return null
  }
}

/** Everything you can ride, a little at a time: finding room to stand it all takes a while. */
export function* startRides(stage: Stage, fleet: Fleet, walker: Walker, campus: CampusTraffic) {
  const { ground, player, bus, tier } = stage
  const next = random(404)
  const rides: Ride[] = []
  const addRide = (kind: Mount, x: number, z: number, yaw: number, body: string, second: string, racked = false) => {
    const ride: Ride = { ...createVehicle(kind, body, second), kind, racked, taken: false, goal: null, x, z, yaw, y: ground.heightAt(x, z), crew: false }
    // On its stand, tipped a little, the front wheel fallen to one side.
    ride.lean = kind === 'cycle' ? 0.07 + next() * 0.05 : kind === 'scooter' ? 0.1 : 0
    ride.steer = kind === 'buggy' ? 0 : (next() - 0.5) * 0.35
    ride.extra = kind === 'cycle' ? next() * 6 : 0
    ride.plate = Math.floor(next() * 64)
    ride.dust = 0.3 + next() * 0.6
    rides.push(ride)
  }

  const verges = new Verges(stage, walker.solids.at)
  const stands: Stand[] = []
  for (const { at } of PLACES) {
    yield
    const stand = verges.find(at, SLOTS * RACK + 0.9, 2.5)
    if (stand) {
      stands.push(stand)
      const { x, z, yaw } = stand
      for (let i = 0; i < SLOTS; i++) {
        if (next() < (tier === 'low' ? 0.5 : 0.18)) continue
        const across = (i - (SLOTS - 1) / 2) * RACK
        addRide('cycle', x + Math.cos(yaw) * across, z - Math.sin(yaw) * across, yaw + Math.PI + (next() - 0.5) * 0.08, FRAMES[Math.floor(next() * FRAMES.length)], '#33475b', true)
      }
    }
    yield
    const cart = verges.find(at, 1.9, 4.2)
    if (cart) addRide('buggy', cart.x, cart.z, cart.yaw, '#f0efe9', '#2a6f9e')
    yield
    const scooter = verges.find(at, 1.1, 2.2)
    if (scooter) addRide('scooter', scooter.x, scooter.z, scooter.yaw, SCOOTERS[rides.length % SCOOTERS.length], '#33475b')
  }

  let mine: Ride | null = null
  let nearest: Ride | null = null
  let aboard: Mover | null = null
  let catching: Mover | null = null
  let facing = 0
  let announced: string | null = null

  const pitchAt = (x: number, z: number, yaw: number, length: number) => {
    const [dx, dz] = [-Math.sin(yaw) * length, -Math.cos(yaw) * length]
    return Math.atan2(ground.heightAt(x + dx, z + dz) - ground.heightAt(x - dx, z - dz), length * 2)
  }

  /** Stands where it was left, unless that is where the buses go. Then somebody wheels it to the side. */
  const settle = (ride: Ride) => {
    const { length, width } = SIZE[ride.kind]
    ride.taken = false
    ride.y = ground.heightAt(ride.x, ride.z)
    ride.goal = campus.aside(ride.x, ride.z, ride.yaw, length / 2, width / 2)
  }
  const leave = (ride: Ride) => {
    ride.speed = ride.brake = ride.pitch = 0
    ride.lean = ride.kind === 'buggy' ? 0 : 0.09
    settle(ride)
    mine = null
    bus.emit('ride', { kind: null })
  }
  /** Seconds left to pull up in, once you have asked to get off at speed. Nothing is being pulled up at 0. */
  let pulling = 0
  const dismount = () => {
    if (!mine) return
    const ride = mine
    pulling = 0
    walker.alight()
    leave(ride)
  }
  /** Gets off whatever you are riding, from any speed: at a run it brakes to a stop first. */
  const park = () => {
    if (!mine) return
    if (player.speed > SAFE) pulling = 6
    else dismount()
  }
  const getOff: Prompt = { text: '', distance: 1.4, run: park }
  const getOn: Prompt = {
    text: '', distance: 0, run() {
      if (!nearest || mine || aboard || !player.enabled) return
      const ride = nearest
      // A racked cycle is wheeled out backwards and turned round first.
      const yaw = ride.racked ? ride.yaw + Math.PI : ride.yaw
      const [x, z] = ride.racked ? [ride.x - Math.sin(yaw) * 1.5, ride.z - Math.cos(yaw) * 1.5] : [ride.x, ride.z]
      mine = ride
      ride.taken = true
      ride.racked = false
      ride.goal = null
      walker.travelled = ride.travelled
      walker.board(ride.kind, x, z, yaw)
      bus.emit('ride', { kind: player.riding })
    },
  }

  /** A spot in the bus's own frame, so far ahead of its middle and so far to its left, as a place in the world. */
  const within = ({ x, z, yaw }: Vehicle, ahead: number, left: number): Point => [x - Math.sin(yaw) * ahead - Math.cos(yaw) * left, z - Math.cos(yaw) * ahead + Math.sin(yaw) * left]
  const DOORS = [4.27, -3.28]
  const alight = () => {
    if (!aboard) return
    const vehicle = aboard
    aboard = null
    vehicle.ridden = false
    walker.climbOut([...DOORS.map(z => within(vehicle, z, 1.95)), within(vehicle, 0, 2.1), within(vehicle, 0, 3), within(vehicle, -6.4, 0), within(vehicle, 0, -2.1), within(vehicle, 6.6, 0)])
  }
  const board: Prompt = {
    text: 'get on the bus', distance: 0.6, run() {
      if (!catching || mine || aboard || !player.enabled) return
      aboard = catching
      aboard.ridden = true
      facing = aboard.yaw
      announced = null
      walker.climbIn()
      player.yaw = facing
      bus.emit('sound', { kind: 'coin', at: player.position.clone() })
      bus.emit('say', { text: 'one ticket. keep it, nobody will ask' })
    },
  }
  const stepOff: Prompt = { text: 'get off the bus', distance: 0.5, run: alight }

  /** Buses at a stop, or standing still close enough to climb on to. */
  const lookForBus = () => {
    catching = null
    if (!fleet.ready || !player.enabled || mine || aboard || player.riding || player.lift || walker.carried) return
    for (const mover of campus.movers) {
      if (!campus.isBus(mover) || mover.speed > 0.2 || Math.abs(mover.x - player.position.x) > 9 || Math.abs(mover.z - player.position.z) > 9) continue
      for (const door of DOORS) {
        const [x, z] = within(mover, door, 1.9)
        const away = Math.hypot(x - player.position.x, z - player.position.z)
        if (away > 2.4) continue
        catching = mover
        board.distance = away * 0.5
        stage.offer(board)
        return
      }
    }
  }

  const travel = () => {
    if (!aboard) return
    if (!walker.carried || !player.enabled || aboard.state !== 'driving') {
      const away = Math.hypot(aboard.x - player.position.x, aboard.z - player.position.z)
      if (walker.carried && away < 12) return alight()
      // Taken somewhere else altogether: there is nothing to climb down from.
      aboard.ridden = false
      aboard = null
      return
    }
    const [x, z] = within(aboard, 1.0, 0.78)
    const turned = Math.atan2(Math.sin(aboard.yaw - facing), Math.cos(aboard.yaw - facing))
    facing = aboard.yaw
    walker.carry(stage.camera, x, 1.05 + aboard.y, z, turned)
    const { who } = aboard
    const stop = campus.stopName(aboard)
    if (who.waiting && who.halt === who.track.halts.length - 1 && who.stood > (who.track.halts[who.halt]?.wait ?? 0) - 1.5) {
      bus.emit('say', { text: 'last stop. the driver is looking at you' })
      return alight()
    }
    if (stop !== announced && !who.waiting && stop) {
      announced = stop
      bus.emit('say', { text: `next stop: ${stop}` })
    }
    if (aboard.speed < 0.4) stage.offer(stepOff)
  }

  /** Is the camera inside the bus you are in? Then it is the inside that wants drawing. */
  const indoors = (mover: Mover) => {
    const { x, y, z } = stage.camera.position
    const [dx, dz] = [x - mover.x, z - mover.z]
    const [sin, cos] = [Math.sin(mover.yaw), Math.cos(mover.yaw)]
    return Math.abs(dx * cos - dz * sin) < 1.2 && Math.abs(dx * sin + dz * cos) < 5.2 && y < 2.95
  }

  /** Riders sit up while the wheels swing out to the side, so the saddle stays where they are and the tyres move. */
  const underneath = (ride: Vehicle, { x, y, z }: THREE.Vector3, yaw: number, perch = 0) => {
    const out = ride.kind === 'buggy' ? 0 : Math.sin(ride.lean) * RIDER.cycle.seat
    ride.x = x + Math.cos(yaw) * out
    ride.y = y - perch
    ride.z = z - Math.sin(yaw) * out
  }

  /** Vehicles under other visitors, kept only while they ride. */
  const borrowed = new Map<number, Vehicle & { seen: number }>()
  /** The buggy of ours that each of them drove off in. Every page has its own, and one left behind would be solid and in the way of whoever wants to hop in. */
  const lent = new Map<number, Ride>()
  const out = new Set<Ride>()
  const lend = ({ id, speed, position: { x, z } }: Remote) => {
    // Somebody going past at speed has brought their own.
    if (speed > SETTING_OFF) return
    let [ride, least]: [Ride | null, number] = [null, LENT]
    for (const each of rides) {
      const away = Math.hypot(each.x - x, each.z - z)
      if (each.kind === 'buggy' && !each.taken && away < least) [ride, least] = [each, away]
    }
    if (!ride) return
    ride.taken = true
    ride.goal = null
    lent.set(id, ride)
    out.add(ride)
  }
  /** Those who have got off, or gone. It stands where they were last seen in it. */
  const takeBack = () => {
    for (const [id, ride] of lent) {
      const last = borrowed.get(id)
      const who = stage.remotes.get(id)
      // Out of sight for a moment is not the same as having got off.
      if (who ? who.riding === 'buggy' : last && stage.time - last.seen < 5) continue
      lent.delete(id)
      out.delete(ride)
      borrowed.delete(id)
      if (last) Object.assign(ride, { x: last.x, z: last.z, yaw: last.yaw })
      settle(ride)
    }
  }
  const showRemotes = (delta: number, lit: boolean) => {
    const { time } = stage
    for (const remote of stage.remotes.values()) {
      if (!remote.riding) continue
      let ride = borrowed.get(remote.id)
      if (!ride || ride.kind !== remote.riding) {
        ride = { ...createVehicle(remote.riding, remote.riding === 'cycle' ? FRAMES[remote.id % FRAMES.length] : remote.riding === 'scooter' ? SCOOTERS[remote.id % SCOOTERS.length] : '#f0efe9', remote.riding === 'buggy' ? '#2a6f9e' : '#33475b'), seen: 0, yaw: remote.yaw }
        ride.crew = false
        borrowed.set(remote.id, ride)
        if (ride.kind === 'buggy') lend(remote)
      }
      const turned = Math.atan2(Math.sin(remote.yaw - ride.yaw), Math.cos(remote.yaw - ride.yaw)) / Math.max(delta, 1e-3)
      const ease = 1 - Math.exp(-delta * 6)
      ride.lean += ((remote.riding !== 'buggy' ? THREE.MathUtils.clamp((turned * remote.speed) / 9.8, -0.5, 0.5) : 0) - ride.lean) * ease
      ride.steer += (THREE.MathUtils.clamp((turned * 1.6) / Math.max(1.5, remote.speed), -0.5, 0.5) - ride.steer) * ease
      ride.travelled += remote.speed * delta
      if (remote.riding === 'cycle') ride.extra = ride.travelled * PEDALS
      ride.pitch = pitchAt(remote.position.x, remote.position.z, remote.yaw, 0.7)
      underneath(ride, remote.position, remote.yaw)
      ride.yaw = remote.yaw
      ride.speed = remote.speed
      ride.lit = lit
      ride.seen = time
      fleet.show(ride)
    }
    takeBack()
    for (const [id, ride] of borrowed) if (time - ride.seen > 5) borrowed.delete(id)
  }

  const drive = (ride: Ride, delta: number) => {
    const { position, yaw, speed } = player
    ride.yaw = yaw
    ride.speed = speed
    ride.lean = walker.lean
    underneath(ride, position, yaw, walker.perch)
    ride.steer = walker.steer
    ride.travelled = walker.travelled
    if (ride.kind === 'cycle') ride.extra = walker.travelled * PEDALS
    ride.brake = walker.braking ? 1 : 0
    ride.signal = ride.kind !== 'cycle' && Math.abs(walker.steer) > 0.28 && speed > 0.8 ? (walker.steer > 0 ? 1 : 2) : 0
    ride.pitch += (pitchAt(position.x, position.z, yaw, 0.7) - ride.pitch) * (1 - Math.exp(-delta * 9))
    if (pulling > 0) {
      pulling -= delta
      // The brake is the stick pulled back, hard enough to beat a held key; let go of it the moment the wheels are slow enough to step off.
      walker.stick.y = speed > SAFE && pulling > 0 ? -2 : 0
      if (speed <= SAFE || pulling <= 0) return dismount()
    }
    getOff.text = pulling > 0 ? 'pulling up' : NAMES[ride.kind][1]
    stage.offer(getOff)
  }

  const wheelAside = (ride: Ride, delta: number) => {
    if (!ride.goal) return
    const [dx, dz] = [ride.goal[0] - ride.x, ride.goal[1] - ride.z]
    const away = Math.hypot(dx, dz)
    const move = Math.min(away, delta * 1.3)
    if (away < 0.02) {
      ride.goal = null
      return
    }
    ride.x += (dx / away) * move
    ride.z += (dz / away) * move
    ride.y = ground.heightAt(ride.x, ride.z)
  }

  const block: Obstacle = { x: 0, z: 0, yaw: 0, halfLength: 0, halfWidth: 0, height: 1.9 }
  return {
    rides, stands,
    /** What the player is sitting on or in, for anyone who wants to know. */
    get mine() {
      return mine
    },
    get aboard() {
      return aboard
    },
    /** For tests: do what the prompts would. */
    board, alight,
    /** Gets off what you are riding, braking to a stop first if need be. For anything that means "leave what I am doing". */
    park,
    /** Put the player on this one, as if they had walked up to it. */
    adopt(ride: Ride) {
      mine = ride
      ride.taken = true
      ride.racked = false
    },
    /** Parked buggies are solid. Two-wheelers are not, or you could never squeeze past the rack. */
    solids(add: (obstacle: Obstacle) => void) {
      const { length, width, back } = SIZE.buggy
      for (const ride of rides) {
        if (ride.kind !== 'buggy' || ride.taken || Math.abs(ride.x - player.position.x) > 9 || Math.abs(ride.z - player.position.z) > 9) continue
        block.x = ride.x + Math.sin(ride.yaw) * back
        block.z = ride.z + Math.cos(ride.yaw) * back
        block.yaw = ride.yaw
        block.halfLength = length / 2
        block.halfWidth = width / 2
        add(block)
      }
    },
    /** Rides standing about away from their racks, for the traffic to mind. */
    litter(add: (x: number, z: number, yaw: number, halfLength: number, halfWidth: number) => void) {
      for (const ride of rides) if (!ride.taken && !ride.racked) add(ride.x + Math.sin(ride.yaw) * SIZE[ride.kind].back, ride.z + Math.cos(ride.yaw) * SIZE[ride.kind].back, ride.yaw, SIZE[ride.kind].length / 2, SIZE[ride.kind].width / 2)
    },
    update(delta: number) {
      const { camera, air } = stage
      const lit = air.night > 0.3
      travel()
      // Someone else has got you off it: a jump to another place, or a door.
      if (mine && walker.mount !== mine.kind) leave(mine)
      if (mine) drive(mine, delta)

      nearest = null
      let closest = 2.3
      for (const ride of rides) {
        if (!ride.taken) {
          wheelAside(ride, delta)
          const away = Math.hypot(ride.x - player.position.x, ride.z - player.position.z) - (ride.kind === 'buggy' ? 0.7 : 0)
          if (away < closest) {
            closest = away
            nearest = ride
          }
        }
        ride.lit = lit && ride.taken
        if (out.has(ride)) continue
        if (Math.abs(ride.x - camera.position.x) < SEEN && Math.abs(ride.z - camera.position.z) < SEEN) fleet.show(ride)
      }
      if (nearest && fleet.ready && !mine && !aboard && player.enabled && !player.riding && !player.seated) {
        getOn.text = NAMES[(nearest as Ride).kind][0]
        getOn.distance = closest
        stage.offer(getOn)
      }
      lookForBus()
      for (const { x, y, z, yaw } of stands) if (Math.abs(x - camera.position.x) < SEEN * 1.4 && Math.abs(z - camera.position.z) < SEEN * 1.4) fleet.place('rack', x, y, z, yaw)
      if (aboard) {
        if (indoors(aboard)) fleet.place('coach', aboard.x, aboard.y, aboard.z, aboard.yaw)
        else fleet.show(aboard)
      }
      showRemotes(delta, lit)
    },
  }
}
