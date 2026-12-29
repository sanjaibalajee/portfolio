/** The page's side: with a server, without one, and with one that stops answering. */
import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { createBook } from '../../lib/ssn-live/confession-book'
import { startServer } from '../../scripts/ssn/live-server'

let server: ReturnType<typeof startServer>
let endpoint = ''
const realFetch = globalThis.fetch
const saved = new Map<string, string>()
before(async () => {
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => void saved.set(key, value) }, configurable: true })
  globalThis.fetch = (url, init) => realFetch(url, { ...init, headers: { Origin: 'http://localhost:3421' } })
  server = startServer({ port: 0, host: '127.0.0.1' })
  endpoint = `ws://127.0.0.1:${await server.ready}?campus=bcdfg`
})
after(async () => {
  globalThis.fetch = realFetch
  await server.stop()
})
beforeEach(() => saved.clear())

test('alone, the board is bare, says so, takes a ready-made slip and keeps it to this page', async () => {
  const book = createBook('')
  assert.equal(book.state, 'alone')
  assert.deepEqual([book.leaves.length, book.connects, book.hides], [0, false, false])
  let told = 0
  const stop = book.onChange(() => told++)
  const sent = await book.confess({ who: [2, 1], first: 1, second: 2 }, 'me')
  assert.ok('id' in sent)
  assert.deepEqual([book.leaves[0].text, book.leaves[0].by], ['i secretly read the syllabus for the first time', 'a second year, cse'])
  assert.ok(told)
  assert.deepEqual(await book.confess({ who: [0, 0], first: 1, second: 2 }, 'me'), { why: 'up already' })
  book.react(book.leaves[0].id, 'same')
  book.react(book.leaves[0].id, 'same')
  assert.equal(book.leaves[0].same, 1)
  stop()
})

test('what one page pins, the next one reads, and presses are remembered', async () => {
  const [a, b] = [createBook(endpoint), createBook(endpoint)]
  await a.refresh()
  assert.deepEqual([a.state, a.mode], ['on', 'on'])
  assert.deepEqual(await a.confess({ who: [0, 0], text: 'my number is 98765 43210' }, 'everybody'), { why: 'contact' })
  const sent = await a.confess({ who: [0, 0], text: 'i hid the duster' }, 'everybody')
  assert.ok('id' in sent)
  await b.refresh()
  assert.equal(b.leaves[0].text, 'i hid the duster')
  b.react(b.leaves[0].id, 'knew')
  await new Promise(resolve => setTimeout(resolve, 60))
  await a.refresh(0)
  assert.equal(a.leaves[0].knew, 1)
  assert.equal(a.leaves.filter(({ text }) => text === 'i hid the duster').length, 1)
  assert.deepEqual(JSON.parse(saved.get('ssn-confess-knew')!), [sent.id])
})

test('a report hides it here at once and for good, though others still have it', async () => {
  const [a, b] = [createBook(endpoint), createBook(endpoint)]
  await a.refresh()
  assert.equal(a.leaves.length, 1, 'the one from before')
  assert.equal(a.hides, false)
  const { id } = a.leaves[0]
  const became = a.report(id)
  assert.deepEqual([a.leaves.length, a.hides], [0, true])
  assert.equal(await became, 'sent')
  await a.refresh(0)
  assert.equal(a.leaves.length, 0)
  const later = createBook(endpoint)
  await later.refresh()
  assert.equal(later.leaves.length, 0, 'on the next visit too')
  saved.clear()
  await b.refresh()
  assert.equal(b.leaves[0].id, id)
})

test('nonsense or silence from the server is not taken for an empty board', async () => {
  for (const answer of ['[]', '{"mode":"loud","slips":[]}', 'null', '<html>']) {
    const before = globalThis.fetch
    globalThis.fetch = async () => new Response(answer)
    const book = createBook(endpoint)
    assert.equal(book.state, 'asking')
    await book.refresh()
    globalThis.fetch = before
    assert.deepEqual([book.state, book.leaves.length, book.connects], ['alone', 0, true], answer)
    await book.refresh(0)
    assert.equal(book.state, 'on', 'and asking again is enough')
  }
  const dead = createBook('http://127.0.0.1:1')
  await dead.refresh()
  assert.equal(dead.state, 'alone')
})

test('what was up stays up when the server goes quiet', async () => {
  const book = createBook(endpoint)
  await book.refresh()
  const { length } = book.leaves
  assert.ok(length)
  const before = globalThis.fetch
  globalThis.fetch = async () => { throw new Error('no signal') }
  await book.refresh(0)
  globalThis.fetch = before
  assert.deepEqual([book.state, book.leaves.length], ['alone', length])
})

/** Answers instead of the server while `run` does, and says what was asked. */
async function instead(answer: (path: string, method: string) => Response | Promise<Response>, run: (asked: string[]) => Promise<void>) {
  const before = globalThis.fetch
  const asked: string[] = []
  globalThis.fetch = async (url, init) => {
    const [path, method] = [String(url).split('/confessions')[1], init?.method ?? 'GET']
    asked.push(`${method} ${path}`)
    return answer(path, method)
  }
  await run(asked).finally(() => void (globalThis.fetch = before))
}
const SLIP = { id: '0000000a', text: 'i hid the duster', who: [0, 0], same: 0, knew: 0 }
const UP = { mode: 'on', slips: [SLIP] }

test('nothing goes out before the board has answered, nor ever if it was written for this page only', async () => {
  await instead(() => Response.json({ slip: { ...SLIP, id: '0000000b' } }), async asked => {
    const book = createBook('https://live.example')
    assert.equal(book.state, 'asking')
    assert.deepEqual(await book.confess({ who: [0, 0], first: 1, second: 1 }, 'everybody'), { why: 'lost' })
    assert.ok('id' in await book.confess({ who: [0, 0], first: 1, second: 1 }, 'me'))
    assert.deepEqual(asked, [])
  })
  let up = false
  await instead(() => (up ? Response.json(UP) : new Response('null', { status: 503 })), async asked => {
    const book = createBook('https://live.example')
    await book.refresh()
    assert.equal(book.state, 'alone')
    up = true
    await book.refresh(0)
    assert.equal(book.state, 'on')
    assert.ok('id' in await book.confess({ who: [0, 0], text: 'i hid the chalk' }, 'me'), 'begun alone, finished once the board was back')
    await book.refresh(0)
    assert.deepEqual(book.leaves.map(({ text, alone }) => [text, alone]), [['i hid the chalk', true], ['i hid the duster', false]])
    book.react(book.leaves[0].id, 'same')
    assert.equal(await book.report(book.leaves[0].id), 'here')
    assert.ok(asked.every(one => one === 'GET '), asked.join())
  })
})

test('one written for everybody is never quietly kept here when the board has gone', async () => {
  let up = true
  await instead(() => (up ? Response.json(UP) : Promise.reject(new Error('no signal'))), async () => {
    const book = createBook('https://live.example')
    await book.refresh()
    up = false
    await book.refresh(0)
    assert.equal(book.state, 'alone')
    assert.deepEqual(await book.confess({ who: [0, 0], text: 'i hid the chalk' }, 'everybody'), { why: 'lost' })
    assert.equal(book.leaves.length, 1)
  })
})

test('a report says what became of it, and one that was lost can be sent again', async () => {
  let answer = () => Promise.reject<Response>(new Error('no signal'))
  await instead((_, method) => (method === 'GET' ? Response.json(UP) : answer()), async asked => {
    const book = createBook('https://live.example')
    await book.refresh()
    assert.equal(await book.report(SLIP.id), 'lost')
    assert.equal(book.leaves.length, 0, 'it is off this board all the same')
    for (const [status, body, became] of [[500, null, 'lost'], [429, null, 'lost'], [429, { why: 'enough', wait: 1 }, 'enough'], [404, null, 'gone'], [200, true, 'sent']] as const) {
      answer = async () => Response.json(body, { status })
      assert.equal(await book.report(SLIP.id), became)
    }
    assert.equal(asked.filter(one => one === `POST /${SLIP.id}/report`).length, 6)
  })
})

test('what somebody in trouble has typed is neither sent nor kept', async () => {
  await instead(() => Response.json(UP), async asked => {
    const book = createBook('https://live.example')
    await book.refresh()
    for (const audience of ['everybody', 'me'] as const) assert.deepEqual(await book.confess({ who: [0, 0], text: 'i want to die' }, audience), { why: 'care' })
    assert.deepEqual([asked, book.leaves.length], [['GET '], 1])
    assert.ok(![...saved.values()].join().includes('die'))
  })
})
