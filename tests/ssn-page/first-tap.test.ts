import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { LISTEN, pressedEarly } from '../../app/ssn/first-tap'

test('a press before the page is ready is remembered once, and later ones are left to the page', () => {
  const page: { ssnWalk?: boolean } = {}
  let press = () => {}
  new Function('window', 'addEventListener', LISTEN)(page, (type: string, listener: () => void) => type === 'submit' && (press = listener))
  press()
  press()
  assert.equal(pressedEarly(page), true)
  assert.equal(pressedEarly(page), false)
  press()
  assert.equal(pressedEarly(page), false)
})

test('the way in never sends the browser anywhere, or a friend\'s link would lose its code', () => {
  const intro = readFileSync(new URL('../../app/ssn/intro.tsx', import.meta.url), 'utf8')
  assert.deepEqual(intro.match(/<form [^>]*?className/g), ['<form method="dialog" className'])
})
