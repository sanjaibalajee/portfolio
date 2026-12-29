import type { Campus, Point } from './types'

/**
 * The map as it is sent: every outline as steps from the corner before, in tenths of a metre, all in one long list,
 * and an outline that comes twice (most walls are in both lists of buildings) only once. It unpacks to exactly the same
 * map at a bit over half the download.
 */
export type PackedCampus = { map: unknown; steps: number[] }

const LINES = new Set(['outer', 'ring', 'line', 'boundary'])
const LISTS = new Set(['holes', 'solar', 'skylights'])

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const walk = (value: unknown, swap: (line: unknown) => unknown): unknown => {
  if (Array.isArray(value)) return value.map(each => walk(each, swap))
  if (!isRecord(value)) return value
  return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, LINES.has(key) ? swap(each) : LISTS.has(key) && Array.isArray(each) ? each.map(swap) : walk(each, swap)]))
}

export function packCampus(campus: Campus): PackedCampus {
  const steps: number[] = []
  const seen = new Map<string, number>()
  const map = walk(campus, line => {
    const key = JSON.stringify(line)
    const known = seen.get(key)
    // Outlines have at least one corner, so 0 and below can stand for "the same as number n".
    if (known !== undefined) return -known
    seen.set(key, seen.size)
    let [x, z] = [0, 0]
    for (const [px, pz] of line as Point[]) {
      const [nx, nz] = [Math.round(px * 10), Math.round(pz * 10)]
      steps.push(nx - x, nz - z)
      ;[x, z] = [nx, nz]
    }
    return (line as Point[]).length
  })
  return { map, steps }
}

export function unpackCampus({ map, steps }: PackedCampus): Campus {
  const known: Point[][] = []
  let at = 0
  const campus = walk(map, count => {
    if (typeof count !== 'number') throw new Error('campus: not a packed map')
    if (count <= 0) return known[-count].map(([x, z]): Point => [x, z])
    let [x, z] = [0, 0]
    const line = Array.from({ length: count }, (): Point => [(x += steps[at++]) / 10, (z += steps[at++]) / 10])
    known.push(line)
    return line
  })
  if (at !== steps.length) throw new Error('campus: the outlines do not add up')
  return campus as Campus
}

/** Reads the map whichever way it was sent. */
export const readCampus = (sent: Campus | PackedCampus) => ('steps' in sent ? unpackCampus(sent) : sent)
