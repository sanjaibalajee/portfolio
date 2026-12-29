import type { Tier, View } from '@/lib/ssn-world/stage'
import type { World } from '@/lib/ssn-world'
import { recall, remember } from '@/lib/ssn-world/memory'

export const QUALITIES = ['auto', 'low', 'high'] as const
export type Quality = (typeof QUALITIES)[number]
export const QUALITY_NAMES: Record<Quality, string> = { auto: 'auto', low: 'light', high: 'full' }
export const QUALITY_NOTES: Record<Quality, string> = { auto: 'picks for this device', low: 'for phones and old laptops', high: 'everything on' }

/** What players call them. */
export const VIEW_NAMES: Record<View, string> = { first: 'fpp', third: 'tpp', selfie: 'selfie', above: 'above' }
export const VIEW_NOTES: Record<View, string> = { first: 'through your eyes', third: 'from behind', selfie: 'facing you', above: 'like a map' }

export const HOURS = { morning: 7.4, noon: 12.5, dusk: 18.1, night: 21.5 } as const
export const SKIES = ['live', 'morning', 'noon', 'dusk', 'night'] as const
export type Sky = { when: (typeof SKIES)[number]; rain: boolean }

const isQuality = (value: unknown): value is Quality => QUALITIES.some(quality => quality === value)
export const savedQuality = () => recall('quality', 'auto', isQuality)
export const saveQuality = (quality: Quality) => remember('quality', quality)

/** The graphics chip's name, or null when WebGL 2 won't start at all. Slow phones freeze for near half a second over it, so ask only if the answer matters. */
export function probeGraphics() {
  try {
    const context = document.createElement('canvas').getContext('webgl2')
    if (!context) return null
    const detail = context.getExtension('WEBGL_debug_renderer_info')
    const name = String(context.getParameter(detail ? detail.UNMASKED_RENDERER_WEBGL : context.RENDERER))
    context.getExtension('WEBGL_lose_context')?.loseContext()
    return name.toLowerCase()
  } catch {
    return null
  }
}

type Hints = { deviceMemory?: number; connection?: { saveData?: boolean } }
const hints = () => navigator as Navigator & Hints
export const savesData = () => !!hints().connection?.saveData

const TIERS: readonly Tier[] = ['low', 'mid', 'high']
const isTier = (value: unknown): value is Tier => TIERS.some(tier => tier === value)
const lower = (tier: Tier): Tier => TIERS[Math.max(0, TIERS.indexOf(tier) - 1)]

/** What an earlier visit showed this device can manage. */
const ceiling = () => recall<Tier>('tier', 'high', isTier)
/** Next time, start with less than `tier`. */
export const tooMuch = (tier: Tier) => remember('tier', lower(tier))

/** A device that starts light whatever its graphics chip is. */
const isModest = () => {
  const { deviceMemory = 8, hardwareConcurrency = 8 } = hints()
  return matchMedia('(pointer: coarse)').matches || deviceMemory <= 4 || hardwareConcurrency <= 4 || savesData()
}
/** A first guess from what the browser will say. Sharpness still adapts while it runs. */
function guessTier(chip: string): Tier {
  if (/swiftshader|llvmpipe|software|basic render|mali|adreno|powervr/.test(chip)) return 'low'
  if (!/intel|iris|uhd|vega|radeon\(tm\) graphics/.test(chip)) return 'high'
  // The same built-in graphics that manage a laptop screen struggle to fill a 4K one.
  return screen.width * screen.height * devicePixelRatio ** 2 > 6e6 ? 'low' : 'mid'
}
/** What to build for, or null if there turns out to be no WebGL. `chipOf` is only asked when nothing else settles it. */
export function pickTier(quality: Quality, chipOf: () => string | null): Tier | null {
  if (quality !== 'auto') return quality
  const most = ceiling()
  if (most === 'low' || isModest()) return 'low'
  const chip = chipOf()
  if (chip === null) return null
  const guess = guessTier(chip)
  return TIERS.indexOf(guess) < TIERS.indexOf(most) ? guess : most
}

/**
 * A browser that runs out of memory takes the page down without a word. So a note is left before
 * building and removed after; finding one on arrival means the last attempt never finished.
 */
export const attempt = {
  begin: (tier: Tier) => remember('building', tier),
  end: () => remember('building', null),
  /** The tier that took the page down last time, if one did. */
  fell: () => recall<Tier | null>('building', null, isTier),
}

export const savedCalm = () => recall('calm', savesData(), (value): value is boolean => typeof value === 'boolean')
export const saveCalm = (calm: boolean) => remember('calm', calm)

/** Whether sound was on when they last left it. Browsers want a tap first, so it only comes back on the way in. */
export const savedSound = () => recall('sound', false, (value): value is boolean => typeof value === 'boolean')
export const saveSound = (on: boolean) => remember('sound', on)

export function applySky(world: World, { when, rain }: Sky, instant = false) {
  if (when === 'live') world.weather.set('live', instant)
  else world.weather.set({ hour: HOURS[when], rain: 0, cloud: 0.35, mist: when === 'morning' ? 0.35 : 0 }, instant)
  if (rain) world.weather.set({ rain: 0.85, cloud: 0.95 }, instant)
}

/** `local` means the live server beside this site, on the machine it was opened from. */
export function liveAddress(endpoint: string, campus: string) {
  if (!endpoint) return ''
  const secure = location.protocol === 'https:'
  const base = endpoint === 'local' ? `${secure ? 'wss' : 'ws'}://${location.hostname}:3422` : endpoint
  return campus ? `${base}${base.includes('?') ? '&' : '?'}campus=${encodeURIComponent(campus)}` : base
}
