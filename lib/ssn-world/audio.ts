import { quietAway } from './sound-away'
import * as THREE from 'three'
import { indoors } from './interior-room'
import { landOf } from './land-data'
import { hush } from './music-engine'
import { Sound, type Clip, type Ground, type Shot } from './sound'
import { footsteps, gainOf, wish } from './sound-levels'
import type { Happenings, Stage, System } from './stage'

export type AudioSystem = System & {
  /** Sound stays off until this is called with true, which should happen in a click or key press. */
  setOn: (on: boolean) => void
  readonly on: boolean
}

const FOUNTAIN = new THREE.Vector3(-104, 1, 107)
/** The highway runs north to south just outside the gate. */
const HIGHWAY = { x: 860, north: -420, south: 520 }
const HORNS = { bus: 'hornBus', auto: 'hornAuto', car: 'hornCar', cycle: 'hornCycle' } as const
/** How loud a step is on each ground: hardly more than what else there is to hear. */
const STEPS = { stone: 0.37, grass: 0.37, floor: 0.09, wet: 0.37 }
const smooth = THREE.MathUtils.smoothstep
const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]
const between = (low: number, high: number) => low + Math.random() * (high - low)

/** How busy the birds are at each hour: loudest at dawn, a second wind before sunset, silent at night. */
function birdsong(hour: number) {
  const dawn = smooth(hour, 5.2, 6) * (1 - smooth(hour, 7.5, 10))
  const day = smooth(hour, 6, 8) * (1 - smooth(hour, 17.6, 18.5))
  const evening = smooth(hour, 15.5, 17) * (1 - smooth(hour, 17.8, 18.5))
  return Math.max(dawn, 0.35 * day, 0.75 * evening)
}

/** Every sound, made in the browser. */
export function createAudio(stage: Stage): AudioSystem {
  const { air, bus, camera, player } = stage
  const low = stage.tier === 'low'
  let sound: Sound | null = null
  let context: AudioContext | null = null
  let on = false
  let heard = false
  let sleep = 0
  let tuned = 0
  let nextBird = 3
  let nextFrog = 0
  let nextCricket = 4
  let nextDrip = 0
  let nextHorn = 4
  /** Croaks left in this lot, and whose they are. */
  let croaks = 0
  const croaker = { gain: 0, pan: 0, pitch: 1 }
  /** The last footfall: when, on what, and for how long you have been walking like this. */
  const tread = { at: -10, ground: 'stone' as Ground, steady: 0, shoe: -1 }
  let ridden = 0

  const to = new THREE.Vector3()
  const ahead = new THREE.Vector3()
  const ear = { gain: 0, pan: 0, cut: 0 }
  /** Where a spot in the world sits in the ears: how loud, how far to one side, how muffled. The answer is good until the next one. */
  const place = (at: THREE.Vector3, near: number, far: number) => {
    to.subVectors(at, camera.position)
    const distance = to.length()
    camera.getWorldDirection(ahead)
    const side = distance < 0.5 ? 0 : (ahead.z * to.x - ahead.x * to.z) / (distance * (Math.hypot(ahead.x, ahead.z) || 1))
    ear.gain = (near / Math.max(near, distance)) * (1 - smooth(distance, far * 0.5, far))
    ear.pan = -side * 0.7
    ear.cut = 9000 / (1 + distance / 60)
    return ear
  }
  const play = (clip: Clip, shot: Shot = {}, gain = 1) => heard && !!sound?.play(clip, { ...shot, gain: (shot.gain ?? 1) * gain })
  /** No two alike: a little louder or softer, a little higher or lower. */
  const varied = (spread = 0.08): Shot => ({ gain: between(0.75, 1), rate: between(1 - spread, 1 + spread), pan: between(-0.1, 0.1) })

  const build = () => {
    context = new AudioContext({ latencyHint: 'interactive' })
    sound = new Sound(context, low ? 6 : 10)
    sound.bed('wind', 'noise', [['bandpass', 420, 0.5], ['lowpass', 1200]])
    sound.bed('rain', 'noise', [['lowpass', 1500, 0.5], ['highpass', 260]])
    sound.bed('fountain', 'fountain')
    sound.bed('highway', 'highway')
    sound.bed('buggy', 'hum')
    sound.bed('cycle', 'roll')
    if (low) return
    sound.bed('leaves', 'noise', [['bandpass', 1300, 0.6], ['lowpass', 2200]])
    sound.bed('patter', 'patter')
  }

  /** Brings the sound up, or takes it down and lets the machinery rest, whichever fits right now. */
  const settle = () => {
    window.clearTimeout(sleep)
    if (!context || !sound) return
    // Nothing moves while nobody is looking, so neither does whatever they were riding.
    if (document.hidden) for (const ride of ['buggy', 'cycle']) sound.set(ride, 0)
    if (!on || quietAway()) {
      heard = false
      sound.fall()
      sleep = window.setTimeout(() => void context?.suspend(), 400)
      return
    }
    // Phones stop the sound for a call; coming back counts as a new start.
    if (context.state !== 'running') {
      heard = false
      void context.resume().catch(() => {})
    }
    if (!heard) sound.rise()
    heard = true
  }
  const wake = () => {
    if (on && context?.state !== 'running') settle()
  }
  const listening = new AbortController()
  document.addEventListener('visibilitychange', settle, { signal: listening.signal })
  for (const type of ['pointerdown', 'keydown'] as const) window.addEventListener(type, wake, { signal: listening.signal })

  const forget: (() => void)[] = []
  const hear = <K extends keyof Happenings>(type: K, handler: (detail: Happenings[K]) => void) => forget.push(bus.on(type, handler))
  hear('step', ({ surface, running, foot = 0 }) => {
    if (!footsteps()) return
    const ground = indoors.room ? 'floor' : surface === 'paved' ? 'stone' : surface
    const since = stage.time - tread.at
    // Nobody hears their own feet for long: they fade as you walk on, and come back after a rest or on new ground.
    tread.steady = since > 1.5 ? 0 : ground === tread.ground ? tread.steady + since : Math.min(tread.steady, 4)
    tread.at = stage.time
    tread.ground = ground
    const used = 1 - 0.45 * smooth(tread.steady, 3, 10)
    let shoe = foot + (Math.random() < 0.5 ? 0 : 2)
    if (shoe === tread.shoe) shoe = (shoe + 2) % 4
    tread.shoe = shoe
    play(`${ground}${shoe}` as Clip, {
      gain: between(0.78, 1), rate: (running ? 1.1 : 1) * between(0.93, 1.07), pan: (foot ? 0.08 : -0.08) + between(-0.03, 0.03), after: between(0, 0.02),
    }, STEPS[ground] * (running ? 1.1 : 1) * used)
  })
  hear('jump', () => play('jump', varied(), 0.08))
  hear('land', () => {
    tread.at = stage.time
    if (footsteps()) play('land', varied(), 0.3 * (indoors.room ? 0.5 : 1))
  })
  hear('ride', () => play('land', varied(), 0.2))
  hear('horn', ({ at, kind }) => {
    if (player.riding && at.distanceToSquared(player.position) < 9) return void play(HORNS[kind], { ...varied(0.03), family: 'own' }, 0.3)
    // The road would blow its horn all day. Let one through now and then, and fewer at night.
    if (stage.time < nextHorn || indoors.room || hush.level > 0.3) return
    if (play(HORNS[kind], { ...place(at, 12, 200), rate: between(0.96, 1.04), family: 'horn' }, 0.35)) nextHorn = stage.time + between(20, 50) * (1 + air.night)
  })
  hear('thunder', ({ delay, power }) =>
    play('thunder', { after: delay, pan: between(-0.5, 0.5), rate: between(0.8, 1.05), cut: Math.max(300, 1400 - delay * 130) }, power * 0.45))
  hear('bell', () => play('bell', {}, 0.28))
  hear('pickup', ({ found, total }) =>
    play(found >= total ? 'goal' : 'pickup', { rate: found >= total ? 1.12 : 0.9 + 0.3 * (found / Math.max(1, total)) }, 0.3))
  hear('kick', ({ at, power }) => play('kick', { ...place(at, 8, 120), rate: between(0.92, 1.08) }, 0.25 + 0.3 * Math.min(1, power)))
  hear('goal', () => play('goal', {}, 0.3))
  hear('birthday', () => play('birthday', {}, 0.34))
  hear('bat', ({ quality }) => play('bat', { rate: 0.8 + 0.25 * quality }, 0.25 + 0.15 * quality))
  hear('wicket', () => play('wicket', { rate: 0.85 }, 0.28))
  hear('crowd', ({ mood }) => play(mood === 'cheer' ? 'cheer' : 'groan', { pan: between(-0.3, 0.3), rate: between(0.92, 1.06) }, 0.35))
  hear('hit', ({ at, kind }) => play('kick', { ...place(at, 5, 60), rate: kind === 'punch' ? between(1.35, 1.6) : between(0.72, 0.84) }, 0.45))
  hear('emote', () => play('emote', varied(), 0.22))

  const crowns = landOf(stage.campus)?.crowns
  const tree = new THREE.Vector3()
  /** Counts the trees within 45 m, 0 for a handful to 1 for a grove, and leaves one of them, not right overhead, in `tree`. */
  const lookUp = () => {
    if (!crowns) return 0
    const { x, z } = camera.position
    let near = 0
    let far = 0
    for (let i = 0; i < crowns.count; i++) {
      const dx = crowns.x[i] - x
      const dz = crowns.z[i] - z
      const away = dx * dx + dz * dz
      if (away > 45 * 45) continue
      near++
      if (away > 100 && Math.random() * ++far < 1) tree.set(crowns.x[i], 3, crowns.z[i])
    }
    return far ? smooth(near, 15, 90) : 0
  }
  let leafy = 0
  const road = new THREE.Vector3()
  const under = new THREE.Vector3(1e6, 0, 0)

  /** Somebody close by is saying something. */
  const talking = () => {
    for (const { kind, at } of stage.tags) if (kind === 'person' && at.distanceToSquared(camera.position) < 256) return true
    return false
  }

  const birds = (time: number) => {
    const busy = birdsong(air.hour) * (1 - smooth(air.rain, 0.15, 0.6))
    nextBird = time + between(7, 18) / Math.max(busy, 0.15)
    if (busy < 0.1 || hush.level > 0.1 || talking()) return
    const grove = lookUp()
    const clip = pick<Clip>(air.hour < 9.5 ? ['koel', 'tweet1', 'tweet2', 'mynah1', 'mynah2', 'dove', 'dove', 'crow'] : ['mynah1', 'mynah2', 'crow', 'tweet1', 'tweet2', 'dove'])
    play(clip, { ...place(tree, 9, 70), rate: between(0.88, 1.04) }, 0.2 * between(0.5, 1) * grove)
  }

  /** One cricket, in one tree well away from roads and buildings, then a good while of nothing. */
  const crickets = (time: number) => {
    nextCricket = time + between(9, 24)
    const quiet = air.night * (1 - smooth(air.rain, 0.05, 0.3))
    if (quiet < 0.3 || hush.level > 0.05 || talking()) return
    const grove = lookUp()
    if (!grove || !stage.ground.isWild(tree.x, tree.z, 5)) return
    const { x, z } = camera.position
    play(pick(['cricket1', 'cricket2']), { ...place(tree, 9, 55), rate: between(0.86, 1.04) }, 0.07 * quiet * grove * (stage.ground.isWild(x, z, 4) ? 1 : 0.4))
  }

  /** Frogs want a wet night. One croaks a few times, then they all think about it. */
  const frogs = (time: number) => {
    const damp = air.night * Math.max(smooth(air.wet, 0.25, 0.6), smooth(air.rain, 0.02, 0.2)) * (1 - smooth(air.rain, 0.6, 0.9))
    if (croaks <= 0) {
      croaks = 2 + Math.floor(Math.random() * 3)
      croaker.gain = between(0.03, 0.12) * damp
      croaker.pan = between(-0.7, 0.7)
      croaker.pitch = between(0.7, 1)
    }
    croaks--
    nextFrog = time + (croaks ? between(0.6, 1.3) : between(9, 24))
    if (damp > 0.1 && hush.level < 0.1) play(croaker.pitch < 0.9 ? 'frog' : 'tok', { ...croaker, rate: croaker.pitch * between(0.96, 1.04), cut: 1800 })
  }

  const wildlife = (time: number) => {
    if (indoors.room) return
    if (time >= nextBird) birds(time)
    if (time >= nextCricket) crickets(time)
    if (time >= nextFrog) frogs(time)
    if (time >= nextDrip) {
      nextDrip = time + between(1, 4)
      if (air.wet > 0.25 && air.rain < 0.2) play('drip', { gain: between(0.3, 1), pan: between(-0.7, 0.7), rate: between(0.7, 1.2) }, 0.08 * air.wet)
    }
  }

  const tune = () => {
    if (!sound) return
    const { rain } = air
    const inside = !!indoors.room
    const blow = Math.min(1.4, air.wind.power)
    // The campus drops well back while a song plays, and further still behind walls.
    sound.mix(gainOf('around') * (1 - 0.85 * hush.level) * (inside ? 0.4 : 1), gainOf('effects') * (1 - 0.4 * hush.level), inside)
    if (!low && under.distanceToSquared(camera.position) > 64) {
      under.copy(camera.position)
      leafy = lookUp()
    }
    sound.set('wind', 0.045 + 0.17 * blow, 0, 320 + 260 * blow)
    sound.set('leaves', 0.13 * blow * blow * leafy)
    sound.set('rain', 0.15 * rain ** 0.8, 0, 900 + 900 * rain)
    sound.set('patter', inside ? 0 : 0.09 * rain * Math.max(0, 1.25 - rain))
    place(FOUNTAIN, 5, 75)
    sound.set('fountain', inside ? 0 : 0.3 * ear.gain, ear.pan)
    road.set(HIGHWAY.x, 2, THREE.MathUtils.clamp(camera.position.z, HIGHWAY.north, HIGHWAY.south))
    place(road, 45, 520)
    const late = 1 - 0.65 * smooth(air.hour, 22.5, 24) - 0.65 * (1 - smooth(air.hour, 4, 6))
    sound.set('highway', 0.4 * ear.gain * Math.max(0.35, late), ear.pan)
    const pace = player.enabled ? player.speed : 0
    // A ride is noticed when it sets off and then forgotten, like your own feet.
    ridden = player.riding && pace > 1 ? ridden + 0.12 : 0
    const used = 1 - 0.5 * smooth(ridden, 4, 14)
    // Your own, or the one you are sitting in the back of.
    const cart = player.riding === 'buggy' ? pace : stage.passengers?.get(0)?.speed ?? 0
    sound.set('buggy', 0.22 * Math.min(1, cart / 10) * used, 0, 0, 0.8 + cart / 40)
    sound.set('cycle', player.riding === 'cycle' ? 0.2 * Math.min(1, pace / 8) * used : 0, 0, 0, 0.8 + pace / 40)
  }

  const system: AudioSystem = {
    get on() {
      return on
    },
    setOn(next) {
      on = next
      if (on && !context) build()
      settle()
    },
    update(delta) {
      if (!sound || !on) return
      sound.bake()
      wildlife(stage.time)
      if (stage.time - tuned < 0.12) return
      tuned = stage.time
      tune()
    },
    dispose() {
      window.clearTimeout(sleep)
      listening.abort()
      for (const off of forget) off()
      void context?.close()
      sound = context = null
    },
  }
  if (wish.on) system.setOn(true)
  return system
}
