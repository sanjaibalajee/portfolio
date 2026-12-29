type Down = { button: number }
type Click = { detail: number }

/**
 * Handlers for a button that has to act the moment it is touched, not when the thumb lifts.
 * The click that follows a touch or a mouse press is ignored; a click from the keyboard has no press before it, so it counts.
 */
export const pressOnce = (act: () => void) => ({
  'data-at-once': '',
  onPointerDown({ button }: Down) {
    if (button === 0) act()
  },
  onClick({ detail }: Click) {
    if (detail === 0) act()
  },
})

/**
 * For a button that sometimes acts on the way down (`now`) and otherwise on the way up, where sliding off it changes your mind.
 * Which of the two it was is settled when it is touched, as the press itself may change what the button is for.
 */
export function pressWhen(now: boolean, act: () => void) {
  return {
    'data-at-once': now ? '' : undefined,
    onPointerDown({ button }: Down) {
      early = now && button === 0
      if (early) act()
    },
    onClick({ detail }: Click) {
      const done = early && detail > 0
      early = false
      if (!done) act()
    },
  }
}
/** The last touch has been answered already. */
let early = false

/**
 * Browsers only make clicks from the first finger down, so with a thumb on the stick every other button would be dead.
 * This makes the missing ones. Returns how to stop.
 */
export function watchSpareFingers() {
  const stop = new AbortController()
  const options = { signal: stop.signal, capture: true }
  const pressed = new Map<number, { button: HTMLElement; x: number; y: number }>()
  let made: { button: HTMLElement; at: number } | null = null
  window.addEventListener('pointerdown', ({ pointerId, pointerType, isPrimary, target, clientX: x, clientY: y }) => {
    const button = target instanceof Element ? target.closest<HTMLElement>('button, a, label') : null
    if (button && !isPrimary && pointerType === 'touch' && !('atOnce' in button.dataset)) pressed.set(pointerId, { button, x, y })
  }, options)
  window.addEventListener('pointercancel', ({ pointerId }) => void pressed.delete(pointerId), options)
  // Last of all, so that the button has heard the finger lift first, as it would before a click of the browser's own.
  window.addEventListener('pointerup', ({ pointerId, clientX, clientY, timeStamp }) => {
    const press = pressed.get(pointerId)
    pressed.delete(pointerId)
    if (!press || Math.hypot(clientX - press.x, clientY - press.y) > 20 || !press.button.isConnected) return
    made = { button: press.button, at: timeStamp }
    press.button.click()
  }, { signal: stop.signal })
  window.addEventListener('click', event => {
    // A browser that does make one after all would press it twice.
    if (!event.isTrusted || !made || event.timeStamp - made.at > 500 || !(event.target instanceof Node && made.button.contains(event.target))) return
    event.preventDefault()
    event.stopPropagation()
  }, options)
  return () => stop.abort()
}
