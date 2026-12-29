/** Pretend visitors for previews and load tests. Local only: the worker never sees this file. */
import { readFileSync } from 'node:fs'
import { EMOTES } from '../../lib/ssn-live/protocol'
import { encodeState, stillState } from '../../lib/ssn-live/wire'

type Point = [number, number]
type Corner = { at: Point; next: { corner: Corner; width: number }[] }

/** The campus roads as a web of corners. The highway outside is left to the buses. */
function readRoads(): Corner[] {
  const { roads } = JSON.parse(readFileSync(new URL('../../public/ssn/campus.json', import.meta.url), 'utf8')) as {
    roads: { kind: string; width: number; line: Point[] }[]
  }
  const corners = new Map<string, Corner>()
  const cornerAt = (at: Point) => {
    const found = corners.get(String(at)) ?? { at, next: [] }
    corners.set(String(at), found)
    return found
  }
  for (const { kind, width, line } of roads) {
    if (/primary|secondary|trunk/.test(kind)) continue
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [cornerAt(line[i - 1]), cornerAt(line[i])]
      a.next.push({ corner: b, width })
      b.next.push({ corner: a, width })
    }
  }
  return biggestWeb([...corners.values()])
}

/** Only the roads you can walk between, so nobody is stuck pacing up and down a stub. */
function biggestWeb(corners: Corner[]) {
  const seen = new Set<Corner>()
  let biggest: Corner[] = []
  for (const start of corners) {
    if (seen.has(start)) continue
    seen.add(start)
    const web = [start]
    for (const corner of web) {
      for (const { corner: next } of corner.next) {
        if (seen.has(next)) continue
        seen.add(next)
        web.push(next)
      }
    }
    if (web.length > biggest.length) biggest = web
  }
  return biggest
}

let roads: Corner[] | undefined
const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]

/** Wanders the roads for ever. Call the returned function every so often; it gives a message when there is something to say. */
export function createBot() {
  roads ??= readRoads()
  // Start near the middle, where a visitor is likely to be.
  const middle = roads.filter(({ at: [x, z] }) => Math.hypot(x, z - 60) < 260)
  let from = pick(middle.length ? middle : roads)
  let step = pick(from.next)
  let done = 0
  let pause = 0
  const state = { ...stillState(), x: from.at[0], z: from.at[1] }
  const pace = Math.random() < 0.18 ? { ride: 1, speed: 5 + Math.random() * 3 } : { ride: 0, speed: Math.random() < 0.12 ? 7 : 1.3 + Math.random() * 1.6 }
  state.ride = pace.ride
  const side = 0.18 + Math.random() * 0.16

  return (seconds: number): Uint8Array | null => {
    if (pause > 0) {
      pause -= seconds
      return null
    }
    const [ax, az] = from.at
    const [bx, bz] = step.corner.at
    const length = Math.hypot(bx - ax, bz - az) || 0.01
    const [dx, dz] = [(bx - ax) / length, (bz - az) / length]
    done += pace.speed * seconds
    if (done >= length) {
      done = Math.min(done - length, 1)
      const onward = step.corner.next.filter(({ corner }) => corner !== from)
      from = step.corner
      step = pick(onward.length ? onward : from.next)
      if (pace.ride === 0 && Math.random() < 0.05) {
        pause = 3 + Math.random() * 6
        state.emote = Math.random() < 0.7 ? 1 + Math.floor(Math.random() * EMOTES.length) : 0
        state.again = (state.again + 1) & 15
        state.speed = 0
        return encodeState(state)
      }
      return null
    }
    // Keep left, and ease over at corners rather than hopping across the road.
    const [tx, tz] = [ax + dx * done + dz * step.width * side, az + dz * done - dx * step.width * side]
    const ease = 1 - Math.exp(-seconds * 4)
    state.x += (tx - state.x) * ease
    state.z += (tz - state.z) * ease
    state.yaw = Math.atan2(-dx, -dz)
    state.speed = pace.speed
    state.emote = 0
    return encodeState(state)
  }
}
