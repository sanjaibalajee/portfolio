import { heightOf } from './buildings'
import { inside, signedArea } from './geo'
import { GATE, TOWER } from './places'
import type { Stage } from './stage'
import type { Point } from './types'
import type { Solids } from './walk-ground'
import type { Obstacle, Surroundings } from './walker'

/** How far to stay in front of whatever is behind you, and half the width of the picture up close. */
const MARGIN = 0.42
const HALF = 0.26
const STRIDE = 0.22
/** Higher than this and the camera is up among the leaves. */
const CEILING = 4.6

/** How tall the solid thing at a spot is, from what the map says it is part of. */
function tallness({ campus }: Stage) {
  const buildings = campus.buildings.map(building => {
    const [xs, zs] = [building.outer.map(p => p[0]), building.outer.map(p => p[1])]
    return { ring: building.outer, top: heightOf(building), x0: Math.min(...xs) - 1, x1: Math.max(...xs) + 1, z0: Math.min(...zs) - 1, z1: Math.max(...zs) + 1 }
  })
  const yards = campus.areas.filter(area => area.kind === 'parking' && Math.abs(signedArea(area.ring)) > 1500).map(area => area.ring)
  const away = (x: number, z: number, [px, pz]: Point) => Math.hypot(x - px, z - pz)
  return (x: number, z: number) => {
    for (const { ring, top, x0, x1, z0, z1 } of buildings) if (x > x0 && x < x1 && z > z0 && z < z1 && inside([x, z], ring)) return top
    if (away(x, z, TOWER) < 8) return 25
    if (away(x, z, GATE) < 40) return 6.5
    // The open-air theatre's canopy.
    if (away(x, z, [134, 141]) < 12) return 8
    if (yards.some(ring => ring.some(p => away(x, z, p) < 60))) return 3.1
    return 1.3
  }
}

/** Tells the camera how far back it can go, and the feet what they are walking on. */
export function createWalkCamera(stage: Stage, solids: Solids, obstacles: readonly Obstacle[]): Surroundings {
  const { ground, air } = stage
  solids.survey(tallness(stage))

  /** How far along a line before something tall is in the way. Posts and trunks are let past here. */
  const run = (x: number, y: number, z: number, dx: number, dy: number, dz: number, wanted: number) => {
    for (let t = 0.12; t < wanted + MARGIN; t += STRIDE) {
      const [px, pz] = [x + dx * t, z + dz * t]
      const top = solids.top(px, pz)
      if (top && top > y + dy * t && !solids.isThin(px, pz)) return Math.max(0, t - MARGIN)
    }
    return wanted
  }

  /** The same for buses, cars and anything else that moves. */
  const past = (x: number, y: number, z: number, dx: number, dy: number, dz: number, wanted: number) => {
    let limit = wanted
    for (const box of obstacles) {
      if (box.mine) continue
      const [sin, cos] = [Math.sin(box.yaw), Math.cos(box.yaw)]
      const [ox, oz] = [x - box.x, z - box.z]
      const [a, b] = [ox * cos - oz * sin, ox * sin + oz * cos]
      const [da, db] = [dx * cos - dz * sin, dx * sin + dz * cos]
      const [w, l] = [box.halfWidth + 0.2, box.halfLength + 0.2]
      const [ta, tb] = [(Math.sign(-da || 1) * w - a) / (da || 1e-6), (Math.sign(-db || 1) * l - b) / (db || 1e-6)]
      const t = Math.max(ta, tb)
      if (t < 0 || t > limit || Math.abs(a + da * t) > w + 0.01 || Math.abs(b + db * t) > l + 0.01 || y + dy * t > (box.height ?? 1.6)) continue
      limit = Math.max(0, t - 0.1)
    }
    return limit
  }

  return {
    room({ x, y, z }, dx, dy, dz, wanted) {
      let limit = wanted
      const floor = ground.heightAt(x, z)
      if (dy > 0.05) limit = Math.min(limit, Math.max(0.8, (floor + CEILING - y) / dy))
      const flat = Math.hypot(dx, dz) || 1
      const [sx, sz] = [(-dz / flat) * HALF, (dx / flat) * HALF]
      for (let side = -1; side <= 1; side++) limit = run(x + sx * side, y, z + sz * side, dx, dy, dz, limit)
      return past(x, y, z, dx, dy, dz, limit)
    },
    gap({ x, y, z }, dx, dy, dz, wanted) {
      let limit = wanted
      // A wall coming round on either side: start drawing in before it arrives.
      for (const turn of [0.42, -0.42]) {
        const [sin, cos] = [Math.sin(turn), Math.cos(turn)]
        const free = run(x, y, z, dx * cos - dz * sin, dy, dx * sin + dz * cos, wanted)
        limit = Math.min(limit, free + (wanted - free) * 0.72)
      }
      // Posts and trunks may pass between you and the camera, but the camera may not stop inside one.
      for (let i = 0; i < 8 && limit > 0.7; i++) {
        const [px, pz] = [x + dx * limit, z + dz * limit]
        if (!solids.touches(px, pz, 0.3) || solids.top(px, pz) < y + dy * limit - 0.3 && !solids.touches(px, pz, 0.16)) break
        limit -= 0.25
      }
      return limit
    },
    within: (x, y, z) => solids.top(x, z) > y && !solids.isThin(x, z),
    surface: (x, z) => (air.wet > 0.45 ? 'wet' : ground.isWild(x, z, 0.3) ? 'grass' : 'paved'),
  }
}
