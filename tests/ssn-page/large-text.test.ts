import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'

const folder = new URL('../../app/ssn/', import.meta.url)
const files = readdirSync(folder).filter(name => name.endsWith('.tsx')).map(name => ({ name, text: readFileSync(new URL(name, folder), 'utf8') }))

test('what stops large text from growing too far leaves the normal size alone', () => {
  const clamps = files.flatMap(({ name, text }) => [...text.matchAll(/min\(([\d.]+)rem,([\d.]+)px\)/g)].map(([all, rem, px]) => ({ name, all, rem: Number(rem), px: Number(px) })))
  assert.ok(clamps.length > 30)
  for (const { name, all, rem, px } of clamps) assert.ok(rem * 16 <= px, `${name}: ${all} is already at work at 16 px`)
})

test('everything that opens over the campus, and everything lying on it, keeps its gaps in check', () => {
  const read = (wanted: string) => files.find(({ name }) => name === wanted)!.text
  for (const name of ['panel.tsx', 'sheet.tsx', 'goto.tsx', 'choices.tsx', 'map.tsx']) assert.match(read(name), /<dialog[^]*?className=\{`\$\{ROOMY_PANEL\} /, name)
  for (const name of ['campus.tsx', 'controls.tsx', 'first-keys.tsx']) assert.match(read(name), /className=\{`\$\{ROOMY\} /, name)
})
