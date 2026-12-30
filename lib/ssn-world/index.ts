import * as THREE from 'three'
import { createAir } from './air'
import { createChores, inSteps, type InSteps } from './bit-by-bit'
import { namedHalls, raiseBuildings } from './buildings'
import { orNothing, unlessCalledOff } from './called-off'
import { careful, type Clearing } from './clearing'
import { directory } from './directory'
import { Ground } from './ground'
import { begin, guard, guardBus, report } from './guard'
import { furnishing, laying, pathsToDoors, planting } from './grounds'
import { indoors, interiorOf } from './interior'
import { Kit } from './kit'
import { clockTower, fountainGarden, freshMatter, heightAt, mainGate, openAirStage } from './landmarks'
import { createLate, LATE, type Fetched, type Late, type Part } from './late'
import { shared } from './materials'
import { placeMusic } from './music-place'
import { createPacer } from './pacer'
import { shadowsOff } from './shadows-off'
import { skylight } from './sky'
import { placeFun } from './fun-place'
import type { Social } from '../ssn-live/social'
import type { People } from './people'
import { GATE, PLACES, TOWER } from './places'
import { placeShops } from './shops-place'
import { createBus, VIEWS, type Air, type Player, type Prompt, type Stage, type System, type Tag, type Tier, type View } from './stage'
import type { Traffic } from './traffic'
import { Forest } from './trees'
import type { Campus, Place, Point } from './types'
import { Walker } from './walker'

export type { Campus }
export type { Air, Tier } from './stage'

export type Label = { text: string; kind: 'place' | 'person' | 'goal'; x: number; y: number; near: number }
export type Frame = {
  position: Point
  heading: number
  labels: Label[]
  mode: 'orbit' | 'fly' | 'walk' | 'held'
  prompt: string | null
}

export type WorldOptions = {
  tier: Tier
  still: boolean
  /** Base address of the live server, or empty to play alone. */
  live: string
  onFrame: (frame: Frame) => void
  /** Told when the graphics card drops the page (true) and when it takes it back (false). */
  onContext?: (lost: boolean) => void
  /** Told when the device could not keep up and the world has eased itself; the tier named is remembered for next time. */
  onTier?: (tier: Tier) => void
  /** Call it off and `loadWorld` puts away whatever it has built so far, then rejects. Once it has resolved, the world is yours to dispose of. */
  signal?: AbortSignal
}

const REMEMBERED = 'ssn-tier'
const TIERS: Tier[] = ['low', 'mid', 'high']

/** The tier to build for: what this device settled on last time, or else a guess from what it says about itself. */
export function pickTier(): Tier {
  try {
    const stored = localStorage.getItem(REMEMBERED) as Tier | null
    if (stored && TIERS.includes(stored)) return stored
  } catch {
    // Private windows may refuse storage; guess instead.
  }
  const device = navigator as Navigator & { deviceMemory?: number }
  const cores = device.hardwareConcurrency ?? 4
  const memory = device.deviceMemory ?? 8
  const phone = /Android|iPhone|iPad|Mobile/i.test(device.userAgent)
  if (memory <= 4 || cores <= 4) return 'low'
  return phone || cores <= 8 ? 'mid' : 'high'
}

function remember(tier: Tier) {
  try {
    localStorage.setItem(REMEMBERED, tier)
  } catch {
    // Nothing to do: it will be worked out again next time.
  }
}

export type World = ReturnType<typeof construct> extends Generator<string, infer Made> ? Made : never

/** How far along the build is, 0 to 1, and a word or two on what it is doing. */
export type Progress = (done: number, doing: string) => void

const STEPS = ['laying roads', 'raising buildings', 'landmarks', 'drawing the map', 'planting trees', 'growing trees', 'waking the campus']
const SLICE = 9
/** Milliseconds a frame for a part that is starting while you walk about. */
const STARTING = 6

const breathe = () => new Promise<void>(resolve => {
  const { port1, port2 } = new MessageChannel()
  port1.onmessage = () => {
    port1.close()
    resolve()
  }
  port2.postMessage(0)
})

/** What a phone is never shown, so it is not made to fetch it: the blades of grass, and the finishing of the picture. */
const fetchFiner = async () => {
  const [{ growGrass }, { createPost }] = await Promise.all([import('./grass'), import('./post')])
  return { growGrass, createPost }
}
type Finer = Awaited<ReturnType<typeof fetchFiner>>
/** How long the build stands still for them, in milliseconds. A slow phone line gets a plainer picture, not a longer wait. */
const FINER = 8000

/** The parts that carry on while you are inside a room; the campus outside stands still and is not drawn. */
const INDOORS = new Set(['live', 'weather', 'people', 'audio', 'music', 'interior', 'library', 'dressing', 'company', 'common', 'games', 'festival', 'blows', 'backseat', 'birthday'])

/** Milliseconds between pictures while resting. Over a second, or the page takes it for a slow device (`judgePace` in app/ssn/safety.ts). */
const REST = 1100

/**
 * Builds the same world a few milliseconds at a time, so the page stays alive, then gets every shader and mesh ready.
 * If it is called off, or anything goes wrong (`onProgress` throwing included), nothing it made is left behind.
 */
export async function loadWorld(canvas: HTMLCanvasElement, campus: Campus, options: WorldOptions, onProgress?: Progress): Promise<World> {
  const { signal } = options
  signal?.throwIfAborted()
  /** Comes down while the rest is being built. The world is whole without it. */
  const finer = options.tier === 'low' ? null : fetchFiner().catch((error): null => {
    report('fetching the finer things', error)
    return null
  })
  let extras: Finer | null = null
  const steps = careful(clearing => construct(canvas, campus, options, clearing, () => extras))
  const share = 0.8
  let longest = 0
  let world: World | null = null
  let asked = false
  /** Every wait goes through here, so that calling the build off ends it there and then and not when the wait would have. */
  const pause: Pause = coming => unlessCalledOff(signal, coming)
  const tell = (done: number, doing: string) => {
    onProgress?.(done, doing)
    signal?.throwIfAborted()
  }
  try {
    while (!world) {
      const from = performance.now()
      let step = steps.next()
      while (!step.done && performance.now() - from < SLICE) step = steps.next()
      longest = Math.max(longest, performance.now() - from)
      if (step.done) world = step.value
      else {
        tell(((STEPS.indexOf(step.value) + 0.5) / STEPS.length) * share, step.value)
        // The first of them is wanted right after this step.
        if (step.value === STEPS[5] && finer && !asked) {
          asked = true
          extras = await pause(orNothing(FINER, finer))
        }
        await pause(breathe())
      }
    }
    world.built.longest = longest
    await warm(world, done => tell(share + (1 - share) * done, 'warming up'), pause)
    tell(1, 'ready')
    return world
  } catch (error) {
    // One of the two has it: a build that is under way, or a world that is whole.
    steps.return(undefined as never)
    world?.dispose()
    throw error
  }
}

type Pause = <T>(coming: Promise<T>) => Promise<T>

/**
 * Compiles every shader and sends every mesh to the graphics card, a few at a time,
 * so that nothing stalls the first time you turn to face it.
 */
async function warm(world: World, onProgress: (done: number) => void, pause: Pause) {
  const { renderer, scene, camera } = world.stage
  const lights: THREE.Object3D[] = []
  const drawn: { object: THREE.Object3D; culled: boolean; visible: boolean }[] = []
  scene.traverse(object => {
    if (object instanceof THREE.Light) lights.push(object)
    else if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Line) {
      drawn.push({ object, culled: object.frustumCulled, visible: object.visible })
    }
  })
  // One thing in the scene at a time: asking for all of the shaders at once holds the page up.
  const compiling: Promise<unknown>[] = []
  let until = performance.now() + SLICE
  for (const object of [...scene.children]) {
    if (performance.now() > until) {
      onProgress(0)
      await pause(breathe())
      until = performance.now() + SLICE
    }
    compiling.push(renderer.compileAsync(object, camera, scene))
  }
  for (const each of await pause(Promise.allSettled(compiling))) if (each.status === 'rejected') console.warn(each.reason)
  const layers = camera.layers.mask
  const LAYER = 31
  for (const light of lights) light.layers.enable(LAYER)
  camera.layers.set(LAYER)
  renderer.setScissorTest(true)
  renderer.setScissor(0, 0, 1, 1)
  const batch = 8
  for (let i = 0; i < drawn.length; i += batch) {
    const group = drawn.slice(i, i + batch)
    for (const { object } of group) {
      object.layers.enable(LAYER)
      object.frustumCulled = false
      object.visible = true
    }
    world.redrawShadows()
    world.present()
    for (const { object, culled, visible } of group) {
      object.layers.disable(LAYER)
      object.frustumCulled = culled
      object.visible = visible
    }
    onProgress((i + batch) / drawn.length)
    await pause(breathe())
  }
  for (const light of lights) light.layers.disable(LAYER)
  camera.layers.mask = layers
  renderer.setScissorTest(false)
  world.redrawShadows()
}

/** One part of the campus failing to build must not cost the rest. */
function attempt<T>(what: string, build: () => T): T | undefined {
  try {
    return build()
  } catch (error) {
    report(what, error)
    return undefined
  }
}

/** The same for a part that is built a little at a time: each pause is passed on as `step`. */
function* spread<T>(what: string, step: string, build: () => Generator<undefined, T>): Generator<string, T | undefined> {
  try {
    const work = build()
    for (let next = work.next(); ; next = work.next()) {
      if (next.done) return next.value
      yield step
    }
  } catch (error) {
    report(what, error)
    return undefined
  }
}

const FIRST = new Set(['water', 'lawn', 'parking', 'cricket', 'athletics', 'soccer', 'tennis', 'basketball'])

/** These hold whatever the world that is up now has put in them, so they are never the scene's own to give back. */
const LENT = new Set<unknown>([...Object.values(shared), ...Object.values(skylight)])

/** Gives back everything in the scene that the graphics card is holding, and nothing that another world could be using. */
function strip(scene: THREE.Scene) {
  const textures = new Set<THREE.Texture>()
  const keep = (value: unknown) => {
    if (value instanceof THREE.Texture) textures.add(value)
  }
  scene.traverse(object => {
    if (object instanceof THREE.DirectionalLight || object instanceof THREE.SpotLight || object instanceof THREE.PointLight) object.shadow.dispose()
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Line || object instanceof THREE.Sprite)) return
    object.geometry.dispose()
    for (const material of [object.material].flat() as THREE.Material[]) {
      Object.values(material).forEach(keep)
      if (material instanceof THREE.ShaderMaterial) for (const uniform of Object.values(material.uniforms)) if (!LENT.has(uniform)) keep(uniform.value)
      material.dispose()
    }
    object.customDepthMaterial?.dispose()
    object.customDistanceMaterial?.dispose()
    if (object instanceof THREE.InstancedMesh) object.dispose()
  })
  keep(scene.background)
  keep(scene.environment)
  for (const texture of textures) texture.dispose()
  scene.clear()
}

/** Puts the world together, a step at a time. Each step says what is being done. */
function* construct(canvas: HTMLCanvasElement, campus: Campus, { tier, still, live: endpoint, onFrame, onContext, onTier }: WorldOptions, clearing: Clearing, finer: () => Finer | null) {
  const started = performance.now()
  const light = tier === 'low'
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !light, powerPreference: 'high-performance' })
  clearing.add('the renderer', () => {
    renderer.renderLists.dispose()
    renderer.dispose()
  })
  // Asking the driver about every shader stops the page while it answers. Mistakes in them are for finding in development.
  renderer.debug.checkShaderErrors = process.env.NODE_ENV !== 'production'
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  const pacer = createPacer(Math.min(window.devicePixelRatio, light ? 1.25 : 1.75), light ? 0.6 : 0.75, light ? 36 : 24)

  const scene = new THREE.Scene()
  clearing.add('the scene', () => strip(scene))
  // Whatever is put in the scene is marked with the part that put it there, so its cost can be counted later.
  let maker = 'ground'
  const add = scene.add.bind(scene)
  const remove = scene.remove.bind(scene)
  /** Where a part that is just starting puts its things: in the scene but not drawn, until their shaders are ready. */
  let wings: THREE.Group | null = null
  /**
   * The number of lights is written into every shader, so one more would have them all made again, which freezes a phone
   * for seconds. The lamps of the late parts have their places kept by dark ones, and each new lamp takes one.
   */
  const understudies: THREE.Light[] = []
  scene.add = (...objects: THREE.Object3D[]) => {
    for (const object of objects) object.userData.maker ??= maker
    if (!wings) return add(...objects)
    for (const object of objects) {
      if (object instanceof THREE.PointLight) {
        const spare = understudies.pop()
        if (spare) remove(spare)
        add(object)
      } else wings.add(object)
    }
    return scene
  }
  scene.remove = (...objects: THREE.Object3D[]) => {
    for (const object of objects) {
      if (object.parent?.name === 'wings') object.removeFromParent()
      else remove(object)
    }
    return scene
  }
  /** How long each part took to start, in milliseconds. */
  const starts: Record<string, number> = {}
  /** Marks what is made for the part it is made for, and keeps the time. One made in steps is marked again at each. */
  const by = <T>(name: string, create: () => T) => () => {
    const during = <R>(run: () => R) => {
      maker = name
      const from = performance.now()
      try {
        return run()
      } finally {
        starts[name] = Math.round((starts[name] ?? 0) + performance.now() - from)
      }
    }
    const made = during(create)
    if (!inSteps(made)) return made
    return (function* () {
      for (;;) {
        const step = during(() => made.next())
        if (step.done) return step.value
        yield
      }
    })() as T
  }
  const camera = new THREE.PerspectiveCamera(62, 1, 0.15, 5000)
  shared.nearTrees.value = light ? 42 : 72
  shared.farTrees.value = light ? 190 : 300
  shared.detail.value = light ? 100 : tier === 'mid' ? 140 : 230

  freshMatter()
  let ground = new Ground()
  clearing.add('the ground', () => ground.dispose())
  const forest = new Forest()
  let kit = new Kit({ detail: tier })
  kit.owner = 'ground'
  /** Milliseconds each part of the build took, for anyone tuning it. */
  const steps: Record<string, number> = {}
  let since = performance.now()
  const lap = (name: string) => {
    const now = performance.now()
    steps[name] = Math.round((steps[name] ?? 0) + now - since)
    since = now
  }
  /** What should be hidden this frame because the camera is too far from it. */
  const cull: { name: string; hide: (camera: THREE.Vector3) => void; worst: number }[] = []
  yield STEPS[0]
  const lay = (map: Campus) => function* (): Generator<undefined, true> {
    yield* laying(map, ground, kit)
    return true
  }
  if (!(yield* spread('laying the ground', STEPS[0], lay(campus)))) {
    // Start again with only what the first map had, rather than leave the campus without roads.
    ground.dispose()
    ground = new Ground()
    kit = new Kit({ detail: tier })
    kit.owner = 'ground'
    yield* spread('laying the old ground', STEPS[0], lay({ ...campus, areas: campus.areas.filter(area => FIRST.has(area.kind)) }))
  }
  lap('ground')
  yield STEPS[1]
  maker = 'buildings'
  const raising = raiseBuildings(campus, ground, scene, light)
  let raised = raising.next()
  while (!raised.done) {
    yield STEPS[1]
    raised = raising.next()
  }
  const { doors } = raised.value
  cull.push({ name: 'buildings', hide: raised.value.cull, worst: 0 })
  lap('buildings')
  yield STEPS[2]
  maker = 'landmarks'
  yield* spread('clockTower', STEPS[2], () => clockTower(ground, forest, scene, light))
  yield STEPS[2]
  lap('clockTower')
  yield* spread('fountainGarden', STEPS[2], () => fountainGarden(ground, forest, scene, light))
  yield STEPS[2]
  lap('fountainGarden')
  yield* spread('mainGate', STEPS[2], () => mainGate(ground, forest, scene, light))
  yield STEPS[2]
  lap('mainGate')
  attempt('openAirStage', () => openAirStage(ground, scene, light))
  lap('openAirStage')
  yield STEPS[2]
  attempt('pathsToDoors', () => pathsToDoors(campus, ground, doors))
  lap('pathsToDoors')
  // The shops put themselves on the map here, before it is read back, so trees and grass keep off them.
  kit.owner = 'shops'
  attempt('placing the shops', () => placeShops(ground, forest, kit))
  yield STEPS[2]
  lap('placing the shops')
  kit.owner = 'games'
  attempt('placing the games', () => placeFun(ground, forest, kit))
  lap('placing the games')
  attempt('placing the music', () => placeMusic(ground))
  lap('placing the music')
  lap('landmarks')
  yield STEPS[3]
  const mapping = ground.settle()
  while (!mapping.next().done) yield STEPS[3]
  lap('map')
  maker = 'road furniture'
  kit.owner = 'road furniture'
  const lamps = (yield* spread('street furniture', STEPS[4], () => furnishing(campus, ground, kit, scene))) ?? (() => {})
  yield STEPS[4]
  lap('furniture')
  yield* spread('planting', STEPS[4], () => planting(campus, ground, forest, light))
  lap('planting')
  yield STEPS[5]
  maker = 'trees'
  const thin = yield* spread('growing trees', STEPS[5], () => forest.build(scene, light))
  if (thin) cull.push({ name: 'trees', hide: thin, worst: 0 })
  lap('trees')
  yield STEPS[5]
  maker = 'ground'
  yield* spread('showing the ground', STEPS[5], () => ground.build(scene))
  // The kit holds whatever was made from its boxes and posts: street furniture, parked vehicles, the shops' stalls.
  maker = 'kit'
  const clear = yield* spread('furniture', STEPS[5], () => kit.building(scene))
  if (clear) cull.push({ name: 'kit', hide: clear, worst: 0 })
  maker = 'grass'
  lap('merging')
  yield STEPS[5]
  const followGrass = finer()?.growGrass(ground, scene, 34000)
  lap('grass')
  yield STEPS[6]

  const blockedOutside = (x: number, z: number, width = 0.38) =>
    x < -990 || x > 950 || z < -440 || z > 560 ||
    ground.isSolid(x + width, z) || ground.isSolid(x - width, z) || ground.isSolid(x, z + width) || ground.isSolid(x, z - width) || forest.hits(x, z, width * 0.8)
  const blocked = (x: number, z: number, width = 0.38) => (indoors.room ? indoors.room.blocked(x, z, width) : blockedOutside(x, z, width))

  const bus = guardBus(createBus())
  const floorAt = (x: number, z: number) => (indoors.room ? indoors.room.heightAt(x, z) : heightAt(x, z))
  const walker = new Walker(canvas, { blocked, heightAt: floorAt }, bus)
  clearing.add('walking', () => walker.dispose())
  const player = walker as unknown as Player
  player.pace ??= 1
  player.seated ??= false
  const air: Air = {
    hour: 12, night: 0, rain: 0, wet: 0, cloud: 0.4, mist: 0, flash: 0,
    wind: { x: 0.9, z: 0.4, power: 0.3 }, light: new THREE.Vector3(0.48, 0.74, 0.46).normalize(),
  }
  let prompt: Prompt | null = null
  /** Where the offers of the part being updated are kept, so a part that skips frames can make them again. */
  let offered: Prompt[] | null = null
  /** A game has the button to itself: what the rest of campus offers waits. */
  let taken = false
  const stage: Stage = {
    scene, camera, renderer, campus, tier, still, air, player, bus,
    time: 0, now: Date.now, remotes: new Map(), tags: [],
    offer(next) {
      offered?.push(next)
      if (taken && next.distance >= 0) return
      if (!prompt || next.distance < prompt.distance) prompt = next
    },
    ground: { blocked, blockedOutside, heightAt: floorAt, isSolid: ground.isSolid, isWild: (x, z, margin) => ground.isWild(x, z, margin) },
    place(at, look) {
      walker.stand(at, look)
    },
  }

  const focus = new THREE.Vector3()
  // Each part is fenced off: one that throws is switched off and the rest carry on.
  const weather = guard('weather', by('weather', () => createAir(stage, focus)))
  clearing.add('weather', () => weather.dispose?.())
  yield STEPS[6]
  const interior = guard('interior', by('interior', () => interiorOf(stage)))
  clearing.add('interior', () => interior.dispose?.())
  yield STEPS[6]
  // The rest are not even downloaded until the campus is up. They stand here as parts that do nothing yet.
  const got: Partial<Fetched> = {}
  const part = <K extends Part, T extends System>(name: K, create: (from: Fetched[K]) => T | InSteps<T>) => guard(name, by(name, () => create(got[name] as Fetched[K])), true)
  // One lamp for each field, or one between them on a phone, and two for the shops.
  for (let i = light ? 3 : 4; i--;) {
    const lamp = new THREE.PointLight('#fff', 0, 1)
    understudies.push(lamp)
    scene.add(lamp)
  }
  const live = part('live', from => from.createLive(stage, endpoint))
  const people = part('people', from => from.startPeople(stage))
  const shops = part('shops', from => from.startShops(stage))
  const quests = part('quests', from => from.createQuests(stage, live))
  const traffic = part('traffic', from => from.startTraffic(stage))
  const fun = part('fun', from => from.createFun(stage))
  const sports = part('sports', from => from.startSports(stage))
  const audio = part('audio', from => from.createAudio(stage))
  const library = part('library', from => from.createLibrary(stage))
  const dressing = part('dressing', from => from.dressingOf(stage))
  /** The live connection's shared side, read when asked for: null until there is one, or if that part never started. */
  const social = () => {
    const shared = live.social as unknown
    return shared && typeof shared === 'object' ? (shared as Social) : null
  }
  const ridden = () => {
    const rides = traffic.rides as unknown
    return rides && typeof rides === 'object' ? (rides as NonNullable<Traffic['rides']>) : undefined
  }
  const closeRoad = (closed: boolean) => {
    // Not here yet on a slow connection. It is asked again until it is.
    if (typeof traffic.campus?.close === 'function') traffic.campus.close(closed)
  }
  const gather: People['gather'] = (...crowd) => people.gather(...crowd)
  const pulse = (beat: number | null) => people.dance(beat)
  const music = part('music', from => from.startMusic(stage, { social: social(), gather, dance: pulse }))
  const games = part('games', from => from.createGames(stage, social, {
    before() {
      quests.drop()
      quests.dismiss()
    },
    busy: () => typeof sports.current?.line === 'string', studying: () => typeof quests.run?.index === 'number', sounding: () => audio.on, gather, pulse, rides: ridden, closeRoad, ways: () => quests.ways,
  }))
  const festival = part('festival', from => from.createFestival(stage, {
    social, dress: code => people.setAvatar(code), real: () => weather.report.live === true,
    busy: () => typeof quests.run?.index === 'number' || Boolean(games.session?.round),
  }))
  /** In the middle of a match or a round. Asked of parts that may not be here yet, which answer everything, so only a real answer counts. */
  const playing = () => typeof sports.current?.line === 'string' || ['ready', 'play'].includes(games.session?.round?.phase ?? '')
  const blows = part('blows', from => from.createBlows(stage, { social, busy: playing }))
  const backseat = part('backseat', from => from.createBackseat(stage, { social, busy: playing }))
  const birthday = part('birthday', from => from.createBirthday(stage, { social, busy: playing }))
  const confess = part('confess', from => from.createConfessionBoard(stage, endpoint, people))
  const banners = part('maker', from => from.createMakerBanners(stage))
  const company = part('company', from => from.createCompany(stage, live))
  const common = part('common', from => from.createCommonRoom(stage, company))
  const named: [string, System][] = [
    ['live', live], ['company', company], ['common', common], ['weather', weather], ['traffic', traffic], ['backseat', backseat], ['people', people], ['interior', interior], ['library', library], ['dressing', dressing], ['shops', shops], ['fun', fun], ['sports', sports], ['music', music], ['games', games], ['festival', festival], ['blows', blows], ['birthday', birthday], ['confess', confess], ['maker', banners], ['quests', quests], ['audio', audio],
  ]
  const systems = named.map(([name, system]) => ({
    name, system,
    // Bookkeeping and sound do not need every frame, least of all on a slow device.
    every: name === 'quests' ? (tier === 'high' ? 2 : 3) : name === 'audio' || (light && name === 'shops') ? 2 : 1,
    owed: 0, turn: 0, cost: 0, worst: 0, offers: [] as Prompt[], tags: [] as Tag[],
  }))

  // In the order they are stepped, as each may look for the ones before it.
  clearing.add('the parts', () => systems.forEach(({ system }) => system.dispose?.()))

  const halls = namedHalls(campus)
  /** `clear` is metres to lift a sign for each metre you are from it, so that it never hangs in front of the clock. */
  const signs: { text: string; at: THREE.Vector3; clear?: number }[] = [
    ...directory(campus).flatMap(({ label, middle }) => {
      const hall = halls.find(each => each.middle[0] === middle[0] && each.middle[1] === middle[1])
      return hall ? { text: label, at: new THREE.Vector3(middle[0], hall.top + 3, middle[1]) } : []
    }),
    { text: 'clock tower', at: new THREE.Vector3(TOWER[0], 29.5, TOWER[1]), clear: 0.03 },
    { text: 'main gate', at: new THREE.Vector3(GATE[0], 15, GATE[1]) },
  ]

  let mode: Frame['mode'] = 'orbit'
  let orbit = 2.2
  const flight = { t: 0, from: new THREE.Vector3(), to: new THREE.Vector3(), turn: new THREE.Quaternion(), end: new THREE.Quaternion(), arc: 0, span: 1 }

  const overlook = () => {
    camera.position.set(TOWER[0] + Math.cos(orbit) * 118, 46, TOWER[1] + Math.sin(orbit) * 118)
    camera.lookAt(TOWER[0], 9, TOWER[1])
  }

  const resize = () => {
    const [width, height] = [Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight)]
    renderer.setPixelRatio(pacer.ratio)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.fov = camera.aspect < 0.8 ? 74 : 62
    camera.updateProjectionMatrix()
  }
  const watcher = new ResizeObserver(resize)
  watcher.observe(canvas)
  clearing.add('watching the size', () => watcher.disconnect())
  resize()

  const v = new THREE.Vector3()
  const number = (value: number, fallback = 0) => (Number.isFinite(value) ? value : fallback)
  const sound = { at: new THREE.Vector3(), turn: new THREE.Quaternion(), feet: new THREE.Vector3(), yaw: 0, pitch: 0 }
  /** Whatever goes wrong elsewhere, a broken number must never reach the camera: fall back to the last good pose. */
  const steady = () => {
    const [feet, at, turn] = [walker.position, camera.position, camera.quaternion]
    if ([feet.x, feet.y, feet.z, walker.yaw, walker.pitch].every(Number.isFinite)) {
      sound.feet.copy(feet)
      sound.yaw = walker.yaw
      sound.pitch = walker.pitch
    } else {
      walker.stop()
      feet.copy(sound.feet)
      walker.yaw = sound.yaw
      walker.pitch = sound.pitch
    }
    walker.speed = number(walker.speed)
    walker.lift = number(walker.lift)
    if ([at.x, at.y, at.z, turn.x, turn.y, turn.z, turn.w].every(Number.isFinite) && turn.lengthSq() > 1e-6) {
      sound.at.copy(at)
      sound.turn.copy(turn)
    } else {
      at.copy(sound.at)
      turn.copy(sound.turn)
    }
    if (!Number.isFinite(camera.fov) || !Number.isFinite(camera.aspect) || camera.aspect <= 0) resize()
    camera.updateMatrixWorld()
  }
  let last = performance.now()
  let frame = 0
  let lost = false
  let gone = false

  // The sun's shadow map is the dearest thing drawn, so it is redrawn only when the light moves, and otherwise every few frames.
  const sun = { light: null as THREE.DirectionalLight | null, aim: new THREE.Vector3(), from: new THREE.Vector3(), wait: 0 }
  scene.traverse(object => {
    if (object instanceof THREE.DirectionalLight && object.castShadow) sun.light = object
  })
  if (sun.light) sun.light.shadow.autoUpdate = false
  /** Odds and ends to be done while you walk about, a little each frame. */
  const chores = createChores(report)
  /** How far the world has had to cut back since it was built: 0 not at all, 1 detail and reach, 2 shadows too. */
  let eased = 0
  let strain = 0
  // A phone gets no shadow map at all.
  if (light) renderer.shadowMap.enabled = false
  /** Called when the picture is already as soft as allowed and frames still run long. */
  const ease = () => {
    if (eased >= 2 || tier === 'low') return
    eased += 1
    if (eased === 1) {
      shared.detail.value *= 0.6
      shared.nearTrees.value *= 0.7
      shared.farTrees.value *= 0.75
    } else chores.add('turning shadows off', shadowsOff(renderer, scene, camera, () => Boolean(indoors.room) || interior.busy))
    const lower = TIERS[Math.max(0, TIERS.indexOf(tier) - eased)]
    remember(lower)
    onTier?.(lower)
  }
  /** Lights and shadow casters among them, as one number that must never change once the world is drawn. */
  const lights = () => {
    let count = 0
    scene.traverse(object => {
      if (object instanceof THREE.Light) count += object.castShadow ? 101 : 1
    })
    return count
  }
  /**
   * The lamps of the open air on their own. A shader is made for so many lamps of each kind, and a room, or the dark on
   * the way into one, has others: a part that starts meanwhile would have its shaders made again as you step outside.
   */
  const outdoors = new THREE.Scene()
  /** What a part that is half made has put in the scene so far. */
  let half: THREE.Group | null = null
  /**
   * Starts a late part, a little at a time if it was made for that, and brings it on once its shaders are ready, off
   * the main thread where the browser can. False if it would not start, `going` until it is all there.
   */
  const wake = (name: Part, late: System) => {
    if (gone) return false
    const lit = lights()
    // Rooms are late parts themselves, so the first of these always starts under the open sky.
    if (!outdoors.children.length) scene.traverseVisible(object => {
      if (object instanceof THREE.Light) outdoors.add(object.clone())
    })
    let up: boolean | 'going' = false
    const group = half ??= new THREE.Group()
    if (!group.parent) {
      group.name = 'wings'
      group.visible = false
      add(group)
    }
    wings = group
    try {
      up = begin(late, performance.now() + STARTING)
    } finally {
      wings = null
      if (up !== 'going') half = null
    }
    if (lights() !== lit) report('a late part', new Error(`${name} changed the lights from ${lit} to ${lights()} after the shaders were ready`))
    if (up === 'going') return up
    if (light) renderer.shadowMap.enabled = false
    if (!up) {
      // Half a part is no part: what it had put in the scene goes with it. Its materials may be somebody else's too.
      group.traverse(object => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Line) object.geometry.dispose()
      })
      remove(group)
      return false
    }
    const enter = () => {
      if (gone || !group.parent) return
      if (group.children.length) add(...group.children)
      remove(group)
    }
    setTimeout(enter, 4000)
    chores.add(`shaders for ${name}`, (function* () {
      const compiling: Promise<unknown>[] = []
      // Several things of one part often share a shader, so each is asked for on its own: none of them takes long.
      for (const object of [...group.children]) {
        outdoors.fog = scene.fog
        outdoors.environment = scene.environment
        compiling.push(renderer.compileAsync(object, camera, indoors.room || interior.busy ? outdoors : scene))
        yield
      }
      void Promise.allSettled(compiling).then(enter)
    })())
    return true
  }
  const late = createLate<Part>(([
    ['live', live, { early: true }], ['people', people, { early: true }], ['shops', shops, { early: true }], ['quests', quests, { early: true }],
    ['company', company, { after: 'live' }], ['fun', fun], ['audio', audio], ['sports', sports], ['dressing', dressing], ['library', library],
    ['common', common, { after: 'company' }], ['music', music, { after: 'live' }], ['games', games], ['festival', festival], ['blows', blows, { after: 'live' }], ['backseat', backseat, { after: 'live' }], ['birthday', birthday, { after: 'live' }], ['confess', confess, { after: 'people' }], ['maker', banners],
    // Plans every journey when it starts, which is the heaviest of them.
    ['traffic', traffic, { patient: true }],
  ] as [Part, System, { early?: boolean; patient?: boolean; after?: Part }?][]).map(([name, system, how]) => ({
    ...how, name,
    fetch: async () => {
      Object.assign(got, { [name]: await LATE[name]() })
    },
    start: () => wake(name, system),
  })))
  late.when('people', () => {
    late.when('shops', () => attempt('shops meeting people', () => shops.meet(people)))
    late.when('fun', () => attempt('games meeting people', () => fun.meet(people)))
    late.when('traffic', () => {
      attempt('people minding traffic', () => people.avoid(traffic.wheels))
      attempt('traffic minding people', () => traffic.mind(people.afoot))
    })
  })
  let frames = 0
  let woke = performance.now()
  /** The shortest time between two pictures, in milliseconds, when the visitor would rather save the battery. */
  let gap = 0
  /** Something lies over the picture: hardly any of it is drawn. */
  let resting = false
  const view = new THREE.Frustum()
  const lens = new THREE.Matrix4()
  /** Corners a batched mesh drew on its last frame. Three keeps these to itself, so they are read by name. */
  const batched = (mesh: THREE.BatchedMesh) => {
    const { _multiDrawCounts: counts, _multiDrawCount: used } = mesh as unknown as { _multiDrawCounts?: Int32Array; _multiDrawCount?: number }
    let sum = 0
    for (let i = 0; counts && i < (used ?? 0); i++) sum += counts[i]
    return sum
  }
  /** Draw calls and triangles in view right now, counted for each part by who put the mesh in the scene. Slow: for measuring, not for every frame. */
  const drawn = () => {
    const parts: Record<string, { calls: number; triangles: number }> = {}
    view.setFromProjectionMatrix(lens.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const count = (object: THREE.Object3D, owner: string) => {
      if (!object.visible) return
      const mine = (object.userData.maker as string | undefined) ?? owner
      if ((object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Line) && (!object.frustumCulled || view.intersectsObject(object))) {
        const { index, attributes, drawRange } = object.geometry as THREE.BufferGeometry
        const whole = Math.min(drawRange.count, index ? index.count : attributes.position?.count ?? 0)
        // A batched mesh holds every model it might draw; only the ones shown last frame count.
        const points = object instanceof THREE.BatchedMesh ? batched(object) : whole
        const part = parts[mine] ??= { calls: 0, triangles: 0 }
        part.calls += Array.isArray(object.material) ? object.material.length : 1
        part.triangles += Math.round((points / 3) * (object instanceof THREE.InstancedMesh ? object.count : 1))
      }
      for (const child of object.children) count(child, mine)
    }
    count(scene, 'unknown')
    return parts
  }
  const redrawShadows = () => {
    sun.wait = 0
    if (sun.light) sun.light.shadow.needsUpdate = true
  }
  /** The last picture was of a room. */
  let indoorsLast = false
  const shade = () => {
    const lamp = sun.light
    if (!lamp) return
    // Shadows are drawn by shaders made for the lamps of the picture before, and a room's are others: the first picture
    // outside, which is still dark, goes without, or two more would have to be made on the spot.
    if (indoorsLast) return void (indoorsLast = false)
    v.copy(lamp.position).sub(lamp.target.position).normalize()
    const moved = lamp.target.position.distanceToSquared(sun.aim) > 0.01 || v.dot(sun.from) < 0.999998
    if (!moved && --sun.wait > 0) return
    lamp.shadow.needsUpdate = true
    sun.aim.copy(lamp.target.position)
    sun.from.copy(v)
    sun.wait = (tier === 'high' ? 2 : 6) * (air.night > 0.9 ? 2 : 1) * (eased ? 2 : 1)
  }

  const onLost = (event: Event) => {
    event.preventDefault()
    lost = true
    onContext?.(true)
  }
  const onRestored = () => {
    lost = false
    redrawShadows()
    resize()
    last = performance.now()
    onContext?.(false)
  }
  canvas.addEventListener('webglcontextlost', onLost)
  canvas.addEventListener('webglcontextrestored', onRestored)
  clearing.add('listening for the graphics card', () => {
    canvas.removeEventListener('webglcontextlost', onLost)
    canvas.removeEventListener('webglcontextrestored', onRestored)
  })

  /** Moves everything on by `delta` seconds without drawing. */
  const step = (delta: number) => {
    stage.time += delta
    shared.time.value = stage.still ? 0 : stage.time
    stage.tags.length = 0
    prompt = null
    taken = games.holding === true
    offered = null
    if (mode === 'orbit') {
      if (!stage.still) orbit += delta * 0.035
      overlook()
    } else if (mode === 'fly') {
      flight.t = Math.min(1, flight.t + delta / flight.span)
      const t = flight.t * flight.t * (3 - 2 * flight.t)
      camera.position.lerpVectors(flight.from, flight.to, t)
      camera.position.y += Math.sin(Math.PI * t) * flight.arc
      camera.quaternion.slerpQuaternions(flight.turn, flight.end, t)
      if (flight.t === 1) {
        mode = 'walk'
        walker.enabled = true
      }
    } else if (mode === 'walk') {
      try {
        walker.update(delta)
        walker.pose(camera, stage.still)
      } catch (error) {
        report('walking', error)
      }
    }
    steady()
    camera.getWorldDirection(v)
    // Shadows cover the ground in front of you, or the tower while the camera circles it.
    if (mode === 'orbit') focus.set(TOWER[0], 0, TOWER[1])
    else focus.copy(camera.position).addScaledVector(v.setY(0).normalize(), 38)
    for (const part of systems) {
      part.owed += delta
      if (indoors.hidden && !INDOORS.has(part.name)) {
        part.owed = part.turn = part.offers.length = part.tags.length = 0
        continue
      }
      if (++part.turn < part.every) {
        // A part that rests this frame still offers and labels what it did on its last one, or prompts would flicker.
        part.offers.forEach(stage.offer)
        stage.tags.push(...part.tags)
        continue
      }
      const from = performance.now()
      const tagged = stage.tags.length
      maker = part.name
      offered = part.offers
      offered.length = 0
      try {
        part.system.update(part.owed)
      } finally {
        offered = null
      }
      if (part.every > 1) part.tags = stage.tags.slice(tagged)
      const took = performance.now() - from
      part.cost += (took - part.cost) * 0.1
      part.worst = Math.max(part.worst * 0.999, took)
      part.owed = part.turn = 0
    }
    steady()
    shared.night.value = number(air.night)
    // The hostels turn in between ten and three, and get up from five.
    const hour = (air.hour + 2) % 24
    const abed = THREE.MathUtils.smoothstep(hour, 0, 5) * (1 - THREE.MathUtils.smoothstep(hour, 7, 9))
    shared.awake.value = number(0.6 + (shared.owls.value - 0.6) * abed)
    shared.rain.value = number(air.rain)
    shared.wet.value = number(air.wet)
    const power = number(air.wind.power)
    shared.wind.value.set(number(air.wind.x) * power, 0, number(air.wind.z) * power)
    if (Number.isFinite(air.light.lengthSq()) && air.light.lengthSq() > 0) shared.sun.value.copy(air.light).normalize()
    // Fog is added after tone mapping, so undo the exposure to get back to light the shaders can reflect.
    if (scene.fog) shared.sky.value.copy(scene.fog.color).multiplyScalar(1 / Math.max(0.3, number(renderer.toneMappingExposure, 1)))
    lamps()
  }

  /**
   * The one place a finished frame is drawn. A render pipeline (reflections, bloom, grading) goes here
   * and nowhere else: the frame loop, `shoot` and the warm-up all come through it.
   */
  const post = attempt('the finished picture', () => finer()?.createPost(stage))
  clearing.add('the finished picture', () => post?.dispose())
  const present = () => {
    if (!post?.render()) renderer.render(scene, camera)
  }

  /** Hides what is too far away, moves the grass along and sees to the shadows. None of it is wanted indoors. */
  const tend = () => {
    for (const part of cull) {
      const from = performance.now()
      maker = part.name
      part.hide(camera.position)
      part.worst = Math.max(part.worst * 0.999, performance.now() - from)
    }
    maker = 'grass'
    followGrass?.(camera.position, camera.position.y)
    shade()
  }

  const draw = (delta: number) => {
    step(delta)
    if (indoors.hidden) indoorsLast = true
    else tend()
    present()

    const labels: Label[] = []
    const pin = (text: string, at: THREE.Vector3, kind: Label['kind'], reach: number, clear = 0) => {
      const distance = at.distanceTo(camera.position)
      if (distance > reach) return
      v.copy(at)
      v.y += distance * clear
      v.project(camera)
      if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) return
      labels.push({ text, kind, x: (v.x + 1) / 2, y: (1 - v.y) / 2, near: 1 - distance / reach })
    }
    if (mode === 'walk') {
      if (!indoors.hidden) for (const { text, at, clear } of signs) pin(text, at, 'place', 190, clear)
      for (const { text, at, kind, reach } of stage.tags) pin(text, at, kind, reach)
    }
    camera.getWorldDirection(v)
    const from = mode === 'walk' ? walker.position : camera.position
    try {
      onFrame({ position: [from.x, from.z], heading: Math.atan2(v.x, -v.z), labels, mode, prompt: mode === 'walk' ? prompt?.text ?? null : null })
    } catch (error) {
      report('the page', error)
    }
  }

  const loop = (now: number) => {
    if (gone) return
    frame = requestAnimationFrame(loop)
    if (now - last < (resting ? REST : gap)) return
    const elapsed = Math.max(0, number((now - last) / 1000, 1 / 60))
    last = now
    if (document.hidden || lost) return
    // Frames held back on purpose are not a sign of a slow device.
    if (!resting && pacer.tick(gap ? elapsed - 1 / 60 : elapsed)) resize()
    // Six seconds of struggling at the lowest sharpness is enough to know.
    strain = pacer.strained && !resting ? strain + Math.min(elapsed, 0.25) : 0
    if (strain > 6) {
      strain = 0
      ease()
    }
    // Waiting parts start every dozen quick frames, or after a second whatever the frame rate: a slow device still gets them all.
    if (mode === 'walk') late.land()
    late.pump(now, interior.busy)
    if ((late.going || (++frames % 12 === 0 && elapsed < 0.1) || now - woke > 1000) && late.next()) woke = now
    chores.run(STARTING)
    try {
      draw(Math.min(elapsed, 0.25))
    } catch (error) {
      report('drawing', error)
    }
  }

  return {
    walker,
    /** How long the build took in milliseconds, and the longest it held the page up in one go. */
    built: { total: performance.now() - started, longest: performance.now() - started, steps: (lap('systems'), steps), starts, kit: kit.asked },
    redrawShadows,
    tier,
    /** Reduced motion, when the visitor changes it during a visit. */
    setStill(on: boolean) {
      stage.still = on
    },
    /** Fetches and starts everything that was left for later. Tools and tests want this; the page lets it happen by itself. */
    settle: () => late.settle(() => gone),
    /** The parts that come later: whether one is up, how to hear when it is, and how to ask for it now. */
    late: { when: late.when, state: late.state, want: name => late.want(name) } satisfies Late as Late,
    /** At most this many pictures a second: 30 is kinder to a battery, 60 is as many as the screen shows. */
    limit(fps: 30 | 60) {
      // A little under a thirtieth, so that every second picture of an ordinary screen makes it.
      gap = fps === 30 ? 29 : 0
    },
    /** While the page has something over the whole picture: leaves the phone free to answer the finger on it. */
    rest(on: boolean) {
      resting = on
      last = performance.now()
    },
    /** What the whole scene costs right now, for measuring against the budget: drawing, and script time for each part in milliseconds a frame. `afresh` starts the worst times again. */
    cost(afresh = false) {
      const { render, memory } = renderer.info
      const worst = Object.fromEntries([...systems, ...cull.map(part => ({ ...part, name: `hiding ${part.name}` }))].map(part => [part.name, Math.round(part.worst * 10) / 10]))
      if (afresh) for (const part of [...systems, ...cull]) part.worst = 0
      return {
        calls: render.calls, triangles: render.triangles, textures: memory.textures, geometries: memory.geometries,
        sharpness: pacer.ratio, frame: pacer.frame, eased,
        script: Object.fromEntries(systems.map(part => [part.name, Math.round(part.cost * 100) / 100])),
        /** The longest single update of each part lately: what a stutter would come from. */
        worst,
        parts: drawn(),
      }
    },
    /** The sharpness being drawn at right now, as a multiple of CSS pixels. */
    get sharpness() {
      return pacer.ratio
    },
    start() {
      last = performance.now()
      frame = requestAnimationFrame(loop)
    },
    /** Fly to a place and land on foot. */
    go(to: string | Place) {
      const place = typeof to === 'string' ? PLACES.find(p => p.id === to) : to
      if (!place) return
      flight.from.copy(camera.position)
      flight.turn.copy(camera.quaternion)
      walker.stop()
      walker.stand(place.at, place.look)
      if (place.pitch !== undefined) walker.pitch = place.pitch
      walker.pose(camera, true)
      flight.to.copy(camera.position)
      flight.end.copy(camera.quaternion)
      const distance = flight.from.distanceTo(flight.to)
      flight.t = 0
      flight.arc = Math.min(70, distance * 0.16)
      flight.span = stage.still ? 0.01 : THREE.MathUtils.clamp(distance / 160, 1.1, 3.6)
      camera.position.copy(flight.from)
      camera.quaternion.copy(flight.turn)
      mode = 'fly'
    },
    overview() {
      walker.stop()
      mode = 'orbit'
    },
    /** Do whatever the prompt is offering: the E key and the action button both land here. */
    act() {
      if (mode !== 'walk') return
      try {
        prompt?.run()
      } catch (error) {
        report('an action', error)
      }
    },
    emote(index: number) {
      if (mode !== 'walk' || walker.riding) return
      walker.emote = index
      walker.emoteAt = stage.time
      bus.emit('emote', { index })
    },
    setView(view: View) {
      if (VIEWS.includes(view)) player.view = view
    },
    /** Steps through every view in turn. */
    nextView() {
      player.view = VIEWS[(VIEWS.indexOf(player.view) + 1) % VIEWS.length]
    },
    /** Between your own eyes and over your shoulder. */
    toggleView() {
      player.view = player.view === 'first' ? 'third' : 'first'
    },
    present, post,
    stage, bus, weather, audio, live, quests, sports, traffic, people, shops, fun, music, interior, library, dressing, company, common, games, festival, blows, backseat, birthday, confess,
    /**
     * For screenshots and tests. Holds the camera at one spot (or on the player when `from` is null),
     * runs the world on by `seconds` in small steps, then draws one frame.
     */
    shoot(from: [number, number, number] | null, to: [number, number, number] | null, seconds = 0) {
      mode = from ? 'held' : 'walk'
      if (from && to) {
        camera.position.set(...from)
        camera.lookAt(...to)
      } else walker.enabled = true
      for (let t = 0; t < seconds; t += 1 / 30) step(1 / 30)
      redrawShadows()
      draw(1 / 60)
      const { calls, triangles } = renderer.info.render
      return { calls, triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }
    },
    blocked,
    dispose() {
      if (gone) return
      gone = true
      cancelAnimationFrame(frame)
      late.dispose()
      clearing.run()
    },
  }
}
