import assert from 'node:assert/strict'
import { test } from 'node:test'

type Listener = (event: unknown) => void
const heard = new Map<string, Listener>()
const dataset: Record<string, string | undefined> = {}
Object.assign(globalThis, {
  window: { addEventListener: (type: string, listener: Listener) => heard.set(type, listener) },
  document: { documentElement: { dataset } },
  screen: { width: 390, height: 844 },
  matchMedia: () => ({ matches: true }),
  Element: class {},
})
Object.defineProperty(globalThis, 'navigator', { value: { maxTouchPoints: 5 }, configurable: true })
const press = (key: string, code: string) => heard.get('keydown')?.({ isTrusted: true, target: null, key, code })

test('the back button of a phone, which says it is Escape, leaves the thumb buttons alone', async () => {
  const { watchHands } = await import('../../app/ssn/hands')
  const stop = watchHands()
  assert.equal(dataset.hands, 'touch')
  press('Escape', 'Escape')
  assert.equal(dataset.hands, 'touch')
  press('w', 'KeyW')
  assert.equal(dataset.hands, 'keys', 'a real keyboard still brings the letters out')
  stop()
})
