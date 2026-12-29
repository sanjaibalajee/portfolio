/**
 * The confession board: what may go up, who may put it up, and when it comes down. The worker and the local server both turn
 * a request into an `Ask` with `readAsk` and hand it to the one `Box`, so they can't behave differently.
 *
 * What is written down: the newest 60 confessions for 30 days, those hidden by reports for as long, and the day each went up. Apart
 * from those, and for limits only, how much each network did that day, under a hash that changes daily, and a total for those already forgotten (tally.ts); and for every
 * slip four letters of a hash for whoever reacted to it or reported it, different for each slip and each button, which tell two networks apart and
 * lead back to nobody. No time of day is ever written down, and lists are kept in an order that says nothing about when.
 */
import { networkOf } from './address'
import { BRANCHES, FIRSTS, SECONDS, SIGNERS } from './confession-words'
import { take, type Allowance } from './limits'
import { givesContact, isRead, isRude, plain, SIGNS, tidy, withoutTimes } from './manners'
import { readChatMode, type ChatMode } from './protocol'
import { DAY, dayOf, hoursUntil, Tally, type Days } from './tally'

/**
 * The SSN_CONFESS setting: `on` for free text, `phrases` for ready-made halves only, `off` to leave the board to be read. It has
 * nothing to do with the chat's. Left out it is `on`, and a word it doesn't know is taken as the careful one.
 */
export const readConfessMode = (value: string | undefined) => readChatMode(value, value?.trim() ? 'phrases' : 'on')

/** Shorter than this a secret is a guess, and counts as none. */
const SECRET_LENGTH = 16
const isSecret = (secret: string | undefined): secret is string => !!secret && secret.length >= SECRET_LENGTH

/** Free text in public needs somebody who can take it down and hashes nobody can undo. Without both secrets it is ready-made halves, and `missing` says which to set. */
export function publicMode({ SSN_CONFESS, SSN_CONFESS_KEY, ADDRESS_SALT }: { SSN_CONFESS?: string; SSN_CONFESS_KEY?: string; ADDRESS_SALT?: string }) {
  const wanted = readConfessMode(SSN_CONFESS)
  const missing = wanted === 'on' ? [!isSecret(SSN_CONFESS_KEY) && `SSN_CONFESS_KEY (${SECRET_LENGTH} characters or more)`, !ADDRESS_SALT?.trim() && 'ADDRESS_SALT'].filter(name => name !== false) : []
  return { mode: missing.length ? 'phrases' as const : wanted, missing }
}

export const LONGEST_SLIP = 120
export const MOST_SLIPS = 60
const KEPT_DAYS = 30
/** Between two confessions from one network, and how many of them in a day. A hostel shares one. */
export const APART = 180_000
export const A_DAY = 40
/**
 * Once the board is full every new slip pushes the oldest off. That is what is rationed, so a board with room takes a busy evening as it
 * comes. In a day one network may push off 10, so two of them get through a third of the board and need more than two days for all of it, and
 * everybody together 40: a full board still takes that many new ones in an evening, and 20 of what was up are there when the day is over.
 */
export const PUSHES = 10
export const ALL_PUSHES = 40
/** Reports, each from another network, before a slip is hidden from everybody. */
export const ENOUGH_REPORTS = 3
/** Slips one network may report in a day. Anybody reads the whole board in a sitting, and hardly ever finds ten to report. */
export const REPORTS_A_DAY = 10
/** Hidden slips the owner hasn't looked at. With so many waiting nobody is looking after the board, so it takes ready-made halves only until some are dealt with. None of them is dropped to make room. */
export const MOST_WAITING = 200
/** The largest request anyone may send, in bytes: 120 letters of any script, and what goes round them. */
const LARGEST_ASK = 1024
const MOST_ADDRESSES = 2000
/** Each one is kept as four letters, so there has to be an end to it. */
const MOST_COUNTED = 500

/** Which signer, and which branch. Indexes into SIGNERS and BRANCHES. */
export type Who = [number, number]
export type Slip = { id: string; text: string; who: Who; same: number; knew: number }
export type Counts = { same: number; knew: number }
export type Reaction = keyof Counts
/** What the page is told. */
export type Told = { mode: ChatMode; slips: Slip[] }

/** Why a confession wasn't taken. */
export type Why = 'closed' | 'ready-made only' | 'short' | 'long' | 'rude' | 'contact' | 'letters' | 'care' | 'up already' | 'taken down' | 'soon' | 'enough' | 'full'
export type Pinned = { slip: Slip } | { why: Why; /** Milliseconds until it is worth trying again, and only roughly: exactly when somebody last confessed is nobody's business. */ wait?: number }

/** `a third year, ece`. */
export const signed = ([signer, branch]: Who) => `${SIGNERS[signer] ?? SIGNERS[0]}${BRANCHES[branch] ? `, ${BRANCHES[branch]}` : ''}`
export const isWho = (value: unknown): value is Who =>
  Array.isArray(value) && value.length === 2 && value.every(Number.isInteger) && value[0] in SIGNERS && value[1] in BRANCHES
export const joined = (first: number, second: number) => (FIRSTS[first] && SECONDS[second] ? `${FIRSTS[first]} ${SECONDS[second]}` : null)

const SLIP_ID = /^[0-9a-f]{8}$/

/** What the chat's own checks let through and a wall in public shouldn't have: any long number, and names used elsewhere. */
const POINTS_AT = [
  /\d{5,}/,
  /\d(?:[^\p{L}\p{N},]?\d){6,}/u,
  /@|\b(?:at|dot)\s*(?:gmail|yahoo|hotmail|outlook)\b|[([]\s*at\s*[)\]]/,
  /[\p{L}\p{N}]_+[\p{L}\p{N}]/u,
  // The number on somebody's bike.
  /\b(?:tn|py|ka|kl|ap|ts)[\s-]*\d{1,2}[\s-]*[a-z]{1,3}[\s-]*\d{3,4}\b/,
]

/** Somebody who may be thinking of hurting themselves. They get a kind word and a number to call, never a place on a wall. */
const NEEDS_CARE = [
  /\b(?:kill(?:ing)?|hurt(?:ing)?|harm(?:ing)?|cut(?:ting)?|hang(?:ing)?) my ?self\b/,
  /\bsuicid(?:e|al)\b|\bself ?-?harm|\bend(?:ing)? (?:my life|it all)\b|\btak(?:e|ing) my (?:own )?life\b/,
  /\b(?:want|wanted|going|ready|wish|need) (?:to|i could) (?:just )?die\b|\bwanna (?:just )?die\b|\bwish i (?:was|were) (?:dead|never born)\b|\bbetter off (?:dead|without me)\b/,
  /\b(?:dont|do not|didnt|never) (?:really )?(?:want to|wanna) (?:live|be alive|exist|wake up)\b(?! (?:in|with|at|near|on|here|before|early|for|by|at)\b)|\bno (?:reason|point) (?:to live|(?:in )?living)\b/,
  /\btha?r?kolai\b|\bsa+ga(?:num|nu|lam|la?m|poren| poren)\b|\b(?:va+zha?|vazha) (?:pidikala|pudikala|virupam illa)/,
  /\b(?:khudkushi|aatma ?hatya)\b|\bmarna? (?:chahta|chahti|hai mujhe)\b|\bmar jaana chaht[ai]\b|\bjeena nahi(?:n)? chaht[ai]\b/,
  /தற்கொலை|சாகணும்|சாகப் ?போறேன்|வாழ பிடிக்கல|आत्महत्या|ख़?ुदकुशी|मरना चाहत|जीना नहीं चाहत/,
]

/** Read as it is and with the disguises off, as people soften these words too. */
const needsCare = (line: string) => [line.normalize('NFKC').toLowerCase(), plain(line), Array.from(plain(line), sign => SIGNS[sign] ?? sign).join('')].some(read => {
  const words = read.replace(/['\u2019]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
  return NEEDS_CARE.some(pattern => pattern.test(words))
})

/** Why these words can't go up, or null when they can. Runs on the page for a quick answer, and on the server, which has the last word. */
export function objection(text: string): Why | null {
  const line = tidy(text)
  if (!line || line.replace(/[^\p{L}]/gu, '').length < 4) return 'short'
  // Before anything else that could be wrong with it: nobody in trouble should be told off for how they put it.
  if (needsCare(line)) return 'care'
  if (Array.from(line).length > LONGEST_SLIP) return 'long'
  // Digits of other scripts are only ever used here to get past this.
  const read = line.normalize('NFKC').toLowerCase()
  const counted = withoutTimes(read)
  if (/[^\P{Nd}0-9]/u.test(read) || POINTS_AT.some(pattern => pattern.test(counted))) return 'contact'
  // Last, so that a stranger's alphabet is only blamed when nothing else is wrong.
  return isRude(line) ? 'rude' : givesContact(line) ? 'contact' : isRead(line) ? null : 'letters'
}

const lettersOf = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')

/** `from` is the network's hash today and yesterday, so a limit isn't forgotten at midnight. `tag` is its mark on this slip and this button alone. */
type Asker = { from: [string, string]; tag: string }
export type Ask =
  | { kind: 'read' }
  | (Asker & { kind: 'pin'; who: Who; text: string })
  | (Asker & { kind: 'made'; who: Who; first: number; second: number })
  | (Asker & { kind: 'same' | 'knew' | 'report'; id: string })
  /** The three only the owner can ask. */
  | { kind: 'hidden' }
  | { kind: 'restore'; id: string }
  | { kind: 'remove'; id: string }
export const isOwners = ({ kind }: Ask) => kind === 'hidden' || kind === 'restore' || kind === 'remove'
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
  /** The owner's secret. Unset or under 16 characters, and there is no owner. */
  secret: string | undefined
  now: number
}

const digest = async (text: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
const hashed = async (text: string, letters: number) => [...await digest(text)].map(byte => byte.toString(16).padStart(2, '0')).join('').slice(0, letters)

async function askerOf({ address, salt, now }: Knock, id: string): Promise<Asker> {
  const place = networkOf(address)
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

/** The status to turn away anybody but the owner with, or null. Compares hashes, so that how long it takes says nothing about how much of the secret was right. */
async function unlessOwner({ secret, authorization }: Knock) {
  if (!isSecret(secret)) return 404
  const [wanted, given] = await Promise.all([digest(`Bearer ${secret}`), digest(authorization ?? '')])
  return wanted.reduce((wrong, byte, i) => wrong | (byte ^ given[i]), 0) === 0 ? null : 403
}

/** What somebody is asking for, or the status to turn them away with. */
export async function readAsk(knock: Knock): Promise<Ask | number> {
  const { method, path, body } = knock
  const [, , id, what, extra] = path.split('/')
  if (extra !== undefined) return 404
  /*
   * For the owner. Set SSN_CONFESS_KEY on the live server to any random text of 16 characters or more
   * (`npx wrangler secret put SSN_CONFESS_KEY --config workers/ssn/wrangler.jsonc`, or in the environment of
   * `npm run dev:ssn`); without it none of these routes exist. The commands are in workers/ssn/README.md:
   *   GET    /confessions/hidden         what reports have hidden, with their ids
   *   POST   /confessions/<id>/restore   puts one back up, for good: no report can hide it again
   *   DELETE /confessions/<id>           removes one for good, hidden or not. `all` instead of an id removes every one of both
   */
  if (method === 'DELETE') return await unlessOwner(knock) ?? (what === undefined && id && (id === 'all' || SLIP_ID.test(id)) ? { kind: 'remove', id } : 404)
  if (method === 'GET' && id === 'hidden' && what === undefined) return await unlessOwner(knock) ?? { kind: 'hidden' }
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
  if (what === 'restore' && SLIP_ID.test(id)) return await unlessOwner(knock) ?? { kind: 'restore', id }
  if (!SLIP_ID.test(id) || (what !== 'same' && what !== 'knew' && what !== 'report')) return 404
  return { ...await askerOf(knock, `${id}:${what}`), kind: what, id }
}

type KeptSlip = Slip & {
  /** The day it went up, and no closer than that, or the limits could say whose it is. */
  day: number
  /** The owner has seen it and put it back, so reports no longer count. */
  cleared?: true
}
/** The marks of whoever has pressed each button on a slip, one after another in alphabetical order. */
type Marks = Record<Reaction | 'report', string>
/** Goes up when what is below changes. Of an older one only the slips are kept: version 1 had times beside its hashes. */
const STATE = 2
export type BoxState = { version: number; slips: KeptSlip[]; hidden: KeptSlip[]; marks: Record<string, Marks>; pins: Days; pushes: Days; reports: Days }
const blank = (slips: KeptSlip[] = []): BoxState => ({ version: STATE, slips, hidden: [], marks: {}, pins: {}, pushes: {}, reports: {} })

const MARK = 4
/** With one more mark in it, or null when that one is there already. */
function marked(marks: string, tag: string) {
  const all: string[] = marks.match(new RegExp(`.{${MARK}}`, 'g')) ?? []
  return all.includes(tag) ? null : [...all, tag].sort().join('')
}

const fresh = () => [...crypto.getRandomValues(new Uint8Array(4))].map(byte => byte.toString(16).padStart(2, '0')).join('')
const ok = (body: unknown, changed = true): Answer => ({ status: 200, body, changed })
const no = (status: number, body: unknown = null): Answer => ({ status, body, changed: false })
const STATUS: Partial<Record<Why, number>> = { soon: 429, enough: 429, full: 429, closed: 403, 'ready-made only': 403 }
const refuse = (why: Why, wait?: number) => no(STATUS[why] ?? 422, { why, wait } satisfies Pinned)

export class Box {
  readonly state: BoxState
  private pins: Tally
  private pushes: Tally
  private reports: Tally
  /** What each network has left to press, and when it last confessed. Only in memory, exact times and all: both are about these few minutes, and a restart forgives them. */
  private presses = new Map<string, Allowance>()
  private confessed = new Map<string, number>()
  /** Set until what was kept in an older shape has been written over. */
  private old: boolean

  constructor(kept?: BoxState) {
    this.old = !!kept && kept.version !== STATE
    this.state = kept?.version === STATE ? kept : blank(kept?.slips)
    this.pins = new Tally(this.state.pins)
    this.pushes = new Tally(this.state.pushes, true)
    this.reports = new Tally(this.state.reports)
  }

  answer(ask: Ask, mode: ChatMode, now: number): Answer {
    const old = this.tidy(now)
    const answer = this.decide(ask, mode === 'on' && this.state.hidden.length >= MOST_WAITING ? 'phrases' : mode, now)
    return old ? { ...answer, changed: true } : answer
  }

  /** How much there is that will have to go one day. */
  private get size() {
    const { slips, hidden } = this.state
    return slips.length + hidden.length + this.pins.size + this.pushes.size + this.reports.size
  }

  get isEmpty() {
    return !this.size
  }

  /** Takes down what is too old, and forgets networks that no limit is about any more. Says whether there was any. */
  tidy(now: number) {
    const { state, size, old } = this
    const isYoung = ({ day }: KeptSlip) => dayOf(now) - day < KEPT_DAYS
    state.slips = state.slips.filter(isYoung).slice(0, MOST_SLIPS)
    state.hidden = state.hidden.filter(isYoung)
    for (const tally of [this.pins, this.pushes, this.reports]) tally.tidy(now)
    for (const [from, at] of this.confessed) if (Math.abs(now - at) >= APART) this.confessed.delete(from)
    this.forget()
    this.old = false
    return old || this.size !== size
  }

  /** Marks on slips that are no longer there. */
  private forget() {
    const { slips, hidden, marks } = this.state
    const kept = new Set([...slips, ...hidden].map(({ id }) => id))
    for (const id of Object.keys(marks)) if (!kept.has(id)) delete marks[id]
  }

  private decide(ask: Ask, mode: ChatMode, now: number): Answer {
    if (ask.kind === 'read') return ok(this.told(mode), false)
    if (ask.kind === 'hidden') return ok({ slips: this.state.hidden.map(({ day, ...slip }) => ({ ...slip, up: new Date(day * DAY).toISOString().slice(0, 10) })) }, false)
    if (ask.kind === 'remove') return this.remove(ask.id)
    if (ask.kind === 'restore') return this.restore(ask.id)
    if (ask.kind === 'report') return this.report(ask, now)
    if (!this.mayPress(ask.from[0], now)) return no(429)
    return ask.kind === 'pin' || ask.kind === 'made' ? this.pin(ask, mode, now) : this.react(ask.id, ask.kind, ask.tag)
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

  private marksOf(id: string) {
    return this.state.marks[id] ??= { same: '', knew: '', report: '' }
  }

  private pin(ask: Extract<Ask, { kind: 'pin' | 'made' }>, mode: ChatMode, now: number): Answer {
    if (mode === 'off') return refuse('closed')
    if (ask.kind === 'pin' && mode !== 'on') return refuse('ready-made only')
    const why = ask.kind === 'pin' && objection(ask.text)
    if (why) return refuse(why)
    const text = ask.kind === 'pin' ? tidy(ask.text)! : joined(ask.first, ask.second)!
    const { state, pins, pushes } = this
    const letters = lettersOf(text)
    const isSaidIn = (slips: KeptSlip[]) => slips.some(slip => lettersOf(slip.text) === letters)
    if (isSaidIn(state.slips)) return refuse('up already')
    // Or whoever wrote it could put it straight back.
    if (isSaidIn(state.hidden)) return refuse('taken down')

    if (ask.from.some(from => this.confessed.has(from))) return refuse('soon', APART)
    const full = state.slips.length >= MOST_SLIPS
    const [own, pushed, all] = [(at: number) => pins.of(ask.from, at), (at: number) => pushes.of(ask.from, at), (at: number) => pushes.all(at)]
    if (own(now) >= A_DAY) return refuse('enough', hoursUntil(own, A_DAY, now))
    if (full && pushed(now) >= PUSHES) return refuse('enough', hoursUntil(pushed, PUSHES, now))
    if (full && all(now) >= ALL_PUSHES) return refuse('full', hoursUntil(all, ALL_PUSHES, now))
    this.confessed.set(ask.from[0], now)
    pins.add(ask.from[0], now)
    if (full) pushes.add(ask.from[0], now)

    const slip: Slip = { id: fresh(), text, who: ask.who, same: 0, knew: 0 }
    state.slips = [{ ...slip, day: dayOf(now) }, ...state.slips].slice(0, MOST_SLIPS)
    this.forget()
    return ok({ slip } satisfies Pinned)
  }

  /** Once for each network. Pressing it again is no mistake, and changes nothing. */
  private react(id: string, how: Reaction, tag: string): Answer {
    const slip = this.find(id)
    if (!slip) return no(404)
    const marks = this.marksOf(id)
    const next = marks[how].length < MOST_COUNTED * MARK ? marked(marks[how], tag) : null
    if (next !== null) {
      marks[how] = next
      slip[how]++
    }
    return ok({ same: slip.same, knew: slip.knew }, next !== null)
  }

  private report({ id, tag, from }: Extract<Ask, { id: string; tag: string }>, now: number): Answer {
    const slip = this.find(id)
    if (!slip) return no(404)
    // How many there have been, and that it no longer matters, is nobody's business.
    const next = slip.cleared ? null : marked(this.state.marks[id]?.report ?? '', tag)
    if (next === null) return ok(true, false)
    const own = (at: number) => this.reports.of(from, at)
    if (own(now) >= REPORTS_A_DAY) return refuse('enough', hoursUntil(own, REPORTS_A_DAY, now))
    if (this.reports.size >= MOST_ADDRESSES) return no(429)
    this.reports.add(from[0], now)
    this.marksOf(id).report = next
    if (next.length >= ENOUGH_REPORTS * MARK) this.hide(slip)
    return ok(true)
  }

  /** Off the board, and aside until the owner has had a look or its thirty days are over. */
  private hide(slip: KeptSlip) {
    const { state } = this
    state.slips = state.slips.filter(one => one !== slip)
    state.hidden = [slip, ...state.hidden]
    this.marksOf(slip.id).report = ''
    this.forget()
  }

  /** Goes to the front: where it was, the next confession might push it off again. */
  private restore(id: string): Answer {
    const { state } = this
    const slip = state.hidden.find(one => one.id === id)
    if (!slip) return no(404)
    state.hidden = state.hidden.filter(one => one !== slip)
    state.slips = [{ ...slip, cleared: true as const }, ...state.slips].slice(0, MOST_SLIPS)
    this.forget()
    return ok({ restored: 1 })
  }

  private remove(id: string): Answer {
    const { state } = this
    const stays = (slip: KeptSlip) => id !== 'all' && slip.id !== id
    const before = state.slips.length + state.hidden.length
    state.slips = state.slips.filter(stays)
    state.hidden = state.hidden.filter(stays)
    this.forget()
    const removed = before - state.slips.length - state.hidden.length
    return removed || id === 'all' ? ok({ removed }) : no(404)
  }
}
