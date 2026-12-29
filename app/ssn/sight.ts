import type { World } from '@/lib/ssn-world'
import { directory } from '@/lib/ssn-world/directory'
import { bounds, inside } from '@/lib/ssn-world/geo'
import { hallsOf, namedHalls, PARAPET, roofOf } from '@/lib/ssn-world/halls/plan'
import type { Campus, Hall, Point } from '@/lib/ssn-world/types'

type Sign = { x: number; y: number; z: number; hall: Hall | undefined; asked: number; hidden: boolean }
type Block = { hall: Hall; ring: Point[]; box: ReturnType<typeof bounds>; base: number; top: number }

/** How long an answer holds, in milliseconds, and how many are worked out at a time. */
const [HOLDS, AT_ONCE] = [350, 6]

const blocksOf = (campus: Campus): Block[] =>
  hallsOf(campus).flatMap(hall => hall.wings.map(wing => ({ hall, ring: wing.outer, box: bounds(wing.outer), base: wing.base ?? 0, top: roofOf(wing) + PARAPET })))

/** Every building's sign: where it hangs and which building it belongs to. */
function signsOf(campus: Campus) {
  const named = namedHalls(campus)
  const signs = new Map<string, Sign>()
  for (const { label, middle } of directory(campus)) {
    const known = named.find(each => each.middle[0] === middle[0] && each.middle[1] === middle[1])
    if (!known) continue
    const hall = hallsOf(campus).find(each => each.wings.some(({ outer }) => inside(known.door, outer) || inside(middle, outer)))
    signs.set(label, { x: middle[0], y: known.top + 3, z: middle[1], hall, asked: -Infinity, hidden: false })
  }
  return signs
}

/** Does the line from the eye to the sign go through this wall, and not over it? Goes by the drawings, so it doesn't matter what has loaded or whether you can walk in. */
function crosses(eye: { x: number; y: number; z: number }, { x, y, z }: Sign, { ring, box, base, top }: Block) {
  if (Math.max(eye.x, x) < box.x0 || Math.min(eye.x, x) > box.x1 || Math.max(eye.z, z) < box.z0 || Math.min(eye.z, z) > box.z1) return false
  const [dx, dz] = [x - eye.x, z - eye.z]
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ex, ez] = [ring[i][0] - ring[j][0], ring[i][1] - ring[j][1]]
    const turn = dx * ez - dz * ex
    if (Math.abs(turn) < 1e-6) continue
    const [ax, az] = [ring[j][0] - eye.x, ring[j][1] - eye.z]
    const along = (ax * ez - az * ex) / turn
    const across = (ax * dz - az * dx) / turn
    if (along <= 0 || along >= 1 || across < 0 || across > 1) continue
    const height = eye.y + (y - eye.y) * along
    if (height > base && height < top) return true
  }
  return false
}

/** Tells whether a building's sign is behind another building. Signs it knows nothing about are never hidden. */
export function createSight({ stage: { campus, camera } }: Pick<World, 'stage'>) {
  const [blocks, signs] = [blocksOf(campus), signsOf(campus)]
  let spent = 0
  return {
    /** A new round of questions: a few of them are worked out afresh. */
    begin() {
      spent = 0
    },
    hides(text: string, now: number) {
      const sign = signs.get(text)
      if (!sign) return false
      if (now - sign.asked > HOLDS && spent < AT_ONCE) {
        spent++
        sign.asked = now
        sign.hidden = blocks.some(block => block.hall !== sign.hall && crosses(camera.position, sign, block))
      }
      return sign.hidden
    },
  }
}
export type Sight = ReturnType<typeof createSight>
