import { placeFun } from './fun-place'
import type { Ground } from './ground'
import { Kit } from './kit'
import { lod } from './landmark-kit'
import { SHOPS, type ShopId } from './shop-spots'
import { rishabs, Sketch, snowcube, vishwas } from './stalls'
import type { Forest } from './trees'

/** The three shops' plain painted shapes and their paving: all the map needs of them while it is being laid. */

/** How far in front of each counter its paving has to reach to meet a road or path, so nobody crosses long grass for a tea. */
const LINKS: Record<ShopId, [number, number, number][]> = {
  vishwas: [[0, 5.5, 11.2]],
  rishabs: [[0.4, 2, 13], [10, 2, 13]],
  snowcube: [],
}

export const LAYOUT = { vishwas, rishabs, snowcube }

/** Called while the map is being laid: footprints, paving, shade trees and everything that is a plain painted box. */
export function placeShops(ground: Ground, forest: Forest, kit: Kit) {
  // The landmarks, laid just before this, have already settled whether this is a small machine.
  for (const shop of SHOPS) LAYOUT[shop.id](new Sketch(shop, kit, ground, forest, null, lod.light))
  for (const shop of SHOPS) {
    const sketch = new Sketch(shop, null, null, null, null)
    for (const [u, from, to] of LINKS[shop.id]) ground.ribbon([sketch.point(u, from), sketch.point(u, to)], 2.2, 'concrete', 2)
  }
  placeFun(ground, forest, kit)
}
