import { recall, remember } from '@/lib/ssn-world/memory'

/**
 * How this browser can be got out of the way. `ask`: the page asks for the whole screen and gets it. `swipe`: an iPhone, where no page
 * may ask, but the bars tuck themselves away when a finger scrolls. `null`: there is nothing to do, or nothing that can be done.
 */
export type FullWay = 'ask' | 'swipe' | null

const isTrue = (value: unknown): value is boolean => typeof value === 'boolean'
/** Whether the campus takes the whole screen as they walk in, on a phone. */
export const savedFull = () => recall('full', true, isTrue)
export const saveFull = (on: boolean) => remember('full', on)

/** Opened from its own icon on the home screen, with no browser round it. */
const isApp = () => (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches

export function fullWay(): FullWay {
  if (typeof document === 'undefined') return null
  // Full screen already, and not by our asking: only whoever opened it that way can undo it.
  if (isFull() && !document.fullscreenElement) return null
  if (document.fullscreenEnabled) return 'ask'
  return /iPhone|iPod/.test(navigator.userAgent) && !isApp() ? 'swipe' : null
}

/** An app that was opened full screen says so in the second way only. */
export const isFull = () => typeof document !== 'undefined' && (!!document.fullscreenElement || matchMedia('(display-mode: fullscreen)').matches)
export function onFull(listener: () => void) {
  const match = matchMedia('(display-mode: fullscreen)')
  document.addEventListener('fullscreenchange', listener)
  match.addEventListener('change', listener)
  return () => {
    document.removeEventListener('fullscreenchange', listener)
    match.removeEventListener('change', listener)
  }
}

/** A phone, however it is held. A tablet, or a folding one that is open, has room either way up. */
export const isPhone = () => navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 600
/** A phone held upright, where the campus isn't played. The page's own shape won't do: a keyboard changes that. */
export function isUpright() {
  if (typeof document === 'undefined' || !isPhone()) return false
  const type = (screen.orientation as ScreenOrientation | undefined)?.type
  return type ? type.startsWith('portrait') : matchMedia('(orientation: portrait)').matches
}
export function onTurn(listener: () => void) {
  const turned = screen.orientation as ScreenOrientation | undefined
  const match = matchMedia('(orientation: portrait)')
  turned?.addEventListener('change', listener)
  match.addEventListener('change', listener)
  window.addEventListener('resize', listener)
  return () => {
    turned?.removeEventListener('change', listener)
    match.removeEventListener('change', listener)
    window.removeEventListener('resize', listener)
  }
}
/** Android turns the picture by itself while the page has the whole screen. Nothing else does, and says so. */
async function turn() {
  if (!isPhone()) return
  await (screen.orientation as ScreenOrientation & { lock?: (to: string) => Promise<void> } | undefined)?.lock?.('landscape').catch(() => {})
}

/** Going full screen puts the page above whatever was open over it, out of sight but still holding every key and tap. This puts those back on top, as they were. */
function raise() {
  const here = document.activeElement
  for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog:modal')) {
    const scrolled = [...dialog.querySelectorAll('*')].filter(each => each.scrollTop > 0).map(each => [each, each.scrollTop] as const)
    // Nobody closed it, so nobody should hear that it was.
    dialog.addEventListener('close', event => event.stopImmediatePropagation(), { once: true, capture: true })
    dialog.close()
    dialog.showModal()
    for (const [each, top] of scrolled) each.scrollTop = top
  }
  if (here instanceof HTMLElement) here.focus({ preventScroll: true })
}

/** Whether walking in takes the whole screen: on a phone, which has no height to spare, unless it was turned off. */
export const fullOnEntry = () => isPhone() && fullWay() === 'ask' && savedFull()

/** How often it has been called off. The browser takes a moment to answer, and they may have left by then. */
let calledOff = 0
/** Only works from a tap. On a phone it is turned on its side too. The whole document goes, and not the campus alone, or the panels that open over it would be left behind. */
export async function goFull() {
  const asked = calledOff
  try {
    if (!isFull()) {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' })
      if (asked !== calledOff) {
        await leaveFull()
        return false
      }
      raise()
    }
    await turn()
    return true
  } catch (error) {
    console.warn(error)
    return false
  }
}
export async function leaveFull() {
  calledOff++
  if (document.fullscreenElement) await document.exitFullscreen().catch(() => {})
}
