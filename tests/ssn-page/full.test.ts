import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { fullOnEntry, fullWay, goFull, isFull, isUpright, leaveFull, savedFull, saveFull } from '../../app/ssn/full'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1'
const CHROME_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.0.0 Mobile/15E148 Safari/604.1'
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36'

let mode = ''
let refuse = false
let asked: unknown[] = []
let turned: string[] = []
let lockable = true
const glass = { width: 390, height: 844, orientation: { type: 'portrait-primary', async lock(to: string) {
  if (!lockable) throw new Error('not here')
  turned.push(to)
} } as { type: string; lock: (to: string) => Promise<void> } | undefined }
const root = {
  async requestFullscreen(options: unknown) {
    asked.push(options)
    if (refuse) throw new TypeError('not from a tap')
    page.fullscreenElement = root
  },
}
class HTMLElement {}
const page = { activeElement: null, querySelectorAll: () => [], fullscreenEnabled: false, fullscreenElement: null as unknown, documentElement: root, async exitFullscreen() { page.fullscreenElement = null } }
const kept = new Map<string, string>()
Object.assign(globalThis, {
  document: page,
  HTMLElement,
  screen: glass,
  matchMedia: (query: string) => ({ matches: !!mode && query.includes(mode) }),
  localStorage: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) },
})
const on = (userAgent: string, more: { standalone?: boolean; enabled?: boolean } = {}) => {
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent, maxTouchPoints: 5, standalone: more.standalone }, configurable: true })
  page.fullscreenEnabled = !!more.enabled
}
beforeEach(() => {
  mode = ''
  refuse = false
  asked = []
  turned = []
  lockable = true
  Object.assign(glass, { width: 390, height: 844 })
  page.fullscreenElement = null
  kept.clear()
})

test('android is asked, an iphone is swiped, and an app has nothing left to do', () => {
  on(ANDROID, { enabled: true })
  assert.equal(fullWay(), 'ask')
  for (const browser of [IPHONE, CHROME_IOS]) {
    on(browser)
    assert.equal(fullWay(), 'swipe')
    on(browser, { standalone: true })
    assert.equal(fullWay(), null)
  }
  on(ANDROID)
  assert.equal(fullWay(), null, 'inside another app that will not allow it')
})

test('the whole document goes full screen, once, and comes back', async () => {
  on(ANDROID, { enabled: true })
  assert.equal(await goFull(), true)
  assert.equal(await goFull(), true)
  assert.deepEqual(asked, [{ navigationUI: 'hide' }])
  assert.ok(isFull())
  await leaveFull()
  assert.ok(!isFull())
})

test('a browser that says no is no reason to stop', async t => {
  t.mock.method(console, 'warn', () => {})
  on(ANDROID, { enabled: true })
  refuse = true
  assert.equal(await goFull(), false)
  assert.ok(!isFull())
})

test('opened from its icon it is full already, and asks for nothing', async () => {
  on(ANDROID, { enabled: true })
  mode = 'fullscreen'
  assert.ok(isFull())
  assert.equal(fullWay(), null, 'and offers no switch that would do nothing')
  await goFull()
  assert.equal(asked.length, 0)
})

test('a phone is turned on its side with it, where that is allowed, and a tablet is left alone', async () => {
  on(ANDROID, { enabled: true })
  await goFull()
  assert.deepEqual(turned, ['landscape'])
  lockable = false
  assert.equal(await goFull(), true, 'full screen all the same')
  lockable = true
  Object.assign(glass, { width: 800, height: 1280 })
  await goFull()
  assert.deepEqual(turned, ['landscape'])
})

test('only a phone held upright is asked to turn', () => {
  on(IPHONE)
  const { orientation } = glass
  assert.ok(isUpright())
  orientation!.type = 'landscape-primary'
  assert.ok(!isUpright())
  orientation!.type = 'portrait-primary'
  Object.assign(glass, { width: 820, height: 1180 })
  assert.ok(!isUpright(), 'a tablet has room either way up')
  Object.assign(glass, { width: 390, height: 844, orientation: undefined })
  assert.ok(!isUpright())
  mode = 'portrait'
  assert.ok(isUpright(), 'an older iphone has only its shape to go by')
  glass.orientation = orientation
})

test('walking in fills a phone, and not a tablet or a phone where it was turned off', () => {
  on(ANDROID, { enabled: true })
  assert.ok(fullOnEntry())
  Object.assign(glass, { width: 800, height: 1280 })
  assert.ok(!fullOnEntry())
  Object.assign(glass, { width: 390, height: 844 })
  saveFull(false)
  assert.ok(!fullOnEntry())
  on(IPHONE)
  saveFull(true)
  assert.ok(!fullOnEntry())
})

test('left before the browser has answered, the rest of the site is not full screen', async () => {
  on(ANDROID, { enabled: true })
  const going = goFull()
  await leaveFull()
  assert.equal(await going, false)
  assert.ok(!isFull())
  assert.deepEqual(turned, [])
})

test('it is on until turned off, and stays off', () => {
  assert.equal(savedFull(), true)
  saveFull(false)
  assert.equal(savedFull(), false)
})

test('the icon on the home screen opens the campus and nothing else, and its pictures are there', () => {
  const read = (file: string) => readFileSync(new URL(`../../public${file}`, import.meta.url))
  const app = JSON.parse(read('/ssn/app.webmanifest').toString())
  assert.equal(app.start_url, '/ssn')
  assert.equal(app.scope, '/ssn')
  assert.equal(app.display, 'fullscreen')
  assert.equal(app.orientation, 'landscape')
  for (const { src, sizes } of [...app.icons, { src: '/ssn/icon-180.png', sizes: '180x180' }]) {
    const png = read(src)
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src)
  }
})
