import type { World } from '@/lib/ssn-world'
import { ROOM_ID as COMMON_ROOM, DOOR } from '@/lib/ssn-world/common-room-plan'
import { DEPART as MY_DOOR, ROOM_ID as MY_ROOM } from '@/lib/ssn-world/dressing-plan'
import type { Spot } from '@/lib/ssn-world/directory'
import type { Part } from '@/lib/ssn-world/late'
import { PLACES, TOWER } from '@/lib/ssn-world/places'
import type { Place, Point } from '@/lib/ssn-world/types'
import type { Wayfinder } from '@/lib/ssn-world/wayfinding'
import { onceMapped } from './doing'
import { gamesOf } from './games-badge'
import { placeOf, runOf, spotsOf } from './read'
import { circleOf } from './social-read'

/** Somewhere to go: a place by its id, a person, or any spot on the map. */
export type Target = { label: string } & ({ kind: 'place' | 'room'; id: string } | { kind: 'person'; id: number } | { kind: 'spot'; at: Point; /** What to face there. The clock tower, if nothing nearer. */ look?: Point; /** The part of the world that puts something there. */ part?: Part })

export const toSpot = ({ id, label }: Pick<Spot, 'id' | 'label'>): Target => ({ kind: 'place', id, label })
export const ROOMS: Target[] = [{ kind: 'room', id: MY_ROOM, label: 'my room' }, { kind: 'room', id: COMMON_ROOM, label: 'common room' }]

/** The part of the world each room comes with. */
export const ROOM_PARTS: Record<string, Part> = { [MY_ROOM]: 'dressing', [COMMON_ROOM]: 'common', library: 'library' }
/** The part a place comes with. The library is only a door to stand at, so nobody need wait for what is behind it. */
export const partOf = (to: Target): Part | undefined => (to.kind === 'room' ? ROOM_PARTS[to.id] : to.kind === 'spot' ? to.part : to.kind === 'place' && to.id === 'library' ? 'library' : undefined)

/** The places people ask for, in the order of a first walk round. */
export const POPULAR: readonly string[] = ['tower', 'gate', 'garden', 'rishabs', 'snowcube', 'vishwas', 'cse', 'mech', 'ece', 'admin', 'library', 'theatre', 'cricket', 'football', 'hostel']

/** Something that would rather you stayed: what to tell the player, and how to get out of it. */
export function tieOf(world: World) {
  const games = gamesOf(world)
  const view = games?.view()
  if (games && view) return { words: `${view.title} is still on`, cut: games.leave }
  if (runOf(world)) return { words: 'a semester is on. this is a proxy', cut: () => world.quests.drop() }
  return null
}

const AROUND = Array.from({ length: 12 }, (_, i): Point => [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)])

/** Short steps aside, when somebody is standing where you were meant to. */
const ASIDE = [0.6, 1.1]

/**
 * The nearest open ground to where a place wants you: an arm's length from anything solid and from anybody else.
 * With something to look at, a step aside stays in front of it and about as near, so that what it offers is still in reach.
 */
export function landing({ stage, blocked, walker, people }: Pick<World, 'stage' | 'blocked' | 'walker' | 'people'>, [x, z]: Point, look?: Point): Point {
  const taken = (people as { taken?: (x: number, z: number) => boolean }).taken
  const open = (px: number, pz: number) => !blocked(px, pz) && AROUND.every(([dx, dz]) => !blocked(px + dx * 0.75, pz + dz * 0.75))
    && ![...stage.remotes.values()].some(({ position }) => Math.hypot(position.x - px, position.z - pz) < 1.5)
    && !walker.obstacles.some(each => Math.hypot(each.x - px, each.z - pz) < each.halfLength + 1.5)
    && taken?.(px, pz) !== true
  if (open(x, z)) return [x, z]
  if (look) {
    const [fx, fz] = [x - look[0], z - look[1]]
    const away = Math.hypot(fx, fz)
    for (const far of ASIDE) {
      for (const [dx, dz] of AROUND) {
        const [px, pz] = [x + dx * far, z + dz * far]
        const [nx, nz] = [px - look[0], pz - look[1]]
        if (nx * fx + nz * fz > 0 && Math.hypot(nx, nz) < away + 0.5 && open(px, pz)) return [px, pz]
      }
    }
  }
  for (let far = 1.5; far < 40; far += far < 8 ? 1.5 : 4) {
    for (const [dx, dz] of AROUND) if (open(x + dx * far, z + dz * far)) return [x + dx * far, z + dz * far]
  }
  return [x, z]
}

const nowhere = (label: string) => `nobody can find ${label} just now`

/**
 * Puts the player somewhere at once, whatever they were doing: off a ride, out of a room, away from the crease.
 * Returns '' when that worked and otherwise why not, ready to say. Ask `tieOf` first if they should be warned.
 */
export function arrive(world: World, to: Target): string {
  const { walker, stage, interior } = world
  if (to.kind === 'person') return circleOf(world)?.goTo(to.id) ?? nowhere(to.label)
  // Stood still for one step, a match ends quietly instead of remarking on the player walking off.
  walker.stop()
  world.sports.update(1 / 60)
  walker.view = walker.view === 'selfie' ? 'third' : walker.view
  if (to.kind === 'room') {
    if (interior.inside === to.id) {
      walker.enabled = true
      return 'you are already here'
    }
    if (interior.inside) interior.leave(true)
    if (walker.riding || walker.carried) stage.place([walker.position.x, walker.position.z], TOWER)
    interior.enter(to.id, true)
    if (interior.inside !== to.id) {
      walker.enabled = true
      return 'nobody has found the key to that room yet. try again in a minute'
    }
  } else {
    if (interior.inside) interior.leave(true)
    const place = to.kind === 'spot' ? { at: to.at, look: to.look ?? TOWER } : placeOf(world, to.id)
    if (!place) {
      walker.enabled = true
      return nowhere(to.label)
    }
    stage.place(landing(world, place.at, place.look), place.look)
    walker.pitch = (place as Partial<Place>).pitch ?? walker.pitch
  }
  world.shoot(null, null)
  return ''
}

/** Where walking somewhere ends, and what to face there: a step outside the door, or in front of whatever has none. */
function doorOf(world: World, id: string, label: string): Pick<Place, 'at' | 'look'> | null {
  const spot = spotsOf(world).find(each => each.id === id)
  const building = spot && (spot.group === 'departments' || label === runOf(world)?.room.name || !(spot.group === 'shops' || PLACES.some(each => each.id === id)))
  if (!building) return placeOf(world, id)
  const { door, face } = spot
  return { at: [door[0] + face[0] * 2, door[1] + face[1] * 2], look: door }
}

/** Sets off for the same place on foot. Says so when there is no way. */
export const walkTo = (world: World, to: Target) => onceMapped(world, ways => setOff(world, ways, to))

function setOff(world: World, ways: Wayfinder, to: Target) {
  const { walker, stage } = world
  const friend = to.kind === 'person' ? stage.remotes.get(to.id)?.position : undefined
  const doors: Record<string, Point> = { [MY_ROOM]: MY_DOOR.at, [COMMON_ROOM]: DOOR }
  const place = to.kind === 'place' ? doorOf(world, to.id, to.label) : null
  const at = to.kind === 'spot' ? to.at : to.kind === 'room' ? doors[to.id] : friend ? [friend.x, friend.z] as Point : place?.at
  if (!at) return stage.bus.emit('say', { text: nowhere(to.label) })
  walker.travel(stage, ways, landing(world, at), to.label, to.kind === 'spot' ? to.look : place?.look)
}
