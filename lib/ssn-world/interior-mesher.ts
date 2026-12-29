import * as THREE from 'three'

type Triple = [number, number, number]
/** A rectangle of a texture: left, bottom, right, top, 0 to 1. */
export type Region = readonly [number, number, number, number]

const parsed = new Map<THREE.ColorRepresentation, THREE.Color>()
/** Reading a colour out of a string is slow, and a room uses the same dozen thousands of times. */
const colourOf = (tint: THREE.ColorRepresentation) => {
  let colour = parsed.get(tint)
  if (!colour) parsed.set(tint, (colour = new THREE.Color(tint)))
  return colour
}
const CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]]
/** Faces are shaded a little by which way they point, so a box reads as a box under flat indoor light. */
const shadeOf = (nx: number, ny: number) => (ny > 0.5 ? 1 : ny < -0.5 ? 0.92 : Math.abs(nx) > 0.5 ? 0.86 : 0.93)

/** Collects flat faces and boxes with a colour each, and turns them into one mesh. */
export class Mesher {
  private position: number[] = []
  private normal: number[] = []
  private colours: number[] = []
  private uv: number[] = []
  private index: number[] = []
  private count = 0

  get triangles() {
    return this.index.length / 3
  }

  /**
   * A flat four-sided face from `at`, along `u` and then `v`, seen from the side `facing` points to.
   * `region` places it on a texture; without one its uv are its size in metres. `fade` dims each corner in turn.
   */
  face(tint: THREE.ColorRepresentation, at: Triple, u: Triple, v: Triple, facing: Triple, region?: Region, fade?: [number, number, number, number]) {
    const [nx, ny, nz] = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const flip = nx * facing[0] + ny * facing[1] + nz * facing[2] < 0
    const length = Math.hypot(nx, ny, nz) || 1
    const sign = flip ? -1 : 1
    const shade = shadeOf((nx / length) * sign, (ny / length) * sign)
    const colour = colourOf(tint)
    const [left, v0, right, v1] = region ?? [0, 0, Math.hypot(...u), Math.hypot(...v)]
    // Print on a wall reads left to right for whoever faces it, whichever way the face was laid out.
    const mirrored = !!region && Math.abs(ny) < length * 0.9 && (u[0] * nz - u[2] * nx) * sign < 0
    const [u0, u1] = mirrored ? [right, left] : [left, right]
    for (let i = 0; i < 4; i++) {
      const [s, t] = CORNERS[i]
      this.position.push(at[0] + u[0] * s + v[0] * t, at[1] + u[1] * s + v[1] * t, at[2] + u[2] * s + v[2] * t)
      this.normal.push((nx / length) * sign, (ny / length) * sign, (nz / length) * sign)
      const k = shade * (fade ? fade[i] : 1)
      this.colours.push(colour.r * k, colour.g * k, colour.b * k)
      this.uv.push(u0 + (u1 - u0) * s, v0 + (v1 - v0) * t)
    }
    const n = this.count
    if (flip) this.index.push(n, n + 2, n + 1, n, n + 3, n + 2)
    else this.index.push(n, n + 1, n + 2, n, n + 2, n + 3)
    this.count += 4
  }

  /** A box between two corners. `skip` leaves out faces nobody will see: any of 'x-', 'x+', 'y-', 'y+', 'z-', 'z+'. */
  box(tint: THREE.ColorRepresentation, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 'y-') {
    const [w, h, d] = [x1 - x0, y1 - y0, z1 - z0]
    if (!skip.includes('x-')) this.face(tint, [x0, y0, z0], [0, 0, d], [0, h, 0], [-1, 0, 0])
    if (!skip.includes('x+')) this.face(tint, [x1, y0, z0], [0, 0, d], [0, h, 0], [1, 0, 0])
    if (!skip.includes('y-')) this.face(tint, [x0, y0, z0], [w, 0, 0], [0, 0, d], [0, -1, 0])
    if (!skip.includes('y+')) this.face(tint, [x0, y1, z0], [w, 0, 0], [0, 0, d], [0, 1, 0])
    if (!skip.includes('z-')) this.face(tint, [x0, y0, z0], [w, 0, 0], [0, h, 0], [0, 0, -1])
    if (!skip.includes('z+')) this.face(tint, [x0, y0, z1], [w, 0, 0], [0, h, 0], [0, 0, 1])
  }

  geometry() {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colours, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    geometry.setIndex(this.index)
    return geometry
  }

  mesh(material: THREE.Material) {
    return new THREE.Mesh(this.geometry(), material)
  }
}
