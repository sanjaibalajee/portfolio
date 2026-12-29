import type { Social } from '../ssn-live/social'
import { indoors } from './interior-room'
import type { Prompt, Remote, Stage, System } from './stage'
import type { Point } from './types'
import type { Walker } from './walker'

/**
 * Riding along in somebody else's buggy. Whoever hops in leaves a note on a shared shelf saying whose buggy and which seat, and
 * says it again every so often for those who have come since. Every page then draws them on that seat, so nobody trails behind it.
 */
export const BACKSEAT_SHELF = 6
const VERSION = 1

/** Metres ahead of the driver and to their left, and which way you face. The last bench looks back. The driver has the front to themselves. */
export const SEATS = [
  { ahead: -1.06, left: 0.3, turn: 0 }, { ahead: -1.06, left: -0.3, turn: 0 },
  { ahead: -1.72, left: 0.3, turn: Math.PI }, { ahead: -1.72, left: -0.3, turn: Math.PI },
] as const
/** From the front of the buggy to its back, seen from the driver. */
const [NOSE, TAIL] = [0.9, -2]
/** How near you have to be, and the fastest it may be going, in metres a second. */
const REACH = 2.8
const SLOW = 4
/** Seconds between saying where we sit, and after which somebody who has stopped saying so no longer does. */
const AGAIN = 2.5
const STALE = 8
/** How long a driver may be missing. A line that hiccups comes back; somebody who has parked doesn't. */
const MISSING = { gone: 2.5, parked: 0.3 }

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
type Buggy = { x: number; y: number; z: number; yaw: number }
const within = ({ x, z, yaw }: Buggy, ahead: number, left: number): Point => [x - Math.sin(yaw) * ahead - Math.cos(yaw) * left, z - Math.cos(yaw) * ahead + Math.sin(yaw) * left]

/** `seat` counts from 0, and -1 is getting off. */
const pack = (driver: number, seat: number) => new Uint8Array([VERSION, seat + 1, driver >> 8, driver & 255])
const unpack = (bytes: Uint8Array) =>
  bytes.length === 4 && bytes[0] === VERSION && bytes[1] <= SEATS.length ? { seat: bytes[1] - 1, driver: (bytes[2] << 8) | bytes[3] } : null

export type Backseat = System & {
  /** True while you are in somebody's buggy. */
  readonly riding: boolean
  hopOff: () => void
}

export function createBackseat(stage: Stage, { social, busy = () => false }: { social: () => Social | null; /** In the middle of a game or a match. */ busy?: () => boolean }): Backseat {
  const { remotes, bus } = stage
  const walker = stage.player as Walker
  const passengers = (stage.passengers = new Map<number, { yaw: number; speed: number }>())
  /** Everybody else in a buggy, by the number they are drawn under. */
  const riders = new Map<number, { driver: number; seat: number; heard: number }>()
  let mine: { driver: number; ref: number; seat: number; buggy: Buggy; facing: number; missing: number; said: number } | null = null
  let attached: Social | null = null
  let stops: (() => void)[] = []
  let me = 0
  /** Those whose buggy we stay out of: they asked to be left alone, or we have muted them. */
  const spared = new Set<number>()

  const learn = () => {
    spared.clear()
    const people = attached?.people() ?? []
    me = people.find(person => person.me)?.id ?? 0
    for (const { id, closed, ref } of people) if (closed || attached?.isMuted(ref)) spared.add(id)
    // The same driver, under another name.
    if (mine) mine.driver = people.find(({ ref }) => ref === mine?.ref)?.id ?? mine.driver
  }
  const attach = () => {
    const next = social()
    if (next === attached) return
    for (const stop of stops) stop()
    attached = next
    riders.clear()
    stops = next ? [next.onPeople(learn), next.onShelf(hear)] : []
    learn()
  }
  const tell = () => {
    if (mine) mine.said = stage.time
    if (attached?.together) attached.setShelf(BACKSEAT_SHELF, pack(mine?.driver ?? 0, mine?.seat ?? -1))
  }

  /** The seats nobody has yet, the nearest to us first. */
  const free = (driver: number, buggy: Buggy) => {
    const taken = [...riders.values()].filter(rider => rider.driver === driver).map(({ seat }) => seat)
    const away = (seat: number) => {
      const [x, z] = within(buggy, SEATS[seat].ahead, SEATS[seat].left)
      return Math.hypot(x - walker.position.x, z - walker.position.z)
    }
    return SEATS.map((_, seat) => seat).filter(seat => !taken.includes(seat)).sort((a, b) => away(a) - away(b))
  }

  const hear = (key: number, bytes: Uint8Array, from: number) => {
    // Whatever was there before we came says nothing about now.
    if (key !== BACKSEAT_SHELF || from <= 0) return
    const note = unpack(bytes)
    if (!note) return
    if (note.seat < 0) return void riders.delete(from)
    const before = riders.get(from)
    riders.set(from, { ...note, heard: stage.time })
    if (note.driver === me && before?.driver !== me && walker.riding === 'buggy' && remotes.has(from)) bus.emit('say', { text: `${remotes.get(from)?.name} hopped in`, tone: 'good' })
    // Two sat down on the same seat at once: whoever has the lower number keeps it.
    if (!mine || note.driver !== mine.driver || note.seat !== mine.seat || from > me) return
    const [seat] = free(mine.driver, mine.buggy)
    if (seat === undefined) return hopOff('somebody beat you to the last seat')
    mine.facing += SEATS[seat].turn - SEATS[mine.seat].turn
    walker.yaw += SEATS[seat].turn - SEATS[mine.seat].turn
    mine.seat = seat
    tell()
  }

  const getIn = (driver: Remote) => {
    const { position: { x, y, z }, yaw } = driver
    const buggy = { x, y, z, yaw }
    const [seat] = free(driver.id, buggy)
    if (seat === undefined || mine || !walker.enabled || walker.riding || walker.carried) return
    const facing = yaw + SEATS[seat].turn
    mine = { driver: driver.id, ref: attached?.people().find(({ id }) => id === driver.id)?.ref ?? 0, seat, buggy, facing, missing: 0, said: 0 }
    walker.climbIn('buggy')
    walker.yaw = facing
    tell()
    bus.emit('say', { text: `you are riding with ${driver.name}` })
  }
  /** Somebody or something else has already put us on our feet, or we are about to be. */
  const forget = () => {
    mine = null
    passengers.delete(0)
    tell()
  }
  const hopOff = (why = '') => {
    if (!mine) return
    const { buggy, seat } = mine
    const { ahead, left } = SEATS[seat]
    const side = Math.sign(left)
    walker.climbOut([within(buggy, ahead, side * 1.35), within(buggy, ahead, side * -1.35), within(buggy, TAIL - 1.1, 0), within(buggy, ahead, side * 2.2), within(buggy, ahead, side * -2.2), within(buggy, NOSE + 1.2, 0)])
    forget()
    if (why) bus.emit('say', { text: why })
  }
  const off: Prompt = { text: 'hop off the buggy', distance: 0.5, run: () => hopOff() }

  const ride = () => {
    if (!mine) return
    // Taken somewhere else altogether, or into a room: there is nothing to climb down from.
    if (!walker.carried || indoors.id) {
      if (walker.carried) walker.carried = walker.seated = false
      return forget()
    }
    const driver = remotes.get(mine.driver)
    if (driver?.riding === 'buggy') {
      const { position: { x, y, z }, yaw } = driver
      mine.buggy = { x, y, z, yaw }
      mine.missing = 0
      const { ahead, left, turn } = SEATS[mine.seat]
      const [px, pz] = within(mine.buggy, ahead, left)
      const turned = wrap(yaw + turn - mine.facing)
      mine.facing = yaw + turn
      if (walker.enabled) walker.carry(stage.camera, px, y, pz, turned)
      else {
        // A panel is open, or the camera is up over the campus: come along, and leave the camera be.
        walker.position.set(px, y, pz)
        walker.yaw += turned
      }
    } else {
      mine.missing ||= stage.time
      if (stage.time - mine.missing > (driver ? MISSING.parked : MISSING.gone)) return hopOff(driver ? 'end of the line. the buggy is parked' : 'your driver has vanished. so has the buggy')
    }
    passengers.set(0, { yaw: mine.facing, speed: driver?.speed ?? 0 })
    if (stage.time - mine.said > AGAIN) tell()
    if (walker.enabled) stage.offer(off)
  }

  /** Puts everybody else on their seats. Those whose driver isn't driving are where they say they are. */
  const seatThem = () => {
    for (const [id, { driver, seat, heard }] of riders) {
      if (stage.time - heard > STALE) {
        riders.delete(id)
        continue
      }
      const rider = remotes.get(id)
      const ours = driver === me
      const at = ours ? walker : remotes.get(driver)
      if (!rider || !at || at.riding !== 'buggy' || rider.riding || id === driver) continue
      const { ahead, left, turn } = SEATS[seat]
      const { x, y, z } = at.position
      const [px, pz] = within({ x, y, z, yaw: at.yaw }, ahead, left)
      rider.position.set(px, y, pz)
      rider.yaw = at.yaw + turn
      rider.speed = 0
      passengers.set(id, { yaw: rider.yaw, speed: at.speed })
    }
  }

  let nearest: Remote | null = null
  const on: Prompt = { text: '', distance: 0, run: () => nearest && getIn(nearest) }
  const look = () => {
    nearest = null
    if (!walker.enabled || walker.riding || walker.carried || walker.seated || walker.lift || indoors.id || busy()) return
    let least = REACH
    for (const remote of remotes.values()) {
      if (remote.riding !== 'buggy' || remote.speed > SLOW || spared.has(remote.id)) continue
      const { x, z } = remote.position
      const [dx, dz] = [walker.position.x - x, walker.position.z - z]
      const ahead = -Math.sin(remote.yaw) * dx - Math.cos(remote.yaw) * dz
      const along = Math.min(NOSE, Math.max(TAIL, ahead))
      const away = Math.hypot(dx + Math.sin(remote.yaw) * along, dz + Math.cos(remote.yaw) * along)
      if (away >= least || !free(remote.id, { ...remote.position, yaw: remote.yaw }).length) continue
      least = away
      nearest = remote
    }
    if (!nearest) return
    on.text = `hop in with ${(nearest as Remote).name}`
    // The stand a friend took theirs from may still show one on our page. Theirs comes first, unless we are right up against the other.
    on.distance = least * 0.25
    stage.offer(on)
  }

  return {
    get riding() {
      return mine !== null
    },
    hopOff: () => hopOff(),
    update() {
      attach()
      passengers.clear()
      ride()
      seatThem()
      if (!mine) look()
    },
    dispose() {
      if (mine) forget()
      for (const stop of stops) stop()
      delete stage.passengers
    },
  }
}
