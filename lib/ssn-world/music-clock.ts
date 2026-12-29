/**
 * The sums behind hearing a song together: where in it everybody should be, how to get there without a jolt,
 * and how loud it is from where you stand. No browser in here, so it can be tested on its own.
 */

/** Seconds. A song starts quietly and leaves quietly, so one never cuts into the next. */
export const FADE = { in: 0.9, out: 1.8 }
/** Out by less than `ease` is left alone; up to `seek` is made up by playing a touch fast or slow; beyond that, jump. */
export const DRIFT = { ease: 0.06, seek: 0.45, bend: 0.04 }
/** Metres: full volume inside `near`, fading to a murmur and gone by `far`. */
export const REACH = { near: 13, far: 330 }

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
const smooth = (value: number, low: number, high: number) => {
  const t = clamp((value - low) / (high - low), 0, 1)
  return t * t * (3 - 2 * t)
}

/** How far into the song everyone is, in seconds. Negative while it has yet to start. */
export const positionAt = (now: number, startedAt: number) => (now - startedAt) / 1000

export type Steer = { seek: number | null; rate: number }

/** What to do about the player being at `have` seconds when the clock says `want`. */
export function steer(want: number, have: number, into: Steer = { seek: null, rate: 1 }): Steer {
  const behind = want - have
  into.seek = null
  into.rate = 1
  if (!Number.isFinite(behind)) return into
  if (Math.abs(behind) > DRIFT.seek) into.seek = Math.max(0, want)
  else if (Math.abs(behind) > DRIFT.ease) into.rate = 1 + clamp(behind * 0.2, -DRIFT.bend, DRIFT.bend)
  return into
}

/** 0 to 1: up over the first moments, down over the last, silent outside the song. */
export function fadeAt(position: number, length: number) {
  if (!(length > 0) || position <= 0 || position >= length) return 0
  return smooth(position, 0, FADE.in) * (1 - smooth(position, length - FADE.out, length))
}

/** 0 to 1: how much of the speakers reaches someone `distance` metres away. Never quite nothing until you are far across campus. */
export function loudnessAt(distance: number) {
  if (!(distance >= 0)) return 0
  const spread = (REACH.near / Math.max(REACH.near, distance)) ** 1.15
  return spread * (1 - smooth(distance, REACH.far * 0.55, REACH.far))
}

/** Hertz: distance takes the top off the sound, which is most of how the ear judges it. */
export const muffleAt = (distance: number) => clamp(19000 / (1 + Math.max(0, distance - REACH.near) / 22), 500, 19000)

/** -1 left to 1 right, for a sound at (dx, dz) from a listener looking along (ax, az). */
export function sideOf(dx: number, dz: number, ax: number, az: number) {
  const [far, looking] = [Math.hypot(dx, dz), Math.hypot(ax, az)]
  if (far < 2 || looking < 1e-6) return 0
  return clamp(((dx * -az + dz * ax) / (far * looking)) * smooth(far, 2, 12), -1, 1)
}

/** Follows a level upwards quickly and lets it fall slowly, so lamps breathe instead of flicker. */
export function breathe(level: number, target: number, delta: number, rise = 14, fall = 2.6) {
  const pace = target > level ? rise : fall
  return level + (target - level) * (1 - Math.exp(-pace * delta))
}

/** A steady pulse for when the real sound can't be measured: 0 to 1 at an easy tempo, with every fourth beat a little taller. */
export function fakeBeat(seconds: number, tempo = 104) {
  const beat = (seconds * tempo) / 60
  const within = beat - Math.floor(beat)
  const push = Math.exp(-within * 3.2)
  return clamp((Math.floor(beat) % 4 === 0 ? 0.95 : 0.7) * push + 0.12, 0, 1)
}

/** With "keep playing while I walk" on, the song never drops below this. */
export const ROAMING = 0.62
/** A second speaker elsewhere (the common room's): small and cheap, so the top is gone; forgotten if nobody vouches for it for `stale` seconds. */
export const RELAY = { cut: 9000, stale: 0.5 }

export type Mix = { volume: number; pan: number; cut: number }

/**
 * How the song should reach the ears. Beside a relay speaker that speaker decides, indoors or not;
 * otherwise it is the distance to the theatre, and silence inside a building unless the song is following you.
 */
export function mixAt(distance: number, inside: boolean, roam: boolean, relay: number | null, into: Mix = { volume: 0, pan: 0, cut: 0 }): Mix {
  if (relay !== null) {
    into.volume = Math.max(clamp(relay, 0, 1) || 0, roam ? ROAMING : 0)
    into.pan = 0
    into.cut = RELAY.cut
    return into
  }
  const near = inside ? 0 : loudnessAt(distance)
  into.volume = roam ? Math.max(near, ROAMING) : near
  into.pan = roam || inside ? 0.25 : 0.7
  into.cut = roam ? 19000 : muffleAt(distance)
  return into
}

/**
 * Whether the music can really be heard at this level (0 to 1, after the listener's own volume). It takes a little more
 * to start counting than to stop, so someone at the edge of earshot is not in and out with every step.
 */
export const attends = (was: boolean, level: number) => level > (was ? 0.01 : 0.03)

/** Holds the relay speaker's level only for as long as someone keeps reporting it, so a room that goes away can't leave it on. */
export function createRelay(seconds: () => number) {
  let level: number | null = null
  let at = 0
  return {
    set(next: number | null) {
      level = next === null || !Number.isFinite(next) ? null : next
      at = seconds()
    },
    read: () => (level !== null && seconds() - at <= RELAY.stale ? level : null),
  }
}
