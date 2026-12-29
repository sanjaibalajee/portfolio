import type { Point } from './types'

/** Seeded so the campus looks the same on every visit. */
export function random(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function inside([x, z]: Point, ring: Point[]) {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i]
    const [bx, bz] = ring[j]
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit
  }
  return hit
}

/** The same question for a long outline asked thousands of times: its sides are filed by height, so only a few are looked at. */
export function insideOf(ring: Point[], shelves = 64): (p: Point) => boolean {
  const { z0, z1 } = bounds(ring)
  const deep = (z1 - z0) / shelves || 1
  const shelf = (z: number) => Math.max(0, Math.min(shelves - 1, Math.floor((z - z0) / deep)))
  const sides: [Point, Point][][] = Array.from({ length: shelves }, () => [])
  ring.forEach((a, i) => {
    const b = ring[(i || ring.length) - 1]
    for (let k = shelf(Math.min(a[1], b[1])); k <= shelf(Math.max(a[1], b[1])); k++) sides[k].push([a, b])
  })
  return ([x, z]) => {
    if (!(z >= z0 && z <= z1)) return false
    let hit = false
    for (const [[ax, az], [bx, bz]] of sides[shelf(z)]) if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit
    return hit
  }
}

export const signedArea = (ring: Point[]) =>
  ring.reduce((sum, [x, z], i) => {
    const [nx, nz] = ring[(i + 1) % ring.length]
    return sum + x * nz - nx * z
  }, 0) / 2

export const centroid = (ring: Point[]): Point => [
  ring.reduce((sum, p) => sum + p[0], 0) / ring.length,
  ring.reduce((sum, p) => sum + p[1], 0) / ring.length,
]

export function bounds(ring: Point[]) {
  const xs = ring.map(p => p[0])
  const zs = ring.map(p => p[1])
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }
}

export function distanceToSegment([px, pz]: Point, [ax, az]: Point, [bx, bz]: Point) {
  const dx = bx - ax
  const dz = bz - az
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(px - ax - dx * t, pz - az - dz * t)
}

/** Points every `step` metres along a line, with the heading at each one. */
export function along(line: Point[], step: number, start = 0) {
  const out: { x: number; z: number; angle: number }[] = []
  let next = start
  let walked = 0
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]
    const [bx, bz] = line[i]
    const length = Math.hypot(bx - ax, bz - az)
    while (next <= walked + length && length > 0) {
      const t = (next - walked) / length
      out.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, angle: Math.atan2(bz - az, bx - ax) })
      next += step
    }
    walked += length
  }
  return out
}
