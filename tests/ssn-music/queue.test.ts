import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GAP_MS, LEAD, QUEUE_MOST, SETLIST, SONG_MS } from '../../lib/ssn-live/setlist'
import { inOrder, nextUp, over, soloBooth } from '../../lib/ssn-world/music-queue'
import { createShelf } from '../../lib/ssn-world/music-shelf'
import { artwork, readTrack, shortTitle } from '../../lib/ssn-world/music-track'
import { apple } from './helpers'

const SLOT = SONG_MS + GAP_MS

function booth(random = 0) {
  const clock = { now: 5e11 }
  const made = soloBooth(() => clock.now, () => random)
  let told = 0
  made.onJukebox(() => told++)
  return { clock, booth: made, told: () => told }
}

test('alone, the setlist starts on one of the lead artist\'s songs and carries on in order', () => {
  for (const random of [0, 0.3, 0.6, 0.999]) {
    const { booth: made, clock } = booth(random)
    const first = made.jukebox().playing!
    assert.ok(LEAD.includes(first.track))
    assert.equal(first.startedAt, clock.now)
    clock.now += SLOT - 1
    made.tick()
    assert.equal(made.jukebox().playing!.track, first.track)
    clock.now += 1
    made.tick()
    const second = made.jukebox().playing!
    assert.equal(second.track, SETLIST[(SETLIST.indexOf(first.track) + 1) % SETLIST.length])
    assert.equal(second.startedAt, clock.now)
  }
})

test('a picked song waits its turn, then plays before the setlist resumes', () => {
  const { booth: made, clock, told } = booth()
  const first = made.jukebox().playing!.track
  assert.equal(made.addSong(123456), 'sent')
  assert.deepEqual(made.jukebox().queue, [{ track: 123456, by: 'you', votes: 1, mine: true }])
  assert.equal(made.jukebox().playing!.track, first)
  assert.ok(told() >= 1)
  clock.now += SLOT
  made.tick()
  assert.deepEqual(made.jukebox().playing, { track: 123456, by: 'you', startedAt: clock.now })
  assert.equal(made.jukebox().queue.length, 0)
  clock.now += SLOT
  made.tick()
  assert.equal(made.jukebox().playing!.track, SETLIST[(SETLIST.indexOf(first) + 1) % SETLIST.length])
})

test('the queue refuses rubbish, repeats and overflow', () => {
  const { booth: made } = booth()
  for (const bad of [0, -5, 1.5, NaN, Infinity, 12, 1e15]) assert.equal(made.addSong(bad), 'not allowed')
  assert.equal(made.addSong(made.jukebox().playing!.track), 'not allowed')
  assert.equal(made.addSong(200000), 'sent')
  assert.equal(made.addSong(200000), 'not allowed')
  for (let i = 1; i < QUEUE_MOST; i++) assert.equal(made.addSong(200000 + i), 'sent')
  assert.equal(made.addSong(999999), 'not allowed')
  assert.equal(made.jukebox().queue.length, QUEUE_MOST)
  assert.equal(made.voteSong(200000), 'not allowed')
  assert.equal(made.voteSong(424242), 'not allowed')
})

test('alone, one vote is enough to skip', () => {
  const { booth: made, clock } = booth()
  made.addSong(300000)
  assert.deepEqual([made.jukebox().skips, made.jukebox().skipsNeeded], [0, 1])
  clock.now += 4000
  assert.equal(made.voteSkip(), 'sent')
  assert.deepEqual(made.jukebox().playing, { track: 300000, by: 'you', startedAt: clock.now })
})

test('the jukebox is the same object until something changes', () => {
  const { booth: made, clock } = booth()
  const before = made.jukebox()
  clock.now += 1000
  made.tick()
  assert.equal(made.jukebox(), before)
  made.addSong(300000)
  assert.notEqual(made.jukebox(), before)
})

test('most wanted first, then whoever asked first', () => {
  const queue = [
    { track: 1, by: 'a', votes: 1, mine: false }, { track: 2, by: 'b', votes: 3, mine: false },
    { track: 3, by: 'c', votes: 3, mine: false }, { track: 4, by: 'd', votes: 2, mine: false },
  ]
  assert.equal(nextUp(queue), 1)
  assert.equal(nextUp([]), -1)
  assert.deepEqual(inOrder(queue).map(song => song.track), [2, 3, 4, 1])
  assert.ok(!over(SLOT - 1, 0) && over(SLOT, 0))
})

test('tracks are read strictly and shown tidily', () => {
  const track = readTrack(apple(123456, { trackName: 'Katchi Sera (From "Think Indie")' }))!
  assert.equal(shortTitle(track.title), 'Katchi Sera')
  assert.equal(shortTitle('Radhimaa (feat. Sai Smriti) [From "Think Indie"]'), 'Radhimaa')
  assert.equal(shortTitle('Veezha Veera (From "OM Chapter 1: Udhiram  - The Blood Wood") [Tamil]'), 'Veezha Veera')
  assert.equal(shortTitle('Love Story (Taylor’s Version)'), 'Love Story (Taylor’s Version)')
  assert.equal(shortTitle('(From "x")'), '(From "x")')
  assert.equal(artwork(track, 300), 'https://is1-ssl.mzstatic.com/image/thumb/x/123456/300x300bb.jpg')
  // What our own route sends back reads the same way, and nothing else gets through.
  assert.deepEqual(readTrack(track), track)
  assert.equal(readTrack({ ...track, preview: 'https://elsewhere.example/a.m4a' }), null)
  assert.equal(readTrack({ ...track, id: '123456' }), null)
})

test('the shelf batches lookups, remembers answers and says so quietly when the route is down', async () => {
  const asked: string[] = []
  let down = false
  let status = 200
  const shelf = createShelf(async address => {
    asked.push(address)
    if (down) throw new Error('offline')
    if (status !== 200) return Response.json({ error: 'x' }, { status })
    const ids = new URL(address, 'https://x.example').searchParams.get('ids')
    return Response.json({ tracks: ids ? ids.split(',').map(Number).filter(id => id !== 999999).map(id => readTrack(apple(id))) : [readTrack(apple(700000))] })
  })
  let told = 0
  shelf.on(() => told++)
  shelf.want([300000, 100000])
  shelf.want([200000, 100000, 999999])
  assert.equal(shelf.get(100000), undefined)
  await new Promise(resolve => setTimeout(resolve, 150))
  assert.deepEqual(asked, ['/api/ssn/music?ids=100000,200000,300000,999999'])
  assert.equal(shelf.get(200000)!.id, 200000)
  assert.equal(shelf.get(999999), null)
  assert.ok(told >= 1)
  shelf.want([100000, 999999])
  await new Promise(resolve => setTimeout(resolve, 120))
  assert.equal(asked.length, 1)

  assert.equal((await shelf.search('  Cold  PLAY ') as unknown[]).length, 1)
  await shelf.search('cold play')
  assert.equal(asked.length, 2)
  assert.equal(asked[1], '/api/ssn/music?q=cold%20play')
  assert.equal(shelf.get(700000)!.id, 700000)

  status = 429
  assert.equal(await shelf.search('busy now'), 'busy')
  status = 400
  assert.equal(await shelf.search('!'), 'bad')
  status = 200
  down = true
  assert.equal(await shelf.search('nothing'), 'unreachable')
  shelf.want([400000])
  await new Promise(resolve => setTimeout(resolve, 150))
  assert.equal(shelf.trouble, 'unreachable')
  assert.equal(shelf.get(400000), undefined)
  down = false
  status = 503
  assert.equal(await shelf.search('anything'), 'off')
  assert.equal(shelf.trouble, 'off')
  shelf.dispose()
})
