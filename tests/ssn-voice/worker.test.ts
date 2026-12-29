/** The worker's dealings with Cloudflare's relay, with a stand-in for it. */
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'

// Not a plain import: the worker is checked against Cloudflare's types, which don't get on with the browser's.
const file = '../../workers/ssn/voice'
type Voice = {
  hasVoice: (env: unknown) => boolean
  buyPass: (env: unknown, now: number) => Promise<{ pass: { servers: { urls: string[] }[]; relay: boolean; until: number }; user: string }>
  tearUp: (env: unknown, user: string) => Promise<void>
  isSpent: (env: unknown, used?: number) => Promise<boolean>
  SsnVoiceMeter: new (ctx: unknown, env: unknown) => { fetch: (req: Request) => Promise<Response> }
}
const load = async () => (await import(file)) as Voice
const KEYS = { SSN_VOICE: 'on', TURN_KEY_ID: 'key', TURN_KEY_API_TOKEN: 'secret' }
const real = globalThis.fetch
afterEach(() => {
  globalThis.fetch = real
})
function relay(answer: () => Response) {
  const asked: { url: string; init?: RequestInit }[] = []
  globalThis.fetch = (async (url: string, init?: RequestInit) => (asked.push({ url, init }), answer())) as typeof fetch
  return asked
}

test('voice needs the setting and both halves of the key', async () => {
  const { hasVoice } = await load()
  assert.equal(hasVoice(KEYS), true)
  for (const env of [{}, { ...KEYS, SSN_VOICE: 'off' }, { ...KEYS, SSN_VOICE: undefined }, { ...KEYS, TURN_KEY_ID: '' }, { ...KEYS, TURN_KEY_API_TOKEN: undefined }]) assert.equal(hasVoice(env), false)
})

test('a pass holds the relay and nothing that could give an address away', async () => {
  const { buyPass } = await load()
  const asked = relay(() => Response.json({ iceServers: [{ urls: ['stun:a'] }, { urls: ['turn:b', 'turns:b'], username: 'me', credential: 'c' }] }, { status: 201 }))
  const { pass, user } = await buyPass(KEYS, 1000)
  assert.deepEqual([pass, user], [{ servers: [{ urls: ['turn:b', 'turns:b'], username: 'me', credential: 'c' }], relay: true, until: 7_201_000 }, 'me'])
  assert.match(asked[0].url, /\/turn\/keys\/key\/credentials\/generate-ice-servers$/)
  assert.ok(!JSON.stringify(pass).includes('secret'), 'the key itself stays here')
})

test('a relay that says no, or nothing useful, gives no pass, and an error never holds the key', async () => {
  const { buyPass, tearUp } = await load()
  for (const answer of [() => new Response('secret', { status: 401 }), () => Response.json({ iceServers: [{ urls: ['stun:a'] }] })]) {
    relay(answer)
    await assert.rejects(buyPass(KEYS, 0), error => error instanceof Error && !error.message.includes('secret'))
  }
  const asked = relay(() => assert.fail('down'))
  await tearUp(KEYS, 'a/b')
  assert.match(asked[0].url, /credentials\/a%2Fb\/revoke$/)
})

test('the meter remembers across a restart and says when the month is spent', async () => {
  const { SsnVoiceMeter, isSpent } = await load()
  const kept = new Map<string, unknown>()
  const ctx = { storage: { kv: { get: (key: string) => kept.get(key), put: (key: string, value: unknown) => void kept.set(key, structuredClone(value)) } } }
  // A fresh one each time, as after a nap.
  const env = { VOICE_GB: '1', VOICE_METER: { idFromName: (name: string) => name, get: () => ({ fetch: (url: string, init: RequestInit) => new SsnVoiceMeter(ctx, { VOICE_GB: '1' }).fetch(new Request(url, init)) }) } }
  assert.equal(await isSpent(env), false)
  assert.equal(kept.size, 0, 'asking writes nothing down')
  assert.equal(await isSpent(env, 6e8), false)
  assert.equal(await isSpent(env, 6e8), true)
  assert.equal(await isSpent(env), true)
})
