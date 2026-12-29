import { copyBall, createBall, CRICKET, moveBall, rest, set, STEP, turf, vec, type Bar, type Turf, type Vec } from './ball'
import { distanceToSegment, inside } from './geo'
import type { Point } from './types'

/**
 * One over of cricket, as plain numbers: no drawing, no clock, no browser.
 * Positions are measured from the middle of the pitch. The bowler runs in from the north (-z) and the batter faces him.
 */

export const BALLS = 6
export const GUARD: Vec = vec(-0.5, 0, 8.75)
/** Where bat meets ball if the timing is right. */
const MEET = 7.4
/** Pressing this long before the ball arrives is perfect. It allows for the swing and for people pressing as they see it. */
const LEAD = 0.07
const PERFECT = 0.032
const MIDDLE = 0.135
/** Any further out than this and there is no contact at all. */
const REACH = 0.185
/** The pitch angle that counts as looking level: most people watch the pitch. */
export const LEVEL = -0.1
export const STUMPS = 0.75
const RELEASE = { x: 0.32, y: 2.15, z: -8.7 }
const RUN = 6.2
const HANDS = 1.15

const PITCH: Turf = { bounce: 1, grip: 0.42, drag: 1 }
const OUTFIELD: Turf = { bounce: 0.78, grip: 0.5, drag: 1 }

export type How = 'bowled' | 'caught' | 'behind'
export type Result = { runs: number; out: How | null; shot: 'missed' | 'left' | 'edge' | 'hit'; error: number; dropped: boolean; side: number; loft: number }
export type Phase = 'idle' | 'wait' | 'runup' | 'delivery' | 'play' | 'dead' | 'done'
export type CricketEvents = {
  bat: (quality: number, runs: number) => void
  /** The ball crossed the rope, hit the stumps, or was held or dropped. */
  moment: (kind: 'four' | 'six' | 'bowled' | 'caught' | 'dropped') => void
  ball: (result: Result, total: number, wickets: number, left: number) => void
  over: (total: number, wickets: number) => void
}

export type Fielder = {
  at: Vec
  home: Point
  yaw: number
  speed: number
  /** Distance run, for the legs. */
  stride: number
  target: Point | null
  /** 1 while catching or picking up, falling back to 0. */
  hands: number
  low: boolean
}

type Style = { name: 'quick' | 'medium' | 'slow'; speed: number; runup: number; length: number; swing: number; turn: number; line: number }
type Plan = { who: number; when: number; catches: boolean; holds: boolean; runs: number; boundary: 0 | 4 | 6; at: Point }

/** Distance from the batter and angle from straight, positive towards leg (the batter's left). */
const FIELD: [number, number][] = [
  [28, 0.42], [30, -0.45], [31, 1.12], [29, -1.15], [27, 1.75], [30, -1.85], [62, 0.62], [63, -0.72], [56, 2.35],
]
export const BOWLER = FIELD.length
export const KEEPER = FIELD.length + 1

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
/** A steady-handed random number, mostly small, from -1 to 1. */
const wobble = (random: () => number) => random() + random() - 1

export function createCricket(rope: Point[], random: () => number, events: Partial<CricketEvents> = {}) {
  const ball = createBall(CRICKET)
  const ghost = createBall(CRICKET)
  const stumps: Bar[] = [10, -10].flatMap(z => [-0.12, 0, 0.12].map((x): Bar =>
    ({ shape: 'bar', a: vec(x, 0, z), b: vec(x, STUMPS, z), radius: 0.028, bounce: 0.35, grip: 0.2, tag: 'stumps' })))
  const fielder = (x: number, z: number): Fielder =>
    ({ at: vec(x, 0, z), home: [x, z], yaw: 0, speed: 0, stride: 0, target: null, hands: 0, low: false })
  const fielders = [
    ...FIELD.map(([distance, angle]) => fielder(-Math.sin(angle) * distance, GUARD.z - Math.cos(angle) * distance)),
    fielder(0.8, -20),
    fielder(0.1, 14.5),
  ]
  const partner = { at: vec(-2, 0, -8.8), yaw: Math.PI, speed: 0, stride: 0, end: -1 }
  const aim = { yaw: 0, pitch: LEVEL }

  let phase: Phase = 'idle'
  let time = 0
  let since = 0
  let total = 0
  let wickets = 0
  let bowled = 0
  let wet = 0
  let style: Style = { name: 'medium', speed: 19, runup: 1.9, length: 4.5, swing: 0, turn: 0, line: 0 }
  let arrives = 0
  let height = 0
  let swungAt = -1
  let error = 0
  let plan: Plan | null = null
  let result: Result | null = null
  let legal = true
  let bowler = { run: 0, arm: 0 }
  let ground = PITCH
  let last: { z: number; name: Style['name'] } | null = null
  /** A thrown ball follows a simple arc back to the bowler or keeper. */
  let lob: { from: Vec; to: Vec; start: number; span: number } | null = null

  const middle: Point = [0, 0]
  // Well short of the nearest bit of rope, there is no need to look.
  const safe = (Math.min(...rope.map((a, i) => distanceToSegment(middle, a, rope[(i + 1) % rope.length]))) - 0.5) ** 2
  const outside = (x: number, z: number) => x * x + z * z > safe && !inside([x, z], rope)

  function pick(): Style {
    const kind = random()
    const spread = random()
    const line = -0.17 + random() * 0.42
    if (kind < 0.34) return { name: 'quick', speed: 23 + spread * 3, runup: 2.2, length: 2.6 + random() * 3.2, swing: wobble(random) * 2.2, turn: 0, line }
    if (kind < 0.7) return { name: 'medium', speed: 18.5 + spread * 3, runup: 1.9, length: 2.2 + random() * 3, swing: wobble(random) * 3.6, turn: 0, line }
    return { name: 'slow', speed: 14 + spread * 2.2, runup: 1.35, length: 1.4 + random() * 2.2, swing: 0, turn: (random() < 0.5 ? -1 : 1) * (60 + random() * 90), line }
  }

  function launch(vx: number, vy: number) {
    rest(ghost, RELEASE.x, RELEASE.z, RELEASE.y)
    set(ghost.velocity, vx, vy, Math.sqrt(Math.max(1, style.speed ** 2 - vx * vx - vy * vy)))
    set(ghost.spin, style.turn ? 0 : -20, 0, style.turn)
    ghost.swing = style.swing
  }

  /** Works out how to let go of the ball so it pitches and arrives where the bowler wants. */
  function aimDelivery() {
    const pitchAt = MEET - style.length
    let low = -8
    let high = 6
    for (let i = 0; i < 16; i++) {
      const vy = (low + high) / 2
      launch(-0.3, vy)
      while (!ghost.bounces && ghost.at.z < 12) moveBall(ghost, [], ground)
      if (ghost.at.z > pitchAt) high = vy
      else low = vy
    }
    const vy = (low + high) / 2
    let vx = -0.3
    for (let i = 0; i < 4; i++) {
      launch(vx, vy)
      let t = 0
      while (ghost.at.z < 10 && t < 3) {
        moveBall(ghost, [], ground)
        t += STEP
      }
      vx += (style.line - ghost.at.x) / t
    }
    launch(vx, vy)
    copyBall(ghost, ball)
    arrives = 0
    while (ghost.at.z < MEET && arrives < 3) {
      moveBall(ghost, [], ground)
      arrives += STEP
    }
    height = ghost.at.y
  }

  const enter = (next: Phase) => {
    phase = next
    since = 0
  }

  function ready() {
    style = pick()
    last = null
    swungAt = -1
    plan = null
    result = null
    lob = null
    legal = true
    ground = turf(PITCH, wet)
    ball.bounces = 0
    fielders[BOWLER].home = [0.8, -10 - style.runup * 6.2]
    enter('wait')
  }

  function finish(outcome: Result) {
    result = outcome
    total += outcome.runs
    if (outcome.out) wickets++
    bowled++
    enter('dead')
    events.ball?.(outcome, total, wickets, BALLS - bowled)
  }

  /** Looks ahead along the ball's path and decides who gets there, and what happens when he does. */
  function readField(): Plan {
    copyBall(ball, ghost)
    const reach = fielders.map((_, i) => (i === KEEPER ? 0.3 : 0.38))
    let t = 0
    while (t < 12) {
      const { at } = ghost
      // Fielders are checked every few steps, but the rope at every one: a bounce just past it is still a six.
      for (let i = 0; i < 4 && !outside(at.x, at.z); i++) {
        moveBall(ghost, [], ground)
        t += STEP
      }
      if (outside(at.x, at.z)) return { who: nearest(at), when: t, catches: false, holds: false, runs: ghost.bounces ? 4 : 6, boundary: ghost.bounces ? 4 : 6, at: [at.x, at.z] }
      if (at.y > 2.35) continue
      for (let i = 0; i < fielders.length; i++) {
        const { at: from } = fielders[i]
        const away = Math.hypot(at.x - from.x, at.z - from.z)
        const spare = t - reach[i] - Math.max(0, away - HANDS) / RUN
        if (spare < 0) continue
        const catches = ghost.bounces === 0
        const rushed = clamp((Math.hypot(ghost.velocity.x, ghost.velocity.y, ghost.velocity.z) - 20) / 40, 0, 0.4)
        const holds = catches && random() < clamp(0.62 + spare * 0.25, 0.5, 0.92) - rushed
        // A drop costs him a moment to find the ball again.
        const thrown = t + (catches && !holds ? 1.3 : 0) + Math.min(Math.hypot(at.x, at.z - 9), Math.hypot(at.x, at.z + 9)) / 26
        const runs = holds ? 0 : clamp(Math.floor((thrown - 0.25) / 1.7), 0, 3)
        return { who: i, when: t, catches, holds, runs, boundary: 0, at: [at.x, at.z] }
      }
      if (ghost.velocity.x === 0 && ghost.velocity.z === 0 && t > 9) break
    }
    return { who: nearest(ghost.at), when: t, catches: false, holds: false, runs: 2, boundary: 0, at: [ghost.at.x, ghost.at.z] }
  }

  function nearest({ x, z }: Vec) {
    let best = 0
    let least = Infinity
    fielders.forEach(({ at }, i) => {
      const away = Math.hypot(at.x - x, at.z - z)
      if (away < least) {
        least = away
        best = i
      }
    })
    return best
  }

  /** Bat meets ball. `error` is in seconds: negative is early, positive is late. */
  function connect() {
    const off = Math.abs(error)
    const quality = clamp(1 - (off - PERFECT) / (REACH - PERFECT), 0, 1)
    const edge = off > MIDDLE
    const look = clamp(aim.yaw * 1.5, -2.6, 2.6)
    let yaw = look - error * 5 + wobble(random) * (1 - quality) * 0.4
    let loft = 0.13 + clamp((aim.pitch - LEVEL) * 1.5, -0.2, 0.42) + clamp(height - 0.6, -0.3, 0.6) * 0.18 + wobble(random) * (1 - quality) * 0.55
    let speed = 11 + 28 * quality ** 1.1 + (style.speed - 19) * 0.25
    if (edge) {
      // Late edges fly past the keeper; early ones pop up in front.
      yaw = error > 0 ? -(2 + random() * 0.95) : (random() - 0.35) * 1.8
      loft = error > 0 ? random() * 0.42 - 0.08 : 0.35 + random() * 0.6
      speed = error > 0 ? 11 + random() * 9 : 8 + random() * 7
    }
    loft = clamp(loft, -0.2, 1)
    set(ball.velocity, -Math.sin(yaw) * Math.cos(loft) * speed, Math.sin(loft) * speed, -Math.cos(yaw) * Math.cos(loft) * speed)
    set(ball.spin, -Math.cos(yaw) * 20, 0, Math.sin(yaw) * 20)
    ball.swing = ball.bounces = 0
    ball.at.y = Math.max(ball.at.y, 0.12)
    ground = turf(OUTFIELD, wet)
    plan = readField()
    result = { runs: plan.runs, out: plan.holds ? (plan.who === KEEPER ? 'behind' : 'caught') : null, shot: edge ? 'edge' : 'hit', error, dropped: plan.catches && !plan.holds, side: yaw, loft }
    if (plan.boundary) fielders[plan.who].target = [plan.at[0] * 0.97, plan.at[1] * 0.97]
    else fielders[plan.who].target = plan.at
    enter('play')
    events.bat?.(edge ? 0.15 : quality, plan.runs)
  }

  function run(who: { at: Vec; yaw: number; speed: number; stride: number }, x: number, z: number, top: number) {
    const [dx, dz] = [x - who.at.x, z - who.at.z]
    const away = Math.hypot(dx, dz)
    const want = away < 0.05 ? 0 : Math.min(top, away * 5)
    who.speed += (want - who.speed) * 0.12
    const move = Math.min(away, who.speed * STEP)
    if (away > 0.001) {
      who.at.x += (dx / away) * move
      who.at.z += (dz / away) * move
    }
    who.stride += move
    if (who.speed > 0.5) turnTo(who, Math.atan2(-dx, -dz))
    return away
  }

  function turnTo(who: { yaw: number }, yaw: number) {
    const gap = Math.atan2(Math.sin(yaw - who.yaw), Math.cos(yaw - who.yaw))
    who.yaw += gap * 0.09
  }

  function moveFielders() {
    fielders.forEach((who, i) => {
      who.hands = Math.max(0, who.hands - STEP * 1.6)
      if (i === BOWLER && (phase === 'runup' || phase === 'delivery')) return
      const chasing = phase === 'play' && who.target
      const [x, z] = chasing || phase === 'dead' && who.target ? who.target! : who.home
      // Whoever is going for the ball gets there exactly when the plan says.
      let top = 4.6
      if (chasing && plan) top = Math.max(RUN, Math.hypot(x - who.at.x, z - who.at.z) / Math.max(0.1, plan.when - since))
      const away = run(who, x, z, top)
      if (away < 0.6 || who.speed < 0.5) turnTo(who, Math.atan2(who.at.x - (phase === 'play' ? ball.at.x : 0), who.at.z - (phase === 'play' ? ball.at.z : GUARD.z)))
    })
    const running = phase === 'play' && plan && !plan.boundary && plan.runs > 0
    if (running) {
      const legs = since / 1.7
      if (legs < plan!.runs) partner.end = Math.floor(legs) % 2 ? -1 : 1
      run(partner, -2, partner.end * 8.8, 12)
    } else if (run(partner, -2, phase === 'play' ? partner.at.z : -8.8, 4.2) < 0.4) turnTo(partner, Math.PI)
  }

  function moveBowler() {
    const who = fielders[BOWLER]
    if (phase === 'runup') {
      const k = clamp(since / style.runup, 0, 1)
      // Builds up speed, then the last stride carries him to the crease.
      const eased = k * k * 0.55 + k * 0.45
      const from = who.home[1]
      const z = from + (RELEASE.z - 0.5 - from) * eased
      who.speed = (z - who.at.z) / STEP
      who.stride += Math.max(0, z - who.at.z)
      set(who.at, 0.8, 0, z)
      who.yaw = Math.PI
      bowler.run = k
      bowler.arm = clamp((since - style.runup + 0.42) / 0.42, 0, 1)
    } else if (phase === 'delivery') {
      who.speed = Math.max(0, who.speed - 9 * STEP)
      who.at.z += who.speed * STEP
      who.stride += who.speed * STEP
      bowler.arm = Math.min(2, bowler.arm + STEP * 3)
    } else bowler.arm = Math.max(0, bowler.arm - STEP * 3)
  }

  /** The ball in the thrower's hand, drawn back as he winds up, then on its way in. */
  function lobBack() {
    if (!lob) return
    const { from, to } = lob
    if (since < lob.start) {
      const who = fielders[thrower]
      const back = clamp(1 + (since - lob.start) / 0.32, 0, 1)
      const [sin, cos] = [Math.sin(who.yaw), Math.cos(who.yaw)]
      const [side, behind] = [0.1 + back * 0.26, back * 0.62 - 0.35]
      set(from, who.at.x + cos * side + sin * behind, 1.05 + back * 0.66, who.at.z - sin * side + cos * behind)
      set(ball.at, from.x, from.y, from.z)
      return
    }
    const k = clamp((since - lob.start) / lob.span, 0, 1)
    const rise = (lob.span * lob.span * 9.81) / 2
    set(ball.at, from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k + rise * k * (1 - k), from.z + (to.z - from.z) * k)
  }

  let thrower = 0
  function throwIn(delay: number, who: number) {
    thrower = who
    const [x, z] = [ball.at.x, ball.at.z]
    const end = Math.abs(z - 10) < Math.abs(z + 10) ? KEEPER : BOWLER
    const to = vec(fielders[end].home[0], 1.1, end === KEEPER ? 12 : -11)
    lob = { from: vec(x, 1.2, z), to, start: delay, span: Math.max(0.3, Math.hypot(x - to.x, z - to.z) / 25) }
  }

  const strikeStumps = (tag: string, _: number, { x }: Vec) => {
    if (tag !== 'stumps' || phase !== 'delivery' || result) return
    struck = Math.max(-1, Math.min(1, Math.round(x / 0.12)))
    result = { runs: 0, out: 'bowled', shot: swungAt < 0 ? 'left' : 'missed', error, dropped: false, side: 0, loft: 0 }
    events.moment?.('bowled')
  }

  function flyDelivery() {
    moveBall(ball, stumps, ground, STEP, strikeStumps)
    if (result) {
      if (since > arrives + 0.5) finish(result)
      return
    }
    if (swungAt >= 0 && Math.abs(error) <= REACH && since >= Math.max(arrives, swungAt)) return connect()
    if (ball.at.z > 13.6 || since > arrives + 1.2) {
      fielders[KEEPER].hands = 1
      throwIn(0.6, KEEPER)
      finish({ runs: 0, out: null, shot: swungAt < 0 ? 'left' : 'missed', error, dropped: false, side: 0, loft: 0 })
    }
  }

  function flyHit() {
    if (!plan || !result) return
    moveBall(ball, [], ground)
    const who = fielders[plan.who]
    if (plan.boundary) {
      if (!outside(ball.at.x, ball.at.z)) return
      events.moment?.(plan.boundary === 6 ? 'six' : 'four')
      finish(result)
      return
    }
    if (since < plan.when) return
    if (legal) {
      legal = false
      who.hands = 1
      who.low = ball.at.y < 0.7
      if (plan.catches) events.moment?.(plan.holds ? 'caught' : 'dropped')
      if (!plan.catches || plan.holds) {
        rest(ball, plan.at[0], plan.at[1], ball.at.y)
        throwIn(plan.when + (plan.holds ? 0.9 : 0.4), plan.who)
      } else {
        // Out of his hands and down in front of him, so a drop on the rope never trickles over it.
        set(ball.velocity, -ball.at.x * 0.01, 0.6, -ball.at.z * 0.01)
        plan.when += 1.3
        legal = plan.catches = false
        dropping = true
      }
      return
    }
    if (dropping) {
      dropping = false
      who.hands = 1
      who.low = true
      throwIn(plan.when + 0.4, plan.who)
    }
    lobBack()
    if (since > plan.when + (plan.holds ? 0.5 : 0.4) && since > plan.runs * 1.7 + 0.2) {
      if (lob) lob.start -= since
      finish(result)
    }
  }
  let dropping = false
  /** Which stump was hit: -1, 0 or 1. */
  let struck = 0

  return {
    ball, fielders, partner, aim, bowler,
    get phase() { return phase },
    get since() { return since },
    get total() { return total },
    get wickets() { return wickets },
    get left() { return BALLS - bowled },
    get style() { return style },
    get arrives() { return arrives },
    get height() { return height },
    get swungAt() { return swungAt },
    get error() { return error },
    get result() { return result },
    get plan() { return plan },
    get struck() { return struck },
    /** Whoever is about to throw the ball in, or just has: 0 as he winds up, 1 as he lets go, 2 when he's done. */
    get thrower(): { who: number; k: number } | null {
      if (!lob || !(phase === 'play' || phase === 'dead')) return null
      const k = 1 + (since - lob.start) / 0.32
      return k > 0 && k < 2.4 ? { who: thrower, k } : null
    },
    get running() { return phase === 'play' && plan ? Math.min(plan.runs, Math.floor(since / 1.7)) : 0 },
    /** True while the bowler still has the ball. */
    get inHand() { return phase === 'wait' || phase === 'runup' || phase === 'idle' || phase === 'done' },

    start(wetness = 0) {
      wet = clamp(wetness, 0, 1)
      total = wickets = bowled = 0
      dropping = false
      ready()
      since = -0.5
    },
    stop() {
      enter('idle')
      plan = result = lob = null
      dropping = false
      bowler = Object.assign(bowler, { run: 0, arm: 0 })
      for (const who of fielders) who.target = null
    },
    /** Swing the bat. One swing a ball; anything before the bowler lets go is just a practice. */
    swing(ago = 0) {
      if (phase !== 'delivery' || swungAt >= 0 || result) return false
      swungAt = Math.max(0, since + ago)
      error = swungAt + LEAD - arrives
      return true
    },
    step() {
      time += STEP
      since += STEP
      moveFielders()
      moveBowler()
      if (phase === 'wait' && since > 0.65) enter('runup')
      else if (phase === 'runup' && since >= style.runup) {
        aimDelivery()
        error = 0
        enter('delivery')
      } else if (phase === 'delivery') flyDelivery()
      else if (phase === 'play') flyHit()
      else if (phase === 'dead') {
        if (lob) lobBack()
        else moveBall(ball, stumps, ground)
        if (since > 1.4) {
          for (const who of fielders) who.target = null
          if (bowled < BALLS) ready()
          else {
            enter('done')
            events.over?.(total, wickets)
          }
        }
      }
    },
    /** How far a point is from the rope, for tests. */
    fromRope: (p: Point) => Math.min(...rope.map((a, i) => distanceToSegment(p, a, rope[(i + 1) % rope.length]))),
  }
}

export type Cricket = ReturnType<typeof createCricket>
