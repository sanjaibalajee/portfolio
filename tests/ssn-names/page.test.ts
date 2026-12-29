/** Typed names on the page: real clients through the real server, and pages with no server at all. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CLOSE, nameOf, VERSION } from '../../lib/ssn-live/protocol'
import { encodeHello, encodeSilenced } from '../../lib/ssn-live/wire'
import { savedCalled, savedName, saveCalled, saveName, spare } from '../../lib/ssn-world/my-name'
import { browser, impostor, serve, world } from '../ssn/bench'
import { until, Visitor } from '../ssn/visitor'

/** A browser that writes things down. */
const page = () => {
  const { saved } = browser()
  Object.assign(localStorage, { setItem: (key: string, value: string) => void saved.set(key, value) })
}
const nameIn = (one: ReturnType<typeof world>) => one.live.social.people().find(({ me }) => me)?.name
const said = (one: ReturnType<typeof world>) => {
  const all: string[] = []
  one.bus.on('say', ({ text }) => void all.push(text))
  return all
}

test('what was typed on the way in is what the others see, and the second of a name is told so', async () => {
  page()
  const { base } = await serve({ chat: 'on' })
  saveCalled('Ravi')
  const a = world(`${base}?campus=ddddd`)
  await until(() => a.live.status === 'on' && nameIn(a) === 'Ravi')
  const b = world(`${base}?campus=ddddd`)
  const notices = said(b)
  await until(() => nameIn(b) === 'Ravi 2')
  assert.deepEqual(notices, ['there is a Ravi here already, so you are Ravi 2'])
  a.player.enabled = b.player.enabled = true
  await until(() => a.live.social.people().some(({ me, name, typed }) => !me && name === 'Ravi 2' && typed))
  b.live.social.say('good morning', 'all')
  const line = await until(() => a.live.social.lines()[0])
  assert.deepEqual([line.name, line.mine], ['Ravi 2', false])
  assert.equal(await until(() => b.live.social.lines()[0]?.mine), true)
})

test('changed later, and given up again', async () => {
  page()
  const { base } = await serve()
  const a = world(base)
  await until(() => a.live.status === 'on')
  const madeUp = nameIn(a)
  saveCalled('Priya')
  await until(() => nameIn(a) === 'Priya')
  saveCalled('')
  await until(() => nameIn(a) === madeUp)
})

test('something bad left in storage goes no further, and they are told', async () => {
  page()
  const { base } = await serve()
  saveCalled('admin')
  const a = world(base)
  const notices = said(a)
  await until(() => a.live.status === 'on' && notices.length)
  assert.match(notices[0], /^that name didn't go through, so you are \w+ \w+ for now$/)
  assert.equal(savedCalled(), '')
  assert.equal(nameIn(a), nameOf(a.live.me.name))
})

test('the name is never in the address', async () => {
  page()
  saveCalled('Ravishankar')
  const urls: string[] = []
  const { base } = await impostor((send, url) => {
    urls.push(url)
    send(encodeHello({ now: Date.now(), slot: 1, name: 3, ref: 3, look: 0, online: 1, chat: 0, people: [] }))
    send(encodeSilenced(1000))
  })
  const { live } = world(base)
  await until(() => live.status === 'on')
  assert.ok(urls.length && urls.every(url => !/ravi/i.test(url)))
})

test('a page from before typed names is turned away', async () => {
  const { base } = await serve()
  const old = new Visitor(base, 'fffff', { version: 4 })
  await until(() => old.closed)
  assert.deepEqual([VERSION > 4, old.bye, old.hello], [true, CLOSE.version, undefined])
})

test('alone, the name is still yours', async () => {
  page()
  saveCalled('Ravi')
  const alone = world('')
  assert.equal(nameIn(alone), 'Ravi')
})

test('a browser that keeps nothing still remembers until the page is closed', () => {
  const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => { throw new Error('blocked') } })
  try {
    const name = savedName()
    assert.equal(savedName(), name, 'the same one each time it is asked')
    saveName(7)
    saveCalled('Ravi')
    assert.deepEqual([savedName(), savedCalled(), spare.name], [7, 'Ravi', 7])
  } finally {
    Object.assign(spare, { name: null, called: '' })
    if (real) Object.defineProperty(globalThis, 'localStorage', real)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})
