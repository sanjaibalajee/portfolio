import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CLIPS, Sound, type Clip } from '../../lib/ssn-world/sound'
import { FakeContext } from './helpers'

const context = new FakeContext()
context.sampleRate = 48000
const sound = new Sound(context as unknown as BaseAudioContext)
while (sound.bake());
const made = new Map([...context.waves].map(([buffer, { clip, data }]) => [clip, { data, rate: (buffer as { sampleRate: number }).sampleRate }] as const))
const LOOPS: Clip[] = ['noise', 'fountain', 'highway', 'patter', 'hum', 'roll']

/** Share of a clip's energy that gets through a sharp filter at 3 kHz. */
function sharp(data: Float32Array, rate: number) {
  let [all, high] = [0, 0]
  const k = Math.tan((Math.PI * 3000) / rate)
  const [a0, a1, a2] = [1 + Math.SQRT2 * k + k * k, 2 * (k * k - 1), 1 - Math.SQRT2 * k + k * k]
  let input = data
  // Twice over: 24 dB an octave.
  for (let pass = 0; pass < 2; pass++) {
    const out = new Float32Array(input.length)
    for (let i = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0; i < input.length; i++) {
      const y = (input[i] - 2 * x1 + x2 - a1 * y1 - a2 * y2) / a0
      ;[x2, x1, y2, y1] = [x1, input[i], y1, y]
      out[i] = y
    }
    input = out
  }
  for (let i = 0; i < data.length; i++) {
    all += data[i] ** 2
    high += input[i] ** 2
  }
  return high / all
}

test('every clip is made, and none is broken or too hot', () => {
  assert.equal(made.size, CLIPS.length)
  for (const [clip, { data }] of made) {
    const top = data.reduce((most, v) => Math.max(most, Math.abs(v)), 0)
    assert.ok(top > 0.3 && top <= 1, `${clip} peaks at ${top}`)
    assert.ok(data.every(Number.isFinite), clip)
  }
})

test('nothing is sharp: next to no energy above 3 kHz', () => {
  const over = [...made].filter(([clip, { data, rate }]) => clip !== 'noise' && sharp(data, rate) > 0.06).map(([clip, { data, rate }]) => `${clip} ${Math.round(100 * sharp(data, rate))}%`)
  assert.deepEqual(over, [])
})

test('one-shots start and end in silence, and loops meet without a step', () => {
  for (const [clip, { data }] of made) {
    if (clip === 'noise') continue
    if (LOOPS.includes(clip)) {
      let step = 0
      for (let i = 1; i < data.length; i++) step = Math.max(step, Math.abs(data[i] - data[i - 1]))
      assert.ok(Math.abs(data[0] - data[data.length - 1]) <= step, `${clip} clicks where it repeats`)
    } else {
      assert.ok(Math.abs(data[0]) < 0.05, `${clip} starts at ${data[0]}`)
      assert.ok(Math.abs(data[data.length - 1]) < 0.05, `${clip} ends at ${data[data.length - 1]}`)
    }
  }
})
