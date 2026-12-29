import type { Stage } from './stage'
import type { Point } from './types'

const ELBOWS = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)])

/** The closest open ground to a spot, since trees and walls shift with the map and the quality setting. Slits between walls don't count. */
export function clearNear(stage: Stage, x: number, z: number): Point {
  const { blocked } = stage.ground
  for (const room of [1.2, 0]) for (let ring = 0; ring < 44; ring++) for (let i = 0; i < 12; i++) {
    const at: Point = [x + Math.cos((i * Math.PI) / 6) * ring * 0.5, z + Math.sin((i * Math.PI) / 6) * ring * 0.5]
    if (!blocked(...at) && ELBOWS.every(([dx, dz]) => !blocked(at[0] + dx * room, at[1] + dz * room))) return at
  }
  return [x, z]
}
