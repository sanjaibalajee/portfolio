import { recall, remember } from './memory'

/** Whether to say so when something is about to start. On, until the visitor would rather find out for themselves. */
const KEY = 'tell-me'
let wanted: boolean | null = null
const listeners = new Set<() => void>()

export const wantsTelling = () => (wanted ??= recall(KEY, true, (value): value is boolean => typeof value === 'boolean'))
export function setTelling(on: boolean) {
  wanted = on
  remember(KEY, on)
  listeners.forEach(listener => listener())
}
export function onTelling(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** The board by the tower opens the games panel. Whoever draws it can ask here whether the calendar was what was wanted, just now. */
let wantedAt = -Infinity
export const wantCalendar = () => void (wantedAt = performance.now())
export const wantsCalendar = () => performance.now() - wantedAt < 1500
