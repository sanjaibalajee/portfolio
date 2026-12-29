import * as THREE from 'three'
import type { Air } from './stage'

const smooth = THREE.MathUtils.smoothstep
const clamp = THREE.MathUtils.clamp

/** How the finished picture should be developed right now. The numbers are small on purpose: a grade, not a filter. */
export type Look = {
  /** White balance, on the light itself before the film curve. */
  balance: THREE.Vector3
  /** What is left of the light in the deepest contact shade: never black, a little of the sky's colour. */
  shadeTint: THREE.Vector3
  /** A tint added to the shadows, and one they are multiplied by. */
  lift: THREE.Vector3
  toe: THREE.Vector3
  saturation: number
  contrast: number
  vignette: number
  /** How strongly contact shade is laid in, 0 to 1. */
  shade: number
  /** Glow: how bright a thing must be before it spills, how gently that sets in, and how much is added back. */
  threshold: number
  knee: number
  glow: number
  shafts: number
  /** How much bite fine detail is given back at the end. */
  bite: number
}

export function createLook(): Look {
  return {
    balance: new THREE.Vector3(1, 1, 1), shadeTint: new THREE.Vector3(0.3, 0.33, 0.4), lift: new THREE.Vector3(), toe: new THREE.Vector3(1, 1, 1),
    saturation: 1, contrast: 0, vignette: 0.1, shade: 0.8, threshold: 1.5, knee: 0.5, glow: 0.06, shafts: 0, bite: 0.3,
  }
}

/** Reads the hour and the weather and sets the look to suit: warm and long-shadowed late in the day, cool and quiet at night, flat and soft in rain. */
export function develop(look: Look, air: Air) {
  const night = clamp(air.night, 0, 1)
  const day = 1 - night
  // The sun's height as a sine; `low` is the hour before sunset and after sunrise.
  const low = day * (1 - smooth(air.light.y, 0.14, 0.52))
  const grey = Math.max(smooth(air.cloud, 0.6, 0.95), smooth(air.rain, 0.1, 0.6))
  const murk = clamp(air.mist + air.rain * 0.5, 0, 1)
  const clear = 1 - grey

  // Lamplight at night keeps its warmth: the cool of the night goes into the shadows alone, below.
  look.balance.set(1 + 0.045 * low * clear - 0.015 * grey, 1, 1 - 0.06 * low * clear + 0.015 * grey)
  look.shadeTint.set(0.27 + 0.05 * night, 0.3 + 0.03 * night, 0.38 + 0.02 * low)
  look.lift.set(0.002 * grey, 0.003 * grey + 0.001 * night + 0.002 * low, 0.004 * grey + 0.005 * night + 0.006 * low)
  look.toe.set(1 - 0.05 * low * clear, 1 - 0.01 * low, 1 + 0.05 * low * clear + 0.03 * day)
  look.saturation = 1 + 0.05 * low * clear - 0.06 * grey
  look.contrast = 0.1 + 0.06 * low * clear - 0.05 * grey - 0.04 * murk + 0.02 * night
  look.vignette = 0.1 + 0.03 * night + 0.02 * grey
  // Under cloud all the light is skylight, so contact shade shows most; in hard sun it hides in the sunlit parts by itself.
  look.shade = 0.8 + 0.2 * grey - 0.25 * night
  // By day only the sun, its glints and wet roads are bright enough to spill. At night the eye opens up and every lamp does.
  look.threshold = THREE.MathUtils.lerp(1.55, 0.62, night) - 0.2 * murk
  look.knee = THREE.MathUtils.lerp(0.5, 0.35, night)
  look.glow = 0.055 + 0.03 * low + 0.07 * night + 0.07 * murk + 0.03 * clamp(air.wet, 0, 1) * day
  look.shafts = 0.6 * low * clear * (1 - murk) * smooth(air.light.y, 0.02, 0.1)
  look.bite = 0.32 - 0.14 * night - 0.1 * murk
}
