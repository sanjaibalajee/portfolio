import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export type Triple = [number, number, number]
export type Hoop = { centre: Triple; across: Triple; deep: Triple }
export type Pick = number | ((x: number, y: number, z: number) => number)

/**
 * A closed skin stretched over a row of ellipses, with corners shared so it shades smoothly and costs few vertices.
 * `round` domes the two ends instead of cutting them flat.
 */
export function sweep(hoops: Hoop[], sides: number, round = false) {
  const rows = round ? domed(hoops) : hoops
  const positions: number[] = []
  const index: number[] = []
  for (const { centre, across, deep } of rows) {
    for (let k = 0; k < sides; k++) {
      const angle = (k / sides) * Math.PI * 2
      const [c, s] = [Math.cos(angle), Math.sin(angle)]
      positions.push(centre[0] + across[0] * c + deep[0] * s, centre[1] + across[1] * c + deep[1] * s, centre[2] + across[2] * c + deep[2] * s)
    }
  }
  positions.push(...rows[0].centre, ...rows[rows.length - 1].centre)
  const [head, tail] = [rows.length * sides, rows.length * sides + 1]
  for (let k = 0; k < sides; k++) {
    const next = (k + 1) % sides
    for (let i = 0; i < rows.length - 1; i++) {
      const [a, b, c, d] = [i * sides + k, (i + 1) * sides + k, i * sides + next, (i + 1) * sides + next]
      index.push(a, b, c, c, b, d)
    }
    index.push(head, k, next, tail, (rows.length - 1) * sides + next, (rows.length - 1) * sides + k)
  }
  // Turn it inside out if the hoops happened to be wound the other way.
  let volume = 0
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3]
    volume += positions[a] * (positions[b + 1] * positions[c + 2] - positions[b + 2] * positions[c + 1])
      + positions[a + 1] * (positions[b + 2] * positions[c] - positions[b] * positions[c + 2])
      + positions[a + 2] * (positions[b] * positions[c + 1] - positions[b + 1] * positions[c])
  }
  if (volume < 0) for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]]
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

/** Adds a smaller hoop beyond each end, so the caps bulge like a joint rather than a sawn log. */
function domed(hoops: Hoop[]) {
  const end = (edge: Hoop, inner: Hoop): Hoop => {
    const along = edge.centre.map((value, i) => value - inner.centre[i]) as Triple
    const length = Math.hypot(...along) || 1
    const size = Math.min(Math.hypot(...edge.across), Math.hypot(...edge.deep)) * 0.55
    return {
      centre: edge.centre.map((value, i) => value + (along[i] / length) * size) as Triple,
      across: edge.across.map(value => value * 0.62) as Triple,
      deep: edge.deep.map(value => value * 0.62) as Triple,
    }
  }
  return [end(hoops[0], hoops[1]), ...hoops, end(hoops[hoops.length - 1], hoops[hoops.length - 2])]
}

/** Hoops stacked up the y axis: height, half width, half depth, then where the middle is. */
export const stack = (rows: number[][], sides: number, x = 0, z = 0, round = false) =>
  sweep(rows.map(([y, wide, deep, cx = 0, cz = 0]): Hoop => ({ centre: [x + cx, y, z + cz], across: [wide, 0, 0], deep: [0, 0, deep] })), sides, round)

/** Hoops laid along the z axis: distance, half width, half height, then the middle's height and sideways shift. */
export const lay = (rows: number[][], sides: number, x = 0, round = false) =>
  sweep(rows.map(([z, wide, tall, cy = 0, cx = 0]): Hoop => ({ centre: [x + cx, cy, z], across: [wide, 0, 0], deep: [0, tall, 0] })), sides, round)

/** A round tube along any line of points, each with its own radius. */
export function tube(points: Triple[], radii: number[], sides: number, round = true) {
  const up = new THREE.Vector3()
  const hoops = points.map((centre, i): Hoop => {
    const a = new THREE.Vector3(...points[Math.max(0, i - 1)])
    const along = new THREE.Vector3(...points[Math.min(points.length - 1, i + 1)]).sub(a).normalize()
    up.set(0, 1, 0)
    if (Math.abs(along.y) > 0.9) up.set(1, 0, 0)
    const across = new THREE.Vector3().crossVectors(up, along).normalize()
    const deep = new THREE.Vector3().crossVectors(along, across).normalize()
    return { centre, across: across.multiplyScalar(radii[i]).toArray(), deep: deep.multiplyScalar(radii[i]).toArray() }
  })
  return sweep(hoops, sides, round)
}

/** A flat strap following a line of points, lying against whatever `out` points away from. */
export function strap(points: Triple[], outs: Triple[], wide: number, thick: number, sides = 6) {
  const hoops = points.map((centre, i): Hoop => {
    const a = new THREE.Vector3(...points[Math.max(0, i - 1)])
    const b = new THREE.Vector3(...points[Math.min(points.length - 1, i + 1)])
    const out = new THREE.Vector3(...outs[Math.min(i, outs.length - 1)]).normalize()
    const across = b.sub(a).normalize().cross(out).normalize().multiplyScalar(wide)
    return { centre, across: across.toArray(), deep: out.multiplyScalar(thick).toArray() }
  })
  return sweep(hoops, sides)
}

export function ball(radius: Triple, at: Triple, across = 10, down = 7) {
  return new THREE.SphereGeometry(1, across, down).scale(...radius).translate(...at)
}

/**
 * A sheet over part of a ball, for hair, scarves and caps. `edge` says how far down from the crown it reaches
 * (radians from straight up) in each direction round the head, where 0 is the face and a half turn is the back.
 * `swell` pushes it out or in here and there, for curls and partings.
 */
export function shell(radius: Triple, at: Triple, edge: (around: number) => number, across: number, down: number, from = 0, swell?: (around: number, polar: number) => number) {
  const positions: number[] = []
  const index: number[] = []
  for (let i = 0; i <= across; i++) {
    const around = (i / across) * Math.PI * 2
    const reach = Math.max(from, edge(around > Math.PI ? around - Math.PI * 2 : around))
    for (let j = 0; j <= down; j++) {
      const polar = from + (reach - from) * (j / down)
      const k = swell ? swell(around > Math.PI ? around - Math.PI * 2 : around, polar) : 1
      positions.push(at[0] + Math.sin(polar) * Math.sin(around) * radius[0] * k, at[1] + Math.cos(polar) * radius[1] * k, at[2] + Math.sin(polar) * Math.cos(around) * radius[2] * k)
    }
  }
  for (let i = 0; i < across; i++) for (let j = 0; j < down; j++) {
    const [a, b, c, d] = [i * (down + 1) + j, (i + 1) * (down + 1) + j, i * (down + 1) + j + 1, (i + 1) * (down + 1) + j + 1]
    index.push(a, c, b, b, c, d)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(index)
  if (swell) {
    geometry.computeVertexNormals()
    return geometry
  }
  // Lit as the ball it lies on, so the seam down the back and the thin edges never show.
  const normals = new Float32Array(positions.length)
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = [(positions[i] - at[0]) / radius[0] ** 2, (positions[i + 1] - at[1]) / radius[1] ** 2, (positions[i + 2] - at[2]) / radius[2] ** 2]
    const length = Math.hypot(x, y, z) || 1
    normals.set([x / length, y / length, z / length], i)
  }
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  return geometry
}

/** Stamps every corner with its bone, its colour slot, the feature it belongs to and a shade. Corners stay shared. */
export function tag(source: THREE.BufferGeometry, bone: Pick, slot: Pick, feature = 0, shade: Triple | ((corner: number) => Triple) = [1, 1, 1]) {
  const geometry = source.index ? source : indexed(source)
  geometry.deleteAttribute('uv')
  const positions = geometry.getAttribute('position')
  const part = new Float32Array(positions.count * 3)
  const colour = new Float32Array(positions.count * 3)
  const value = (pick: Pick, i: number) => (typeof pick === 'number' ? pick : pick(positions.getX(i), positions.getY(i), positions.getZ(i)))
  for (let i = 0; i < positions.count; i++) {
    part.set([value(bone, i), value(slot, i), feature], i * 3)
    colour.set(typeof shade === 'function' ? shade(i) : shade, i * 3)
  }
  geometry.setAttribute('aPart', new THREE.BufferAttribute(part, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3))
  return geometry
}

function indexed(geometry: THREE.BufferGeometry) {
  const count = geometry.getAttribute('position').count
  geometry.setIndex(Array.from({ length: count }, (_, i) => i))
  return geometry
}

export const join = (parts: THREE.BufferGeometry[]) => {
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}

export const GLSL_TURNS = /* glsl */ `
vec3 fwd(vec3 p,float a){float s=sin(a),c=cos(a);return vec3(p.x,c*p.y+s*p.z,c*p.z-s*p.y);}
vec3 lean(vec3 p,float a){float s=sin(a),c=cos(a);return vec3(c*p.x-s*p.y,s*p.x+c*p.y,p.z);}
vec3 spin(vec3 p,float a){float s=sin(a),c=cos(a);return vec3(c*p.x+s*p.z,p.y,c*p.z-s*p.x);}`
