/** Buttons an open panel would lie over. Half a button says nothing, so they step out until it closes. */
export type Rect = { left: number; top: number; right: number; bottom: number }

/** Key caps stand out this far above their buttons, in pixels. */
const CAP = 11

export const touches = (a: Rect, b: Rect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

/** True when any panel lies over part of this, its key caps included. */
export const under = ({ left, top, right, bottom }: Rect, panels: readonly Rect[]) =>
  right > left && bottom > top && panels.some(panel => touches({ left, top: top - CAP, right, bottom }, panel))

/** What comes and goes as one: each thing in the top corners, and each row marked `data-row`. */
const UNITS = '[data-corner] > *, [data-row]'
/** Only what can be seen through: the keyboard goes back to the button that opened the panel, and it can't do that to one that is hidden for good. */
export const COVERED = '[data-covered]{opacity:0!important;transition:none!important}'

/** Hides what the open panels lie over, and brings back the rest. */
export function hideCovered(root: ParentNode = document) {
  const dialogs = [...root.querySelectorAll<HTMLElement>('dialog[open]')]
  // What is being said is pushed up among the buttons by a panel, which has them out of use anyway.
  const said = dialogs.length ? root.querySelectorAll<HTMLElement>('[data-remarks] > p') : []
  const panels = [...dialogs, ...said].map(each => each.getBoundingClientRect())
  for (const unit of root.querySelectorAll(UNITS)) {
    // The dock leaves its own box when a phone is on its side.
    const boxes = unit.querySelector('nav') ? [...unit.children] : [unit]
    const hide = panels.length > 0 && boxes.some(box => under(box.getBoundingClientRect(), panels))
    if (unit.hasAttribute('data-covered') !== hide) unit.toggleAttribute('data-covered', hide)
  }
}
