/** The same conversation with the local server and with the worker, in each of the three modes. They must not be told apart. */
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { startServer } from '../../scripts/ssn/live-server'
import type { ChatMode } from '../../lib/ssn-live/protocol'

const ORIGIN = 'http://localhost:3421'
const SECRET = 'a long enough secret'
type Send = (path: string, init?: { method?: string; body?: string; headers?: Record<string, string>; origin?: string }) => Promise<{ status: number; body: unknown; origin: string | null }>

const read = async (response: Response) => {
  const text = await response.text()
  return { status: response.status, body: text ? (JSON.parse(text.startsWith('{') || text.startsWith('[') || text === 'true' ? text : 'null') as unknown) : null, origin: response.headers.get('Access-Control-Allow-Origin') }
}

const real = Date.now
let ahead = 0
Date.now = () => real() + ahead

const stops: (() => unknown)[] = []
after(async () => {
  Date.now = real
  for (const stop of stops) await stop()
})
/** The chat is always set to something else, as the board has nothing to do with it. */
const CHAT = { on: 'phrases', phrases: 'off', off: 'on' } as const
async function local(confess?: ChatMode, confessKey?: string): Promise<Send> {
  const server = startServer({ port: 0, host: '127.0.0.1', chat: CHAT[confess ?? 'on'], confess, confessKey })
  stops.push(server.stop)
  const port = await server.ready
  return async (path, { method, body, headers, origin = ORIGIN } = {}) => read(await fetch(`http://127.0.0.1:${port}/confessions${path}`, { method, body, headers: { ...headers, Origin: origin } }))
}

// Not a plain import: the worker is checked against Cloudflare's types, which don't get on with the browser's.
const file = '../../workers/ssn/index'
type Front = { fetch: (req: Request, env: unknown, ctx: unknown) => Promise<Response> }
type Thing = { fetch: (req: Request) => Promise<Response>; alarm: () => Promise<void> }
async function worker(confess?: ChatMode, key: string | undefined = SECRET, salt: string | undefined = 'salt') {
  // The worker reuses its last answer for a few seconds, and that one was another test's.
  ahead += 10_000
  const front = (await import(file)) as { default: Front; SsnConfessions: new (ctx: unknown, env: unknown) => Thing }
  const saved = new Map<string, unknown>()
  const clock = { alarm: null as number | null, asked: 0, allows: true, before: async () => {} }
  const storage = {
    kv: { get: (name: string) => structuredClone(saved.get(name)), put: (name: string, value: unknown) => void saved.set(name, structuredClone(value)) },
    getAlarm: async () => clock.alarm,
    setAlarm: async (at: number) => void (clock.alarm = at),
  }
  const env: Record<string, unknown> = { ALLOWED_ORIGINS: ORIGIN, SSN_CHAT: CHAT[confess ?? 'on'], SSN_CONFESS: confess, SSN_CONFESS_KEY: key, ADDRESS_SALT: salt, BOARD_READS: { limit: async () => ({ success: clock.allows }) } }
  let thing = new front.SsnConfessions({ storage }, env)
  env.CONFESSIONS = { idFromName: () => '', get: () => ({
    fetch: async (url: string, init: RequestInit) => {
      clock.asked++
      const answer = await thing.fetch(new Request(url, init))
      await clock.before()
      return answer
    },
  }) }
  let caching: string | null = null
  const send: Send = async (path, { method, body, headers, origin = ORIGIN } = {}) => {
    const response = await front.default.fetch(new Request(`https://live.example/confessions${path}`, { method, body, headers: { ...headers, Origin: origin, 'CF-Connecting-IP': '10.0.0.1' } }), env, { waitUntil() {} })
    caching = response.headers.get('Cache-Control')
    return read(response)
  }
  return { send, saved, clock, caching: () => caching, restart: () => void (thing = new front.SsnConfessions({ storage }, env)), get thing() { return thing } }
}

const post = (body: unknown) => ({ method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) })
const FREE = { text: 'i hid the duster', who: [3, 3] }
const MADE = { first: 0, second: 0, who: [0, 0] }
/** Everything a page or a stranger might try, one after another. Ids are not the same on both, so they are left out of what is compared. */
async function conversation(send: Send) {
  const heard: unknown[] = []
  const say = async (what: string, ...args: Parameters<Send>) => {
    const { status, body } = await send(...args)
    const plain = JSON.parse(JSON.stringify(body, (name, value: unknown) => (name === 'id' ? 'an id' : name === 'wait' ? 'a while' : value))) as unknown
    heard.push([what, status, plain])
    return body
  }
  await say('bad body', '', post('not json'))
  await say('huge body', '', post({ ...FREE, text: 'a'.repeat(3000) }))
  await say('odd signature', '', post({ ...FREE, who: [3, 99] }))
  await say('odd halves', '', post({ ...MADE, first: 99 }))
  await say('a link', '', post({ ...FREE, text: 'see www.example.com' }))
  await say('empty', '', post({ ...FREE, text: ' ' }))
  const free = await say('free text', '', post(FREE))
  const made = await say('ready-made', '', post(MADE))
  const id = [free, made].map(body => (body as { slip?: { id: string } } | null)?.slip?.id).find(Boolean)
  if (id) {
    await say('same', `/${id}/same`, post({}))
    await say('report', `/${id}/report`, post({}))
    await say('nothing hidden', '/hidden', { headers: { Authorization: `Bearer ${SECRET}` } })
    await say('hidden, no secret', '/hidden')
    await say('back up, no secret', `/${id}/restore`, post({}))
    await say('back up, never hidden', `/${id}/restore`, { ...post({}), headers: { Authorization: `Bearer ${SECRET}` } })
    await say('no secret', `/${id}`, { method: 'DELETE' })
    await say('wrong secret', `/${id}`, { method: 'DELETE', headers: { Authorization: 'Bearer nonsense' } })
  }
  await say('nobody\'s slip', '/12345678/same', post({}))
  await say('no such thing', '/12345678/shout', post({}))
  await say('too deep', '/12345678/same/again', post({}))
  await say('put', '', { method: 'PUT', body: '{}' })
  await say('read', '')
  if (id) {
    await say('right secret', `/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${SECRET}` } })
    await say('read again', '')
  }
  return heard as [string, number, { why?: string; mode?: string; slips?: { text: string }[] } | null][]
}

for (const mode of ['on', 'phrases', 'off'] as const) test(`with the board set to ${mode}, both servers say the same`, async () => {
  const [here, there] = [await conversation(await local(mode, SECRET)), await conversation((await worker(mode, SECRET)).send)]
  assert.deepEqual(here, there)
  const said = Object.fromEntries(here.map(([what, status, body]) => [what, { status, body }]))
  assert.equal(said.read.body?.mode, mode)
  assert.deepEqual(said.read.body?.slips?.map(({ text }) => text), { on: ['i hid the duster'], phrases: ['i still owe rishabs forty rupees'], off: [] }[mode])
  assert.equal(said['free text'].body?.why, { on: undefined, phrases: 'ready-made only', off: 'closed' }[mode])
  assert.equal(said['ready-made'].body?.why, { on: 'soon', phrases: undefined, off: 'closed' }[mode])
  if (mode !== 'off') assert.deepEqual([said['no secret'].status, said['wrong secret'].status, said['right secret'].status, said['read again'].body?.slips?.length], [403, 403, 200, 0])
})

test('left unset both take free text whatever the chat is set to, though the worker only with its two secrets', async () => {
  for (const each of [(await worker()).send, await local()]) {
    assert.equal((await each('', post(FREE))).status, 200)
    assert.equal(((await each('')).body as { mode: string }).mode, 'on')
    for (const Authorization of ['Bearer undefined', 'Bearer ']) assert.ok([403, 404].includes((await each('/all', { method: 'DELETE', headers: { Authorization } })).status))
  }
  assert.equal((await (await local())('/all', { method: 'DELETE', headers: { Authorization: 'Bearer undefined' } })).status, 404)
})

test('without either secret the worker takes ready-made halves only, and says why once and without the secret', async () => {
  const [warn, said] = [console.warn, [] as string[]]
  console.warn = (...words: unknown[]) => void said.push(words.join(' '))
  try {
    for (const [key, salt] of [['', 'salt'], ['too short', 'salt'], [SECRET, '']]) {
      const { send, restart } = await worker('on', key, salt)
      assert.equal(((await send('', post(FREE))).body as { why: string }).why, 'ready-made only')
      restart()
      assert.equal(((await send('')).body as { mode: string }).mode, 'phrases')
      assert.equal((await send('', post(MADE))).status, 200)
    }
  } finally {
    console.warn = warn
  }
  assert.equal(said.length, 1)
  assert.match(said[0], /SSN_CONFESS_KEY/)
  assert.doesNotMatch(said[0], /too short|a long enough secret/)
})

test('a crowd reading the board asks the object once, and nothing it says may be kept by a cache in front', async () => {
  const made = await worker('on')
  const answers = await Promise.all(Array.from({ length: 32 }, () => made.send('')))
  assert.ok(answers.every(({ status, body }) => status === 200 && (body as { mode: string }).mode === 'on'))
  assert.equal(made.clock.asked, 1)
  assert.equal(made.caching(), 'no-store')
})

test('a slip that has been taken down never comes back out of the worker\'s memory', async () => {
  const made = await worker('on')
  const { slip } = (await made.send('', post(FREE))).body as { slip: { id: string } }
  const slips = async () => {
    const { status, body } = await made.send('')
    return status === 200 ? (body as { slips: unknown[] }).slips.length : status
  }
  assert.equal(await slips(), 1)
  // An answer from before, held up on the way while the owner takes the slip down.
  ahead += 10_000
  let arrive = () => {}
  made.clock.before = () => new Promise(resolve => {
    arrive = resolve
    made.clock.before = async () => {}
  })
  const late = made.send('')
  while (made.clock.asked < 3) await new Promise(resolve => setTimeout(resolve, 1))
  assert.equal((await made.send(`/${slip.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${SECRET}` } })).status, 200)
  assert.equal(await slips(), 0, 'whoever asks now does not wait for that one')
  arrive()
  await late
  assert.equal(await slips(), 0, 'nor is it kept')

  // Held for too long, and nobody to ask.
  await made.send('', post({ ...FREE, text: 'i hid the chalk', who: [0, 0] }))
  ahead += 200_000
  await made.send('', post({ ...FREE, text: 'i hid the chalk' }))
  assert.equal(await slips(), 1)
  made.clock.allows = false
  ahead += 35 * 86_400_000
  assert.equal(await slips(), 429)
  made.clock.allows = true
  made.clock.before = async () => { throw new Error('gone') }
  assert.equal(await slips(), 503)
})

test('two seconds after a slip is taken down through another copy of the worker, nobody is shown it', async () => {
  const made = await worker('on')
  const { slip } = (await made.send('', post(FREE))).body as { slip: { id: string } }
  ahead += 10_000
  let arrive = () => {}
  let hasLeft = () => {}
  const left = new Promise<void>(resolve => (hasLeft = resolve))
  made.clock.before = () => new Promise(resolve => {
    arrive = resolve
    made.clock.before = async () => {}
    hasLeft()
  })
  const slow = made.send('')
  await left
  // Straight to the object, so this copy hears nothing of it.
  await made.thing.fetch(new Request('https://confessions/', { method: 'POST', body: JSON.stringify({ kind: 'remove', id: slip.id }) }))
  ahead += 3000
  arrive()
  const slips = ({ body }: { body: unknown }) => (body as { slips: unknown[] }).slips
  assert.deepEqual(slips(await slow), [], 'an answer three seconds old is asked for again')
  assert.deepEqual(slips(await made.send('')), [])
})

test('an answer is as old as the question, and is not kept for two seconds more', async () => {
  const made = await worker('on')
  const { slip } = (await made.send('', post(FREE))).body as { slip: { id: string } }
  ahead += 10_000
  made.clock.before = async () => {
    made.clock.before = async () => {}
    ahead += 1500
  }
  const count = async () => ((await made.send('')).body as { slips: unknown[] }).slips.length
  assert.equal(await count(), 1)
  await made.thing.fetch(new Request('https://confessions/', { method: 'POST', body: JSON.stringify({ kind: 'remove', id: slip.id }) }))
  ahead += 600
  assert.equal(await count(), 0)
})

test('only our own pages may ask, for this as for the rest', async () => {
  for (const each of [(await worker('on')).send, await local('on')]) {
    assert.equal((await each('', { origin: 'https://evil.example' })).status, 403)
    assert.equal((await each('', { ...post(FREE), origin: 'https://evil.example' })).status, 403)
    assert.equal((await each('')).origin, ORIGIN)
  }
})

test('the worker writes the board down, and comes back by itself to clear it', async () => {
  const made = await worker('on')
  await made.send('', post(FREE))
  assert.ok(made.clock.alarm)
  made.restart()
  assert.equal(((await made.send('', post(FREE))).body as { why: string }).why, 'up already')
  assert.equal(made.clock.alarm % 3_600_000, 0, 'on the hour, so that it does not say when somebody wrote')
  assert.ok(!JSON.stringify([...made.saved]).includes('10.0.0.1'))
  ahead += 31 * 86_400_000
  made.clock.alarm = null
  await made.thing.alarm()
  assert.deepEqual([(made.saved.get('box') as { slips: unknown[] }).slips, made.clock.alarm], [[], null])
})
