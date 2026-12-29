import * as THREE from 'three'
import { WHITE, type Region } from './common-room-art'

/** Shapes gathered into one mesh whose light is worked out once, for a room whose lamps can be turned down by anyone. */

type Triple = [number, number, number]
/** Which lamp a part of a shape shines with: none, the floor lamp, the bulbs or the tube. */
export const GLOW = { none: 0, lamp: 1, bulbs: 2, tube: 3 } as const
export type Put = {
  turn?: Triple
  scale?: Triple
  glow?: number
  /** Which of the moving parts it belongs to; 0 stays put. */
  part?: number
  region?: Region
}
/** Daylight, floor lamp, bulbs and tube arriving at a point that faces a way, 0 to about 1 each. */
export type Bake = (x: number, y: number, z: number, nx: number, ny: number, nz: number, into: Float32Array, at: number) => void

export const PARTS = 10

const colour = new THREE.Color()
const point = new THREE.Vector3()
const normal = new THREE.Vector3()
const local = new THREE.Matrix4()
const all = new THREE.Matrix4()
const turned = new THREE.Matrix3()
const euler = new THREE.Euler()
const spin = new THREE.Quaternion()
const [where, size] = [new THREE.Vector3(), new THREE.Vector3()]

export class Model {
  private position: number[] = []
  private normals: number[] = []
  private colours: number[] = []
  private uv: number[] = []
  private glow: number[] = []
  private part: number[] = []
  private index: number[] = []
  private frame = new THREE.Matrix4()

  /** Everything put after this is measured from here. */
  from(x = 0, y = 0, z = 0, yaw = 0) {
    this.frame.compose(where.set(x, y, z), spin.setFromEuler(euler.set(0, yaw, 0)), size.set(1, 1, 1))
    return this
  }

  put(geometry: THREE.BufferGeometry, tint: THREE.ColorRepresentation, at: Triple = [0, 0, 0], { turn = [0, 0, 0], scale = [1, 1, 1], glow = 0, part = 0, region }: Put = {}) {
    local.compose(where.set(...at), spin.setFromEuler(euler.set(...turn)), size.set(...scale))
    all.multiplyMatrices(this.frame, local)
    turned.getNormalMatrix(all)
    colour.set(tint)
    const { position, normal: facing, uv } = geometry.attributes
    const first = this.position.length / 3
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(all)
      normal.fromBufferAttribute(facing, i).applyMatrix3(turned).normalize()
      this.position.push(point.x, point.y, point.z)
      this.normals.push(normal.x, normal.y, normal.z)
      this.colours.push(colour.r, colour.g, colour.b)
      this.glow.push(glow)
      this.part.push(part)
      const [left, low, right, high] = region ?? WHITE
      this.uv.push(left + (right - left) * (region ? uv.getX(i) : 0), low + (high - low) * (region ? uv.getY(i) : 0))
    }
    const { index } = geometry
    for (let i = 0, count = index ? index.count : position.count; i < count; i++) this.index.push(first + (index ? index.getX(i) : i))
    geometry.dispose()
    return this
  }

  box(tint: THREE.ColorRepresentation, wide: number, high: number, deep: number, at: Triple, options?: Put) {
    return this.put(new THREE.BoxGeometry(wide, high, deep), tint, at, options)
  }
  /** A box with soft corners, for anything stuffed. */
  pillow(tint: THREE.ColorRepresentation, wide: number, high: number, deep: number, at: Triple, options?: Put, round = 0.35, cuts = 4) {
    const geometry = new THREE.BoxGeometry(wide, high, deep, cuts, cuts, cuts)
    const { position, normal: facing } = geometry.attributes
    const soft = Math.min(wide, high, deep) * round
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i)
      where.set(Math.max(soft - wide / 2, Math.min(wide / 2 - soft, point.x)), Math.max(soft - high / 2, Math.min(high / 2 - soft, point.y)), Math.max(soft - deep / 2, Math.min(deep / 2 - soft, point.z)))
      normal.copy(point).sub(where).normalize()
      point.copy(where).addScaledVector(normal, soft)
      position.setXYZ(i, point.x, point.y, point.z)
      facing.setXYZ(i, normal.x, normal.y, normal.z)
    }
    return this.put(geometry, tint, at, options)
  }
  /** Turned on a lathe: pairs of radius and height, from the bottom up. */
  turned(tint: THREE.ColorRepresentation, rows: [number, number][], sides: number, at: Triple, options?: Put) {
    return this.put(new THREE.LatheGeometry(rows.map(([r, y]) => new THREE.Vector2(r, y)), sides), tint, at, options)
  }
  post(tint: THREE.ColorRepresentation, radius: number, high: number, at: Triple, options?: Put, sides = 7) {
    return this.put(new THREE.CylinderGeometry(radius, radius, high, sides), tint, at, options)
  }
  /** Something flat and printed, `wide` by `high`, facing +z before it is turned. */
  sheet(tint: THREE.ColorRepresentation, wide: number, high: number, at: Triple, options?: Put) {
    return this.put(new THREE.PlaneGeometry(wide, high), tint, at, options)
  }

  get triangles() {
    return this.index.length / 3
  }

  /** All in one go, for something small. */
  geometry(bake: Bake) {
    const steps = this.slowly(bake)
    for (;;) {
      const step = steps.next()
      if (step.done) return step.value
    }
  }

  /** Working out the light is most of the work in a big shape, so it is spread over frames. */
  *slowly(bake: Bake): Generator<unknown, THREE.BufferGeometry> {
    const count = this.position.length / 3
    const baked = new Float32Array(count * 4)
    const [p, n] = [this.position, this.normals]
    for (let i = 0; i < count; i++) {
      bake(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], n[i * 3], n[i * 3 + 1], n[i * 3 + 2], baked, i * 4)
      if (i % 400 === 399) yield
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colours, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    geometry.setAttribute('aBake', new THREE.BufferAttribute(baked, 4))
    geometry.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glow, 1))
    if (this.part.some(part => part > 0)) geometry.setAttribute('aPart', new THREE.Float32BufferAttribute(this.part, 1))
    geometry.setIndex(this.index)
    return geometry
  }
}

export type Levels = ReturnType<typeof createLevels>
export function createLevels() {
  return {
    /** How strongly each light shines just now. */
    uLevels: { value: new THREE.Vector4(1, 1, 1, 1) },
    uDaylight: { value: new THREE.Color('#fff1d8') },
    uBase: { value: new THREE.Color() },
    uGain: { value: 1 },
    uParts: { value: Array.from({ length: PARTS }, () => new THREE.Matrix4()) },
  }
}

/** Shows the light worked out in `Model.geometry`, and nothing else in the scene: cheap, and the same on every device. */
export function litMaterial(levels: Levels, map: THREE.Texture | null, moving = false) {
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, map, fog: false })
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, levels)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aBake;attribute float aGlow;uniform vec4 uLevels;uniform vec3 uDaylight,uBase;uniform float uGain;
        ${moving ? `attribute float aPart;uniform mat4 uParts[${PARTS}];` : ''}`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        vec3 lit=uBase+uDaylight*uLevels.x*aBake.x+vec3(1.,.66,.34)*uLevels.y*aBake.y+vec3(1.,.76,.47)*uLevels.z*aBake.z+vec3(.88,.96,1.)*uLevels.w*aBake.w;
        float own=aGlow<.5?0.:aGlow<1.5?uLevels.y*1.5:aGlow<2.5?uLevels.z*2.4:uLevels.w*2.;
        vColor.rgb*=uGain*(lit+own);`)
    if (moving) shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed=(uParts[int(aPart+.5)]*vec4(position,1.)).xyz;')
  }
  material.customProgramCacheKey = () => `common-room-${moving}`
  return material
}
