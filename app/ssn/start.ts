import type { World } from '@/lib/ssn-world'
import { recall, remember } from '@/lib/ssn-world/memory'
import { companyOf, socialOf } from './read'
import { circleOf } from './social-read'

/** Where you can begin. The ids are the directory's. */
export const STARTS = [
  { id: 'tower', label: 'clock tower' },
  { id: 'gate', label: 'main gate' },
  { id: 'rishabs', label: 'rishabs and snow cube' },
  { id: 'library', label: 'central library' },
  { id: 'cse', label: 'cse' },
  { id: 'theatre', label: 'open-air theatre' },
  { id: 'hostel', label: 'hostels' },
] as const
export type StartId = (typeof STARTS)[number]['id']

const isStart = (value: unknown): value is StartId => STARTS.some(({ id }) => id === value)
export const savedStart = () => recall<StartId>('start', 'tower', isStart)
export const saveStart = (id: StartId) => remember('start', id)
export const startLabel = (id: StartId) => STARTS.find(start => start.id === id)?.label ?? ''

/** Goes to stand with whoever sent the link, and nobody else. False while they aren't here. The number only means them on the campus of the link. */
export function joinFriend(world: World, { code, by }: { code: string; by: number }) {
  const friend = by && companyOf(world).campus === code ? socialOf(world)?.people().find(({ id, me, closed, at }) => id === by && !me && !closed && (at.x !== 0 || at.z !== 0)) : undefined
  if (!friend) return false
  circleOf(world)?.goTo(friend.id)
  return true
}
