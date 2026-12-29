import * as THREE from 'three'
import { BOARD, BOARDS, CARROM, DOG, furnish, GUITAR, KITE, LISTENERS, LOST, OWN_SEATS, PHOTO, PUDDLE, UMBRELLAS, XEROX } from './fun-place'
import { inside } from './geo'
import { Kit } from './kit'
import { isNumber, isWords, recall, remember } from './memory'
import { GARDEN, GATE, TOWER } from './places'
import { carriedMaterial, createHand, merged, plane, tinted } from './props'
import { purseOf } from './purse'
import { STONE_SEATS } from './seats'
import { Sketch } from './stalls'
import type { Prompt, Stage, System, Tag } from './stage'
import type { Point } from './types'

/** The stamp card: one for each small thing there is to find. */
const STAMPS = [
  ['sit', 'sat down and looked at the sky'],
  ['fountain', 'tossed a coin in the fountain'],
  ['bell', 'rang the tower bell'],
  ['guitar', 'played three chords by the stage'],
  ['plane', 'threw a paper plane'],
  ['kite', 'flew the kite'],
  ['photo', 'took a photo at the gate'],
  ['stones', 'skipped a stone on the lake'],
  ['notice', 'read a noticeboard'],
  ['dog', 'woke the dog, gently'],
  ['puddle', 'jumped in a puddle'],
  ['five', 'high fived another visitor'],
  ['stars', 'named a constellation'],
  ['umbrella', 'borrowed an umbrella'],
  ['carrom', 'played a board of carrom'],
  ['fireflies', 'found the fireflies'],
  ['together', 'shared a bench with another visitor'],
  ['dash', 'got a cone to the clock tower before it melted'],
] as const
type StampId = (typeof STAMPS)[number][0]
const REWARD = 5

/** Roughly where the lake's shore is, and the way out over the water. The exact edge is found once the map is up. */
const SHORE: Point = [-538, 229]
const LAKE: Point = [-0.37, 0.93]

const FORTUNES = [
  'the fountain says: your attendance will recover. it does not say when',
  'the fountain says: someone is about to ask you for your notes',
  'the fountain says: it will rain in the one hour you step out',
  'the fountain says: the bus will wait for you today. only today',
  'the fountain says: good things are coming, after internals',
  'the fountain says: you already know the answer. it is in unit three',
  'the fountain says: drink water. not this water',
]
const NOTICES = [
  'lost: one umbrella, black, like all the others. please check yours',
  'found: a calculator left in the exam hall. the owner may collect it, no questions',
  'music club, thursday. bring an instrument or an opinion',
  'to whoever returned my record notebook to the lab: thank you. you are why this place works',
  'the dog near the canteen belongs to everyone. please stop renaming it',
  'cycle for sale. the brakes were optional and were not included',
  'to the person who leaves tea for the night watchman: seen, and appreciated',
  'placement talk this afternoon. attendance is compulsory, hope is optional',
  'free to a good home: one semester of notes, highlighted entirely in yellow',
  'internal assessment two begins monday. portions: everything taught, and unit four',
  'record notebooks are to be submitted before the lab, not during it',
  'students below 75 per cent are asked to meet their class adviser. they know who they are',
  'segfault, the symposium: paper presentation, debugging, quiz. od will be given, eventually',
  'drama club auditions. no experience needed. the last play had none either',
  'wanted: one team member who has actually read the problem statement',
  'the last bus has never once waited. this is not a complaint, it is a notice',
  'hostel notice: buckets left in the corridor will be considered donated',
  'quiz club, wednesday, after the last hour. the first question is where the room is',
  'room mate wanted. must own an alarm. must not use it',
]
/** On the table by the clock tower. */
const LOST_THINGS = [
  'nine umbrellas, all black. one of them is yours. good luck',
  'a pen drive labelled "final". it has four files on it, all named final',
  'a record notebook, complete, every page signed. it is worth more than the table',
  'a steel tiffin box. it has been here since monday. do not open it',
  'a calculator with one name scratched off and another scratched on',
  'one left slipper. somebody walked home like that',
  'three id cards. all three are blinking',
  'a drafter. somebody left it here in first year and never came back for it',
]
const COPIES = [
  'he hands you unit three. you had not asked yet',
  'ten minutes, he says. it has always been ten minutes',
  'one side or two side. it is the only question he has ever asked anyone',
  'the machine is warm. it has read every record in this college and learnt nothing',
]
const SONGS = [
  'three chords and the truth. mostly the three chords',
  'you know one song. it was enough',
  'someone asks if you know any ilaiyaraaja. you nod, unwisely',
  'a little out of tune, which is the house style',
]
const PHOTOS = ['photo taken. you blinked', 'photo taken. the gate looks great, you look fine', 'photo taken. one for the family group']

/** Bright constellations: right ascension in hours, declination in degrees, and something to look for. */
const SKY: [string, number, number, string][] = [
  ['orion', 5.5, 0, 'the three in a row are the belt'],
  ['taurus', 4.5, 16, 'the orange one is aldebaran'],
  ['the pleiades', 3.8, 24, 'seven sisters. most people count six'],
  ['canis major', 6.8, -20, 'with sirius, the brightest star there is'],
  ['gemini', 7.1, 23, 'the twins, castor and pollux'],
  ['leo', 10.7, 15, 'the backwards question mark is the mane'],
  ['ursa major', 11, 55, 'the plough, low in the north from here'],
  ['crux', 12.45, -60, 'the southern cross, just clear of the horizon'],
  ['virgo', 13.4, -4, 'spica is the blue-white one'],
  ['bootes', 14.7, 30, 'follow the plough\'s handle to arcturus'],
  ['scorpius', 16.9, -30, 'the red heart is antares'],
  ['lyra', 18.85, 37, 'small, with vega very bright in it'],
  ['sagittarius', 19, -25, 'the teapot. the middle of the galaxy is behind it'],
  ['aquila', 19.7, 3, 'altair, the eagle'],
  ['cygnus', 20.6, 42, 'the northern cross'],
  ['pegasus', 22.7, 20, 'the great square'],
  ['andromeda', 0.8, 38, 'a whole galaxy sits there, two million years away'],
  ['cassiopeia', 1, 60, 'a w, or an m, depending on your marks'],
]
const LATITUDE = (12.75 * Math.PI) / 180
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']

/** What is well up in the sky over the campus at this hour on this day of the year. */
function constellation(hour: number, date: Date) {
  const day = (Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - Date.UTC(date.getUTCFullYear(), 2, 21)) / 86400000
  // At the March equinox the sun sits at zero hours, so the sky overhead at noon is zero hours too.
  const overhead = (((hour + 12 + (day * 24) / 365.25) % 24) + 24) % 24
  let best = { name: '', note: '', height: -1, bearing: 0 }
  for (const [name, ascension, declination, note] of SKY) {
    const angle = ((overhead - ascension) * Math.PI) / 12
    const d = (declination * Math.PI) / 180
    const height = Math.asin(Math.sin(LATITUDE) * Math.sin(d) + Math.cos(LATITUDE) * Math.cos(d) * Math.cos(angle))
    const bearing = Math.atan2(-Math.cos(d) * Math.sin(angle), Math.sin(d) * Math.cos(LATITUDE) - Math.cos(d) * Math.sin(LATITUDE) * Math.cos(angle))
    // Not always the very highest, or you would be told about the same one all night.
    const score = height + Math.random() * 0.35
    if (height > 0.3 && score > best.height) best = { name, note, height: score, bearing }
  }
  if (!best.name) return 'nothing bright is up just now. the sky is between shows'
  const where = best.height > 1.15 ? 'almost overhead' : `to the ${COMPASS[Math.round((((best.bearing / (Math.PI * 2)) % 1) + 1) * 8) % 8]}`
  return `${best.name}, ${where}. ${best.note}`
}

function skyLine({ hour, night, rain, cloud }: Stage['air']) {
  if (rain > 0.3) return 'rain, and you sat down anyway. committed'
  if (night > 0.7) return cloud > 0.7 ? 'no stars tonight. the clouds have booked the sky' : 'the stars are out. look up'
  if (hour > 17.2 && hour < 18.8) return 'the sky is doing the orange thing. nobody is looking at a phone'
  if (hour > 5.3 && hour < 7) return 'early light. the campus is still deciding whether to wake up'
  if (hour > 11 && hour < 15) return cloud < 0.5 ? 'noon. the sky is white and it is personal' : 'clouds, moving like they have a class to get to'
  return 'a wide sky, a few clouds, nowhere to be for a minute'
}

/** Each place on a bench is this wide. */
const PLACE = 0.6
/** Arriving on the terrace with the cone counts. */
const DASH_REACH = 30

function dogShapes() {
  const [coat, pale, dark] = ['#b98a5a', '#e6d8c0', '#6a4a30']
  const body = merged([
    tinted(new THREE.SphereGeometry(1, 12, 8).scale(0.36, 0.17, 0.21).translate(0, 0.16, 0), coat),
    tinted(new THREE.SphereGeometry(1, 10, 7).scale(0.19, 0.17, 0.2).translate(-0.24, 0.17, 0.02), coat),
    tinted(new THREE.SphereGeometry(1, 8, 6).scale(0.16, 0.1, 0.13).translate(0.2, 0.11, 0.06), pale),
    tinted(new THREE.CylinderGeometry(0.025, 0.012, 0.34, 6).rotateZ(Math.PI / 2).rotateY(1.0).translate(-0.36, 0.06, 0.16), coat),
    tinted(new THREE.BoxGeometry(0.22, 0.05, 0.06).translate(0.36, 0.03, 0.09), pale),
    tinted(new THREE.BoxGeometry(0.22, 0.05, 0.06).translate(0.38, 0.03, -0.06), coat),
    tinted(new THREE.BoxGeometry(0.2, 0.05, 0.07).translate(-0.2, 0.03, 0.2), coat),
  ])
  const head = merged([
    tinted(new THREE.SphereGeometry(1, 10, 8).scale(0.11, 0.1, 0.1).translate(0.08, 0.02, 0), coat),
    tinted(new THREE.BoxGeometry(0.13, 0.06, 0.075).translate(0.2, -0.01, 0), pale),
    tinted(new THREE.SphereGeometry(0.02, 6, 5).translate(0.27, 0.005, 0), '#17130f'),
    tinted(new THREE.ConeGeometry(0.04, 0.09, 4).rotateX(0.5).translate(0.05, 0.08, 0.08), dark),
    tinted(new THREE.ConeGeometry(0.04, 0.09, 4).rotateX(-0.5).translate(0.05, 0.08, -0.08), dark),
    tinted(new THREE.SphereGeometry(0.012, 5, 4).translate(0.16, 0.045, 0.05), '#17130f'),
    tinted(new THREE.SphereGeometry(0.012, 5, 4).translate(0.16, 0.045, -0.05), '#17130f'),
  ])
  return { body, head }
}

function umbrellaShape() {
  return merged([
    tinted(new THREE.ConeGeometry(0.62, 0.2, 8, 1, true).translate(0, 1.0, 0), '#23262b'),
    tinted(new THREE.CylinderGeometry(0.008, 0.008, 1.0, 5).translate(0, 0.52, 0), '#b9c0c5'),
    tinted(new THREE.CylinderGeometry(0.014, 0.014, 0.1, 6).translate(0, 0.02, 0), '#6a4a2c'),
    tinted(new THREE.SphereGeometry(0.014, 5, 4).translate(0, 1.11, 0), '#b9c0c5'),
  ])
}

function kiteShape() {
  const points = [[0, 0.36, 0], [0.26, 0.06, 0], [0, -0.3, 0], [-0.26, 0.06, 0]]
  const corners = [0, 1, 3, 1, 2, 3].flatMap(i => points[i])
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3))
  geometry.computeVertexNormals()
  const sail = tinted(geometry, '#d8322a')
  const colours = sail.getAttribute('color')
  for (const i of [3, 4, 5]) new THREE.Color('#f0b322').toArray(colours.array, i * 3)
  return merged([
    sail,
    tinted(new THREE.BoxGeometry(0.012, 0.66, 0.012).translate(0, 0.03, 0.006), '#3a2418'),
    tinted(new THREE.BoxGeometry(0.52, 0.012, 0.012).translate(0, 0.06, 0.006), '#3a2418'),
    ...[0, 1, 2, 3].map(i => tinted(new THREE.BoxGeometry(0.07, 0.1, 0.004).translate(Math.sin(i * 1.3) * 0.04, -0.42 - i * 0.2, 0), i % 2 ? '#f0b322' : '#2f62c8')),
  ])
}

const SPARKS = 56

/** Small things to do around campus that aren't part of any game. */
export function createFun(stage: Stage) {
  const { player, bus, air, scene, camera } = stage
  const purse = purseOf(stage)
  const low = stage.tier === 'low'
  const at = player.position
  const away = (x: number, z: number) => Math.hypot(at.x - x, at.z - z)
  const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]
  const say = (text: string, tone: 'good' | 'bad' | 'plain' = 'plain') => bus.emit('say', { text, tone })
  const here = new THREE.Vector3()
  type Noise = 'coin' | 'splash' | 'clink' | 'woof' | 'paper' | 'strum' | 'shutter'
  const sound = (kind: Noise, x = at.x, y = at.y + 1, z = at.z) => bus.emit('sound', { kind, at: here.set(x, y, z) })
  const prompt = (text: string, run: () => void): Prompt => ({ text, distance: 0, run })
  const offer = (what: Prompt, distance: number) => {
    what.distance = distance
    stage.offer(what)
  }
  const tag = (text: string, x: number, y: number, z: number, reach = 45): Tag => ({ text, at: new THREE.Vector3(x, y, z), kind: 'place', reach })
  const cleanups: (() => void)[] = []

  const known = new Set<string>(STAMPS.map(([id]) => id))
  const found = new Set(recall('stamps', [], isWords).filter(id => known.has(id)))
  const stamps = STAMPS.map(([id, text]) => ({ id, text, found: found.has(id) }))
  const stamp = (id: StampId) => {
    if (found.has(id)) return
    found.add(id)
    remember('stamps', [...found])
    const card = stamps.find(entry => entry.id === id)
    if (card) card.found = true
    purse.earn(REWARD)
    say(`stamp ${found.size} of ${STAMPS.length}: ${card?.text}. ${REWARD} coins${found.size === 1 ? '. the card is under finds' : ''}`, 'good')
    sound('coin')
  }

  // If nobody placed the props with the map, put them up now: no footprints, but they are there.
  let hideKit: ((camera: THREE.Vector3) => void) | null = null
  if (!stage.ground.isSolid(CARROM.x, CARROM.z)) {
    const kit = new Kit({ reach: 170, cell: 90 })
    furnish(spot => new Sketch(spot, kit, null, null, null))
    hideKit = kit.build(scene)
  }

  const material = carriedMaterial()
  const add = <T extends THREE.Object3D>(object: T) => {
    object.visible = false
    object.frustumCulled = false
    object.name = 'fun'
    scene.add(object)
    return object
  }

  // Drops of water, for the fountain, the lake and puddles. Nothing is drawn or moved unless some are in the air.
  const drops = { position: new Float32Array(SPARKS * 3), speed: new Float32Array(SPARKS * 3), life: new Float32Array(SPARKS), next: 0, live: 0 }
  const spray = new THREE.BufferGeometry()
  spray.setAttribute('position', new THREE.BufferAttribute(drops.position, 3))
  const mist = add(new THREE.Points(spray, new THREE.PointsMaterial({ color: '#e4f1fa', size: 0.07, transparent: true, opacity: 0.85, depthWrite: false })))
  const splash = (x: number, y: number, z: number, power: number) => {
    const count = Math.round((stage.still ? 6 : 14) * Math.min(1.6, power + 0.4))
    for (let k = 0; k < count; k++) {
      const i = drops.next = (drops.next + 1) % SPARKS
      const angle = Math.random() * Math.PI * 2
      const out = (0.4 + Math.random()) * power
      drops.position.set([x, y, z], i * 3)
      drops.speed.set([Math.cos(angle) * out, (1.6 + Math.random() * 1.8) * power, Math.sin(angle) * out], i * 3)
      drops.life[i] = 0.5 + Math.random() * 0.4
    }
    drops.live = 1
    sound('splash', x, y, z)
  }
  const rain = (delta: number) => {
    mist.visible = drops.live > 0
    if (!mist.visible) return
    drops.live = 0
    for (let i = 0; i < SPARKS; i++) {
      if (drops.life[i] <= 0) continue
      drops.life[i] -= delta
      drops.speed[i * 3 + 1] -= 9.8 * delta
      for (let k = 0; k < 3; k++) drops.position[i * 3 + k] += drops.speed[i * 3 + k] * delta
      if (drops.life[i] <= 0) drops.position[i * 3 + 1] = -50
      else drops.live = 1
    }
    spray.attributes.position.needsUpdate = true
  }

  /** One small thing in the air at a time: the coin or the stone. */
  const thrown = add(new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6).scale(0.03, 0.01, 0.03), new THREE.MeshLambertMaterial()))

  // ---- sitting down, and the sky
  let near: { points: THREE.Points; glow: { uTime: { value: number }; uNight: { value: number } } } | null = null
  const sitting = { time: 0, told: false }
  const sitOn = (x: number, z: number, lookX: number, lookZ: number) => {
    stage.place([x, z], [lookX, lookZ])
    // Placing steps you out of anything solid, and a bench is solid. Sitting is the exception; standing up steps you out again.
    at.set(x, stage.ground.heightAt(x, z), z)
    player.seated = true
    Object.assign(calm, { yaw: player.yaw, turned: player.yaw, idle: true })
  }
  const calm = { yaw: 0, turned: 0, idle: false }
  const seats = [...OWN_SEATS, ...STONE_SEATS]
  let taken: ((x: number, z: number) => boolean) | null = null
  const free = (x: number, z: number) => {
    if (taken?.(x, z)) return false
    for (const other of stage.remotes.values()) if (Math.hypot(other.position.x - x, other.position.z - z) < 0.42) return false
    return true
  }
  const place = { x: 0, z: 0, yaw: 0 }
  const seatPrompt = prompt('sit down', () => sitOn(place.x, place.z, place.x - Math.sin(place.yaw) * 6, place.z - Math.cos(place.yaw) * 6))
  /** The nearest free place on any bench within reach, left in `place`. */
  const findSeat = () => {
    let best = 2.3
    for (const seat of seats) {
      if (Math.abs(seat.x - at.x) > 5 || Math.abs(seat.z - at.z) > 5) continue
      const [ax, az] = [Math.cos(seat.yaw) * PLACE, -Math.sin(seat.yaw) * PLACE]
      for (let i = 0; i < seat.places; i++) {
        const along = i - (seat.places - 1) / 2
        const [x, z] = [seat.x + ax * along, seat.z + az * along]
        const reach = away(x, z)
        if (reach >= best || !free(x, z)) continue
        best = reach
        Object.assign(place, { x, z, yaw: seat.yaw })
        seatPrompt.text = seat.where === 'tower' ? 'sit by the clock tower' : seat.height > 0.6 ? 'sit on the ledge' : 'sit on the bench'
      }
    }
    return best
  }

  // Whoever is on the same bench: close beside you and not going anywhere.
  const mate = { id: -1, name: '', time: 0, sunset: false, shared: false, clink: -1 }
  const findMate = () => {
    let close = 1.5
    let found = -1
    for (const other of stage.remotes.values()) {
      const reach = other.position.distanceTo(at)
      if (reach < close && other.speed < 0.3 && !other.riding) [close, found] = [reach, other.id]
    }
    return found
  }
  const raise = () => {
    player.emote = 0
    player.emoteAt = stage.time
    bus.emit('emote', { index: 0 })
  }
  const sharePrompt = prompt('share the cone', () => {
    mate.shared = true
    raise()
    sound('clink')
    say(`you hold the cone out. ${mate.name} takes the top, naturally`, 'good')
    stamp('together')
  })
  const clinkPrompt = prompt('clink chai glasses', () => {
    if (mate.clink >= 0) return
    mate.clink = 0
    if (!hand.held) hand.hold('tea')
    raise()
  })
  const together = (delta: number) => {
    const id = findMate()
    if (id !== mate.id) Object.assign(mate, { id, name: stage.remotes.get(id)?.name ?? '', time: 0, sunset: false, shared: false, clink: -1 })
    const other = stage.remotes.get(id)
    if (!other) return
    const before = mate.time
    mate.time += delta
    if (before < 1.5 && mate.time >= 1.5) {
      say(`${mate.name} is on the same bench. nobody has to say anything`)
      stamp('together')
    }
    if (!mate.sunset && mate.time > 5 && air.hour > 16.9 && air.hour < 18.4 && air.rain < 0.3 && air.cloud < 0.85) {
      mate.sunset = true
      say(`the sky goes orange for both of you. ${mate.name} has not looked at a phone once`, 'good')
    }
    if (mate.clink >= 0) {
      mate.clink += delta
      const met = other.emote === 0 && Math.abs(stage.time - other.emoteAt) < 3.5
      if (met) {
        sound('clink')
        say(`clink. two glasses, one bench, ${mate.name} agrees`, 'good')
      } else if (mate.clink > 3.2) say(`you raised a glass. ${mate.name} is thinking about it`)
      if (met || mate.clink > 3.2) {
        mate.clink = -1
        if (hand.held === 'tea') hand.hold(null)
      }
      return
    }
    if (purse.holding === 'cone' && !mate.shared) {
      sharePrompt.text = `share the cone with ${mate.name}`
      return offer(sharePrompt, 0.5)
    }
    clinkPrompt.text = `clink chai glasses with ${mate.name}`
    offer(clinkPrompt, 0.6)
  }
  const leave = () => {
    if (hand.held === 'tea') hand.hold(null)
    mate.id = -1
    mate.clink = -1
    if (near) near.points.visible = false
  }
  /** Sitting still: the view levels out, then drifts slowly from side to side until you look for yourself. */
  const settle = (delta: number) => {
    if (Math.abs(player.yaw - calm.turned) > 1e-4) calm.idle = false
    if (sitting.time < 2) player.pitch *= Math.exp(-2 * delta)
    if (calm.idle && !stage.still && player.view === 'first' && sitting.time > 5) player.yaw = calm.yaw + Math.sin((sitting.time - 5) * 0.11) * 0.4
    calm.turned = player.yaw
    const dark = air.night > 0.45 && air.rain < 0.3
    if (dark) near ??= swarm(low ? 8 : 14)
    if (!near) return
    near.points.visible = dark
    if (!dark) return
    if (sitting.time < 0.5) near.points.position.set(at.x - Math.sin(calm.yaw) * 5, at.y, at.z - Math.cos(calm.yaw) * 5)
    near.glow.uTime.value = stage.time
    near.glow.uNight.value = air.night * Math.min(1, sitting.time / 4)
  }
  const stepPrompt = prompt('sit on the steps', () => sitOn(at.x, at.z, at.x - Math.sin(player.yaw), at.z - Math.cos(player.yaw)))
  const starPrompt = prompt('look at the stars', () => {
    if (air.cloud > 0.75 || air.rain > 0.2) return say('cloud. the stars are attending online tonight')
    say(constellation(air.hour, new Date(stage.now())), 'good')
    stamp('stars')
  })
  const sit = (delta: number) => {
    if (player.seated) {
      sitting.time += delta
      settle(delta)
      together(delta)
      if (sitting.time > 2.2 && !sitting.told) {
        sitting.told = true
        say(skyLine(air))
        stamp('sit')
      }
      if (air.night > 0.6 && sitting.time > 1) offer(starPrompt, 1)
      return
    }
    if (sitting.time) leave()
    sitting.time = 0
    sitting.told = false
    const reach = findSeat()
    // A bench wins over a high five with whoever is already sitting on it.
    if (reach < 2.3) offer(seatPrompt, reach * 0.3)
    const height = stage.ground.heightAt(at.x, at.z)
    // The theatre's steps. The tower's mound has its own places to sit, listed with the stone seats.
    if (height > 0.2 && player.speed < 0.4 && !player.lift && away(TOWER[0], TOWER[1]) > 45) offer(stepPrompt, 3)
  }

  // ---- the fountain
  const toss = { time: -1, from: new THREE.Vector3(), to: new THREE.Vector3() }
  const tossPrompt = prompt('toss a coin in the fountain', () => {
    if (toss.time >= 0) return
    if (!purse.spend(1)) return say('no coins. the fountain does not take wishes on credit', 'bad')
    const reach = away(GARDEN[0], GARDEN[1]) || 1
    toss.from.set(at.x, at.y + 1.3, at.z)
    toss.to.set(GARDEN[0] + ((at.x - GARDEN[0]) / reach) * 2.4, 0.62, GARDEN[1] + ((at.z - GARDEN[1]) / reach) * 2.4)
    toss.time = 0
    ;(thrown.material as THREE.MeshLambertMaterial).color.set('#e0b83a')
    sound('coin')
  })
  const fountain = (delta: number) => {
    const reach = away(GARDEN[0], GARDEN[1])
    if (toss.time < 0) {
      if (reach > 4.4 && reach < 8.8) offer(tossPrompt, reach - 4.4)
      return
    }
    toss.time += delta / 0.9
    const t = Math.min(1, toss.time)
    thrown.visible = t < 1
    thrown.position.lerpVectors(toss.from, toss.to, t)
    thrown.position.y += Math.sin(t * Math.PI) * 1.6
    thrown.rotation.x = stage.still ? 0 : toss.time * 16
    if (t < 1) return
    toss.time = -1
    splash(toss.to.x, toss.to.y, toss.to.z, 0.8)
    say(pick(FORTUNES))
    stamp('fountain')
  }

  // ---- the tower bell
  let rung = -100
  const bellPrompt = prompt('ring the tower bell', () => {
    if (stage.time - rung < 20) return say('the bell is resting. it has a union')
    rung = stage.time
    bus.emit('bell')
    say('the bell rings. three people check the time and are disappointed')
    stamp('bell')
  })
  const bell = () => {
    const reach = away(TOWER[0], TOWER[1])
    if (reach < 10.5 && stage.ground.heightAt(at.x, at.z) > 1.9) offer(bellPrompt, Math.max(0.5, reach - 6.8))
  }

  // ---- the guitar by the stage
  type Gather = (at: Point, radius: number, count: number, pose: 'queue' | 'eat' | 'stand' | 'sit', towards?: Point) => () => void
  let gather: Gather | null = null
  const set = { time: -1, strums: 0, crowd: null as (() => void) | null, since: 0 }
  const guitarPrompt = prompt('play a few notes', () => {
    if (set.time >= 0) return
    set.time = set.strums = 0
    if (!set.crowd && gather) set.crowd = gather(LISTENERS, 2.4, low ? 3 : 6, 'stand', [GUITAR.x, GUITAR.z])
    set.since = stage.time
  })
  const guitar = (delta: number) => {
    const reach = away(GUITAR.x, GUITAR.z)
    if (set.crowd && (reach > 16 || stage.time - set.since > 40)) {
      set.crowd()
      set.crowd = null
    }
    if (set.time < 0) {
      if (reach < 2.6) offer(guitarPrompt, reach)
      return
    }
    if (reach > 5) return void (set.time = -1)
    set.time += delta
    if (set.strums < 4 && set.time > set.strums * 0.75) {
      set.strums++
      sound('strum', GUITAR.x, 0.8, GUITAR.z)
    }
    if (set.time < 3.4) return
    set.time = -1
    say(pick(SONGS), 'good')
    stamp('guitar')
    if (Math.random() < 0.4) {
      purse.earn(1)
      say('someone left a coin on the amp')
    }
  }

  // ---- paper planes
  const hand = createHand(stage, material)
  const dart = add(new THREE.Mesh(plane(0.24), material))
  const flight = { state: 'none' as 'none' | 'fold' | 'held' | 'air' | 'down', time: 0, speed: new THREE.Vector3(), from: new THREE.Vector3(), lift: new THREE.Vector3(), nose: new THREE.Vector3() }
  const fold = () => {
    if (flight.state === 'air' || flight.state === 'held') return false
    flight.state = 'fold'
    flight.time = 0
    return true
  }
  cleanups.push(bus.on('buy', ({ item }) => {
    if (item === 'paper') fold()
  }))
  const throwPrompt = prompt('throw the paper plane', () => {
    camera.getWorldDirection(flight.nose)
    if (player.view !== 'first') flight.nose.set(-Math.sin(player.yaw) * Math.cos(player.pitch), Math.sin(player.pitch), -Math.cos(player.yaw) * Math.cos(player.pitch))
    dart.position.set(at.x + flight.nose.x * 0.5, at.y + player.lift + 1.5, at.z + flight.nose.z * 0.5)
    flight.from.copy(dart.position)
    flight.speed.copy(flight.nose).multiplyScalar(10.5)
    flight.speed.y += 1.2
    flight.state = 'air'
    flight.time = 0
    hand.hold(null)
    sound('paper')
    stamp('plane')
  })
  const pickPrompt = prompt('pick up the paper plane', () => {
    flight.state = 'held'
    dart.visible = false
    hand.hold('plane')
  })
  const glide = (delta: number) => {
    const f = flight
    if (f.state === 'none') return
    f.time += delta
    if (f.state === 'fold' && f.time > 3) {
      f.state = 'held'
      hand.hold('plane')
      say('folded. it is a plane now')
    }
    if (f.state === 'held') offer(throwPrompt, 7)
    if (f.state === 'down') {
      const reach = away(dart.position.x, dart.position.z)
      if (reach < 1.8) offer(pickPrompt, reach)
      if (f.time > 60) {
        f.state = 'none'
        dart.visible = false
      }
    }
    if (f.state !== 'air') return
    dart.visible = true
    // A glider: gravity pulls, the wing lifts at right angles to the way it is going, and the air drags. The wind carries it.
    const step = Math.min(delta, 0.05)
    const [wx, wz] = [air.wind.x * air.wind.power * 3, air.wind.z * air.wind.power * 3]
    f.nose.set(f.speed.x - wx, f.speed.y, f.speed.z - wz)
    const airspeed = f.nose.length() || 1
    f.nose.multiplyScalar(1 / airspeed)
    f.lift.set(0, 1, 0).addScaledVector(f.nose, -f.nose.y).normalize()
    const lifting = Math.min(15, 0.125 * airspeed * airspeed)
    f.speed.addScaledVector(f.lift, lifting * step).addScaledVector(f.nose, -0.026 * airspeed * airspeed * step)
    f.speed.y -= 9.8 * step
    dart.position.addScaledVector(f.speed, step)
    dart.lookAt(here.copy(dart.position).add(f.speed))
    if (!stage.still) dart.rotateZ(Math.sin(f.time * 5) * 0.12)
    const floor = stage.ground.heightAt(dart.position.x, dart.position.z)
    const wall = dart.position.y < 3.5 && stage.ground.isSolid(dart.position.x, dart.position.z)
    if (dart.position.y > floor + 0.04 && !wall && f.time < 20) return
    dart.position.y = Math.max(dart.position.y, floor + 0.04)
    if (!wall) dart.rotation.set(0, dart.rotation.y, 0)
    f.state = 'down'
    f.time = 0
    const metres = Math.round(Math.hypot(dart.position.x - f.from.x, dart.position.z - f.from.z))
    say(`${metres} metres. ${metres > 24 ? 'aerospace would like a word' : metres > 12 ? 'a respectable flight' : wall ? 'it found a wall' : 'it had other plans'}`, metres > 12 ? 'good' : 'plain')
  }

  // ---- the kite
  const kite = add(new THREE.Mesh(kiteShape(), material))
  const STRING = 12
  const line = add(new THREE.Line(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(STRING * 3), 3)),
    new THREE.LineBasicMaterial({ color: '#e9e6dc', transparent: true, opacity: 0.7 })))
  const sky = { up: false, out: 0, aim: new THREE.Vector3(), hand: new THREE.Vector3() }
  const rest = () => {
    sky.up = false
    sky.out = 0
    line.visible = false
    kite.position.set(KITE.x + 0.3, 1.0, KITE.z)
    kite.rotation.set(0, 0.6, 0.2)
  }
  rest()
  const kitePrompt = prompt('fly the kite', () => {
    sky.up = true
    kite.position.set(at.x, at.y + 1.6, at.z)
    say(air.wind.power < 0.12 ? 'not much wind. the kite will do what it can' : 'up it goes. walk about, it will follow')
    stamp('kite')
  })
  const reelPrompt = prompt('reel the kite in', rest)
  const fly = (delta: number) => {
    const reach = away(KITE.x, KITE.z)
    kite.visible = reach < 220 || sky.up
    if (!sky.up) {
      if (reach < 2.6) offer(kitePrompt, reach)
      return
    }
    if (reach > 60 || player.riding || !player.enabled) {
      rest()
      return say('the kite reeled itself in. it was getting ideas')
    }
    if (reach < 3) offer(reelPrompt, reach + 0.5)
    const power = Math.min(1, air.wind.power * 1.5)
    const length = Math.hypot(air.wind.x, air.wind.z) || 1
    sky.out = Math.min(24, sky.out + delta * 5)
    const climb = 0.55 + 0.5 * power
    const sway = stage.still ? 0 : Math.sin(stage.time * 0.8) * 3 + Math.sin(stage.time * 2.1) * 0.8
    sky.hand.set(at.x, at.y + 1.25, at.z)
    sky.aim.set(
      sky.hand.x + (air.wind.x / length) * sky.out * Math.cos(climb) - (air.wind.z / length) * sway,
      sky.hand.y + sky.out * Math.sin(climb) + (stage.still ? 0 : Math.sin(stage.time * 1.3) * 0.6),
      sky.hand.z + (air.wind.z / length) * sky.out * Math.cos(climb) + (air.wind.x / length) * sway)
    kite.position.lerp(sky.aim, 1 - Math.exp(-1.6 * delta))
    kite.lookAt(sky.hand)
    if (!stage.still) kite.rotateZ(Math.sin(stage.time * 2.1) * 0.25)
    const points = line.geometry.attributes.position
    for (let i = 0; i < STRING; i++) {
      const t = i / (STRING - 1)
      points.setXYZ(i,
        sky.hand.x + (kite.position.x - sky.hand.x) * t,
        sky.hand.y + (kite.position.y - sky.hand.y) * t - Math.sin(t * Math.PI) * sky.out * 0.07,
        sky.hand.z + (kite.position.z - sky.hand.z) * t)
    }
    points.needsUpdate = true
    line.visible = true
  }

  // ---- a photo at the gate
  const shot = { time: -1, count: 0, view: player.view, taken: -100 }
  const photoPrompt = prompt('take a photo at the gate', () => {
    shot.view = player.view
    shot.time = 0
    shot.count = 3
    // Turn your back to the gate, so the lens facing you has it behind you.
    player.yaw = Math.atan2(-(at.x - GATE[0]), -(at.z - GATE[1]))
    player.pitch = 0
    player.view = 'selfie'
    say('3')
  })
  const photo = (delta: number) => {
    const reach = away(PHOTO[0], PHOTO[1])
    if (shot.time < 0) {
      if (reach < 2.2) offer(photoPrompt, reach)
      return
    }
    shot.time += delta
    if (reach > 4 || player.view !== 'selfie') {
      shot.time = -1
      if (player.view === 'selfie') player.view = shot.view
      return
    }
    if (shot.count > 0 && shot.time > 4 - shot.count) {
      shot.count--
      if (shot.count) return say(String(shot.count))
      shot.taken = stage.time
      sound('shutter')
      say(pick(PHOTOS), 'good')
      stamp('photo')
    }
    if (shot.time > 4.6) {
      player.view = shot.view
      shot.time = -1
    }
  }

  // ---- the lake: skipping stones, and fireflies after dark
  const shore = (() => {
    for (let d = -40; d < 60; d += 0.7) {
      const [x, z] = [SHORE[0] + LAKE[0] * d, SHORE[1] + LAKE[1] * d]
      if (stage.ground.isSolid(x, z) && !stage.ground.isSolid(x - LAKE[0] * 3, z - LAKE[1] * 3)) return { x: x - LAKE[0] * 1.6, z: z - LAKE[1] * 1.6 }
    }
    return null
  })()
  const glade = shore && { x: shore.x - LAKE[0] * 9 + LAKE[1] * 6, z: shore.z - LAKE[1] * 9 - LAKE[0] * 6 }
  const skip = { time: -1, hop: 0, hops: 0, x: 0, z: 0, dx: 0, dz: 0, span: 0 }
  let best = recall('skips', 0, isNumber)
  const stonePrompt = prompt('skip a stone', () => {
    if (skip.time >= 0 || toss.time >= 0) return
    // A flat throw skips; a lob goes plop.
    const flat = 1 - Math.min(1, Math.abs(player.pitch + 0.05) / 0.5)
    const [fx, fz] = [-Math.sin(player.yaw), -Math.cos(player.yaw)]
    const facing = fx * LAKE[0] + fz * LAKE[1] > 0.45
    Object.assign(skip, {
      time: 0, hop: 0, hops: Math.max(1, Math.round(flat * 4 + Math.random() * 3.4)), x: at.x, z: at.z,
      dx: facing ? fx : LAKE[0], dz: facing ? fz : LAKE[1], span: 0.5,
    })
    ;(thrown.material as THREE.MeshLambertMaterial).color.set('#77726a')
  })
  const stones = (delta: number) => {
    if (!shore) return
    const reach = away(shore.x, shore.z)
    if (skip.time < 0) {
      if (reach < 6) offer(stonePrompt, Math.max(0.5, reach - 2))
      return
    }
    skip.time += delta
    const length = 7 * 0.74 ** skip.hop
    const t = Math.min(1, skip.time / skip.span)
    thrown.visible = true
    thrown.position.set(skip.x + skip.dx * length * t, (skip.hop ? 0 : 1.1 * (1 - t)) + Math.sin(t * Math.PI) * 0.5 * 0.62 ** skip.hop + 0.03, skip.z + skip.dz * length * t)
    if (t < 1) return
    skip.x += skip.dx * length
    skip.z += skip.dz * length
    skip.hop++
    skip.time = 0
    skip.span *= 0.86
    const last = skip.hop > skip.hops
    splash(skip.x, 0.05, skip.z, last ? 0.7 : 0.35)
    if (!last) return
    thrown.visible = false
    skip.time = -1
    const n = skip.hops
    if (n > best) remember('skips', best = n)
    say(`${n} ${n === 1 ? 'skip' : 'skips'}. ${n < 2 ? 'the stone chose to sink with dignity' : n < 4 ? 'respectable' : n < 6 ? 'the egrets looked up' : 'that one goes on the resume'}`, n > 3 ? 'good' : 'plain')
    stamp('stones')
  }

  /** A few fireflies round a point. One draw call, and only while shown. */
  const swarm = (count: number) => {
    const seeds = new Float32Array(count * 3).map(() => Math.random())
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(seeds, 3))
    const glow = { uTime: { value: 0 }, uNight: { value: 0 }, uDrift: { value: stage.still ? 0 : 1 } }
    const points = add(new THREE.Points(geometry, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: glow,
      vertexShader: `uniform float uTime,uDrift;varying float vGlow;void main(){
        float a=position.x*6.2832+uTime*(.1+.12*position.z)*uDrift,r=1.5+position.y*7.;
        vec3 p=vec3(cos(a)*r,.5+2.2*position.z+sin(uTime*.6*uDrift+position.x*20.)*.3,sin(a*1.3)*r);
        vGlow=smoothstep(.3,1.,sin(uTime*(.5+.5*uDrift)*(.7+position.y)+position.x*40.));
        vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=min(9.,(2.+4.*vGlow)*24./-m.z);}`,
      fragmentShader: `uniform float uNight;varying float vGlow;void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;
        gl_FragColor=vec4(.8,1.,.35,(1.-d*2.)*(.08+.9*vGlow)*uNight);}`,
    })))
    return { points, glow }
  }
  const flies = (() => {
    if (!glade) return null
    const made = swarm(low ? 22 : 46)
    made.points.position.set(glade.x, 0, glade.z)
    return made
  })()
  const fireflies = () => {
    if (!flies || !glade) return
    const reach = away(glade.x, glade.z)
    flies.points.visible = air.night > 0.3 && reach < 120
    if (!flies.points.visible) return
    flies.glow.uTime.value = stage.time
    flies.glow.uNight.value = air.night * (1 - 0.8 * air.rain)
    if (reach > 9 || air.night < 0.6) return
    if (!found.has('fireflies')) say('fireflies. the wifi does not reach here, which is the point')
    stamp('fireflies')
    if (!player.seated) offer(starPrompt, 4)
  }

  // ---- noticeboards
  let page = Math.floor(Math.random() * NOTICES.length)
  const noticePrompt = prompt('read the noticeboard', () => {
    say(NOTICES[page = (page + 1) % NOTICES.length])
    sound('paper')
    stamp('notice')
    if (page % 3 === 0 && fold()) say('someone pinned up a blank sheet. you take it. it wants to be a plane')
  })
    /** Goes through a list in order from somewhere in the middle, so nothing comes round again until all of it has. */
  const turner = (list: readonly string[]) => {
    let at = Math.floor(Math.random() * list.length)
    return () => list[at = (at + 1) % list.length]
  }
  const [thing, copy] = [turner(LOST_THINGS), turner(COPIES)]
  const lostPrompt = prompt('look through the lost and found', () => {
    say(thing())
    sound('paper')
  })
  const copyPrompt = prompt('ask for a xerox', () => {
    say(copy())
    sound('paper')
  })
  const [counterX, counterZ] = new Sketch(XEROX, null, null, null, null).point(0, 0.9)
  const notices = () => {
    const [table, counter] = [away(LOST.x, LOST.z), away(counterX, counterZ)]
    if (table < 2) offer(lostPrompt, table)
    if (counter < 1.9) offer(copyPrompt, counter)
    for (const board of BOARDS) {
      const reach = away(board.x, board.z)
      if (reach < 2.6) offer(noticePrompt, reach)
    }
  }

  // ---- the dog asleep in the yard
  const shapes = dogShapes()
  const dog = add(new THREE.Group())
  const dogBody = new THREE.Mesh(shapes.body, material)
  const dogHead = new THREE.Mesh(shapes.head, material)
  dogBody.castShadow = true
  dogHead.position.set(0.3, 0.2, 0.02)
  dog.add(dogBody, dogHead)
  dog.position.set(DOG.x, 0, DOG.z)
  dog.rotation.y = DOG.yaw
  const nap = { awake: 0, lift: 0 }
  const dogPrompt = prompt('wake the dog, gently', () => {
    nap.awake = 22
    sound('woof', DOG.x, 0.3, DOG.z)
    say('one eye opens. you have been assessed and approved', 'good')
    stamp('dog')
  })
  const sleep = (delta: number) => {
    const reach = away(DOG.x, DOG.z)
    dog.visible = Math.hypot(camera.position.x - DOG.x, camera.position.z - DOG.z) < 90
    if (!dog.visible) return
    if (nap.awake <= 0 && reach < 3 && player.speed > 5) {
      nap.awake = 12
      say('the dog is awake now. it did not want to be')
    }
    if (nap.awake <= 0 && reach < 2.2 && player.speed < 2.6) offer(dogPrompt, reach)
    nap.awake = Math.max(0, nap.awake - delta)
    nap.lift += ((nap.awake > 0 ? 1 : 0) - nap.lift) * Math.min(1, delta * 4)
    dogHead.rotation.z = -0.35 + nap.lift * 0.75
    dogHead.position.y = 0.13 + nap.lift * 0.14
    // Awake, it keeps an eye on you.
    const towards = Math.atan2(at.x - DOG.x, at.z - DOG.z) - DOG.yaw - Math.PI / 2
    dogHead.rotation.y = nap.lift * THREE.MathUtils.clamp(Math.atan2(Math.sin(towards), Math.cos(towards)), -1.1, 1.1)
    dogBody.scale.y = stage.still ? 1 : 1 + Math.sin(stage.time * 1.6) * 0.035
  }

  // ---- puddles
  const pond = add(new THREE.Mesh(
    new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2).scale(1.0, 1, 0.7),
    new THREE.MeshLambertMaterial({ color: '#39424a', transparent: true, opacity: 0.62, depthWrite: false })))
  pond.position.set(PUDDLE.x, 0.035, PUDDLE.z)
  pond.renderOrder = 1
  cleanups.push(bus.on('land', () => {
    const standing = away(PUDDLE.x, PUDDLE.z) < 1.05
    if (!standing && air.wet < 0.5) return
    splash(at.x, at.y + 0.05, at.z, standing ? 1 : 0.6)
    if (!found.has('puddle')) say('splash. your socks have opinions about this')
    stamp('puddle')
  }))
  const puddleTag = tag('a puddle', PUDDLE.x, 0.6, PUDDLE.z, 9)

  // ---- high fives
  const five = { with: null as string | null, id: -1, time: 0 }
  let nearest = -1
  const fivePrompt = prompt('high five', () => {
    const other = stage.remotes.get(nearest)
    if (!other) return
    Object.assign(five, { with: other.name, id: other.id, time: 0 })
    player.emote = 0
    player.emoteAt = stage.time
    bus.emit('emote', { index: 0 })
  })
  const fives = (delta: number) => {
    if (five.with) {
      five.time += delta
      const other = stage.remotes.get(five.id)
      const met = other && (other.emote === 0 || other.emote === 3) && Math.abs(stage.time - other.emoteAt) < 3.5 && other.position.distanceTo(at) < 2.4
      if (met) {
        sound('clink')
        say(`high five with ${five.with}. contact made`, 'good')
        stamp('five')
      } else if (five.time > 3.2) say(`${five.with} left you hanging. it happens to everyone`)
      if (met || five.time > 3.2) five.with = null
      return
    }
    let close = 1.9
    nearest = -1
    for (const other of stage.remotes.values()) {
      const reach = other.position.distanceTo(at)
      if (reach < close && !other.riding) [close, nearest] = [reach, other.id]
    }
    if (nearest < 0) return
    fivePrompt.text = `high five ${stage.remotes.get(nearest)?.name ?? ''}`
    offer(fivePrompt, close)
  }

  // ---- a borrowed umbrella
  const brolly = add(new THREE.Mesh(umbrellaShape(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })))
  const cover = { held: false, far: 0 }
  const borrowPrompt = prompt('borrow an umbrella', () => {
    cover.held = true
    cover.far = 0
    say(air.rain > 0.15 ? 'dry, and a little smug about it' : air.night < 0.3 && air.hour > 10 && air.hour < 16 ? 'shade, carried by hand. sensible' : 'it is not raining. the umbrella does not judge')
    stamp('umbrella')
  })
  const returnPrompt = prompt('put the umbrella back', () => {
    cover.held = false
    say('returned. the next person thanks you')
  })
  const shelter = (delta: number) => {
    const reach = away(UMBRELLAS.x, UMBRELLAS.z)
    if (reach < 2.2) offer(cover.held ? returnPrompt : borrowPrompt, reach)
    brolly.visible = cover.held && player.enabled && !player.riding
    if (!cover.held) return
    cover.far = reach > 400 ? cover.far + delta : 0
    if (cover.far > 30) {
      cover.held = false
      return say('the umbrella has gone back on its own. they do that here')
    }
    const [sin, cos] = [Math.sin(player.yaw), Math.cos(player.yaw)]
    const first = player.view === 'first'
    // Through your own eyes only the rim shows, along the top of the view.
    const [right, ahead, y] = first ? [0.16, 0.1, 1.06] : [0.28, 0.2, player.seated ? 0.62 : 0.98]
    brolly.position.set(at.x + cos * right - sin * ahead, at.y + player.lift + y, at.z - sin * right - cos * ahead)
    brolly.rotation.set(first ? 0 : 0.08, player.yaw, first || stage.still ? 0 : Math.sin(stage.time * 1.7) * 0.02 * Math.min(1, player.speed))
  }

  // ---- carrom
  const MEN = 5
  const pieces = add(new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 14), new THREE.MeshLambertMaterial(), MEN + 1))
  const table = new Sketch(CARROM, null, null, null, null)
  const game = {
    state: 'idle' as 'idle' | 'aim' | 'shot' | 'over', time: 0, flicks: 0, score: 0, striker: 0, hit: -1,
    men: Array.from({ length: MEN }, () => ({ u: 0, v: 0, alive: true, sunk: -1 })),
  }
  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const size = new THREE.Vector3()
  const where = new THREE.Vector3()
  const colour = new THREE.Color()
  const put = (i: number, u: number, v: number, radius: number) => {
    const [x, z] = table.point(u, v)
    pieces.setMatrixAt(i, matrix.compose(where.set(x, BOARD.top + 0.004, z), turn, size.set(radius, radius ? 0.008 : 0, radius)))
  }
  const rack = () => {
    game.men.forEach((man, i) => Object.assign(man, { u: -0.2 + i * 0.1 + (Math.random() - 0.5) * 0.03, v: 0.02 + ((i * 7) % 5) * 0.035, alive: true, sunk: -1 }))
    game.men.forEach((_, i) => pieces.setColorAt(i, colour.set(i === 2 ? '#c8322a' : i % 2 ? '#1d1b19' : '#e9dcb8')))
    pieces.setColorAt(MEN, colour.set('#e8e2d2'))
    if (pieces.instanceColor) pieces.instanceColor.needsUpdate = true
    Object.assign(game, { time: 0, flicks: 6, score: 0, striker: 0, hit: -1 })
  }
  rack()
  const playPrompt = prompt('play carrom', () => {
    rack()
    game.state = 'aim'
    say('look down at the board. flick when the striker lines up with a coin')
  })
  const flickPrompt = prompt('flick', () => {
    game.flicks--
    game.state = 'shot'
    game.time = 0
    game.hit = -1
    let close = 0.034
    game.men.forEach((man, i) => {
      const off = Math.abs(man.u - game.striker)
      if (man.alive && off < close) [close, game.hit] = [off, i]
    })
    sound('clink', CARROM.x, BOARD.top, CARROM.z)
  })
  const carrom = (delta: number) => {
    const reach = away(CARROM.x, CARROM.z)
    pieces.visible = Math.hypot(camera.position.x - CARROM.x, camera.position.z - CARROM.z) < 30
    if (!pieces.visible) return
    if (game.state !== 'idle' && reach > 3.2) {
      game.state = 'idle'
      rack()
    }
    game.time += delta
    let strikerV = BOARD.base
    if (game.state === 'idle' && reach < 1.9) offer(playPrompt, reach)
    if (game.state === 'aim') {
      game.striker = Math.sin(game.time * (stage.still ? 1.3 : 2.3)) * 0.23
      offer(flickPrompt, 0.2)
    }
    if (game.state === 'shot') {
      const man = game.men[game.hit]
      const reachV = man ? man.v : BOARD.half - 0.03
      const t = game.time / 0.28
      strikerV = t < 1 ? BOARD.base + (reachV - 0.045 - BOARD.base) * t : BOARD.base + (reachV - 0.045 - BOARD.base) * Math.max(0, 1 - (t - 1) * 0.6)
      if (man && t >= 1 && man.sunk < 0) {
        man.sunk = 0
        game.score += game.hit === 2 ? 2 : 1
        sound('clink', CARROM.x, BOARD.top, CARROM.z)
      }
      if (game.time > 1.1) {
        if (man) man.alive = false
        const left = game.men.some(other => other.alive)
        game.state = game.flicks > 0 && left ? 'aim' : 'over'
        game.time = 0
        if (game.state === 'over') {
          const all = !left
          say(`${game.score} ${game.score === 1 ? 'point' : 'points'}. ${all ? 'a clean board. the seniors nod' : game.score > 3 ? 'not bad at all' : game.score ? 'the board has seen worse' : 'the coins were never in danger'}`, game.score > 3 ? 'good' : 'plain')
          if (game.score) purse.earn(Math.min(4, game.score))
          stamp('carrom')
        }
      }
    }
    if (game.state === 'over' && game.time > 4) {
      game.state = 'idle'
      rack()
    }
    game.men.forEach((man, i) => {
      if (man.sunk >= 0 && man.alive) {
        // Struck: it runs to the nearer far pocket and drops.
        man.sunk = Math.min(1, man.sunk + delta / 0.45)
        const side = man.u < 0 ? -1 : 1
        put(i, man.u + (side * 0.325 - man.u) * man.sunk, man.v + (0.325 - man.v) * man.sunk, man.sunk < 1 ? 0.02 : 0)
      } else put(i, man.u, man.v, man.alive ? 0.02 : 0)
    })
    put(MEN, game.striker, strikerV, 0.027)
    pieces.instanceMatrix.needsUpdate = true
  }

  // ---- a cone from snow cube to the clock tower, before it melts
  const run = { on: false, time: 0 }
  const towerTag: Tag = { text: 'get the cone here', at: new THREE.Vector3(TOWER[0], 7, TOWER[1]), kind: 'goal', reach: 600 }
  cleanups.push(bus.on('buy', ({ item }) => {
    if (item !== 'cone' || found.has('dash')) return
    run.on = purse.keep = true
    run.time = 0
  }))
  // The land goes on past the compound wall, but nothing is out there. The east side is the gate and the highway, which is.
  const stray = { wait: 2, told: 0 }
  const wander = (delta: number) => {
    if ((stray.wait -= delta) > 0) return
    stray.wait = 2
    const { boundary } = stage.campus
    if (at.x > GATE[0] - 60 || boundary.length < 3 || inside([at.x, at.z], boundary)) return
    if (boundary.some(([x, z]) => Math.hypot(at.x - x, at.z - z) < 70) || stage.time - stray.told < 180) return
    stray.told = stage.time
    say(stray.told > 181 ? 'still outside. it does not get more interesting' : 'you are past the compound wall. it is like this for some distance. go to will take you back')
  }
  const dash = (delta: number) => {
    if (!run.on) return
    const before = run.time
    run.time += delta
    if (before < 2.5 && run.time >= 2.5) say('a thought: the clock tower, before this melts')
    const arrived = away(TOWER[0], TOWER[1]) < DASH_REACH
    if (purse.holding === 'cone' && !arrived) return void stage.tags.push(towerTag)
    run.on = purse.keep = false
    if (purse.holding !== 'cone') return
    say(`cone at the clock tower, ${Math.round((1 - purse.melt) * 100)} percent of it. ${Math.round(run.time)} seconds`, 'good')
    stamp('dash')
  }

  const tags = [
    tag('guitar', GUITAR.x, 1.5, GUITAR.z), tag('kite', KITE.x, 1.7, KITE.z), tag('photo point', PHOTO[0], 0.4, PHOTO[1], 30),
    tag('carrom', CARROM.x, 1.15, CARROM.z, 18), tag('umbrellas', UMBRELLAS.x, 1.1, UMBRELLAS.z, 14),
    tag('lost and found', LOST.x, 1.3, LOST.z, 14), tag('xerox', XEROX.x, 2.8, XEROX.z, 20),
    ...BOARDS.map(board => tag('notices', board.x, 2.3, board.z, 22)),
    ...(shore ? [tag('skipping stones', shore.x, 0.8, shore.z, 60)] : []),
  ]

  return {
    /** Campus coins: earned by finding things, spent at the shops. */
    get coins() {
      return purse.coins
    },
    /** The stamp card, for the HUD. */
    stamps,
    /** When the last photo was taken (stage.time), so the page can blink. */
    get shutter() {
      return shot.taken
    },
    /** Lets the guitar draw a small crowd. Safe to skip. */
    meet(people: { gather?: Gather; taken?: (x: number, z: number) => boolean }) {
      gather = people.gather ?? null
      taken = people.taken ?? null
    },
    update(delta: number) {
      hideKit?.(camera.position)
      rain(delta)
      if (player.enabled && !player.riding) {
        sit(delta)
        bell()
        notices()
        if (!player.seated) fives(delta)
      }
      fountain(delta)
      guitar(delta)
      glide(delta)
      fly(delta)
      photo(delta)
      stones(delta)
      fireflies()
      sleep(delta)
      shelter(delta)
      carrom(delta)
      dash(delta)
      if (player.enabled) wander(delta)
      hand.update(-1)
      // A puddle needs rain: on dry ground there is nothing there.
      pond.visible = air.wet > 0.12 && away(PUDDLE.x, PUDDLE.z) < 80
      for (const one of tags) if (one.at.distanceToSquared(at) < one.reach * one.reach) stage.tags.push(one)
      if (pond.visible && !found.has('puddle') && away(PUDDLE.x, PUDDLE.z) < 9) stage.tags.push(puddleTag)
    },
    dispose() {
      for (const cleanup of cleanups) cleanup()
      purse.keep = false
      set.crowd?.()
      hand.dispose()
      if (shot.time >= 0 && player.view === 'selfie') player.view = shot.view
    },
  } satisfies System & Record<string, unknown>
}
export type Fun = ReturnType<typeof createFun>
