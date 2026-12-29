import { NAMES } from '../ssn-live/protocol'
import { isNumber, recall, remember } from './memory'

/** Your made-up name, which is a number, and whatever you typed instead of it. The live client reads both from here. */
/** For a browser that keeps nothing: it still lasts until the page is closed. */
export const spare = { name: null as number | null, called: '' }

const isName = (value: unknown): value is number => isNumber(value) && Number.isInteger(value) && value >= 0 && value < NAMES

export function savedName(random = Math.random) {
  const name = recall<number | null>('name', null, (value): value is number | null => isName(value))
  if (name !== null) return name
  if (spare.name !== null) return spare.name
  const made = Math.min(NAMES - 1, Math.floor(random() * NAMES))
  saveName(made)
  return made
}
export function saveName(name: number) {
  const next = isName(name) ? name : 0
  remember('name', next)
  spare.name = recall<unknown>('name', null, (value): value is unknown => true) === next ? null : next
}

/** As it was typed, or ''. Storage is anyone's to write in, so whoever uses it puts it through `readCalled` first. */
export const savedCalled = () => recall('called', spare.called, (value): value is string => typeof value === 'string')
export function saveCalled(called: string) {
  const next = called.slice(0, 200)
  remember('called', next)
  spare.called = recall<unknown>('called', null, (value): value is unknown => true) === next ? '' : next
}
