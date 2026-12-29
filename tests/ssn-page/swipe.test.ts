import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { askSwipe, leaveBars, swipeNow, watchSwipe } from '../../app/ssn/swipe'

const heard = new EventTarget()
const marks = new Set<string>()
const added: { gone: boolean }[] = []
let typing = false
let panel = false
const orientation = Object.assign(new EventTarget(), { type: 'landscape-primary' })
Object.assign(globalThis, {
  window: Object.assign(heard, { innerHeight: 326, scrollY: 0, scrollTo: (_: number, y: number) => void (win.scrollY = y) }),
  screen: { width: 390, height: 844, orientation },
  matchMedia: () => Object.assign(new EventTarget(), { matches: false }),
  document: Object.assign(new EventTarget(), {
    fullscreenEnabled: false,
    querySelector: () => (panel ? {} : null),
    activeElement: { matches: () => typing },
    documentElement: { toggleAttribute: (name: string, on: boolean) => void (on ? marks.add(name) : marks.delete(name)) },
    createElement: () => {
      const made = { gone: false, style: {}, setAttribute() {}, remove() { made.gone = true } }
      return made
    },
    body: { append: (each: { gone: boolean }) => void added.push(each) },
  }),
})
const device = (userAgent: string) => Object.defineProperty(globalThis, 'navigator', { value: { userAgent, maxTouchPoints: 5 }, configurable: true })
const win = globalThis.window as unknown as { innerHeight: number; scrollY: number }
/** The phone settles at this height, having been scrolled this far. */
const settle = (t: { mock: { timers: { tick: (ms: number) => void } } }, height: number, scrolled = win.scrollY) => {
  Object.assign(win, { innerHeight: height, scrollY: scrolled })
  heard.dispatchEvent(new Event('resize'))
  t.mock.timers.tick(300)
}
beforeEach(() => {
  device('Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) Safari')
  typing = false
  panel = false
  marks.clear()
  added.length = 0
  orientation.type = 'landscape-primary'
})

test('a swipe that puts the bars away is all it takes, and nothing asks again in the middle of a game', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const stop = watchSwipe()
  settle(t, 326, 0)
  assert.deepEqual(swipeNow(), { open: true, bars: false })
  assert.ok(marks.has('data-swiping'), 'the page can be scrolled')
  settle(t, 390, 300)
  assert.deepEqual(swipeNow(), { open: false, bars: false })
  assert.ok(!marks.has('data-swiping'))
  settle(t, 326)
  assert.deepEqual(swipeNow(), { open: false, bars: true }, 'only the button')
  stop()
  assert.ok(added[0].gone)
})

test('a browser that keeps a strip of its own is let off, and turning alone is not a swipe', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const stop = watchSwipe()
  settle(t, 300, 0)
  settle(t, 326, 0)
  assert.ok(swipeNow().open, 'it grew, but nobody swiped')
  settle(t, 365, 200)
  assert.deepEqual(swipeNow(), { open: false, bars: false })
  stop()
})

test('bars that may stay do so through a turn, until the button is pressed', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const stop = watchSwipe()
  settle(t, 326, 0)
  leaveBars()
  assert.deepEqual(swipeNow(), { open: false, bars: true })
  orientation.type = 'portrait-primary'
  settle(t, 699)
  assert.deepEqual(swipeNow(), { open: false, bars: false })
  orientation.type = 'landscape-primary'
  settle(t, 326)
  assert.deepEqual(swipeNow(), { open: false, bars: true })
  askSwipe()
  assert.ok(swipeNow().open)
  stop()
})

test('turned upright and back, it asks again if the bars came back', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const stop = watchSwipe()
  settle(t, 390, 0)
  assert.ok(!swipeNow().open)
  orientation.type = 'portrait-primary'
  settle(t, 699)
  orientation.type = 'landscape-primary'
  settle(t, 326)
  assert.ok(swipeNow().open)
  stop()
})

test('asked again far down the page, there is page left to swipe', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const stop = watchSwipe()
  settle(t, 390, 1300)
  settle(t, 326)
  askSwipe()
  assert.equal(win.scrollY, 100)
  assert.ok(swipeNow().open)
  settle(t, 390, 400)
  assert.deepEqual(swipeNow(), { open: false, bars: false })
  stop()
})

test('a finger that stops halfway has not finished', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const touch = (type: string, touches: number) => heard.dispatchEvent(Object.assign(new Event(type), { touches: Array(touches) }))
  const stop = watchSwipe()
  settle(t, 326, 0)
  touch('touchstart', 1)
  settle(t, 350, 60)
  assert.ok(swipeNow().open)
  touch('touchend', 0)
  settle(t, 390, 200)
  assert.deepEqual(swipeNow(), { open: false, bars: false })
  settle(t, 350)
  assert.ok(swipeNow().bars, 'half a bar is still a bar')
  stop()
})

test('an open panel comes first, and the asking after it', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const stop = watchSwipe()
  panel = true
  settle(t, 326, 0)
  assert.ok(!swipeNow().open)
  panel = false
  t.mock.timers.tick(300)
  assert.ok(swipeNow().open)
  stop()
})

test('a phone says it was turned before it has the new size, and is not taken at its word', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const stop = watchSwipe()
  settle(t, 699, 0)
  assert.deepEqual(swipeNow(), { open: false, bars: false })
  settle(t, 390)
  assert.ok(!swipeNow().open)
  settle(t, 326)
  assert.ok(swipeNow().open, 'the bars were only on their way')
  stop()
})

test('turned with the bars already away, they get the button if those come back later', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const stop = watchSwipe()
  settle(t, 390, 0)
  for (let i = 0; i < 10; i++) t.mock.timers.tick(300)
  settle(t, 326)
  assert.deepEqual(swipeNow(), { open: false, bars: true })
  stop()
})

test('a keyboard is not a bar', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const stop = watchSwipe()
  settle(t, 390, 300)
  typing = true
  settle(t, 160)
  assert.deepEqual(swipeNow(), { open: false, bars: false })
  stop()
})

test('nobody else has their page made taller', () => {
  device('Mozilla/5.0 (Linux; Android 10; K) Chrome/143.0.0.0 Mobile Safari')
  watchSwipe()()
  assert.equal(added.length, 0)
})
