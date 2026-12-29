import assert from 'node:assert/strict'
import test from 'node:test'
import {
  badShot, believeRack, COIN, coinsLeft, COINS, fixShot, freePlace, freshRack, isOut, OUT, packRack, playOut, QUEEN, strike, strikerAt, STRIKER, unpackRack, roll, settle, type Rack,
} from '../../lib/ssn-world/common-room-carrom'

const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
/** A nearly empty board with the coins given, everything else pocketed. */
const only = (turn: 0 | 1, queen: Rack['queen'], coins: Record<number, [number, number]>): Rack => {
  const rack = { ...freshRack(1, turn), queen, coins: new Float64Array(COINS * 2).fill(OUT) }
  for (const [coin, [x, y]] of Object.entries(coins)) rack.coins.set([x, y], Number(coin) * 2)
  return rack
}
/** Straight at a coin sitting in front of the far left pocket, from `place`. */
const aim = (rack: Rack, x: number, y: number, place = 0) => {
  const [sx, sy] = strikerAt(rack.turn, place)
  const way = rack.turn === 0 ? 1 : -1
  return fixShot({ place, angle: Math.atan2((x - sx) * way, -(y - sy) * way), power: 0.6 })
}

test('the opening has nineteen coins with room between them', () => {
  const { coins } = freshRack(0)
  for (let i = 0; i < COINS; i++) for (let j = i + 1; j < COINS; j++) {
    assert.ok(Math.hypot(coins[i * 2] - coins[j * 2], coins[i * 2 + 1] - coins[j * 2 + 1]) > COIN * 1.98, `${i} and ${j}`)
  }
})

test('two regulars always finish a board, inside the rules', () => {
  const next = dice(5)
  for (let game = 0; game < 6; game++) {
    let rack = freshRack(game, (game % 2) as 0 | 1)
    let shots = 0
    for (; rack.won < 0 && shots < 900; shots++) {
      const shot = badShot(rack, next)
      assert.deepEqual(fixShot(shot), shot)
      const { rack: after } = playOut(rack, shot)
      for (let i = 0; i < COINS * 2; i++) assert.ok(after.coins[i] === OUT || Math.abs(after.coins[i]) <= 1)
      const heard = unpackRack(packRack(after))
      assert.ok(heard, 'travels')
      assert.ok(believeRack(rack, heard))
      assert.ok(!believeRack(heard, rack))
      rack = heard
    }
    assert.ok(rack.won >= 0, `game ${game} finished in ${shots} shots`)
    assert.equal(coinsLeft(rack, rack.won as 0 | 1), 0)
    assert.ok(rack.queen === 0 || rack.queen === 1)
  }
})

test('the frame rate does not change where the coins stop', () => {
  const rack = freshRack(1)
  const shot = fixShot({ place: 0.2, angle: -0.08, power: 1 })
  const whole = playOut(rack, shot).rack
  for (const beat of [1 / 60, 1 / 24, 0.2]) {
    const run = strike(rack, shot)
    for (let i = 0; i < 3000 && !run.done; i++) roll(run, beat)
    assert.deepEqual(settle(rack, shot, run).rack.coins, whole.coins)
  }
})

test('pocketing your own coin gives you another go, theirs does not', () => {
  const mine = only(0, 1, { 1: [-0.8, -0.8], 2: [0.4, 0], 10: [0.4, 0.3] })
  const good = playOut(mine, aim(mine, -0.8, -0.8))
  assert.ok(isOut(good.rack, 1))
  assert.equal(good.rack.turn, 0)
  const theirs = only(0, 1, { 10: [-0.8, -0.8], 2: [0.4, 0], 11: [0.4, 0.3] })
  const kind = playOut(theirs, aim(theirs, -0.8, -0.8))
  assert.ok(isOut(kind.rack, 10))
  assert.equal(kind.rack.turn, 1)
})

test('the queen has to be covered, and nobody finishes without her', () => {
  const taken = only(0, 'board', { [QUEEN]: [-0.8, -0.8], 1: [0.4, 0], 2: [0.5, 0.2], 10: [0.4, 0.3] })
  const owed = playOut(taken, aim(taken, -0.8, -0.8)).rack
  assert.equal(owed.queen, 'owed')
  assert.equal(owed.turn, 0)
  const missed = playOut(owed, fixShot({ place: -1, angle: 0, power: 0.1 })).rack
  assert.equal(missed.queen, 'board')
  assert.ok(!isOut(missed, QUEEN))
  assert.equal(missed.turn, 1)
  const early = only(0, 'board', { [QUEEN]: [0.3, 0], 1: [-0.8, -0.8], 10: [0.4, 0.3] })
  const refused = playOut(early, aim(early, -0.8, -0.8)).rack
  assert.equal(refused.won, -1)
  assert.equal(coinsLeft(refused, 0), 1)
  const last = only(0, 1, { 1: [-0.8, -0.8], 10: [0.4, 0.3] })
  assert.equal(playOut(last, aim(last, -0.8, -0.8)).rack.won, 0)
})

test('pocketing the striker costs a coin and the turn', () => {
  const rack = only(0, 1, { 2: [0.4, 0], 10: [0.4, 0.3] })
  const { rack: after } = playOut(rack, aim(rack, -0.925, -0.925))
  assert.equal(after.turn, 1)
  assert.equal(coinsLeft(after, 0), 2)
})

test('the striker is never put down on top of a coin', () => {
  const next = dice(3)
  for (let i = 0; i < 2000; i++) {
    const rack = only((i % 2) as 0 | 1, 0, {})
    for (let coin = 1; coin < 6; coin++) rack.coins.set([next() * 1.8 - 0.9, (next() < 0.5 ? 0.7 : -0.7) + (next() - 0.5) * 0.1], coin * 2)
    const [x, y] = strikerAt(rack.turn, freePlace(rack, next() * 2 - 1))
    // Five is as many as always leave a gap.
    for (let coin = 1; coin < 6; coin++) assert.ok(Math.hypot(rack.coins[coin * 2] - x, rack.coins[coin * 2 + 1] - y) > COIN + STRIKER)
  }
})

test('nonsense and impossible shots are turned away', () => {
  const next = dice(11)
  const rack = freshRack(4)
  for (let i = 0; i < 20000; i++) {
    const bytes = i % 2 ? packRack(rack) : new Uint8Array(57)
    for (let k = 0; k < (i % 2 ? 4 : 57); k++) bytes[Math.floor(next() * 57)] = Math.floor(next() * 256)
    const heard = unpackRack(bytes)
    if (heard && i % 50 < 2) playOut(heard, fixShot({ place: 0, angle: 0.1, power: 1 }))
  }
  const cheat = { ...playOut(rack, badShot(rack, next)).rack, coins: rack.coins.slice() }
  for (let coin = 1; coin < 9; coin++) cheat.coins.set([OUT, OUT], coin * 2)
  const heard = unpackRack(packRack(cheat))
  assert.ok(heard && !believeRack(rack, heard))
})
