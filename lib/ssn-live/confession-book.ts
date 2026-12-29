/** The page's own copy of the confession board: what is up, what this visitor has pressed, and how to add to it. */
import { recall, remember, isWords } from '../ssn-world/memory'
import { joined, LONGEST_SLIP, objection, isWho, signed, type Counts, type Pinned, type Reaction, type Slip, type Told, type Who, type Why } from './confessions'
import { tidy } from './manners'
import { CHAT_MODES, type ChatMode } from './protocol'

/** One slip as it is shown. */
export type Leaf = { id: string; text: string; by: string; same: number; knew: number; pressed: Record<Reaction, boolean> }
export type Draft = { who: Who } & ({ text: string } | { first: number; second: number })
export type Sent = { id: string } | { why: Why | 'lost'; wait?: number }

const STALE = 60_000
const PATIENCE = 5000
/** How long a slip just sent is shown even if an answer from a moment before doesn't have it yet. */
const CATCHING_UP = 15_000
const REMEMBERED = 200

const isCounts = (value: unknown): value is Counts => {
  const counts = value as Counts | null
  return Number.isInteger(counts?.same) && Number.isInteger(counts?.knew)
}
const isSlip = (value: unknown): value is Slip => {
  const slip = value as Slip | null
  return typeof slip?.id === 'string' && typeof slip.text === 'string' && slip.text.length <= LONGEST_SLIP * 2 && isWho(slip.who) && isCounts(slip)
}
function readTold(value: unknown): Told | null {
  const told = value as Partial<Told> | null
  if (!told || !CHAT_MODES.some(mode => mode === told.mode) || !Array.isArray(told.slips)) return null
  return { mode: told.mode as ChatMode, slips: told.slips.filter(isSlip) }
}

/** A list of ids kept between visits. */
function ledger(key: string) {
  const ids = new Set(recall(key, [], isWords))
  return {
    has: (id: string) => ids.has(id),
    add(id: string) {
      ids.add(id)
      remember(key, [...ids].slice(-REMEMBERED))
    },
  }
}

/** The live server's address, however it was given, or null to play alone. */
function baseOf(endpoint: string) {
  try {
    const url = new URL(endpoint)
    return /^(http|ws)s?:$/.test(url.protocol) ? `${url.protocol.replace('ws', 'http')}//${url.host}${url.pathname.replace(/\/+$/, '')}` : null
  } catch {
    return null
  }
}

/** With no endpoint, or no answer from it, there is only what was up when it last answered, and whatever you add stays on this page. */
export function createBook(endpoint: string, now = Date.now) {
  const base = baseOf(endpoint)
  let told: Told = { mode: 'phrases', slips: [] }
  let state: 'asking' | 'on' | 'alone' = base ? 'asking' : 'alone'
  let asked = -Infinity
  let coming: Promise<void> | null = null
  /** What this visitor has put up on this visit. */
  let own: { slip: Slip; at: number; alone: boolean }[] = []
  const pressed: Record<Reaction, ReturnType<typeof ledger>> = { same: ledger('confess-same'), knew: ledger('confess-knew') }
  const hidden = ledger('confess-hidden')
  const listeners = new Set<() => void>()
  let leaves: readonly Leaf[] = []

  const settle = () => {
    const up = new Set(told.slips.map(({ id }) => id))
    own = own.filter(({ slip, at, alone }) => alone || (!up.has(slip.id) && now() - at < CATCHING_UP))
    leaves = [...own.map(({ slip }) => slip), ...told.slips].filter(({ id }) => !hidden.has(id)).map(({ id, text, who, same, knew }) => {
      const mine = { same: pressed.same.has(id), knew: pressed.knew.has(id) }
      // Whoever has pressed it sees it counted, whatever the last answer said.
      return { id, text, by: signed(who), same: Math.max(same, Number(mine.same)), knew: Math.max(knew, Number(mine.knew)), pressed: mine }
    })
    listeners.forEach(tell => tell())
  }

  /** The status, and the answer if there was one. A plain string body needs no permission asked first, as another origin's JSON would. */
  const send = async (path: string, body?: unknown) => {
    if (!base) return null
    const limit = new AbortController()
    const timer = setTimeout(() => limit.abort(), PATIENCE)
    try {
      const response = await fetch(`${base}/confessions${path}`, body === undefined ? { signal: limit.signal } : { method: 'POST', body: JSON.stringify(body), signal: limit.signal })
      return { status: response.status, body: (await response.json()) as unknown }
    } catch {
      return null
    } finally {
      clearTimeout(timer)
    }
  }

  const refresh = () => coming ??= (async () => {
    asked = now()
    const answer = await send('')
    const next = answer?.status === 200 ? readTold(answer.body) : null
    if (next) told = next
    state = next ? 'on' : 'alone'
    coming = null
    settle()
  })()

  const press = (id: string, how: Reaction) => {
    const slip = own.find(one => one.slip.id === id)?.slip ?? told.slips.find(one => one.id === id)
    if (slip) slip[how]++
  }

  settle()
  return {
    get leaves() {
      return leaves
    },
    /** Whether anything is up that this visitor has reported, and so doesn't see. */
    get hides() {
      return own.length + told.slips.length > leaves.length
    },
    get mode() {
      return told.mode
    },
    /** Whether there is anybody to ask at all. */
    connects: base !== null,
    /** `alone` when there is no server, or it hasn't answered: nobody else will see what is pinned here. */
    get state() {
      return state
    },
    onChange(tell: () => void) {
      listeners.add(tell)
      return () => void listeners.delete(tell)
    },
    /** Asks what is up, unless that was only a moment ago. */
    refresh(stale = STALE) {
      return base && (coming || now() - asked >= stale) ? refresh() : Promise.resolve()
    },
    /** Once for each slip, ever. */
    react(id: string, how: Reaction) {
      if (pressed[how].has(id)) return
      pressed[how].add(id)
      press(id, how)
      settle()
      if (!own.some(one => one.alone && one.slip.id === id)) void send(`/${id}/${how}`, {})
    },
    /** Gone from this page at once and for good. */
    report(id: string) {
      hidden.add(id)
      settle()
      if (!own.some(one => one.alone && one.slip.id === id)) void send(`/${id}/report`, {})
    },
    async confess(draft: Draft): Promise<Sent> {
      const why = 'text' in draft ? objection(draft.text) : null
      if (why) return { why }
      if (state !== 'alone') {
        const answer = await send('', draft)
        if (!answer) return { why: 'lost' }
        const pinned = answer.body as Pinned | null
        if (pinned && 'slip' in pinned && isSlip(pinned.slip)) {
          own.unshift({ slip: pinned.slip, at: now(), alone: false })
          settle()
          return { id: pinned.slip.id }
        }
        return pinned && 'why' in pinned ? { why: pinned.why, wait: pinned.wait } : { why: answer.status === 429 ? 'soon' : 'lost' }
      }
      const text = 'text' in draft ? tidy(draft.text) : joined(draft.first, draft.second)
      if (!text) return { why: 'short' }
      if (leaves.some(leaf => leaf.text === text)) return { why: 'up already' }
      const id = `own${own.length}-${now().toString(36)}`
      own.unshift({ slip: { id, text, who: draft.who, same: 0, knew: 0 }, at: now(), alone: true })
      settle()
      return { id }
    },
  }
}
export type Book = ReturnType<typeof createBook>
