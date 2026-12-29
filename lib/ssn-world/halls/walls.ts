import * as THREE from 'three'
import { PAINT, wallMaterial, type WallKind } from './facade'
import { FLOOR } from './plan'
import type { Hall, Point } from '../types'

/** What the shader needs to know about the building a wall belongs to. */
export type Style = { paint: Hall['look']; seed: number; floors: number; floor: number }

/** Metres across one tile of walls. Each tile is one mesh, so whatever is behind you or off to the side is never drawn. */
const TILE = 420

type Tile = { position: number[]; normal: number[]; uv: number[]; look: number[]; index: number[] }

/** Every wall on campus, gathered into one mesh per map tile. */
export class Walls {
  private tiles = new Map<string, Tile>()

  private tile(x: number, z: number) {
    const key = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`
    let tile = this.tiles.get(key)
    if (!tile) this.tiles.set(key, tile = { position: [], normal: [], uv: [], look: [], index: [] })
    return tile
  }

  /** One upright rectangle from a to b, seen from the right-hand side of that direction. `u` counts bays. */
  quad(a: Point, b: Point, y0: number, y1: number, kind: WallKind, u0: number, u1: number, bay: number, { paint, seed, floors, floor }: Style) {
    const { position, normal, uv, look, index } = this.tile(a[0], a[1])
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const [nx, nz] = [(b[1] - a[1]) / length, -(b[0] - a[0]) / length]
    const start = position.length / 3
    const [v0, v1] = [(y0 - floor) / FLOOR, (y1 - floor) / FLOOR]
    position.push(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1])
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1)
    // Whole numbers only: a value carried across a wall can arrive a hair off, and the shader takes these apart.
    const packed = Math.floor(floors) * 8 + PAINT[paint]
    const chance = Math.round(seed * 255) / 255
    for (let k = 0; k < 4; k++) {
      normal.push(nx, 0, nz)
      look.push(kind, packed, chance, bay)
    }
    index.push(start, start + 2, start + 1, start, start + 3, start + 2)
  }

  build(parent: THREE.Object3D, light: boolean) {
    const material = wallMaterial(light)
    for (const tile of this.tiles.values()) {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(tile.position, 3))
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(tile.normal, 3))
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(tile.uv, 2))
      geometry.setAttribute('look', new THREE.Float32BufferAttribute(tile.look, 4))
      geometry.setIndex(tile.index)
      const mesh = new THREE.Mesh(geometry, material)
      mesh.castShadow = mesh.receiveShadow = true
      mesh.matrixAutoUpdate = false
      parent.add(mesh)
    }
    this.tiles.clear()
  }
}
