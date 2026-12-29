import { isTrackId, readTrack, tidyWords, type Track } from './music-track'

/** Why songs can't be had right now: Apple or our route is out of reach, or the owner has switched music off. */
export type Trouble = 'unreachable' | 'off'

/** Everything the page knows about songs, asked for through our own route and remembered until the page goes. */
export type Shelf = {
  /** The song, null when it can't be played here (gone, explicit, no preview), undefined while still unknown. */
  get: (id: number) => Track | null | undefined
  /** Asks for songs not yet known. Several calls close together become one request. */
  want: (ids: readonly number[]) => void
  /** Up to twelve songs for some words, or what went wrong. `busy` means try again in a minute. */
  search: (query: string) => Promise<Track[] | Trouble | 'busy' | 'bad'>
  on: (listener: () => void) => () => void
  readonly trouble: Trouble | null
  dispose: () => void
}

type Fetch = (address: string, init?: { signal?: AbortSignal }) => Promise<Response>

const ROUTE = '/api/ssn/music'
const BATCH = 25
const WAIT = 60
const RETRY = [4000, 10000, 30000, 60000]

export function createShelf(fetcher: Fetch = (address, init) => fetch(address, init), route = ROUTE): Shelf {
  const known = new Map<number, Track | null>()
  const asked = new Set<number>()
  const queued = new Set<number>()
  const listeners = new Set<() => void>()
  const found = new Map<string, Track[]>()
  let trouble: Trouble | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let failures = 0
  let gone = false

  const tell = () => {
    for (const listener of [...listeners]) listener()
  }
  const worry = (next: Trouble | null) => {
    if (trouble === next) return
    trouble = next
    tell()
  }
  const later = (after: number) => {
    if (gone || timer !== null || trouble === 'off') return
    timer = setTimeout(() => {
      timer = null
      void flush()
    }, after)
  }

  /** Asks now for whatever is still owed, after the line has come back. */
  const again = () => {
    if (gone || trouble === 'off' || !queued.size) return
    if (timer !== null) clearTimeout(timer)
    timer = null
    failures = 0
    later(WAIT)
  }
  const online = typeof window === 'undefined' ? null : window
  online?.addEventListener('online', again)

  /** Reads our route's answer: songs, or the reason there are none. */
  let partial = false
  async function ask(query: string): Promise<Track[] | Trouble | 'busy' | 'bad'> {
    partial = false
    try {
      const response = await fetcher(`${route}?${query}`, { signal: AbortSignal.timeout(8000) })
      if (response.status === 503) return 'off'
      if (response.status === 429) return 'busy'
      if (response.status === 400) return 'bad'
      if (!response.ok) return 'unreachable'
      const { tracks, partial: some } = (await response.json()) as { tracks?: unknown; partial?: unknown }
      partial = some === true
      return Array.isArray(tracks) ? tracks.flatMap(item => readTrack(item) ?? []) : 'unreachable'
    } catch {
      return 'unreachable'
    }
  }

  async function flush() {
    const ids = [...queued].slice(0, BATCH).sort((a, b) => a - b)
    if (!ids.length || gone) return
    for (const id of ids) queued.delete(id)
    const answer = await ask(`ids=${ids.join(',')}`)
    if (gone) return
    if (Array.isArray(answer)) {
      // A partial answer says nothing about the songs it leaves out: ask for those again, later.
      const unsure = partial
      if (!unsure) for (const id of ids) known.set(id, null)
      for (const track of answer) known.set(track.id, track)
      if (unsure) for (const id of ids) if (!known.has(id)) queued.add(id)
      failures = unsure ? failures : 0
      worry(null)
      tell()
      if (queued.size) later(unsure ? RETRY[Math.min(failures++, RETRY.length - 1)] : WAIT)
      return
    }
    if (answer === 'bad') {
      for (const id of ids) known.set(id, null)
      tell()
      return
    }
    // Put them back and try again later, less and less often.
    for (const id of ids) queued.add(id)
    worry(answer === 'off' ? 'off' : 'unreachable')
    later(RETRY[Math.min(failures++, RETRY.length - 1)])
  }

  return {
    get: id => known.get(id),
    want(ids) {
      let fresh = false
      for (const id of ids) {
        if (asked.has(id) || known.has(id)) continue
        asked.add(id)
        // The queue is other people's numbers, and one the route refuses would cost every song asked for with it.
        if (!isTrackId(id)) {
          known.set(id, null)
          continue
        }
        queued.add(id)
        fresh = true
      }
      if (fresh) later(WAIT)
    },
    async search(query) {
      const words = tidyWords(query)
      const kept = found.get(words)
      if (kept) return kept
      if (trouble === 'off') return 'off'
      const answer = await ask(`q=${encodeURIComponent(words)}`)
      if (gone || !Array.isArray(answer)) {
        if (answer === 'off') worry('off')
        return answer
      }
      for (const track of answer) known.set(track.id, track)
      // A search that got through means the line is back: don't sit out the rest of a long wait.
      if (trouble) again()
      found.set(words, answer)
      if (found.size > 60) found.delete(found.keys().next().value as string)
      tell()
      return answer
    },
    on(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    get trouble() {
      return trouble
    },
    dispose() {
      gone = true
      if (timer !== null) clearTimeout(timer)
      online?.removeEventListener('online', again)
      listeners.clear()
    },
  }
}
