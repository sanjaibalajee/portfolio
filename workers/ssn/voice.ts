import { Meter, readLimit, type MeterState } from '../../lib/ssn-live/voice-meter'
import type { Pass } from '../../lib/ssn-live/wire'
import { ask } from './ask'

/** What voice needs from the worker's settings. */
export interface VoiceEnv {
  VOICE_METER: DurableObjectNamespace
  /** 'on' or anything else for off. It also needs the two secrets, which are a TURN key from Cloudflare's dashboard. */
  SSN_VOICE?: string
  /** Gigabytes the relay may carry in a month before voice closes until the next. Unset means 800. */
  VOICE_GB?: string
  TURN_KEY_ID?: string
  TURN_KEY_API_TOKEN?: string
}

const TURN = 'https://rtc.live.cloudflare.com/v1/turn/keys'
/** The page asks for another before this is over. Short, since whoever copies one can use the relay for as long. */
const LASTS = 2 * 3600
const PATIENCE = 4000

export const hasVoice = (env: VoiceEnv) => env.SSN_VOICE?.trim() === 'on' && !!env.TURN_KEY_ID && !!env.TURN_KEY_API_TOKEN

const call = (env: VoiceEnv, path: string, body?: unknown) => {
  const limit = new AbortController()
  const timer = setTimeout(() => limit.abort(), PATIENCE)
  return fetch(`${TURN}/${env.TURN_KEY_ID}/credentials/${path}`, {
    method: 'POST', signal: limit.signal, headers: { Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
  }).finally(() => clearTimeout(timer))
}

/** Lets one person through the relay for a while. Throws when Cloudflare won't. */
export async function buyPass(env: VoiceEnv, now: number): Promise<{ pass: Pass; user: string }> {
  const response = await call(env, 'generate-ice-servers', { ttl: LASTS })
  if (!response.ok) throw new Error(`the relay said ${response.status}`)
  const { iceServers } = (await response.json()) as { iceServers: { urls: string[]; username?: string; credential?: string }[] }
  // Only the relay itself. The other kind of server is for finding out your own address, which nobody here should be told.
  const servers = iceServers.filter(({ username }) => username)
  if (!servers.length) throw new Error('the relay gave no way in')
  return { pass: { servers, relay: true, until: now + LASTS * 1000 }, user: servers[0].username ?? '' }
}

/** For somebody who has left. If it doesn't get through, the pass runs out by itself. */
export const tearUp = (env: VoiceEnv, user: string) => call(env, `${encodeURIComponent(user)}/revoke`).then(() => {}, () => {})

/** Adds what a campus has used and says whether that was the last of it. If the meter can't be reached nobody is let in, but nobody is cut off. */
export async function isSpent(env: VoiceEnv, used = 0) {
  const { body } = await ask(env.VOICE_METER.get(env.VOICE_METER.idFromName('voice'), { locationHint: 'apac' }), `https://meter/?used=${used}`, PATIENCE)
  return (JSON.parse(body) as { spent: boolean }).spent
}

/** One for the whole site. Only this worker's campuses can reach it. */
export class SsnVoiceMeter {
  private meter: Meter

  constructor(readonly ctx: DurableObjectState, readonly env: VoiceEnv) {
    this.meter = new Meter(readLimit(env.VOICE_GB), ctx.storage.kv.get<MeterState>('month'))
  }

  async fetch(req: Request) {
    const used = Number(new URL(req.url).searchParams.get('used'))
    if (used > 0) {
      const before = this.meter.isSpent(Date.now())
      this.meter.add(used, Date.now())
      this.ctx.storage.kv.put('month', this.meter.state)
      if (!before && this.meter.isSpent(Date.now())) console.warn('voice has used up its gigabytes and is closed until next month')
    }
    return Response.json({ spent: this.meter.isSpent(Date.now()) })
  }
}
