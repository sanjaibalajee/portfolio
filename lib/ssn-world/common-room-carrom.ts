/**
 * Carrom, a little simplified. The playing surface runs from -1 to 1 both ways; side 0 sits at the +y edge and plays white.
 * The sums use fixed steps and nothing that differs between browsers, so one shot looks the same on every page.
 * No three.js, no DOM.
 */

export const COIN = 0.046
export const STRIKER = 0.06
export const POCKET = 0.088
/** The striker needs to be nearer the middle of a hole to fall in, or every good shot at a corner would lose it. */
const STRIKER_POCKET = 0.06
export const CORNER = 0.925
/** Where the striker goes: this far from the middle, and no further along the line than `reach`. */
export const LINE = { out: 0.7, reach: 0.6 }
/** Coin 0 is the queen, 1 to 9 are white, 10 to 18 black. */
export const COINS = 19
export const QUEEN = 0
export const ownerOf = (coin: number) => (coin === QUEEN ? -1 : coin < 10 ? 0 : 1)

export type Shot = { place: number; angle: number; power: number }
export type Rack = {
  round: number
  shot: number
  turn: 0 | 1
  /** The side that has won, or -1. */
  won: -1 | 0 | 1
  /** On the board, taken but not yet covered, or belonging to a side. */
  queen: 'board' | 'owed' | 0 | 1
  /** x, y for every coin; a pocketed one is at OUT. */
  coins: Float64Array
  last: Shot | null
}
export const OUT = 9
export const isOut = (rack: Rack, coin: number) => rack.coins[coin * 2] === OUT

const STEP = 1 / 240
const SLOW = 1.15
const WALL = 0.72
const BOUNCE = 0.93
const FASTEST = 5.2

/** Ten bits is a sixtieth of a coin, which nobody will miss. */
const fix = (value: number) => (Math.round(((Math.max(-1, Math.min(1, value)) + 1) / 2) * 1020) / 1020) * 2 - 1
export function fixShot({ place, angle, power }: Shot): Shot {
  const turn = Math.PI * 2
  return {
    place: Math.round(Math.max(-1, Math.min(1, place)) * 100) / 100,
    angle: ((Math.round(((((angle % turn) + turn) % turn) / turn) * 65536) % 65536) / 65536) * turn,
    power: Math.round(Math.max(0.05, Math.min(1, power)) * 250) / 250,
  }
}

export function freshRack(round: number, starts: 0 | 1 = 0): Rack {
  const coins = new Float64Array(COINS * 2)
  const gap = COIN * 2.04
  let [white, black] = [1, 10]
  const set = (coin: number, x: number, y: number) => {
    coins[coin * 2] = fix(x)
    coins[coin * 2 + 1] = fix(y)
  }
  set(QUEEN, 0, 0)
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + Math.PI / 6
    set(i % 2 ? black++ : white++, Math.cos(angle) * gap, Math.sin(angle) * gap)
    // The outer ring: whites on the corners make the usual Y.
    set(i % 2 ? black++ : white++, Math.cos(angle) * gap * 2, Math.sin(angle) * gap * 2)
    const between = angle + Math.PI / 6
    set(i % 2 ? white++ : black++, Math.cos(between) * gap * 1.74, Math.sin(between) * gap * 1.74)
  }
  return { round, shot: 0, turn: starts, won: -1, queen: 'board', coins, last: null }
}

/** Where the striker starts for a shot by `turn`. `place` runs from left to right as that player sees it. */
export const strikerAt = (turn: 0 | 1, place: number) => (turn === 0 ? [place * LINE.reach, LINE.out] : [-place * LINE.reach, -LINE.out])

/** The nearest spot along the line to `place` with no coin on it. */
export function freePlace(rack: Rack, place: number) {
  const clear = (at: number) => {
    const [x, y] = strikerAt(rack.turn, at)
    for (let i = 0; i < COINS; i++) if (Math.hypot(rack.coins[i * 2] - x, rack.coins[i * 2 + 1] - y) < COIN + STRIKER + 0.004) return false
    return true
  }
  for (let away = 0; away <= 2; away += 0.01) for (const at of [place + away, place - away]) if (Math.abs(at) <= 1 && clear(at)) return Math.round(at * 100) / 100
  return place
}

/** One shot in motion: positions for every coin, and the striker last. */
export type Run = { at: Float64Array; speed: Float64Array; pocketed: number[]; clicks: number; done: boolean; left: number }

export function strike(rack: Rack, { place, angle, power }: Shot): Run {
  const at = new Float64Array(COINS * 2 + 2)
  at.set(rack.coins)
  const [x, y] = strikerAt(rack.turn, place)
  at[COINS * 2] = x
  at[COINS * 2 + 1] = y
  const speed = new Float64Array(COINS * 2 + 2)
  // Angles are as the player sees them: 0 is straight up the board, and positive is to the right.
  const way = rack.turn === 0 ? 1 : -1
  speed[COINS * 2] = Math.sin(angle) * power * FASTEST * way
  speed[COINS * 2 + 1] = -Math.cos(angle) * power * FASTEST * way
  return { at, speed, pocketed: [], clicks: 0, done: false, left: 0 }
}

/** Moves a shot on by `seconds`, in steps of the same size whatever the frame rate. */
export function roll(run: Run, seconds: number) {
  run.left += seconds
  for (; run.left >= STEP && !run.done; run.left -= STEP) tick(run)
}

function tick(run: Run) {
  const { at, speed } = run
  let moving = false
  for (let i = 0; i <= COINS; i++) {
    const [x, y] = [i * 2, i * 2 + 1]
    if (at[x] === OUT) continue
    const pace = Math.sqrt(speed[x] * speed[x] + speed[y] * speed[y])
    if (pace === 0) continue
    const keep = Math.max(0, pace - SLOW * STEP) / pace
    speed[x] *= keep
    speed[y] *= keep
    if (keep === 0) continue
    moving = true
    at[x] += speed[x] * STEP
    at[y] += speed[y] * STEP
    const edge = 1 - (i === COINS ? STRIKER : COIN)
    const [ax, ay] = [Math.abs(at[x]), Math.abs(at[y])]
    // A coin drops once its middle is over the hole.
    if (Math.sqrt((ax - CORNER) ** 2 + (ay - CORNER) ** 2) < (i === COINS ? STRIKER_POCKET : POCKET)) {
      run.pocketed.push(i)
      at[x] = at[y] = OUT
      speed[x] = speed[y] = 0
      continue
    }
    if (ax > edge) {
      at[x] = Math.sign(at[x]) * edge
      speed[x] *= -WALL
    }
    if (ay > edge) {
      at[y] = Math.sign(at[y]) * edge
      speed[y] *= -WALL
    }
  }
  for (let i = 0; i <= COINS; i++) {
    if (at[i * 2] === OUT) continue
    for (let j = i + 1; j <= COINS; j++) {
      if (at[j * 2] === OUT) continue
      const size = COIN + (j === COINS ? STRIKER : COIN)
      const dx = at[j * 2] - at[i * 2]
      if (dx > size || dx < -size) continue
      const dy = at[j * 2 + 1] - at[i * 2 + 1]
      const gap = Math.sqrt(dx * dx + dy * dy)
      if (gap >= size || gap === 0) continue
      const [nx, ny] = [dx / gap, dy / gap]
      // The striker is heavier than a coin, though less than a real one, so that it doesn't follow every coin in.
      const [mi, mj] = [1, j === COINS ? 0.77 : 1]
      const push = (size - gap) / (mi + mj)
      at[i * 2] -= nx * push * mi
      at[i * 2 + 1] -= ny * push * mi
      at[j * 2] += nx * push * mj
      at[j * 2 + 1] += ny * push * mj
      const closing = (speed[i * 2] - speed[j * 2]) * nx + (speed[i * 2 + 1] - speed[j * 2 + 1]) * ny
      if (closing <= 0) continue
      const hit = (closing * (1 + BOUNCE)) / (mi + mj)
      speed[i * 2] -= nx * hit * mi
      speed[i * 2 + 1] -= ny * hit * mi
      speed[j * 2] += nx * hit * mj
      speed[j * 2 + 1] += ny * hit * mj
      run.clicks++
      moving = true
    }
  }
  if (!moving) run.done = true
}

/** What the table says about a shot. */
export type Call = { rack: Rack; words: string }

/** Applies the rules once everything has stopped. */
export function settle(rack: Rack, shot: Shot, run: Run): Call {
  const { turn } = rack
  const other = (1 - turn) as 0 | 1
  const coins = new Float64Array(COINS * 2)
  for (let i = 0; i < COINS; i++) {
    const out = run.at[i * 2] === OUT
    coins[i * 2] = out ? OUT : fix(run.at[i * 2])
    coins[i * 2 + 1] = out ? OUT : fix(run.at[i * 2 + 1])
  }
  const next: Rack = { ...rack, shot: (rack.shot + 1) & 255, coins, last: shot }
  const left = (side: 0 | 1) => {
    let count = 0
    for (let i = 1; i < COINS; i++) if (ownerOf(i) === side && !isOut(next, i)) count++
    return count
  }
  const giveBack = (coin: number) => {
    const [x, y] = roomInMiddle(next)
    coins[coin * 2] = x
    coins[coin * 2 + 1] = y
  }
  const own = run.pocketed.filter(coin => ownerOf(coin) === turn).length
  const foul = run.pocketed.includes(COINS)
  const queened = run.pocketed.includes(QUEEN)
  let words = ''

  if (foul) {
    // The striker went in: one of yours comes back, and so does the queen if you had just taken her.
    for (let i = COINS - 1; i > 0; i--) if (ownerOf(i) === turn && isOut(next, i)) {
      giveBack(i)
      break
    }
    words = 'striker in the pocket. one coin comes back'
  }
  if (queened || rack.queen === 'owed') {
    if (foul || (!own && !queened)) {
      giveBack(QUEEN)
      next.queen = 'board'
      if (!foul) words = 'not covered. the queen goes back'
    } else if (own) {
      next.queen = turn
      words = 'queen covered'
    } else {
      next.queen = 'owed'
      words = 'the queen. now cover her'
    }
  }
  for (const side of [turn, other]) {
    if (left(side)) continue
    if (next.queen === 'board' || next.queen === 'owed') {
      // Nobody may finish while the queen is still about.
      const last = side === 0 ? 1 : 10
      giveBack(last)
      if (next.queen === 'owed') {
        giveBack(QUEEN)
        next.queen = 'board'
      }
      words = 'queen first, then the last coin'
      continue
    }
    next.won = side
    break
  }
  const again = !foul && (own > 0 || queened)
  next.turn = next.won >= 0 || again ? turn : other
  if (next.won < 0 && !words) words = own > 1 ? `${own} in one` : own ? 'in. again' : run.pocketed.length ? 'that was theirs. kind of you' : ''
  return { rack: next, words }
}

/** The free spot nearest the middle for a coin that has to come back. */
function roomInMiddle({ coins }: Rack): [number, number] {
  for (let ring = 0; ring < 14; ring++) for (let i = 0; i < Math.max(1, ring * 6); i++) {
    const angle = (i / Math.max(1, ring * 6)) * Math.PI * 2
    const [x, y] = [fix(Math.cos(angle) * ring * COIN), fix(Math.sin(angle) * ring * COIN)]
    let free = true
    for (let k = 0; k < COINS && free; k++) free = Math.hypot(coins[k * 2] - x, coins[k * 2 + 1] - y) > COIN * 2
    if (free) return [x, y]
  }
  return [0, 0]
}

/** Plays a shot out in one go. */
export function playOut(rack: Rack, shot: Shot) {
  const run = strike(rack, shot)
  for (let i = 0; i < 240 * 20 && !run.done; i++) tick(run)
  run.done = true
  return settle(rack, shot, run)
}

export const coinsLeft = (rack: Rack, side: 0 | 1) => {
  let count = 0
  for (let i = 1; i < COINS; i++) if (ownerOf(i) === side && !isOut(rack, i)) count++
  return count
}

/** The regular: lines a coin up with a pocket the proper way, then talks while shooting. */
export function badShot(rack: Rack, random = Math.random): Shot {
  const { turn, coins } = rack
  let best: { place: number; angle: number; power: number } = { place: 0, angle: (random() - 0.5) * 0.7, power: 0.7 }
  let least = Infinity
  for (let tries = 0; tries < 60; tries++) {
    const coin = 1 + Math.floor(random() * (COINS - 1))
    if (isOut(rack, coin) || ownerOf(coin) !== turn) continue
    const pocket = [random() < 0.5 ? CORNER : -CORNER, random() < 0.5 ? CORNER : -CORNER]
    const [cx, cy] = [coins[coin * 2], coins[coin * 2 + 1]]
    const far = Math.hypot(pocket[0] - cx, pocket[1] - cy) || 1
    // Where the striker has to be when it touches the coin.
    const [gx, gy] = [cx - ((pocket[0] - cx) / far) * (COIN + STRIKER), cy - ((pocket[1] - cy) / far) * (COIN + STRIKER)]
    const place = freePlace(rack, random() * 2 - 1)
    const [sx, sy] = strikerAt(turn, place)
    const away = Math.hypot(gx - sx, gy - sy) || 1
    const straight = ((gx - sx) * (pocket[0] - cx) + (gy - sy) * (pocket[1] - cy)) / (away * far)
    if (straight < 0.25) continue
    const cost = away + far + (1 - straight) * 3 + random()
    if (cost > least) continue
    least = cost
    const way = turn === 0 ? 1 : -1
    best = { place, angle: Math.atan2((gx - sx) * way, -(gy - sy) * way), power: Math.min(1, 0.36 + (away + far) * 0.2) }
  }
  return fixShot({ ...best, place: freePlace(rack, best.place), angle: best.angle + (random() + random() - 1) * 0.09, power: best.power * (0.9 + random() * 0.25) })
}

// Travelling

const MARK = 0xca
export const CARROM_BYTES = 57
const QUEENS = ['board', 'owed', 0, 1] as const

export function packRack({ round, shot, turn, won, queen, coins, last }: Rack) {
  const bytes = new Uint8Array(CARROM_BYTES)
  const angle = last ? Math.round((last.angle / (Math.PI * 2)) * 65536) & 65535 : 0
  bytes.set([MARK, round >> 8, round & 255, shot, turn | ((won + 1) << 1) | (QUEENS.indexOf(queen) << 3) | (last ? 32 : 0),
    last ? Math.round(last.place * 100) + 100 : 0, angle >> 8, angle & 255, last ? Math.round(last.power * 250) : 0])
  let bit = 72
  for (let i = 0; i < COINS * 2; i++) {
    const value = coins[i] === OUT ? 1023 : Math.round(((coins[i] + 1) / 2) * 1020)
    for (let k = 9; k >= 0; k--, bit++) if ((value >> k) & 1) bytes[bit >> 3] |= 128 >> (bit & 7)
  }
  return bytes
}

/** Null for anything that isn't a carrom board. */
export function unpackRack(bytes: Uint8Array): Rack | null {
  if (bytes.length !== CARROM_BYTES || bytes[0] !== MARK || bytes[4] > 63 || ((bytes[4] >> 1) & 3) === 3 || bytes[5] > 200 || bytes[8] > 250) return null
  const coins = new Float64Array(COINS * 2)
  let bit = 72
  for (let i = 0; i < COINS * 2; i++) {
    let value = 0
    for (let k = 0; k < 10; k++, bit++) value = (value << 1) | ((bytes[bit >> 3] >> (7 - (bit & 7))) & 1)
    if (value > 1020 && value !== 1023) return null
    coins[i] = value === 1023 ? OUT : (value / 1020) * 2 - 1
  }
  for (let i = 0; i < COINS; i++) {
    if ((coins[i * 2] === OUT) !== (coins[i * 2 + 1] === OUT)) return null
    if (coins[i * 2] === OUT) continue
    if (Math.abs(coins[i * 2]) > 1 - COIN + 0.003 || Math.abs(coins[i * 2 + 1]) > 1 - COIN + 0.003) return null
  }
  const flags = bytes[4]
  const rack: Rack = {
    round: (bytes[1] << 8) | bytes[2], shot: bytes[3], turn: (flags & 1) as 0 | 1, won: (((flags >> 1) & 3) - 1) as Rack['won'], queen: QUEENS[(flags >> 3) & 3], coins,
    last: flags & 32 ? { place: (bytes[5] - 100) / 100, angle: (((bytes[6] << 8) | bytes[7]) / 65536) * Math.PI * 2, power: bytes[8] / 250 } : null,
  }
  if ((rack.queen === 'board') === isOut(rack, QUEEN)) return null
  if (rack.won < 0 ? !coinsLeft(rack, 0) || !coinsLeft(rack, 1) : coinsLeft(rack, rack.won as 0 | 1) > 0) return null
  return rack
}

const alike = (a: Rack, b: Rack) => a.turn === b.turn && a.won === b.won && a.queen === b.queen && a.coins.every((value, i) => Math.abs(value - b.coins[i]) < 0.02)

/** Whether a board heard from the other player should replace ours. One shot on, it has to be what that shot really does. */
export function believeRack(ours: Rack, theirs: Rack) {
  const rounds = (theirs.round - ours.round) & 0xffff
  if (rounds) return rounds < 0x8000
  const ahead = (theirs.shot - ours.shot) & 255
  if (ahead === 0 || ahead > 127 || ours.won >= 0) return false
  return ahead > 1 || (!!theirs.last && alike(playOut(ours, theirs.last).rack, theirs))
}
