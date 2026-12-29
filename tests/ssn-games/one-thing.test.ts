/** One thing at a time: a semester and a game never run together, and nobody loses either to one press. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as THREE from 'three'
import { racing, stop, wayOut } from '../../app/ssn/doing'
import { NUDGES } from '../../lib/ssn-live/protocol'
import type { Person, Social } from '../../lib/ssn-live/social'
import type { World } from '../../lib/ssn-world'
import { createGames } from '../../lib/ssn-world/games'
import { createBus, type Player, type Stage } from '../../lib/ssn-world/stage'

const campus = JSON.parse(readFileSync('public/ssn/campus.json', 'utf8'))

/** A page with nobody else on it but one person who can ask for a game, and a semester that is on or off. */
function page() {
  let now = 1_800_000_000_000
  const state = { semester: false, match: false }
  const said: string[] = []
  const bus = createBus()
  bus.on('say', ({ text }) => said.push(text))
  const player = { position: new THREE.Vector3(), yaw: 0, pitch: 0, speed: 0, lift: 0, riding: null, view: 'first', emote: -1, emoteAt: 0, enabled: true, pace: 1, seated: false } as unknown as Player
  const stage = {
    scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), campus, tier: 'low', still: false, time: 0, now: () => now, player, bus, remotes: new Map(), tags: [],
    air: { night: 0, hour: 12 }, offer() {}, ground: { blocked: () => false, isSolid: () => false, isWild: () => true, heightAt: () => 0 },
    place: ([x, z]: [number, number]) => void player.position.set(x, 0, z),
  } as unknown as Stage
  let nudge = (from: Person, kind: number) => void [from, kind]
  const social = {
    together: false, now: () => now, people: () => [], shelf: () => null, setShelf: () => 'alone', onPeople: () => () => {}, onShelf: () => () => {},
    onNudge(listener: typeof nudge) {
      nudge = listener
      return () => {}
    },
  } as unknown as Social
  const games = createGames(stage, () => social, { studying: () => state.semester, busy: () => state.match, before: () => void (state.semester = false) })
  const step = (seconds: number) => {
    for (let left = seconds; left > 1e-6; left -= 1 / 30) {
      now += 1000 / 30
      stage.time += 1 / 30
      games.update(1 / 30)
    }
  }
  step(0.5)
  const world = { games, stage, walker: player, sports: {}, traffic: {}, interior: {}, late: { state: () => 'on' } } as unknown as World
  return { games, stage, state, said, step, world, race: () => nudge({ id: 5, name: 'kaapi crow' } as Person, NUDGES.indexOf('race me')) }
}
const toTheRace = ({ games, step }: ReturnType<typeof page>) => {
  games.begin('race')
  for (let i = 0; i < 40 && games.session.round?.phase !== 'play'; i++) step(0.5)
  assert.equal(games.session.round?.phase, 'play')
}

test('one press never ends a race, and a second soon after does', () => {
  const it = page()
  toTheRace(it)
  it.games.out()
  assert.ok(it.games.view(), 'still racing')
  assert.equal(it.said.at(-1), 'once more to leave the race')
  it.step(1)
  it.games.out()
  assert.equal(it.games.view(), null)
})

test('a second press long after the first only asks again', () => {
  const it = page()
  toTheRace(it)
  it.games.out()
  it.step(5)
  it.games.out()
  assert.ok(it.games.view(), 'still racing')
  it.games.out()
  assert.equal(it.games.view(), null)
})

test('other games are left at once, and so is a race nobody has lined up for yet', () => {
  const it = page()
  it.games.begin('panic')
  it.step(8)
  it.games.out()
  assert.equal(it.games.view(), null)
  it.games.begin('race')
  assert.equal(it.games.session.round?.phase, 'gather')
  it.games.out()
  assert.equal(it.games.view(), null)
})

test('getting off in a race goes by the same rule and says what it does', () => {
  const it = page()
  let parked = 0
  Object.assign(it.world.traffic, { rides: { park: () => void parked++ } })
  assert.equal(wayOut(it.world, 'ride'), 'get off')
  toTheRace(it)
  Object.assign(it.stage.player, { riding: 'cycle' })
  assert.ok(racing(it.world))
  assert.equal(wayOut(it.world, 'ride'), 'leave')
  stop(it.world)
  assert.ok(it.games.view(), 'still racing')
  stop(it.world)
  assert.equal(it.games.view(), null)
  assert.equal(parked, 0)
})

test('starting a game in the middle of a semester asks first', () => {
  const it = page()
  let go: (() => void) | null = null
  it.games.askFirst(next => void (go = next))
  it.state.semester = true
  assert.equal(it.games.begin('lock'), false)
  assert.ok(go, 'somebody was asked')
  assert.ok(it.state.semester, 'and the semester goes on meanwhile')
  assert.equal(it.games.view(), null)
  ;(go as () => void)()
  assert.ok(it.games.view(), 'the game is on')
  assert.equal(it.state.semester, false, 'and the semester is not')
})

test('without a semester nobody is asked anything', () => {
  const it = page()
  it.games.askFirst(() => assert.fail('asked'))
  assert.equal(it.games.begin('lock'), true)
})

test('an invitation comes up during a semester, and saying yes asks first', () => {
  const it = page()
  let asked = 0
  it.games.askFirst(() => void asked++)
  it.state.semester = true
  it.race()
  it.step(0.5)
  assert.equal(it.games.invite?.game, 'race')
  it.games.answer(true)
  assert.equal(asked, 1)
  assert.equal(it.games.view(), null)
  assert.ok(it.state.semester)
})

test('nobody is invited out of a cricket match', () => {
  const it = page()
  it.state.match = true
  it.race()
  it.step(0.5)
  assert.equal(it.games.invite, null)
})
