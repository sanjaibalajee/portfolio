/** Turns another visitor's few updates a second into smooth movement, shown a moment in the past. */
import { stillState, type State } from './wire'

const KEPT = 8
/** How long to carry on in a straight line when an update is late, in milliseconds. */
const COAST = 260
/** A moving person always sends updates, so if they stop coming the connection is broken. */
const VANISH = 4000
const TURN = Math.PI * 2

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const turn = (a: number, b: number) => {
  const difference = (b - a) % TURN
  return difference > Math.PI ? difference - TURN : difference < -Math.PI ? difference + TURN : difference
}

type Sample = State & { at: number }

export class Track {
  /** Where to draw them now. Kept up to date by `follow`. */
  readonly now: State = stillState()
  /** They were moving and then went silent: better gone than frozen mid-stride. */
  lost = false
  /** Oldest first. The objects are reused, so nothing is created while people walk about. */
  private samples: Sample[] = Array.from({ length: KEPT }, () => ({ ...stillState(), at: 0 }))
  private count = 0
  private settled = false

  /** Has been told where they are at least once. */
  get placed() {
    return this.count > 0
  }

  push(state: State, at: number) {
    const last = this.count ? this.samples[this.count - 1] : null
    if (last) {
      // Just out of order, or the server's clock was put back.
      if (at <= last.at && last.at - at < 2000) return
      const gap = at - last.at
      const distance = Math.hypot(state.x - last.x, state.z - last.z)
      if (gap < 0 || distance > 6 + (Math.min(gap, 2000) / 1000) * 25) {
        this.count = 0
        this.settled = false
      } else if (gap > 400) {
        // They were standing still until just before this, not drifting here slowly the whole time.
        this.add(last, at - 170, last.speed > 0.3 ? state.speed : 0)
      }
    }
    this.add(state, at, state.speed)
  }

  /** Works out where they were at time `at`. Call with a time that only goes forwards. */
  follow(at: number, delta: number) {
    if (!this.count) return
    const { samples, now } = this
    const newest = samples[this.count - 1]
    let i = this.count - 1
    while (i > 0 && samples[i].at > at) i--
    const from = samples[i]
    const to = samples[Math.min(i + 1, this.count - 1)]
    const t = to === from ? 0 : Math.min(1, Math.max(0, (at - from.at) / (to.at - from.at)))
    let x = mix(from.x, to.x, t)
    let z = mix(from.z, to.z, t)
    let speed = mix(from.speed, to.speed, t)
    const late = at - newest.at
    this.lost = late > VANISH && newest.speed > 0.3
    if (late > 0 && newest.speed > 0.3 && this.count > 1) {
      const before = samples[this.count - 2]
      const span = Math.hypot(newest.x - before.x, newest.z - before.z)
      if (span > 0.05) {
        const further = (newest.speed * Math.min(late, COAST)) / 1000 / span
        x += (newest.x - before.x) * further
        z += (newest.z - before.z) * further
      }
      if (late > COAST) speed = Math.max(0, newest.speed * (1 - (late - COAST) / 300))
    }
    // A last bit of smoothing hides the small correction when a late update lands.
    const ease = this.settled ? 1 - Math.exp(-delta * 18) : 1
    this.settled = true
    now.x += (x - now.x) * ease
    now.z += (z - now.z) * ease
    now.yaw += turn(now.yaw, from.yaw + turn(from.yaw, to.yaw) * t) * ease
    now.speed = speed
    now.lift = mix(from.lift, to.lift, t)
    now.ride = from.ride
    now.emote = from.emote
    now.again = from.again
  }

  private add(state: State, at: number, speed: number) {
    const { x, z, yaw, lift, ride, emote, again } = state
    if (this.count === KEPT) this.samples.push(this.samples.shift() as Sample)
    else this.count++
    Object.assign(this.samples[this.count - 1], { x, z, yaw, lift, ride, emote, again, speed, at })
  }
}
