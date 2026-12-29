/** The thumb stick as plain numbers: no page, no events. Distances are in CSS pixels. */

export type Stick = {
  /** Middle of the ring, and where the knob sits, both on the screen. */
  baseX: number
  baseY: number
  knobX: number
  knobY: number
  /** What it asks for: sideways and forwards, each -1 to 1. A length of 1 is a run; walking stops at `WALK`. */
  x: number
  y: number
  run: boolean
  /** How close the thumb is to locking the run, 0 to 1. Letting go at 1 locks it. */
  lock: number
}

/** The most a walking push gives. Anything longer than this is a run. */
export const WALK = 0.94
/** Shares of the reach: nothing happens inside the first, and running starts at the second and ends at the third. */
const [DEAD, RUN, EASE_OFF] = [0.13, 0.9, 0.76]
/** Pushing up past the edge: how many reaches further locks the run, how much slack the ring gives, and how straight up it must be. */
const [LOCK, SLACK, STRAIGHT] = [0.75, 1.05, 0.62]

export const createStick = (): Stick => ({ baseX: 0, baseY: 0, knobX: 0, knobY: 0, x: 0, y: 0, run: false, lock: 0 })

export function restStick(stick: Stick, x: number, y: number) {
  stick.baseX = stick.knobX = x
  stick.baseY = stick.knobY = y
  stick.x = stick.y = stick.lock = 0
  stick.run = false
}

/** Slow at first, so that small steps are easy, then steadily quicker. */
const curve = (t: number) => t * (0.45 + 0.55 * t)

/** The thumb is now at a spot. `follows` lets the ring come along when the thumb leaves it. */
export function dragStick(stick: Stick, thumbX: number, thumbY: number, reach: number, follows: boolean) {
  let [dx, dy] = [thumbX - stick.baseX, thumbY - stick.baseY]
  let far = Math.hypot(dx, dy)
  const up = far > 0 && dy < 0 && Math.abs(Math.atan2(dx, -dy)) < STRAIGHT
  const over = far - reach
  stick.lock = up ? Math.max(0, Math.min(1, over / (reach * LOCK))) : 0
  // Straight up there is slack, or the ring would run away from the lock.
  const pull = over - (up ? reach * SLACK : 0)
  if (follows && pull > 0) {
    stick.baseX += (dx / far) * pull
    stick.baseY += (dy / far) * pull
    dx = thumbX - stick.baseX
    dy = thumbY - stick.baseY
    far = Math.hypot(dx, dy)
  }
  const held = Math.min(far, reach)
  const [ux, uy] = far > 0 ? [dx / far, dy / far] : [0, 0]
  stick.knobX = stick.baseX + ux * held
  stick.knobY = stick.baseY + uy * held
  const push = held / reach
  stick.run = push >= (stick.run ? EASE_OFF : RUN)
  const size = push <= DEAD ? 0 : stick.run ? 1 : curve(Math.min(1, (push - DEAD) / (RUN - DEAD))) * WALK
  stick.x = ux * size
  stick.y = size ? -uy * size : 0
}
