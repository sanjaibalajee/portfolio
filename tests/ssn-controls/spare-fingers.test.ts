import assert from 'node:assert/strict'
import { test } from 'node:test'
import { watchSpareFingers } from '../../app/ssn/press'

/** Just enough of a page: a button that counts its clicks and hears nothing else. */
class FakeButton {
  dataset: Record<string, string> = {}
  isConnected = true
  clicks = 0
  closest() {
    return this
  }
  contains(other: unknown) {
    return other === this
  }
  click() {
    this.clicks++
  }
}

function page() {
  const window = new EventTarget()
  Object.assign(globalThis, { window, Element: FakeButton, Node: FakeButton })
  const button = new FakeButton()
  const stop = watchSpareFingers()
  const send = (type: string, more: object = {}) => {
    const event = new Event(type, { cancelable: true })
    Object.defineProperty(event, 'target', { value: button })
    window.dispatchEvent(Object.assign(event, { pointerId: 2, pointerType: 'touch', isPrimary: false, clientX: 10, clientY: 10, ...more }))
  }
  return { button, send, stop }
}

test('a second finger presses a button, once', () => {
  const { button, send, stop } = page()
  send('pointerdown')
  assert.equal(button.clicks, 0)
  send('pointerup')
  send('pointerup')
  assert.equal(button.clicks, 1)
  stop()
  send('pointerdown')
  send('pointerup')
  assert.equal(button.clicks, 1)
})

test('the first finger, a mouse, a slide off and a lost finger are left alone', () => {
  const { button, send, stop } = page()
  const tries: [object, object][] = [[{ isPrimary: true }, {}], [{ pointerType: 'mouse' }, {}], [{}, { clientX: 60 }]]
  for (const [down, up] of tries) {
    send('pointerdown', down)
    send('pointerup', up)
  }
  send('pointerdown')
  send('pointercancel')
  send('pointerup')
  assert.equal(button.clicks, 0)
  stop()
})

test('a button that acts on the way down is not pressed again on the way up', () => {
  const { button, send, stop } = page()
  button.dataset.atOnce = ''
  send('pointerdown')
  send('pointerup')
  assert.equal(button.clicks, 0)
  stop()
})
