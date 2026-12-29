import { AVENUE, AVENUE_TURN, FANS, TERRACE } from './landmark-terrace'
import { TOWER } from './places'
import { STONE_BENCHES } from './seats'
import type { Stage } from './stage'
import type { Place, Point } from './types'

const TAU = Math.PI * 2
const apart = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
/** Room for an arrival and whoever is next to them. */
const APART = 1.7
const ELBOWS = Array.from({ length: 8 }, (_, i): Point => [Math.cos((i * TAU) / 8) * 0.8, Math.sin((i * TAU) / 8) * 0.8])

const far = (a: Point, x: number, z: number) => Math.hypot(a[0] - x, a[1] - z)
/** The middle of the side nearest the confession board that has room for a crowd. */
const FRONT_TURN = -1.9
const FRONT: Point = [TOWER[0] + Math.cos(FRONT_TURN) * (TERRACE.ring - 4), TOWER[1] + Math.sin(FRONT_TURN) * (TERRACE.ring - 4)]
/** So few that people who walk in together can hear each other, and enough that they rarely want the same one. */
const NEAREST = 12

/**
 * Flat red paving all round the tower, clear of the steps, the planters and the kerb, and of the avenue's mouth, where festivals put their trees and tables.
 * The front comes first.
 */
export const PLAZA: readonly Point[] = [
  ...[TERRACE.edge + 1.6, TERRACE.ring - 4, TERRACE.ring - 1.6].flatMap((r, row) => {
    const count = 44
    return Array.from({ length: count }, (_, i) => ((i + row / 3) * TAU) / count)
      // Straight out from a planter, the hedges are all you see of the terrace.
      .filter(turn => apart(turn, AVENUE_TURN) > 0.32 && FANS.every(fan => apart(turn, fan) > 0.55))
      .map((turn): Point => [TOWER[0] + Math.cos(turn) * r, TOWER[1] + Math.sin(turn) * r])
  }),
].sort((a, b) => far(a, ...FRONT) - far(b, ...FRONT))

/** Somewhere open at the front of the plaza, hardly ever the same spot twice, looking up at the clock. `taken` says where the crowd is. */
export function plazaSpot({ ground, remotes }: Pick<Stage, 'ground' | 'remotes'>, taken?: (x: number, z: number) => boolean, random = Math.random): Place {
  const open = PLAZA.filter(at => [[0, 0] as Point, ...ELBOWS].every(([dx, dz]) => !ground.blocked(at[0] + dx, at[1] + dz)) && STONE_BENCHES.every(({ x, z }) => far(at, x, z) > 2))
  const free = open.filter(at => ![...remotes.values()].some(({ position }) => far(at, position.x, position.z) < APART) && !taken?.(...at))
  const choice = (free.length ? free : open).slice(0, NEAREST)
  const at = choice[Math.floor(random() * choice.length)] ?? [TOWER[0] + AVENUE[0] * TERRACE.ring, TOWER[1] + AVENUE[1] * TERRACE.ring]
  const away = far(at, ...TOWER)
  return { id: 'tower', label: 'clock tower', at, look: TOWER, pitch: Math.atan2(9, away) }
}
