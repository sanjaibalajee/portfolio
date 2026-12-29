import type * as THREE from 'three'
import type { Ground } from './ground'
import { Detail } from './halls/detail'
import { Letters } from './halls/letters'
import { FLOOR as STOREY, hallsOf, PLINTH } from './halls/plan'
import { raiseHall } from './halls/raise'
import { Roofs } from './halls/roof'
import { Walls } from './halls/walls'
import { report } from './guard'
import type { Building, Campus, Point } from './types'

export { namedHalls, type Named } from './halls/plan'
export const FLOOR = STOREY

/** Where a building's roof is, for anything that needs to clear it. */
export const heightOf = (building: Building) => building.levels * FLOOR + PLINTH

export type Door = { at: Point; out: Point }

/**
 * Raises every building on the map, one per step so the page can breathe in between.
 * Ends with the doors, and a function that hides fine detail too far from the camera to see.
 */
export function* raiseBuildings(campus: Campus, ground: Ground, parent: THREE.Object3D, light: boolean): Generator<undefined, { doors: Door[]; cull: (camera: THREE.Vector3) => void }> {
  const works = { walls: new Walls(), roofs: new Roofs(), detail: new Detail(), letters: new Letters(), ground, light }
  const doors: Door[] = []
  for (const hall of hallsOf(campus)) {
    try {
      raiseHall(hall, works)
      // Surveyed buildings come with their own paths; only the ones still from the old map need one drawn to the door.
      if (hall.door && hall.id.startsWith('osm-')) doors.push({ at: [hall.door.at[0] + hall.door.face[0] * 3.9, hall.door.at[1] + hall.door.face[1] * 3.9], out: hall.door.face })
    } catch (error) {
      // One bad outline must not cost the campus its other buildings.
      report(`building ${hall.id}`, error)
    }
    yield
  }
  works.walls.build(parent, light)
  yield
  works.roofs.build(parent)
  works.letters.build(parent)
  yield
  return { doors, cull: yield* works.detail.build(parent) }
}
