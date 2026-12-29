/**
 * The confession board: what may go up, who may put it up, and when it comes down. The worker and the local server both turn
 * a request into an `Ask` with `readAsk` and hand it to the one `Box`, so they can't behave differently.
 *
 * What is kept: the newest 60 confessions for 30 days, with their counts and nothing about who wrote them. Apart from
 * those, and for limits only: a hash of an address that changes daily and is dropped after a day, and for a report four letters
 * of a hash that is different for every slip, which tells two reporters apart and leads back to nobody.
 */
import { BRANCHES, FIRSTS, SECONDS, SIGNERS } from './confession-words'
import { take, type Allowance } from './limits'
import { givesContact, isRead, isRude, tidy } from './manners'
import { readChatMode, type ChatMode } from './protocol'

/**
 * The SSN_CONFESS setting: `on` for free text, `phrases` for ready-made halves only, `off` to leave the board to be read. It has
 * nothing to do with the chat's. Left out it is `on`, and a word it doesn't know is taken as the careful one.
 */
export const readConfessMode = (value: string | undefined) => readChatMode(value, value?.trim() ? 'phrases' : 'on')

export const LONGEST_SLIP = 120
export const MOST_SLIPS = 60
const DAY = 86_400_000
export const KEPT_FOR = 30 * DAY
/** Between two confessions from one address, and how many of them in a day. A hostel shares one address. */
export const APART = 180_000
export const A_DAY = 40
/** Reports, each from another address, before a slip is gone for everybody. */
export const ENOUGH_REPORTS = 3
/** The largest request anyone may send, in bytes: 120 letters of any script, and what goes round them. */
const LARGEST_ASK = 1024
const MOST_ADDRESSES = 2000
const MOST_COUNTED = 9999

/** Which signer, and which branch. Indexes into SIGNERS and BRANCHES. */
export type Who = [number, number]
export type Slip = { id: string; text: string; who: Who; same: number; knew: number }
export type Counts = { same: number; knew: number }
export type Reaction = keyof Counts
/** What the page is told. */
export type Told = { mode: ChatMode; slips: Slip[] }

/** Why a confession wasn't taken. */
export type Why = 'closed' | 'ready-made only' | 'short' | 'long' | 'rude' | 'contact' | 'letters' | 'up already' | 'soon' | 'enough'
export type Pinned = { slip: Slip } | { why: Why; /** Milliseconds until it is worth trying again. */ wait?: number }

/** `a third year, ece`. */
export const signed = ([signer, branch]: Who) => `${SIGNERS[signer] ?? SIGNERS[0]}${BRANCHES[branch] ? `, ${BRANCHES[branch]}` : ''}`
export const isWho = (value: unknown): value is Who =>
  Array.isArray(value) && value.length === 2 && value.every(Number.isInteger) && value[0] in SIGNERS && value[1] in BRANCHES
export const joined = (first: number, second: number) => (FIRSTS[first] && SECONDS[second] ? `${FIRSTS[first]} ${SECONDS[second]}` : null)

const SLIP_ID = /^[0-9a-f]{8}$/

const BRANCH = '(?:cse?|it|ece?|eee?|mech?|me|civil|ce|bme?|chem?|ch)'
/** What the chat's own checks let through and a wall in public shouldn't have: register and roll numbers, and names used elsewhere. */
const POINTS_AT = [
  /\d{5,}/,
  /\d(?:[\s./-]?\d){6,}/,
  // 21cse045 and cse21045, but not a batch: cse 2025.
  new RegExp(`\\b\\d{2,4}[\\s/-]*${BRANCH}[\\s/-]*[a-z]?[\\s/-]*\\d{1,4}\\b`),
  /\b(?:cse?|ece?|eee?|mech|civil|bme|chem)[\s/-]*(?!20\d\d\b)\d{2}[\s/-]*\d{1,4}\b/,
  /\b(?:it|me|ce|ch|bm)\d{3,6}\b/,
  /\b(?:roll|reg(?:ister|d|n)?|registration|enrol?l?ment)\s*(?:no|num|number|id|#)\W*(?:is|was)?\W*\d/,
  /@|\b(?:at|dot)\s*(?:gmail|yahoo|hotmail|outlook)\b|[([]\s*at\s*[)\]]/,
  /[\p{L}\p{N}]_+[\p{L}\p{N}]/u,
  // The number on somebody's bike.
  /\b(?:tn|py|ka|kl|ap|ts)[\s-]*\d{1,2}[\s-]*[a-z]{1,3}[\s-]*\d{3,4}\b/,
]

/** Why these words can't go up, or null when they can. Runs on the page for a quick answer, and on the server, which has the last word. */
export function objection(text: string): Why | null {
  const line = tidy(text)
  if (!line || line.replace(/[^\p{L}]/gu, '').length < 4) return 'short'
  if (Array.from(line).length > LONGEST_SLIP) return 'long'
  // Digits of other scripts are only ever used here to get past this.
  const read = line.normalize('NFKC').toLowerCase()
  if (/[^\P{Nd}0-9]/u.test(read) || POINTS_AT.some(pattern => pattern.test(read))) return 'contact'
  // Last, so that a stranger's alphabet is only blamed when nothing else is wrong.
  return isRude(line) ? 'rude' : givesContact(line) ? 'contact' : isRead(line) ? null : 'letters'
}

const lettersOf = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')

/** `from` is the address's hash today and yesterday, so a limit isn't forgotten at midnight. `tag` is its mark on this slip alone. */
type Asker = { from: [string, string]; tag: string }
export type Ask =
  | { kind: 'read' }
  | (Asker & { kind: 'pin'; who: Who; text: string } )
  | (Asker & { kind: 'made'; who: Who; first: number; second: number })
  | (Asker & { kind: 'same' | 'knew' | 'report'; id: string })
  | { kind: 'remove'; id: string }
export type Answer = { status: number; body: unknown; /** Worth writing down. */ changed: boolean }

/** A request, as either server has it. */
export type Knock = {
  method: string
  /** From `/confessions` on. */
  path: string
  body: AsyncIterable<Uint8Array> | null
  address: string
  authorization: string | null
  salt: string
  /** The owner's secret. Unset or under 16 characters, and nothing can be removed. */
  secret: string | undefined
  now: number
}

const digest = async (text: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
const hashed = async (text: string, letters: number) => [...await digest(text)].map(byte => byte.toString(16).padStart(2, '0')).join('').slice(0, letters)

async function askerOf({ address, salt, now }: Knock, id: string): Promise<Asker> {
  // One household or phone holds a whole /64 of IPv6 addresses.
  const place = address.includes(':') ? address.split(':').slice(0, 4).join(':') : address
  const on = (time: number) => hashed(`${salt}:confess:${new Date(time).toISOString().slice(0, 10)}:${place}`, 16)
  const [today, yesterday, tag] = await Promise.all([on(now), on(now - DAY), hashed(`${salt}:${id}:${place}`, 4)])
  return { from: [today, yesterday], tag }
}

async function readSmall(body: Knock['body']) {
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of body ?? []) {
    size += chunk.length
    // Read to the end, or the other side never hears why, unless it is a flood.
    if (size > LARGEST_ASK * 64) return null
    if (size <= LARGEST_ASK) chunks.push(chunk)
  }
  if (size > LARGEST_ASK) return null
  const whole = new Uint8Array(size)
  let at = 0
  for (const chunk of chunks) {
    whole.set(chunk, at)
    at += chunk.length
  }
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(whole))
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** Compares hashes, so that how long it takes says nothing about how much of the secret was right. */
async function isOwner({ secret = '', authorization }: Knock) {
  const [wanted, given] = await Promise.all([digest(`Bearer ${secret}`), digest(authorization ?? '')])
  return wanted.reduce((wrong, byte, i) => wrong | (byte ^ given[i]), 0) === 0
}

/** What somebody is asking for, or the status to turn them away with. */
export async function readAsk(knock: Knock): Promise<Ask | number> {
  const { method, path, body, secret } = knock
  const [, , id, what, extra] = path.split('/')
  if (extra !== undefined) return 404
  /*
   * Taking one down, for the owner. Set SSN_CONFESS_KEY on the live server to any random text of 16 characters or more
   * (`npx wrangler secret put SSN_CONFESS_KEY --config workers/ssn/wrangler.jsonc`, or in the environment of
   * `npm run dev:ssn`); without it this route doesn't exist. Then find the slip's id, and remove it:
   *   curl -s -H 'Origin: https://www.sanjaibalajee.com' https://<live server>/confessions
   *   curl -X DELETE -H 'Origin: https://www.sanjaibalajee.com' -H "Authorization: Bearer $SSN_CONFESS_KEY" https://<live server>/confessions/<id>
   * `all` instead of an id clears every slip at once.
   * The origin is any in ALLOWED_ORIGINS. Pages may show a removed slip for a few seconds, and an open panel until it is opened again.
   */
  if (method === 'DELETE') {
    if (!secret || secret.length < 16) return 404
    if (!(await isOwner(knock))) return 403
    return what === undefined && id && (id === 'all' || SLIP_ID.test(id)) ? { kind: 'remove', id } : 404
  }
  if (method === 'GET') return id === undefined ? { kind: 'read' } : 404
  if (method !== 'POST') return 405
  if (id === undefined) {
    const sent = await readSmall(body)
    if (!sent || !isWho(sent.who)) return 400
    const asker = await askerOf(knock, '')
    const { who, text, first, second } = sent
    if (typeof text === 'string') return { ...asker, kind: 'pin', who, text }
    return typeof first === 'number' && typeof second === 'number' && joined(first, second) ? { ...asker, kind: 'made', who, first, second } : 400
  }
  if (!SLIP_ID.test(id) || (what !== 'same' && what !== 'knew' && what !== 'report')) return 404
  return { ...await askerOf(knock, id), kind: what, id }
}

type KeptSlip = Slip & { /** The day it went up, and no closer than that, or the limits below could say whose it is. */ day: number }
export type BoxState = {
  slips: KeptSlip[]
  /** The marks of whoever has reported each slip. */
  reports: Record<string, string[]>
  /** When each address last confessed, by its hash of that day. */
  pins: Record<string, number[]>
}
const blank = (): BoxState => ({ slips: [], reports: {}, pins: {} })
const dayOf = (now: number) => Math.floor(now / DAY)

const fresh = () => [...crypto.getRandomValues(new Uint8Array(4))].map(byte => byte.toString(16).padStart(2, '0')).join('')
const ok = (body: unknown, changed = true): Answer => ({ status: 200, body, changed })
const no = (status: number, body: unknown = null): Answer => ({ status, body, changed: false })

export class Box {
  /** What each address has left to press. Only in memory: it is about this minute. */
  private presses = new Map<string, Allowance>()

  constructor(readonly state: BoxState = blank()) {}

  answer(ask: Ask, mode: ChatMode, now: number): Answer {
    const old = this.tidy(now)
    const answer = this.decide(ask, mode, now)
    return old ? { ...answer, changed: true } : answer
  }

  /** Takes down what is too old, and forgets addresses after a day. Says whether there was any. */
  tidy(now: number) {
    const { state } = this
    const before = state.slips.length + Object.keys(state.pins).length
    state.slips = state.slips.filter(({ day }) => dayOf(now) - day < KEPT_FOR / DAY).slice(0, MOST_SLIPS)
    for (const [from, times] of Object.entries(state.pins)) if (times.every(time => Math.abs(now - time) >= DAY)) delete state.pins[from]
    this.forget()
    return state.slips.length + Object.keys(state.pins).length !== before
  }

  /** Whether anything is left that will have to be taken down one day. */
  get isEmpty() {
    return !this.state.slips.length && !Object.keys(this.state.pins).length
  }

  /** Reports of slips that are no longer there. */
  private forget() {
    const { slips, reports } = this.state
    const up = new Set(slips.map(({ id }) => id))
    for (const id of Object.keys(reports)) if (!up.has(id)) delete reports[id]
  }

  private decide(ask: Ask, mode: ChatMode, now: number): Answer {
    if (ask.kind === 'read') return ok(this.told(mode), false)
    if (ask.kind === 'remove') return this.remove(ask.id)
    if (!this.mayPress(ask.from[0], now)) return no(429)
    if (ask.kind === 'pin' || ask.kind === 'made') return this.pin(ask, mode, now)
    const slip = this.find(ask.id)
    if (!slip) return no(404)
    return ask.kind === 'report' ? this.report(ask.id, ask.tag) : this.react(slip, ask.kind)
  }

  private told(mode: ChatMode): Told {
    return { mode, slips: this.state.slips.map(({ id, text, who, same, knew }) => ({ id, text, who, same, knew })) }
  }

  private mayPress(from: string, now: number) {
    if (this.presses.size > MOST_ADDRESSES) this.presses.clear()
    const press = this.presses.get(from) ?? { left: 40, at: now }
    this.presses.set(from, press)
    return take(press, now, 0.7, 40)
  }

  private find(id: string) {
    return this.state.slips.find(slip => slip.id === id)
  }

  private pin(ask: Extract<Ask, { kind: 'pin' | 'made' }>, mode: ChatMode, now: number): Answer {
    const refuse = (why: Why, wait?: number) => no(why === 'soon' || why === 'enough' ? 429 : why === 'closed' || why === 'ready-made only' ? 403 : 422, { why, wait } satisfies Pinned)
    if (mode === 'off') return refuse('closed')
    if (ask.kind === 'pin' && mode !== 'on') return refuse('ready-made only')
    const why = ask.kind === 'pin' && objection(ask.text)
    if (why) return refuse(why)
    const text = ask.kind === 'pin' ? tidy(ask.text)! : joined(ask.first, ask.second)!
    const { state } = this
    const letters = lettersOf(text)
    if (state.slips.some(slip => lettersOf(slip.text) === letters)) return refuse('up already')

    const times = ask.from.flatMap(from => state.pins[from] ?? []).filter(time => Math.abs(now - time) < DAY)
    const since = Math.min(Infinity, ...times.map(time => Math.abs(now - time)))
    if (since < APART) return refuse('soon', APART - since)
    if (times.length >= A_DAY) return refuse('enough', DAY - Math.max(...times.map(time => Math.abs(now - time))))
    ;(state.pins[ask.from[0]] ??= []).push(now)
    const addresses = Object.keys(state.pins)
    if (addresses.length > MOST_ADDRESSES) delete state.pins[addresses[0]]

    const slip: Slip = { id: fresh(), text, who: ask.who, same: 0, knew: 0 }
    state.slips = [{ ...slip, day: dayOf(now) }, ...state.slips].slice(0, MOST_SLIPS)
    this.forget()
    return ok({ slip } satisfies Pinned)
  }

  private react(counts: Counts, how: Reaction): Answer {
    counts[how] = Math.min(MOST_COUNTED, counts[how] + 1)
    return ok({ same: counts.same, knew: counts.knew })
  }

  private report(id: string, tag: string): Answer {
    const by = this.state.reports[id] ??= []
    if (!by.includes(tag)) by.push(tag)
    if (by.length >= ENOUGH_REPORTS) this.takeDown(id)
    // How many there have been is nobody's business.
    return ok(true)
  }

  private remove(id: string): Answer {
    if (id === 'all') {
      const removed = this.state.slips.length
      this.state.slips = []
      this.forget()
      return ok({ removed })
    }
    if (!this.find(id)) return no(404)
    this.takeDown(id)
    return ok({ removed: 1 })
  }

  private takeDown(id: string) {
    const { state } = this
    state.slips = state.slips.filter(slip => slip.id !== id)
    delete state.reports[id]
  }
}
