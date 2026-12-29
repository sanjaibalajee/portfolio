import { recall, remember } from './memory'

/** The three volumes a visitor can set, each 0 to 1. `around` is nature, traffic and crowds; `effects` is whatever you do yourself. */
export const VOLUMES = ['music', 'around', 'effects'] as const
export type Volume = (typeof VOLUMES)[number]
export type Levels = Record<Volume, number>

/** What a first visit gets: quiet, with room to turn it up. */
export const CALM: Levels = { music: 0.6, around: 0.6, effects: 0.7 }

/** Whatever was stored, with anything missing or odd put back to calm. */
export function readLevels(stored: unknown): Levels {
  const from = typeof stored === 'object' && stored !== null ? stored as Record<string, unknown> : {}
  const read = (kind: Volume) => {
    const value = from[kind]
    return typeof value === 'number' && value >= 0 && value <= 1 ? value : CALM[kind]
  }
  return { music: read('music'), around: read('around'), effects: read('effects') }
}

/** Whether the visitor wants sound. The sound starts some moments after the world does, and looks here for what it missed. */
export const wish = { on: false }

let current: Levels | null = null

export const levels = () => (current ??= readLevels(recall<unknown>('levels', null, (value): value is unknown => value !== undefined)))
export function setLevel(kind: Volume, value: number) {
  current = readLevels({ ...levels(), [kind]: value })
  remember('levels', current)
}
let steps: boolean | null = null
/** Whether you hear your own feet. */
export const footsteps = () => (steps ??= recall('footsteps', true, (value): value is boolean => typeof value === 'boolean'))
export function setFootsteps(on: boolean) {
  steps = on
  remember('footsteps', on)
}
/** What to multiply the sound by. Ears hear steps in loudness, not in size, so the middle of a slider is about a quarter. */
export const gainOf = (kind: Volume) => levels()[kind] ** 2
