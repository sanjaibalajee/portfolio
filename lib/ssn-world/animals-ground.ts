import { random } from './geo'

/** Everything on legs that is not a person. Free of three.js, so it can be run without a screen. */
export type Kind = 'dog' | 'cat' | 'cow' | 'macaque' | 'squirrel' | 'peacock'
export const KINDS: readonly Kind[] = ['dog', 'cat', 'cow', 'macaque', 'squirrel', 'peacock']

type State = 'sleep' | 'sit' | 'idle' | 'graze' | 'wander' | 'follow' | 'flee' | 'home'

/**
 * How one kind moves. `leg` is hip to ground in metres, `stride` the ground covered by one turn of all four legs
 * at a walk and how much more for each metre a second, `shy` how close you may come before it moves off.
 */
type Nature = {
  leg: number; walk: number; run: number; stride: [number, number]; shy: number; range: number
  /** How far the front lifts when it sits on its haunches, in radians. */
  sits: number
  /** Chances out of one, each time it has nothing to do: lie down, sit, put its head down. */
  naps: number; rests: number; grazes: number
  bounds: boolean
}
export const NATURE: Record<Kind, Nature> = {
  dog: { leg: 0.42, walk: 1.25, run: 6.5, stride: [0.55, 0.33], shy: 0, range: 11, sits: 0.6, naps: 0.3, rests: 0.25, grazes: 0.1, bounds: false },
  cat: { leg: 0.2, walk: 0.7, run: 5, stride: [0.3, 0.22], shy: 1.6, range: 7, sits: 0.62, naps: 0.3, rests: 0.45, grazes: 0, bounds: false },
  cow: { leg: 0.75, walk: 0.6, run: 0.9, stride: [1.1, 0.5], shy: 0, range: 5, sits: 0, naps: 0.2, rests: 0, grazes: 0.6, bounds: false },
  macaque: { leg: 0.25, walk: 1.1, run: 4.5, stride: [0.34, 0.2], shy: 2.3, range: 6, sits: 1.12, naps: 0, rests: 0.8, grazes: 0.1, bounds: false },
  squirrel: { leg: 0.05, walk: 2.4, run: 4.2, stride: [0.22, 0.05], shy: 3.2, range: 6, sits: 0.9, naps: 0, rests: 0.7, grazes: 0.2, bounds: true },
  peacock: { leg: 0.42, walk: 0.55, run: 2.2, stride: [0.5, 0.3], shy: 3.4, range: 14, sits: 0, naps: 0, rests: 0, grazes: 0.4, bounds: false },
}

export type Beast = {
  kind: Kind; id: number; size: number; coat: number
  homeX: number; homeZ: number; x: number; z: number; yaw: number; toX: number; toZ: number
  /** How far above the ground it is sitting, on a bench or a wall, and where that is. */
  perch: number; perchX: number; perchZ: number; perchYaw: number; up: number
  state: State; timer: number; rested: number; happy: number; speed: number
  /** For the shader: where in the stride, how far the legs swing, lying down, sitting up, head down or up, tail, trot, bound. */
  phase: number; swing: number; lie: number; sit: number; head: number; wag: number; trot: number
}

export type BeastSite = {
  solid: (x: number, z: number) => boolean
  blocked: (x: number, z: number) => boolean
  /** True on a road. Cattle are kept off them, since nothing on wheels knows to stop for a cow. */
  paved?: (x: number, z: number) => boolean
}
export type Home = { kind: Kind; x: number; z: number; perch?: { height: number; yaw: number } }
export type Near = { px: number; pz: number; playerOn: boolean; riding: boolean; running: boolean; hour: number; night: number; rain: number; still: boolean }

const TAU = Math.PI * 2
const facing = (dx: number, dz: number) => Math.atan2(-dx, -dz)
const turnTo = (from: number, to: number, share: number) => from + (((to - from + Math.PI * 3) % TAU) - Math.PI) * share
const ease = (rate: number, delta: number) => 1 - Math.exp(-rate * delta)

/** Share of a stride each foot spends on the ground: more at a walk, less at a trot. The shader uses the same sum. */
export const duty = (trot: number) => 0.62 - 0.17 * trot
/** Ground covered by one full turn of the legs. */
export const strideOf = (kind: Kind, speed: number, size = 1) => (NATURE[kind].stride[0] + NATURE[kind].stride[1] * speed) * size
/** How far each leg swings either side of straight down, so that a foot on the ground stays where it was put. */
export const swingOf = (kind: Kind, speed: number, trot: number, size = 1) =>
  speed < 0.02 ? 0 : Math.asin(Math.min(0.78, (duty(trot) * strideOf(kind, speed, size)) / (2 * NATURE[kind].leg * size)))

export function createBeasts(site: BeastSite, homes: readonly Home[], seed = 977) {
  const next = random(seed)
  /** The nearest open spot to a point, searching outwards in a spiral. */
  const free = (kind: Kind, x: number, z: number) => !site.blocked(x, z) && !site.solid(x, z) && !(kind === 'cow' && site.paved?.(x, z))
  const open = (kind: Kind, x: number, z: number): [number, number] => {
    for (let i = 0; i < 160; i++) {
      const [px, pz] = [x + Math.cos(i * 2.4) * i * 0.45, z + Math.sin(i * 2.4) * i * 0.45]
      if (free(kind, px, pz)) return [px, pz]
    }
    return [x, z]
  }

  const beasts: Beast[] = homes.map((home, id) => {
    const [x, z] = home.perch ? [home.x, home.z] : open(home.kind, home.x, home.z)
    const resting = home.perch ? 'sit' : id % 2 ? 'sleep' : 'idle'
    return {
      kind: home.kind, id, size: 0.9 + next() * 0.22, coat: Math.floor(next() * 8),
      homeX: x, homeZ: z, x, z, yaw: home.perch?.yaw ?? next() * TAU, toX: x, toZ: z,
      perch: home.perch?.height ?? 0, perchX: x, perchZ: z, perchYaw: home.perch?.yaw ?? 0, up: home.perch?.height ?? 0,
      state: NATURE[home.kind].naps || home.perch ? resting : 'idle', timer: 2 + next() * 20, rested: 0, happy: 0, speed: 0,
      phase: next(), swing: 0, lie: 0, sit: home.perch ? NATURE[home.kind].sits : 0, head: 0, wag: 0, trot: 0,
    }
  })

  const settle = (one: Beast, near: Near) => {
    const nature = NATURE[one.kind]
    const drowsy = near.night > 0.5 || (near.hour > 12 && near.hour < 15.5) ? 2.2 : 1
    const roll = next()
    if (roll < nature.naps * drowsy || (near.still && nature.naps > 0)) return [one.state, one.timer] = ['sleep', 25 + next() * 50]
    if (roll < nature.naps * drowsy + nature.rests) return [one.state, one.timer] = ['sit', 5 + next() * (one.kind === 'squirrel' ? 3 : 16)]
    if (roll < nature.naps * drowsy + nature.rests + nature.grazes) return [one.state, one.timer] = ['graze', 4 + next() * 9]
    for (let tries = 0; tries < 4; tries++) {
      const [x, z] = [one.homeX + (next() - 0.5) * 2 * nature.range, one.homeZ + (next() - 0.5) * 2 * nature.range]
      if (!free(one.kind, x, z)) continue
      return [one.state, one.toX, one.toZ, one.timer] = ['wander', x, z, 16]
    }
    one.timer = 2
  }

  /** Moves off, directly away from whoever came too close, as far as there is room. */
  const startle = (one: Beast, near: Near, gap: number) => {
    const [ax, az] = [(one.x - near.px) / (gap || 1), (one.z - near.pz) / (gap || 1)]
    for (const [far, bend] of [[7, 0], [6, 0.8], [6, -0.8], [4, 1.5], [4, -1.5]]) {
      const [cos, sin] = [Math.cos(bend), Math.sin(bend)]
      const [x, z] = [one.x + (ax * cos - az * sin) * far, one.z + (ax * sin + az * cos) * far]
      if (!free(one.kind, x, z)) continue
      return [one.state, one.toX, one.toZ, one.timer] = ['flee', x, z, 5]
    }
  }

  const decide = (one: Beast, near: Near, gap: number) => {
    const nature = NATURE[one.kind]
    const close = near.playerOn && gap < 60
    const resting = one.state === 'sleep' || one.state === 'sit' || one.state === 'idle' || one.state === 'graze'
    if (close && nature.shy && one.state !== 'flee' && gap < nature.shy * (near.running || near.riding ? 1.7 : 1) && !one.happy) startle(one, near, gap)
    if (one.state === 'follow') {
      // Trots along a little behind you, loses interest, and goes home.
      if (one.timer < 0 || gap > 30 || !near.playerOn) [one.state, one.toX, one.toZ, one.timer] = ['home', one.homeX, one.homeZ, 40]
      else [one.toX, one.toZ] = [near.px, near.pz]
      return gap > 2.1 ? Math.min(nature.run, (gap - 1.6) * 1.8 + 0.6) : 0
    }
    if (resting) {
      if (one.kind === 'dog' && one.state === 'idle' && close && gap < 5.5 && one.rested > 50 && !near.riding && !near.still) [one.state, one.timer, one.rested] = ['follow', 14 + next() * 12, 0]
      else if (one.timer < 0) {
        // Something with a perch goes back up to it sooner or later.
        if (one.perch && one.state !== 'sit' && next() < 0.7) [one.state, one.toX, one.toZ, one.timer] = ['home', one.perchX, one.perchZ, 30]
        else if (one.state === 'sleep' || one.state === 'sit') [one.state, one.timer] = ['idle', 2 + next() * 5]
        else settle(one, near)
      }
      return 0
    }
    const left = Math.hypot(one.toX - one.x, one.toZ - one.z)
    if (left < 0.35 || one.timer < 0) {
      const landed = one.state === 'home' && one.perch > 0 && left < 0.35
      ;[one.state, one.timer] = landed ? ['sit', 20 + next() * 40] : ['idle', 2 + next() * 6]
      if (landed) one.yaw = one.perchYaw
      return 0
    }
    return one.state === 'flee' ? nature.run : one.state === 'home' ? Math.min(nature.run, nature.walk * 1.8) : nature.walk
  }

  const move = (one: Beast, want: number, delta: number) => {
    const [dx, dz] = [one.toX - one.x, one.toZ - one.z]
    const heading = facing(dx, dz)
    const off = Math.abs(((heading - one.yaw + Math.PI * 3) % TAU) - Math.PI)
    one.yaw = turnTo(one.yaw, heading, Math.min(1, delta * (one.kind === 'cow' ? 1.6 : 7)))
    // Turn first, then go: nothing slides off sideways.
    const speed = want * Math.max(0, 1 - off / 1.2)
    one.speed += (speed - one.speed) * ease(one.kind === 'cow' ? 2 : 6, delta)
    const [x, z] = [one.x - Math.sin(one.yaw) * one.speed * delta, one.z - Math.cos(one.yaw) * one.speed * delta]
    const onPerch = one.perch > 0 && Math.hypot(x - one.perchX, z - one.perchZ) < 1.3
    if (site.solid(x, z) && !onPerch) {
      one.speed = 0
      if (one.state !== 'follow') [one.state, one.timer] = ['idle', 1 + next() * 2]
      return
    }
    one.x = x
    one.z = z
  }

  const pose = (one: Beast, near: Near, gap: number, delta: number) => {
    const nature = NATURE[one.kind]
    const moving = one.speed > 0.03
    const trot = nature.bounds ? 1 : Math.min(1, Math.max(0, (one.speed - nature.walk * 1.15) / (nature.walk * 0.7)))
    one.trot += (trot - one.trot) * ease(5, delta)
    if (moving) one.phase = (one.phase + (one.speed * delta) / strideOf(one.kind, one.speed, one.size)) % 1
    one.swing += (swingOf(one.kind, one.speed, one.trot, one.size) - one.swing) * ease(9, delta)
    one.lie += ((one.state === 'sleep' ? 1 : 0) - one.lie) * ease(3, delta)
    const upright = one.state === 'sit' && !moving
    one.sit += ((upright ? nature.sits : 0) - one.sit) * ease(4, delta)
    const watching = near.playerOn && gap < 7 && one.state !== 'sleep'
    const head = one.state === 'graze' && !moving ? -1 : watching && nature.shy ? 0.35 : 0
    one.head += (head - one.head) * ease(2.5, delta)
    const wags = one.kind === 'dog' ? (one.happy > 0 ? 1 : one.state === 'follow' || (watching && gap < 4) ? 0.55 : 0) : one.kind === 'cow' ? 0.18 : one.kind === 'cat' && one.happy > 0 ? 0.3 : 0
    one.wag += (wags - one.wag) * ease(5, delta)
    // On the way to a perch it hops up over the last stride, and down again when it leaves.
    const away = Math.hypot(one.x - one.perchX, one.z - one.perchZ)
    one.up = one.perch * Math.max(0, Math.min(1, 1.6 - away / 0.7))
    if (!moving && watching && one.state !== 'sit' && one.kind !== 'cow') one.yaw = turnTo(one.yaw, facing(near.px - one.x, near.pz - one.z), Math.min(1, delta * 3))
  }

  return {
    beasts,
    step(delta: number, near: Near) {
      for (const one of beasts) {
        const gap = Math.hypot(near.px - one.x, near.pz - one.z)
        // Nobody is watching the far side of the campus.
        if (gap > 220) continue
        one.timer -= delta
        one.rested += delta
        one.happy = Math.max(0, one.happy - delta)
        const want = near.still && one.state !== 'follow' ? Math.min(decide(one, near, gap), NATURE[one.kind].walk * 0.5) : decide(one, near, gap)
        if (want > 0) move(one, want, delta)
        else one.speed += (0 - one.speed) * ease(8, delta)
        pose(one, near, gap, delta)
      }
    },
    /** A dog that is petted wakes up, wags, and follows for a while. A cat puts up with it. */
    pet(one: Beast) {
      one.happy = 5
      if (one.state === 'sleep') [one.state, one.timer] = ['idle', 6]
      else if (one.kind === 'dog' && one.state !== 'follow') [one.state, one.timer] = ['follow', 22]
      one.timer = Math.max(one.timer, 6)
    },
  }
}

export type Beasts = ReturnType<typeof createBeasts>
