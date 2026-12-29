import type { Live } from '@/lib/ssn-live/client'
import type { Avatar } from '@/lib/ssn-live/avatar'
import type { Social } from '@/lib/ssn-live/social'
import type { Score } from '@/lib/ssn-live/protocol'
import type { World } from '@/lib/ssn-world'
import { COFFEES } from '@/lib/ssn-world/coffee-spots'
import { directory, standBack, type Spot } from '@/lib/ssn-world/directory'
import { LIBRARY, PLACES } from '@/lib/ssn-world/places'
import { plazaSpot } from '@/lib/ssn-world/plaza'
import type { Result } from '@/lib/ssn-world/semester'
import { SHOPS } from '@/lib/ssn-world/shop-spots'
import type { Scoreline } from '@/lib/ssn-world/sports'
import type { Place, Point } from '@/lib/ssn-world/types'

/**
 * Any part of the world can be missing: it may have failed to start and been left out.
 * The page only reads the world through these, which always give back something it can show.
 */

export type Menu = { title: string; items: { id: string; text: string; note: string }[] }
type Waiting = { token: number; ready: boolean; text: string }
type Shops = { menu?: Menu | null; choose?: (id: string) => void; close?: () => void; waiting?: Waiting | null }

const shopsOf = (world: World) => world.shops as unknown as Shops
/** A few steps in front of each counter. Read from the plan of the shops, which is here before they are. */
const COUNTERS = SHOPS.map(({ id, name, x, z, yaw }): Place => {
  const [side, back, cos, sin] = [0.4, 4.2, Math.cos(yaw), Math.sin(yaw)]
  const at: Point = [x + side * cos + back * sin, z - side * sin + back * cos]
  return { id, label: name, at, look: [x, z] }
})

/** The paths, or null until they have come down. What stands in for them before then says yes to everything. */
export const waysOf = ({ quests }: World) => (typeof quests.ways?.ready === 'boolean' ? quests.ways : null)

export const runOf = (world: World) => {
  const { run } = world.quests
  return typeof run?.index === 'number' ? run : null
}
export const resultOf = (world: World): Result | null => {
  const { result } = world.quests
  return typeof result?.attendance === 'number' ? result : null
}
export const nextSemester = (world: World) => (typeof world.quests.next === 'number' ? world.quests.next : 0)

const NONE = { found: new Set<string>(), total: COFFEES.length, spots: [] }
export const coffeeOf = (world: World) => {
  const { coffee } = world.quests
  return coffee?.found instanceof Set && Array.isArray(coffee.spots) ? coffee : NONE
}

export const weatherOf = (world: World) => {
  const report = world.weather.report
  return { words: typeof report?.words === 'string' ? report.words : 'weather, probably', celsius: typeof report?.celsius === 'number' ? report.celsius : null }
}

const STATUSES: readonly Live['status'][] = ['off', 'connecting', 'on', 'lost']
export const companyOf = (world: World) => {
  const { status, online, campus } = world.live
  return {
    status: STATUSES.includes(status) ? status : 'off',
    online: typeof online === 'number' ? online : 1,
    campus: typeof campus === 'string' ? campus : '',
  }
}
export const leadersOf = async (world: World, board: Parameters<Live['top']>[0]): Promise<Score[]> => {
  const list = await world.live.top(board)
  if (!Array.isArray(list)) throw new Error('no board')
  return list
}

export const scoreOf = (world: World): Scoreline | null => {
  const current = world.sports.current
  return typeof current?.line === 'string' ? current : null
}
export const bestAt = (world: World, game: Scoreline['game']) => {
  const best = world.sports.best?.[game]
  return typeof best === 'number' ? best : 0
}

export const menuOf = (world: World): Menu | null => {
  const menu = shopsOf(world)?.menu
  return typeof menu?.title === 'string' && Array.isArray(menu.items) ? menu : null
}
export const orderOf = (world: World) => {
  const waiting = shopsOf(world)?.waiting
  return typeof waiting?.token === 'number' && typeof waiting.text === 'string' ? waiting : null
}
export const chooseFrom = (world: World, id: string) => shopsOf(world)?.choose?.(id)
export const closeMenu = (world: World) => shopsOf(world)?.close?.()
/** Every named place, shops included, for the map. */
export const spotsOf = (world: World): Spot[] => {
  const spots = directory(world.stage.campus)
  for (const { id, label, at, look } of COUNTERS) {
    const away = Math.hypot(at[0] - look[0], at[1] - look[1]) || 1
    const shop: Spot = { id, label, group: 'shops', middle: look, door: look, face: [(at[0] - look[0]) / away, (at[1] - look[1]) / away] }
    if (!spots.some(spot => spot.id === id)) spots.push(shop)
  }
  return spots
}

/** Where you land for a named place, and what you face there. */
export function placeOf(world: World, id: string): Place | null {
  if (id === 'tower') return plazaSpot(world.stage, (x, z) => (world.people as { taken?: (x: number, z: number) => boolean }).taken?.(x, z) === true)
  const known = [...PLACES, LIBRARY, ...COUNTERS].find(place => place.id === id)
  if (known) return known
  const spot = spotsOf(world).find(each => each.id === id)
  return spot ? standBack(spot, world.blocked) : null
}

/** Holds the drawing to so many pictures a second, where the world knows how. */
type Paced = { limit?: (fps: number) => void }
export const canPace = (world: World) => typeof (world as Paced).limit === 'function'
export const setCalm = (world: World, calm: boolean) => (world as Paced).limit?.(calm ? 30 : 60)

export const socialOf = (world: World): Social | null => {
  const { social } = world.live as { social?: Social }
  return typeof social?.people === 'function' ? social : null
}

/** Puts the visitor's own clothes on the figure they walk about as. */
export const dressWalker = (world: World, avatar: Avatar) => (world.people as { wear?: (avatar: Avatar) => void }).wear?.(avatar)

type Stamp = { id: string; text: string; found: boolean }
export const stampsOf = (world: World): readonly Stamp[] => {
  const { stamps } = world.fun as { stamps?: unknown }
  return Array.isArray(stamps) ? stamps : []
}

export const coinsOf = (world: World) => {
  const { coins } = world.fun as { coins?: unknown }
  return typeof coins === 'number' ? coins : null
}
