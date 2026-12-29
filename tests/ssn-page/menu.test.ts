import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { ACTIONS, PAGES, SCREEN } from '../../app/ssn/menu'
import { QUALITIES, QUALITY_NAMES, QUALITY_NOTES, VIEW_NAMES, VIEW_NOTES } from '../../app/ssn/settings'
import { isTab, TABS } from '../../app/ssn/tabs'

const buttons = SCREEN.flatMap(group => group.buttons)
const words = [...PAGES, ...Object.values(ACTIONS), ...buttons]

test('every page of the menu is listed on its front page, once', () => {
  assert.deepEqual([...PAGES.map(page => page.id)].sort(), TABS.filter(tab => tab !== 'menu').sort())
  assert.ok(isTab('menu'))
  assert.equal(new Set(PAGES.map(page => page.name)).size, PAGES.length)
})

test('every menu option has a plain name and one short line', () => {
  for (const { name, note } of words) {
    assert.ok(name.length >= 3 && name.length <= 24, name)
    assert.ok(note.length >= 12 && note.length <= 72, `${name}: ${note}`)
    assert.notEqual(name, note)
  }
})

test('the words are lower case, dry, and free of marks that shout', () => {
  for (const text of [...words.flatMap(({ name, note }) => [name, note]), ...Object.values(QUALITY_NOTES), ...Object.values(VIEW_NOTES)]) {
    assert.equal(text, text.toLowerCase(), text)
    assert.doesNotMatch(text, /!|\p{Extended_Pictographic}/u, text)
    assert.doesNotMatch(text, /\.$/, `no full stop at the end: ${text}`)
  }
})

test('the view and quality choices each say what they are', () => {
  for (const view of ['first', 'third', 'selfie', 'above'] as const) assert.ok(VIEW_NAMES[view] && VIEW_NOTES[view])
  assert.equal(VIEW_NAMES.first, 'fpp')
  assert.equal(VIEW_NAMES.third, 'tpp')
  for (const quality of QUALITIES) assert.ok(QUALITY_NAMES[quality] && QUALITY_NOTES[quality])
})

test('the help page explains every button once, for thumbs and for keys', () => {
  assert.equal(new Set(buttons.map(button => button.id)).size, buttons.length)
  for (const hands of ['touch', 'keys'] as const) {
    const seen = buttons.filter(({ on }) => !on || on === hands).map(({ id }) => id)
    for (const id of ['act', 'emotes', 'view', 'map', 'goto', 'menu', 'leave', 'semester']) assert.ok(seen.includes(id), `${hands}: ${id}`)
  }
})

test('each panel on the dock has a word to show and a line about itself', () => {
  // Read as text: the file itself pulls in the panels' pictures, which need a browser.
  const file = readFileSync(new URL('../../app/ssn/panels.ts', import.meta.url), 'utf8')
  const entries = [...file.matchAll(/\{ id: '(\w+)', label: '([^']+)', note: '([^']+)'/g)]
  assert.deepEqual(entries.map(entry => entry[1]), ['avatar', 'people', 'music', 'games'])
  for (const [, , label, note] of entries) {
    // Six letters is what fits a 52 px tile at 12 px.
    assert.ok(label.length <= 6, label)
    assert.ok(note.length >= 12 && note.length <= 60 && note === note.toLowerCase(), note)
  }
})

test('the first download does not carry the menu or its help page', () => {
  const read = (name: string) => readFileSync(new URL(`../../app/ssn/${name}`, import.meta.url), 'utf8')
  for (const name of ['campus.tsx', 'shell.tsx', 'ui.tsx', 'tabs.ts', 'panels.ts']) {
    assert.doesNotMatch(read(name), /from '\.\/(panel|guide|menu)'/, name)
  }
  assert.match(read('panel.tsx'), /piece\(\(\) => import\('\.\/guide'\)/)
  assert.doesNotMatch(read('tabs.ts'), /^import /m)
})
