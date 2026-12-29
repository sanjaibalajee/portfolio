/**
 * Decides how sharp to draw. It gives sharpness up when frames run slow, tries to win it back
 * when they have been smooth for a while, and remembers a level that failed so it settles
 * instead of bouncing between two.
 */
export function createPacer(top: number, floor: number, slowAt: number) {
  const levels: number[] = []
  for (let level = top; level > floor; level *= 0.84) levels.push(level)
  levels.push(floor)
  let index = 0
  let average = 16
  /** The display's own rhythm: the quickest frames we ever see. */
  let best = 16
  let since = 0
  let calm = 0
  let wait = 6
  let raisedAt = -100
  let clock = 0

  return {
    get ratio() {
      return levels[index]
    },
    /** Already as soft as it is allowed to go, and still not keeping up. */
    get strained() {
      return index === levels.length - 1 && average > slowAt
    },
    /** A typical frame lately, in milliseconds. */
    get frame() {
      return average
    },
    /** Call every frame with how long it took. True when the ratio has changed. */
    tick(seconds: number) {
      // A stall (a tab switch, a build step) says nothing about drawing speed.
      if (seconds > 0.25 || seconds <= 0) return false
      const ms = seconds * 1000
      clock += seconds
      since += seconds
      average += (ms - average) * 0.06
      best = Math.min(ms, best + seconds * 0.4)
      if (since < 1) return false
      if (average > slowAt && index < levels.length - 1) {
        // Dropping straight after a raise means that level is too much: wait longer before trying again.
        if (clock - raisedAt < 8) wait = Math.min(120, wait * 2.5)
        index += average > slowAt * 1.5 && index < levels.length - 2 ? 2 : 1
        since = calm = 0
        average = slowAt * 0.8
        return true
      }
      // Smooth means keeping up with the display, with room to spare below the slow mark.
      const smooth = average < Math.min(Math.max(best * 1.18, slowAt * 0.55), slowAt * 0.8)
      calm = smooth ? calm + since : 0
      since = 0
      if (calm < wait || index === 0) return false
      index -= 1
      calm = 0
      raisedAt = clock
      return true
    },
  }
}
