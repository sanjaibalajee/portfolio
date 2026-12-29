import * as THREE from 'three'
import { createBook } from '../ssn-live/confession-book'
import { MOST_SLIPS } from '../ssn-live/confessions'
import { CONFESS } from './fun-place'
import type { People } from './people'
import { confessed } from './people-rhythm'
import type { Stage, Tag } from './stage'
import type { Point } from './types'

/**
 * The confession board: two old classroom doors, hinged and stood up as a screen by the clock tower, with a red box to drop
 * yours in and a pen on a string. They are bare until somebody confesses, and then fill up with folded slips. One mesh and one painted sheet, so one draw call; how much
 * of the mesh is drawn says how many slips are up.
 */
const SHEET = [512, 256] as const
type Cell = readonly [x: number, y: number, w: number, h: number]
type Vec = readonly [number, number, number]

/** Plain colours, each a square on the sheet. */
const PAINT = { door: '#4d7f8c', panel: '#3f6c79', edge: '#2f5059', wood: '#7a5a3a', box: '#b5322a', shade: '#1c1a18', brass: '#c9a24a', string: '#ddd5c0', pen: '#2f5fc8', pin: '#d8433a', pinned: '#2c8a52', steel: '#aab2b6' } as const
type Paint = keyof typeof PAINT
const PAINTS = Object.keys(PAINT) as Paint[]
const swatch = (paint: Paint): Cell => [PAINTS.indexOf(paint) * 16 + 4, 244, 8, 8]
const TITLE: Cell = [0, 0, 384, 72]
const RULES: Cell = [384, 0, 128, 96]
const SLOT: Cell = [384, 96, 128, 48]
const PLATE: Cell = [384, 144, 128, 32]
const PAPERS = ['#fdfaf0', '#f6ecc8', '#f3d9d9', '#dbe8f0', '#fdfaf0', '#e4efd8'] as const
const paperCell = (i: number): Cell => [(i % 3) * 128, 72 + Math.floor(i / 3) * 80, 124, 76]

const HAND = '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive'

function paintSheet() {
  const canvas = document.createElement('canvas')
  ;[canvas.width, canvas.height] = SHEET
  const c = canvas.getContext('2d')
  if (c) {
    c.fillStyle = PAINT.door
    c.fillRect(0, 0, ...SHEET)
    PAINTS.forEach((paint, i) => {
      c.fillStyle = PAINT[paint]
      c.fillRect(i * 16, 240, 16, 16)
    })
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    const card = ([x, y, w, h]: Cell, paper: string, ink: string, lines: readonly (readonly [string, number, number])[]) => {
      c.fillStyle = paper
      c.fillRect(x, y, w, h)
      c.fillStyle = ink
      for (const [text, down, size] of lines) {
        c.font = `700 ${size}px ${HAND}`
        c.fillText(text, x + w / 2, y + h * down, w - 10)
      }
    }
    card(TITLE, '#f1ead6', '#a8281f', [['confessions', 0.42, 46], ['nobody signs. everybody reads', 0.84, 15]])
    card(RULES, '#fdfaf0', '#23211d', [['no names.', 0.24, 19], ['not even', 0.5, 19], ['yours', 0.76, 19]])
    card(SLOT, PAINT.box, '#fff3d6', [['in here', 0.5, 24]])
    card(PLATE, '#e9e4d2', '#23211d', [['room 204', 0.54, 18]])
    // Handwriting, from too far off to read. The words are in the panel.
    PAPERS.forEach((paper, i) => {
      const [x, y, w, h] = paperCell(i)
      c.fillStyle = paper
      c.fillRect(x, y, w, h)
      c.fillStyle = 'rgb(0 0 0 / .07)'
      c.fillRect(x, y + h / 2, w, 2)
      c.strokeStyle = i % 2 ? '#2b3f7a' : '#33302b'
      c.lineWidth = 2.4
      for (let line = 0; line < 3 + (i % 2); line++) {
        const [top, length] = [y + 14 + line * 15, w * (line === 2 + (i % 2) ? 0.45 : 0.8)]
        c.beginPath()
        for (let step = 0; step <= length; step += 3) c.lineTo(x + 10 + step, top + Math.sin(step * 0.9 + i * 2 + line) * (Math.sin(step * 0.31 + line * 3 + i) > -0.7 ? 3.4 : 0))
        c.stroke()
      }
    })
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return map
}

/** Collects flat pieces: across, up, and out towards the reader. */
class Sheets {
  private position: number[] = []
  private normal: number[] = []
  private uv: number[] = []

  get corners() {
    return this.position.length / 3
  }

  /** From the bottom left, going round to the right. */
  quad(a: Vec, b: Vec, c: Vec, d: Vec, [x, y, w, h]: Cell) {
    const [u, v] = [b.map((n, i) => n - a[i]), d.map((n, i) => n - a[i])]
    const out = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const long = Math.hypot(...out) || 1
    const ends = [[x, y + h], [x + w, y + h], [x + w, y], [x, y]].map(([px, py]) => [px / SHEET[0], 1 - py / SHEET[1]])
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.position.push(...[a, b, c, d][i])
      this.normal.push(...out.map(n => n / long))
      this.uv.push(...ends[i])
    }
  }

  /** `at` is the middle of the foot. The turn leans a door about its upright. */
  box(paint: Paint, at: Vec, [w, h, d]: Vec, turn = 0) {
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
    const p = (i: number, j: number, k: number): Vec => [at[0] + i * w / 2 * cos + k * d / 2 * sin, at[1] + (j + 1) * h / 2, at[2] - i * w / 2 * sin + k * d / 2 * cos]
    const cell = swatch(paint)
    this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), cell)
    this.quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1), cell)
    this.quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), cell)
    this.quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), cell)
    this.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), cell)
  }

  geometry() {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    return geometry
  }
}

const DOOR = { wide: 0.94, tall: 2.02, thick: 0.045, lean: 0.16 }
const chance = (n: number) => {
  const value = Math.sin(n * 91.7 + 4.1) * 43758.5453
  return value - Math.floor(value)
}

/** A point on the front of either door: which one, across from its middle, up, and off the wood. */
const onDoor = (side: number, across: number, up: number, off: number): Vec => {
  const turn = -side * DOOR.lean
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
  // The hinge between them is the furthest back, so the two face each other a little.
  const middle = [side * (DOOR.wide / 2) * cos, (DOOR.wide / 2) * Math.sin(DOOR.lean)]
  const out = off + DOOR.thick / 2
  return [middle[0] + across * cos + out * sin, up, middle[1] - across * sin + out * cos]
}

/** The first few, across and up, by hand: at the height of the eye, as a single one down by the hinges looks dropped. */
const FIRST_UP = [[0.36, 1.42], [-0.3, 1.5], [0.66, 1.24], [-0.32, 1.04], [0.26, 1.1], [-0.66, 1.52]] as const

/** Where every slip goes, in the order they go up: after the first few each as far as it can be from the ones before, so they spread and then crowd. */
function placeSlips() {
  // The title is already there.
  const taken = [-0.75, -0.45, -0.15, 0.15, 0.45, 0.75].map((x): [number, number] => [x, 1.86])
  return Array.from({ length: MOST_SLIPS }, (_, i) => {
    if (i < FIRST_UP.length) {
      taken.push([...FIRST_UP[i]])
      return FIRST_UP[i]
    }
    let best: [number, number, number] = [0, 0, -1]
    for (let k = 0; k < 14; k++) {
      const [x, y] = [(chance(i * 17 + k) * 2 - 1) * 0.82, 0.36 + chance(i * 31 + k * 3 + 0.5) * 1.3]
      // Not across the hinge, over the box or on the notice.
      if (Math.abs(x) < 0.12 || (x > 0.4 && y > 0.5 && y < 1.02) || (x < -0.5 && x > -0.9 && y > 1.0 && y < 1.3)) continue
      const near = Math.min(...taken.map(([tx, ty]) => Math.hypot(tx - x, (ty - y) * 1.3)))
      if (near > best[2]) best = [x, y, near]
    }
    if (best[2] < 0) best = [0.3 - (i % 5) * 0.14, 0.75, 0]
    taken.push([best[0], best[1]])
    return [best[0], best[1]] as const
  })
}

function build() {
  const s = new Sheets()
  const card = (side: number, across: number, up: number, off: number, w: number, h: number, cell: Cell, tilt = 0) => {
    const p = (i: number, j: number) => onDoor(side, across + (i * w) / 2 - (j * h * tilt) / 2, up + (j * h) / 2 + (i * w * tilt) / 2, off)
    s.quad(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), cell)
  }
  for (const side of [-1, 1]) {
    const turn = -side * DOOR.lean
    const [x, , z] = onDoor(side, 0, 0, -DOOR.thick / 2)
    s.box('door', [x, 0.05, z], [DOOR.wide, DOOR.tall, DOOR.thick], turn)
    // Two sunk panels to each, as on every classroom door there is.
    for (const [up, tall] of [[0.38, 0.5], [1.22, 0.98]]) {
      card(side, 0, up, 0.002, 0.74, tall, swatch('edge'))
      card(side, 0, up, 0.003, 0.71, tall - 0.03, swatch('panel'))
    }
    // A foot that keeps it up, and three hinges it shares.
    const [fx, , fz] = onDoor(side, side * 0.3, 0, 0)
    s.box('wood', [fx, 0, fz], [0.07, 0.06, 0.52], turn)
  }
  for (const up of [0.3, 1.05, 1.8]) s.box('steel', [0, up, 0.03], [0.05, 0.12, 0.02])
  // The handle and its bolt are still on the left one, and so is its number.
  s.box('brass', onDoor(-1, -0.4, 1.0, 0.02), [0.03, 0.16, 0.03])
  card(-1, 0.28, 0.17, 0.006, 0.2, 0.05, PLATE)

  // Across the top, over both.
  s.box('wood', [0, 2.06, 0.1], [2.02, 0.06, 0.2])
  s.quad([-0.86, 1.72, 0.202], [0.86, 1.72, 0.202], [0.86, 2.045, 0.202], [-0.86, 2.045, 0.202], TITLE)
  s.box('wood', [0, 1.71, 0.185], [1.76, 0.345, 0.03])
  card(-1, -0.23, 1.15, 0.008, 0.28, 0.21, RULES, 0.05)

  // The box: red, with a slot in its lid, and a ledge to write on.
  const [bx, , bz] = onDoor(1, 0.2, 0, 0.1)
  const turn = -DOOR.lean
  s.box('box', [bx, 0.6, bz], [0.42, 0.34, 0.2], turn)
  s.box('wood', [bx, 0.94, bz + 0.02], [0.48, 0.025, 0.27], turn)
  card(1, 0.2, 0.74, 0.203, 0.34, 0.128, SLOT)
  card(1, 0.2, 0.875, 0.203, 0.26, 0.022, swatch('shade'))
  // The pen, on its string because of what happened to the last one.
  const [px, py, pz] = [bx + 0.27, 0.95, bz + 0.13]
  const sag = (t: number): Vec => [px + Math.sin(t * Math.PI) * 0.05, py - t * 0.42, pz + 0.01]
  for (let i = 0; i < 6; i++) {
    const [a, b] = [sag(i / 6), sag((i + 1) / 6)]
    s.quad([b[0] - 0.004, b[1], b[2]], [b[0] + 0.004, b[1], b[2]], [a[0] + 0.004, a[1], a[2]], [a[0] - 0.004, a[1], a[2]], swatch('string'))
  }
  s.box('pen', [px, py - 0.56, pz + 0.01], [0.016, 0.15, 0.016], 0.4)

  const bare = s.corners
  placeSlips().forEach(([x, y], i) => {
    const side = x < 0 ? -1 : 1
    const [across, off, tilt] = [x - side * (DOOR.wide / 2), 0.006 + i * 0.0004, (chance(i * 7.7) - 0.5) * 0.36]
    const [w, h, curl] = [0.17 + chance(i * 3.1) * 0.05, 0.105 + chance(i * 5.3) * 0.02, 0.012 + chance(i * 2.9) * 0.03]
    const cell = paperCell(Math.floor(chance(i * 13.3) * PAPERS.length))
    // Folded once: flat above the crease, standing off the door below it.
    const p = (i: number, j: number, out: number) => onDoor(side, across + (i * w) / 2 - (j * h * tilt) / 2, y + (j * h) / 2 + (i * w * tilt) / 2, off + out)
    s.quad(p(-1, 0, 0.002), p(1, 0, 0.002), p(1, 1, 0), p(-1, 1, 0), [cell[0], cell[1], cell[2], cell[3] / 2])
    s.quad(p(-1, -1, curl), p(1, -1, curl), p(1, 0, 0.002), p(-1, 0, 0.002), [cell[0], cell[1] + cell[3] / 2, cell[2], cell[3] / 2])
    const pin = (dx: number, dy: number): Vec => onDoor(side, across - (h * 0.7 * tilt) / 2 + dx, y + h * 0.35 + dy, off + 0.008)
    s.quad(pin(-0.008, -0.008), pin(0.008, -0.008), pin(0.008, 0.008), pin(-0.008, 0.008), swatch(i % 3 ? 'pin' : 'pinned'))
  })
  return { geometry: s.geometry(), bare, each: (s.corners - bare) / MOST_SLIPS }
}

/** What people reading it come out with, over their shoulder: with a slip or two up, and with plenty. */
const FEW = ['same', 'i knew it', 'who wrote this', 'at least it is honest', 'somebody finally said it', 'i have one also. not today', 'somebody has to go next. not me']
const MUTTERS = [
  'same', 'i knew it', 'that is my handwriting', 'this one is about me', 'who wrote this', 'three people i know wrote this one', 'i did not write that. i want it noted',
  'at least it is honest', 'read the one on the left', 'i should not have laughed at that', 'somebody finally said it',
]
const PLENTY = 6
/** Where the readers stand: across and out from the board. */
const READERS: readonly Point[] = [[-0.35, 1.25], [0.55, 1.4]]
const SEEN = 26
/** How much of its own colour it gives back, as there is no lamp over it: enough to read by at night. */
const GLOW = { day: 0.2, night: 0.16 }
const OPEN = { reach: 2.7, some: 'read the confessions', none: 'be the first to confess', other: 'look at the confession board' }

export function createConfessionBoard(stage: Stage, endpoint: string, people: Pick<People, 'gather' | 'taken' | 'turns'>) {
  const { scene, camera, player, air, tier } = stage
  const { x, z, yaw } = CONFESS
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)]
  const place = (across: number, out: number) : Point => [x + across * cos + out * sin, z - across * sin + out * cos]
  const book = createBook(endpoint)

  const map = paintSheet()
  const material = new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: GLOW.day, side: THREE.DoubleSide })
  const { geometry, bare, each } = build()
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'confessions'
  mesh.position.set(x, stage.ground.heightAt(x, z), z)
  mesh.rotation.y = yaw
  mesh.castShadow = tier !== 'low'
  mesh.updateMatrixWorld()
  mesh.matrixAutoUpdate = false
  scene.add(mesh)

  const tag: Tag = { text: 'confessions', at: new THREE.Vector3(x, 2.5, z), kind: 'place', reach: 24 }
  const open = () => window.dispatchEvent(new CustomEvent('ssn-open', { detail: 'confess' }))
  const offer: { text: string; distance: number; run: () => void } = { text: OPEN.other, distance: 0, run: open }
  const pinUp = () => {
    const up = book.leaves.length
    geometry.setDrawRange(0, bare + Math.min(MOST_SLIPS, up) * each)
    confessed.slips = up
    offer.text = up ? OPEN.some : book.state === 'on' && book.mode !== 'off' && !book.hides ? OPEN.none : OPEN.other
  }
  pinUp()
  const forget = book.onChange(pinUp)

  /**
   * One or two people stop to read for a while, if there is anything to read, and somebody mutters. They come and go only while nobody is watching.
   * On a working day the crowd has a few of its own who read boards (people-rhythm.ts), and then nobody else is sent for.
   */
  const visit = { homes: [] as (() => void)[], until: 20, next: 0, count: 0, muttering: 0, line: 0, crowded: false, look: 0 }
  const mutter: Tag = { text: '', at: new THREE.Vector3(), kind: 'person', reach: 14 }
  const gaze = new THREE.Vector3()
  const watched = (away: number) => away < SEEN && camera.getWorldDirection(gaze).x * (x - camera.position.x) + gaze.z * (z - camera.position.z) > 0
  const arrive = () => {
    visit.count++
    visit.until = stage.time + 45 + chance(visit.count) * 40
    visit.next = stage.time + 4
    const party = tier === 'low' || visit.count % 2 || book.leaves.length < PLENTY ? 1 : 2
    visit.homes = READERS.slice(0, party).map(([across, out]) => people.gather(place(across, out), 0, 1, 'stand', [x, z]))
  }
  const leave = () => {
    visit.homes.forEach(home => home())
    visit.homes.length = 0
    visit.until = stage.time + 25 + chance(visit.count + 0.5) * 40
  }
  const readers = (away: number) => {
    if (stage.time > visit.look) {
      visit.look = stage.time + 1
      visit.crowded = people.turns().some(turn => turn.turn === 'board' && turn.x === x && turn.z === z)
      if (visit.crowded && visit.homes.length) leave()
    }
    if (!visit.crowded && stage.time > visit.until && !watched(away)) return visit.homes.length ? leave() : air.rain < 0.35 && book.leaves.length ? arrive() : undefined
    if (!(visit.homes.length || visit.crowded) || !book.leaves.length || away > mutter.reach) return
    if (stage.time > visit.next) {
      visit.next = stage.time + 9 + chance(visit.line + visit.count) * 8
      const [rx, rz] = place(...READERS[visit.line % (visit.homes.length || 1)])
      // They may still be on their way, or never have been free to come.
      visit.muttering = people.taken(rx, rz) ? stage.time + 3.2 : 0
      const lines = book.leaves.length < PLENTY ? FEW : MUTTERS
      mutter.text = lines[(visit.line++ * 5 + visit.count) % lines.length]
      mutter.at.set(rx, 1.95, rz)
    }
    if (stage.time < visit.muttering) stage.tags.push(mutter)
  }

  return {
    book,
    update() {
      const away = Math.hypot(camera.position.x - x, camera.position.z - z)
      mesh.visible = away < 130
      if (away > 130) {
        if (visit.homes.length) leave()
        return
      }
      material.emissiveIntensity = GLOW.day + air.night * GLOW.night
      if (away < 60) void book.refresh()
      readers(away)
      if (!player.enabled) return
      if (away < tag.reach) stage.tags.push(tag)
      const reach = Math.hypot(player.position.x - x, player.position.z - z)
      const out = (player.position.x - x) * sin + (player.position.z - z) * cos
      if (reach > OPEN.reach || out < 0 || player.riding) return
      offer.distance = reach
      stage.offer(offer)
    },
    dispose() {
      forget()
      confessed.slips = 0
      visit.homes.forEach(home => home())
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
      map.dispose()
    },
  }
}
export type ConfessionBoard = ReturnType<typeof createConfessionBoard>
