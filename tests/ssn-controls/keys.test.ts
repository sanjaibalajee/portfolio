import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { EMOTES } from '../../lib/ssn-live/protocol'
import { codeOf, KEYS, LAYERS, letterOf, meaningOf, padNameOf, type KeyRow, type Layer } from '../../lib/ssn-world/controls-keys'

const ROWS: readonly KeyRow[] = KEYS

test('no key does two things at once', () => {
  for (const layer of LAYERS) {
    const seen = new Map<string, string>()
    for (const { id, codes } of ROWS.filter(({ when }) => when === layer)) {
      for (const code of codes) {
        assert.ok(!seen.has(code), `${code} is both ${seen.get(code)} and ${id} (${layer})`)
        seen.set(code, id)
      }
    }
  }
  assert.equal(new Set(ROWS.map(({ id }) => id)).size, ROWS.length)
})

test('no gamepad button does two things at once either', () => {
  for (const layer of LAYERS) {
    const pads = ROWS.filter(({ when, pad }) => when === layer && pad !== undefined).map(({ pad }) => pad)
    assert.equal(new Set(pads).size, pads.length, layer)
  }
})

test('every key means what its cap says, whatever is on top', () => {
  const sets: Layer[][] = [['campus'], ['campus', 'busy'], ['campus', 'busy', 'sport'], ['campus', 'busy', 'game'], ['campus', 'game'], ['campus', 'game', 'hide'], ['campus', 'game', 'dance'], ['campus', 'card'], ['campus', 'invite'], ['campus', 'photo'], ['campus', 'panel']]
  for (const layers of sets) {
    for (const { id, when } of KEYS) {
      const code = codeOf(id, layers)
      if (code) assert.equal(meaningOf({ code }, layers), id)
      else assert.ok(!layers.includes(when) || layers.at(-1) !== when, `${id} is lost in ${layers.join(', ')}`)
    }
  }
})

test('a game takes only the keys it needs, and an open panel takes them all', () => {
  assert.equal(meaningOf({ code: 'KeyX' }, ['campus']), 'drop')
  assert.equal(meaningOf({ code: 'KeyX' }, ['campus', 'busy']), 'stop')
  assert.equal(meaningOf({ code: 'KeyX' }, ['campus', 'busy', 'game']), 'leave')
  assert.equal(meaningOf({ code: 'KeyW' }, ['campus', 'game']), 'forward')
  assert.equal(codeOf('music', ['campus', 'game', 'hide']), null)
  assert.equal(meaningOf({ code: 'KeyM' }, ['campus', 'panel']), null)
})

test('the ? is found wherever a keyboard keeps it', () => {
  assert.equal(meaningOf({ code: 'Slash', key: '?' }, ['campus']), 'help')
  assert.equal(meaningOf({ code: 'Minus', key: '?' }, ['campus']), 'help')
})

test('each emote has a key', () => {
  EMOTES.forEach((emote, i) => assert.equal(ROWS.find(({ id }) => id === `emote-${i + 1}`)?.words, emote))
})

test('caps follow the keyboard and the gamepad in hand', () => {
  assert.equal(letterOf('KeyQ', new Map([['KeyQ', 'a']])), 'a')
  assert.equal(letterOf('Space'), 'space')
  assert.equal(padNameOf(0, 'Xbox Wireless Controller'), 'a')
  assert.equal(padNameOf(0, 'DualSense (Vendor: 054c)'), '×')
  assert.equal(padNameOf(0, 'Joy-Con L+R'), 'b')
})

test('every panel on the dock, and every button that shows a key, is in the table', () => {
  const read = (file: string) => readFileSync(new URL(`../../app/ssn/${file}`, import.meta.url), 'utf8')
  const ids = new Set(ROWS.map(({ id }) => id))
  const panels = [...read('panels.ts').matchAll(/\{ id: '([\w-]+)', label: '[^']+', (?:note: '[^']+', )?key: '(\w)'/g)]
  assert.ok(panels.length >= 4)
  for (const [, id, letter] of panels) assert.deepEqual(ROWS.find(each => each.id === id)?.codes, [`Key${letter.toUpperCase()}`], id)
  for (const file of ['campus.tsx', 'controls.tsx', 'keys.tsx', 'goto.tsx', 'map.tsx', 'games-hud.tsx', 'games.tsx', 'shell.tsx', 'ui.tsx', 'wheel.tsx']) {
    for (const [, id] of read(file).matchAll(/<(?:Cap|CapInline|Keyed) id="([\w-]+)"|cap="([\w-]+)"/g)) if (id) assert.ok(ids.has(id), `${file}: ${id}`)
  }
  // Whatever the page answers to must be in the table as well, and everything opened by a key must be answered.
  const page = read('campus.tsx')
  for (const id of ['view', 'selfie', 'photo', 'link', 'goto', 'map', 'chat', 'help', 'menu', 'emotes', 'sound', 'semester', 'drop', 'stop', 'mouse-look']) assert.match(page, new RegExp(`['"]?${id}['"]?:|'${id}'`), id)
})
