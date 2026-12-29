import type { World } from '@/lib/ssn-world'
import { tieOf } from './arrive'
import { socialOf } from './read'
import { circleOf } from './social-read'

/** Whoever you could go and stand with this moment, nearest first. */
export const visitable = (world: World) => circleOf(world)?.neighbours().filter(({ muted, visit }) => !muted && !visit) ?? []

/** Metres walked, or milliseconds of nobody turning up, after which somebody has plans of their own. */
const OFF = { metres: 12, wait: 20_000 }
/** How often to look, and how long to let the rest turn up once there is somebody, in milliseconds. */
const LOOK_EVERY = 250
const GATHER = 700

/** Whether to ask somebody who has just walked in if they want to join the others: not yet, now, or not at all. Asked every frame until it has made up its mind. */
export function createGreeting() {
  let looked = -Infinity
  let since = 0
  let up = 0
  return (world: World, { walked, busy }: { walked: number; busy: boolean }, now: number): 'wait' | 'ask' | 'never' => {
    if (walked > OFF.metres || (up && now - up > OFF.wait)) return 'never'
    if (busy || now - looked < LOOK_EVERY) return 'wait'
    looked = now
    // On a slow phone the part that knows about people can come long after the ground does.
    if (!circleOf(world)) return 'wait'
    up ||= now
    // On a campus of friends you are put down beside them anyway.
    if (world.interior.inside || tieOf(world) || socialOf(world)?.party().private) return 'never'
    if (!visitable(world).length) {
      since = 0
      return 'wait'
    }
    since ||= now
    return now - since >= GATHER ? 'ask' : 'wait'
  }
}
