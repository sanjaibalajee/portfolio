import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createStick, dragStick, restStick, WALK } from '../../lib/ssn-world/controls-stick'
import { Fingers } from '../../lib/ssn-world/controls-fingers'

const REACH = 54

/** A stick at 100, 500 with the thumb this far from it. */
function pushed(dx: number, dy: number, follows = true) {
  const stick = createStick()
  restStick(stick, 100, 500)
  dragStick(stick, 100 + dx, 500 + dy, REACH, follows)
  return stick
}
const strength = ({ x, y }: { x: number; y: number }) => Math.hypot(x, y)

test('a thumb that only trembles goes nowhere', () => {
  assert.equal(strength(pushed(4, -4)), 0)
})

test('the further out, the faster, and only the edge runs', () => {
  let before = 0
  for (let far = 10; far < REACH * 0.88; far += 4) {
    const stick = pushed(0, -far)
    assert.ok(strength(stick) > before && strength(stick) <= WALK, `${far} px gives ${strength(stick)}`)
    assert.equal(stick.run, false)
    before = strength(stick)
  }
  assert.ok(strength(pushed(0, -REACH * 0.4)) < 0.25, 'a small push is a small step')
  assert.equal(pushed(0, -REACH).run, true)
  assert.equal(strength(pushed(0, -REACH)), 1)
})

test('up is forwards, and every way round is as strong', () => {
  for (let turn = 0; turn < 6.28; turn += 0.4) {
    const stick = pushed(Math.sin(turn) * 200, -Math.cos(turn) * 200)
    assert.ok(Math.abs(strength(stick) - 1) < 1e-9)
    assert.ok(Math.abs(Math.atan2(stick.x, stick.y) - Math.atan2(Math.sin(turn), Math.cos(turn))) < 1e-9)
  }
})

test('a run eases off a little later than it starts, so the edge never flickers', () => {
  const stick = pushed(REACH * 0.95, 0)
  dragStick(stick, 100 + REACH * 0.82, 500, REACH, true)
  assert.equal(stick.run, true)
  dragStick(stick, 100 + REACH * 0.7, 500, REACH, true)
  assert.equal(stick.run, false)
})

test('the ring follows a thumb that leaves it, so turning back answers at once', () => {
  const stick = pushed(200, 0)
  assert.equal(Math.round(stick.baseX), 100 + 200 - REACH)
  dragStick(stick, stick.baseX - 20, 500, REACH, true)
  assert.ok(stick.x < 0)
  assert.equal(pushed(200, 0, false).baseX, 100)
})

test('only pushing well past the top locks the run', () => {
  assert.equal(pushed(0, -REACH).lock, 0)
  assert.ok(pushed(0, -REACH * 1.4).lock < 1)
  assert.equal(pushed(0, -REACH * 1.8).lock, 1)
  assert.equal(pushed(REACH * 1.8, 0).lock, 0)
  assert.equal(pushed(0, REACH * 1.8).lock, 0)
})

function phone(width = 390, height = 844) {
  const got = { turned: 0, pinched: 0, twice: 0, locked: [] as boolean[] }
  const fingers = new Fingers({
    look: dx => got.turned += dx, pinch: by => got.pinched += by, stick: () => {}, twice: () => got.twice++, locked: on => got.locked.push(on),
  }, () => ({ width, height }))
  fingers.rest.x = 72
  fingers.rest.y = height - 78
  fingers.settle()
  /** Slides a finger there in a few steps. */
  const slide = (id: number, from: [number, number], to: [number, number], at = 1000) => {
    for (let i = 1; i <= 6; i++) fingers.move(id, from[0] + ((to[0] - from[0]) * i) / 6, from[1] + ((to[1] - from[1]) * i) / 6, at + i * 16)
  }
  return { fingers, got, slide }
}

test('one thumb walks while the other looks, and a third finger takes neither away', () => {
  const { fingers, got, slide } = phone()
  fingers.down(1, 90, 700, 0)
  slide(1, [90, 700], [90, 650])
  const ahead = fingers.stick.y
  assert.ok(ahead > 0.5)
  fingers.down(2, 320, 400, 1200)
  slide(2, [320, 400], [260, 400])
  const turned = got.turned
  assert.ok(turned < 0)
  fingers.down(3, 200, 300, 1500)
  slide(3, [200, 300], [280, 300])
  assert.equal(got.turned, turned)
  assert.equal(got.pinched, 0)
  fingers.up(3, 1700)
  assert.equal(fingers.stick.y, ahead)
  fingers.up(2, 1800)
  assert.equal(fingers.stick.y, ahead)
  fingers.up(1, 1900)
  assert.equal(fingers.stick.y, 0)
  assert.equal(fingers.holding, false)
})

test('locked, the run outlives the thumb until the stick is touched again', () => {
  const { fingers, got, slide } = phone()
  fingers.down(1, 90, 700, 0)
  slide(1, [90, 700], [90, 590])
  fingers.up(1, 1200)
  assert.equal(fingers.onwards, true)
  fingers.down(2, 300, 400, 1500)
  fingers.up(2, 1550)
  assert.equal(fingers.onwards, true, 'looking round leaves it on')
  fingers.down(3, 80, 740, 2000)
  assert.equal(fingers.onwards, false)
  assert.deepEqual(got.locked, [true, false])
})

test('a finger the browser took away lets go of the stick and never locks it', () => {
  const { fingers, slide } = phone()
  fingers.down(1, 90, 700, 0)
  slide(1, [90, 700], [90, 590])
  fingers.up(1, 1200, false)
  assert.equal(fingers.onwards, false)
  assert.equal(fingers.stick.y, 0)
  fingers.down(2, 90, 700, 1300)
  slide(2, [90, 700], [90, 640], 1300)
  fingers.sweep()
  assert.equal(fingers.stick.y, 0)
  assert.equal(fingers.holding, false)
  // It can still turn up late.
  fingers.move(2, 90, 600, 1500)
  fingers.up(2, 1510)
  assert.equal(fingers.stick.y, 0)
})

test('two fingers away from the stick pinch, and together from the start they do so anywhere', () => {
  const { fingers, got, slide } = phone()
  fingers.down(1, 150, 300, 0)
  fingers.down(2, 250, 300, 400)
  slide(2, [250, 300], [330, 300], 420)
  assert.ok(got.pinched < 0, 'apart is closer')
  fingers.clear()
  got.pinched = 0
  fingers.down(3, 80, 700, 3000)
  fingers.down(4, 170, 640, 3040)
  slide(4, [170, 640], [240, 600], 3050)
  assert.ok(got.pinched < 0)
  assert.equal(fingers.holding, false)
})

test('left-handed, the stick is on the right', () => {
  const { fingers } = phone()
  fingers.left = true
  assert.equal(fingers.takes(320, 700), true)
  assert.equal(fingers.takes(80, 700), false)
})

test('on a pitch only the ring itself steers, and during a dance nothing does', () => {
  const { fingers } = phone()
  assert.equal(fingers.takes(170, 560), true)
  fingers.tight = true
  assert.equal(fingers.takes(170, 560), false)
  assert.equal(fingers.takes(80, 760), true)
  fingers.off = true
  assert.equal(fingers.takes(80, 760), false)
})

test('two quick taps on one spot are heard once', () => {
  const { fingers, got } = phone()
  for (const at of [0, 180, 360]) {
    fingers.down(at + 1, 250, 400, at)
    fingers.up(at + 1, at + 60)
  }
  assert.equal(got.twice, 1)
})

test('a pinch across the edge of the stick is a pinch whichever finger lands first', () => {
  for (const flipped of [false, true]) {
    let pinched = 0
    const fingers = new Fingers({ look: () => {}, pinch: by => { pinched += Math.abs(by) }, stick: () => {}, twice: () => {}, locked: () => {} }, () => ({ width: 390, height: 844 }))
    const [near, far]: [number, number][] = [[170, 560], [230, 540]]
    const [first, second] = flipped ? [far, near] : [near, far]
    fingers.down(1, ...first, 0)
    fingers.down(2, ...second, 60)
    assert.equal(fingers.holding, false, `flipped: ${flipped}`)
    fingers.move(1, first[0] + (flipped ? 60 : -60), first[1], 90)
    fingers.move(2, second[0] + (flipped ? -60 : 60), second[1], 100)
    assert.ok(pinched > 0)
  }
})

test('a thumb that has begun to look round still leaves the stick to the other', () => {
  const fingers = new Fingers({ look: () => {}, pinch: () => {}, stick: () => {}, twice: () => {}, locked: () => {} }, () => ({ width: 390, height: 844 }))
  fingers.down(1, 330, 600, 0)
  fingers.down(2, 80, 760, 60)
  assert.equal(fingers.holding, true, 'too far apart for a pinch')
  fingers.clear()
  fingers.down(1, 230, 540, 0)
  fingers.move(1, 260, 540, 50)
  fingers.down(2, 170, 560, 90)
  assert.equal(fingers.holding, true, 'already looking')
})

test('a second tap counts from when it lands, so an unhurried one is still a double tap', () => {
  let twice = 0
  const fingers = new Fingers({ look: () => {}, pinch: () => {}, stick: () => {}, twice: () => twice++, locked: () => {} }, () => ({ width: 390, height: 844 }))
  const tap = (from: number, to: number) => {
    fingers.down(1, 240, 500, from)
    fingers.up(1, to)
  }
  tap(0, 80)
  tap(340, 480)
  assert.equal(twice, 1)
  tap(1000, 1080)
  tap(1400, 1450)
  assert.equal(twice, 1, 'too far apart')
})
