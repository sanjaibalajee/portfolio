import { fullWay, isUpright, onTurn } from './full'

/**
 * An iPhone never gives a page the whole screen, but Safari puts its bars away when a finger scrolls the page, and on its side that is
 * all of them. So the page is made very tall behind the campus, and let scroll only while somebody is asked to swipe.
 * Seen to bring the bars back: scrolling to the top, taking the tall part away, and running out of page to scroll.
 */
export type Swipe = { /** Ask for a swipe. */ open: boolean; /** The bars are there, and somebody has said they can stay. */ bars: boolean }
const NOTHING: Swipe = { open: false, bars: false }

/** The bars slide, and a phone being turned goes through every size on the way. */
const SETTLE = 220
const TYPING = 'input, textarea, select, [contenteditable]'

let now = NOTHING
let want = true
/** "Leave them", which holds until they ask, or walk in again. */
let left = false
let sideways = false
/** A finger is down. The bars follow it, and only stay where they are once it lifts. */
let touching = false
let timer: ReturnType<typeof setTimeout> | undefined
/** The height and the place it was scrolled to when the asking began. */
let from = { height: 0, scrolled: 0 }
/** What a swipe got to here, in a browser that keeps a strip for itself. */
let best = Infinity
const listeners = new Set<() => void>()

export const swipeNow = () => now
export const nothingToSwipe = () => NOTHING
export function onSwipe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

function tell(next: Swipe) {
  if (next.open === now.open && next.bars === now.bars) return
  now = next
  document.documentElement.toggleAttribute('data-swiping', now.open)
  listeners.forEach(listener => listener())
}
const later = () => {
  clearTimeout(timer)
  timer = setTimeout(look, SETTLE)
}
const begin = () => {
  // Earlier swipes have used some of the page up. Not quite to the top, which would bring the bars out.
  if (window.scrollY > window.innerHeight * 2) window.scrollTo(0, 100)
  from = { height: window.innerHeight, scrolled: window.scrollY }
}

function look() {
  if (isUpright()) {
    sideways = false
    return tell(NOTHING)
  }
  // The keyboard takes height too, and gives it back.
  if (document.activeElement?.matches(TYPING)) return
  if (touching) return later()
  const height = window.innerHeight
  if (!sideways) {
    sideways = true
    want = !left
    begin()
  }
  if (want && Math.abs(window.scrollY - from.scrolled) > 10 && height >= from.height + 20) best = height
  const bars = height < Math.min(screen.width, screen.height, best) - 10
  // Bars that come back in the middle of a game get a button, not a screen in the way.
  if (!bars) want = false
  // An open panel would lie over the asking, and keep the swipe from the page. It is asked after that.
  const busy = want && !!document.querySelector('dialog[open]')
  if (busy) later()
  tell({ open: want && !busy, bars: bars && !want })
}

export function askSwipe() {
  want = true
  begin()
  look()
}
export function leaveBars() {
  left = true
  want = false
  look()
}

/** Only does anything on an iPhone in a browser. Returns how to put the page back. */
export function watchSwipe() {
  if (fullWay() !== 'swipe') return () => {}
  const tall = document.createElement('div')
  tall.setAttribute('aria-hidden', 'true')
  tall.style.height = '500lvh'
  document.body.append(tall)
  ;[want, left, sideways, best] = [true, false, false, Infinity]
  touching = false
  const onTouch = ({ touches }: TouchEvent) => {
    touching = touches.length > 0
  }
  const touch = ['touchstart', 'touchend', 'touchcancel'] as const
  touch.forEach(type => window.addEventListener(type, onTouch, { passive: true, capture: true }))
  const off = onTurn(later)
  window.addEventListener('scroll', later, { passive: true })
  document.addEventListener('focusout', later)
  later()
  return () => {
    clearTimeout(timer)
    off()
    touch.forEach(type => window.removeEventListener(type, onTouch, { capture: true }))
    window.removeEventListener('scroll', later)
    document.removeEventListener('focusout', later)
    tall.remove()
    tell(NOTHING)
  }
}
