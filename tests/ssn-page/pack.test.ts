import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { packCampus, readCampus, unpackCampus } from '../../lib/ssn-world/campus-pack'
import { createLate, type Entry } from '../../lib/ssn-world/late'
import type { Campus } from '../../lib/ssn-world/types'

const text = readFileSync(new URL('../../public/ssn/campus.json', import.meta.url), 'utf8')
const campus = JSON.parse(text) as Campus

test('the packed map unpacks to exactly the same map', () => {
  const sent = JSON.parse(JSON.stringify(packCampus(campus)))
  assert.deepEqual(unpackCampus(sent), campus)
  assert.deepEqual(readCampus(campus), campus)
})

test('packing is worth it, and a cut-off map is refused', () => {
  const packed = packCampus(campus)
  assert.ok(gzipSync(JSON.stringify(packed)).length < gzipSync(text).length * 0.65)
  assert.throws(() => unpackCampus({ ...packed, steps: [...packed.steps, 1] }))
})

const deck = () => {
  const log: string[] = []
  const broken = new Set<string>()
  const entry = (name: string, how: Partial<Entry<string>> = {}): Entry<string> => ({
    name, ...how,
    async fetch() {
      log.push(`get ${name}`)
      if (broken.has(name)) throw new Error('404')
    },
    start: () => void log.push(`start ${name}`),
  })
  const late = createLate([entry('people', { early: true }), entry('company'), entry('common', { after: 'company' }), entry('traffic', { patient: true })], () => true)
  let now = 0
  /** Runs the clock on, as the frames of the world would. */
  const run = async (ms: number) => {
    for (const end = now + ms; now < end;) {
      late.pump(now += 100)
      await new Promise(done => setImmediate(done))
      late.next()
    }
  }
  return { log, broken, late, run }
}

test('only the early parts come before you land, and the heavy one waits a little longer', async () => {
  const { log, late, run } = deck()
  await run(2000)
  assert.deepEqual(log, ['get people', 'start people'])
  late.land()
  await run(3000)
  assert.equal(late.state('common'), 'on')
  assert.equal(late.state('traffic'), 'here')
  await run(4000)
  assert.equal(late.state('traffic'), 'on')
})

const quiet = async (run: () => Promise<void>) => {
  const { error } = console
  console.error = () => {}
  try {
    await run()
  } finally {
    console.error = error
  }
}

test('a part that will not come holds up nobody else, and can be asked for again', () => quiet(async () => {
  const { broken, late, run } = deck()
  broken.add('company')
  late.land()
  const wanted = late.want('common')
  await run(8000)
  assert.equal(await wanted, false)
  assert.equal(late.state('traffic'), 'on')
  assert.notEqual(late.state('common'), 'on')
  broken.clear()
  let told = 0
  late.when('common', () => told++)
  const again = late.want('common')
  await run(1000)
  assert.equal(await again, true)
  assert.equal(told, 1)
  assert.equal(late.state('company'), 'on')
}))

test('it tries again by itself, and asking jumps the queue', () => quiet(async () => {
  const { log, broken, late, run } = deck()
  broken.add('people')
  await run(1000)
  assert.equal(late.state('people'), 'failed')
  broken.clear()
  await run(6000)
  assert.equal(late.state('people'), 'on')
  const wanted = late.want('traffic')
  await run(500)
  assert.equal(await wanted, true)
  assert.ok(!log.includes('start company'))
}))

test('the small files are made from the plain ones, and named after what is in them', async () => {
  const { mkdtempSync, copyFileSync, readFileSync: read, writeFileSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { prepareMaps } = await import('../../scripts/ssn/maps')
  const folder = mkdtempSync(join(tmpdir(), 'ssn-maps-'))
  for (const file of ['campus.json', 'land.json']) copyFileSync(new URL(`../../public/ssn/${file}`, import.meta.url), join(folder, file))
  const first = prepareMaps(folder)
  assert.match(first.campus, /^\/ssn\/campus\.min\.json\?v=[0-9a-f]{10}$/)
  assert.deepEqual(unpackCampus(JSON.parse(read(join(folder, 'campus.min.json'), 'utf8'))), campus)
  assert.deepEqual(prepareMaps(folder), first)
  writeFileSync(join(folder, 'campus.json'), JSON.stringify({ ...campus, source: 'changed' }))
  const second = prepareMaps(folder)
  assert.notEqual(second.campus, first.campus)
  assert.equal(second.land, first.land)
})
