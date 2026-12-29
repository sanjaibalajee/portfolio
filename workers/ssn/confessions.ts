import { Box, readAsk, readConfessMode, type Answer, type Ask, type BoxState } from '../../lib/ssn-live/confessions'

/** What the confession board needs from the worker's settings. */
export interface ConfessEnv {
  CONFESSIONS: DurableObjectNamespace
  BOARD_READS: RateLimit
  SSN_CONFESS?: string
  /** Two secrets to set before the board goes public. This one is mixed into address hashes. */
  ADDRESS_SALT?: string
  /** And this one takes a confession down; how is written beside the route, in lib/ssn-live/confessions.ts. */
  SSN_CONFESS_KEY?: string
}

type Reply = (body: string, status?: number, cache?: string) => Response

/** How long an answer about what is on the board is reused, in milliseconds, here and in Cloudflare's cache in front. */
const FRESH = 5000
let kept: { at: number; body: string } | null = null

/** Everything under `/confessions`. There is one board for all campuses, so whoever is only reading it seldom gets as far as the object. `from` is the address, hashed. */
export async function confess(req: Request, env: ConfessEnv, reply: Reply, from: () => Promise<string>) {
  const { method, headers } = req
  const ask = await readAsk({
    method, address: headers.get('CF-Connecting-IP') ?? '', path: new URL(req.url).pathname, body: req.body as AsyncIterable<Uint8Array> | null,
    authorization: headers.get('Authorization'), salt: env.ADDRESS_SALT ?? 'ssn', secret: env.SSN_CONFESS_KEY, now: Date.now(),
  })
  if (typeof ask === 'number') return reply('null', ask)
  const reading = ask.kind === 'read'
  const held = () => (kept && Date.now() - kept.at < FRESH ? kept.body : null)
  const shared = `public, max-age=${FRESH / 1000}`
  const known = reading && held()
  if (known) return reply(known, 200, shared)
  // The owner is never kept waiting by whoever shares their address.
  const { success } = ask.kind === 'remove' ? { success: true } : await env.BOARD_READS.limit({ key: `confess ${await from()}` }).catch(() => ({ success: true }))
  if (!success) return reading && kept ? reply(kept.body) : reply('null', 429)
  try {
    const box = env.CONFESSIONS.get(env.CONFESSIONS.idFromName('confessions'), { locationHint: 'apac' })
    const response = await box.fetch('https://confessions/', { method: 'POST', body: JSON.stringify(ask) })
    const body = await response.text()
    if (reading && response.ok) kept = { at: Date.now(), body }
    else if (response.ok) kept = null
    return reply(body, response.status, reading && response.ok ? shared : undefined)
  } catch {
    return reading && kept ? reply(kept.body) : reply('null', 503)
  }
}

const SWEEP_EVERY = 3 * 3_600_000

/** The one board. Only this worker's front door can reach it, and it never hears an address, only hashes. */
export class SsnConfessions {
  private box: Box

  constructor(readonly ctx: DurableObjectState, readonly env: ConfessEnv) {
    this.box = new Box(ctx.storage.kv.get<BoxState>('box'))
  }

  async fetch(req: Request) {
    const { status, body, changed }: Answer = this.box.answer((await req.json()) as Ask, readConfessMode(this.env.SSN_CONFESS), Date.now())
    if (changed) await this.save()
    return Response.json(body, { status })
  }

  /** Nobody may come by for a month, and what has to go has to go all the same. */
  async alarm() {
    this.box.tidy(Date.now())
    await this.save()
  }

  private async save() {
    this.ctx.storage.kv.put('box', this.box.state)
    if (!this.box.isEmpty && (await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + SWEEP_EVERY)
  }
}
