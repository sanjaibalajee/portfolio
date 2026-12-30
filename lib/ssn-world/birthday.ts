import * as THREE from 'three'
import { givesContact, isRude } from '../ssn-live/manners'
import type { Social } from '../ssn-live/social'
import { createBursts, type Bursts } from './festival-bursts'
import { AVENUE, AVENUE_TURN, TERRACE } from './landmark-terrace'
import { TOWER } from './places'
import type { Stage, System } from './stage'
import type { Point } from './types'

/**
 * Birthday celebrations at Vama Sundari Park Clock Tower: a table with a two-tier cake, flickering candles,
 * floating balloons, confetti bursts and sky lights, synced across everyone on campus over a shared shelf.
 */

/** Shared shelf key. Common room uses 0-4, blows 5, backseat 6, games 8-14 and festival 15. */
export const BIRTHDAY_SHELF = 7
const VERSION = 1
export const PARTY_DURATION = 300
export const MAX_BIRTHDAY_NAME = 24
export const PARK_RADIUS = 42

export type BirthdayStage = 'none' | 'lit' | 'blown' | 'cut'
const STAGES: readonly BirthdayStage[] = ['none', 'lit', 'blown', 'cut']

export type BirthdayState = {
  stage: Exclude<BirthdayStage, 'none'>
  name: string
  startedAt: number
  pops: number
}

/** Right on the Clock Tower upper terrace facing down the avenue in Vama Sundari Park. */
export const BIRTHDAY_TABLE: Point = [TOWER[0] + AVENUE[0] * 10.6, TOWER[1] + AVENUE[1] * 10.6]
export const BIRTHDAY_STAND: { at: Point; look: Point } = {
  at: [TOWER[0] + AVENUE[0] * 13.0, TOWER[1] + AVENUE[1] * 13.0],
  look: BIRTHDAY_TABLE,
}

const CONFETTI_COLOURS = ['#ff5a7e', '#ffcf4a', '#38cfb0', '#9b72ff', '#ff8c42', '#5c92ff']
const BALLOON_COLOURS = ['#ff5a7e', '#ffcf4a', '#38cfb0', '#9b72ff', '#ff8c42', '#5c92ff']

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export function cleanBirthdayName(raw: string): { name: string; error: null } | { name: null; error: string } {
  const cleaned = raw
    .slice(0, MAX_BIRTHDAY_NAME * 4)
    .replace(/[\s\u2028\u2029]+/gu, ' ')
    .replace(/[\p{C}]/gu, '')
    .normalize('NFC')
    .trim()
  if (!cleaned) return { name: '', error: null }
  if (Array.from(cleaned).length > MAX_BIRTHDAY_NAME) {
    return { name: null, error: `keep the name under ${MAX_BIRTHDAY_NAME} letters` }
  }
  if (isRude(cleaned) || givesContact(cleaned)) {
    return { name: null, error: 'not that name. try another' }
  }
  return { name: cleaned, error: null }
}

/** Fits cleanly inside SHELF_SIZE (64 bytes): 8-byte header + up to 32 bytes of UTF-8 name. */
export function packBirthday(state: BirthdayState | null): Uint8Array {
  if (!state) return new Uint8Array([VERSION, 0, 0, 0, 0, 0, 0, 0])
  const encoded = encoder.encode(state.name)
  let length = Math.min(32, encoded.length)
  // Avoid slicing through the middle of a multi-byte UTF-8 sequence.
  while (length > 0 && length < encoded.length && (encoded[length] & 0xc0) === 0x80) length--
  const out = new Uint8Array(8 + length)
  const view = new DataView(out.buffer)
  out[0] = VERSION
  out[1] = STAGES.indexOf(state.stage)
  out[2] = state.pops & 255
  view.setUint32(3, Math.max(0, Math.floor(state.startedAt / 1000)))
  out[7] = length
  out.set(encoded.subarray(0, length), 8)
  return out
}

export function unpackBirthday(bytes: Uint8Array, nowMs: number): BirthdayState | null {
  if (bytes.length < 8 || bytes[0] !== VERSION) return null
  const stage = STAGES[bytes[1]]
  if (!stage || stage === 'none') return null
  const pops = bytes[2]
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const startedAt = view.getUint32(3) * 1000
  const length = bytes[7]
  if (length > 32 || bytes.length < 8 + length) return null
  if (!startedAt || nowMs - startedAt > PARTY_DURATION * 1000 || startedAt - nowMs > 60_000) return null
  const rawName = decoder.decode(bytes.subarray(8, 8 + length))
  const checked = cleanBirthdayName(rawName)
  return {
    stage,
    name: checked.error === null ? checked.name : '',
    startedAt,
    pops,
  }
}

type Balloon = { group: THREE.Group; baseY: number; phase: number; sway: number }
type Flame = { mesh: THREE.Mesh; baseY: number; phase: number }

type CakeProp = {
  root: THREE.Group
  flames: Flame[]
  light: THREE.PointLight | null
  slice: THREE.Group
  balloons: Balloon[]
  setStage: (stage: Exclude<BirthdayStage, 'none'>) => void
  animate: (time: number, still: boolean) => void
  dispose: () => void
}

function buildCakeProp(stage: Stage): CakeProp {
  const root = new THREE.Group()
  root.name = 'birthday-vama-sundari'
  const [tx, tz] = BIRTHDAY_TABLE
  const ty = TERRACE.top
  root.position.set(tx, ty, tz)
  root.rotation.y = Math.PI / 2 - AVENUE_TURN

  const geometries: THREE.BufferGeometry[] = []
  const materials: THREE.Material[] = []
  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    geometries.push(geo)
    return geo
  }
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    materials.push(mat)
    return mat
  }
  const lambert = (color: string, extra?: THREE.MeshLambertMaterialParameters) =>
    trackMat(new THREE.MeshLambertMaterial({ color, ...extra }))

  // Table legs and tabletop with festive tablecloth.
  const legGeo = trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 0.78, 8))
  const legMat = lambert('#6b4b2f')
  for (const [lx, lz] of [[-0.58, -0.34], [0.58, -0.34], [-0.58, 0.34], [0.58, 0.34]]) {
    const leg = new THREE.Mesh(legGeo, legMat)
    leg.position.set(lx, 0.39, lz)
    root.add(leg)
  }
  const cloth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.36, 0.16, 0.88)), lambert('#f7f1e3'))
  cloth.position.set(0, 0.76, 0)
  root.add(cloth)
  const trim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.38, 0.035, 0.9)), lambert('#ffcf4a'))
  trim.position.set(0, 0.69, 0)
  root.add(trim)

  // Golden cake stand.
  const standMat = lambert('#e6b84c')
  const standFoot = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.16, 0.1, 14)), standMat)
  standFoot.position.set(0, 0.89, 0)
  root.add(standFoot)
  const standTop = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.34, 0.32, 0.03, 20)), standMat)
  standTop.position.set(0, 0.955, 0)
  root.add(standTop)

  // Two-tier frosted cake with chocolate drip collar and colorful sprinkles.
  const tier1 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.29, 0.17, 22)), lambert('#fff4df'))
  tier1.position.set(0, 1.055, 0)
  root.add(tier1)
  const drip1 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.286, 0.286, 0.04, 22)), lambert('#6e3b28'))
  drip1.position.set(0, 1.125, 0)
  root.add(drip1)

  const tier2 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.19, 0.195, 0.14, 20)), lambert('#ff9ebb'))
  tier2.position.set(0, 1.21, 0)
  root.add(tier2)
  const frostingTop = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.196, 0.196, 0.028, 20)), lambert('#fff7ef'))
  frostingTop.position.set(0, 1.275, 0)
  root.add(frostingTop)

  // Sprinkles around the top edge.
  const dotGeo = trackGeo(new THREE.SphereGeometry(0.016, 6, 6))
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2
    const dot = new THREE.Mesh(dotGeo, lambert(CONFETTI_COLOURS[i % CONFETTI_COLOURS.length]))
    dot.position.set(Math.cos(a) * 0.16, 1.292, Math.sin(a) * 0.16)
    root.add(dot)
  }

  // Five birthday candles and flickering flames.
  const candleGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.12, 8))
  const flameGeo = trackGeo(new THREE.ConeGeometry(0.016, 0.048, 8))
  const flameMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ffdf6b' }))
  const flames: Flame[] = []
  const candleSpots: [number, number][] = [[0, 0], [0.075, 0.055], [-0.075, 0.055], [0.065, -0.065], [-0.065, -0.065]]
  candleSpots.forEach(([cx, cz], i) => {
    const candle = new THREE.Mesh(candleGeo, lambert(CONFETTI_COLOURS[i % CONFETTI_COLOURS.length]))
    candle.position.set(cx, 1.345, cz)
    root.add(candle)
    const flame = new THREE.Mesh(flameGeo, flameMat)
    flame.position.set(cx, 1.43, cz)
    root.add(flame)
    flames.push({ mesh: flame, baseY: 1.43, phase: i * 1.3 })
  })

  // Soft warm glow from the candles on mid/high tier.
  const light = stage.tier === 'low' ? null : new THREE.PointLight('#ffbe55', 2.4, 9, 1.6)
  if (light) {
    light.position.set(0, 1.55, 0)
    root.add(light)
  }

  // Plate with a freshly cut slice of cake (shown once the cake is cut).
  const slice = new THREE.Group()
  const plate = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.09, 0.015, 14)), lambert('#f5f5f2'))
  plate.position.set(0.45, 0.85, 0.1)
  slice.add(plate)
  const wedge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.09, 0.08, 0.12)), lambert('#fff1d6'))
  wedge.position.set(0.45, 0.898, 0.1)
  wedge.rotation.y = 0.4
  slice.add(wedge)
  const icing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.092, 0.022, 0.122)), lambert('#ff9ebb'))
  icing.position.set(0.45, 0.945, 0.1)
  icing.rotation.y = 0.4
  slice.add(icing)
  slice.visible = false
  root.add(slice)

  // Two helium balloon clusters tethered on either side of the table.
  const balloonGeo = trackGeo(new THREE.SphereGeometry(0.17, 12, 10))
  balloonGeo.scale(0.88, 1.12, 0.88)
  const knotGeo = trackGeo(new THREE.ConeGeometry(0.028, 0.04, 6))
  const stringMat = lambert('#e6e2d8')
  const balloons: Balloon[] = []
  const clusters: [number, number, number, number][] = [
    [-0.78, 2.05, -0.22, 0],
    [-0.96, 2.32, 0.04, 1],
    [-0.68, 2.48, 0.18, 2],
    [0.78, 2.1, -0.2, 3],
    [0.96, 2.36, 0.06, 4],
    [0.68, 2.5, 0.2, 5],
  ]
  for (const [bx, by, bz, idx] of clusters) {
    const group = new THREE.Group()
    group.position.set(bx, by, bz)
    const body = new THREE.Mesh(balloonGeo, lambert(BALLOON_COLOURS[idx % BALLOON_COLOURS.length]))
    group.add(body)
    const knot = new THREE.Mesh(knotGeo, lambert(BALLOON_COLOURS[idx % BALLOON_COLOURS.length]))
    knot.position.set(0, -0.2, 0)
    group.add(knot)
    const stringHeight = Math.max(0.4, by - 0.85)
    const string = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.004, 0.004, stringHeight, 4)), stringMat)
    string.position.set(0, -0.2 - stringHeight / 2, 0)
    group.add(string)
    root.add(group)
    balloons.push({ group, baseY: by, phase: idx * 1.1, sway: (idx % 2 ? 1 : -1) * 0.08 })
  }

  stage.scene.add(root)

  return {
    root,
    flames,
    light,
    slice,
    balloons,
    setStage(next) {
      const lit = next === 'lit'
      for (const flame of flames) flame.mesh.visible = lit
      if (light) light.visible = lit
      slice.visible = next === 'cut'
    },
    animate(time, still) {
      if (still) return
      for (const flame of flames) {
        if (!flame.mesh.visible) continue
        const flicker = 0.86 + Math.sin(time * 16 + flame.phase) * 0.14 + Math.cos(time * 27 + flame.phase) * 0.08
        flame.mesh.scale.set(1, flicker, 1)
        flame.mesh.position.y = flame.baseY + (flicker - 1) * 0.015
      }
      if (light && light.visible) light.intensity = 2.2 + Math.sin(time * 13) * 0.25
      for (const balloon of balloons) {
        balloon.group.position.y = balloon.baseY + Math.sin(time * 1.7 + balloon.phase) * 0.07
        balloon.group.rotation.z = Math.sin(time * 1.3 + balloon.phase) * balloon.sway
      }
    },
    dispose() {
      root.removeFromParent()
      for (const geo of geometries) geo.dispose()
      for (const mat of materials) mat.dispose()
    },
  }
}

export type Birthday = System & {
  readonly active: BirthdayState | null
  readonly spot: { at: Point; look: Point }
  nearPark: () => boolean
  start: (name: string) => { ok: true } | { ok: false; error: string }
  advance: () => void
  end: () => void
}

export type BirthdayOptions = {
  social: () => Social | null
  busy?: () => boolean
}

export function createBirthday(stage: Stage, { social, busy = () => false }: BirthdayOptions): Birthday {
  const { player, bus } = stage
  let attached: Social | null = null
  let stops: (() => void)[] = []
  let active: BirthdayState | null = null
  let prop: CakeProp | null = null
  let bursts: Bursts | null = null
  let lastPopAt = -10

  const tagAt = new THREE.Vector3(BIRTHDAY_TABLE[0], TERRACE.top + 2.65, BIRTHDAY_TABLE[1])
  const cakeAt = new THREE.Vector3(BIRTHDAY_TABLE[0], TERRACE.top + 1.2, BIRTHDAY_TABLE[1])
  const nearPark = () => Math.hypot(player.position.x - TOWER[0], player.position.z - TOWER[1]) <= PARK_RADIUS

  const ensureBursts = () => {
    if (!bursts) {
      bursts = createBursts(stage)
      bursts.prepare('powder')
      bursts.prepare('light')
    }
    return bursts
  }

  const shower = (skyLights: boolean) => {
    const fx = ensureBursts()
    const [tx, tz] = BIRTHDAY_TABLE
    const baseY = TERRACE.top + 1.3
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + (stage.time % 1)
      const colour = CONFETTI_COLOURS[(i + Math.floor(stage.time * 3)) % CONFETTI_COLOURS.length]
      fx.powder(tx + Math.cos(a) * 1.1, baseY + 0.4, tz + Math.sin(a) * 1.1, colour)
    }
    if (skyLights) {
      const [ax, az] = AVENUE
      for (let i = 0; i < 2; i++) {
        const side = i === 0 ? -24 : 24
        const colour = CONFETTI_COLOURS[(Math.floor(stage.time) + i * 2) % CONFETTI_COLOURS.length]
        fx.light(TOWER[0] - ax * 70 - az * side, 42 + i * 8, TOWER[1] - az * 70 + ax * side, colour, 20)
      }
    }
  }

  const clearProp = () => {
    prop?.dispose()
    prop = null
  }

  const apply = (next: BirthdayState | null, announce: boolean, who?: string) => {
    const previous = active
    active = next
    if (!next) {
      clearProp()
      return
    }
    prop ??= buildCakeProp(stage)
    prop.setStage(next.stage)

    const label = next.name ? next.name : 'somebody'
    const startedFresh = !previous || previous.startedAt !== next.startedAt || previous.name !== next.name
    const stageChanged = !previous || previous.stage !== next.stage
    const popped = !!previous && !startedFresh && next.pops !== previous.pops

    if (startedFresh && announce) {
      shower(true)
      bus.emit('birthday')
      bus.emit('crowd', { mood: 'cheer' })
      const line = next.name
        ? `happy birthday ${next.name}. cake is out at vama sundari park clock tower`
        : 'birthday cake is out at vama sundari park clock tower'
      if (nearPark()) bus.emit('say', { text: line, tone: 'good' })
      else bus.emit('news', { text: line })
    } else if (stageChanged && announce) {
      if (next.stage === 'blown') {
        shower(true)
        bus.emit('crowd', { mood: 'cheer' })
        if (nearPark()) bus.emit('say', { text: `${who ? `${who} ` : ''}blew out the candles for ${label}. make a wish`, tone: 'good' })
      } else if (next.stage === 'cut') {
        shower(false)
        bus.emit('birthday')
        bus.emit('crowd', { mood: 'cheer' })
        if (nearPark()) bus.emit('say', { text: `cake is cut for ${label}. grab a slice`, tone: 'good' })
      }
    } else if (popped && announce) {
      shower(false)
      if (nearPark()) bus.emit('sound', { kind: 'crunch', at: cakeAt })
    }
  }

  const write = (next: BirthdayState | null) => {
    if (attached?.together) attached.setShelf(BIRTHDAY_SHELF, packBirthday(next))
  }

  const hear = (key: number, bytes: Uint8Array, from: number) => {
    if (key !== BIRTHDAY_SHELF) return
    const person = from > 0 ? attached?.people().find(({ id }) => id === from) : null
    if (person && attached?.isMuted(person.ref)) return
    const parsed = unpackBirthday(bytes, stage.now())
    // Ignore stale/older state if we already have a newer party running.
    if (parsed && active && parsed.startedAt < active.startedAt) return
    apply(parsed, from > 0, person?.name)
  }

  const attach = () => {
    const next = social()
    if (next === attached) return
    for (const stop of stops) stop()
    attached = next
    stops = next ? [next.onShelf(hear)] : []
    const existing = next?.shelf(BIRTHDAY_SHELF)
    if (existing) apply(unpackBirthday(existing, stage.now()), false)
  }

  const openSheet = () => {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('ssn-open', { detail: 'birthday' }))
  }

  const start = (rawName: string): { ok: true } | { ok: false; error: string } => {
    const checked = cleanBirthdayName(rawName)
    if (checked.error !== null) return { ok: false, error: checked.error }
    const next: BirthdayState = {
      stage: 'lit',
      name: checked.name,
      startedAt: stage.now(),
      pops: 0,
    }
    apply(next, true)
    write(next)
    return { ok: true }
  }

  const advance = () => {
    if (!active) return openSheet()
    if (active.stage === 'lit') {
      const next: BirthdayState = { ...active, stage: 'blown' }
      apply(next, true)
      write(next)
    } else if (active.stage === 'blown') {
      const next: BirthdayState = { ...active, stage: 'cut' }
      apply(next, true)
      write(next)
    } else {
      if (stage.time - lastPopAt < 2.2) return
      lastPopAt = stage.time
      const next: BirthdayState = { ...active, pops: (active.pops + 1) & 255 }
      apply(next, true)
      write(next)
      bus.emit('say', { text: active.name ? `happy birthday ${active.name}` : 'happy birthday', tone: 'good' })
    }
  }

  const end = () => {
    apply(null, false)
    write(null)
  }

  return {
    get active() {
      return active
    },
    spot: BIRTHDAY_STAND,
    nearPark,
    start,
    advance,
    end,
    update() {
      attach()
      if (active && stage.now() - active.startedAt > PARTY_DURATION * 1000) {
        apply(null, false)
      }
      prop?.animate(stage.time, stage.still)
      bursts?.update()

      if (active) {
        stage.tags.push({
          text: active.name ? `happy birthday, ${active.name}` : 'happy birthday',
          at: tagAt,
          kind: 'goal',
          reach: 85,
        })
      }

      if (!player.enabled || player.riding || player.seated || busy()) return
      if (!nearPark()) return

      const fromTable = Math.hypot(player.position.x - BIRTHDAY_TABLE[0], player.position.z - BIRTHDAY_TABLE[1])
      if (active && fromTable <= 5.5) {
        const text = active.stage === 'lit' ? 'blow out the candles' : active.stage === 'blown' ? 'cut the cake' : 'grab a slice & pop confetti'
        stage.offer({ text, distance: fromTable, run: advance })
      } else {
        // Keep distance at 12 so benches, coffees and the confession board still win when standing beside them.
        const text = active
          ? active.name ? `join ${active.name}'s birthday` : 'join the birthday'
          : 'celebrate a birthday'
        stage.offer({ text, distance: 12, run: openSheet })
      }
    },
    dispose() {
      for (const stop of stops) stop()
      clearProp()
      bursts?.dispose()
      bursts = null
    },
  }
}
