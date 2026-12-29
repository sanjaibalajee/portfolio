import * as THREE from 'three'
import { random } from './geo'
import type { Ground } from './ground'
import type { Kit } from './kit'
import { merged } from './props'
import { BOARDS, SHEET, SHEET_TALL, type Board } from './stalls-sheet'
import type { Forest } from './trees'
import type { Point } from './types'

/** Where something stands and which way its front faces: yaw 0 looks south, a quarter turn looks east. */
export type Spot = { x: number; z: number; yaw: number }
type Turn = { yaw?: number; pitch?: number; roll?: number }
type Colour = string
/** A piece of the painted sheet: left, top, width and height in pixels. */
export type Cell = readonly [number, number, number, number]

/** Things other parts of the world put beside a shop, in that shop's own frame (see Sketch). */
export const EXTRAS = {
  carrom: { shop: 'vishwas', u: -4.7, v: 3.3, yaw: 0.2 },
  bench: { shop: 'vishwas', u: 7.6, v: 3.2, yaw: -Math.PI / 2 },
  umbrellas: { shop: 'rishabs', u: 5.75, v: 1.5, yaw: 0 },
  dog: { shop: 'rishabs', u: -5.6, v: 6.3, yaw: 0.8 },
  puddle: { shop: 'rishabs', u: -6.3, v: 2.6, yaw: 0 },
  /** On the wall beside the shop, over the ledge. */
  xerox: { shop: 'vishwas', u: 5.4, v: -1.08, yaw: 0 },
  notices: [{ shop: 'rishabs', u: 7.2, v: 9.9, yaw: 0 }, { shop: 'vishwas', u: -5.6, v: 5.2, yaw: 0.4 }],
} as const

/** What gets collected for the parts a plain coloured box can't do: lettering, lights, glass, fans. */
export type Detail = {
  position: number[]
  uv: number[]
  lit: THREE.BufferGeometry[]
  glass: THREE.BufferGeometry[]
  fans: THREE.Vector3[]
  lamps: THREE.Vector3[]
}
export const createDetail = (): Detail => ({ position: [], uv: [], lit: [], glass: [], fans: [], lamps: [] })

const matrix = new THREE.Matrix4()
const corner = new THREE.Vector3()

/**
 * Draws in a shop's own frame: `u` runs along the frontage, `v` out towards the customers, `y` up.
 * Solid shapes go to the kit, footprints to the ground, and the fine parts to the detail, whichever of them is given.
 */
export class Sketch {
  constructor(readonly spot: Spot, private kit: Kit | null, readonly ground: Ground | null, private forest: Forest | null, private detail: Detail | null,
    /** Build with fewer, plainer pieces, for small machines. From five metres it should look the same. */
    readonly lean = false) {}

  point(u: number, v: number): Point {
    const [cos, sin] = [Math.cos(this.spot.yaw), Math.sin(this.spot.yaw)]
    return [this.spot.x + u * cos + v * sin, this.spot.z - u * sin + v * cos]
  }

  /** A smaller frame inside this one, for a chair or a cycle that is built facing its own way. */
  at(u: number, v: number, yaw = 0) {
    const [x, z] = this.point(u, v)
    return new Sketch({ x, z, yaw: this.spot.yaw + yaw }, this.kit, this.ground, this.forest, this.detail, this.lean)
  }

  private turn({ yaw = 0, pitch, roll }: Turn) {
    return { yaw: yaw + this.spot.yaw, pitch, roll }
  }

  /** `y` is the underside. */
  box(colour: Colour, u: number, y: number, v: number, w: number, h: number, d: number, turned: Turn = {}) {
    const [x, z] = this.point(u, v)
    this.kit?.box(colour, x, y, z, w, h, d, this.turn(turned))
  }

  cylinder(colour: Colour, u: number, y: number, v: number, radius: number, h: number, turned: Turn = {}) {
    const [x, z] = this.point(u, v)
    if (this.lean && radius < 0.2) return void this.kit?.post(colour, x, y, z, radius, h, this.turn(turned))
    this.kit?.cylinder(colour, x, y, z, radius, h, this.turn(turned))
  }

  post(colour: Colour, u: number, y: number, v: number, radius: number, h: number, turned: Turn = {}) {
    // Caps, taps and other trimmings are left off the plainer build.
    if (this.lean && radius < 0.02 && h < 0.13) return
    const [x, z] = this.point(u, v)
    this.kit?.post(colour, x, y, z, radius, h, this.turn(turned))
  }

  /** A round bar lying flat, centred on `y`, along the frontage or (`out`) towards the customer. */
  rod(colour: Colour, u: number, y: number, v: number, radius: number, length: number, out = false, thin = true) {
    const turned = out ? { pitch: Math.PI / 2 } : { roll: Math.PI / 2 }
    if (thin) this.post(colour, u, y - length / 2, v, radius, length, turned)
    else this.cylinder(colour, u, y - length / 2, v, radius, length, turned)
  }

  ball(colour: Colour, u: number, y: number, v: number, radius: number, squash = 1) {
    const [x, z] = this.point(u, v)
    if (this.lean && radius < 0.17) return void this.kit?.post(colour, x, y - radius * squash, z, radius * 0.9, radius * 2 * squash, { yaw: this.spot.yaw })
    this.kit?.ball(colour, x, y, z, radius, squash)
  }

  bar(colour: Colour, from: [number, number, number], to: [number, number, number], thickness: number) {
    const [ax, az] = this.point(from[0], from[2])
    const [bx, bz] = this.point(to[0], to[2])
    this.kit?.bar(colour, [ax, from[1], az], [bx, to[1], bz], thickness)
  }

  solid(u: number, v: number, w: number, d: number) {
    const [x, z] = this.point(u, v)
    this.ground?.blockBox(x, z, w, d, this.spot.yaw)
  }

  /** Paving, which also keeps trees and long grass away. */
  pave(u0: number, u1: number, v0: number, v1: number, kind: 'pavers' | 'concrete' | 'slabs' = 'pavers') {
    this.ground?.fill([this.point(u0, v0), this.point(u1, v0), this.point(u1, v1), this.point(u0, v1)], kind, 7)
  }

  /** Bare trodden earth. */
  earth(u0: number, u1: number, v0: number, v1: number) {
    this.ground?.fill([this.point(u0, v0), this.point(u1, v0), this.point(u1, v1), this.point(u0, v1)], 'dirt', 1)
  }

  tree(u: number, v: number, size: number, colour: Colour, kind: 'broad' | 'broad2' = 'broad') {
    const [x, z] = this.point(u, v)
    this.forest?.add(kind, x, z, size, colour)
    this.ground?.shade(x, z, 5 * size, 0.7)
  }

  bush(u: number, v: number, size: number, colour: Colour) {
    const [x, z] = this.point(u, v)
    this.forest?.add('bush', x, z, size, colour)
  }

  solidCircle(u: number, v: number, radius: number) {
    const [x, z] = this.point(u, v)
    this.ground?.blockCircle(x, z, radius)
  }

  private place(geometry: THREE.BufferGeometry, u: number, y: number, v: number, yaw = 0, pitch = 0) {
    const [x, z] = this.point(u, v)
    return geometry.applyMatrix4(matrix.makeRotationFromEuler(new THREE.Euler(pitch, yaw + this.spot.yaw, 0, 'YXZ')).setPosition(x, y, z))
  }

  /** A painted board, centred on `y`, facing the customer unless turned. */
  sign(board: Board | Cell, u: number, y: number, v: number, w: number, h: number, yaw = 0, pitch = 0) {
    if (!this.detail) return
    const [left, top, wide, tall] = typeof board === 'string' ? BOARDS[board] : board
    const [x, z] = this.point(u, v)
    matrix.makeRotationFromEuler(new THREE.Euler(pitch, yaw + this.spot.yaw, 0, 'YXZ')).setPosition(x, y, z)
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]
    for (const [a, b] of corners) {
      corner.set((a * w) / 2, (b * h) / 2, 0).applyMatrix4(matrix).toArray(this.detail.position, this.detail.position.length)
      this.detail.uv.push((left + ((a + 1) / 2) * wide) / SHEET, 1 - (top + ((1 - b) / 2) * tall) / SHEET_TALL)
    }
  }

  /** A tubelight along the frontage, with its fitting. */
  tube(u: number, y: number, v: number, length = 1.2, yaw = 0) {
    this.at(u, v, yaw).box('#d9d6cc', 0, y + 0.02, 0, length + 0.08, 0.035, 0.07)
    if (!this.detail) return
    this.detail.lit.push(this.place(new THREE.CylinderGeometry(0.017, 0.017, length, 6).rotateZ(Math.PI / 2), u, y, v, yaw))
    const [x, z] = this.point(u, v)
    this.detail.lamps.push(new THREE.Vector3(x, y - 0.25, z))
  }

  /** A panel that shines at night: the back of a fridge, a lit box. */
  lit(u: number, y: number, v: number, w: number, h: number, yaw = 0) {
    this.detail?.lit.push(this.place(new THREE.PlaneGeometry(w, h), u, y, v, yaw))
  }

  pane(u: number, y: number, v: number, w: number, h: number, d: number, yaw = 0, pitch = 0) {
    this.detail?.glass.push(this.place(new THREE.BoxGeometry(w, h, d), u, y, v, yaw, pitch))
  }

  jarGlass(u: number, y: number, v: number, radius: number, h: number) {
    this.detail?.glass.push(this.place(new THREE.CylinderGeometry(radius, radius, h, 10).translate(0, h / 2, 0), u, y, v))
  }

  fan(u: number, y: number, v: number) {
    this.post('#d8d4c8', u, y, v, 0.015, 0.5)
    const [x, z] = this.point(u, v)
    this.detail?.fans.push(new THREE.Vector3(x, y, z))
  }
}

const STEEL = '#b9c0c5'
const STEEL_DARK = '#8e969c'
const CONCRETE = '#b5b0a4'
const PLASTIC = ['#b8312a', '#2f5fa8', '#2c8a52', '#d8d2c4']
const BOTTLES = ['#e07a1f', '#2e8b3d', '#5a2c18', '#d8c62a', '#c22a2a', '#e9e4d8']
const PACKETS = ['#d8322a', '#f0b322', '#2f8f46', '#2f62c8', '#e06a1c', '#8a3ab0', '#e8e2d2']
const NOTEBOOKS = ['#2f62c8', '#c8322a', '#2c8a52', '#e0b32a', '#6b4a9a']

function chair(s: Sketch, colour: Colour) {
  s.box(colour, 0, 0.42, 0, 0.44, 0.035, 0.42)
  s.box(colour, 0, 0.44, -0.2, 0.42, 0.42, 0.03, { pitch: -0.14 })
  s.box(colour, -0.2, 0.44, 0, 0.03, 0.2, 0.36)
  s.box(colour, 0.2, 0.44, 0, 0.03, 0.2, 0.36)
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) s.post(colour, a * 0.19, 0, b * 0.18, 0.02, 0.43, { roll: -a * 0.07, pitch: b * 0.07 })
}

/** A steel-framed canteen table with chairs pulled up to it, some of them not quite straight. */
function table(s: Sketch, seats: number, next: () => number, top = '#c9b48a') {
  s.box(top, 0, 0.73, 0, 0.95, 0.03, 0.95)
  s.box('#8a8f93', 0, 0.69, 0, 0.9, 0.04, 0.9)
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) s.post('#7c8286', a * 0.4, 0, b * 0.4, 0.022, 0.7)
  s.solid(0, 0, 0.95, 0.95)
  const colour = PLASTIC[Math.floor(next() * 3)]
  for (let i = 0; i < seats; i++) {
    const angle = (i * Math.PI) / 2 + (next() - 0.5) * 0.5
    const out = 0.82 + next() * 0.25
    chair(s.at(Math.sin(angle) * out, Math.cos(angle) * out, angle + (next() - 0.5) * 0.4), colour)
  }
  s.cylinder(STEEL, 0.12, 0.76, -0.08, 0.035, 0.1)
  s.cylinder(STEEL, -0.2, 0.76, 0.14, 0.11, 0.015)
}

function crate(s: Sketch, y: number, colour: Colour, caps: Colour) {
  s.box(colour, 0, y, 0, 0.42, 0.26, 0.32)
  s.box('#1d1b19', 0, y + 0.255, 0, 0.37, 0.012, 0.27)
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) s.post(caps, -0.135 + i * 0.09, y + 0.2, -0.09 + j * 0.09, 0.028, 0.12)
}

function jar(s: Sketch, u: number, y: number, v: number, filling: Colour, lid = '#c8322a') {
  s.cylinder(filling, u, y + 0.005, v, 0.078, 0.15)
  s.cylinder(lid, u, y + 0.235, v, 0.07, 0.03)
  s.jarGlass(u, y, v, 0.09, 0.235)
}

function vessel(s: Sketch, u: number, y: number, v: number, radius: number, h: number, lid = true) {
  s.cylinder(STEEL, u, y, v, radius, h)
  s.cylinder('#d3d9dd', u, y + h, v, radius * 1.07, 0.012)
  if (lid) {
    s.ball(STEEL, u, y + h + 0.012, v, radius * 0.98, 0.22)
    s.post('#2a2826', u, y + h + radius * 0.2, v, 0.018, 0.04)
  }
}

/** A rolled-up shutter over an opening `w` wide, and the rails it runs in. */
function shutter(s: Sketch, u: number, y: number, v: number, w: number, drop: number) {
  s.rod('#8d949a', u, y, v, 0.13, w, false, false)
  s.box('#7c8389', u, y - 0.15, v, w + 0.1, 0.05, 0.3)
  for (let i = 0; i < 3; i++) s.box(i % 2 ? '#9aa1a6' : '#868d93', u, y - 0.19 - i * 0.07, v + 0.02, w, 0.065, 0.02)
  for (const side of [-1, 1]) s.box('#6f767c', u + (side * (w + 0.06)) / 2, y - drop, v, 0.06, drop + 0.1, 0.07)
}

/** A sloping roof of sheets or cloth, from `v0` at height `y0` down to `v1` at `y1`. */
function awning(s: Sketch, u0: number, u1: number, v0: number, y0: number, v1: number, y1: number, colours: Colour[], strip: number) {
  const [run, fall] = [v1 - v0, y0 - y1]
  const length = Math.hypot(run, fall)
  const count = Math.round((u1 - u0) / (s.lean ? strip * 2 : strip))
  const wide = (u1 - u0) / count
  for (let i = 0; i < count; i++) {
    s.box(colours[i % colours.length], u0 + (i + 0.5) * wide, (y0 + y1) / 2 - 0.015, (v0 + v1) / 2, wide + 0.004, 0.03, length, { pitch: Math.atan2(fall, run) })
  }
}

/** A glass-fronted fridge, lit inside, full of bottles with nobody's name on them. */
function fridge(s: Sketch, colour: Colour) {
  s.box(colour, 0, 0, -0.3, 0.72, 1.95, 0.08)
  for (const side of [-1, 1]) s.box(colour, side * 0.34, 0, 0, 0.04, 1.95, 0.66)
  s.box(colour, 0, 1.7, 0, 0.72, 0.25, 0.66)
  s.box('#3a3d40', 0, 0, 0, 0.72, 0.22, 0.66)
  s.lit(0, 0.96, -0.25, 0.62, 1.44)
  s.lit(0, 1.82, 0.335, 0.6, 0.16)
  for (let shelf = 0; shelf < 4; shelf++) {
    const y = 0.26 + shelf * 0.36
    s.box('#d9dcde', 0, y - 0.02, 0, 0.64, 0.015, 0.54)
    for (let i = 0; i < 6; i++) for (let row = 0; row < (s.lean ? 1 : 2); row++) {
      const liquid = BOTTLES[(i + shelf * 2 + row) % BOTTLES.length]
      s.post(liquid, -0.25 + i * 0.1, y, 0.16 - row * 0.2, 0.034, s.lean ? 0.26 : 0.2)
      if (!s.lean) s.post('#e6e2d6', -0.25 + i * 0.1, y + 0.2, 0.16 - row * 0.2, 0.014, 0.07)
    }
  }
  s.pane(0, 0.96, 0.32, 0.64, 1.46, 0.012)
  s.box('#c9ccce', 0.29, 0.7, 0.34, 0.025, 0.5, 0.03)
  s.solid(0, 0, 0.74, 0.7)
}

/** A chest freezer with sliding glass lids. */
function freezer(s: Sketch, w: number, trim: Colour) {
  s.box('#eceae4', 0, 0.06, 0, w, 0.78, 0.66)
  s.box(trim, 0, 0.6, 0.335, w, 0.12, 0.012)
  s.box('#2c2f33', 0, 0, 0, w - 0.06, 0.06, 0.6)
  s.box('#dfe6ea', 0, 0.84, 0, w - 0.08, 0.01, 0.56)
  for (let i = 0; i < Math.floor(w / 0.22); i++) {
    s.box(['#f2ead8', '#f4c9d2', '#d9c29a', '#cfe6c2', '#f0d9a0'][i % 5], -w / 2 + 0.16 + i * 0.22, 0.845, (i % 2) * 0.16 - 0.08, 0.18, 0.05, 0.2)
  }
  s.pane(0, 0.9, 0, w - 0.04, 0.02, 0.6, 0, 0.05)
  s.box('#c4c8cb', 0, 0.88, 0.3, w, 0.03, 0.04)
  s.solid(0, 0, w, 0.7)
}

/** A blue drum for a dustbin, and the lid that never quite goes back on. */
function bin(s: Sketch) {
  s.cylinder('#2b5ea3', 0, 0, 0, 0.26, 0.72)
  s.cylinder('#1f4a85', 0, 0.72, 0, 0.275, 0.03)
  s.cylinder('#24262a', 0.05, 0.74, 0.03, 0.2, 0.02, { roll: 0.2 })
  s.solid(0, 0, 0.5, 0.5)
}

/** A water can on its stand, the kind with a tap that drips. */
function waterCan(s: Sketch) {
  s.box('#e6e3da', 0, 0, 0, 0.36, 0.9, 0.36)
  s.cylinder('#7fb4d9', 0, 0.92, 0, 0.14, 0.34)
  s.ball('#7fb4d9', 0, 1.26, 0, 0.14, 0.5)
  s.post('#2f62c8', 0, 0.62, 0.2, 0.02, 0.06, { pitch: Math.PI / 2 })
  s.solid(0, 0, 0.4, 0.4)
}

/** An ordinary black roadster on its stand, front wheel turned a little. */
function cycle(s: Sketch, frame: Colour, lean: number) {
  const tilt = { roll: Math.PI / 2 + lean }
  for (const v of [-0.52, 0.52]) {
    s.cylinder('#1c1c1c', 0, 0.33 - 0.02, v, 0.33, 0.04, v > 0 ? { ...tilt, yaw: 0.35 } : tilt)
    s.cylinder('#a9aeb2', 0.004, 0.33 - 0.025, v, 0.28, 0.05, v > 0 ? { ...tilt, yaw: 0.35 } : tilt)
  }
  s.bar(frame, [0, 0.33, -0.52], [0, 0.82, -0.2], 0.035)
  s.bar(frame, [0, 0.82, -0.2], [0, 0.86, 0.36], 0.035)
  s.bar(frame, [0, 0.33, -0.05], [0, 0.82, -0.2], 0.035)
  s.bar(frame, [0, 0.33, -0.05], [0, 0.86, 0.36], 0.035)
  s.bar(frame, [0, 0.33, -0.52], [0, 0.33, -0.05], 0.03)
  s.bar('#a9aeb2', [0, 0.33, 0.52], [0, 1.02, 0.36], 0.03)
  s.rod('#a9aeb2', 0, 1.02, 0.36, 0.014, 0.52)
  s.box('#2a2622', 0, 0.9, -0.24, 0.16, 0.05, 0.26)
  s.box('#6f767c', 0, 0.68, -0.62, 0.14, 0.02, 0.34)
  s.bar('#6f767c', [0.1, 0, -0.3], [0.02, 0.33, -0.45], 0.02)
}

/** A steel stand-up table: a round top on one post with four toes. */
/** The round steel stand-up tables in the yard, in the food stall's own frame, and how high their tops are. */
export const TABLES: [number, number][] = [[-3.6, 5.6], [2.6, 6.4], [-0.8, 10.2], [5.2, 8.6], [8.6, 6.2], [12.2, 5.4], [14.2, 8.4]]
export const TABLE_TOP = 1.068

function standTable(s: Sketch) {
  s.cylinder('#c3c9cd', 0, 1.04, 0, 0.31, 0.025)
  s.cylinder('#9aa1a6', 0, 1.02, 0, 0.28, 0.02)
  s.post('#a9b0b5', 0, 0, 0, 0.03, 1.03)
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + 0.4
    s.bar('#a9b0b5', [0, 0.1, 0], [Math.sin(angle) * 0.34, 0.02, Math.cos(angle) * 0.34], 0.035)
  }
  s.solidCircle(0, 0, 0.2)
}

/** A green bin with a maroon swing lid, hung on its post. */
function postBin(s: Sketch) {
  s.post('#4a4f52', 0.2, 0, 0, 0.025, 0.95)
  s.cylinder('#2f6b45', 0, 0.32, 0, 0.2, 0.5)
  s.cylinder('#8a2f4a', 0, 0.82, 0, 0.21, 0.1)
  s.ball('#8a2f4a', 0, 0.92, 0, 0.2, 0.45)
  s.solidCircle(0, 0, 0.22)
}

/** A wall or roof edge of ribbed sheet: upright strips in two close shades, along the frontage or (`deep`) front to back. */
function sheetWall(s: Sketch, u: number, v: number, length: number, y: number, h: number, colours: Colour[], deep = false, strip = 0.42) {
  const count = Math.max(1, Math.round(length / (s.lean ? strip * 2.5 : strip)))
  const wide = length / count
  for (let i = 0; i < count; i++) {
    const along = -length / 2 + (i + 0.5) * wide
    if (deep) s.box(colours[i % colours.length], u, y, v + along, 0.035 + (i % 2) * 0.02, h, wide + 0.003)
    else s.box(colours[i % colours.length], u + along, y, v, wide + 0.003, h, 0.035 + (i % 2) * 0.02)
  }
}

function queueRail(s: Sketch, length: number) {
  for (const u of [-0.42, 0.42]) {
    for (let v = 0; v <= length + 0.01; v += length / 2) s.post(STEEL, u, 0, v, 0.022, 0.95)
    for (const y of [0.55, 0.93]) s.rod(STEEL, u, y, length / 2, 0.018, length, true)
  }
}

/** Strips of small packets hung from a string, as in every petty shop in the country. */
function packets(s: Sketch, u: number, top: number, v: number, count: number, seed: number) {
  const colour = PACKETS[seed % PACKETS.length]
  s.box('#d9d4c4', u, top - count * 0.12, v, 0.004, count * 0.12, 0.004)
  for (let i = 0; i < count; i++) s.box(i % 2 ? colour : PACKETS[(seed + 3) % PACKETS.length], u, top - (i + 1) * 0.12 + 0.01, v, 0.1, 0.1, 0.02, { yaw: ((seed + i) % 3 - 1) * 0.25 })
}

/**
 * Vishwas: tea, snacks and stationery. Drawn as the shop the videos show in the wall of the white hall north of the
 * clock tower (a later sign there has another name): a shallow white front with a scalloped blue sheet eave, a green
 * shutter, flowers painted on the wall to one side, a ledge to sit on at the other, and a tree that was there first.
 * It is a front of its own, just off the wall, so it stands whatever happens to the building behind.
 */
export function vishwas(s: Sketch) {
  const [W, D, H] = [5.2, 1.4, 3.0]
  const WALL = '#ecebe4'
  s.pave(-6.6, 9.2, 0.9, 6.2, 'concrete')
  s.pave(-6.6, 9.2, -D, 0.9, 'concrete')
  s.box('#a39e90', 0, 0, -D / 2 + 0.3, W + 0.4, 0.16, D + 1.2)
  s.box(WALL, 0, 0.16, -D, W, H, 0.15)
  for (const side of [-1, 1]) s.box(WALL, (side * (W - 0.15)) / 2, 0.16, -D / 2, 0.15, H, D)
  s.box('#d9d6cc', 0, H + 0.16, -D / 2, W + 0.3, 0.14, D + 0.3)
  // The front: two white piers, a lintel, and a dark room behind them.
  for (const side of [-1, 1]) s.box(WALL, side * (W / 2 - 0.45), 0.16, -0.08, 0.9, H, 0.16)
  s.box(WALL, 0, 2.45, -0.08, W, H - 2.29, 0.16)
  s.box('#26231f', 0, 0.17, -D + 0.1, W - 0.3, H - 0.1, 0.02)
  s.box('#3a3632', 0, 0.16, -D / 2, W - 0.3, 0.02, D - 0.2)
  s.solid(0, -D / 2 - 0.05, W + 0.1, D + 0.3)
  // The wall either side: painted flowers to the west, a ledge and a dark doorway to the east.
  s.box(WALL, -4.1, 0, -D + 0.15, 3.0, H + 0.16, 0.3)
  s.sign('flowers', -4.1, 1.25, -D + 0.305, 2.7, 0.9)
  s.box(WALL, 5.6, 0, -D + 0.15, 6.0, H + 0.16, 0.3)
  s.box('#d9d6cc', 4.9, 0, -D + 0.5, 4.4, 0.46, 0.45)
  s.box('#26231f', 7.9, 0, -D + 0.31, 1.0, 2.1, 0.02)
  s.box('#d9d6cc', 1.0, H + 0.16, -D + 0.15, 15.3, 0.14, 0.4)
  s.solid(1.0, -D + 0.3, 15.2, 0.9)
  shutter(s, 0, 2.36, 0.03, W - 1.8, 1.3)
  for (let i = 0; i < 3; i++) s.box(i % 2 ? '#3f8a55' : '#357a4a', 0, 2.1 - i * 0.07, 0.06, W - 1.8, 0.065, 0.02)
  // The eave: light blue sheet with a scalloped edge, and a strip of fascia under it.
  awning(s, -W / 2 - 0.4, W / 2 + 0.4, -0.05, 2.72, 1.5, 2.42, ['#9ccbe6', '#8abfdd'], 0.2)
  for (let i = 0; i < 33; i++) s.cylinder(i % 2 ? '#9ccbe6' : '#8abfdd', -W / 2 - 0.31 + i * 0.182, 2.33, 1.5, 0.091, 0.02, { pitch: Math.PI / 2 })
  s.sign('fascia', 0, 2.43, 0.03, W - 0.1, 0.3)
  for (const u of [-W / 2 - 0.3, W / 2 + 0.3]) s.post('#8a9196', u, 0, 1.42, 0.03, 2.42)
  s.sign('vishwas', 0, H + 0.62, 0.02, 4.2, 0.84)
  s.box('#3b2a1c', 0, H + 0.16, -0.02, 4.32, 0.94, 0.05)
  for (const u of [-1.8, 1.8]) s.post('#5a4632', u, H + 0.1, -0.2, 0.03, 0.9, { pitch: -0.4 })
  s.tube(0, 2.28, 0.5, 1.2)
  s.tube(-0.8, 2.6, -D + 0.45, 1.2)
  // The counter, in a print of flowers that somebody chose on purpose.
  s.box('#c9c2ae', -0.35, 0.16, -0.3, 2.7, 0.8, 0.5)
  s.box('#5a3a22', -0.35, 0.96, -0.3, 2.8, 0.04, 0.62)
  s.sign('flowers', -0.35, 0.56, -0.04, 2.7, 0.8)
  // Shelves at the back and one side: jars, tins, notebooks, and the posters that came with the stock.
  for (let shelf = 0; shelf < 4; shelf++) {
    const y = 0.75 + shelf * 0.45
    s.box('#8a6a45', 0, y, -D + 0.3, W - 0.6, 0.03, 0.32)
    for (let i = 0; i < 14; i++) {
      const u = -2.1 + i * 0.32
      if (shelf === 1) jar(s, u, y + 0.03, -D + 0.3, ['#c99a55', '#e2c48a', '#7a4a2a', '#e8d9a8', '#d8703a', '#f0e6c8'][i % 6], i % 3 ? '#c8322a' : '#2f62c8')
      else if (shelf === 2 && i < 7) s.box(NOTEBOOKS[i % 5], u, y + 0.03, -D + 0.3, 0.2, 0.04 + (i % 3) * 0.035, 0.27)
      else if (shelf === 2 || shelf === 0) s.box(PACKETS[(i + shelf) % 7], u, y + 0.03, -D + 0.3, 0.2, 0.26, 0.12)
      else s.cylinder(i % 2 ? '#d8b32a' : '#b8322a', u, y + 0.03, -D + 0.3, 0.085, 0.2)
    }
  }
  for (let i = 0; i < 4; i++) s.box(['#d8b32a', '#b3261e', '#2f62c8', '#6b3a1c'][i], (i < 2 ? -1 : 1) * (W / 2 - 0.16), 1.5 + (i % 2) * 0.62, -0.75, 0.01, 0.55, 0.42)
  // On the counter: sweet jars, a rack of glasses, pens in a tin, and the tea end.
  for (let i = 0; i < 4; i++) jar(s, -1.5 + i * 0.24, 1.0, -0.12, ['#e8a23a', '#7a4a2a', '#e6dcc0', '#d8433a'][i], '#d8b32a')
  s.box('#8e969c', -0.35, 1.0, -0.2, 0.36, 0.02, 0.24)
  for (let i = 0; i < 6; i++) s.jarGlass(-0.47 + (i % 3) * 0.12, 1.02, -0.26 + Math.floor(i / 3) * 0.12, 0.03, 0.085)
  s.cylinder('#d8d2c4', 0.1, 1.0, -0.12, 0.05, 0.1)
  for (let i = 0; i < 5; i++) s.post(['#2a50b8', '#1d1d1d', '#b8322a'][i % 3], 0.08 + i * 0.012, 1.06, -0.13 + (i % 2) * 0.02, 0.005, 0.13, { roll: (i - 2) * 0.1 })
  s.box('#3a3d40', 0.7, 1.0, -0.35, 0.5, 0.1, 0.4)
  vessel(s, 0.7, 1.1, -0.35, 0.19, 0.3)
  s.cylinder('#c9cfd3', 0.4, 1.0, -0.15, 0.09, 0.15)
  s.post(STEEL, 0.4, 1.07, -0.03, 0.012, 0.1, { pitch: 1.1 })
  // Hanging in the opening.
  s.rod('#d9d4c4', 0, 2.2, -0.2, 0.005, W - 1.9)
  for (let i = 0; i < 7; i++) if (i !== 3) packets(s, -1.5 + i * 0.5, 2.18, -0.2, 3 + (i % 3), i)
  for (let i = 0; i < 7; i++) s.ball('#e0c23a', 1.45 + Math.sin(i) * 0.05, 1.86 - i * 0.015, -0.1 + Math.cos(i * 2) * 0.05, 0.05, 2.2)
  s.post('#6a5a2a', 1.45, 1.94, -0.1, 0.012, 0.3)
  s.sign('vishwas-line', -2.15, 1.75, 0.01, 0.84, 0.28)
  s.sign('credit', 2.15, 1.55, 0.01, 0.6, 0.29)
  s.sign('sunday', 2.15, 1.15, 0.01, 0.6, 0.29)
  const stand = s.at(-3.6, 1.7, 0.35)
  for (const lean of [-1, 1]) stand.box('#3b2a1c', 0, 0, lean * 0.24, 0.84, 1.16, 0.03, { pitch: -lean * 0.24 })
  stand.sign('vishwas-menu', 0, 0.6, 0.265, 0.78, 1.02, 0, -0.24)
  stand.solid(0, 0, 0.84, 0.55)
  // Outside: the tree the eave was built around, a fridge, crates, a red chair, the bin, the water.
  s.tree(2.6, 1.0, 1.05, '#7fa63f')
  s.solidCircle(2.6, 1.0, 0.3)
  fridge(s.at(3.55, 0.45, 0), '#c9342c')
  s.tube(3.15, 2.02, 0.82, 0.6)
  for (let i = 0; i < 3; i++) crate(s.at(-3.2, 0.5 + (i === 2 ? 0.5 : 0), i === 2 ? 0.3 : 0), i === 2 ? 0 : i * 0.27, PLASTIC[i % 2], i % 2 ? '#d8b32a' : '#d9d9d9')
  s.solid(-3.2, 0.7, 0.5, 0.9)
  chair(s.at(-1.6, 1.5, 2.6), PLASTIC[0])
  chair(s.at(0.2, 3.9, 0.4), PLASTIC[0])
  const bench = s.at(EXTRAS.bench.u, EXTRAS.bench.v, EXTRAS.bench.yaw)
  bench.box('#b5b0a4', 0, 0.4, 0, 1.7, 0.08, 0.4)
  for (const u of [-0.65, 0.65]) bench.box('#9c9788', u, 0, 0, 0.12, 0.4, 0.36)
  bench.solid(0, 0, 1.7, 0.4)
  postBin(s.at(-4.4, 1.3))
  waterCan(s.at(2.15, 0.35))
  standTable(s.at(-0.6, 3.6))
  standTable(s.at(2.6, 4.2))
  s.tree(-5.4, 4.4, 1.0, '#8db546', 'broad2')
  cycle(s.at(5.0, 4.9, 0.3), '#1e1e1e', 0.1)
  cycle(s.at(5.7, 5.1, 0.25), '#1f3f7a', 0.12)
}

const BLUES = ['#2a86b5', '#2f93b6']
const SILVERS = ['#b4bbc0', '#a6adb2']
const POST = '#2c3236'
const RACK = '#2f6fd0'
const SPLIT_STONE = ['#d7bfa3', '#c9a98a', '#b48b75', '#dcc8ae', '#c2a184']

/**
 * Rishabs food court, as its photos show it: a deep shed of blue sheet on dark steel posts, a long tilted yellow-green board
 * of food pictures on the roof edge, a dark open front with a granite counter, silver walls and blue shelf racks inside,
 * and a small striped kiosk at the Snow Cube end, in a yard of bare earth under thin trees.
 * No photo shows a sign with the shop's name on it, so the small name board is ours.
 */
export function rishabs(s: Sketch) {
  const [W, D] = [10, 7.4]
  const next = random(11)
  // The yard, out to the path, with a hedge along it and two ways in. The hedge stands just clear of the footway's edge.
  s.earth(-10.5, 17.5, -1, 11.8)
  s.pave(-W / 2 - 0.7, W / 2 + 0.7, -D - 0.4, 3.4, 'pavers')
  for (let u = -10; u <= 17; u += 1.05) if (Math.abs(u - 0.4) > 1.8 && Math.abs(u - 10) > 1.6) s.bush(u, 11.0 + (next() - 0.5) * 0.2, 0.7 + next() * 0.15, next() < 0.5 ? '#7f9a2e' : '#8ea432')
  // Posts and the sloping roof that reaches out over the counter.
  const roof = (v: number) => 3.95 - ((v + D + 0.3) / (D + 2.9)) * 1.05
  for (const u of [-W / 2, -W / 6, W / 6, W / 2]) {
    s.post(POST, u, 0, 2.2, 0.04, roof(2.2) - 0.03)
    s.post(POST, u, 0, -D, 0.04, roof(-D) - 0.03)
    s.bar(POST, [u, roof(-D) - 0.05, -D], [u, roof(2.2) - 0.05, 2.2], 0.05)
    s.solidCircle(u, 2.2, 0.1)
  }
  awning(s, -W / 2 - 0.5, W / 2 + 0.5, -D - 0.3, roof(-D - 0.3), 2.6, roof(2.6), [BLUES[0], '#3a9cc0', BLUES[1]], 0.36)
  s.rod(POST, 0, roof(2.2) - 0.06, 2.2, 0.025, W + 0.2)
  // The edge of the roof: a strip of blue sheet, and standing on it the long board, leaning back.
  const edge = s.lean ? 12 : 30
  for (let i = 0; i < edge; i++) s.box(BLUES[i % 2], -W / 2 - 0.5 + (i + 0.5) * ((W + 1) / edge), roof(2.6) - 0.2 + (i % 2) * 0.012, 2.62, (W + 1) / edge + 0.004, 0.22, 0.02)
  const lean = 0.34
  const [boardY, boardV] = [roof(2.6) + 0.04 + Math.cos(lean) * 0.74, 2.5 - Math.sin(lean) * 0.74]
  s.sign('court', 0, boardY, boardV + 0.012, W + 0.7, 1.48, 0, -lean)
  s.box('#c9cba0', 0, boardY - 0.74, boardV - 0.012, W + 0.76, 1.5, 0.03, { pitch: -lean })
  for (const u of [-W / 2, -W / 6, W / 6, W / 2]) s.bar(POST, [u, roof(1.2), 1.2], [u, boardY + 0.5, boardV - 0.2], 0.035)
  sheetWall(s, 0, -D, W, 0, 3.25, BLUES)
  sheetWall(s, 0, -D + 0.07, W - 0.1, 0, 3.2, SILVERS)
  for (const side of [-1, 1]) {
    sheetWall(s, (side * W) / 2, -D / 2 - 0.35, D - 0.7, 0, 2.95, BLUES, true)
    sheetWall(s, side * (W / 2 - 0.07), -D / 2 - 0.35, D - 0.8, 0, 2.9, SILVERS, true)
  }
  s.solid(0, -D - 0.3, W + 0.8, 0.9)
  for (const side of [-1, 1]) s.solid(side * (W / 2 + 0.3), -D / 2, 0.9, D)
  s.box('#55524c', 0, 0, -D / 2, W - 0.1, 0.03, D)
  // The counter: dark granite on thin strips of split stone, and a cream end where the flap is.
  const [C0, C1] = [-W / 2 + 0.95, W / 2]
  s.box('#cdb7a0', (C0 + C1) / 2, 0, -0.36, C1 - C0, 0.96, 0.66)
  s.box('#26282b', (C0 + C1) / 2, 0.96, -0.33, C1 - C0 + 0.1, 0.05, 0.82)
  const [courses, course] = s.lean ? [4, 0.234] : [9, 0.104]
  for (let row = 0; row < courses; row++) {
    for (let u = C0; u < C1 - 0.05;) {
      const length = Math.min(C1 - u, (0.3 + next() * 0.5) * (s.lean ? 2.4 : 1))
      s.box(SPLIT_STONE[Math.floor(next() * 5)], u + length / 2, 0.02 + row * course, -0.02 + next() * 0.014, length - 0.012, course - 0.01, 0.03)
      u += length
    }
  }
  s.box('#ece6d6', C0 - 0.02, 0, -0.36, 0.05, 0.96, 0.68)
  s.box('#26282b', -W / 2 + 0.47, 0.9, -0.36, 0.95, 0.04, 0.6)
  s.solid(0, -0.36, W, 0.7)
  // The menu, the whole width of the stall, and the name on the roof edge.
  s.sign('rishabs-menu', 0.4, 2.56, 0.04, 8.4, 1.31)
  s.box('#5a67a8', 0.4, 1.89, 0.0, 8.5, 1.36, 0.04)
  s.sign('rishabs', 3.8, roof(2.2) - 0.36, 2.262, 2.0, 0.4)
  s.box('#1f4f6e', 3.8, roof(2.2) - 0.58, 2.24, 2.06, 0.44, 0.03)
  s.tube(1.6, roof(2.0) - 0.1, 2.0, 1.2)
  s.sign('tokens', 3.6, 1.25, 0.06, 0.5, 0.24, 0, -0.2)
  s.sign('self', -2.6, 1.25, 0.06, 0.5, 0.24, 0, -0.2)
  // On the counter: fruit for juice, squeeze bottles, a water can, tumblers, plates.
  for (const [u, fruit] of [[1.2, '#3f8a3a'], [1.75, '#d9b82a'], [2.3, '#8fc23a']] as const) {
    s.cylinder('#2f62c8', u, 1.01, -0.3, 0.17, 0.12)
    for (let i = 0; i < 4; i++) s.ball(fruit, u + Math.sin(i * 1.6) * 0.07, 1.17 + (i === 3 ? 0.09 : 0), -0.3 + Math.cos(i * 1.6) * 0.07, fruit === '#3f8a3a' ? 0.1 : 0.065, fruit === '#d9b82a' ? 1.3 : 1)
  }
  for (let i = 0; i < 5; i++) {
    const colour = ['#3fa83a', '#e8c62a', '#c8322a'][i % 3]
    s.post(colour, -0.6 + i * 0.11, 1.01, -0.18, 0.034, 0.16)
    s.post(colour, -0.6 + i * 0.11, 1.17, -0.18, 0.012, 0.06)
  }
  s.cylinder('#dfeef2', -1.6, 1.01, -0.4, 0.14, 0.36)
  s.ball('#dfeef2', -1.6, 1.37, -0.4, 0.14, 0.5)
  s.cylinder('#2f62c8', -1.6, 1.43, -0.4, 0.045, 0.05)
  for (const u of [0.2, 3.1]) {
    s.box('#f4f4f0', u, 1.01, -0.08, 0.1, 0.15, 0.01, { pitch: -0.25 })
    s.box('#2f62c8', u, 1.01, -0.06, 0.11, 0.02, 0.06)
  }
  for (let i = 0; i < 8; i++) s.cylinder(STEEL, -3.4 + (i % 4) * 0.1, 1.01, -0.2 - Math.floor(i / 4) * 0.1, 0.034, 0.09)
  for (let i = 0; i < 6; i++) s.cylinder(i % 2 ? STEEL : '#cfd5d9', -2.7, 1.01 + i * 0.016, -0.3, 0.15, 0.014)
  s.box('#eef0ee', 4.2, 1.01, -0.3, 0.9, 0.03, 0.5)
  for (let i = 0; i < 5; i++) s.ball('#c98a3a', 3.95 + i * 0.12, 1.07, -0.3 + (i % 2) * 0.1, 0.055, 0.8)
  // Inside: two blue steel racks against the silver back wall, posters, a small fridge of cans, a red chest freezer.
  for (const rack of [-3.5, -1.5]) {
    for (const side of [-0.78, 0.78]) s.box(RACK, rack + side, 0, -D + 0.45, 0.05, 1.8, 0.42)
    for (let shelf = 0; shelf < 4; shelf++) {
      const y = 0.25 + shelf * 0.5
      s.box(RACK, rack, y, -D + 0.45, 1.6, 0.03, 0.42)
      if (shelf === 3) continue
      for (let i = 0; i < 6; i++) {
        const u = rack - 0.62 + i * 0.25
        const kind = (i + shelf * 2 + (rack < -2 ? 0 : 3)) % 4
        if (kind === 0) s.box(PACKETS[(i + shelf) % 7], u, y + 0.03, -D + 0.45, 0.2, 0.26, 0.12)
        else if (kind === 1) for (let k = 0; k < 2; k++) {
          s.jarGlass(u - 0.05 + k * 0.1, y + 0.03, -D + 0.5, 0.036, 0.2)
          s.post('#2f62c8', u - 0.05 + k * 0.1, y + 0.23, -D + 0.5, 0.016, 0.03)
        }
        else if (kind === 2) s.box('#c9a06a', u, y + 0.03, -D + 0.45, 0.22, 0.18, 0.3)
        else for (let k = 0; k < 2; k++) s.box(PACKETS[(i + k * 3) % 7], u, y + 0.03 + k * 0.07, -D + 0.45, 0.2, 0.065, 0.14)
      }
    }
    for (let i = 0; i < 3; i++) jar(s, rack - 0.5 + i * 0.3, 1.78, -D + 0.45, PACKETS[(i * 2 + 1) % 7])
  }
  s.sign('poster-tiffin', 0.5, 2.25, -D + 0.16, 1.1, 0.75)
  s.sign('poster-rice', 1.9, 1.45, -D + 0.16, 0.8, 0.55)
  s.sign('poster-chai', 3.6, 2.3, -D + 0.16, 0.9, 0.6)
  // The small fridge stands on a steel table, as it does there.
  s.box(STEEL_DARK, 0.6, 0, -D + 0.5, 0.9, 0.8, 0.6)
  s.box('#eef0ee', 0.6, 0.8, -D + 0.5, 0.5, 0.85, 0.5)
  s.lit(0.6, 1.22, -D + 0.76, 0.42, 0.7)
  for (let shelf = 0; shelf < 3; shelf++) for (let i = 0; i < 4; i++) s.post(['#2f62c8', '#c8322a', '#e8e2d2', '#2c8a52'][(i + shelf) % 4], 0.45 + i * 0.1, 0.9 + shelf * 0.23, -D + 0.78, 0.03, 0.12)
  s.pane(0.6, 1.22, -D + 0.8, 0.44, 0.72, 0.012)
  s.solid(0.6, -D + 0.5, 0.9, 0.7)
  freezer(s.at(2.9, -D + 0.75), 1.5, '#c8281e')
  s.box('#c8281e', 2.9, 0.08, -D + 1.09, 1.5, 0.5, 0.012)
  // The cooking bench behind the counter: the big milk vessels and the pan the chai is pulled in.
  s.box(STEEL_DARK, -1.6, 0, -2.5, 4.2, 0.84, 0.8)
  s.box(STEEL, -1.6, 0.84, -2.5, 4.3, 0.04, 0.86)
  for (const [u, r, h] of [[-3.2, 0.3, 0.42], [-0.2, 0.24, 0.3]]) vessel(s, u, 0.92, -2.5, r, h)
  for (const u of [-2.3, -1.2]) {
    vessel(s, u, 0.92, -2.5, 0.4, 0.46, false)
    s.cylinder('#f1ecdc', u, 1.34, -2.5, 0.37, 0.02)
    s.cylinder('#2a2a2a', u, 0.88, -2.5, 0.3, 0.04)
  }
  s.cylinder(STEEL, -1.3, 1.01, -0.52, 0.11, 0.1)
  s.cylinder('#b9793f', -1.3, 1.09, -0.52, 0.1, 0.015)
  s.rod('#2a2826', -1.3, 1.09, -0.72, 0.012, 0.22, true)
  for (let i = 0; i < 5; i++) {
    const [u, v] = [-2.05 + (i % 3) * 0.11 + (i > 2 ? 0.055 : 0), -0.2 - (i > 2 ? 0.1 : 0)]
    s.post('#b9793f', u, 1.01, v, 0.027, 0.068)
    s.jarGlass(u, 1.01, v, 0.03, 0.085)
  }
  s.cylinder(STEEL, 0.9, 1.01, -0.45, 0.15, 0.46)
  s.cylinder(STEEL_DARK, 0.9, 1.47, -0.45, 0.11, 0.16)
  fridge(s.at(4.3, -3.6, -0.5), '#eef0ee')
  s.tube(-2.3, roof(-1.2) - 0.12, -1.2, 1.2)
  s.tube(2.3, roof(-1.2) - 0.12, -1.2, 1.2)
  s.tube(0, roof(-4.6) - 0.12, -4.6, 1.2)
  s.fan(0, roof(-2.4) - 0.6, -2.4)
  s.fan(-2.6, roof(1.3) - 0.58, 1.3)
  s.fan(2.6, roof(1.3) - 0.58, 1.3)
  // Round the end: gas for the kitchen, the wash basin, the water cooler.
  for (let i = 0; i < 2; i++) {
    const [u, v] = [-W / 2 - 0.45 - i * 0.42, 0.5 + i * 0.1]
    s.cylinder('#a8482e', u, 0, v, 0.16, 0.6)
    s.ball('#a8482e', u, 0.6, v, 0.16, 0.6)
    s.cylinder('#7a3220', u, 0.68, v, 0.09, 0.12)
  }
  s.solid(-W / 2 - 0.65, 0.55, 0.9, 0.45)
  const basin = s.at(-W / 2 - 0.45, -2.2, -Math.PI / 2)
  basin.box('#d9d4c4', 0, 0, 0, 1.3, 0.8, 0.5)
  basin.box(STEEL, 0, 0.8, 0, 1.3, 0.04, 0.5)
  basin.box('#9aa1a6', 0, 0.78, 0.02, 1.1, 0.03, 0.36)
  for (const u of [-0.35, 0.35]) {
    basin.post(STEEL, u, 0.84, -0.2, 0.012, 0.2)
    basin.rod(STEEL, u, 1.04, -0.13, 0.012, 0.14, true)
  }
  basin.solid(0, 0, 1.3, 0.5)
  s.sign('hands', -W / 2 - 0.06, 1.6, -2.2, 0.5, 0.24, -Math.PI / 2)
  const cooler = s.at(-W / 2 - 0.5, -4.2, -Math.PI / 2)
  cooler.box(STEEL, 0, 0.1, 0, 0.6, 1.25, 0.55)
  cooler.box(STEEL_DARK, 0, 0.75, 0.28, 0.5, 0.03, 0.14)
  for (const u of [-0.12, 0.12]) cooler.post('#2f62c8', u, 0.95, 0.3, 0.015, 0.06, { pitch: Math.PI / 2 })
  cooler.solid(0, 0, 0.6, 0.55)
  s.sign('cold', -W / 2 - 0.06, 1.65, -4.2, 0.5, 0.24, -Math.PI / 2)
  for (let i = 0; i < 4; i++) crate(s.at(W / 2 + 0.45, -6.3 - (i % 2) * 0.45, Math.PI / 2), Math.floor(i / 2) * 0.27, PLASTIC[(i + 1) % 2], '#d9d9d9')
  // The small kiosk at the Snow Cube end: blue, with one wall in red and white stripes and a rough patch of yellow and green.
  const kiosk = s.at(W / 2 + 2.0, -3.4)
  kiosk.box(BLUES[0], 0, 0, -1.1, 2.3, 2.35, 2.2)
  kiosk.box('#1f6f96', 0, 2.35, -1.0, 2.6, 0.06, 2.7)
  for (let i = 0; i < 11; i++) {
    kiosk.box(i % 2 ? '#f1eee6' : '#c8281e', -1.05 + i * 0.21, 0.05, 0.012, 0.21, 2.25, 0.02)
    kiosk.box(i % 2 ? '#c8281e' : '#f1eee6', -1.162, 0.05, -2.1 + i * 0.2, 0.02, 2.25, 0.2)
  }
  kiosk.box('#e8c62a', 0.25, 1.0, 0.03, 0.75, 0.62, 0.012)
  kiosk.box('#3f9a3a', 0.02, 1.32, 0.036, 0.42, 0.4, 0.012)
  kiosk.box('#2f62c8', 0.5, 0.92, 0.036, 0.3, 0.28, 0.012)
  kiosk.solid(0, -1.1, 2.3, 2.2)
  queueRail(s.at(3.6, 0.35), 1.8)
  // The yard: thin trees, stand-up tables in their shade, bins on posts, cycles against the hedge.
  for (const [u, v, size] of [[-6.6, 7.2, 0.72], [-2.2, 8.2, 0.62], [3.0, 9.6, 0.68], [6.6, 4.4, 0.58], [9.4, 9.2, 0.7], [15, 6.6, 0.64], [-8.6, 2.6, 0.66], [13.6, 10.4, 0.6]]) {
    s.tree(u, v, size, ['#7fa63f', '#8db546', '#76a048'][Math.floor(next() * 3)], next() < 0.6 ? 'broad2' : 'broad')
  }
  for (const [u, v] of TABLES) standTable(s.at(u, v))
  for (const [u, v] of [[-4.6, 3.6], [6.4, 10.6], [13.8, 3.2]]) postBin(s.at(u, v, next() * 6))
  chair(s.at(-7.4, 4.4, 2.4), PLASTIC[0])
  chair(s.at(-8.2, 5.2, 1.2), PLASTIC[0])
  cycle(s.at(-8.4, 9.9, Math.PI / 2 + 0.2), '#1e1e1e', 0.1)
  cycle(s.at(-7.5, 10.0, Math.PI / 2 + 0.1), '#2c5a3a', 0.12)
  cycle(s.at(16, 9.9, Math.PI / 2 - 0.2), '#5a1e1e', 0.1)
}

/**
 * Snow Cube, as the videos show it: a small one-hatch kiosk under a blue lean-to roof, navy boards and a teal shutter,
 * and beside it a striped tarpaulin over a glass case of snacks. The lettering here is plain paint, not their sign.
 */
export function snowcube(s: Sketch) {
  const [W, D, H] = [2.7, 2.2, 2.3]
  const NAVY = '#2b3478'
  const WALL = '#e9ecee'
  s.pave(-5, 3.4, -D - 0.5, 2.3, 'concrete')
  s.box(WALL, 0, 0, -D, W, H, 0.1)
  for (const side of [-1, 1]) s.box(WALL, (side * (W - 0.1)) / 2, 0, -D / 2, 0.1, H, D)
  s.box('#cfd3d6', 0, H, -D / 2, W + 0.1, 0.06, D + 0.1)
  s.solid(0, -D / 2, W, D)
  // The front: navy strips either side, the name below, a row of little pictures above, and the hatch between.
  const [hatch, sill, top] = [1.8, 0.98, 1.95]
  for (const side of [-1, 1]) s.box(NAVY, side * (hatch / 2 + (W - hatch) / 4), 0, -0.04, (W - hatch) / 2, H, 0.08)
  s.box(NAVY, 0, 0, -0.04, hatch, sill, 0.08)
  s.box('#17181c', 0, top, -0.04, hatch, H - top, 0.08)
  s.sign('snowcube-menu', -1.125, 1.36, 0.005, 0.4, 1.62)
  s.sign('snowcube-more', 1.125, 1.36, 0.005, 0.4, 1.62)
  s.sign('snowcube', 0, 0.5, 0.005, 1.8, 0.36)
  s.sign('snowcube-pictures', 0, 2.125, 0.005, 1.78, 0.33)
  s.box('#b9c0c5', 0, sill, 0.06, hatch + 0.06, 0.04, 0.34)
  s.rod('#1f5a78', 0, top - 0.1, 0.03, 0.1, hatch, false, false)
  for (let i = 0; i < 3; i++) s.box(i % 2 ? '#1f5a78' : '#1f4f68', 0, top - 0.26 - i * 0.06, 0.03, hatch, 0.056, 0.02)
  s.box('#1b1d21', 0, sill, -D + 0.12, hatch, top - sill, 0.02)
  // Seen through the hatch: the soft-serve machine, cones, cups, a blender.
  s.box(STEEL, -0.45, sill, -0.75, 0.5, 0.7, 0.55)
  s.box('#2b2d31', -0.45, sill + 0.4, -0.47, 0.4, 0.2, 0.02)
  for (const u of [-0.56, -0.34]) s.post('#1b1b1b', u, sill + 0.28, -0.44, 0.012, 0.1, { pitch: 1.1 })
  s.box('#e9ecee', 0.4, sill - 0.04, -0.6, 1.0, 0.04, 0.9)
  for (let i = 0; i < 5; i++) s.cylinder('#c8964e', 0.15, sill + i * 0.03, -0.3, 0.03 - i * 0.002, 0.1)
  for (let i = 0; i < 6; i++) s.jarGlass(0.4 + (i % 3) * 0.09, sill, -0.34 + Math.floor(i / 3) * 0.09, 0.034, 0.12)
  s.cylinder('#2a2a2a', 0.75, sill, -0.7, 0.09, 0.14)
  s.jarGlass(0.75, sill + 0.14, -0.7, 0.075, 0.24)
  s.cylinder('#7a4a2a', 0.75, sill + 0.14, -0.7, 0.066, 0.13)
  s.tube(0, top - 0.02, -0.5, 1.0)
  // The lean-to roof on thin blue posts.
  const roof = (v: number) => 2.82 - ((v + D + 0.3) / (D + 2.5)) * 0.42
  awning(s, -W / 2 - 0.55, W / 2 + 0.55, -D - 0.3, roof(-D - 0.3), 2.2, roof(2.2), [BLUES[0], '#3a9cc0'], 0.3)
  for (const u of [-W / 2 - 0.45, W / 2 + 0.45]) {
    s.post('#38658a', u, 0, 2.05, 0.03, roof(2.05) - 0.03)
    s.post('#38658a', u, 0, -D - 0.15, 0.03, roof(-D - 0.15) - 0.03)
    s.solidCircle(u, 2.05, 0.08)
  }
  s.rod('#38658a', 0, roof(2.05) - 0.05, 2.05, 0.022, W + 0.9)
  s.tube(0, roof(1.2) - 0.12, 1.2, 1.2)
  freezer(s.at(W / 2 + 0.25, -0.75, -Math.PI / 2), 1.5, '#3d9bd1')
  // The snack corner beside it: an orange and yellow tarpaulin over a glass case.
  const snack = s.at(-3.3, 0.2)
  for (const [u, v] of [[-1.3, -1.2], [1.3, -1.2], [-1.3, 1.4], [1.3, 1.4]]) snack.post('#8a9196', u, 0, v, 0.025, v > 0 ? 2.1 : 2.4)
  awning(snack, -1.5, 1.5, -1.4, 2.45, 1.7, 2.08, ['#e7a534', '#f0c53a'], 0.25)
  for (let i = 0; i < 12; i++) snack.box(i % 2 ? '#e7a534' : '#f0c53a', -1.375 + i * 0.25, 1.9, 1.7, 0.25, 0.2, 0.01)
  snack.box('#d9dcde', 0, 0, 0, 1.5, 0.55, 0.6)
  for (const u of [-0.74, 0.74]) for (const v of [-0.29, 0.29]) snack.box('#b9c0c5', u, 0.55, v, 0.03, 0.75, 0.03)
  snack.box('#b9c0c5', 0, 1.3, 0, 1.52, 0.03, 0.62)
  for (let shelf = 0; shelf < 2; shelf++) {
    snack.box('#e6e9ea', 0, 0.56 + shelf * 0.36, 0, 1.44, 0.012, 0.54)
    for (let i = 0; i < 9; i++) snack.ball(['#c98a3a', '#d9a23a', '#a86a26'][(i + shelf) % 3], -0.6 + i * 0.15, 0.61 + shelf * 0.36, (i % 2) * 0.14 - 0.07, 0.055, 0.7)
  }
  snack.pane(0, 0.93, 0, 1.48, 0.74, 0.58)
  snack.box('#b6d93a', 0.4, 1.33, 0, 0.5, 0.3, 0.4)
  snack.solid(0, 0, 1.5, 0.6)
  snack.tube(0, 2.05, 0.4, 0.6)
}

/** The ceiling fan: three blades and a hub, hanging from the origin. */
export function fanShape() {
  const parts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.09, 0.09, 0.1, 10)]
  for (let i = 0; i < 3; i++) parts.push(new THREE.BoxGeometry(0.14, 0.012, 0.6).translate(0, 0, 0.38).rotateY((i * Math.PI * 2) / 3))
  return merged(parts.map(part => part.toNonIndexed()))
}
