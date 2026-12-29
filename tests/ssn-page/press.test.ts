import assert from 'node:assert/strict'
import test from 'node:test'
import { pressOnce, pressWhen } from '../../app/ssn/press'

const counted = () => {
  let count = 0
  return { handlers: pressOnce(() => void count++), count: () => count }
}

test('one tap acts once, on the way down', () => {
  const { handlers, count } = counted()
  handlers.onPointerDown({ button: 0 })
  assert.equal(count(), 1)
  handlers.onClick({ detail: 1 })
  assert.equal(count(), 1)
})

test('two quick taps act twice', () => {
  const { handlers, count } = counted()
  for (const detail of [1, 2]) {
    handlers.onPointerDown({ button: 0 })
    handlers.onClick({ detail })
  }
  assert.equal(count(), 2)
})

test('enter or space on the button acts once', () => {
  const { handlers, count } = counted()
  handlers.onClick({ detail: 0 })
  assert.equal(count(), 1)
})

test('a right click does nothing', () => {
  const { handlers, count } = counted()
  handlers.onPointerDown({ button: 2 })
  assert.equal(count(), 0)
})

test('the yellow button waits for the lift, except on a pitch', () => {
  let count = 0
  const add = () => void count++
  const [walking, playing] = [pressWhen(false, add), pressWhen(true, add)]
  walking.onPointerDown({ button: 0 })
  assert.equal(count, 0)
  walking.onClick({ detail: 1 })
  assert.equal(count, 1)
  // The shot that ends the match: the button has gone back to waiting by the time it is let go.
  playing.onPointerDown({ button: 0 })
  walking.onClick({ detail: 1 })
  assert.equal(count, 2)
  // Slid off, with no click to follow, and then tapped again.
  playing.onPointerDown({ button: 0 })
  walking.onPointerDown({ button: 0 })
  walking.onClick({ detail: 1 })
  assert.equal(count, 4)
  playing.onClick({ detail: 0 })
  assert.equal(count, 5)
})
