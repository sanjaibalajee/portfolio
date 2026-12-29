import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTalkKey } from '../../app/ssn/voice-join'

function setUp(status: 'off' | 'joining' | 'on' = 'on') {
  const clock = { now: 0 }
  const call = { status, latched: false, held: false, latch: (on: boolean) => void (call.latched = on), hold: (on: boolean) => void (call.held = on) }
  return { clock, call, key: createTalkKey(() => clock.now, () => call), open: () => call.latched || call.held }
}

test('a tap switches the mic on and another one switches it off', () => {
  const { clock, key, open } = setUp()
  for (const after of [true, false, true]) {
    key.down()
    clock.now += 120
    key.up()
    assert.equal(open(), after)
    clock.now += 1000
  }
})

test('holding it talks only while it is down, and leaves a mic that was on alone', () => {
  const { clock, call, key, open } = setUp()
  key.down()
  assert.ok(open(), 'at once')
  clock.now += 2000
  key.up()
  assert.ok(!open())
  call.latched = true
  key.down()
  clock.now += 2000
  key.up()
  assert.ok(open())
})

test('letting go of a key that was never pressed here, or in another window, switches nothing', () => {
  const { clock, key, open } = setUp()
  key.up()
  assert.ok(!open(), 'a u typed into the chat')
  key.down()
  clock.now += 50
  key.lost()
  key.up()
  assert.ok(!open())
})

test('without a call it says so, and the press that joins is not a switch as well', () => {
  const { call, key } = setUp('off')
  assert.equal(key.down(), false)
  Object.assign(call, { status: 'joining', latched: true })
  key.up()
  assert.equal(call.latched, true)
  assert.equal(key.down(), true)
  key.up()
  assert.equal(call.latched, true)
})
