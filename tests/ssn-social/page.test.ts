import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as THREE from 'three'
import { AVATAR_PARTS, unpackAvatar } from '../../lib/ssn-live/avatar'
import { createBus, type Remote, type Stage } from '../../lib/ssn-world/stage'
import type { Campus } from '../../lib/ssn-world/types'
import type { World } from '../../lib/ssn-world'
import { pretendCampus } from './friends'

const NASTY = [
  '<img src=x onerror=alert(1)>', '<script>alert(1)</script>', '"><svg onload=alert(1)>', "javascript:alert('x')", '&lt;b&gt;', '{{constructor.constructor("alert(1)")()}}', '</div></body>',
  '\u202Egnp.exe\u202C', 'a'.repeat(140), 'Z\u0351\u0356\u0301\u0342algo',
]

const quiet = () => ({ style: {} as Record<string, string>, setAttribute() {}, remove() {}, appendChild() {}, addEventListener() {}, removeEventListener() {} })
Object.assign(globalThis, { document: { createElement: quiet, addEventListener() {}, removeEventListener() {} } })

/** Enough of a stage for the company system, with nothing solid on it but one wall. */
function pretendStage() {
  const player = {
    position: new THREE.Vector3(0, 0, 0), yaw: 0, pitch: 0, speed: 0, lift: 0, riding: null, view: 'first' as const, emote: -1, emoteAt: 0, enabled: true, pace: 1, seated: false, stick: { x: 0, y: 0 },
  }
  const camera = new THREE.PerspectiveCamera(62, 1.6, 0.15, 5000)
  camera.position.set(0, 1.62, 0)
  camera.updateMatrixWorld()
  const bus = createBus()
  const said: string[] = []
  bus.on('say', ({ text }) => void said.push(text))
  const campus = { roads: [], areas: [], buildings: [], trees: [], boundary: [] } as unknown as Campus
  const stage = {
    scene: new THREE.Scene(), camera, renderer: { domElement: { parentElement: null }, toneMappingExposure: 1 }, campus, tier: 'low', still: false, time: 0, now: Date.now, player, bus,
    air: { hour: 12, night: 0, rain: 0, wet: 0, cloud: 0, mist: 0, flash: 0 }, remotes: new Map<number, Remote>(), tags: [], offer() {},
    ground: { blocked: (x: number) => x > 40, isSolid: (x: number) => x > 40, isWild: () => true, heightAt: () => 0 },
    place([x, z]: [number, number], [lx, lz]: [number, number]) {
      player.position.set(x, 0, z)
      player.yaw = Math.atan2(x - lx, z - lz)
    },
  }
  return { stage: stage as unknown as Stage, player, said }
}
const remote = (id: number, name: string, x: number, z: number): Remote => ({ id, name, look: 0, position: new THREE.Vector3(x, 0, z), yaw: 0, speed: 0, riding: null, emote: -1, emoteAt: 0 })

async function meet() {
  const { createCompany } = await import('../../lib/ssn-world/company')
  const campus = pretendCampus()
  const me = campus.join(1, 'sleepy samosa')
  const other = campus.join(2, 'brave auto')
  other.person.at = { x: 0, z: -12 }
  const { stage, player, said } = pretendStage()
  stage.remotes.set(2, remote(2, 'brave auto', 0, -12))
  const company = createCompany(stage, { social: me })
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 30) {
      stage.time += 1 / 30
      company.update(1 / 30)
    }
  }
  return { campus, me, other, stage, player, said, company, run }
}

test('hostile text stays text, in the bubble and in the panel', async () => {
  const { company, other, run, stage } = await meet()
  const { default: People } = await import('../../app/ssn/social')
  for (const text of NASTY) {
    other.say(text, 'near')
    run(0.3)
    assert.equal(company.bubbles[0]?.text, text, 'the bubble is handed the plain string')
  }
  assert.equal(company.unread, NASTY.length)
  // With lines waiting, the panel opens on the chat.
  const page = renderToStaticMarkup(h(People, { world: { stage, company } as unknown as World, social: company.social, close() {}, open() {} }))
  assert.ok(page.includes('&lt;img src=x onerror=alert(1)&gt;'), 'shown as it was typed')
  assert.ok(!/<img|<script|onload=alert\(1\)>|<\/body>/.test(page.replaceAll('&lt;', '').replaceAll('&gt;', '')), 'and never as markup')
  assert.ok(page.includes('strangers can read'), 'the notice is there the first time')
  company.dispose?.()
})

test('nothing in these files writes markup', async () => {
  const { readFileSync, readdirSync } = await import('node:fs')
  const mine = [...readdirSync('app/ssn').filter(name => name.startsWith('social')).map(name => `app/ssn/${name}`), ...readdirSync('lib/ssn-world').filter(name => /^(company|common-room)/.test(name)).map(name => `lib/ssn-world/${name}`)]
  assert.ok(mine.length > 12)
  for (const file of mine) assert.ok(!/innerHTML|dangerouslySet|insertAdjacentHTML|document\.write|eval\(/.test(readFileSync(file, 'utf8')), file)
})

test('going to someone lands beside them, facing them, and says why when it cannot', async () => {
  const { company, player, other, said, stage, run } = await meet()
  assert.equal(company.goTo(2), '')
  run(1)
  const away = Math.hypot(player.position.x, player.position.z + 12)
  assert.ok(away > 1 && away < 4.5, `${away.toFixed(1)} m away`)
  const facing = Math.atan2(player.position.x - 0, player.position.z + 12)
  assert.ok(Math.abs(Math.sin(facing - player.yaw)) < 0.05, 'looking at them')
  assert.equal(company.hop, 0)

  other.setClosed(true)
  assert.match(company.goTo(2), /rather not/)
  other.setClosed(false)
  other.person.where = 'my room'
  assert.match(company.goTo(2), /own room/)
  other.person.where = 'campus'
  company.goTo(2)
  // They leave while the plane is in the air.
  player.position.set(0, 0, 30)
  company.goTo(2)
  other.leave()
  stage.remotes.delete(2)
  run(1.2)
  assert.match(said.at(-1)!, /left/)
  assert.match(company.goTo(77), /left/)
  company.dispose?.()
})

test('walking with someone keeps up, and any push of your own ends it', async () => {
  const { company, player, stage, run } = await meet()
  company.follow(2)
  assert.equal(company.following, 2)
  run(0.5)
  assert.ok(player.stick.y > 0.2, 'walking towards them')
  stage.remotes.get(2)!.position.set(0, 0, 0.5)
  run(0.5)
  assert.equal(player.stick.y, 0, 'close enough')
  player.stick.x = 1
  run(0.1)
  assert.equal(company.following, null)
  assert.equal(player.stick.x, 1, 'and your push is left alone')
  company.dispose?.()
})

test('muting hides their words, their distance and the way to them', async () => {
  const { company, other, run } = await meet()
  company.mute({ ref: 2000, name: 'brave auto' })
  other.say('can you hear me', 'all')
  run(0.2)
  assert.equal(company.bubbles.length, 0)
  assert.equal(company.unread, 0)
  assert.equal(company.neighbours()[0].metres, -1)
  assert.match(company.goTo(2), /muted/)
  company.dispose?.()
})

test('a report that never went out says so, and can be sent again', async () => {
  const { company, me, other, said, stage } = await meet()
  const { default: People } = await import('../../app/ssn/social')
  const show = () => renderToStaticMarkup(h(People, { world: { stage, company } as unknown as World, social: company.social, close() {}, open() {} }))
  const answers: ('sent' | 'too fast' | 'alone')[] = ['too fast', 'alone', 'sent', 'too fast', 'sent']
  const asked: unknown[] = []
  me.report = line => {
    me.mute(line.ref!)
    asked.push(line.id)
    return answers.shift()!
  }
  me.reportName = ref => {
    asked.push(ref)
    return answers.shift()!
  }
  other.say('something nasty', 'all')
  const [line] = me.lines()
  assert.equal(company.report(line), 'too fast')
  assert.ok(me.isMuted(2000), 'muted all the same')
  assert.match(said.at(-1)!, /muted for you, but not reported yet/)
  assert.ok(show().includes('send the report about brave auto again'))
  company.reportAgain(2000)
  assert.match(said.at(-1)!, /didn't get out/)
  assert.deepEqual(company.unsent.map(({ name }) => name), ['brave auto'])
  company.reportAgain(2000)
  assert.equal(said.at(-1), 'brave auto is reported, and muted for you')
  assert.ok(!show().includes('send the report'))
  company.reportName({ ref: 2000, name: 'brave auto' })
  assert.equal(company.unsent.length, 1)
  company.reportAgain(2000)
  assert.equal(said.at(-1), 'brave auto is reported for that name, and muted for you')
  assert.deepEqual(asked, [line.id, line.id, line.id, 2000, 2000])
  company.dispose?.()
})

test('words go when whoever said them goes, and never float over the next one with that name', async () => {
  const { createCompany } = await import('../../lib/ssn-world/company')
  const campus = pretendCampus()
  const [me, first] = [campus.join(1, 'sleepy samosa'), campus.join(2, 'brave auto')]
  const { stage } = pretendStage()
  let changed = () => {}
  me.onPeople = listener => ((changed = listener), () => {})
  const company = createCompany(stage, { social: me })
  const at = (time: number) => {
    stage.time = time
    company.update(1 / 30)
    return company.bubbles.map(({ key, text }) => [key, text])
  }
  stage.remotes.set(2, remote(2, 'brave auto', 0, -12))
  first.say('hi', 'all')
  assert.deepEqual(at(0.4), [[2000, 'hi']])
  first.leave()
  stage.remotes.delete(2)
  changed()
  assert.deepEqual(at(0.7), [])
  const second = campus.join(2, 'priya')
  second.person.ref = 9001
  stage.remotes.set(2, remote(2, 'priya', 2, -12))
  changed()
  assert.deepEqual(at(1), [])
  // Both at once, as when one leaves and the next arrives in the same message.
  first.say('hello', 'all')
  second.person.ref = 2000
  changed()
  assert.deepEqual(at(1.4), [[2000, 'hello']])
  second.person.ref = 9002
  changed()
  assert.deepEqual(at(1.6), [])
  company.dispose?.()
})

test('the panel makes sense alone, without a server, and with chat cut back or off', async () => {
  const { createCompany } = await import('../../lib/ssn-world/company')
  const { default: People } = await import('../../app/ssn/social')
  const { stage } = pretendStage()
  const company = createCompany(stage, undefined)
  const show = (social: unknown, world: object) => renderToStaticMarkup(h(People, { world: world as World, social: social as null, close() {}, open() {} }))
  const page = show(null, { stage, company })
  assert.ok(page.includes('just you today') && page.includes('go to the common room'))
  const mine = company.social.people().find(person => person.me)!.name
  assert.ok(page.indexOf(mine) > 0 && page.indexOf(mine) < page.indexOf('just you today') && page.includes('· you'), 'your own name comes first')
  assert.ok(show(null, { stage }).includes('out of reach'))
  for (const [mode, expected, missing] of [['phrases', 'chai?', 'placeholder="say something"'], ['off', 'chat is off for now', 'chai?']] as const) {
    const campus = pretendCampus()
    const social = Object.assign(campus.join(1, 'me'), { chat: mode })
    const cut = createCompany(pretendStage().stage, { social })
    campus.join(2, 'x').say('hi', 'all')
    const text = show(social, { stage, company: cut })
    assert.ok(text.includes(expected) && !text.includes(missing), mode)
    cut.dispose?.()
  }
  company.dispose?.()
})

test('a face for every choice in the outfit maker', async () => {
  const { Face } = await import('../../app/ssn/social-face')
  const plain = unpackAvatar(0)
  for (const part of ['skin', 'hair', 'hairColour', 'face', 'topColour', 'wear', 'costume'] as const) for (let i = 0; i < AVATAR_PARTS[part].length; i++) {
    const drawn = renderToStaticMarkup(h(Face, { avatar: { ...plain, [part]: i } }))
    assert.ok(drawn.length > 200 && !/undefined|NaN/.test(drawn), `${part} ${i}`)
  }
})

test('a keyboard is told from a toolbar and from zooming in', async () => {
  const { coveredBy } = await import('../../app/ssn/social-read')
  assert.equal(coveredBy(800, { height: 480, offsetTop: 0, scale: 1 }), 320)
  assert.equal(coveredBy(800, { height: 480, offsetTop: 40, scale: 1 }), 280)
  assert.equal(coveredBy(800, { height: 744, offsetTop: 0, scale: 1 }), 0)
  assert.equal(coveredBy(800, { height: 400, offsetTop: 0, scale: 2 }), 0)
  assert.equal(coveredBy(800, null), 0)
})

test('a hostel room is private in both directions', async () => {
  const { company, me, other, stage, player, run } = await meet()
  const { indoors } = await import('../../lib/ssn-world/interior-room')
  const { ROOM_ID } = await import('../../lib/ssn-world/dressing-plan')
  const about = () => company.neighbours()[0]
  run(0.1)
  assert.deepEqual([me.person.where, about().far], ['campus', '12 m'])

  // They go in. Even a stale figure or position on this side must not give them away.
  other.person.where = 'my room'
  assert.deepEqual([about().words, about().far, about().metres], ['in their own room', '', -1])
  assert.match(company.goTo(2), /own room/)
  assert.match(company.follow(2), /own room/)
  run(1)
  assert.deepEqual([player.position.x, player.position.z], [0, 0], 'nobody went anywhere')
  other.person.where = 'campus'

  try {
    indoors.id = ROOM_ID
    run(0.1)
    assert.equal(me.person.where, 'my room', 'going in is told to everyone')
    other.say('anyone in?', 'all')
    run(0.2)
    assert.equal(company.bubbles.length, 0, 'nothing floats about in here')
    assert.deepEqual([about().far, about().metres], ['', -1], 'and nobody is near')
    // Two people in "the same" room are still each in their own.
    other.person.where = 'my room'
    stage.remotes.get(2)!.position.copy(player.position)
    assert.match(company.goTo(2), /own room/)
    assert.equal(about().far, '')
  } finally {
    indoors.id = null
  }
  run(0.1)
  assert.equal(me.person.where, 'campus', 'and so is coming out')
  company.dispose?.()
})

test('you are the first row, by the name others know you by, with a way to change it and no way to visit yourself', async () => {
  const { company, stage } = await meet()
  const { default: People } = await import('../../app/ssn/social')
  const page = renderToStaticMarkup(h(People, { world: { stage, company } as unknown as World, social: company.social, close() {}, open() {} }))
  assert.ok(page.indexOf('sleepy samosa') > 0 && page.indexOf('sleepy samosa') < page.indexOf('brave auto'))
  assert.ok(page.includes('change your name') && page.includes('go to brave auto') && !page.includes('go to sleepy samosa'))
  assert.equal(page.split('sleepy samosa').length, 2, 'once only')
  company.dispose?.()
})
