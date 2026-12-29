import type * as THREE from 'three'
import type { Ground } from './ground'
import { smallPlaces, stageHeight } from './landmark-small'
import { TERRACE, terraceHeight } from './landmark-terrace'
import { TOWER } from './places'

export { fountainGarden } from './landmark-garden'
export { mainGate } from './landmark-gate'
export { freshMatter } from './landmark-kit'
export { clockTower } from './landmark-tower'
export { TERRACE }

/** What you stand on. Flat everywhere except the tower's terrace and the theatre's stage. */
export function heightAt(x: number, z: number) {
  const [dx, dz] = [x - TOWER[0], z - TOWER[1]]
  if (dx * dx + dz * dz < TERRACE.foot * TERRACE.foot) return terraceHeight(Math.hypot(dx, dz))
  if (x > 115 && x < 150 && z > 125 && z < 165) return stageHeight(x, z)
  return 0
}

/** The open-air theatre, and with it the two small paved places that have nowhere else to live: the law forecourt and the avenue's east end. */
export function openAirStage(ground: Ground, parent: THREE.Object3D, light?: boolean) {
  smallPlaces(ground, parent, light)
}
