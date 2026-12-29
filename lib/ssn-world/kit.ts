import * as THREE from 'three'

type Shape = 'box' | 'cylinder' | 'post' | 'ball'
type Part = { shape: Shape; matrix: THREE.Matrix4; colour: THREE.Color }
type Detail = 'low' | 'mid' | 'high'
type Turn = { yaw?: number; pitch?: number; roll?: number }

const position = new THREE.Vector3()
const scale = new THREE.Vector3()
const turn = new THREE.Quaternion()
const euler = new THREE.Euler()

const normalMatrix = new THREE.Matrix3()
const point = new THREE.Vector3()

/** Sides of a cylinder, sides of a post, and the two counts of a ball, for each level of detail. */
const ROUND: Record<Detail, [number, number, number, number]> = {
  low: [8, 5, 6, 4],
  mid: [12, 6, 10, 6],
  high: [16, 6, 12, 8],
}
/** How far away the small parts and the rest are still drawn. */
const REACH: Record<Detail, [number, number]> = { low: [90, 340], mid: [150, 520], high: [260, Infinity] }
/** Parts thinner than this, in metres, count as small. */
const SMALL = 0.7

function shapesFor(detail: Detail): Record<Shape, THREE.BufferGeometry> {
  const [sides, thin, around, up] = ROUND[detail]
  return {
    box: new THREE.BoxGeometry(1, 1, 1),
    cylinder: new THREE.CylinderGeometry(1, 1, 1, sides),
    post: new THREE.CylinderGeometry(1, 1, 1, thin, 1, detail === 'low'),
    ball: new THREE.SphereGeometry(1, around, up),
  }
}

/** Roughly how wide a part looks from the side: the root of its two longest sides. */
function girth(part: Part) {
  const m = part.matrix.elements
  const round = part.shape === 'box' ? 1 : 2
  const sides = [
    Math.hypot(m[0], m[1], m[2]) * round,
    Math.hypot(m[4], m[5], m[6]) * (part.shape === 'ball' ? 2 : 1),
    Math.hypot(m[8], m[9], m[10]) * round,
  ].sort((a, b) => b - a)
  return Math.sqrt(sides[0] * sides[1])
}

/** Bakes the parts into one mesh, so a whole square of them costs one draw call. */
function merge(parts: Part[], shapes: Record<Shape, THREE.BufferGeometry>, material: THREE.Material) {
  let points = 0
  let corners = 0
  for (const part of parts) {
    points += shapes[part.shape].getAttribute('position').count
    corners += shapes[part.shape].index!.count
  }
  const positions = new Float32Array(points * 3)
  const normals = new Int8Array(points * 3)
  const colours = new Uint16Array(points * 3)
  const index = points > 65535 ? new Uint32Array(corners) : new Uint16Array(corners)
  let p = 0
  let c = 0
  for (const part of parts) {
    const shape = shapes[part.shape]
    const from = shape.getAttribute('position')
    const facing = shape.getAttribute('normal')
    const order = shape.index!.array
    normalMatrix.getNormalMatrix(part.matrix)
    const red = Math.round(part.colour.r * 65535)
    const green = Math.round(part.colour.g * 65535)
    const blue = Math.round(part.colour.b * 65535)
    for (let i = 0; i < order.length; i++) index[c++] = order[i] + p
    for (let i = 0; i < from.count; i++, p++) {
      point.fromBufferAttribute(from, i).applyMatrix4(part.matrix).toArray(positions, p * 3)
      point.fromBufferAttribute(facing, i).applyMatrix3(normalMatrix)
      if (point.lengthSq() > 0) point.normalize()
      else point.set(0, 1, 0)
      normals[p * 3] = Math.round(point.x * 127)
      normals[p * 3 + 1] = Math.round(point.y * 127)
      normals[p * 3 + 2] = Math.round(point.z * 127)
      colours[p * 3] = red
      colours[p * 3 + 1] = green
      colours[p * 3 + 2] = blue
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3, true))
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3, true))
  geometry.setIndex(new THREE.BufferAttribute(index, 1))
  geometry.computeBoundingSphere()
  const mesh = new THREE.Mesh(geometry, material)
  mesh.matrixAutoUpdate = false
  mesh.receiveShadow = true
  return mesh
}

/** Triangles in each shape at full detail. */
const COST: Record<Shape, number> = { box: 12, cylinder: 64, post: 24, ball: 168 }

/** Collects plain boxes, cylinders and balls, then draws each square of the map in one or two calls. */
type Options = {
  /** Parts are grouped into squares this many metres across. */
  cell?: number
  /** Squares further than this from the camera are not drawn. */
  reach?: number
  shadow?: boolean
  /** Rounder shapes and longer reach on stronger devices. */
  detail?: Detail
}

export class Kit {
  private parts: Part[] = []
  /** Who is adding parts now, so the cost can be shared out afterwards. */
  owner = 'kit'
  /** Triangles each owner has asked for, at full detail. */
  readonly asked: Record<string, number> = {}

  constructor(private options: Options = {}) {}

  private keep(shape: Shape, matrix: THREE.Matrix4, colour: THREE.ColorRepresentation) {
    this.parts.push({ shape, matrix, colour: new THREE.Color(colour) })
    this.asked[this.owner] = (this.asked[this.owner] ?? 0) + COST[shape]
  }

  private add(shape: Shape, colour: THREE.ColorRepresentation, at: number[], size: number[], { yaw = 0, pitch = 0, roll = 0 }: Turn) {
    this.keep(shape, new THREE.Matrix4().compose(
      position.fromArray(at), turn.setFromEuler(euler.set(pitch, yaw, roll, 'YXZ')), scale.fromArray(size)), colour)
  }

  /** `y` is the underside. */
  box(colour: THREE.ColorRepresentation, x: number, y: number, z: number, w: number, h: number, d: number, turned: Turn = {}) {
    this.add('box', colour, [x, y + h / 2, z], [w, h, d], turned)
  }

  cylinder(colour: THREE.ColorRepresentation, x: number, y: number, z: number, radius: number, h: number, turned: Turn = {}) {
    this.add('cylinder', colour, [x, y + h / 2, z], [radius, h, radius], turned)
  }

  /** A thin cylinder with few sides: poles, rails, pipes. */
  post(colour: THREE.ColorRepresentation, x: number, y: number, z: number, radius: number, h: number, turned: Turn = {}) {
    this.add('post', colour, [x, y + h / 2, z], [radius, h, radius], turned)
  }

  ball(colour: THREE.ColorRepresentation, x: number, y: number, z: number, radius: number, squash = 1) {
    this.add('ball', colour, [x, y, z], [radius, radius * squash, radius], {})
  }

  /** A straight bar between two points. */
  bar(colour: THREE.ColorRepresentation, from: number[], to: number[], thickness: number) {
    const a = new THREE.Vector3().fromArray(from)
    const b = new THREE.Vector3().fromArray(to)
    this.keep('box', new THREE.Matrix4().compose(
      a.clone().add(b).multiplyScalar(0.5),
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()),
      new THREE.Vector3(thickness, a.distanceTo(b), thickness)), colour)
  }

  /** Returns a function that hides whatever is too far from the camera to matter. */
  build(parent: THREE.Object3D) {
    const work = this.building(parent)
    let step = work.next()
    while (!step.done) step = work.next()
    return step.value
  }

  /** The same, one square of the map at a time: call `next` until it is done. */
  *building(parent: THREE.Object3D): Generator<undefined, (camera: THREE.Vector3) => void> {
    const { detail = 'high', shadow = true } = this.options
    const span = this.options.cell ?? (detail === 'low' ? 120 : 180)
    const far = Math.min(this.options.reach ?? Infinity, REACH[detail][1])
    const near = Math.min(far, REACH[detail][0])
    const material = new THREE.MeshLambertMaterial({ vertexColors: true })
    const shapes = shapesFor(detail)
    const cells = new Map<string, Part[]>()
    for (const part of this.parts) {
      const m = part.matrix.elements
      const key = `${Math.floor(m[12] / span)},${Math.floor(m[14] / span)},${girth(part) < SMALL ? 's' : 'b'}`
      const cell = cells.get(key)
      if (cell) cell.push(part)
      else cells.set(key, [part])
    }
    yield
    const meshes: { mesh: THREE.Mesh; reach: number }[] = []
    for (const [key, parts] of cells) {
      const mesh = merge(parts, shapes, material)
      const small = key.endsWith('s')
      mesh.castShadow = shadow && !small
      parent.add(mesh)
      meshes.push({ mesh, reach: small ? near : far })
      yield
    }
    for (const shape of Object.values(shapes)) shape.dispose()
    this.parts.length = 0
    return (camera: THREE.Vector3) => {
      for (const { mesh, reach } of meshes) {
        if (reach === Infinity) continue
        const { center, radius } = mesh.geometry.boundingSphere!
        mesh.visible = center.distanceTo(camera) < reach + radius
      }
    }
  }
}
