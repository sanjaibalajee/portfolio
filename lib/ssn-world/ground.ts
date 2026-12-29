import * as THREE from 'three'
import { soilAt, type Land, type Soil } from './land-data'
import { flatLook, flatSurface, isLaid, laidSurface, soilSurface, SWARD, type Laid } from './land-surface'
import { shared, surface, type Surface } from './materials'
import type { Point } from './types'

const AREA = { x: -1000, z: -450, width: 1960, depth: 1020 }
const PIXEL = 0.7
/** The tint map is coarser: it only has to say roughly where the shade and bare earth are. */
const TINT = 2
/** Where the grass is kept short. */
const LAWN = 1.4
const MOWN = new Set<Surface | Laid>(['lawn', 'turf'])
/** How tall the blades stand on a lawn, against 1 for the wildest scrub. */
const SHORT = 0.24

const OPEN = 1
const SOLID = 2

type Layer = { kind: Surface | Laid; order: number; under: number[]; over: number[] }

/**
 * The flat ground, plus a small map of it: what is paved or mown (no wild grass, no trees)
 * and what is solid (you can't walk through it).
 */
export class Ground {
  private layers = new Map<string, Layer>()
  /** The picture of `tints` that is on the graphics card. */
  private tint: THREE.Texture | null = null
  /** Open ground is painted in red, solid things in green and doorways through them in blue. */
  private paint: CanvasRenderingContext2D
  private tints: CanvasRenderingContext2D
  private lawns: CanvasRenderingContext2D
  private mown = new Uint8Array(0)
  /** Lawns and what is laid across them, drawn in the same order as the ground itself once everything is known. */
  private mowing: { mown: boolean; order: number; draw: (c: CanvasRenderingContext2D) => void }[] = []
  private land: Land | null = null
  /** On slow machines the open ground is drawn with a much plainer shader. */
  plain = false
  private blob: HTMLCanvasElement[]
  private map = new Uint8Array(0)
  private columns = Math.ceil(AREA.width / PIXEL)
  private rows = Math.ceil(AREA.depth / PIXEL)

  constructor() {
    const layer = (pixel: number, frequent: boolean) => {
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(AREA.width / pixel)
      canvas.height = Math.ceil(AREA.depth / pixel)
      const c = canvas.getContext('2d', { willReadFrequently: frequent })!
      c.fillStyle = '#000'
      c.fillRect(0, 0, canvas.width, canvas.height)
      c.scale(1 / pixel, 1 / pixel)
      c.translate(-AREA.x, -AREA.z)
      c.lineCap = c.lineJoin = 'round'
      c.globalCompositeOperation = 'lighter'
      return c
    }
    this.paint = layer(PIXEL, true)
    this.tints = layer(TINT, false)
    this.lawns = layer(LAWN, true)
    this.lawns.globalCompositeOperation = 'source-over'
    this.blob = ['255,0,0', '0,255,0'].map(colour => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 64
      const c = canvas.getContext('2d')!
      const fade = c.createRadialGradient(32, 32, 0, 32, 32, 32)
      fade.addColorStop(0, `rgba(${colour},1)`)
      fade.addColorStop(0.55, `rgba(${colour},.6)`)
      fade.addColorStop(1, `rgba(${colour},0)`)
      c.fillStyle = fade
      c.fillRect(0, 0, 64, 64)
      return canvas
    })
  }

  /** What the aerial survey found, if it loaded. Hand it over before anything is laid. */
  lay(land: Land | null) {
    this.land = land
  }

  /** The soil the survey found here, or null without a survey. */
  soil(x: number, z: number): Soil | null {
    return this.land ? soilAt(this.land, x, z) : null
  }

  /** Whatever is laid over a lawn stops it being one; a lawn laid over anything makes it one. */
  private mow(kind: Surface | Laid | null, order: number, draw: (c: CanvasRenderingContext2D) => void) {
    this.mowing.push({ mown: kind !== null && MOWN.has(kind), order, draw })
  }

  private layer(kind: Surface | Laid, order: number) {
    const key = `${order}-${kind}`
    let layer = this.layers.get(key)
    if (!layer) this.layers.set(key, layer = { kind, order, under: [], over: [] })
    return layer
  }

  private trace(c: CanvasRenderingContext2D, rings: Point[][]) {
    c.beginPath()
    for (const ring of rings) {
      ring.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z)))
      c.closePath()
    }
  }

  fill(ring: Point[], kind: Surface, order: number, open = true, holes: Point[][] = []) {
    const flat = (points: Point[]) => points.map(([x, z]) => new THREE.Vector2(x, z))
    const all = [ring, ...holes].flat()
    const out = this.layer(kind, order).over
    for (const triangle of THREE.ShapeUtils.triangulateShape(flat(ring), holes.map(flat))) {
      const [a, b, c] = triangle.map(i => all[i])
      const up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0
      for (const [x, z] of up ? [a, b, c] : [a, c, b]) out.push(x, z, -1, 0)
    }
    if (open) this.open(ring)
    this.mow(kind, order, c => {
      this.trace(c, [ring, ...holes])
      c.fill('evenodd')
    })
  }

  disc(x: number, z: number, inner: number, outer: number, kind: Surface, order: number) {
    const out = this.layer(kind, order).over
    const sides = outer > 8 ? 72 : 32
    for (let i = 0; i < sides; i++) {
      const [a, b] = [(i / sides) * Math.PI * 2, ((i + 1) / sides) * Math.PI * 2]
      const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)]
      out.push(x + ca * outer, z + sa * outer, -1, 0, x + cb * inner, z + sb * inner, -1, 0, x + cb * outer, z + sb * outer, -1, 0)
      if (inner > 0) out.push(x + ca * outer, z + sa * outer, -1, 0, x + ca * inner, z + sa * inner, -1, 0, x + cb * inner, z + sb * inner, -1, 0)
    }
    this.openCircle(x, z, outer)
    this.mow(kind, order, c => {
      c.beginPath()
      c.arc(x, z, outer, 0, Math.PI * 2)
      c.arc(x, z, inner, 0, Math.PI * 2, true)
      c.fill()
    })
  }

  /** A strip along a line. Each point knows how far across and along the strip it is, for edges and markings. */
  ribbon(line: Point[], width: number, kind: Surface | Laid, order: number, open = true) {
    const { under, over } = this.layer(kind, order)
    const half = width / 2
    let walked = 0
    for (let i = 0; i < line.length; i++) {
      const [ax, az] = line[i]
      if (i > 0) {
        const [bx, bz] = line[i - 1]
        const length = Math.hypot(ax - bx, az - bz)
        if (length > 0.01) {
          const [nx, nz] = [(-(az - bz) / length) * half, ((ax - bx) / length) * half]
          for (const side of [1, -1]) {
            const [ex, ez] = [nx * side, nz * side]
            const corners = [[bx, bz, 0, walked], [ax, az, 0, walked + length], [ax + ex, az + ez, 1, walked + length], [bx + ex, bz + ez, 1, walked]]
            for (const k of side > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) over.push(...corners[k])
          }
          walked += length
        }
      }
      // A round patch closes the gap at each end and wherever the line turns.
      const [before, after] = [line[i - 1], line[i + 1]]
      const straight = before && after && Math.abs(Math.atan2(after[1] - az, after[0] - ax) - Math.atan2(az - before[1], ax - before[0])) < 0.05
      for (let k = 0; k < 10 && !straight; k++) {
        const [a, b] = [(k / 10) * Math.PI * 2, ((k + 1) / 10) * Math.PI * 2]
        under.push(ax, az, 0, walked, ax + Math.cos(b) * half, az + Math.sin(b) * half, 1, walked, ax + Math.cos(a) * half, az + Math.sin(a) * half, 1, walked)
      }
    }
    const stroke = (c: CanvasRenderingContext2D, wide: number) => {
      c.lineWidth = wide
      c.beginPath()
      line.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z)))
      c.stroke()
    }
    if (width > 0.5) this.mow(kind, order, c => stroke(c, width))
    if (!open) return
    this.paint.strokeStyle = '#f00'
    stroke(this.paint, width + 0.8)
  }

  private open(ring: Point[]) {
    this.trace(this.paint, [ring])
    this.paint.fillStyle = '#f00'
    this.paint.fill()
  }

  private openCircle(x: number, z: number, radius: number) {
    this.paint.fillStyle = '#f00'
    this.paint.beginPath()
    this.paint.arc(x, z, radius, 0, Math.PI * 2)
    this.paint.fill()
  }

  /** Keeps trees and long grass off a patch. */
  clear(ring: Point[]) {
    this.open(ring)
    this.mow(null, Infinity, c => {
      this.trace(c, [ring])
      c.fill()
    })
  }

  clearCircle(x: number, z: number, radius: number) {
    this.openCircle(x, z, radius)
    this.mow(null, Infinity, c => {
      c.beginPath()
      c.arc(x, z, radius, 0, Math.PI * 2)
      c.fill()
    })
  }

  block(rings: Point[][]) {
    this.trace(this.paint, rings)
    this.paint.fillStyle = '#0f0'
    this.paint.fill('evenodd')
  }

  blockCircle(x: number, z: number, radius: number) {
    this.paint.fillStyle = '#0f0'
    this.paint.beginPath()
    this.paint.arc(x, z, radius, 0, Math.PI * 2)
    this.paint.fill()
  }

  /** A solid rectangle centred on x, z. */
  blockBox(x: number, z: number, w: number, d: number, yaw = 0) {
    this.block([box(x, z, w, d, yaw)])
  }

  /** A thin solid line: a wall or a fence. */
  blockLine(line: Point[], width: number) {
    const c = this.paint
    c.strokeStyle = '#0f0'
    c.lineWidth = width
    c.beginPath()
    line.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z)))
    c.stroke()
  }

  /** Cuts a way through whatever is solid here: a passage into a courtyard, say. */
  unblock(ring: Point[]) {
    this.trace(this.paint, [ring])
    this.paint.fillStyle = '#00f'
    this.paint.fill()
  }

  /** Shade and fallen leaves under a tree. */
  shade(x: number, z: number, radius: number, strength = 1) {
    this.tints.globalAlpha = strength
    this.tints.drawImage(this.blob[0], x - radius, z - radius, radius * 2, radius * 2)
  }

  /** Bare red earth, where feet or roots keep the grass away. */
  bare(x: number, z: number, radius: number, strength = 1) {
    this.tints.globalAlpha = strength
    this.tints.drawImage(this.blob[1], x - radius, z - radius, radius * 2, radius * 2)
  }

  /** Everything outside this ring is someone else's land. */
  fence(ring: Point[]) {
    const c = this.tints
    c.globalAlpha = 1
    c.fillStyle = '#00f'
    c.fillRect(AREA.x, AREA.z, AREA.width, AREA.depth)
    c.globalCompositeOperation = 'source-over'
    c.fillStyle = '#000'
    this.trace(c, [ring])
    c.fill()
    c.globalCompositeOperation = 'lighter'
  }

  /** Reads the painted map back, a strip at a time. Call once everything is placed. */
  *settle() {
    this.map = new Uint8Array(this.columns * this.rows)
    const strip = 96
    for (let top = 0; top < this.rows; top += strip) {
      const height = Math.min(strip, this.rows - top)
      const { data } = this.paint.getImageData(0, top, this.columns, height)
      const start = top * this.columns
      for (let i = 0; i < this.columns * height; i++) {
        this.map[start + i] = (data[i * 4] > 110 ? OPEN : 0) | (data[i * 4 + 1] > 110 && data[i * 4 + 2] < 110 ? SOLID : 0)
      }
      yield
    }
    this.paint.canvas.width = this.paint.canvas.height = 0
    for (const { mown, draw } of this.mowing.sort((a, b) => a.order - b.order)) {
      this.lawns.fillStyle = this.lawns.strokeStyle = mown ? '#fff' : '#000'
      draw(this.lawns)
    }
    this.mowing.length = 0
    const { width, height } = this.lawns.canvas
    const { data } = this.lawns.getImageData(0, 0, width, height)
    this.mown = new Uint8Array(width * height)
    for (let i = 0; i < this.mown.length; i++) this.mown[i] = data[i * 4] > 110 ? 1 : 0
    this.lawns.canvas.width = this.lawns.canvas.height = 0
  }

  /** True on a lawn or a pitch that nothing has since been laid over. */
  isMown = (x: number, z: number) => {
    const across = Math.ceil(AREA.width / LAWN)
    const column = Math.floor((x - AREA.x) / LAWN)
    const row = Math.floor((z - AREA.z) / LAWN)
    return column >= 0 && row >= 0 && column < across && this.mown[row * across + column] === 1
  }

  private cell(x: number, z: number) {
    const column = Math.floor((x - AREA.x) / PIXEL)
    const row = Math.floor((z - AREA.z) / PIXEL)
    return column < 0 || row < 0 || column >= this.columns || row >= this.rows ? -1 : row * this.columns + column
  }

  /** Makes one small spot solid after the map has been read back: a lamp post, say. */
  mark(x: number, z: number) {
    const cell = this.cell(x, z)
    if (cell >= 0) this.map[cell] |= SOLID
  }

  /** The same for something with a footprint: a bench, a cabin. Also keeps trees and long grass off it. */
  markBox(x: number, z: number, w: number, d: number, yaw = 0, solid = true) {
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)]
    for (let a = -w / 2; a <= w / 2 + 0.01; a += Math.min(0.45, w)) for (let b = -d / 2; b <= d / 2 + 0.01; b += Math.min(0.45, d)) {
      const cell = this.cell(x + a * cos + b * sin, z - a * sin + b * cos)
      if (cell >= 0) this.map[cell] |= solid ? SOLID | OPEN : OPEN
    }
  }

  private at(x: number, z: number) {
    const cell = this.cell(x, z)
    return cell < 0 ? 0 : this.map[cell]
  }

  isSolid = (x: number, z: number) => (this.at(x, z) & SOLID) > 0

  isOpen = (x: number, z: number) => (this.at(x, z) & OPEN) > 0

  /** True when nothing paved, mown or built lies within `margin` metres. */
  isWild(x: number, z: number, margin: number) {
    if (this.at(x, z)) return false
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4
      if (this.at(x + Math.cos(angle) * margin, z + Math.sin(angle) * margin)) return false
    }
    return true
  }

  /**
   * For the grass blades, a texture of two numbers at each spot: how tall the grass stands, 0 to 1
   * (nothing on paving, short on lawns, long in the wild), and how dry it is.
   */
  texture() {
    const pixels = new Uint8Array(this.map.length * 2)
    for (let row = 0; row < this.rows; row++) for (let column = 0; column < this.columns; column++) {
      const i = row * this.columns + column
      const [x, z] = [AREA.x + (column + 0.5) * PIXEL, AREA.z + (row + 0.5) * PIXEL]
      if (this.map[i] & SOLID) continue
      const soil = this.land ? soilAt(this.land, x, z) : 'grass'
      if (this.map[i]) pixels[i * 2] = this.isMown(x, z) ? SHORT * 255 : 0
      else {
        pixels[i * 2] = SWARD[soil] * 255
        pixels[i * 2 + 1] = soil === 'dry' ? 255 : soil === 'scrub' ? 90 : 0
      }
    }
    const map = new THREE.DataTexture(pixels, this.columns, this.rows, THREE.RGFormat)
    map.unpackAlignment = 1
    map.magFilter = map.minFilter = THREE.LinearFilter
    map.needsUpdate = true
    return { map, area: new THREE.Vector4(AREA.x, AREA.z, this.columns * PIXEL, this.rows * PIXEL), short: SHORT }
  }

  /** Takes back the picture every surface reads, unless another world's has taken its place. The meshes go with the scene. */
  dispose() {
    this.tint?.dispose()
    if (shared.tint.value === this.tint) shared.tint.value = null
  }

  /** Puts the ground in the scene, one mesh at a time: call `next` until it is done. */
  *build(parent: THREE.Object3D): Generator<undefined, void> {
    const tint = new THREE.CanvasTexture(this.tints.canvas)
    tint.flipY = false
    tint.generateMipmaps = false
    tint.minFilter = THREE.LinearFilter
    shared.tint.value = this.tint = tint
    shared.area.value.set(AREA.x, AREA.z, this.tints.canvas.width * TINT, this.tints.canvas.height * TINT)

    const mesh = (vertices: number[], material: THREE.Material, order: number, lanes = true, looks?: number[]) => {
      const count = vertices.length / 4
      const position = new Float32Array(count * 3)
      const normal = new Float32Array(count * 3)
      const lane = new Float32Array(count * (looks ? 3 : 2))
      for (let i = 0; i < count; i++) {
        position[i * 3] = vertices[i * 4]
        position[i * 3 + 2] = vertices[i * 4 + 1]
        normal[i * 3 + 1] = 1
        lane[i * (looks ? 3 : 2)] = vertices[i * 4 + 2]
        lane[i * (looks ? 3 : 2) + 1] = vertices[i * 4 + 3]
        if (looks) lane[i * 3 + 2] = looks[i * 4 + 3]
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
      geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
      if (lanes) geometry.setAttribute('lane', new THREE.BufferAttribute(lane, looks ? 3 : 2))
      if (looks) geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(looks.filter((_, i) => i % 4 < 3)), 3))
      const out = new THREE.Mesh(geometry, material)
      out.renderOrder = order
      out.receiveShadow = true
      out.matrixAutoUpdate = false
      parent.add(out)
    }
    yield
    const far = 6000
    mesh([-far, -far, -1, 0, -far, far, -1, 0, far, far, -1, 0, -far, -far, -1, 0, far, far, -1, 0, far, -far, -1, 0], soilSurface(this.land, this.plain), -100, false)
    yield
    const sorted = [...this.layers.values()].sort((a, b) => a.order - b.order || (a.kind < b.kind ? -1 : 1))
    if (this.plain) {
      // One mesh for everything but water, its triangles in drawing order, each corner carrying its surface's colour.
      const [all, looks]: number[][] = [[], []]
      for (const { kind, order, under, over } of sorted) {
        if (kind === 'water') {
          mesh(under.concat(over), surface(kind, true), -90 + order)
          yield
          continue
        }
        const { colour, mark } = flatLook(kind)
        for (const part of [under, over]) for (let i = 0; i < part.length; i += 4) {
          all.push(part[i], part[i + 1], part[i + 2], part[i + 3])
          looks.push(colour[0], colour[1], colour[2], mark)
        }
      }
      yield
      mesh(all, flatSurface(), -80, true, looks)
      this.layers.clear()
      return
    }
    // Ours alone, and shared between the meshes of one kind: they go with the scene.
    const coats = new Map<Surface | Laid, THREE.Material>()
    const coat = (kind: Surface | Laid) => {
      const made = coats.get(kind) ?? (isLaid(kind) ? laidSurface(kind) : surface(kind, true))
      coats.set(kind, made)
      return made
    }
    // Neighbours in drawing order that share a surface go out as one mesh.
    for (let i = 0; i < sorted.length;) {
      const { kind, order } = sorted[i]
      const [under, over]: number[][] = [[], []]
      for (; i < sorted.length && sorted[i].kind === kind; i++) {
        for (const value of sorted[i].under) under.push(value)
        for (const value of sorted[i].over) over.push(value)
      }
      mesh(under.concat(over), coat(kind), -90 + order)
      yield
    }
    this.layers.clear()
  }
}

export function box(x: number, z: number, w: number, d: number, yaw = 0): Point[] {
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)]
  return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([a, b]): Point => [x + (a * cos + b * sin) / 2, z + (-a * sin + b * cos) / 2])
}
