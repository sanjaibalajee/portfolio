import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import type { Social } from '../../lib/ssn-live/social'
import {
  BIRTHDAY_SHELF,
  BIRTHDAY_STAND,
  BIRTHDAY_TABLE,
  cleanBirthdayName,
  createBirthday,
  MAX_BIRTHDAY_NAME,
  packBirthday,
  PARTY_DURATION,
  unpackBirthday,
} from '../../lib/ssn-world/birthday'
import { TOWER } from '../../lib/ssn-world/places'
import type { Prompt, Stage, Tag } from '../../lib/ssn-world/stage'

function fakeStage(x: number, z: number) {
  let clock = 1_750_000_000_000
  const events: string[] = []
  const offers: Prompt[] = []
  const tags: Tag[] = []
  const stage = {
    scene: new THREE.Scene(),
    tier: 'mid' as const,
    still: false,
    time: 10,
    now: () => clock,
    player: {
      position: new THREE.Vector3(x, 0, z),
      yaw: 0,
      pitch: 0,
      speed: 0,
      lift: 0,
      riding: null,
      view: 'first' as const,
      emote: -1,
      emoteAt: 0,
      enabled: true,
      pace: 1,
      seated: false,
    },
    bus: {
      on: () => () => {},
      emit(type: string, detail?: unknown) {
        events.push(detail ? `${type}:${JSON.stringify(detail)}` : type)
      },
    },
    remotes: new Map(),
    tags,
    offer(prompt: Prompt) {
      offers.push(prompt)
    },
  } as unknown as Stage
  return {
    stage,
    events,
    offers,
    tags,
    advanceClock(ms: number) {
      clock += ms
    },
  }
}

function fakeSocial() {
  const shelf = new Map<number, Uint8Array>()
  const listeners: ((key: number, bytes: Uint8Array, from: number) => void)[] = []
  const muted = new Set<number>()
  const people = [
    { id: 1, ref: 101, name: 'alice', me: true, closed: false, where: 'campus' as const, at: { x: 0, z: 0 }, avatar: {} as never },
    { id: 2, ref: 102, name: 'bob', me: false, closed: false, where: 'campus' as const, at: { x: 0, z: 0 }, avatar: {} as never },
  ]
  const social = {
    together: true,
    people: () => people,
    isMuted: (ref: number | undefined) => (ref !== undefined ? muted.has(ref) : false),
    shelf: (key: number) => shelf.get(key) ?? null,
    setShelf(key: number, bytes: Uint8Array) {
      shelf.set(key, bytes.slice())
      return 'sent' as const
    },
    onShelf(listener: (key: number, bytes: Uint8Array, from: number) => void) {
      listeners.push(listener)
      return () => {}
    },
  } as unknown as Social
  return {
    social,
    shelf,
    muted,
    deliver(key: number, bytes: Uint8Array, from: number) {
      shelf.set(key, bytes.slice())
      for (const listener of listeners) listener(key, bytes, from)
    },
  }
}

test('birthday name cleaning and binary shelf packing round-trip cleanly', () => {
  assert.deepEqual(cleanBirthdayName('  Sanjai  '), { name: 'Sanjai', error: null })
  assert.deepEqual(cleanBirthdayName('   '), { name: '', error: null })
  assert.notEqual(cleanBirthdayName('a'.repeat(MAX_BIRTHDAY_NAME + 1)).error, null)
  assert.notEqual(cleanBirthdayName('https://example.com').error, null)

  const now = 1_750_000_000_000
  const packed = packBirthday({ stage: 'lit', name: 'Aarav', startedAt: now, pops: 3 })
  assert.ok(packed.length <= 64)
  assert.deepEqual(unpackBirthday(packed, now + 5000), {
    stage: 'lit',
    name: 'Aarav',
    startedAt: now,
    pops: 3,
  })

  // Multi-byte UTF-8 name is truncated cleanly without broken code points.
  const tamil = packBirthday({ stage: 'cut', name: 'தமிழ் பிறந்தநாள் வாழ்த்துகள்', startedAt: now, pops: 1 })
  assert.ok(tamil.length <= 40)
  const unpacked = unpackBirthday(tamil, now + 1000)
  assert.ok(unpacked && unpacked.stage === 'cut' && !unpacked.name.includes('\ufffd'))

  // Expired celebrations unpack as null.
  assert.equal(unpackBirthday(packed, now + (PARTY_DURATION + 5) * 1000), null)
  assert.equal(unpackBirthday(packBirthday(null), now), null)
})

test('birthday celebration offers prompts in Vama Sundari Park, cycles stages, syncs on shelf 7, and cleans up', () => {
  const { stage, events, offers, tags, advanceClock } = fakeStage(BIRTHDAY_STAND.at[0], BIRTHDAY_STAND.at[1])
  const { social, shelf } = fakeSocial()
  const birthday = createBirthday(stage, { social: () => social })

  birthday.update(0.016)
  assert.equal(birthday.nearPark(), true)
  assert.equal(offers[0]?.text, 'celebrate a birthday')

  // Far from Vama Sundari Park: no birthday prompt is offered.
  stage.player.position.set(TOWER[0] + 120, 0, TOWER[1] + 120)
  offers.length = 0
  birthday.update(0.016)
  assert.equal(birthday.nearPark(), false)
  assert.equal(offers.length, 0)

  // Move right beside the birthday table on the Clock Tower terrace and start the party.
  stage.player.position.set(BIRTHDAY_TABLE[0] + 1.5, 2.7, BIRTHDAY_TABLE[1])
  assert.deepEqual(birthday.start('Priya'), { ok: true })
  assert.equal(birthday.active?.stage, 'lit')
  assert.ok(stage.scene.getObjectByName('birthday-vama-sundari'))
  assert.ok(events.includes('birthday'))
  assert.ok(shelf.has(BIRTHDAY_SHELF))

  offers.length = 0
  tags.length = 0
  birthday.update(0.016)
  assert.equal(offers[0]?.text, 'blow out the candles')
  assert.equal(tags[0]?.text, 'happy birthday, Priya')

  // Blow out candles -> cut cake -> pop confetti.
  birthday.advance()
  assert.equal(birthday.active?.stage, 'blown')
  offers.length = 0
  birthday.update(0.016)
  assert.equal(offers[0]?.text, 'cut the cake')

  birthday.advance()
  assert.equal(birthday.active?.stage, 'cut')
  offers.length = 0
  birthday.update(0.016)
  assert.equal(offers[0]?.text, 'grab a slice & pop confetti')

  birthday.advance()
  assert.equal(birthday.active?.pops, 1)

  // After 5 minutes the party automatically clears its 3D meshes.
  advanceClock((PARTY_DURATION + 2) * 1000)
  birthday.update(0.016)
  assert.equal(birthday.active, null)
  assert.equal(stage.scene.getObjectByName('birthday-vama-sundari'), undefined)
  birthday.dispose?.()
})

test('second visitor sees synced birthday party on join and ignores muted senders', () => {
  const { stage } = fakeStage(BIRTHDAY_STAND.at[0], BIRTHDAY_STAND.at[1])
  const { social, muted, deliver } = fakeSocial()
  const birthday = createBirthday(stage, { social: () => social })
  const current = () => birthday.active

  birthday.update(0.016)
  assert.equal(current(), null)

  // Bob starts a birthday party for Rahul on shelf 7.
  deliver(BIRTHDAY_SHELF, packBirthday({ stage: 'lit', name: 'Rahul', startedAt: stage.now(), pops: 0 }), 2)
  assert.equal(current()?.name, 'Rahul')
  assert.equal(current()?.stage, 'lit')

  // Muting Bob causes further shelf updates from Bob to be ignored.
  muted.add(102)
  deliver(BIRTHDAY_SHELF, packBirthday({ stage: 'cut', name: 'Rahul', startedAt: stage.now(), pops: 2 }), 2)
  assert.equal(current()?.stage, 'lit')
  birthday.dispose?.()
})
