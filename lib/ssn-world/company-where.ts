import { directory, type Spot } from './directory'
import { cricketField, footballField, fromField } from './fields'
import { inside } from './geo'
import type { Campus, Point } from './types'
import type { Where } from '../ssn-live/social'

/** Says where somebody is the way a friend would over the phone. */
export type Teller = (at: { x: number; z: number }, where: Where) => string

const INDOORS: Partial<Record<Where, string>> = { library: 'in the library', 'common room': 'in the common room', 'my room': 'in their own room' }
/** Close enough to a door or a middle to be "at" it, and to be "near" it. */
const AT = 26
const NEAR = 85
/** East of here is outside the gate. */
const GATE = 742

export function createTeller(campus: Campus, extra: Pick<Spot, 'label' | 'middle' | 'door'>[] = []): Teller {
  const spots = [...extra, ...directory(campus)]
  const pitches: [string, Point[]][] = []
  for (const [name, field] of [['on the football ground', footballField(campus)], ['on the cricket ground', cricketField(campus)]] as const) {
    if (field) pitches.push([name, field.ring.map(([x, z]) => fromField(field, x, z))])
  }
  return ({ x, z }, where) => {
    const indoors = INDOORS[where]
    if (indoors) return indoors
    if (!x && !z) return 'finding their feet'
    for (const [name, ring] of pitches) if (inside([x, z], ring)) return name
    let best = ''
    let least = NEAR
    for (const { label, middle, door } of spots) {
      const away = Math.min(Math.hypot(middle[0] - x, middle[1] - z), Math.hypot(door[0] - x, door[1] - z))
      if (away < least) [best, least] = [label, away]
    }
    if (best) return least < AT ? best : `near ${best}`
    return x > GATE ? 'out on the highway' : 'somewhere green'
  }
}

export function howFar(metres: number) {
  if (metres < 4) return 'right here'
  return metres < 995 ? `${metres < 100 ? Math.round(metres) : Math.round(metres / 10) * 10} m` : `${(metres / 1000).toFixed(1)} km`
}
