import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ambientAt, CHIPS, GAP_MS, LEAD, SETLIST, SONG_MS } from '../../lib/ssn-live/setlist'
import { breathe, createRelay, DRIFT, fadeAt, fakeBeat, FADE, loudnessAt, mixAt, muffleAt, positionAt, REACH, RELAY, ROAMING, sideOf, steer } from '../../lib/ssn-world/music-clock'

test('everyone is at the same second of the song', () => {
  assert.equal(positionAt(105000, 100000), 5)
  assert.equal(positionAt(99000, 100000), -1)
})

test('small drift is left alone, middling drift is eased, large drift is a jump', () => {
  assert.deepEqual(steer(10, 10.03), { seek: null, rate: 1 })
  const behind = steer(10, 9.8)
  assert.equal(behind.seek, null)
  assert.ok(behind.rate > 1 && behind.rate <= 1 + DRIFT.bend)
  const ahead = steer(10, 10.3)
  assert.ok(ahead.rate < 1 && ahead.rate >= 1 - DRIFT.bend)
  assert.deepEqual(steer(10, 4), { seek: 10, rate: 1 })
  assert.deepEqual(steer(10, 12), { seek: 10, rate: 1 })
  assert.deepEqual(steer(-0.2, 3), { seek: 0, rate: 1 })
  assert.deepEqual(steer(NaN, 3), { seek: null, rate: 1 })
})

test('easing really does close the gap, and never overshoots into a wobble', () => {
  let have = 9.6
  let want = 10
  for (let i = 0; i < 400; i++) {
    const { seek, rate } = steer(want, have)
    assert.equal(seek, null)
    want += 0.05
    have += 0.05 * rate
  }
  assert.ok(Math.abs(want - have) <= DRIFT.ease + 1e-9)
  assert.ok(want >= have)
})

test('a song fades in and out and is silent outside itself', () => {
  assert.equal(fadeAt(-1, 30), 0)
  assert.equal(fadeAt(0, 30), 0)
  assert.equal(fadeAt(30, 30), 0)
  assert.equal(fadeAt(31, 30), 0)
  assert.equal(fadeAt(15, 30), 1)
  assert.equal(fadeAt(5, 0), 0)
  assert.equal(fadeAt(5, NaN), 0)
  let last = 0
  for (let t = 0; t <= FADE.in; t += 0.05) {
    const gain = fadeAt(t, 30)
    assert.ok(gain >= last && gain <= 1)
    last = gain
  }
  last = 1
  for (let t = 30 - FADE.out; t <= 30; t += 0.05) {
    const gain = fadeAt(t, 30)
    assert.ok(gain <= last + 1e-9 && gain >= 0)
    last = gain
  }
})

test('louder near the speakers, faint from across campus, nothing beyond', () => {
  assert.equal(loudnessAt(0), 1)
  assert.equal(loudnessAt(REACH.near), 1)
  let last = 1
  for (let d = REACH.near; d <= REACH.far + 50; d += 5) {
    const gain = loudnessAt(d)
    assert.ok(gain <= last + 1e-9 && gain >= 0, `at ${d}`)
    last = gain
  }
  assert.ok(loudnessAt(60) > 0.12 && loudnessAt(60) < 0.3)
  assert.ok(loudnessAt(150) > 0.03, 'still heard from the next building')
  assert.equal(loudnessAt(REACH.far), 0)
  assert.equal(loudnessAt(NaN), 0)
  assert.equal(loudnessAt(-3), 0)
  assert.equal(muffleAt(0), 19000)
  assert.ok(muffleAt(200) < 3000 && muffleAt(5000) >= 500)
})

test('the speakers sit on the side they are on', () => {
  // Looking north (z falls), something to the east is on the right.
  assert.ok(sideOf(20, 0, 0, -1) > 0.9)
  assert.ok(sideOf(-20, 0, 0, -1) < -0.9)
  assert.equal(Math.abs(sideOf(0, -20, 0, -1)), 0)
  assert.ok(sideOf(0, 20, 1, 0) > 0.9)
  assert.equal(sideOf(1, 0, 0, -1), 0)
  assert.equal(sideOf(20, 0, 0, 0), 0)
})

test('the lamps breathe: no jump is larger than a calm step, even on a steady thump', () => {
  let level = 0
  let largest = 0
  for (let i = 0; i < 600; i++) {
    const t = i / 60
    const next = breathe(level, fakeBeat(t), 1 / 60, 6, 3)
    largest = Math.max(largest, Math.abs(next - level))
    level = next
    assert.ok(level >= 0 && level <= 1)
  }
  assert.ok(largest < 0.1, `largest step ${largest}`)
  // A long frame must not overshoot.
  assert.ok(breathe(0, 1, 5) <= 1)
})

test('the setlist: about forty songs, no repeats, the lead artist first and at least every fourth', () => {
  assert.ok(SETLIST.length >= 38 && SETLIST.length <= 46)
  assert.equal(new Set(SETLIST).size, SETLIST.length)
  assert.ok(SETLIST.every(id => Number.isSafeInteger(id) && id >= 100000))
  assert.equal(SETLIST[0], 1725350747)
  assert.ok(LEAD.every(id => SETLIST.includes(id)))
  for (const known of [1725350747, 1751426200, 1825113661, 1881837853, 6804643315, 6824473553]) assert.ok(LEAD.includes(known))
  // Going round and round, any four in a row include one of his.
  for (let i = 0; i < SETLIST.length; i++) {
    const four = [0, 1, 2, 3].map(step => SETLIST[(i + step) % SETLIST.length])
    assert.ok(four.some(id => LEAD.includes(id)), `four from ${i}`)
  }
  assert.equal(CHIPS[0].name, 'sai abhyankkar')
  assert.deepEqual(CHIPS[0].picks, LEAD)
})

test('with nobody choosing, the clock alone picks the song, the same for everyone', () => {
  const slot = SONG_MS + GAP_MS
  const now = 1798464000000
  const a = ambientAt(now)
  assert.deepEqual(ambientAt(a.startedAt), a)
  assert.deepEqual(ambientAt(a.startedAt + slot - 1), a)
  const b = ambientAt(a.startedAt + slot)
  assert.equal(b.startedAt, a.startedAt + slot)
  assert.equal(SETLIST.indexOf(b.track), (SETLIST.indexOf(a.track) + 1) % SETLIST.length)
  assert.ok(now - a.startedAt >= 0 && now - a.startedAt < slot)
  assert.ok(SETLIST.includes(ambientAt(-5).track))
})

test('a relay speaker takes over while you are beside it, and hands back when you leave', () => {
  // Indoors and far from the theatre: silent on its own, heard through the room's speaker.
  assert.equal(mixAt(200, true, false, null).volume, 0)
  assert.deepEqual(mixAt(200, true, false, 0.8), { volume: 0.8, pan: 0, cut: RELAY.cut })
  assert.equal(mixAt(200, true, true, 0.1).volume, ROAMING)
  assert.equal(mixAt(200, true, false, 0).volume, 0)
  assert.equal(mixAt(20, false, false, 7).volume, 1)
  assert.equal(mixAt(20, false, false, NaN).volume, 0)
  // Back to null: the ordinary distance volume again.
  const outside = mixAt(60, false, false, null)
  assert.equal(outside.volume, loudnessAt(60))
  assert.equal(outside.cut, muffleAt(60))
  assert.ok(outside.pan > 0)
  assert.equal(mixAt(300, false, true, null).volume, ROAMING)
  assert.equal(mixAt(300, true, true, null).volume, ROAMING)
})

test('a relay nobody keeps reporting is forgotten within half a second', () => {
  const clock = { now: 100 }
  const relay = createRelay(() => clock.now)
  assert.equal(relay.read(), null)
  relay.set(0.7)
  assert.equal(relay.read(), 0.7)
  clock.now += 0.4
  assert.equal(relay.read(), 0.7)
  relay.set(0.5)
  clock.now += RELAY.stale + 0.01
  // The room failed or was disposed without saying so: the sound must not stay on.
  assert.equal(relay.read(), null)
  assert.equal(mixAt(200, true, false, relay.read()).volume, 0)
  relay.set(0.9)
  relay.set(null)
  assert.equal(relay.read(), null)
  relay.set(NaN)
  assert.equal(relay.read(), null)
})
