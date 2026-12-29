import * as THREE from 'three'
import { Rain } from './rain'
import { heavens, Sky, skylight, type Heavens, type Weather } from './sky'
import type { Air, Stage, System } from './stage'

/** `live` follows the real sky over Chennai. Anything else pins the values given and leaves the rest alone. */
export type AirSetting = 'live' | Partial<Pick<Air, 'hour' | 'rain' | 'cloud' | 'mist'>>

export type AirSystem = System & {
  set: (setting: AirSetting, instant?: boolean) => void
  /** What the HUD shows: the temperature is only known in live mode. */
  readonly report: { live: boolean; celsius: number | null; words: string }
}

/** What /api/ssn/weather sends. */
export type Reading = {
  live: boolean
  celsius: number | null
  /** Millimetres in the last quarter of an hour. */
  rain: number
  /** The WMO weather code. */
  code: number
  /** Per cent. */
  cloud: number
  /** Relative humidity, per cent. */
  humid: number
  /** Kilometres an hour, and the compass bearing it blows from. */
  wind: number
  from: number
}

const FIELDS = ['hour', 'rain', 'cloud', 'mist'] as const
type Field = (typeof FIELDS)[number]
const DAY = 86400000
const INDIA = 5.5 * 3600000
const EVERY = 10 * 60000
const clamp = THREE.MathUtils.clamp
const smooth = THREE.MathUtils.smoothstep

/** The calendar and clock in Chennai, whatever the visitor's own time zone. */
function chennai(ms: number) {
  const local = new Date(ms + INDIA)
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate())
  return {
    hour: (local.getTime() - midnight) / 3600000,
    day: Math.floor((midnight - Date.UTC(local.getUTCFullYear(), 0, 0)) / DAY),
    midnight: midnight - INDIA,
  }
}

function fromReading({ rain, code, cloud, wind, from, celsius, humid }: Reading) {
  const wet = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95
  const thunder = code >= 95
  const bearing = (from * Math.PI) / 180
  return {
    rain: Math.max(thunder ? 0.85 : 0, rain > 0 ? clamp(0.15 + Math.sqrt(rain / 4) * 0.8, 0.15, 1) : wet ? 0.15 : 0),
    cloud: clamp(cloud / 100, 0, 1),
    mist: code === 45 || code === 48 ? 0.7 : 0,
    wind: { x: -Math.sin(bearing), z: Math.cos(bearing), power: clamp(wind / 28, 0.05, 1.5) },
    celsius,
    haze: smooth(humid, 45, 95),
  }
}

function words(rain: number, cloud: number, mist: number, wind: number) {
  if (rain > 0.75) return 'pouring'
  if (rain > 0.4) return 'raining'
  if (rain > 0.08) return 'drizzling'
  if (mist > 0.55) return 'fog'
  if (mist > 0.2) return 'misty'
  if (cloud > 0.85) return 'overcast'
  if (wind > 0.9) return 'windy'
  if (cloud > 0.5) return 'cloudy'
  return cloud > 0.25 ? 'some cloud' : 'clear'
}

/** Time of day, weather, sky and what they do to the light. */
export function createAir(stage: Stage, focus: THREE.Vector3): AirSystem {
  const { air, bus, still } = stage
  const sky = new Sky(stage.scene, stage.renderer, stage.tier === 'low')
  const rain = new Rain(stage)
  const report: AirSystem['report'] = { live: true, celsius: null, words: 'clear' }

  const pinned: Record<Field, number | null> = { hour: null, rain: null, cloud: null, mist: null }
  let real = { rain: 0, cloud: 0.3, mist: 0, wind: { x: air.wind.x, z: air.wind.z, power: 0.3 }, celsius: null as number | null, haze: 0.5 }
  let known = false
  const now = { hour: chennai(stage.now()).hour, rain: 0, cloud: 0.3, mist: 0 }
  const wind = { x: real.wind.x, z: real.wind.z, power: real.wind.power }
  const above: Heavens = { sun: new THREE.Vector3(), moon: new THREE.Vector3(), phase: 0, turn: 0 }
  const weather: Weather = { cloud: 0, mist: 0, rain: 0, flash: 0, bow: 0, haze: 0.5, gloom: 0, bolt: new THREE.Vector3(1, 0, 0), wind: air.wind }

  let strikeAt = 0
  let again = -1
  let struck = -10
  let power = 0
  let soaked = 0
  let bow = 0
  let bowUntil = 0
  let settled = false
  let haze = real.haze

  /** Rain needs this much cloud to fall from. */
  const cover = (wet: number) => smooth(wet, 0, 0.1) * (0.66 + 0.34 * wet)

  const wanted = (field: Field) => {
    const pin = pinned[field]
    if (pin !== null) return pin
    return field === 'hour' ? chennai(stage.now()).hour : real[field]
  }

  const snap = () => {
    for (const field of FIELDS) now[field] = wanted(field)
    Object.assign(wind, real.wind)
    now.cloud = Math.max(now.cloud, cover(now.rain))
    air.wet = now.rain > 0.05 ? 1 : 0
    skylight.puddle.value = now.rain > 0.3 ? 1 : 0
    haze = real.haze
    soaked = bow = 0
    settled = true
  }

  const describe = () => {
    report.live = FIELDS.every(field => pinned[field] === null)
    report.celsius = FIELDS.some(field => field !== 'hour' && pinned[field] !== null) ? null : real.celsius
    report.words = words(wanted('rain'), Math.max(wanted('cloud'), wanted('rain') > 0.08 ? 0.9 : 0), wanted('mist'), real.wind.power)
  }

  const stop = new AbortController()
  const ask = async () => {
    if (document.hidden) return
    try {
      const response = await fetch('/api/ssn/weather', { signal: stop.signal, credentials: 'omit' })
      if (!response.ok) return
      const reading = (await response.json()) as Reading
      if (!reading.live) return
      real = fromReading(reading)
      // The first reading is simply how things are; later ones drift in.
      if (!known && stage.time < 4) snap()
      known = true
      describe()
    } catch {
      // No network, no weather: the calm default stands.
    }
  }
  const timer = window.setInterval(ask, EVERY)
  void ask()

  const strike = (time: number) => {
    const distance = 500 + Math.random() * 2700
    const angle = Math.random() * Math.PI * 2
    power = still ? 0.25 : 0.55 + Math.random() * 0.45
    struck = time
    again = !still && Math.random() < 0.5 ? time + 0.22 + Math.random() * 0.2 : -1
    weather.bolt.set(Math.cos(angle), 0, Math.sin(angle))
    bus.emit('thunder', { delay: distance / 343, power: power * (1.1 - distance / 4000) })
    strikeAt = time + THREE.MathUtils.lerp(15, 5, smooth(now.rain, 0.7, 1)) * (0.6 + Math.random())
  }

  const lightning = (time: number) => {
    if (now.rain > 0.7) {
      if (!strikeAt) strikeAt = time + 2 + Math.random() * 6
      if (time >= strikeAt) strike(time)
    } else strikeAt = 0
    if (again > 0 && time >= again) {
      struck = time
      power *= 0.7
      again = -1
    }
    const since = time - struck
    return since < 0 ? 0 : power * Math.min(1, since / 0.02) * Math.exp(-since / (still ? 0.5 : 0.13))
  }

  /** After a proper shower, with the sun low enough and showing, there is sometimes a rainbow. */
  const rainbow = (time: number, delta: number) => {
    if (now.rain > 0.3) soaked = Math.min(1, soaked + delta / 8)
    else if (soaked > 0.5 && now.rain < 0.08) {
      if (sky.sunHeight > 3 && sky.sunHeight < 40 && Math.random() < 0.6) bowUntil = time + 80
      soaked = 0
    }
    const show = time < bowUntil && now.rain < 0.3 ? smooth(sky.shine, 0.1, 0.5) * smooth(sky.sunHeight, 1, 6) : 0
    bow += (show - bow) * Math.min(1, delta / 4)
    return bow
  }

  const system: AirSystem = {
    report,
    set(setting, instant = false) {
      for (const field of FIELDS) {
        if (setting === 'live') pinned[field] = null
        else if (setting[field] !== undefined) pinned[field] = field === 'hour' ? ((setting.hour! % 24) + 24) % 24 : clamp(setting[field]!, 0, 1)
      }
      if (instant) snap()
      describe()
    },
    update(delta) {
      const time = stage.time
      if (!settled) snap()
      const ease = 1 - Math.exp(-delta * 1.3)
      for (const field of FIELDS) {
        // Cloud gathers before the rain it carries and hangs about after it.
        const target = field === 'cloud' ? Math.max(wanted('cloud'), cover(Math.max(wanted('rain'), now.rain))) : wanted(field)
        // The clock takes the short way round, through midnight if need be.
        const gap = field === 'hour' ? ((target - now.hour + 36) % 24) - 12 : target - now[field]
        const pace = field === 'rain' && gap > 0 ? ease * 0.45 * smooth(now.cloud, cover(target) - 0.3, cover(target) - 0.04) : field === 'cloud' ? ease * 0.7 : ease
        const next = Math.abs(gap) < 0.0015 || (field === 'hour' && still) ? now[field] + gap : now[field] + gap * pace
        now[field] = field === 'hour' ? (next + 24) % 24 : next
      }

      // A storm brings its own wind, and gusts come and go.
      const coming = Math.max(now.rain, wanted('rain') * smooth(now.cloud, 0.5, 0.9))
      const blow = Math.max(real.wind.power, pinned.rain === null ? 0 : 0.25 + coming * 0.85)
      const gust = still ? 1 : 0.85 + 0.3 * Math.sin(time * 0.37) + 0.14 * Math.sin(time * 1.31 + 1)
      const veer = still ? 0 : 0.25 * Math.sin(time * 0.11)
      wind.x += (real.wind.x - wind.x) * ease
      wind.z += (real.wind.z - wind.z) * ease
      wind.power += (blow - wind.power) * ease
      const length = Math.hypot(wind.x, wind.z) || 1
      air.wind.x = (wind.x * Math.cos(veer) - wind.z * Math.sin(veer)) / length
      air.wind.z = (wind.x * Math.sin(veer) + wind.z * Math.cos(veer)) / length
      air.wind.power = wind.power * gust

      const { day, midnight } = chennai(stage.now())
      heavens(above, day, now.hour, (midnight + now.hour * 3600000) / DAY)
      air.hour = now.hour
      air.rain = now.rain
      air.mist = now.mist
      air.cloud = now.cloud
      air.flash = lightning(time)
      const drying = (0.003 + 0.006 * (1 - sky.night) * sky.shine) * (1 + 0.5 * air.wind.power)
      air.wet = clamp(air.wet + (now.rain > 0.03 ? now.rain * 0.09 + 0.01 : -drying) * delta, 0, 1)

      // Puddles need a proper soaking and take most of ten minutes to drain.
      skylight.puddle.value = clamp(skylight.puddle.value + (now.rain > 0.25 ? now.rain * 0.035 : -0.002) * delta, 0, 1)
      // The air is stickiest around dawn.
      haze += (clamp(real.haze + 0.25 * smooth(now.hour, 3, 6) * (1 - smooth(now.hour, 7, 10)), 0, 1) - haze) * ease
      weather.haze = haze
      weather.gloom = coming
      weather.cloud = air.cloud
      weather.mist = air.mist
      weather.rain = air.rain
      weather.flash = air.flash
      weather.bow = rainbow(time, delta)
      sky.update(above, now.hour < 12, weather, still ? 0 : time, still ? 0 : delta, stage.camera, focus)
      air.night = Math.max(sky.night, 0.45 * smooth(now.rain, 0.5, 1))
      air.light.copy(sky.direction)
      rain.update(delta, sky.fog.color, THREE.MathUtils.lerp(1, 0.5, sky.night) + air.flash * 0.5)
    },
    dispose() {
      window.clearInterval(timer)
      stop.abort()
      sky.dispose()
    },
  }
  describe()
  return system
}
