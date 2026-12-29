import { isNumber, recall, remember } from './memory'
import type { Stage } from './stage'

/** Campus coins: earned by finding things to do, spent at the shops. One purse per world, kept between visits. */
export type Purse = {
  coins: number
  earn: (coins: number) => void
  /** False, and nothing is taken, when there isn't enough. */
  spend: (coins: number) => boolean
  /** What was last bought and is still in hand, and how far gone it is: 0 fresh, 1 a puddle. Written by the shops. */
  holding: string | null
  melt: number
  /** Set to carry the thing somewhere rather than eat it on the way. */
  keep: boolean
}

const START = 20
/** Nobody should arrive at a shop with nothing at all. */
const POCKET_MONEY = 6
const purses = new WeakMap<Stage, Purse>()

export function purseOf(stage: Stage): Purse {
  const known = purses.get(stage)
  if (known) return known
  const purse: Purse = {
    coins: Math.max(POCKET_MONEY, Math.min(999, Math.round(recall('coins', START, isNumber)))),
    earn(coins) {
      purse.coins = Math.min(999, purse.coins + coins)
      remember('coins', purse.coins)
    },
    holding: null,
    melt: 0,
    keep: false,
    spend(coins) {
      if (coins > purse.coins) return false
      purse.coins -= coins
      remember('coins', purse.coins)
      return true
    },
  }
  purses.set(stage, purse)
  return purse
}
