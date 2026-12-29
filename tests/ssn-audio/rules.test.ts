import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CLIPS } from '../../lib/ssn-world/sound'
import { CEILING, FAMILIES, familyOf, Gate, LIMIT, soften, TRIM, type FamilyName } from '../../lib/ssn-world/sound-rules'

test('a sound is not repeated before its gap is up', () => {
  for (const name of Object.keys(FAMILIES) as FamilyName[]) {
    const gate = new Gate(20)
    const { gap } = FAMILIES[name]
    assert.ok(gate.enter(name, 10), name)
    gate.leave(name)
    assert.ok(!gate.enter(name, 10 + gap * 0.9), name)
    assert.ok(gate.enter(name, 10 + gap * 1.01), name)
  }
})

test('only so many of a kind, and so many altogether, at once', () => {
  const gate = new Gate(3)
  assert.ok(gate.enter('ball', 0) && gate.enter('ball', 1) && gate.enter('ball', 2))
  assert.ok(!gate.enter('step', 3), 'all three voices are taken')
  gate.leave('ball')
  assert.ok(gate.enter('step', 3))
  const wide = new Gate(20)
  assert.ok(wide.enter('horn', 0))
  assert.ok(!wide.enter('horn', 100), 'the first horn is still sounding')
  wide.leave('horn')
  assert.ok(wide.enter('horn', 100))
})

test('every one-shot has a family of its own choosing', () => {
  const beds = ['noise', 'fountain', 'highway', 'patter', 'hum', 'roll']
  for (const clip of CLIPS) if (!beds.includes(clip) && clip !== 'bell') assert.notEqual(familyOf(clip), 'bell', clip)
})

test('nothing comes out louder than the ceiling, and quiet things are not touched', () => {
  assert.equal(soften(0.3), 0.3)
  assert.ok(20 * Math.log10(CEILING) < -3)
  let last = -2
  for (let x = -4; x <= 4; x += 0.01) {
    const y = soften(x)
    assert.ok(Math.abs(y) <= CEILING && y >= last)
    last = y
  }
  // What the browser adds on its own is taken off again.
  const added = -LIMIT.threshold * (1 - 1 / LIMIT.ratio) * 0.6
  assert.ok(Math.abs(20 * Math.log10(TRIM) + added) < 1e-9)
})
