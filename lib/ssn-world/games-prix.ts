import type { Point } from './types'

/**
 * The ring road round the clock tower, as a race track: west along the main road, back east behind the tower, and a
 * hairpin at either end. No three.js, no DOM and no rules, so anything may ask it where a rider is.
 */

export const LAPS = 2
const LINE: readonly Point[] = [
  [-10, 37], [-30, 37.4], [-45, 37], [-65, 34.5], [-85, 30], [-97, 26.6], [-112, 21.8], [-125, 17.8], [-137, 14.2], [-145, 9.5], [-152, 2], [-158, -6.5], [-165, -17], [-172, -26.5], [-179, -32.8],
  [-187, -40.2], [-178, -44.6], [-169.5, -45], [-160, -52.5], [-148, -57.5], [-135, -62], [-131, -62.6], [-110, -66.5], [-88, -69], [-73, -70], [-60, -71], [-30, -71.8], [-5, -71.5], [20, -70.5], [42, -68],
  [60, -64.5], [74, -60.5], [79, -58], [84, -56], [95, -50], [106, -44.5], [118, -37.5], [130, -31], [134.2, -28.9], [142, -25], [156, -16], [168, -7.5], [178, 0], [187, 7.5], [196, 16],
  [203, 24], [190, 26.2], [175, 27.6], [163, 29.3], [150, 31], [130, 34], [110, 35.7], [90, 36.6], [60, 37.8], [30, 37.5], [12, 36.8], [-10, 37],
]
/** How far round each of those is, in metres. */
const REACHED = LINE.reduce<number[]>((all, [x, z], i) => [...all, i ? all[i - 1] + Math.hypot(x - LINE[i - 1][0], z - LINE[i - 1][1]) : 0], [])
export const LAP = REACHED[REACHED.length - 1]
/** Where the two hairpins are. Each has a pair of flags, or half the lap could be cut across the grass. */
const [WEST, EAST] = [[-187, -40.2], [203, 24]].map(([x, z]) => REACHED[LINE.findIndex(each => each[0] === x && each[1] === z)])

export type Spot = { x: number; z: number; yaw: number }
/** The middle of the road so many metres past the line, and the way it goes there. Any number will do: it is a ring. */
export function spotAt(metres: number): Spot {
  const s = ((metres % LAP) + LAP) % LAP
  let i = 1
  while (i < REACHED.length - 1 && REACHED[i] < s) i++
  const [[ax, az], [bx, bz]] = [LINE[i - 1], LINE[i]]
  const t = (s - REACHED[i - 1]) / (REACHED[i] - REACHED[i - 1])
  return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, yaw: Math.atan2(-(bx - ax), -(bz - az)) }
}
/** The same, so far to the right of the middle. */
export function beside(metres: number, right: number): Point {
  const { x, z, yaw } = spotAt(metres)
  return [x + Math.cos(yaw) * right, z - Math.sin(yaw) * right]
}
/** The same line laid out flat, because the next question is asked for every rider several times a second. */
const PIECES = Float64Array.from(LINE.slice(1).flatMap(([x, z], i) => {
  const [ax, az] = LINE[i]
  return [ax, az, x - ax, z - az, (x - ax) ** 2 + (z - az) ** 2]
}))
/** How far round the nearest bit of road is. */
export function along(x: number, z: number) {
  let best = Infinity
  let at = 0
  for (let i = 0, o = 0; o < PIECES.length; i++, o += 5) {
    const px = x - PIECES[o]
    const pz = z - PIECES[o + 1]
    const dx = PIECES[o + 2]
    const dz = PIECES[o + 3]
    let t = (px * dx + pz * dz) / PIECES[o + 4]
    t = t < 0 ? 0 : t > 1 ? 1 : t
    const gap = (dx * t - px) * (dx * t - px) + (dz * t - pz) * (dz * t - pz)
    if (gap >= best) continue
    best = gap
    at = REACHED[i] + (REACHED[i + 1] - REACHED[i]) * t
  }
  return at
}
/** How sharply the road turns over the next few metres, in radians. */
export const bend = (metres: number) => {
  const turn = spotAt(metres + 20).yaw - spotAt(metres + 2).yaw
  return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)))
}

/** The line a rider keeps to: their own lane on the straights, single file through a hairpin, where the inside lanes would double back on themselves. */
export const laneAt = (metres: number, right: number) => beside(metres, right * (1 - Math.min(1, bend(metres - 11) / 1.2)))

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
const within = (value: number, most: number) => Math.max(-most, Math.min(most, value))
/** How far to the right of the middle of the road somebody is, that many metres round. */
const across = (metres: number, x: number, z: number) => {
  const spot = spotAt(metres)
  return (x - spot.x) * Math.cos(spot.yaw) - (z - spot.z) * Math.sin(spot.yaw)
}

/** How fast a scooter can be at every metre of the lap: what the tyres hold in the bend there, or what still leaves room to slow down for the next one. */
const HOLDS = (() => {
  const metres = Math.ceil(LAP)
  // Nine metres either way is about what a bend is made of on this road.
  const most = Float64Array.from({ length: metres }, (_, at) => Math.min(99, 10.6 / Math.sqrt(Math.max(1e-4, bend(at - 11)))))
  for (let i = metres * 2 - 1; i >= 0; i--) most[i % metres] = Math.min(most[i % metres], Math.sqrt(most[(i + 1) % metres] ** 2 + 2 * 4.6))
  return most
})()
export const holds = (metres: number) => HOLDS[Math.floor(((metres % LAP) + LAP) % LAP)]

/** The bends worth a sign, and the hairpins among them. `turn` is positive to the left. */
export const BENDS = (() => {
  const found: { from: number; to: number; turn: number }[] = []
  for (let at = 0; at < LAP; at++) {
    if (bend(at - 11) < 0.5) continue
    const last = found[found.length - 1]
    if (last && at - last.to < 12) last.to = at
    else found.push({ from: at, to: at, turn: 0 })
  }
  for (const each of found) for (let at = each.from - 9; at < each.to + 9; at++) each.turn += wrap(spotAt(at + 1).yaw - spotAt(at).yaw)
  return found
})()
const HAIRPINS = BENDS.filter(({ turn }) => Math.abs(turn) > 1.8)
/** Which way the hairpin goes that somebody is coming up to or in the middle of, or ''. */
export function hairpinAt(metres: number) {
  for (const { from, to, turn } of HAIRPINS) if ((((metres - from + 70) % LAP) + LAP) % LAP < to - from + 70) return turn > 0 ? 'left' : 'right'
  return ''
}

/**
 * A hand on the handlebars: which way the road goes from here, from -1 for hard right to 1 for hard left, and how fast it can be taken.
 * It keeps to the side of the road the rider has picked, and `push`, -1 for left to 1 for right, crosses it at an angle instead of turning them round.
 * Nothing for somebody facing the wrong way: they know best how to turn round.
 */
export function guide({ x, z, yaw, speed }: Rider, push = 0) {
  const at = along(x, z)
  const [tx, tz] = laneAt(at + 7.5 + speed * 0.55, within(across(at, x, z) * 0.95, 2.8))
  const off = wrap(Math.atan2(x - tx, z - tz) - yaw)
  return Math.abs(off) > 1.9 ? null : { steer: within((off - push * 0.6) * 2.4, 1), most: holds(at + speed * 0.1) * 0.87 }
}

/** Where a rider seen some way in the past will have got to by now, if they carry on along the road. */
export function further({ x, z, yaw, speed }: Rider, seconds: number): Spot {
  const metres = Math.min(9, speed * seconds)
  const at = along(x, z)
  const here = spotAt(at)
  const side = across(at, x, z)
  if (Math.abs(side) > 8 || Math.cos(yaw - here.yaw) < 0.6) return { x: x - Math.sin(yaw) * metres, z: z - Math.cos(yaw) * metres, yaw }
  const there = spotAt(at + metres)
  const [px, pz] = beside(at + metres, side)
  return { x: px, z: pz, yaw: yaw + wrap(there.yaw - here.yaw) }
}

const evenly = (from: number, to: number, count: number) => Array.from({ length: count }, (_, i) => from + ((to - from) * (i + 1)) / count)
const FLAGS_AT = [...evenly(0, WEST, 3), ...evenly(WEST, EAST, 6), ...evenly(EAST, LAP, 3)]
/** One lap's flags. The last pair is the line itself. */
export const ROUND_FLAGS: readonly Point[] = FLAGS_AT.map(metres => beside(metres, 0))
export const PRIX: readonly Point[] = Array.from({ length: LAPS }, () => ROUND_FLAGS).flat()

/** How far into the whole race somebody is: the flags they have passed, and how near they are to the next pair. */
export function covered(flags: number, x: number, z: number) {
  const next = flags % ROUND_FLAGS.length
  const goal = Math.floor(flags / ROUND_FLAGS.length) * LAP + FLAGS_AT[next]
  const short = (((along(x, z) - FLAGS_AT[next]) % LAP) + LAP * 1.5) % LAP - LAP / 2
  return goal + Math.min(short, 0)
}

/** Metres a second: on your own, and at best with somebody to hide behind. The live server believes scooters up to 15. */
export const PACE = { alone: 13, tow: 14.5 }
type Rider = { x: number; z: number; yaw: number; speed: number }
/** Whether one rider is close enough behind another to be out of the wind. */
export function tucked(me: Rider, other: Rider) {
  if (me.speed < 7 || other.speed < 7) return false
  const [fx, fz] = [-Math.sin(me.yaw), -Math.cos(me.yaw)]
  const [dx, dz] = [other.x - me.x, other.z - me.z]
  const ahead = dx * fx + dz * fz
  return ahead > 1.6 && ahead < 13 && Math.abs(dx * fz - dz * fx) < 1.5 + ahead * 0.05 && Math.cos(other.yaw - me.yaw) > 0.8
}

export function clockTime(time: number) {
  const hundredths = Math.round(time)
  return `${Math.floor(hundredths / 6000)}:${((hundredths % 6000) / 100).toFixed(2).padStart(5, '0')}`
}
