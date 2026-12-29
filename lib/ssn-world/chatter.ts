import { breathe } from './music-clock'

/** Whether somebody in the call is being heard just now, you included. Set by whoever draws the call. */
export const chatter = { on: false }

/** What is left of the music while people talk: there to dance to, and easy to talk over. */
const LEFT = 0.2
/** Seconds of quiet before it comes back, or it would pump between words. */
const PATIENCE = 1.2

/** Moves the music out of the way of voices and back again. */
export function createWay() {
  let since = PATIENCE
  let given = 0
  return {
    /** 0 to 1: how far out of the way everything is. */
    step(delta: number) {
      since = chatter.on ? 0 : since + delta
      return (given = breathe(given, since < PATIENCE ? 1 : 0, delta, 9, 1.6))
    },
    /** What to multiply the music by. */
    get music() { return 1 - (1 - LEFT) * given },
  }
}
