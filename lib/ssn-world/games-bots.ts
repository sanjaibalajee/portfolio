import { EMOTES } from '../ssn-live/protocol'
import { BOT, dice, FLAG, has, isBot, type Round, type Row } from './games-round'
import { bend, covered, laneAt, PACE } from './games-prix'
import {
  beatAt, COURSE, decoys, DOORWAY, HIDING, nookOf, playing, POINT, RING, routineOf, secondsIn, SIT, tempoOf, timetable, YARD, type Body, type Eyes, type Land,
} from './games-rules'
import { GARDEN, TOWER } from './places'
import type { Point } from './types'
import type { Wayfinder } from './wayfinding'

/** Company for someone on their own. They are cheerful, they lose about half the time, and they say so in their name. */
const BOT_NAMES = ['the class rep', 'a keen fresher', 'final year, placed', 'someone\'s cousin', 'the last bench', 'a day scholar', 'proxy no. 3', 'the topper'] as const
export const botName = (name: number) => `${BOT_NAMES[(name - BOT) % BOT_NAMES.length]} (bot)`

type Blocked = (x: number, z: number) => boolean
/** The next bit of path on the way to somewhere, or null when the paths aren't known. */
export type Way = (goal: Point, x: number, z: number) => Point | null
export type Ways = Pick<Wayfinder, 'ready' | 'fork'>

const AHEAD = 5
/** How much slower the bots ride than somebody on their own flat out. Tuned over a few hundred races: a clean ride wins about six times in ten, one that weaves about and lets go of the throttle about one in seven. */
const EASY = 1.15
/** One look at the whole map for each new goal, and next to nothing after that. The answer is only good until the next question. */
export function createWay(find: () => Ways | undefined, blocked: Blocked): Way {
  const line = new Float32Array(AHEAD * 2)
  const step: [number, number] = [0, 0]
  let finder: Wayfinder | null = null
  let goal: Point | null = null
  const clear = (x: number, z: number, tx: number, tz: number) => {
    for (let t = 0.1; t < 1.05; t += 0.1) if (blocked(x + (tx - x) * t, z + (tz - z) * t)) return false
    return true
  }
  return (to, x, z) => {
    if (goal !== to) {
      const ways = find()
      if (ways?.ready !== true) return null
      finder ??= ways.fork()
      finder.aim(to)
      goal = to
    }
    const points = finder?.trace(x, z, line) ?? 0
    if (points < 2) return null
    // The furthest bit in a straight line, which rounds the corners off.
    let far = points - 1
    while (far > 1 && !clear(x, z, line[far * 2], line[far * 2 + 1])) far--
    step[0] = line[far * 2]
    step[1] = line[far * 2 + 1]
    return step
  }
}
export type Bot = Body & { heading: number; stuck: number; side: number; emoteFor: number; nextLook: number; targetX: number; targetZ: number; steps: number; over: number; path: Point | null; pathAt: number }
export type Say = { ask: 'score' | 'guise'; value: number }

const CLAP = 3
/** What each step of the dance looks like: a sway, a clap and a bit of footwork. */
export const MOVES = (['dance', 'clap', 'shuffle'] as string[]).map(name => Math.max(1, (EMOTES as readonly string[]).indexOf(name)))
/** Milliseconds between looks at whether a bot is getting anywhere. */
const PATIENCE = 1500
/** And between looks at the path. */
const LOOK = 200
const nothing = () => false
const TAU = Math.PI * 2
const WHISKERS = [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2.1, -2.1]

export const newBot = (x: number, z: number, yaw = 0): Bot =>
  ({ x, z, yaw, speed: 0, emote: -1, emoteAt: 0, heading: yaw, stuck: 0, side: 1, emoteFor: 0, nextLook: 0, targetX: x, targetZ: z, steps: 0, over: 0, path: null, pathAt: 0 })

/** Walks towards a point, feeling ahead for walls and going round them. */
export function steer(bot: Bot, x: number, z: number, speed: number, delta: number, blocked: Blocked) {
  const [dx, dz] = [x - bot.x, z - bot.z]
  const gap = Math.hypot(dx, dz)
  if (gap < 0.35 || speed <= 0) {
    bot.speed = 0
    return
  }
  const wish = Math.atan2(-dx, -dz)
  const look = Math.min(gap, 1.2 + speed * 0.22)
  const far = Math.min(gap, 6)
  let turn = Math.PI
  let least = Infinity
  for (const whisker of WHISKERS) {
    const angle = wish + whisker * bot.side
    const [ax, az] = [-Math.sin(angle), -Math.cos(angle)]
    if (blocked(bot.x + ax * look, bot.z + az * look) || blocked(bot.x + ax * look * 0.5, bot.z + az * look * 0.5)) continue
    // Prefer the way with more room, and don't change your mind about it every step.
    const cost = Math.abs(whisker) + (blocked(bot.x + ax * far, bot.z + az * far) ? 0.7 : 0) + Math.abs(Math.atan2(Math.sin(angle - bot.heading), Math.cos(angle - bot.heading))) * 0.35
    if (cost < least) [least, turn] = [cost, angle]
  }
  const step = Math.min(gap, speed * delta)
  const [nx, nz] = [bot.x - Math.sin(turn) * step, bot.z - Math.cos(turn) * step]
  if (least === Infinity || blocked(nx, nz)) {
    bot.speed = 0
    bot.stuck += delta
    if (bot.stuck > 0.4) bot.side = -bot.side
    // Boxed in: climb over, as people do.
    if (bot.stuck > 1.6) {
      bot.x += (dx / gap) * step
      bot.z += (dz / gap) * step
    }
    return
  }
  bot.stuck = Math.max(0, bot.stuck - delta * 0.5)
  bot.x = nx
  bot.z = nz
  bot.heading = turn
  bot.yaw += Math.atan2(Math.sin(turn - bot.yaw), Math.cos(turn - bot.yaw)) * Math.min(1, delta * 9)
  bot.speed = step / Math.max(delta, 1e-3)
}

const gesture = (bot: Bot, emote: number, now: number, seconds: number) => {
  bot.emote = emote
  bot.emoteAt = now
  bot.emoteFor = seconds
}
const nearest = (rows: Row[], eyes: Eyes, bot: Bot) => {
  let best: Body | null = null
  let close = Infinity
  for (const row of rows) {
    const body = eyes(row.name)
    const gap = body ? Math.hypot(body.x - bot.x, body.z - bot.z) : Infinity
    if (gap < close) [close, best] = [gap, body]
  }
  return { body: best, gap: close }
}
/** Where somebody running will be in a moment. */
const ahead = (body: Body) => [body.x - Math.sin(body.yaw) * body.speed * 0.3, body.z - Math.cos(body.yaw) * body.speed * 0.3] as const
/** Away from someone, but round the middle rather than off the edge. */
function flee(bot: Bot, from: Body, [cx, cz]: readonly [number, number], ring: number) {
  const [dx, dz] = [bot.x - from.x, bot.z - from.z]
  const gap = Math.hypot(dx, dz) || 1
  const [rx, rz] = [bot.x - cx, bot.z - cz]
  const r = Math.hypot(rx, rz) || 1
  const way = Math.sign(dx * -rz + dz * rx) || 1
  const pull = Math.max(0, (r - ring * 0.62) / (ring * 0.38))
  return [bot.x + (dx / gap) * 7 + (-rz / r) * way * 6 * pull - (rx / r) * 9 * pull, bot.z + (dz / gap) * 7 + (rx / r) * way * 6 * pull - (rz / r) * 9 * pull] as const
}

/** One bot's turn. Returns something to tell the referee, where a person would have pressed a button. */
export function think(bot: Bot, row: Row, round: Round, land: Land, eyes: Eyes, now: number, delta: number, blocked: Blocked, way?: Way): Say | null {
  const people = playing(round)
  const index = round.rows.indexOf(row)
  const keen = dice(round.seed, 500 + index)
  const time = secondsIn(round, now)
  if (bot.emote >= 0 && now - bot.emoteAt > bot.emoteFor * 1000) bot.emote = -1
  const go = (x: number, z: number, speed: number) => steer(bot, x, z, speed, delta, blocked)
  /** By the paths while it is far, then straight there. */
  const travel = (goal: Point, x: number, z: number, speed: number) => {
    if (now > bot.pathAt) {
      const next = Math.hypot(goal[0] - bot.x, goal[1] - bot.z) > 14 ? way?.(goal, bot.x, bot.z) : null
      Object.assign(bot, { path: next ? [next[0], next[1]] : null, pathAt: now + LOOK })
    }
    if (now > bot.nextLook) {
      // Hardly any further than a moment ago: over the hedge, as people do.
      if (bot.nextLook && Math.hypot(bot.x - bot.targetX, bot.z - bot.targetZ) < speed * 0.6) bot.over = now + 700
      Object.assign(bot, { targetX: bot.x, targetZ: bot.z, nextLook: now + PATIENCE })
    }
    steer(bot, bot.path ? bot.path[0] : x, bot.path ? bot.path[1] : z, speed, delta, now < bot.over || blocked(bot.x, bot.z) ? nothing : blocked)
  }

  if (round.game === 'lock') {
    if (has(row, FLAG.done)) {
      bot.speed = 0
      if (bot.emote < 0 && dice(round.seed + index, Math.floor(now / 3000)) < 0.4) gesture(bot, 0, now, 2.4)
      return null
    }
    bot.emote = -1
    if (has(row, FLAG.it)) {
      const { body } = nearest(people.filter(other => !has(other, FLAG.it) && !has(other, FLAG.done)), eyes, bot)
      // Stops for breath now and then, or nobody would ever get away.
      if (body) go(...ahead(body), (time + index * 3) % 9 < 1.8 ? 2.5 : 7.8 + keen)
      return null
    }
    const threat = nearest(people.filter(other => has(other, FLAG.it)), eyes, bot)
    const friend = nearest(people.filter(other => has(other, FLAG.done)), eyes, bot)
    if (threat.body && threat.gap < 11) go(...flee(bot, threat.body, TOWER, RING), 6.3 + keen)
    else if (friend.body && keen > 0.25) go(friend.body.x, friend.body.z, 5.6)
    else {
      const turn = keen * TAU + time * 0.09
      go(TOWER[0] + Math.cos(turn) * 34, TOWER[1] + Math.sin(turn) * 34, 3)
    }
    return null
  }

  if (round.game === 'hide') {
    if (!has(row, FLAG.it)) {
      if (has(row, FLAG.done)) {
        if (bot.emote === SIT) gesture(bot, 0, now, 2.4)
        return null
      }
      const nook = nookOf(round, index)
      if (Math.hypot(nook.x - bot.x, nook.z - bot.z) > 0.8 && time < HIDING + 6 && bot.emote !== SIT) {
        go(nook.x, nook.z, 6)
        // Whatever was in the way, that will do.
        if (bot.stuck > 1.2 || time > HIDING + 4) gesture(bot, SIT, now, 999)
      } else if (bot.emote !== SIT) gesture(bot, SIT, now, 999)
      bot.speed = bot.emote === SIT ? 0 : bot.speed
      return row.a === nook.kind ? null : { ask: 'guise', value: nook.kind }
    }
    if (time < HIDING) return null
    const hiders = people.filter(other => !has(other, FLAG.it) && !has(other, FLAG.done))
    const runner = nearest(hiders.filter(other => !has(other, FLAG.prop)), eyes, bot)
    if (runner.body && runner.gap < 13) {
      go(runner.body.x, runner.body.z, 7.2)
      return null
    }
    if (bot.emote === POINT) {
      bot.speed = 0
      return null
    }
    // Goes from thing to thing, looking hard at each. Which one is next has nothing to do with who is in it.
    const things = [...decoys(round), ...hiders.map(other => eyes(other.name)).filter(body => body !== null)]
    if (now > bot.nextLook) {
      const next = things[Math.floor(dice(round.seed + index * 31, bot.steps++) * things.length)]
      Object.assign(bot, { targetX: next.x, targetZ: next.z, nextLook: now + 9000 })
    }
    if (Math.hypot(bot.targetX - bot.x, bot.targetZ - bot.z) < 2.6 || bot.stuck > 1) {
      gesture(bot, POINT, now, 1.7)
      bot.nextLook = bot.stuck = 0
    } else go(bot.targetX, bot.targetZ, 4.6)
    return null
  }

  if (round.game === 'race') {
    const next = COURSE[Math.min(row.a, COURSE.length - 1)]
    const off = (keen - 0.5) * 6
    // A slow start, a wobble, and a late burst if they are behind.
    const effort = 10.4 + keen * 1.9 + Math.sin(time * 0.5 + index * 2) * 0.9
    if (has(row, FLAG.done)) go(TOWER[0] + 26 + index * 1.5, TOWER[1] + 20, 2)
    else go(next[0] + off * 0.3, next[1] + off, Math.min(effort, time * 3.2))
    return null
  }

  if (round.game === 'prix') {
    // Metres into the race. Never less than it was: at a hairpin the road back is as near as the road on.
    const at = bot.steps = Math.max(bot.steps, covered(row.a, bot.x, bot.z))
    let effort = PACE.alone - EASY + keen * 0.9 + Math.sin(time * 0.35 + index * 2) * 0.5
    const rival = isBot(row.name) ? people.find(other => !isBot(other.name)) : undefined
    const body = rival && eyes(rival.name)
    // They ease off when well ahead of you and try harder when well behind, so there is always somebody to race.
    if (rival && body && !has(rival, FLAG.done)) effort -= Math.max(-0.9, Math.min(2.6, (at - covered(rival.a, body.x, body.z)) / 40))
    if (has(row, FLAG.done)) effort = Math.max(0, 11 - (time - row.b / 100) * 2.4)
    const top = Math.min(effort, PACE.tow) * (1 - 0.52 * Math.min(1, bend(at) / 1.5))
    const speed = Math.max(0, Math.min(top, bot.speed + 4.4 * delta), bot.speed - 8 * delta)
    go(...laneAt(at + 5 + speed * 0.45, ((index % 4) - 1.5) * 1.3), speed)
    return null
  }

  if (round.game === 'panic') {
    const order = timetable(round.seed, land)
    if (round.b) {
      bot.speed = bot.nextLook = 0
      // A good moment to look up the way to the next one.
      const next = land.rooms[order[round.a + 1]]
      if (next) way?.(next.at, bot.x, bot.z)
      return null
    }
    const { at } = land.rooms[order[round.a]]
    const slow = 0.5 + dice(round.seed + index, 600 + round.a) * 2.4
    if (time - round.c / 10 < slow || has(row, FLAG.done)) {
      bot.speed = bot.nextLook = 0
      if (has(row, FLAG.done) && bot.emote < 0 && dice(index + round.a, 5) < 0.4) gesture(bot, index % 2 ? 0 : CLAP, now, 2)
      return null
    }
    bot.emote = -1
    const turn = index * 1.3
    travel(at, at[0] + Math.cos(turn) * DOORWAY * 0.3, at[1] + Math.sin(turn) * DOORWAY * 0.3, 7 + dice(round.seed + index, 620 + round.a) * 2.6)
    return null
  }

  if (round.game === 'dance') {
    const skill = 0.42 + keen * 0.42
    const beat = beatAt(round, now)
    const danced = routineOf(round.seed).filter(each => each.beat <= beat)
    const score = danced.reduce((sum, _, i) => sum + (dice(round.seed + index * 7, i) < skill ? (dice(index, i) < skill ? 3 : 2) : 0), 0)
    if (danced.length > bot.steps) {
      bot.steps = danced.length
      const { step } = danced[danced.length - 1]
      gesture(bot, MOVES[step] ?? MOVES[0], now, (60 / tempoOf(round)) * 2)
      if (step === 2) bot.yaw += 1.2
    }
    return score > row.b ? { ask: 'score', value: score } : null
  }

  // Monkey business: after whoever has the snack, unless it is you.
  if (round.rows[round.a] === row) {
    travel(land.feast, land.feast[0], land.feast[1], 6.2)
    return null
  }
  const holder = round.rows[round.a] && eyes(round.rows[round.a].name)
  if (!holder) return null
  const resting = (time + index * 4) % 11 < 2.2
  const pace = resting ? 3 : 7.8 + keen
  const left = (body: { x: number; z: number }) => Math.hypot(land.feast[0] - body.x, land.feast[1] - body.z)
  // Well behind, they know where it is going and take the path; close to, they just run at it.
  if (Math.hypot(holder.x - bot.x, holder.z - bot.z) > 20 && left(bot) > left(holder)) travel(land.feast, land.feast[0], land.feast[1], pace)
  else go(holder.x + (land.feast[0] - holder.x) * 0.08, holder.z + (land.feast[1] - holder.z) * 0.08, pace)
  return null
}

type Edge = { at: readonly [number, number]; radius: number }
/** The chalk line some games are played inside. */
export const EDGE: Partial<Record<Round['game'], Edge>> = {
  lock: { at: TOWER, radius: RING },
  hide: { at: GARDEN, radius: YARD },
}
/** Brings somebody back to the line if they have stepped over it. */
export function pullIn(body: { x: number; z: number }, { at: [x, z], radius }: Edge) {
  const [dx, dz] = [body.x - x, body.z - z]
  const r = Math.hypot(dx, dz)
  if (r <= radius) return
  body.x = x + (dx / r) * radius
  body.z = z + (dz / r) * radius
}
