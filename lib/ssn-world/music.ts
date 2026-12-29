import * as THREE from 'three'
import type { InSteps } from './bit-by-bit'
import { indoors } from './interior-room'
import { endEngine, engineFor, SPEAKERS, type Engine } from './music-engine'
import { BOARD, boardPose, buildFixtures, bulbColour, CUSHIONS, DESK, FLOOR, lampSpots, spot, stackTops, stageLook, strings } from './music-place'
import type { Booth } from './music-queue'
import { artwork, shortTitle, type Track } from './music-track'
import type { Prompt, Stage, System, Tag } from './stage'
import type { Point } from './types'

export { placeMusic } from './music-place'
export { hush } from './music-engine'

export type MusicOptions = {
  /** The shared jukebox, once the live connection offers one. Without it you play alone. */
  social?: Booth | null
  /** Asks for a small crowd, as the shops do. Without it the lawn stays empty. */
  gather?: (at: Point, radius: number, count: number, pose: 'queue' | 'eat' | 'stand' | 'sit', towards?: Point) => () => void
  /** Told the beat, 0 to 1, every frame a song is on near enough to dance to; anybody dancing keeps time with it. */
  dance?: (beat: number) => void
}

export type Music = System & { readonly engine: Engine }

/** Asks the page to open the music panel. */
const openPanel = () => window.dispatchEvent(new CustomEvent('ssn-open', { detail: 'music' }))

const NEAR = 130
const SEEN = 460
const SIT = 2
const DANCE = 1
const UP = new THREE.Vector3(0, 1, 0)

function noteTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const c = canvas.getContext('2d')!
  c.fillStyle = c.strokeStyle = '#fff'
  c.lineWidth = 5
  c.lineCap = 'round'
  c.beginPath()
  c.ellipse(24, 46, 10, 7.5, -0.4, 0, Math.PI * 2)
  c.fill()
  c.beginPath()
  c.moveTo(33, 44)
  c.lineTo(33, 12)
  c.quadraticCurveTo(46, 16, 46, 30)
  c.stroke()
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function dotTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 32
  const c = canvas.getContext('2d')!
  const glow = c.createRadialGradient(16, 16, 0, 16, 16, 16)
  glow.addColorStop(0, 'rgba(255,255,255,1)')
  glow.addColorStop(0.3, 'rgba(255,255,255,.5)')
  glow.addColorStop(1, 'rgba(255,255,255,0)')
  c.fillStyle = glow
  c.fillRect(0, 0, 32, 32)
  return new THREE.CanvasTexture(canvas)
}

/** A shape whose colour fades from `near` at the top or middle to nothing at the edge, for light that adds to what is behind it. */
function fading(geometry: THREE.BufferGeometry, bright: (x: number, y: number, z: number) => number) {
  const p = geometry.getAttribute('position')
  const colour = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) colour.fill(bright(p.getX(i), p.getY(i), p.getZ(i)), i * 3, i * 3 + 3)
  geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3))
  return geometry
}

/** The big board behind the desk: cover, title, who asked for it. Drawn on a canvas and redrawn only when something changes. */
function createBoard(parent: THREE.Object3D, low: boolean) {
  const canvas = document.createElement('canvas')
  const scale = low ? 0.5 : 1
  canvas.width = 512 * scale
  canvas.height = 256 * scale
  const c = canvas.getContext('2d')!
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.generateMipmaps = !low
  texture.minFilter = low ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(BOARD.width, BOARD.height), new THREE.MeshBasicMaterial({ map: texture, color: '#d8d8d8' }))
  const { position, yaw } = boardPose()
  mesh.position.set(...position)
  mesh.rotation.y = yaw
  mesh.name = 'music board'
  mesh.matrixAutoUpdate = false
  mesh.updateMatrix()
  parent.add(mesh)

  let cover: HTMLImageElement | null = null
  let coverOf = 0
  /** The id of the cover that is decoded and safe to draw without holding up a frame. */
  let ready = 0
  let drawn = ''

  const fit = (text: string, width: number) => {
    if (c.measureText(text).width <= width) return text
    let cut = text
    while (cut.length > 1 && c.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1)
    return `${cut.trimEnd()}…`
  }
  const lines = (text: string, width: number) => {
    const out: string[] = ['']
    for (const word of text.split(' ')) {
      const tried = out[out.length - 1] ? `${out[out.length - 1]} ${word}` : word
      if (c.measureText(tried).width <= width || !out[out.length - 1]) out[out.length - 1] = tried
      else out.push(word)
    }
    return out.length > 2 ? [out[0], fit(out.slice(1).join(' '), width)] : out
  }

  const paint = (track: Track | null | undefined, by: string, note: string, progress: number) => {
    c.setTransform(scale, 0, 0, scale, 0, 0)
    c.fillStyle = '#0b0d10'
    c.fillRect(0, 0, 512, 256)
    c.fillStyle = '#15181c'
    c.fillRect(22, 22, 196, 196)
    if (track && cover && ready === track.id) c.drawImage(cover, 22, 22, 196, 196)
    c.textBaseline = 'alphabetic'
    c.fillStyle = '#ffcf4a'
    c.font = '600 19px system-ui, sans-serif'
    c.fillText(track ? 'now playing' : 'open-air theatre', 240, 50)
    c.fillStyle = '#fff'
    c.font = '700 36px system-ui, sans-serif'
    const title = track ? lines(shortTitle(track.title).toLowerCase(), 250) : [note]
    title.forEach((line, i) => c.fillText(line, 240, 96 + i * 40))
    const below = 92 + title.length * 40
    c.font = '400 22px system-ui, sans-serif'
    c.fillStyle = 'rgba(255,255,255,.72)'
    if (track) c.fillText(fit(track.artist.toLowerCase(), 250), 240, below)
    c.fillStyle = 'rgba(255,255,255,.5)'
    c.font = '400 18px system-ui, sans-serif'
    if (track) c.fillText(fit(by ? `picked by ${by}` : 'from the setlist', 250), 240, 214)
    c.fillStyle = 'rgba(255,255,255,.16)'
    c.fillRect(22, 236, 468, 4)
    c.fillStyle = '#ffcf4a'
    c.fillRect(22, 236, 468 * progress, 4)
    texture.needsUpdate = true
  }

  return {
    mesh,
    /** Redraws if what it would show has changed. */
    show(track: Track | null | undefined, by: string, note: string, progress: number) {
      if (track && coverOf !== track.id) {
        coverOf = track.id
        const picture = (cover = new Image())
        const id = track.id
        picture.crossOrigin = 'anonymous'
        picture.decoding = 'async'
        picture.src = artwork(track, low ? 200 : 300)
        // Drawing a picture that has only arrived makes the browser unpack it there and then, in the middle of a frame.
        picture.decode().then(() => {
          if (cover === picture) ready = id
        }, () => {})
      }
      const key = `${track?.id ?? note}|${by}|${Math.round(progress * 60)}|${track && ready === track.id ? 1 : 0}`
      if (key === drawn) return
      drawn = key
      paint(track, by, note, progress)
    },
    dispose() {
      cover = null
    },
  }
}

/** The jukebox at the open-air theatre: speakers, a desk, lamps that breathe with the song, and somewhere to sit and listen. */
export function* startMusic(stage: Stage, options: MusicOptions = {}): InSteps<Music> {
  const { tier, air, player, camera } = stage
  const low = tier === 'low'
  const engine = engineFor(stage)
  if (options.social) engine.use(options.social)

  const group = new THREE.Group()
  group.name = 'music'
  stage.scene.add(group)
  yield
  yield* buildFixtures(group, tier)
  yield
  const board = createBoard(group, low)
  board.show(undefined, '', 'tuning up', 0)
  yield

  const lamps = lampSpots(tier)
  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const [a, b, size] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const colour = new THREE.Color()
  const tint = new THREE.Color()

  const heads = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.13, 0.4, 10), new THREE.MeshBasicMaterial(), lamps.length)
  const pools = new THREE.InstancedMesh(
    fading(new THREE.CircleGeometry(1.5, 18).rotateX(-Math.PI / 2), (x, _, z) => Math.max(0, 1 - Math.hypot(x, z) / 1.5) ** 1.5 * 0.5),
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), lamps.length)
  const beams = low ? null : new THREE.InstancedMesh(
    fading(new THREE.ConeGeometry(1.5, 1, 14, 1, true).translate(0, -0.5, 0), (_, y) => (1 + y) ** 2 * 0.16),
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }), lamps.length)
  lamps.forEach(({ from, to }, i) => {
    a.set(...from)
    b.set(...to)
    const length = a.distanceTo(b)
    turn.setFromUnitVectors(UP, size.subVectors(a, b).normalize())
    heads.setMatrixAt(i, matrix.compose(a, turn, size.set(1, 1, 1)))
    beams?.setMatrixAt(i, matrix.compose(a, turn, size.set(1, length, 1)))
    pools.setMatrixAt(i, matrix.compose(b, turn.identity(), size.set(1, 1, 1)))
  })

  yield
  const points = strings(tier).flatMap(line => (low ? line.filter((_, i) => i % 2 === 1) : line.slice(1, -1)))
  const bulbs = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.075, low ? 0 : 1), new THREE.MeshBasicMaterial(), points.length)
  points.forEach((point, i) => {
    bulbs.setMatrixAt(i, matrix.makeTranslation(point[0], point[1] - 0.09, point[2]))
    bulbs.setColorAt(i, colour.set(bulbColour(i)))
  })

  yield
  const noteCount = low ? 8 : 18
  const tops = stackTops()
  const notePlaces = new Float32Array(noteCount * 3)
  const noteTints = new Float32Array(noteCount * 3)
  for (let i = 0; i < noteCount; i++) colour.setHSL((i * 0.19) % 1, 0.7, 0.68).toArray(noteTints, i * 3)
  const noteShape = new THREE.BufferGeometry()
  noteShape.setAttribute('position', new THREE.BufferAttribute(notePlaces, 3))
  noteShape.setAttribute('color', new THREE.BufferAttribute(noteTints, 3))
  const notes = new THREE.Points(noteShape, new THREE.PointsMaterial({ map: noteTexture(), size: 0.62, vertexColors: true, alphaTest: 0.4, transparent: false }))

  const flyCount = low ? 0 : tier === 'mid' ? 18 : 34
  const flyHomes = Array.from({ length: flyCount }, (_, i) => {
    const [x, z] = spot(44 + ((i * 7.3) % 19), ((i * 0.37) % 1 - 0.5) * 0.62)
    return [x, 0.7 + ((i * 0.61) % 1) * 1.8, z]
  })
  const flyPlaces = new Float32Array(flyCount * 3)
  const flyShape = new THREE.BufferGeometry()
  flyShape.setAttribute('position', new THREE.BufferAttribute(flyPlaces, 3))
  const flies = flyCount
    ? new THREE.Points(flyShape, new THREE.PointsMaterial({ map: dotTexture(), size: 0.3, color: '#d8ff7a', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))
    : null

  for (const mesh of [heads, pools, beams, bulbs, notes, flies]) {
    if (!mesh) continue
    mesh.frustumCulled = false
    mesh.matrixAutoUpdate = false
    group.add(mesh)
  }
  heads.name = 'music lamps'
  bulbs.name = 'music string lights'

  const leave = options.gather
    ? [
      options.gather(FLOOR.at, FLOOR.radius * 0.8, low ? 4 : 8, 'stand', stageLook()),
      options.gather(spot(49.6, -0.02), 2.6, low ? 2 : 4, 'sit', stageLook()),
    ]
    : []

  const sign: Tag = { text: 'open-air theatre', at: new THREE.Vector3(SPEAKERS.x, 9.6, SPEAKERS.z), kind: 'place', reach: 90 }
  const deskAt = spot(DESK.r - 0.2)
  const look = stageLook()
  let seat: Point = CUSHIONS[0]
  const emote = (index: number) => {
    player.emote = index
    player.emoteAt = stage.time
    stage.bus.emit('emote', { index })
  }
  const offers: Record<'listen' | 'pick' | 'dance' | 'sit', Prompt> = {
    listen: {
      text: 'listen', distance: 0,
      run() {
        engine.listen(true)
        stage.bus.emit('say', { text: 'thirty-second previews, straight from apple.', tone: 'plain' })
      },
    },
    pick: { text: 'pick a song', distance: 0, run: openPanel },
    dance: { text: 'dance', distance: 0, run: () => emote(DANCE) },
    sit: {
      text: 'sit', distance: 0,
      run() {
        stage.place(seat, look)
        emote(SIT)
      },
    },
  }
  const offer = (which: keyof typeof offers, distance: number) => {
    offers[which].distance = distance
    stage.offer(offers[which])
  }

  /** What there is to do from where the player stands. */
  const prompts = (hearing: boolean) => {
    const { x, z } = player.position
    const toStage = Math.hypot(x - SPEAKERS.x, z - SPEAKERS.z)
    if (toStage > 40 || !player.enabled || player.riding) return
    const toDesk = Math.hypot(x - deskAt[0], z - deskAt[1])
    const toFloor = Math.hypot(x - FLOOR.at[0], z - FLOOR.at[1])
    if (!hearing) {
      if (toStage < 30) offer('listen', Math.max(0.6, Math.min(toStage, toDesk, toFloor) * 0.5))
    } else if (toDesk < 2.8) offer('pick', toDesk)
    else if (toFloor < FLOOR.radius && player.emote !== DANCE) offer('dance', 1 + toFloor * 0.4)
    if (player.seated || player.emote === SIT) return
    let nearest = 1.5
    for (const cushion of CUSHIONS) {
      const far = Math.hypot(x - cushion[0], z - cushion[1])
      if (far >= nearest) continue
      nearest = far
      seat = cushion
    }
    if (nearest < 1.5) offer('sit', nearest)
  }

  /** Lamps, pools and beams take the song's level; each drifts slowly through the colours, never jumping. */
  const light = (beat: number) => {
    const night = 0.3 + 0.7 * air.night
    const drift = stage.still ? 0 : stage.time * 0.018
    for (let i = 0; i < lamps.length; i++) {
      const own = stage.still ? 1 : 0.8 + 0.2 * Math.sin(stage.time * 0.7 + i * 1.9)
      const power = (0.42 + 0.58 * beat) * own
      colour.setHSL((i / lamps.length + drift) % 1, 0.78, 0.52)
      heads.setColorAt(i, tint.copy(colour).multiplyScalar(0.5 + power))
      pools.setColorAt(i, tint.copy(colour).multiplyScalar(power * night * 1.5))
      beams?.setColorAt(i, tint.copy(colour).multiplyScalar(power * air.night * (1 - 0.5 * air.rain)))
    }
    for (const mesh of [heads, pools, beams]) if (mesh?.instanceColor) mesh.instanceColor.needsUpdate = true
    ;(bulbs.material as THREE.MeshBasicMaterial).color.setScalar(0.55 + 1.25 * air.night)
  }

  const drift = (beat: number, sounding: boolean) => {
    const show = sounding && !stage.still
    for (let i = 0; i < noteCount; i++) {
      const life = (stage.time * (0.16 + (i % 5) * 0.018) + i * 0.377) % 1
      const from = tops[i % tops.length]
      const sway = Math.sin(life * 5 + i * 2.3)
      notePlaces[i * 3] = from[0] + sway * 0.5 + air.wind.x * air.wind.power * life * 2.4 + ((i * 0.73) % 1 - 0.5)
      notePlaces[i * 3 + 1] = show ? from[1] + life * (3.4 + beat) : -60
      notePlaces[i * 3 + 2] = from[2] + Math.cos(life * 4 + i) * 0.5 + air.wind.z * air.wind.power * life * 2.4 + ((i * 0.41) % 1 - 0.5)
    }
    noteShape.getAttribute('position').needsUpdate = true
    if (!flies) return
    const out = air.night * (1 - Math.min(1, air.rain * 3))
    flies.visible = out > 0.3
    if (!flies.visible) return
    const time = stage.still ? 0 : stage.time
    ;(flies.material as THREE.PointsMaterial).opacity = out * (stage.still ? 0.7 : 0.75 + 0.25 * Math.sin(time * 1.3))
    for (let i = 0; i < flyCount; i++) {
      const home = flyHomes[i]
      flyPlaces[i * 3] = home[0] + Math.sin(time * 0.31 + i * 1.7) * 1.6
      flyPlaces[i * 3 + 1] = home[1] + Math.sin(time * 0.47 + i * 2.9) * 0.5
      flyPlaces[i * 3 + 2] = home[2] + Math.cos(time * 0.27 + i * 1.3) * 1.6
    }
    flyShape.getAttribute('position').needsUpdate = true
  }

  // Coloured and placed from the start: the shaders readied after this are then the ones drawn, and nothing waits at the world's origin.
  light(0)
  drift(0, false)

  let told = false
  let since = 1
  const billboard = (delta: number, far: number) => {
    since += delta
    if (since < (far < 60 ? 0.5 : 2)) return
    since = 0
    const { playing, trouble } = engine.view()
    const track = playing ? engine.shelf.get(playing.track) : undefined
    const note = trouble === 'off' ? 'the desk is closed' : trouble === 'busy' ? 'apple is busy' : trouble ? 'no word from apple' : 'tuning up'
    board.show(track, playing?.by ?? '', note, engine.progress())
    sign.text = track ? `on now: ${shortTitle(track.title).toLowerCase()}` : 'open-air theatre'
  }

  return {
    engine,
    update(delta) {
      engine.step(delta)
      const view = engine.view()
      const hearing = view.hearing !== 'off'
      const playing = !view.trouble && !!view.playing
      if (hearing && view.trouble && !told) {
        told = true
        stage.bus.emit('say', { text: view.trouble === 'off' ? 'the music is switched off for now.' : view.trouble === 'busy' ? 'apple is busy. the songs we know still play.' : "the speakers can't reach apple. the crickets will cover.", tone: 'plain' })
      } else if (!view.trouble) told = false
      const far = Math.hypot(camera.position.x - SPEAKERS.x, camera.position.z - SPEAKERS.z)
      group.visible = far < SEEN && !indoors.hidden
      if (!group.visible) return
      prompts(hearing)
      if (far < sign.reach) stage.tags.push(sign)
      if (far > NEAR) return
      const beat = engine.beat()
      if (playing && far < 60) options.dance?.(beat)
      billboard(delta, far)
      light(beat)
      drift(beat, !view.trouble)
    },
    dispose() {
      for (const go of leave) go()
      board.dispose()
      endEngine(stage)
    },
  }
}
