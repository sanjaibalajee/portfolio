import * as THREE from 'three'
import { shared } from '../materials'
import type { Edge } from './plan'

const CELL = 110
/** How far a flattened part still stands off its wall, so the two never share a depth. */
const SKIN = 0.012

const grown = <T extends Float32Array | Int8Array | Uint8Array | Uint32Array>(old: T, size: number): T => {
  const next = new (old.constructor as new (size: number) => T)(size)
  next.set(old)
  return next
}

/** One neighbourhood's worth of parts, written straight into the arrays the graphics card will get. */
class Chunk {
  count = 0
  used = 0
  position = new Float32Array(3 * 1024)
  away = new Float32Array(3 * 1024)
  normal = new Int8Array(3 * 1024)
  colour = new Uint8Array(3 * 1024)
  index = new Uint32Array(6 * 1024)

  /** Adds a point and returns its number. Colours are kept as square roots, which is kinder to the dark ones in a single byte. */
  point(x: number, y: number, z: number, nx: number, ny: number, nz: number, { r, g, b }: THREE.Color, ax: number, ay: number, az: number) {
    const at = this.count * 3
    if (at + 3 > this.position.length) {
      const size = this.position.length * 2
      this.position = grown(this.position, size)
      this.away = grown(this.away, size)
      this.normal = grown(this.normal, size)
      this.colour = grown(this.colour, size)
    }
    this.position[at] = x
    this.position[at + 1] = y
    this.position[at + 2] = z
    this.away[at] = ax
    this.away[at + 1] = ay
    this.away[at + 2] = az
    this.normal[at] = nx * 127
    this.normal[at + 1] = ny * 127
    this.normal[at + 2] = nz * 127
    this.colour[at] = Math.sqrt(r) * 255
    this.colour[at + 1] = Math.sqrt(g) * 255
    this.colour[at + 2] = Math.sqrt(b) * 255
    return this.count++
  }

  triangle(a: number, b: number, c: number) {
    if (this.used + 3 > this.index.length) this.index = grown(this.index, this.index.length * 2)
    this.index[this.used++] = a
    this.index[this.used++] = b
    this.index[this.used++] = c
  }
}

/**
 * The parts of a building that stand out from its walls: sunshades, sills, bands, pipes, tanks.
 * They are merged by neighbourhood and drawn only near the camera. Each point knows the way back to the
 * wall (or the spot) it grew from, and slides there as it nears the edge of that range, so nothing pops.
 */
export class Detail {
  private chunks = new Map<string, Chunk>()
  private p = new THREE.Vector3()

  private chunk(x: number, z: number) {
    const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`
    let chunk = this.chunks.get(key)
    if (!chunk) this.chunks.set(key, chunk = new Chunk())
    return chunk
  }

  /**
   * A box given by its eight corners as [along, up, out] in a frame: `origin` plus unit vectors `side` and `out` on the ground.
   * `fold` says how it flattens: 'wall' squashes it onto the plane out = 0, 'spot' shrinks it to the frame's origin.
   */
  private solid(origin: number[], side: number[], out: number[], lo: number[], hi: number[], colour: THREE.ColorRepresentation, fold: 'wall' | 'spot', faces = 'tbfnlr') {
    const chunk = this.chunk(origin[0], origin[2])
    const shade = this.shade(colour)
    // Walls are walked with outside on the right, free boxes the other way round: keep every face turned outwards.
    const mirrored = side[0] * out[1] - side[1] * out[0] < 0
    const [ox, oy, oz] = origin
    const [sx, sz] = side
    const [tx, tz] = out
    const point = (a: number, u: number, o: number, nx: number, ny: number, nz: number) => {
      const [x, y, z] = [ox + sx * a + tx * o, oy + u, oz + sz * a + tz * o]
      const back = Math.max(0, o - SKIN)
      if (fold === 'wall') chunk.point(x, y, z, nx, ny, nz, shade, tx * back, 0, tz * back)
      else chunk.point(x, y, z, nx, ny, nz, shade, x - ox, y - oy, z - oz)
    }
    const close = () => {
      const first = chunk.count - 4
      if (mirrored) {
        chunk.triangle(first, first + 2, first + 1)
        chunk.triangle(first, first + 3, first + 2)
      } else {
        chunk.triangle(first, first + 1, first + 2)
        chunk.triangle(first, first + 2, first + 3)
      }
    }
    const [a0, u0, o0] = lo
    const [a1, u1, o1] = hi
    for (let i = 0; i < faces.length; i++) {
      const face = faces[i]
      if (face === 'f') {
        point(a0, u0, o1, tx, 0, tz); point(a1, u0, o1, tx, 0, tz); point(a1, u1, o1, tx, 0, tz); point(a0, u1, o1, tx, 0, tz)
      } else if (face === 'n') {
        point(a1, u0, o0, -tx, 0, -tz); point(a0, u0, o0, -tx, 0, -tz); point(a0, u1, o0, -tx, 0, -tz); point(a1, u1, o0, -tx, 0, -tz)
      } else if (face === 't') {
        point(a0, u1, o1, 0, 1, 0); point(a1, u1, o1, 0, 1, 0); point(a1, u1, o0, 0, 1, 0); point(a0, u1, o0, 0, 1, 0)
      } else if (face === 'b') {
        // Turned a little outwards, so the underside takes the light of the wall rather than of the ground.
        const [nx, nz] = [tx * 0.8, tz * 0.8]
        point(a0, u0, o0, nx, -0.6, nz); point(a1, u0, o0, nx, -0.6, nz); point(a1, u0, o1, nx, -0.6, nz); point(a0, u0, o1, nx, -0.6, nz)
      } else if (face === 'l') {
        point(a0, u0, o0, -sx, 0, -sz); point(a0, u0, o1, -sx, 0, -sz); point(a0, u1, o1, -sx, 0, -sz); point(a0, u1, o0, -sx, 0, -sz)
      } else {
        point(a1, u0, o1, sx, 0, sz); point(a1, u0, o0, sx, 0, sz); point(a1, u1, o0, sx, 0, sz); point(a1, u1, o1, sx, 0, sz)
      }
      close()
    }
  }

  private shades = new Map<THREE.ColorRepresentation, THREE.Color>()

  /** Reading a colour from its name is slow, and the same few come round thousands of times. */
  private shade(colour: THREE.ColorRepresentation) {
    let shade = this.shades.get(colour)
    if (!shade) this.shades.set(colour, shade = new THREE.Color(colour))
    return shade
  }

  /** Something standing out from a wall: from `from` to `to` metres along it, between two heights, `depth` deep. */
  ledge(edge: Edge, from: number, to: number, y0: number, y1: number, depth: number, colour: THREE.ColorRepresentation, start = 0, ends = to - from < 3) {
    // The ends of a long band are hidden by the band round the corner, and not worth their triangles.
    const faces = `${y0 > 0.01 ? 'b' : ''}tf${start > 0.02 ? 'n' : ''}${ends ? 'lr' : ''}`
    this.solid([edge.a[0], 0, edge.a[1]], [edge.dx, edge.dz], [edge.nx, edge.nz], [from, y0, start], [to, y1, start + depth], colour, 'wall', faces)
  }

  /** A free-standing box with its base centred on x, z. `yaw` turns it as in the kit. */
  block(colour: THREE.ColorRepresentation, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) {
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)]
    this.solid([x, y, z], [cos, -sin], [sin, cos], [-w / 2, 0, -d / 2], [w / 2, h, d / 2], colour, 'spot', 'tfnlr')
  }

  /** An upright round thing: a pipe, a tank, a column. */
  post(colour: THREE.ColorRepresentation, x: number, y: number, z: number, radius: number, h: number, sides = 6, lid = false) {
    const chunk = this.chunk(x, z)
    const shade = this.shade(colour)
    const first = chunk.count
    for (let i = 0; i <= sides; i++) {
      const angle = (i / sides) * Math.PI * 2
      const [nx, nz] = [Math.cos(angle), Math.sin(angle)]
      chunk.point(x + nx * radius, y, z + nz * radius, nx, 0, nz, shade, nx * radius, 0, nz * radius)
      chunk.point(x + nx * radius, y + h, z + nz * radius, nx, 0, nz, shade, nx * radius, h, nz * radius)
    }
    for (let i = 0; i < sides; i++) {
      const k = first + i * 2
      chunk.triangle(k, k + 1, k + 3)
      chunk.triangle(k, k + 3, k + 2)
    }
    if (!lid) return
    const top = chunk.point(x, y + h, z, 0, 1, 0, shade, 0, h, 0)
    for (let i = 0; i < sides; i++) chunk.triangle(top, first + i * 2 + 3, first + i * 2 + 1)
  }

  /** A thin straight bar between two points: scaffolding, a rail, a brace. */
  bar(colour: THREE.ColorRepresentation, from: number[], to: number[], thickness: number) {
    const chunk = this.chunk(from[0], from[2])
    const shade = this.shade(colour)
    const axis = this.p.set(to[0] - from[0], to[1] - from[1], to[2] - from[2])
    const length = axis.length()
    axis.normalize()
    const u = new THREE.Vector3(axis.z, 0, -axis.x)
    if (u.lengthSq() < 1e-6) u.set(1, 0, 0)
    u.normalize()
    const v = new THREE.Vector3().crossVectors(axis, u)
    const first = chunk.count
    for (let i = 0; i <= 3; i++) {
      const angle = (i / 3) * Math.PI * 2
      const n = u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(v, Math.sin(angle))
      for (const t of [0, length]) {
        const at = [from[0] + axis.x * t + n.x * thickness, from[1] + axis.y * t + n.y * thickness, from[2] + axis.z * t + n.z * thickness]
        chunk.point(at[0], at[1], at[2], n.x, n.y, n.z, shade, at[0] - from[0], at[1] - from[1], at[2] - from[2])
      }
    }
    for (let i = 0; i < 3; i++) {
      const k = first + i * 2
      chunk.triangle(k, k + 3, k + 1)
      chunk.triangle(k, k + 2, k + 3)
    }
  }

  /** Returns a function that hides the neighbourhoods too far from the camera to show. */
  *build(parent: THREE.Object3D): Generator<undefined, (camera: THREE.Vector3) => void> {
    const material = new THREE.MeshLambertMaterial({ vertexColors: true })
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, { uDetail: shared.detail, uWet: shared.wet })
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 away;uniform float uDetail;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed-=away*smoothstep(uDetail*.55,uDetail*.9,distance(position,cameraPosition));')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uWet;')
        .replace('#include <color_fragment>', '// Colours are stored as square roots.\ndiffuseColor.rgb*=vColor.rgb*vColor.rgb*(1.-.22*uWet);')
    }
    material.customProgramCacheKey = () => 'hall-detail'
    const meshes: THREE.Mesh[] = []
    for (const chunk of this.chunks.values()) {
      const geometry = new THREE.BufferGeometry()
      const { count, used } = chunk
      geometry.setAttribute('position', new THREE.BufferAttribute(chunk.position.slice(0, count * 3), 3))
      geometry.setAttribute('normal', new THREE.BufferAttribute(chunk.normal.slice(0, count * 3), 3, true))
      geometry.setAttribute('color', new THREE.BufferAttribute(chunk.colour.slice(0, count * 3), 3, true))
      geometry.setAttribute('away', new THREE.BufferAttribute(chunk.away.slice(0, count * 3), 3))
      geometry.setIndex(new THREE.BufferAttribute(count > 65535 ? chunk.index.slice(0, used) : Uint16Array.from(chunk.index.subarray(0, used)), 1))
      geometry.computeBoundingSphere()
      const mesh = new THREE.Mesh(geometry, material)
      mesh.castShadow = mesh.receiveShadow = true
      mesh.matrixAutoUpdate = false
      parent.add(mesh)
      meshes.push(mesh)
      yield
    }
    this.chunks.clear()
    return (camera: THREE.Vector3) => {
      for (const mesh of meshes) {
        const { center, radius } = mesh.geometry.boundingSphere!
        mesh.visible = center.distanceTo(camera) < shared.detail.value + radius
      }
    }
  }
}
