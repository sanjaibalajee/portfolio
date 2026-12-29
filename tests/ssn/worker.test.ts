/** The worker's front door, with stand-ins for what Cloudflare provides. */
import assert from 'node:assert/strict'
import { test } from 'node:test'

// Not a plain import: the worker is checked against Cloudflare's types, which don't get on with the browser's.
const file = '../../workers/ssn/index'
type Worker = { fetch: (req: Request, env: unknown, ctx: unknown) => Promise<Response> }

const ORIGIN = 'https://www.example.com'

function setUp({ reads = Infinity } = {}) {
  const asked = { boards: 0, lobby: [] as string[], arrivals: 0, reads: 0 }
  const stubs = (answer: (url: string) => Response) => ({ idFromName: () => '', get: () => ({ fetch: async (url: string) => answer(url) }) })
  const env = {
    ALLOWED_ORIGINS: ORIGIN,
    ARRIVALS: { limit: async () => ({ success: ++asked.arrivals > 0 }) },
    BOARD_READS: { limit: async () => ({ success: ++asked.reads <= reads }) },
    BOARDS: stubs(() => (asked.boards++, Response.json([{ name: 1, look: 2, value: 3 }]))),
    LOBBY: stubs(url => (asked.lobby.push(url), Response.json({ campus: 'ccccc' }))),
  }
  const later: Promise<unknown>[] = []
  const get = async (path: string) => ((await import(file)) as { default: Worker }).default.fetch(new Request(`https://live.example${path}`, { headers: { Origin: ORIGIN } }), env, { waitUntil: (task: Promise<unknown>) => void later.push(task) })
  return { asked, get }
}

test('thirty-two people opening a board at once ask the one object once', async () => {
  const { asked, get } = setUp()
  const answers = await Promise.all(Array.from({ length: 32 }, () => get('/boards/coffee')))
  assert.ok(answers.every(answer => answer.status === 200))
  assert.deepEqual(await answers[31].json(), [{ name: 1, look: 2, value: 3 }])
  assert.equal(asked.boards, 1)
  assert.match(answers[0].headers.get('Cache-Control') ?? '', /public/)
})

test('board reads have an allowance of their own', async () => {
  const { asked, get } = setUp({ reads: 0 })
  assert.equal((await get('/boards/cricket')).status, 429)
  assert.deepEqual([asked.boards, asked.arrivals], [0, 0])
})

test('the lobby hears of every campus that said no, and of nothing else', async () => {
  const { asked, get } = setUp()
  await get('/campus?not=ccccc,ddddd,<script>,fffff')
  assert.equal(new URL(asked.lobby[0]).searchParams.get('not'), 'ccccc,ddddd,fffff')
})
