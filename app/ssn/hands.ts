import { codeOf, KEYS, letterOf, meaningOf, padNameOf, rowOf, type KeyId, type Layer } from '@/lib/ssn-world/controls-keys'

/** What the player is holding: a keyboard, the screen itself, or a gamepad. It can change from one second to the next. */
export type Hands = 'keys' | 'touch' | 'pad'

const listeners = new Set<() => void>()
const letters = new Map<string, string>()
let hands: Hands = 'keys'
let pad = ''
let layers: readonly Layer[] = ['campus']

const tell = () => listeners.forEach(listener => listener())
export const onHands = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
export const handsNow = () => hands
export const layersNow = () => layers

function take(next: Hands) {
  if (next === hands) return
  hands = next
  document.documentElement.dataset.hands = next
  tell()
}

/** A button on this gamepad was pressed. */
export function takePad(name: string) {
  if (pad !== name) {
    pad = name
    if (hands === 'pad') tell()
  }
  take('pad')
}

/** Says which keys mean something just now, so that only those are drawn. */
export function setLayers(next: readonly Layer[]) {
  if (next.length === layers.length && next.every((layer, i) => layer === layers[i])) return
  layers = next
  tell()
}

/** What to print beside a button for this action: a letter, a gamepad button, or nothing for fingers. */
export function capOf(id: KeyId) {
  if (hands === 'touch') return ''
  if (hands === 'pad') {
    const { pad: button } = rowOf(id)
    return button === undefined || !codeOf(id, layers) ? '' : padNameOf(button, pad)
  }
  const code = codeOf(id, layers)
  return code ? letterOf(code, letters) : ''
}
/** The letter on the key, whatever else is going on: for lists of keys. */
export const printOf = (id: KeyId, which = 0) => letterOf(rowOf(id).codes[which], letters)

type Layout = { getLayoutMap?: () => Promise<ReadonlyMap<string, string>> }
const CODES = new Set<string>(KEYS.flatMap(({ codes }) => [...codes]))
const TYPING = 'input, textarea, select, [contenteditable]'

/** Starts noticing what the player uses. Returns how to stop. */
export function watchHands() {
  const { dataset } = document.documentElement
  // Some phones, and every pretend one, claim to have a mouse. Their size gives them away.
  const phone = navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 600
  hands = phone || matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys'
  dataset.hands = hands
  tell()
  /** On a phone only a real key brings the letters out, whatever its taps pretend to be. */
  const mouse = !phone && matchMedia('(any-pointer: fine)').matches
  const stop = new AbortController()
  const { signal } = stop
  const listen = { signal, capture: true, passive: true }

  ;(navigator as Navigator & { keyboard?: Layout }).keyboard?.getLayoutMap?.().then(map => {
    if (signal.aborted) return
    map.forEach((letter, code) => letters.set(code, letter))
    tell()
  }, () => {})

  window.addEventListener('keydown', event => {
    // A phone's back button says it is Escape, and nobody plays by that key alone.
    if (hands === 'touch' && event.key === 'Escape') return
    // A gamepad presses keys too, and a phone's own keyboard has no codes to speak of.
    if (!event.isTrusted || (event.target instanceof Element && event.target.closest(TYPING))) return
    if (!CODES.has(event.code) && event.code !== 'Tab') return
    // Browsers that won't say what is printed on the keys give it away one at a time.
    if (/^Key[A-Z]$/.test(event.code) && /^\p{L}$/u.test(event.key) && letters.get(event.code) !== event.key.toLowerCase()) {
      letters.set(event.code, event.key.toLowerCase())
      tell()
    }
    take('keys')
  }, listen)
  window.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse') return void (mouse && take('keys'))
    // Swapping the buttons now would whisk away the one being pressed.
    if (event.target instanceof Element && event.target.closest('button, a, label')) setTimeout(() => signal.aborted || take('touch'), 350)
    else take('touch')
  }, listen)
  window.addEventListener('pointermove', event => {
    if (mouse && event.pointerType === 'mouse' && Math.abs(event.movementX) + Math.abs(event.movementY) > 3) take('keys')
  }, listen)
  return () => {
    stop.abort()
    delete dataset.hands
  }
}

/** The id for a key press, given what is going on. */
export const meaningNow = (event: KeyboardEvent) => meaningOf(event, layers)
