import { bounds, centroid } from './geo'
import { namedHalls, type Named } from './halls/plan'
import { PLACES, TOWER } from './places'
import { shopAt } from './shop-spots'
import type { Campus, Place, Point } from './types'

/** Somewhere on campus with a name: what to call it, where its middle is, and where its way in is. */
export type Spot = { id: string; label: string; group: Group; middle: Point; door: Point; face: Point }
export const GROUPS = ['departments', 'around', 'hostels and messes', 'shops'] as const
export type Group = (typeof GROUPS)[number]

/** The places people go by name, and how to recognise them whichever way the map spells it. */
const KNOWN = {
  annexe: { label: 'cse annexe', test: /annexe/i, group: 'departments' },
  cse: { label: 'cse', test: /^cse|computer science/i, group: 'departments' },
  it: { label: 'it', test: /^it\b|information tech/i, group: 'departments' },
  ece: { label: 'ece', test: /^ece dep|electronics/i, group: 'departments' },
  eee: { label: 'eee', test: /^eee|electrical/i, group: 'departments' },
  civil: { label: 'civil', test: /^civil/i, group: 'departments' },
  chemical: { label: 'chemical', test: /^chem/i, group: 'departments' },
  bme: { label: 'biomedical', test: /^bme|^biomedical/i, group: 'departments' },
  mech: { label: 'mechanical', test: /^mech\S* (block|eng|dep)/i, group: 'departments' },
  admin: { label: 'admin', test: /^admin/i, group: 'departments' },
  cdc: { label: 'cdc', test: /^cdc|career/i, group: 'departments' },
  library: { label: 'central library', test: /library/i, group: 'around' },
  management: { label: 'school of management', test: /management/i, group: 'departments' },
  law: { label: 'school of law', test: /\blaw\b/i, group: 'departments' },
  hall: { label: 'main auditorium', test: /auditorium/i, group: 'around' },
} satisfies Record<string, { label: string; test: RegExp; group: Group }>
type HallId = keyof typeof KNOWN
export type KnownId = HallId | 'field' | 'lawn' | 'steps' | 'theatre'
const HALL_IDS = Object.keys(KNOWN) as HallId[]

/** Joins between buildings and spare blocks, which nobody would ask the way to. */
const SKIP = /\blink\b|\(west\)/i
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** Every named place on campus, read from the map itself so it follows whatever the map says. */
export function directory(campus: Campus): Spot[] {
  const spots = new Map<string, Spot>()
  const add = (spot: Spot) => {
    if (!spots.has(spot.id)) spots.set(spot.id, spot)
  }
  for (const { id, label, at, look } of PLACES) {
    if (id in KNOWN) continue
    const away = Math.hypot(at[0] - look[0], at[1] - look[1]) || 1
    add({ id, label, group: id === 'hostel' ? 'hostels and messes' : 'around', middle: look, door: look, face: [(at[0] - look[0]) / away, (at[1] - look[1]) / away] })
  }
  const halls = namedHalls(campus).filter(({ name }) => !SKIP.test(name))
  const taken = new Set<Named>()
  for (const id of HALL_IDS) {
    const { label, test, group } = KNOWN[id]
    const named = halls.filter(({ name }) => test.test(name))
    // The electronics building is listed twice; its front is the way in people use.
    const hall = named.find(each => each.id.endsWith('-front')) ?? named[0]
    named.forEach(each => taken.add(each))
    if (hall) add({ id, label, group, middle: hall.middle, door: hall.door, face: hall.face })
  }
  for (const hall of halls) {
    if (taken.has(hall)) continue
    const label = hall.name.toLowerCase()
    add({ id: slug(label), label, group: /hostel|mess|dining|quarters/.test(label) ? 'hostels and messes' : 'around', middle: hall.middle, door: hall.door, face: hall.face })
  }

  const pitch = campus.areas.find(({ kind }) => kind === 'soccer')
  if (pitch) {
    const { x1, z0, z1 } = bounds(pitch.ring)
    // Also a place to jump to, but this knows the way in from the road.
    spots.set('football', { id: 'football', label: 'football ground', group: 'around', middle: centroid(pitch.ring), door: [x1 + 5, (z0 + z1) / 2], face: [1, 0] })
  }
  const { x, z } = shopAt('rishabs')
  add({ id: 'lawn', label: 'the big lawn', group: 'around', middle: [x + 40, z], door: [x + 32, z], face: [-1, 0] })
  add({ id: 'theatre', label: 'open-air theatre', group: 'around', middle: [134, 141], door: [122, 129], face: [-0.707, -0.707] })
  const tower = spots.get('tower')
  if (tower) add({ id: 'vama-sundari-park', label: 'vama sundari park', group: 'around', middle: TOWER, door: TOWER, face: tower.face })
  return [...spots.values()]
}

/** `steps` is the clock tower's, a few metres out from its middle. */
export function find(spots: readonly Spot[], id: KnownId): Spot | undefined {
  if (id !== 'steps') return spots.find(spot => spot.id === (id === 'field' ? 'football' : id))
  const tower = spots.find(spot => spot.id === 'tower')
  return tower && { ...tower, label: 'the tower steps', door: [TOWER[0] + tower.face[0] * 9, TOWER[1] + tower.face[1] * 9] }
}

/** Whether anything solid stands between two spots, not counting the steps and posts right at the far one. */
function hidden([x, z]: Point, look: Point, blocked: (x: number, z: number) => boolean) {
  const [dx, dz] = [look[0] - x, look[1] - z]
  const far = Math.hypot(dx, dz)
  for (let gone = 0.5; gone < far - 3; gone += 0.25) if (blocked(x + (dx * gone) / far, z + (dz * gone) / far)) return true
  return false
}

/** A little way back from the door, on open ground, looking at it: past no wall or tree, if there is such a spot. */
export function standBack({ id, label, door, face }: Spot, blocked: (x: number, z: number) => boolean): Place {
  // With something in front of the door from everywhere, further off at least shows the whole of it.
  let second: Point | null = null
  let far = 0
  for (const back of [15, 12, 18, 9, 6, 22, 4]) for (const side of [0, 3, -3, 6, -6]) {
    const at: Point = [door[0] + face[0] * back - face[1] * side, door[1] + face[1] * back + face[0] * side]
    if (blocked(...at)) continue
    if (!hidden(at, door, blocked)) return { id, label, at, look: door }
    if (back > far) [second, far] = [at, back]
  }
  if (second) return { id, label, at: second, look: door }
  return { id, label, at: door, look: [door[0] - face[0], door[1] - face[1]] }
}
