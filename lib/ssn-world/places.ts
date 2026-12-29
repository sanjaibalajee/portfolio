import type { Place, Point } from './types'

export const TOWER: Point = [-38.4, -18.3]
export const GARDEN: Point = [-104.2, 106.6]
export const GATE: Point = [725.3, 102.2]
/** Which way the gate faces: out to the highway. */
export const GATE_FACING: Point = [0.923, 0.385]

/** On the road outside the library's doors, near enough for them to open. */
export const LIBRARY: Place = { id: 'library', label: 'central library', at: [-42, 174], look: [-42, 168.2], pitch: 0.1 }

/** Where you can jump to, and what you face when you land. Free of three.js, so the page can list them before it loads. */
export const PLACES: Place[] = [
  // In the right-hand lane, so walking straight ahead takes you in rather than into the hedge.
  { id: 'gate', label: 'main gate', at: [762.2, 107.3], look: [729.3, 92.5] },
  { id: 'tower', label: 'clock tower', at: [-1.5, -10.7], look: TOWER },
  { id: 'garden', label: 'fountain', at: [GARDEN[0], GARDEN[1] + 27], look: GARDEN },
  { id: 'cse', label: 'cse', at: [53, 173], look: [47, 140] },
  { id: 'hostel', label: 'hostels', at: [318, 172], look: [262, 142] },
  // A few steps short of the batting crease, looking down the strip, so the over on offer is the first thing you see.
  { id: 'cricket', label: 'cricket ground', at: [-753, 67], look: [-756, 44] },
  { id: 'football', label: 'football ground', at: [-614.5, -31], look: [-615.8, -47.4] },
]
