import type { Campus } from './types'

/** What the ground is made of, as read off the aerial photo by scripts/ssn/build-land.mjs. */
export const SOILS = ['grass', 'dry', 'bare', 'sand', 'paved', 'scrub', 'water'] as const
export type Soil = (typeof SOILS)[number]

/** The tree crowns, as columns of numbers rather than thousands of objects. */
export type Crowns = {
  count: number
  x: Float32Array
  z: Float32Array
  /** How far the leaves reach from the trunk, in metres. */
  radius: Float32Array
  /** Two bits of lightness against the other trees (0 dark to 3 light), then 4 for yellow-green and 8 for a flowering shrub. */
  tone: Uint8Array
}
export type Crown = { x: number; z: number; radius: number; light: number; yellow: boolean; flowering: boolean }

export type Land = {
  x: number
  z: number
  cell: number
  columns: number
  rows: number
  /** One index into SOILS for each cell, row by row from the north-west corner. */
  soil: Uint8Array
  crowns: Crowns
}

type Packed = { x: number; z: number; cell: number; columns: number; rows: number; tile: number; ground: string; trees: string }

function bytes(text: string) {
  const raw = atob(text)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

/** Unpacks land.json. Throws on anything that isn't the shape the script writes. */
export function readLand(packed: Packed): Land {
  const { x, z, cell, columns, rows, tile } = packed
  if (![x, z, cell, columns, rows, tile].every(Number.isFinite) || columns * rows > 4e6) throw new Error('land: bad header')
  const soil = new Uint8Array(columns * rows)
  let at = 0
  for (const run of bytes(packed.ground)) {
    const length = (run & 31) + 1
    soil.fill(Math.min(run >> 5, SOILS.length - 1), at, at + length)
    at += length
  }
  if (at !== soil.length) throw new Error('land: ground does not fill the grid')
  const trees = bytes(packed.trees)
  const across = Math.ceil((columns * cell) / tile)
  const room = trees.length >> 1
  const crowns: Crowns = { count: 0, x: new Float32Array(room), z: new Float32Array(room), radius: new Float32Array(room), tone: new Uint8Array(room) }
  let index = 0
  for (let k = 0; index < trees.length; k++) {
    const count = trees[index++]
    for (let i = 0; i < count && index + 1 < trees.length; i++, index += 2) {
      const [place, rest] = [trees[index], trees[index + 1]]
      const n = crowns.count++
      crowns.x[n] = x + (k % across) * tile + (place & 15) + 0.5
      crowns.z[n] = z + Math.floor(k / across) * tile + (place >> 4) + 0.5
      crowns.radius[n] = 1.5 + (rest & 7)
      crowns.tone[n] = (rest >> 3) & 15
    }
  }
  return { x, z, cell, columns, rows, soil, crowns }
}

export const crownAt = ({ x, z, radius, tone }: Crowns, i: number): Crown =>
  ({ x: x[i], z: z[i], radius: radius[i], light: tone[i] & 3, yellow: (tone[i] & 4) > 0, flowering: (tone[i] & 8) > 0 })

/** Fetches the land. Gives null, never an error, when it is missing or broken: the world then plants itself by guesswork. */
export async function loadLand(url = '/ssn/land.json'): Promise<Land | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000) })
    if (!response.ok) return null
    return readLand(await response.json() as Packed)
  } catch {
    return null
  }
}

type WithLand = Campus & { land?: Land | null }

/** Hangs the land on the campus so the ground and the trees can find it. Call before the world is built. */
export function attachLand(campus: Campus, land: Land | null) {
  (campus as WithLand).land = land
  return campus
}

export const landOf = (campus: Campus) => (campus as WithLand).land ?? null

export function soilAt(land: Land, x: number, z: number): Soil {
  const column = Math.floor((x - land.x) / land.cell)
  const row = Math.floor((z - land.z) / land.cell)
  if (column < 0 || row < 0 || column >= land.columns || row >= land.rows) return 'scrub'
  return SOILS[land.soil[row * land.columns + column]]
}
