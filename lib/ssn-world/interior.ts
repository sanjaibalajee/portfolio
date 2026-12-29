import * as THREE from 'three'
import { indoors, within, BEYOND, type Room } from './interior-room'
import { createWindows } from './interior-window'
import { report } from './guard'
import type { Happenings, Player, Stage, System } from './stage'
import type { Point } from './types'

/**
 * Places you can walk into: the library, a hostel room, a common room.
 *
 * Going in is a short fade. While you are inside, the campus is neither drawn nor (once index.ts is wired) updated,
 * the walker and the camera ask the place's `Room` where they may go, and the place's own scenery is the only thing lit.
 * Leaving puts you back at the door, facing out. Being taken elsewhere (the travel list, a friend's link) leaves quietly.
 *
 * To add a place, describe it and hand it to the one host a world has:
 *
 *   const room = simpleRoom([{ x0: -182, x1: -176, z0: 175, z1: 181 }], 3)        // interior-room.ts
 *   interiorOf(stage).add({
 *     id: 'common-room', room,
 *     door: { at: [-179, 173.6], text: 'go into the common room' },                // outdoors; leave out if there is none
 *     exit: { at: [-179, 175.4], text: 'go back out' },                            // indoors
 *     arrive: { at: [-179, 176], look: [-179, 180] },
 *     depart: { at: [-179, 173], look: [-179, 160] },
 *     *build(group, tools) {
 *       group.add(walls)                 // materials: `fog: false`; windows: `new Panes()` with `tools.windows`
 *       yield                            // as often as you like: the build is spread over frames behind the fade
 *       return { update(delta) {}, roof: [ceiling] }
 *     },
 *   })
 *   interiorOf(stage).enter('common-room')       // or let the player use the door
 *
 * A place with a door is built and its shaders made while the player walks up to it, so `build` runs outdoors, a little at a
 * time: what it adds to `group` is not seen until the player is in, and anything it adds to the scene must start hidden.
 *
 * Keep the room where the building really stands: positions sent to other visitors are then true, and people inside
 * see each other. Visitors and the player's own body are drawn by the people system as usual.
 * `indoors` (interior-room.ts) tells everyone else what is going on.
 */

export { indoors, simpleRoom, within, type Box, type Room, type Solid } from './interior-room'
export { Panes, PANE } from './interior-window'

export type Spot = { at: Point; look: Point }
/** Somewhere to sit: where the hips go, which way the sitter faces, and the floor under it. */
export type IndoorSeat = { x: number; z: number; yaw: number; floor?: number }

/** What a place hands back once it is built. All of it is optional. */
export type Fittings = {
  update?: (delta: number) => void
  entered?: () => void
  left?: () => void
  dispose?: () => void
  /** Ceilings and anything else to take away when the player looks down from above. */
  roof?: THREE.Object3D[]
  /** Seats the player may not take right now. */
  taken?: (seat: number) => boolean
  /** The player sat down on, or got up from (-1), one of the seats. */
  sat?: (seat: number) => void
}

export type Tools = {
  stage: Stage
  host: Interior
  /** The material for window panes: see `Panes` in interior-window.ts. */
  windows: THREE.Material
}

export type Indoor = {
  id: string
  room: Room
  /** Where the door is outdoors, and what the prompt says. */
  door?: { at: Point; text: string; reach?: number }
  /** Where to stand indoors to be offered the way out. */
  exit?: { at: Point; text: string; reach?: number }
  arrive: Spot
  depart: Spot
  /** How bright it is by day and under its own lamps, 1 being ordinary. `always` keeps the lamps on at noon. */
  light?: { day?: number; lamps?: number; always?: number }
  seats?: IndoorSeat[]
  /** Makes the scenery inside `group`. Yield between pieces of work so the page stays alive. */
  build: (group: THREE.Group, tools: Tools) => Generator<unknown, Fittings | void>
}

export type Interior = System & {
  add: (place: Indoor) => void
  /** Go in. With `instant` you are there at once: the place is built in one go if it has to be, and the screen is dark until it can be drawn. */
  enter: (id: string, instant?: boolean, arrive?: Spot & { seat?: number }) => void
  /** Go back out to the place's door, or to `depart` when given. */
  leave: (instant?: boolean, depart?: Spot) => void
  /**
   * Out to the door at once, whatever fade is under way, because the world is about to be put away. Says which place they
   * were in or on their way into, and where in it they were, so that the next world can take them back: null if neither.
   */
  stepOut: () => { id: string; at?: Point; look?: Point; seat?: number } | null
  /** Runs when the host goes, for whatever hangs on to it but may never be started as a part of the world. */
  whenGone: (clear: () => void) => void
  /** The id of the place the player is in, once the fade has cleared. */
  readonly inside: string | null
  /** The screen is dark while a room is got ready. Anything heavy that can wait should, and nothing is being drawn. */
  readonly busy: boolean
  /** How much daylight reaches indoors and how far the lamps are on, both 0 to 1. `gain` undoes the camera's exposure. */
  readonly light: { day: number; lamps: number; gain: number }
  /** Which of the place's seats the player is on, or -1. */
  readonly seat: number
  /** Shows the real campus from a point for a few seconds, as if leaning out of a window. Moving ends it. */
  peek: (from: THREE.Vector3, to: THREE.Vector3, seconds?: number) => void
  /** Fades to black, runs `then`, and fades back after `hold` seconds. */
  blink: (then: () => void, hold?: number) => void
  /** Milliseconds the last build took: in all, in its longest single go, and piece by piece. */
  readonly built: { total: number; longest: number; steps: number[] }
}

type Held = {
  place: Indoor
  group: THREE.Group | null
  fittings: Fittings
  steps: Generator<unknown, Fittings | void> | null
  /** What the build put straight into the scene, such as the people in the room. */
  extra: THREE.Object3D[]
  /** Everything of the room's whose shaders have not been asked for, and how many answers are still to come. */
  unmade: THREE.Object3D[] | null
  waiting: number
  /** It would not build. The door says nothing from then on. */
  broken: boolean
  leftAt: number
}
/** How far apart to forget what the walker remembers of the ground, so that every tile a room touches is asked again. */
const TILE = 20
type Surroundings = {
  room: (from: THREE.Vector3, dx: number, dy: number, dz: number, wanted: number) => number
  gap: (from: THREE.Vector3, dx: number, dy: number, dz: number, wanted: number) => number
  within?: (x: number, y: number, z: number) => boolean
  surface: (x: number, z: number) => Happenings['step']['surface']
}

const FADE = 0.22
/** A dark screen that lasts longer than this says where you are going, so it does not look broken. */
const NAMED = 0.4
/** The longest the dark waits for a room's shaders, in seconds. After that you are let in regardless. */
const PATIENCE = 3
/** Milliseconds a frame for getting a room ready: while you walk up to its door, as the screen darkens, and once it is dark and nothing else is drawn. */
const WORK = { near: 2, fading: 5, dark: 30 }
/** A device that is slow to draw has few frames to spread it over, so it does this much more for each second one takes. */
const SLOWER = 60
/** How near its door you have to be for a room to be got ready, and how far away for it to be let go of again. */
const NEAR = 34
const GONE = 70
/** A phone short of memory gives a room back this long after you leave it. */
const FORGET = 40
const DAYLIGHT = new THREE.Color('#fff3df')
const LAMPLIGHT = new THREE.Color('#e9f0ff')
const smooth = THREE.MathUtils.smoothstep
const hosts = new WeakMap<Stage, Interior>()

/** The one host of indoor places a world has. Add it to the world's systems so that it is updated. */
export function interiorOf(stage: Stage): Interior {
  const known = hosts.get(stage)
  if (known) return known
  const host = createInterior(stage)
  hosts.set(stage, host)
  return host
}

function createInterior(stage: Stage): Interior {
  const { scene, player, camera } = stage
  const walker = player as Player & { surroundings?: Surroundings | null; solids?: { forget: (x: number, z: number) => void } }
  const held = new Map<string, Held>()
  const windows = createWindows(stage)
  const rig = new THREE.Group()
  const sky = new THREE.HemisphereLight('#ffffff', '#b9b2a2', 1)
  const fill = new THREE.AmbientLight('#ffffff', 1)
  rig.add(sky, fill)
  rig.name = 'indoor-lights'
  const light = { day: 1, lamps: 0, gain: 1 }
  const built = { total: 0, longest: 0, steps: [] as number[] }
  const void_ = new THREE.Color('#0b0d10')
  const tight = stage.tier === 'low' || ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4

  let now: Held | null = null
  /** How dark the fade is and where it is going: 1 is black. `atBlack` runs once it gets there; false means not yet. */
  let shade = 0
  let towards = 0
  let atBlack: (() => boolean | void) | null = null
  let hold = 0
  let seat = -1
  let outside: Surroundings | null | undefined
  let backdrop: THREE.Scene['background'] = null
  const shown = new Map<THREE.Object3D, boolean>()
  const view = { until: 0, from: new THREE.Vector3(), to: new THREE.Vector3() }

  /** Stands for the scene as it is indoors, so that a room's shaders can be made while the campus is still being drawn. */
  const lamps = new THREE.Scene()

  const veil = document.createElement('div')
  veil.style.cssText = 'position:absolute;inset:0;background:#07090b;opacity:0;pointer-events:none;z-index:5;display:flex;align-items:center;justify-content:center;color:#b9b4a8;font:14px/1.4 ui-monospace,monospace;letter-spacing:.04em'
  veil.setAttribute('aria-hidden', 'true')
  stage.renderer.domElement.parentElement?.appendChild(veil)

  const march = new THREE.Vector3()
  const reach = (room: Room): Surroundings['room'] => (from, dx, dy, dz, wanted) => {
    for (let far = 0.12; far < wanted; far += 0.12) {
      march.set(from.x + dx * far, from.y + dy * far, from.z + dz * far)
      if (room.filled(march.x, march.y, march.z)) return Math.max(0, far - 0.2)
    }
    return wanted
  }

  /** The walker remembers where it could not go. A room changes that, on the way in, on the way out and between floors. */
  const forgetGround = ({ bounds }: Room) => {
    for (let x = bounds.x0 - BEYOND; x < bounds.x1 + BEYOND + TILE; x += TILE) for (let z = bounds.z0 - BEYOND; z < bounds.z1 + BEYOND + TILE; z += TILE) walker.solids?.forget(x, z)
  }
  let indoor: Surroundings | null = null
  /** The fade is on its way out of a place. */
  let leaving = false
  const goodbyes: (() => void)[] = []
  /** The screen is kept dark over this room, which you are already in, until it can be drawn without a stop. */
  let covered: { entry: Held; /** By the clock on the wall, and by the world's own. */ since: number; at: number; drawn: boolean } | null = null
  /** The room that is being got ready while the screen darkens. */
  let coming: Held | null = null
  /** Seconds the screen has been fully dark, and what it says once that has gone on a while. */
  let dark = 0
  let naming = ''

  /**
   * Indoor light is a different set of lamps, so everything in a room needs its own shaders, and so do the people who
   * may be in it. Asks for the next ones and sends their pictures to the graphics card. True once all are ready.
   */
  const prepare = (entry: Held, allowed: number) => {
    const { renderer } = stage
    entry.unmade ??= [...entry.group!.children, ...entry.extra, ...scene.children.filter(object => object.name.startsWith('people-') && !entry.extra.includes(object))].filter(object => !(object instanceof THREE.Light))
    if (!entry.unmade.length) return !entry.waiting
    const from = performance.now()
    // A shader is made for so many lamps of each kind, so a room's own count too.
    lamps.clear()
    lamps.add(sky.clone(), fill.clone(), ...entry.group!.children.filter(object => object instanceof THREE.Light).map(object => object.clone()))
    lamps.fog = scene.fog
    lamps.environment = scene.environment
    while (entry.unmade.length && performance.now() - from < allowed) {
      const object = entry.unmade.shift()!
      const done = () => void entry.waiting--
      entry.waiting++
      try {
        renderer.compileAsync(object, camera, lamps).then(done, done)
      } catch (error) {
        done()
        console.warn(error)
      }
      object.traverse(part => {
        if (!(part instanceof THREE.Mesh || part instanceof THREE.Points)) return
        for (const material of [part.material].flat() as THREE.Material[]) {
          const held = material instanceof THREE.ShaderMaterial ? Object.values(material.uniforms).map(({ value }) => value as unknown) : [(material as THREE.MeshBasicMaterial).map]
          for (const map of held) if (map instanceof THREE.Texture && map.image) renderer.initTexture(map)
        }
      })
    }
    return !entry.unmade.length && !entry.waiting
  }

  /**
   * True once the room can be drawn without a stop, or time is up. Its first picture is drawn while the screen is still
   * dark: that is when the graphics card takes the room in. Until then nothing is drawn at all, so the work goes quicker.
   */
  const uncovered = () => {
    if (!covered) return true
    const { entry, since, at, drawn } = covered
    if (drawn) {
      covered = null
      return true
    }
    const waited = (performance.now() - since) / 1000
    // A tool that runs the world on faster than the clock never lets the shaders answer, so it isn't made to wait.
    const hurried = stage.time - at > waited + 0.3
    const ready = prepare(entry, WORK.dark)
    covered.drawn = scene.visible = ready || hurried || waited > PATIENCE
    return false
  }

  const keeps = (object: THREE.Object3D) => object === rig || object === now?.group || now?.extra.includes(object) || object.name.startsWith('people-')
  const hide = () => {
    for (const object of scene.children) {
      if (keeps(object) || !object.visible) continue
      if (!shown.has(object)) shown.set(object, true)
      object.visible = false
    }
  }
  const show = () => {
    for (const object of shown.keys()) object.visible = true
    shown.clear()
  }

  const finish = (entry: Held, fittings: Fittings | void) => {
    entry.fittings = fittings ?? {}
    entry.steps = null
  }
  /** Carries the build on for `allowed` milliseconds. True once there is nothing left to do. */
  const work = (entry: Held, allowed: number) => {
    if (!entry.group) {
      entry.group = new THREE.Group()
      entry.group.name = `indoor-${entry.place.id}`
      entry.steps = entry.place.build(entry.group, { stage, host, windows: windows.material })
      built.total = built.longest = 0
      built.steps.length = 0
    }
    if (!entry.steps) return true
    const from = performance.now()
    const before = scene.children.length
    for (;;) {
      const began = performance.now()
      let step: IteratorResult<unknown, Fittings | void>
      try {
        step = entry.steps.next()
      } catch (error) {
        report(`building ${entry.place.id}`, error)
        entry.extra.push(...scene.children.slice(before))
        forget(entry)
        return entry.broken = true
      }
      built.steps.push(Math.round(performance.now() - began))
      if (step.done) {
        finish(entry, step.value)
        break
      }
      if (performance.now() - from > allowed) break
    }
    entry.extra.push(...scene.children.slice(before))
    const took = performance.now() - from
    built.total += took
    built.longest = Math.max(built.longest, took)
    return !entry.steps
  }

  const forget = (entry: Held) => {
    entry.fittings.dispose?.()
    scene.remove(...entry.extra)
    entry.group?.traverse(object => {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) return
      object.geometry.dispose()
      for (const material of [object.material].flat() as THREE.Material[]) {
        if (material === windows.material) continue
        for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose()
        material.dispose()
      }
      if (object instanceof THREE.InstancedMesh) object.dispose()
    })
    entry.group = entry.steps = entry.unmade = null
    entry.extra = []
    entry.fittings = {}
  }

  const settle = (entry: Held, arrive: Spot & { seat?: number }) => {
    now = entry
    indoors.room = entry.place.room
    indoors.hidden = true
    indoors.id = entry.place.id
    scene.add(rig, entry.group!)
    backdrop = scene.background
    scene.background = void_
    hide()
    forgetGround(entry.place.room)
    outside = walker.surroundings
    const { filled } = entry.place.room
    indoor = { room: reach(entry.place.room), gap: (_from, _dx, _dy, _dz, wanted) => wanted, within: filled, surface: () => 'paved' }
    walker.surroundings = indoor
    seat = -1
    stage.place(arrive.at, arrive.look)
    entry.fittings.entered?.()
    if (arrive.seat !== undefined && !entry.fittings.taken?.(arrive.seat)) sit(arrive.seat)
  }

  /**
   * Puts the campus back. With a spot, the player is stood there; without, they are left wherever they have been taken.
   * `indoors.id` is cleared last: until they are standing outside, nobody else may be told where they are.
   */
  const restore = (depart: Spot | null) => {
    const entry = now
    if (!entry) return
    now = null
    leaving = false
    if (covered?.entry === entry) covered = null
    scene.visible = true
    view.until = 0
    indoors.room = null
    indoors.hidden = false
    scene.remove(rig, entry.group!)
    scene.background = backdrop
    show()
    walker.surroundings = outside ?? null
    forgetGround(entry.place.room)
    if (seat >= 0) player.seated = false
    seat = -1
    entry.leftAt = stage.time
    if (depart) stage.place(depart.at, depart.look)
    indoors.id = null
    try {
      entry.fittings.left?.()
    } catch (error) {
      report(`leaving ${entry.place.id}`, error)
    }
  }

  const fadeTo = (then: () => boolean | void, wait = 0) => {
    towards = 1
    atBlack = then
    hold = wait
  }

  const lit = (delta: number) => {
    const { air } = stage
    const wanted = now?.place.light ?? {}
    light.gain = 1 / Math.max(0.3, stage.renderer.toneMappingExposure || 1)
    light.day = (1 - air.night) * (1 - 0.4 * air.cloud) * (1 - 0.25 * air.rain)
    const lamps = Math.max(wanted.always ?? 0.35, 1 - smooth(light.day, 0.3, 0.7))
    light.lamps += (lamps - light.lamps) * Math.min(1, delta * 3)
    const [day, lamp] = [(wanted.day ?? 1) * light.day, (wanted.lamps ?? 1) * light.lamps]
    const flash = air.flash * (stage.still ? 0.08 : 0.25) * (1 - light.day)
    sky.color.copy(LAMPLIGHT).lerp(DAYLIGHT, day / (day + lamp + 1e-3))
    sky.intensity = light.gain * (1.15 * day + 0.95 * lamp + flash)
    fill.color.copy(sky.color)
    fill.intensity = light.gain * (0.5 * day + 0.42 * lamp + flash)
    windows.update(light.gain)
  }

  const offers = new Map<string, { text: string; distance: number; run: () => void }>()
  const offer = (key: string, text: string, distance: number, run: () => void) => {
    const made = offers.get(key) ?? { text, distance, run }
    offers.set(key, made)
    made.text = text
    made.distance = distance
    made.run = run
    stage.offer(made)
  }

  const sit = (index: number) => {
    const chair = now?.place.seats?.[index]
    if (!chair) return
    player.position.set(chair.x, chair.floor ?? now!.place.room.heightAt(chair.x, chair.z), chair.z)
    player.yaw = chair.yaw
    player.seated = true
    seat = index
    now!.fittings.sat?.(index)
  }

  const indoorsNow = (entry: Held, delta: number) => {
    const { place, fittings } = entry
    const { x, z } = player.position
    // Taken away by the travel list or a friend's link: let go without a word.
    if (!within(place.room.bounds, x, z, BEYOND - 1)) return restore(null)
    if (!player.enabled && !within(place.room.bounds, camera.position.x, camera.position.z, 40)) return restore(null)
    if (place.room.track?.(x, z)) forgetGround(place.room)
    // Another part may hand the walker its outdoor camera after we came in: keep it for the way out.
    if (walker.surroundings !== indoor) {
      outside = walker.surroundings
      walker.surroundings = indoor
    }
    lit(delta)
    const peeking = stage.time < view.until && player.speed < 0.3 && !player.lift
    indoors.hidden = !peeking
    if (peeking) {
      show()
      rig.visible = entry.group!.visible = false
      camera.position.copy(view.from)
      camera.lookAt(view.to)
    } else {
      view.until = 0
      rig.visible = true
      entry.group!.visible = true
      hide()
    }
    for (const object of fittings.roof ?? []) object.visible = player.view !== 'above'
    if (seat >= 0 && !player.seated) {
      seat = -1
      fittings.sat?.(-1)
    }
    fittings.update?.(delta)
    if (!player.enabled || towards || peeking) return
    if (place.exit) {
      const away = Math.hypot(place.exit.at[0] - x, place.exit.at[1] - z)
      if (away < (place.exit.reach ?? 1.6)) offer('exit', place.exit.text, away, () => host.leave())
    }
    if (seat >= 0 || !place.seats) return
    let best = -1
    let nearest = 1.15
    const floor = player.position.y
    place.seats.forEach((chair, i) => {
      const away = Math.hypot(chair.x - x, chair.z - z)
      if (away < nearest && Math.abs((chair.floor ?? 0) - floor) < 1 && !fittings.taken?.(i)) [best, nearest] = [i, away]
    })
    // A seat by a window should win over the window.
    if (best >= 0) offer('sit', 'sit down', nearest * 0.5, () => sit(best))
  }

  const outdoorsNow = (delta: number) => {
    if (!player.enabled || towards) return
    const { x, z } = player.position
    for (const entry of held.values()) {
      if (entry.broken) continue
      const { door, id } = entry.place
      const away = door ? Math.hypot(door.at[0] - x, door.at[1] - z) : Infinity
      if (door && !player.riding && away < (door.reach ?? 2.4)) offer(id, door.text, away, () => host.enter(id))
      if (away < NEAR) {
        entry.leftAt = stage.time
        const allowed = WORK.near + delta * SLOWER
        if (work(entry, allowed) && !entry.broken) prepare(entry, allowed)
      } else if (tight && away > GONE && entry.group && !entry.steps && stage.time - entry.leftAt > FORGET) forget(entry)
    }
  }

  /** Still where the room is, and not taken off somewhere since. */
  const isStillIn = ({ place }: Held) => within(place.room.bounds, player.position.x, player.position.z, BEYOND - 1)
  /** Drops whatever fade is under way, with the screen clear. */
  const lift = () => {
    towards = shade = 0
    atBlack = coming = covered = null
    leaving = false
    scene.visible = true
    veil.style.opacity = '0'
  }

  const host: Interior = {
    add(place) {
      if (!held.has(place.id)) held.set(place.id, { place, group: null, fittings: {}, steps: null, extra: [], unmade: null, waiting: 0, broken: false, leftAt: 0 })
    },
    enter(id, instant = false, arrive) {
      const entry = held.get(id)
      if (!entry || entry.broken || towards || now === entry) return
      const go = () => {
        if (now) restore(null)
        settle(entry, arrive ?? entry.place.arrive)
        covered = { entry, since: performance.now(), at: stage.time, drawn: false }
        scene.visible = false
      }
      naming = id.replace(/-/g, ' ')
      if (instant) {
        if (work(entry, Infinity) && !entry.broken) go()
        return
      }
      coming = entry
      // A build that is not finished keeps the screen dark and is asked again next frame; so do shaders that are not ready.
      fadeTo(() => {
        if (now === entry) return uncovered()
        scene.visible = false
        indoors.hidden = true
        if (!work(entry, WORK.dark)) return false
        coming = null
        if (entry.broken) {
          indoors.hidden = !!now
          return scene.visible = true
        }
        go()
        return false
      })
    },
    leave(instant = false, depart) {
      const entry = now
      if (!entry || towards) return
      const go = () => restore(depart ?? entry.place.depart)
      if (instant) return go()
      leaving = true
      fadeTo(go)
    },
    stepOut() {
      const [entry, onTheWay] = [now, coming]
      const { position: { x, z }, yaw } = player
      const was = entry && !leaving && isStillIn(entry) ? { id: entry.place.id, at: [x, z] as Point, look: [x - Math.sin(yaw), z - Math.cos(yaw)] as Point, seat: seat < 0 ? undefined : seat } : null
      lift()
      if (entry) restore(isStillIn(entry) ? entry.place.depart : null)
      else if (onTheWay) indoors.hidden = false
      return onTheWay ? { id: onTheWay.place.id } : was
    },
    whenGone(clear) {
      goodbyes.push(clear)
    },
    get inside() {
      return now && !towards ? now.place.id : null
    },
    get busy() {
      return !scene.visible
    },
    light,
    get seat() {
      return seat
    },
    peek(from, to, seconds = 4) {
      view.from.copy(from)
      view.to.copy(to)
      view.until = stage.time + seconds
    },
    blink: fadeTo,
    built,
    update(delta) {
      dark = shade === 1 && (towards || covered) ? dark + delta : 0
      const words = dark > NAMED ? naming : ''
      if (veil.textContent !== words) veil.textContent = words
      if (!towards && !covered) naming = ''
      if (towards) {
        shade = Math.min(1, shade + delta / FADE)
        if (shade < 1 && coming && !coming.broken && work(coming, WORK.fading) && !coming.broken) prepare(coming, WORK.fading)
        if (shade === 1 && atBlack?.() !== false) {
          atBlack = null
          if ((hold -= delta) <= 0) towards = 0
        }
      } else if (covered && !uncovered()) shade = 1
      else if (shade) shade = Math.max(0, shade - delta / FADE)
      veil.style.opacity = String(shade)
      if (now) indoorsNow(now, delta)
      else outdoorsNow(delta)
    },
    dispose() {
      const [entry, onTheWay] = [now, coming]
      lift()
      // This is also how a fault in here ends. Whoever is inside must be stood outside, or their place in the room is told to everybody.
      if (entry) restore(isStillIn(entry) ? entry.place.depart : null)
      else if (onTheWay) indoors.hidden = false
      for (const clear of goodbyes.splice(0)) clear()
      for (const entry of held.values()) forget(entry)
      windows.material.dispose()
      veil.remove()
      hosts.delete(stage)
    },
  }
  return host
}
