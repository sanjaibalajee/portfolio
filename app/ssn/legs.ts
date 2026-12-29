/** Any walker, as far as an open panel cares. */
type Walker = { enabled: boolean; stop: () => void }

/** Keeps the player standing still while a panel is open, and only then. */
export function createLegs() {
  let held = false
  return {
    /** Called as panels open and close. */
    hold(on: boolean) {
      held = on
    },
    /** Every frame: a flight can land while a panel is open, and lands walking. */
    check(walker: Walker) {
      if (held && walker.enabled) walker.stop()
    },
    /** Goes somewhere from an open panel. The way there may draw a frame before the panel has gone, which mustn't stop the legs for good. */
    leave(go: () => void) {
      held = false
      go()
    },
  }
}
