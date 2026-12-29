import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Ball, Vec } from './ball'
import { HOOP } from './fields'
import { GOAL } from './football'
import { RIM, type Hoop } from './hoops'
import { shared } from './materials'
import type { Point } from './types'

function picture(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void) {
  const element = document.createElement('canvas')
  element.width = width
  element.height = height
  draw(element.getContext('2d')!)
  const map = new THREE.CanvasTexture(element)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return map
}

type Paint = (x: number, y: number, z: number) => readonly [number, number, number]

/** Paints a ball by asking what colour each direction is, so nothing pinches at the poles. */
function paint(map: THREE.CanvasTexture, colour: Paint) {
  const element = map.image as HTMLCanvasElement
  const { width, height } = element
  const c = element.getContext('2d')!
  const image = c.createImageData(width, height)
  for (let row = 0; row < height; row++) for (let column = 0; column < width; column++) {
    const down = ((row + 0.5) / height) * Math.PI
    const round = (column / width) * Math.PI * 2
    const [r, g, b] = colour(-Math.cos(round) * Math.sin(down), Math.cos(down), Math.sin(round) * Math.sin(down))
    image.data.set([r, g, b, 255], (row * width + column) * 4)
  }
  c.putImageData(image, 0, 0)
  map.needsUpdate = true
}

const [INK, SEAM, LEATHER] = [[34, 34, 38], [150, 150, 148], [240, 239, 232]] as const

function footballSkin(): Paint {
  const golden = (1 + Math.sqrt(5)) / 2
  const long = Math.hypot(1, golden)
  const patches = [-1, 1].flatMap(a => [-1, 1].flatMap(b => {
    const [p, q] = [a / long, (b * golden) / long]
    return [[0, p, q], [p, q, 0], [q, 0, p]]
  }))
  return (x, y, z) => {
    let [first, second] = [-1, -1]
    for (const patch of patches) {
      const near = x * patch[0] + y * patch[1] + z * patch[2]
      if (near > first) [first, second] = [near, first]
      else if (near > second) second = near
    }
    return first > 0.93 ? INK : first - second < 0.035 ? SEAM : LEATHER
  }
}

const basketballSkin = (): Paint => (x, y, z) => {
  const seam = Math.min(Math.abs(x), Math.abs(y), Math.abs(Math.hypot(x - 0.95, y) - 0.62), Math.abs(Math.hypot(x + 0.95, y) - 0.62))
  return seam < 0.028 ? [42, 26, 20] : [214, 108, 46]
}

const cricketSkin = (): Paint => (_, y) => (Math.abs(y) < 0.05 ? [250, 240, 220] : Math.abs(y) < 0.14 ? [170, 30, 20] : [226, 52, 32])

const SKINS = { cricket: cricketSkin, football: footballSkin, basketball: basketballSkin }

/** One drawn ball. It turns with the spin it really has. */
export function createBallMesh(look: keyof typeof SKINS, radius: number, parent: THREE.Object3D, light: boolean) {
  const size = light ? 128 : 256
  const map = picture(size, size / 2, () => {})
  const material = new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: look === 'cricket' ? '#ff5a3a' : '#ffffff', emissiveIntensity: 0.1 })
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, light ? 14 : 24, light ? 10 : 16), material)
  mesh.castShadow = look !== 'cricket'
  mesh.visible = false
  parent.add(mesh)
  const axis = new THREE.Vector3()
  const turn = new THREE.Quaternion()
  let painted = false
  return {
    mesh,
    /** `ahead` is time not yet stepped; `least` keeps a far ball big enough to follow, as a share of its distance from `eye`. */
    show(ball: Ball, ahead: number, delta: number, eye: THREE.Vector3, least = 0) {
      const { at, velocity: v, spin, kind } = ball
      // Painted the first time anyone is near enough to see it.
      if (!painted) paint(map, SKINS[look]())
      painted = true
      mesh.position.set(at.x + v.x * ahead, Math.max(kind.radius, at.y + v.y * ahead), at.z + v.z * ahead)
      const far = mesh.position.distanceTo(eye)
      mesh.scale.setScalar(Math.max(1, (far * least) / kind.radius))
      axis.set(spin.x, spin.y, spin.z)
      const rate = axis.length()
      if (rate > 0.01) mesh.quaternion.premultiply(turn.setFromAxisAngle(axis.divideScalar(rate), Math.min(rate, 40) * delta)).normalize()
      material.emissiveIntensity = 0.1 + shared.night.value * 0.35
      mesh.visible = true
    },
  }
}

export function netMaterial(cord = 'rgba(245,245,238,.95)', glow = '#3a3a38') {
  const map = picture(64, 64, c => {
    c.clearRect(0, 0, 64, 64)
    c.strokeStyle = cord
    c.lineWidth = 7
    c.strokeRect(0, 0, 64, 64)
  })
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  return new THREE.MeshLambertMaterial({ map, transparent: true, side: THREE.DoubleSide, depthWrite: false, emissive: glow })
}

const CELL = 0.16

/** A net sheet whose holes are all the same size. `along` and `down` run from `corner`. */
export function sheet(corner: Vec, along: Vec, down: Vec, columns: number, rows: number) {
  const plane = new THREE.PlaneGeometry(1, 1, columns, rows)
  const { position, uv } = plane.attributes
  const [w, h] = [Math.hypot(along.x, along.y, along.z), Math.hypot(down.x, down.y, down.z)]
  for (let i = 0; i < position.count; i++) {
    const [s, t] = [uv.getX(i), 1 - uv.getY(i)]
    position.setXYZ(i, corner.x + along.x * s + down.x * t, corner.y + along.y * s + down.y * t, corner.z + along.z * s + down.z * t)
    uv.setXY(i, (s * w) / CELL, (t * h) / CELL)
  }
  plane.computeVertexNormals()
  return plane
}

/** Both goal nets in one piece. They bulge where the ball hits and settle again. */
export function createNets(lines: { north: number; south: number }, parent: THREE.Object3D) {
  const { half, height, depth } = GOAL
  const v = (px: number, py: number, pz: number): Vec => ({ x: px, y: py, z: pz })
  const parts = ([[lines.north, -1], [lines.south, 1]] as const).flatMap(([line, side]) => {
    const deep = side * depth
    return [
      sheet(v(-half, height, line + deep), v(half * 2, 0, 0), v(0, -height, 0), 22, 9),
      sheet(v(-half, height, line), v(half * 2, 0, 0), v(0, 0, deep), 22, 5),
      sheet(v(-half, height, line), v(0, 0, deep), v(0, -height, 0), 6, 8),
      sheet(v(half, height, line), v(0, 0, deep), v(0, -height, 0), 6, 8),
    ]
  })
  const geometry = mergeGeometries(parts)
  const at = geometry.attributes.position as THREE.BufferAttribute
  at.setUsage(THREE.DynamicDrawUsage)
  const base = Float32Array.from(at.array)
  const mesh = new THREE.Mesh(geometry, netMaterial())
  parent.add(mesh)
  let age = 9
  let power = 0
  const hit = v(0, 0, 0)
  return {
    mesh,
    strike(where: Vec, speed: number) {
      // A second touch while it still swings only counts if it's harder.
      if (age < 0.5 && speed < power * 14) return
      hit.x = where.x
      hit.y = where.y
      hit.z = where.z
      power = Math.min(0.55, speed / 32)
      age = 0
    },
    update(delta: number, still: boolean) {
      if (age > 2.2) return
      age += delta
      const swing = age > 2.2 ? 0 : power * Math.exp(-age * 2.6) * (still ? 1 : Math.cos(age * 9)) * Math.min(1, age * 14)
      const side = Math.sign(hit.z)
      const line = side < 0 ? lines.north : lines.south
      for (let i = 0; i < at.count; i++) {
        const px = base[i * 3]
        const py = base[i * 3 + 1]
        const pz = base[i * 3 + 2]
        if (pz * side < 0) continue
        // The frame and the ground hold the edges.
        const loose = Math.min(1, Math.abs(pz - line) * 1.2) * Math.min(1, py * 2.5)
        const away = (px - hit.x) ** 2 + (py - hit.y) ** 2 + (pz - hit.z) ** 2
        const push = swing * loose * Math.exp(-away * 0.55)
        at.setZ(i, pz + side * push)
        at.setY(i, py + (py > height - 0.01 ? push * 0.4 : 0))
      }
      at.needsUpdate = true
    },
  }
}

/** The nets under both rims. */
export function createHoopNets(hoops: Hoop[], parent: THREE.Object3D) {
  parent.add(new THREE.Mesh(mergeGeometries(hoops.map(({ x, z, facing }) => {
    const net = new THREE.CylinderGeometry(RIM.radius, 0.14, 0.42, 14, 4, true)
    const { uv } = net.attributes
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 12 + uv.getY(i) * 2, uv.getY(i) * 4)
    return net.translate(x, RIM.height - 0.22, z + facing * HOOP.rim)
  })), netMaterial()))
}

/** The boundary rope. It glows once when the ball crosses it. */
export function createRope(ring: Point[], parent: THREE.Object3D, light: boolean) {
  const curve = new THREE.CatmullRomCurve3(ring.map(([px, pz]) => new THREE.Vector3(px, 0.09, pz)), true)
  const material = new THREE.MeshLambertMaterial({ color: '#efe9da', emissive: '#ffc24a', emissiveIntensity: 0 })
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, light ? 90 : 160, 0.1, light ? 3 : 5, true), material)
  parent.add(mesh)
  let glow = 0
  return {
    mesh,
    flash(strength: number) {
      glow = strength
    },
    update(delta: number, still: boolean) {
      glow = Math.max(0, glow - delta * 0.6)
      material.emissiveIntensity = Math.sin(Math.min(1, glow) * Math.PI) * (still ? 0.5 : 1.5) + shared.night.value * 0.12
    },
  }
}

/** Two bats: yours, and your partner's. Measured from the top of the handle, with the blade hanging down. */
export function createBats(parent: THREE.Object3D) {
  const paint = (geometry: THREE.BufferGeometry, value: string) => {
    const colour = new THREE.Color(value)
    const count = geometry.attributes.position.count
    geometry.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: count * 3 }, (_, i) => [colour.r, colour.g, colour.b][i % 3]), 3))
    return geometry
  }
  const blade = new THREE.BoxGeometry(0.108, 0.56, 0.04, 1, 5, 2)
  const { position } = blade.attributes
  for (let i = 0; i < position.count; i++) {
    // Swells behind the middle, thins at the toe.
    const down = 0.5 - position.getY(i) / 0.56
    if (position.getZ(i) > 0.01) position.setZ(i, 0.012 + 0.03 * Math.sin(Math.min(1, down * 1.15) * Math.PI))
    if (down < 0.02) position.setX(i, position.getX(i) * 0.55)
  }
  blade.computeVertexNormals()
  const geometry = mergeGeometries([
    paint(new THREE.CylinderGeometry(0.017, 0.017, 0.31, 8).translate(0, -0.15, 0), '#2b4a86'),
    paint(blade.translate(0, -0.58, 0), '#dfbd88'),
    paint(new THREE.BoxGeometry(0.075, 0.13, 0.003).translate(0, -0.42, -0.022), '#a33a2c'),
  ])
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#3a2e1f' }), 2)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.castShadow = true
  mesh.count = 0
  parent.add(mesh)
  const matrix = new THREE.Matrix4()
  const [x, y, z] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  return {
    mesh,
    /** `blade` points from handle to toe, and `face` is the way the flat side looks. */
    show(slot: number, handle: THREE.Vector3, blade: THREE.Vector3, face: THREE.Vector3) {
      y.copy(blade).normalize().negate()
      z.copy(face).negate()
      x.crossVectors(y, z).normalize()
      z.crossVectors(x, y)
      mesh.setMatrixAt(slot, matrix.makeBasis(x, y, z).setPosition(handle))
      mesh.count = Math.max(mesh.count, slot + 1)
      mesh.instanceMatrix.needsUpdate = true
    },
    clear() {
      mesh.count = 0
      mesh.setMatrixAt(0, matrix.makeScale(0, 0, 0))
    },
  }
}
