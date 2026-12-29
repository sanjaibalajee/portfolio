import type { Reading } from '@/lib/ssn-world/air'

// Built ahead and refreshed in the background every ten minutes, so the edge answers every visitor
// from its cache and open-meteo hears from us six times an hour however busy the page gets.
export const dynamic = 'force-static'
export const revalidate = 600

const SOURCE = 'https://api.open-meteo.com/v1/forecast?latitude=12.75&longitude=80.2&timezone=Asia%2FKolkata' +
  '&current=temperature_2m,relative_humidity_2m,is_day,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m'
const CALM: Reading = { live: false, celsius: null, rain: 0, code: 1, cloud: 30, humid: 70, wind: 8, from: 110 }
const KEEP = 2 * 3600000

let last: { at: number; reading: Reading } | null = null

async function read(): Promise<Reading> {
  const response = await fetch(SOURCE, { signal: AbortSignal.timeout(2500), headers: { accept: 'application/json' } })
  if (!response.ok) throw new Error(`open-meteo answered ${response.status}`)
  const { current } = (await response.json()) as { current?: Record<string, unknown> }
  const number = (key: string) => {
    const value = current?.[key]
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`open-meteo sent no ${key}`)
    return value
  }
  return {
    live: true,
    celsius: Math.round(number('temperature_2m')),
    rain: number('precipitation'),
    code: number('weather_code'),
    cloud: number('cloud_cover'),
    humid: number('relative_humidity_2m'),
    wind: number('wind_speed_10m'),
    from: number('wind_direction_10m'),
  }
}

export async function GET() {
  try {
    last = { at: Date.now(), reading: await read() }
  } catch {
    // Too slow or down: keep the last good reading for a while, then fall back to a calm day.
    if (!last || Date.now() - last.at > KEEP) last = null
  }
  return Response.json(last?.reading ?? CALM)
}
