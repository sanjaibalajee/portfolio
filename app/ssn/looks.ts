/* Shared by the panels, all of which come down after the campus. */

/** A row of tabs, the same in every panel. */
export const tabs = {
  list: 'flex shrink-0 gap-1 rounded-lg bg-white/5 p-1',
  tab: 'min-h-11 touch-manipulation rounded-md text-white/75 transition-colors hover:text-white aria-selected:bg-white/15 aria-selected:font-semibold aria-selected:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffcf4a]',
}

/** Goes with `watchFade`: the edge with more behind it fades out. */
export const fades = 'data-below:[mask-image:linear-gradient(to_bottom,#000_calc(100%-2.5rem),transparent)] data-aside:[mask-image:linear-gradient(to_right,#000_calc(100%-2.5rem),transparent)]'

/** Marks something that scrolls with `data-below` or `data-aside` while there is more that way. For use as a ref. */
export function watchFade(element: HTMLElement | null) {
  if (!element) return
  const look = () => {
    const { scrollTop, scrollLeft, clientHeight, clientWidth, scrollHeight, scrollWidth } = element
    // A bar held at the foot of the list would fade along with it.
    element.toggleAttribute('data-below', scrollHeight - clientHeight - scrollTop > 12 && !element.querySelector('[data-foot]'))
    element.toggleAttribute('data-aside', scrollWidth - clientWidth - scrollLeft > 12)
  }
  const size = new ResizeObserver(look)
  const inside = new MutationObserver(() => {
    size.disconnect()
    for (const each of [element, ...element.children]) size.observe(each)
    look()
  })
  for (const each of [element, ...element.children]) size.observe(each)
  inside.observe(element, { childList: true, subtree: true })
  element.addEventListener('scroll', look, { passive: true })
  return () => {
    size.disconnect()
    inside.disconnect()
    element.removeEventListener('scroll', look)
  }
}

/** A word for places whose names say nothing to anyone who didn't go there. */
export const SELLS: Record<string, string> = { rishabs: 'canteen', snowcube: 'ice cream', vishwas: 'snacks' }
