import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanIds, cleanQuery, createSource, LIMITS, type Answer, type SourceOptions } from '../../app/api/ssn/music/source'
import type { Track } from '../../lib/ssn-world/music-track'
import { apple, idsOf, upstream } from './helpers'

const MINUTE = 60000
const tracks = (answer: Answer) => ('tracks' in answer.body ? answer.body.tracks : assert.fail(`no tracks: ${JSON.stringify(answer.body)}`)) as Track[]
const error = (answer: Answer) => ('error' in answer.body ? answer.body.error : assert.fail('expected an error'))

function setUp(results: (address: URL) => unknown[] = address => (address.pathname === '/lookup' ? idsOf(address).map(id => apple(id)) : [apple(111111), apple(222222)])) {
  const clock = { now: 1e12 }
  const apples = upstream(results)
  const settings = { off: false }
  const source = createSource({ fetch: address => apples.fetch(address), now: () => clock.now, off: () => settings.off })
  const ask = (query: string, who = 'a') => source.answer(new URLSearchParams(query), who)
  return { clock, apples, settings, source, ask }
}

test('bad input is refused without troubling apple', async () => {
  const { ask, apples } = setUp()
  const bad = [
    '', 'q=', 'q=a', `q=${'a'.repeat(61)}`, 'q=<script>', 'q=a%00b', 'q=http://x.y', 'q=a;b', 'q=x"y', 'q=a/b', 'q=%E2%80%AEabc',
    'ids=', 'ids=abc', 'ids=12', 'ids=123456,', 'ids=-123456', 'ids=1e9', 'ids=0123456', 'ids=123456.5', 'ids=1234567890123', 'ids=123456 ',
    `ids=${Array.from({ length: 26 }, (_, i) => 100000 + i).join(',')}`,
    'q=abc&ids=123456', 'q=abc&q=def', 'q=abc&limit=200', 'term=abc', 'ids=123456&country=US', `q=${'a'.repeat(500)}`,
  ]
  for (const query of bad) {
    const answer = await ask(query)
    assert.equal(answer.status, 400, query)
    assert.equal(answer.keep, 0)
  }
  assert.equal(apples.calls.length, 0)
})

test('queries and ids are tidied to one spelling', () => {
  assert.equal(cleanQuery('  Sai   ABHYANKKAR '), 'sai abhyankkar')
  assert.equal(cleanQuery('ａｎｉｒｕｄｈ'), 'anirudh')
  assert.equal(cleanQuery("a.r. rahman & friends (live), don't-stop"), "a.r. rahman & friends (live), don't-stop")
  assert.equal(cleanQuery('அனிருத்'), 'அனிருத்')
  assert.equal(cleanQuery('a\nb'), 'a b')
  assert.deepEqual(cleanIds('300000,200000,300000'), [200000, 300000])
})

test('a search asks apple for india, songs only, nothing explicit, and is trimmed', async () => {
  const { ask, apples } = setUp(() => Array.from({ length: 30 }, (_, i) => apple(500000 + i)))
  const answer = await ask('q=Coldplay')
  assert.equal(answer.status, 200)
  assert.equal(tracks(answer).length, LIMITS.results)
  assert.equal(answer.keep, 86400)
  const asked = new URL(apples.calls[0])
  assert.equal(asked.origin + asked.pathname, 'https://itunes.apple.com/search')
  assert.deepEqual(Object.fromEntries(asked.searchParams), { term: 'coldplay', country: 'IN', media: 'music', entity: 'song', explicit: 'No', limit: '30' })
  assert.deepEqual(Object.keys(tracks(answer)[0]).sort(), ['album', 'art', 'artist', 'id', 'link', 'preview', 'title'])
})

test('explicit songs, songs with no preview and anything not on apple hosts are left out', async () => {
  const { ask } = setUp(() => [
    apple(100001),
    apple(100002, { trackExplicitness: 'explicit' }),
    apple(100003, { previewUrl: undefined }),
    apple(100004, { previewUrl: 'https://evil.example/a.m4a' }),
    apple(100005, { previewUrl: 'http://audio-ssl.itunes.apple.com/a.m4a' }),
    apple(100006, { previewUrl: 'https://audio-ssl.itunes.apple.com.evil.example/a.m4a' }),
    apple(100007, { artworkUrl100: 'https://mzstatic.com.evil.example/a/100x100bb.jpg' }),
    apple(100008, { trackViewUrl: 'javascript:alert(1)' }),
    apple(100009, { kind: 'music-video' }),
    apple(100010, { trackName: '' }),
    apple(100011, { previewUrl: 'https://user:pass@audio-ssl.itunes.apple.com/a.m4a' }),
    apple(100012, { trackExplicitness: 'cleaned', trackName: `  ${'x'.repeat(400)}\u202e ` }),
    { wrapperType: 'collection' }, null, 'nonsense', 7,
  ])
  const found = tracks(await ask('q=anything'))
  assert.deepEqual(found.map(track => track.id), [100001, 100012])
  assert.equal(found[1].title.length, 140)
  assert.ok(!found[1].title.includes('\u202e'))
})

test('answers are kept: a search for a day, a song for a week', async () => {
  const { ask, apples, clock } = setUp()
  await ask('q=bruno mars')
  await ask('q=  BRUNO   mars ')
  assert.equal(apples.calls.length, 1)
  // The songs a search turned up need no lookup of their own.
  assert.deepEqual(tracks(await ask('ids=222222,111111')).map(track => track.id), [111111, 222222])
  assert.equal(apples.calls.length, 1)
  clock.now += 23 * 3600000
  await ask('q=bruno mars')
  assert.equal(apples.calls.length, 1)
  clock.now += 2 * 3600000
  await ask('q=bruno mars')
  assert.equal(apples.calls.length, 2)

  assert.equal((await ask('ids=333333')).keep, 7 * 86400)
  clock.now += 6 * 86400000
  await ask('ids=333333')
  assert.equal(apples.calls.length, 3)
  clock.now += 2 * 86400000
  await ask('ids=333333,444444')
  assert.equal(apples.calls.length, 4)
  assert.deepEqual(idsOf(new URL(apples.calls[3])), [333333, 444444])
})

test('a lookup only asks for what it does not hold, and remembers what is missing', async () => {
  const { ask, apples } = setUp(address => idsOf(address).filter(id => id !== 999999).map(id => apple(id)))
  await ask('ids=100001,100002')
  const answer = await ask('ids=100001,100002,100003,999999')
  assert.deepEqual(idsOf(new URL(apples.calls[1])), [100003, 999999])
  assert.deepEqual(tracks(answer).map(track => track.id), [100001, 100002, 100003])
  assert.equal(answer.keep, LIMITS.missingFor)
  await ask('ids=999999')
  assert.equal(apples.calls.length, 2)
})

test('the same question asked at once reaches apple once', async () => {
  const { ask, apples } = setUp()
  const answers = await Promise.all(Array.from({ length: 30 }, () => ask('q=ed sheeran')))
  assert.equal(apples.calls.length, 1)
  assert.ok(answers.every(answer => answer.status === 200 && tracks(answer).length === 2))
})

test('upstream calls stay under the allowance however many people ask', async () => {
  const { ask, apples, clock, source } = setUp()
  let refused = 0
  for (let i = 0; i < 200; i++) {
    const answer = await ask(`q=song number ${i}`, `visitor ${i}`)
    if (answer.status === 429) {
      refused++
      assert.equal(error(answer), 'busy')
      assert.equal(answer.keep, 0)
    }
    clock.now += 100
  }
  assert.equal(apples.calls.length, LIMITS.calls)
  assert.equal(refused, 200 - LIMITS.calls)
  assert.ok(LIMITS.calls <= 20)
  // Kept answers still go out while the allowance is spent.
  assert.equal((await ask('q=song number 3', 'someone else')).status, 200)
  clock.now += MINUTE
  assert.equal(source.calls, 0)
  assert.equal((await ask('q=a new song', 'late')).status, 200)
})

test('one address asking too often is told to slow down', async () => {
  const { ask, clock } = setUp()
  await ask('q=taylor swift', 'keen')
  let slowed = 0
  for (let i = 0; i < LIMITS.each + 10; i++) if (error(await ask('q=taylor swift', 'keen').then(answer => (answer.status === 429 ? answer : { ...answer, body: { error: '' } }))) === 'slow down') slowed++
  assert.equal(slowed, 11)
  assert.equal((await ask('q=taylor swift', 'calm')).status, 200)
  clock.now += MINUTE + 1
  assert.equal((await ask('q=taylor swift', 'keen')).status, 200)
})

test('when apple fails, the last good answer goes out; with none, a plain error', async () => {
  const { ask, apples, clock } = setUp()
  await ask('q=coldplay')
  await ask('ids=333333')
  apples.fail = true
  assert.equal(error(await ask('q=never asked')), 'unreachable')
  assert.equal((await ask('q=never asked')).status, 502)
  assert.equal(error(await ask('ids=444444')), 'unreachable')
  clock.now += 30 * 86400000
  const stale = await ask('q=coldplay')
  assert.equal(stale.status, 200)
  assert.equal(tracks(stale).length, 2)
  assert.ok(stale.keep <= 300)
  const mixed = await ask('ids=333333,444444')
  assert.deepEqual(tracks(mixed).map(track => track.id), [333333])
  assert.ok(mixed.keep <= 300)
})

test('nonsense from upstream is an outage, not a crash', async () => {
  const { ask, apples } = setUp()
  const replies = [
    () => new Response('<html>busy</html>', { status: 200 }),
    () => new Response('{"results":', { status: 200 }),
    () => Response.json({ results: 'no' }),
    () => Response.json(null),
    () => new Response('nope', { status: 500 }),
    () => new Response(`{"results":[],"pad":"${'x'.repeat(LIMITS.bytes)}"}`),
  ]
  for (const [i, reply] of replies.entries()) {
    apples.reply = reply
    const answer = await ask(`q=attempt ${i}`)
    assert.equal(answer.status, 502, String(i))
  }
})

test('switched off means off', async () => {
  const { ask, apples, settings } = setUp()
  await ask('q=coldplay')
  settings.off = true
  for (const query of ['q=coldplay', 'ids=123456', 'q=']) {
    const answer = await ask(query)
    assert.equal(answer.status, 503)
    assert.equal(error(answer), 'off')
  }
  assert.equal(apples.calls.length, 1)
})

test('the stores do not grow without end', async () => {
  const { ask, clock } = setUp(address => [apple(100000 + Number(address.searchParams.get('term')!.split(' ')[1]))])
  for (let i = 0; i < LIMITS.searches + 50; i++) {
    await ask(`q=song ${i}`, `v${i}`)
    clock.now += 4000
  }
  // The earliest search has been dropped and is asked for afresh; a late one is still held.
  const before = clock.now
  assert.equal((await ask(`q=song ${LIMITS.searches + 49}`, 'x')).keep, 86400 - 4)
  assert.equal(clock.now, before)
})

test('an answer made from what was kept says so when some songs are unknown, and the page asks for those again', async () => {
  const { ask, apples } = setUp()
  assert.equal(tracks(await ask('ids=111111')).length, 1)
  apples.fail = true
  const answer = await ask('ids=111111,222222')
  assert.deepEqual(tracks(answer).map(track => track.id), [111111])
  assert.equal('partial' in answer.body && answer.body.partial, true)
  assert.equal('partial' in (await ask('ids=111111')).body, false)

  // The page: the song it got is known, the one left out stays unknown instead of being written off.
  const { createShelf } = await import('../../lib/ssn-world/music-shelf')
  const shelf = createShelf(async address => {
    const { status, body } = await ask(address.split('?')[1])
    return Response.json(body, { status })
  })
  shelf.want([111111, 222222])
  await new Promise(resolve => setTimeout(resolve, 150))
  assert.equal(shelf.get(111111)?.id, 111111)
  assert.equal(shelf.get(222222), undefined)
  assert.equal(shelf.trouble, null)
  shelf.dispose()
})

test('thirty-two people asking for the same songs at once use up one call', async () => {
  const { ask, apples, source } = setUp()
  const answers = await Promise.all(Array.from({ length: 32 }, (_, i) => ask('ids=100001,100002', `visitor ${i}`)))
  assert.ok(answers.every(answer => answer.status === 200 && tracks(answer).length === 2))
  assert.deepEqual([apples.calls.length, source.calls], [1, 1])
})

test('a kept search whose songs were cleared out is asked again, not answered with nothing', async () => {
  const { ask, apples, clock } = setUp(address => (address.pathname === '/lookup' ? idsOf(address).map(id => apple(id)) : [apple(111111), apple(222222)]))
  await ask('q=coldplay')
  for (let from = 300_000; from < 300_000 + LIMITS.songs + 50; from += 25) {
    await ask(`ids=${Array.from({ length: 25 }, (_, i) => from + i).join(',')}`, `v${from}`)
    clock.now += 4000
  }
  const before = apples.calls.length
  assert.equal(tracks(await ask('q=coldplay')).length, 2)
  assert.equal(apples.calls.length, before + 1)
  // The same with apple out of reach is an honest failure.
  const cold = setUp()
  await cold.ask('q=coldplay')
  for (let from = 300_000; from < 300_000 + LIMITS.songs + 50; from += 25) {
    await cold.ask(`ids=${Array.from({ length: 25 }, (_, i) => from + i).join(',')}`, `v${from}`)
    cold.clock.now += 4000
  }
  cold.apples.fail = true
  assert.equal((await cold.ask('q=coldplay')).status, 502)
})

test('an answer is never kept for longer than its shortest-lived part', async () => {
  const { ask, clock } = setUp(address => (address.pathname === '/lookup' ? idsOf(address).filter(id => id !== 999999).map(id => apple(id)) : []))
  assert.equal((await ask('ids=999999')).keep, LIMITS.missingFor)
  clock.now += 100_000
  assert.equal((await ask('ids=999999')).keep, LIMITS.missingFor - 100)
  await ask('ids=100001')
  clock.now += 86400_000
  assert.equal((await ask('ids=100001')).keep, 6 * 86400)
  assert.equal((await ask('ids=100001,100002')).keep, 6 * 86400)
  // One empty answer to a search must not hide a song for a day either.
  assert.equal((await ask('q=nothing at all')).keep, LIMITS.missingFor)
  clock.now += (LIMITS.missingFor - 60) * 1000
  assert.equal((await ask('q=nothing at all')).keep, 60)
})

test('when apple itself says enough, nobody asks again for a minute', async () => {
  for (const status of [403, 429]) {
    const { ask, apples, clock } = setUp()
    apples.reply = () => new Response('', { status })
    await ask('q=first')
    assert.equal((await ask('q=second')).status, 429)
    assert.equal(apples.calls.length, 1)
    apples.reply = undefined
    clock.now += MINUTE + 1
    assert.equal((await ask('q=second')).status, 200)
  }
})

test('every way of asking the same thing leads to one address, so the edge can answer', async () => {
  const { GET } = await import('../../app/api/ssn/music/route')
  const real = globalThis.fetch
  let calls = 0
  globalThis.fetch = async () => (calls++, Response.json({ results: [apple(200000), apple(300000)] }))
  try {
    const get = (query: string) => GET(new Request(`https://example.com/api/ssn/music?${query}`))
    for (const [asked, tidy] of [['ids=300000,200000', 'ids=200000,300000'], ['q=%20Cold++PLAY%20', 'q=cold%20play']]) {
      const moved = await get(asked)
      assert.equal(moved.status, 308)
      assert.equal(new URL(moved.headers.get('location')!, 'https://example.com').search, `?${tidy}`)
      assert.match(moved.headers.get('cache-control')!, /s-maxage/)
    }
    assert.equal(calls, 0)
    for (const same of ['q=cold+play', "q=don't", 'q=don%27t', 'ids=200000%2C300000']) assert.equal((await get(same)).status, 200, `${same} is not sent round in circles`)
    const { createShelf } = await import('../../lib/ssn-world/music-shelf')
    const sent: string[] = []
    const shelf = createShelf(async address => {
      const answer = await get(address.split('?')[1])
      sent.push(`${answer.status} ${answer.headers.get('cache-control')}`)
      return answer
    })
    shelf.want([300000, 200000])
    await shelf.search('  Rahman & ＦＲＩＥＮＤＳ (live), don\'t ')
    await new Promise(resolve => setTimeout(resolve, 150))
    assert.equal(sent.length, 2)
    assert.ok(sent.every(line => line.startsWith('200 public') && line.includes('s-maxage')), sent.join('; '))
    shelf.dispose()
  } finally {
    globalThis.fetch = real
  }
})

/** What Next's data cache does for us, as `share` in route.ts uses it. */
function sharing() {
  const store = new Map<string, string>()
  const share = async <T>(name: string, _seconds: number, make: () => Promise<T>): Promise<T> => {
    const kept = store.get(name)
    if (kept) return JSON.parse(kept) as T
    const made = await make()
    store.set(name, JSON.stringify(made))
    return made
  }
  return { store, share }
}

/** Two copies of the server, which know nothing of each other but for `share`. */
function twoCopies(share?: SourceOptions['share']) {
  const clock = { now: 1e12 }
  const apples = upstream(address => (address.pathname === '/lookup' ? idsOf(address).filter(id => id !== 999999).map(id => apple(id)) : address.searchParams.get('term') === 'nothing' ? [] : [apple(111111), apple(222222)]))
  const copies = [0, 1].map(() => createSource({ fetch: address => apples.fetch(address), now: () => clock.now, off: () => false, share }))
  const ask = (copy: number, query: string, who = 'a') => copies[copy].answer(new URLSearchParams(query), who)
  return { clock, apples, copies, ask }
}

test('what one copy of the server has found out, the next need not ask apple for', async () => {
  const { share } = sharing()
  const { apples, ask, copies, clock } = twoCopies(share)
  await ask(0, 'q=coldplay')
  await ask(0, 'ids=300001,300002')
  clock.now += 3600_000
  assert.equal(apples.calls.length, 2)
  const search = await ask(1, 'q=coldplay')
  assert.deepEqual([tracks(search).map(({ id }) => id), search.keep], [[111111, 222222], 86400 - 3600], 'and it is as old as it is')
  // Other company, the same song.
  assert.equal(tracks(await ask(1, 'ids=300002,300003')).length, 2)
  assert.equal(new URL(apples.calls[2]).searchParams.get('id'), '300003')
  assert.equal(copies[1].calls, 1, 'nor does it count towards what this copy may ask')
  clock.now += 8 * 86400_000
  assert.equal(tracks(await ask(1, 'ids=300002')).length, 1)
  assert.equal(apples.calls.length, 4, 'after a week it is asked for again')
})

test('nothing uncertain is passed on: no failures, no empty answers, and nothing odd is believed', async () => {
  const { share, store } = sharing()
  const { apples, ask } = twoCopies(share)
  apples.fail = true
  assert.equal((await ask(0, 'q=coldplay')).status, 502)
  assert.equal((await ask(0, 'ids=300001')).status, 502)
  apples.fail = false
  assert.equal(tracks(await ask(0, 'q=nothing')).length, 0)
  assert.equal(tracks(await ask(0, 'ids=999999')).length, 0)
  assert.equal(store.size, 0)
  await ask(0, 'ids=300001')
  const [name] = store.keys()
  store.set(name, JSON.stringify({ at: 1e12, value: { ...apple(300001), previewUrl: 'https://evil.example/a.m4a' } }))
  assert.match(tracks(await ask(1, 'ids=300001'))[0].preview, /^https:\/\/audio-ssl\.itunes\.apple\.com\//)
})

test('a data cache that is out of order costs nobody their songs', async () => {
  const { ask, apples } = twoCopies(async () => {
    throw new Error('no cache here')
  })
  assert.equal(tracks(await ask(0, 'q=coldplay')).length, 2)
  assert.equal(tracks(await ask(0, 'ids=300001')).length, 1)
  assert.equal(apples.calls.length, 2)
})

test('a copy that apple refuses waits a minute, and meanwhile answers with what it or another has', async () => {
  const { share } = sharing()
  const { apples, ask, clock } = twoCopies(share)
  await ask(0, 'ids=300001')
  apples.reply = () => new Response('', { status: 403 })
  assert.deepEqual([(await ask(1, 'ids=300002')).status, error(await ask(1, 'ids=300003'))], [429, 'busy'])
  assert.equal(apples.calls.length, 2)
  const some = await ask(1, 'ids=300001,300002')
  assert.deepEqual([some.status, tracks(some).map(({ id }) => id), 'partial' in some.body], [200, [300001], true])

  // The page says so for the song it can't have, and goes on playing the one it can.
  const { createShelf } = await import('../../lib/ssn-world/music-shelf')
  const shelf = createShelf(async address => {
    const { status, body } = await ask(1, address.split('?')[1])
    return Response.json(body, { status })
  })
  try {
    shelf.want([300004])
    await new Promise(resolve => setTimeout(resolve, 150))
    assert.equal(shelf.trouble, 'busy')
    assert.equal(await shelf.search('anything'), 'busy')
    shelf.want([300001])
    apples.reply = undefined
    clock.now += LIMITS.quiet + 1
    assert.equal((await ask(1, 'ids=300002')).status, 200)
  } finally {
    shelf.dispose()
  }
})
