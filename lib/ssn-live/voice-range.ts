/** Who hears whom, and how loudly. Shared by the page and the server. No DOM. */
import { MY_ROOM } from './protocol'

/** Where somebody is, as far as anybody may know. `at` is null until they have said. */
export type Spot = { where: number; at: { x: number; z: number } | null }

/** Metres: as good as beside you, as far as a voice carries among strangers, and where a call that is on is hung up. */
const BESIDE = 10
const CARRIES = 100
const HANG_UP = 120
/** Friends on a campus of their own never lose each other altogether. */
const FAINT = 0.35

/** Metres between two people in the same place, or null when that means nothing. Nobody is anywhere while in their own room. */
export function apart(a: Spot, b: Spot) {
  if (a.where !== b.where || a.where === MY_ROOM || !a.at || !b.at) return null
  return Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z)
}

/** From 0 to 1. Friends (`party`) are on the phone wherever they are; strangers have to be near. */
export function loudness(metres: number | null, party: boolean) {
  const least = party ? FAINT : 0
  if (metres === null) return least
  const far = Math.min(1, Math.max(0, (metres - BESIDE) / (CARRIES - BESIDE)))
  return least + (1 - least) * (1 - far) ** 2
}

/** Whether two people should be on the line to each other. A little further once they are, or walking along the edge would ring all day. */
export const inReach = (metres: number | null, party: boolean, already = false) => party || (metres !== null && metres <= (already ? HANG_UP : CARRIES))
