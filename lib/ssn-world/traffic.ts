import * as THREE from 'three'
import { createCampusTraffic } from './campus-traffic'
import { startHighway, type Hazard } from './highway'
import { startRides } from './rides'
import type { Stage, System } from './stage'
import type { Thing } from './traffic-claims'
import { createWalkCamera } from './walk-camera'
import { Solids } from './walk-ground'
import { Fleet, SIZE, type Vehicle } from './vehicles'
import { Walker, type Obstacle } from './walker'

const CROWD = 24
const LITTER = 60
/** Vehicles this close are something to walk into. */
const CLOSE = 12
/** People on foot keep clear of wheels within this distance of the camera; further off nobody is watching. */
const HEEDED = 150
const WHEELS = 64
/** People near you that drivers slow down for. */
const SEEN = 70

/** Something on wheels as a person on foot sees it: a circle that is going somewhere. */
export type Wheels = { x: number; z: number; vx: number; vz: number; radius: number }
/** Where everybody on foot is: x and z for each of the first `count`. */
export type Afoot = { readonly spots: Float32Array; count: number }

/** The highway, the college buses, and things you can ride, a little at a time. */
export function* startTraffic(stage: Stage) {
  const { player, camera } = stage
  const walker = player instanceof Walker ? player : null
  const solids = walker?.solids ?? new Solids(stage.ground)
  const fleet = new Fleet(stage)
  yield
  const highway = yield* startHighway(stage, fleet)
  const campus = createCampusTraffic(stage, fleet, highway, solids)
  yield
  const rides = walker ? yield* startRides(stage, fleet, walker, campus) : null
  yield
  if (walker) walker.surroundings = createWalkCamera(stage, solids, walker.obstacles)

  /** People first, then anything left standing about. */
  const things: (Thing & Hazard)[] = []
  const onRoad: Hazard[] = []
  const pool: (Thing & Hazard)[] = Array.from({ length: CROWD + LITTER }, () => ({ x: 0, z: 0, yaw: 0, speed: 0, halfWidth: 0.35, halfLength: 0.35, person: true }))
  const boxes: Obstacle[] = Array.from({ length: CROWD }, () => ({ x: 0, z: 0, yaw: 0, halfLength: 0, halfWidth: 0, height: 1.6, mine: false }))

  const enter = (x: number, z: number, yaw: number, speed: number, halfLength: number, halfWidth: number, person: boolean) => {
    if (things.length === pool.length) return
    const thing = pool[things.length]
    thing.x = x
    thing.z = z
    thing.yaw = yaw
    thing.speed = speed
    thing.halfLength = halfLength
    thing.halfWidth = halfWidth
    thing.person = person
    things.push(thing)
  }
  const notice = (x: number, z: number, yaw: number, speed: number, riding: string | null) => {
    if (things.length < CROWD) enter(x, z, yaw, speed, riding === 'buggy' ? 1.8 : riding ? 0.9 : 0.35, riding === 'buggy' ? 0.7 : 0.35, true)
  }
  const litter = (x: number, z: number, yaw: number, halfLength: number, halfWidth: number) => enter(x, z, yaw, 0, halfLength, halfWidth, false)

  const solid = ({ x, z, yaw, halfLength, halfWidth, height, mine }: Obstacle) => {
    if (!walker || walker.obstacles.length === CROWD) return
    const slot = boxes[walker.obstacles.length]
    slot.x = x
    slot.z = z
    slot.yaw = yaw
    slot.halfLength = halfLength
    slot.halfWidth = halfWidth
    slot.height = height ?? 1.6
    slot.mine = mine ?? false
    walker.obstacles.push(slot)
  }
  const box: Obstacle = { x: 0, z: 0, yaw: 0, halfLength: 0, halfWidth: 0 }
  const consider = (vehicle: Vehicle) => {
    if (Math.abs(vehicle.x - player.position.x) > CLOSE || Math.abs(vehicle.z - player.position.z) > CLOSE) return
    const { length, width, height, back } = SIZE[vehicle.kind]
    box.x = vehicle.x + Math.sin(vehicle.yaw) * back
    box.z = vehicle.z + Math.cos(vehicle.yaw) * back
    box.yaw = vehicle.yaw
    box.halfLength = length / 2
    box.halfWidth = width / 2
    box.height = height
    box.mine = vehicle === rides?.aboard
    solid(box)
  }
  /** Every vehicle near the camera as a row of circles along its length, for people on foot to step round. */
  const wheels: Wheels[] = []
  const spare: Wheels[] = Array.from({ length: WHEELS }, () => ({ x: 0, z: 0, vx: 0, vz: 0, radius: 0 }))
  const heed = (vehicle: Vehicle) => {
    if (Math.abs(vehicle.x - camera.position.x) > HEEDED || Math.abs(vehicle.z - camera.position.z) > HEEDED) return
    const { length, width, back } = SIZE[vehicle.kind]
    const [fx, fz] = [-Math.sin(vehicle.yaw), -Math.cos(vehicle.yaw)]
    const circles = Math.max(1, Math.round(length / (width + 0.4)))
    for (let i = 0; i < circles && wheels.length < WHEELS; i++) {
      const along = circles === 1 ? 0 : (i / (circles - 1) - 0.5) * (length - width)
      const circle = spare[wheels.length]
      circle.x = vehicle.x + fx * (along - back)
      circle.z = vehicle.z + fz * (along - back)
      circle.vx = fx * vehicle.speed
      circle.vz = fz * vehicle.speed
      circle.radius = width / 2 + 0.25
      wheels.push(circle)
    }
  }
  let afoot: Afoot | null = null
  /** The people nearest you go on the list of things drivers brake for, while there is room on it. */
  const mindPeople = () => {
    if (!afoot) return
    const { x, z } = player.position
    for (let i = 0; i < afoot.count && things.length < CROWD; i++) {
      const [px, pz] = [afoot.spots[i * 2], afoot.spots[i * 2 + 1]]
      if (Math.abs(px - x) < SEEN && Math.abs(pz - z) < SEEN) enter(px, pz, 0, 0, 0.35, 0.35, true)
    }
  }
  const you = { text: 'you', at: new THREE.Vector3(), kind: 'person' as const, reach: 400 }

  return {
    /** Seconds until the college bus next comes through the gate, for signs and the like. */
    nextBus: campus.nextBus,
    highway, campus, rides, fleet,
    /** Kept up to date every frame: hand it to the people once and they keep out of the way. */
    wheels: wheels as readonly Wheels[],
    /** Tell the drivers where people on foot are, so they brake for them. */
    mind(people: Afoot) {
      afoot = people
    },
    update(delta) {
      things.length = 0
      if (player.enabled && !walker?.carried) notice(player.position.x, player.position.z, player.yaw, player.speed, player.riding)
      for (const remote of stage.remotes.values()) notice(remote.position.x, remote.position.z, remote.yaw, remote.speed, remote.riding)
      mindPeople()
      rides?.litter(litter)

      campus.update(delta, things)
      onRoad.length = 0
      for (const thing of things) onRoad.push(thing)
      for (const hazard of campus.hazards) onRoad.push(hazard)
      highway.update(delta, onRoad)
      // After the buses have moved, so that whoever is in one moves with it.
      rides?.update(delta)

      if (walker) {
        walker.obstacles.length = 0
        if (player.enabled && fleet.ready) {
          for (const mover of campus.movers) if (mover.state === 'driving' || mover.state === 'parked') consider(mover)
          for (const side of highway.sides) if (side.near(player.position.x, player.position.z)) for (const driver of side.list) consider(driver)
          rides?.solids(solid)
        }
      }
      // From high up you are hard to spot under the trees.
      if (player.enabled && player.view === 'above') {
        you.at.copy(player.position).setY(player.position.y + 2.4)
        stage.tags.push(you)
      }
      wheels.length = 0
      for (const mover of campus.movers) if (mover.state === 'driving') heed(mover)
      for (const side of highway.sides) if (side.near(player.position.x, player.position.z)) for (const driver of side.list) heed(driver)
      fleet.finish()
    },
    dispose() {
      fleet.dispose()
    },
  } satisfies System & Record<string, unknown>
}

export type Traffic = ReturnType<typeof startTraffic> extends Generator<undefined, infer Made> ? Made : never
