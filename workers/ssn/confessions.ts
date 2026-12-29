import { Box, isOwners, publicMode, readAsk, type Answer, type Ask, type BoxState } from '../../lib/ssn-live/confessions'
import { ask as askObject } from './ask'

/** What the confession board needs from the worker's settings. */
export interface ConfessEnv {
  CONFESSIONS: DurableObjectNamespace
  BOARD_READS: RateLimit
  SSN_CONFESS?: string
  /** The two secrets free text needs, or the board takes ready-made halves only. This one is mixed into address hashes. */
  ADDRESS_SALT?: string
  /** And this one is the owner's, to see what was hidden, put it back or remove it. How is in README.md. */
  SSN_CONFESS_KEY?: string
}

type Reply = (body: string, status?: number, cache?: string) => Response

/** How long this copy of the worker uses an answer about what is up, in milliseconds and counted from when it asked. A slip taken down can be seen for this long and never again. */
const FRESH = 2000
const PATIENCE = 4000
let kept: { at: number; body: string } | null = null
/** The board being read this moment, so that a crowd opening it asks once. */
let asking: ReturnType<typeof askBoard> | null = null
/** Goes up when the board may have changed, and an answer from before that is not worth keeping. */
let turn = 0

const LOST = { ok: false, status: 503, body: 'null' }
const askBoard = (env: ConfessEnv, ask: Ask, patience = PATIENCE) =>
  askObject(env.CONFESSIONS.get(env.CONFESSIONS.idFromName('confessions'), { locationHint: 'apac' }), 'https://confessions/', patience, { method: 'POST', body: JSON.stringify(ask) })
    .catch(() => LOST)

async function readAnew(env: ConfessEnv) {
  const asked = turn
  // An answer that was held up says what was there when it set out, so a late one is no use. Then it is asked once more.
  for (let tries = 0; tries < 2; tries++) {
    const at = Date.now()
    const answer = await askBoard(env, { kind: 'read' }, FRESH)
    if (!answer.ok || Math.abs(Date.now() - at) >= FRESH) continue
    if (asked === turn) kept = { at, body: answer.body }
    return answer
  }
  return LOST
}

/**
 * Everything under `/confessions`. There is one board for all campuses, so whoever is only reading it seldom gets as far as the object.
 * No answer is marked public: Cloudflare's cache may hand out an old one while it fetches the next, and a slip that has been taken down must stay down.
 * `from` is the address, hashed.
 */
export async function confess(req: Request, env: ConfessEnv, reply: Reply, from: () => Promise<string>, later: (task: Promise<unknown>) => void) {
  const { method, headers } = req
  const ask = await readAsk({
    method, address: headers.get('CF-Connecting-IP') ?? '', path: new URL(req.url).pathname, body: req.body as AsyncIterable<Uint8Array> | null,
    authorization: headers.get('Authorization'), salt: env.ADDRESS_SALT || 'ssn', secret: env.SSN_CONFESS_KEY, now: Date.now(),
  })
  if (typeof ask === 'number') return reply('null', ask)
  const isAllowed = async (what: string) => (await env.BOARD_READS.limit({ key: `${what} ${await from()}` }).catch(() => ({ success: true }))).success

  if (ask.kind === 'read') {
    const held = () => (kept && Math.abs(Date.now() - kept.at) < FRESH ? { status: 200, body: kept.body } : asking)
    // Somebody else may have asked while the limiter thought about it.
    const known = held() ?? ((await isAllowed('confess')) ? held() : { status: 429, body: 'null' })
    if (known) {
      const { status, body } = await known
      return reply(body, status)
    }
    const mine = readAnew(env).finally(() => {
      if (asking === mine) asking = null
    })
    asking = mine
    // Others may be waiting for this even if whoever asked first has gone.
    later(mine)
    const { status, body } = await mine
    return reply(body, status)
  }

  // The owner is never kept waiting by whoever shares their address, nor a report by whoever has been busy with the rest.
  if (!isOwners(ask) && !(await isAllowed(ask.kind === 'report' ? 'confess-report' : 'confess'))) return reply('null', 429)
  const { status, body } = await askBoard(env, ask)
  // Whatever came back, it may have been done.
  if (ask.kind !== 'hidden') {
    turn++
    kept = asking = null
  }
  return reply(body, status)
}

const HOUR = 3_600_000
const SWEEP_EVERY = 3 * HOUR
/** Said once by each copy of the worker, however often the board wakes up. Names what is missing and nothing else. */
let hasSaid = false

/** The one board. Only this worker's front door can reach it, and it never hears an address, only hashes. */
export class SsnConfessions {
  private box: Box

  constructor(readonly ctx: DurableObjectState, readonly env: ConfessEnv) {
    this.box = new Box(ctx.storage.kv.get<BoxState>('box'))
  }

  private mode() {
    const { mode, missing } = publicMode(this.env)
    if (missing.length && !hasSaid) console.warn(`the confession board takes ready-made halves only until these are set: ${missing.join(', ')}`)
    hasSaid ||= missing.length > 0
    return mode
  }

  async fetch(req: Request) {
    const { status, body, changed }: Answer = this.box.answer((await req.json()) as Ask, this.mode(), Date.now())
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
    // On the hour, as when it was set is written down as well.
    if (!this.box.isEmpty && (await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Math.ceil((Date.now() + SWEEP_EVERY) / HOUR) * HOUR)
  }
}
