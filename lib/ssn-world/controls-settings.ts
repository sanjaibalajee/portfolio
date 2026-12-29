import { recall, remember } from './memory'

export type Handling = {
  /** How quickly looking round answers, as a multiple of normal. */
  look: number
  /** Dragging down looks up. */
  invert: boolean
  /** Stick on the right, buttons on the left. */
  left: boolean
  /** The stick stays where it is drawn instead of coming to the thumb. */
  fixed: boolean
  size: 'small' | 'normal' | 'large'
  buzz: boolean
  /** Mouse look: the pointer is taken and moving it turns you. Off until asked for, or no button can be reached. */
  grab: boolean
}

export const SIZES = { small: 0.88, normal: 1, large: 1.18 } as const
const NORMAL: Handling = { look: 1, invert: false, left: false, fixed: false, size: 'normal', buzz: true, grab: false }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

/** Whatever was stored, with anything missing or odd put back to normal. */
export function readHandling(stored: unknown, calm = false): Handling {
  const plain = { ...NORMAL, buzz: !calm }
  if (!isRecord(stored)) return plain
  const flag = (key: 'invert' | 'left' | 'fixed' | 'buzz' | 'grab') => (typeof stored[key] === 'boolean' ? stored[key] : plain[key])
  return {
    look: typeof stored.look === 'number' && stored.look >= 0.4 && stored.look <= 2 ? stored.look : 1,
    size: typeof stored.size === 'string' && Object.hasOwn(SIZES, stored.size) ? (stored.size as Handling['size']) : 'normal',
    invert: flag('invert'), left: flag('left'), fixed: flag('fixed'), buzz: flag('buzz'), grab: flag('grab'),
  }
}

let current: Handling | null = null
const listeners = new Set<() => void>()

export function handling() {
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  return (current ??= readHandling(recall<unknown>('handling', null, (value): value is unknown => value !== undefined), calm))
}
export const plainHandling = () => NORMAL
export function setHandling(change: Partial<Handling>) {
  current = { ...handling(), ...change }
  remember('handling', current)
  for (const listener of listeners) listener()
}
export function onHandling(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export const canBuzz = () => typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'
/** A short shake of the phone, or a pattern of them, in milliseconds. */
export function buzz(pattern: number | number[]) {
  // The browser refuses, loudly, until the page has been touched.
  if (canBuzz() && handling().buzz && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate(pattern)
}
