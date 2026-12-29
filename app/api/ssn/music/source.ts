import { isTrackId, readTrack, tidyWords, type Track } from '@/lib/ssn-world/music-track'

/**
 * Songs come from Apple's public iTunes Search API, which needs no key and allows about twenty calls a minute.
 * So every answer is kept (a search for a day, a song for a week), and when Apple is slow or down the last good answer goes
 * out instead. Each thing worth asking has exactly one address (`tidy`), so the edge answers everyone after the first.
 * The allowance below is for one server instance only: instances can't see each other's, so several of them asking about
 * different things can add up to more than Apple allows. Apple then says so, and whoever hears it stops for a minute. Only words and addresses pass through here: never the audio.
 */

/** `partial` marks an answer made from what was kept while Apple could not be asked: songs missing from it may still exist. */
export type Answer = { status: number; body: { tracks: Track[]; partial?: true } | { error: string }; keep: number }

export type SourceOptions = {
  fetch: (address: string, init: { signal: AbortSignal; headers: Record<string, string> }) => Promise<Response>
  now: () => number
  off: () => boolean
}

type Kept<T> = { at: number; value: T }

const DAY = 86400
export const LIMITS = {
  /** Upstream calls a minute from one instance, a little under what Apple allows. */
  calls: 18,
  /** Requests a minute from one address. */
  each: 40,
  ids: 25,
  results: 12,
  query: 60,
  searchFor: DAY,
  songFor: 7 * DAY,
  /** A missing or explicit song is asked about again soon: one empty answer from Apple must not silence a song for a day. */
  missingFor: 900,
  searches: 400,
  songs: 3000,
  bytes: 600000,
  wait: 4000,
} as const

const SEARCH = 'https://itunes.apple.com/search'
const LOOKUP = 'https://itunes.apple.com/lookup'
const QUERY = /^[\p{L}\p{M}\p{N} .,'&()-]+$/u
const ID = /^[1-9]\d{5,11}$/

const fail = (status: number, error: string): Answer => ({ status, body: { error }, keep: 0 })

/** A search as we store and send it: one spelling for every way of typing the same thing. */
export function cleanQuery(raw: string): string | null {
  const query = tidyWords(raw)
  return query.length >= 2 && query.length <= LIMITS.query && QUERY.test(query) ? query : null
}

export function cleanIds(raw: string): number[] | null {
  const parts = raw.split(',')
  if (!parts.length || parts.length > LIMITS.ids || !parts.every(part => ID.test(part))) return null
  const ids = [...new Set(parts.map(Number))]
  return ids.every(isTrackId) ? ids.sort((a, b) => a - b) : null
}

type Asked = { query: string } | { ids: number[] }
/** `?q=words` or `?ids=1,2,3`: exactly one of the two and nothing else. Otherwise what is wrong with it. */
function readAsked(params: URLSearchParams): Asked | string {
  const keys = [...params.keys()]
  const [q, ids] = [params.get('q'), params.get('ids')]
  if (keys.length !== 1 || (q === null) === (ids === null)) return 'ask for q or ids'
  if ((q ?? ids ?? '').length > 400) return 'too long'
  if (q !== null) {
    const query = cleanQuery(q)
    return query ? { query } : 'bad q'
  }
  const list = cleanIds(ids ?? '')
  return list ? { ids: list } : 'bad ids'
}

/** The usual way to write this request, or null when it is written that way already or makes no sense. */
export function tidy(params: URLSearchParams): string | null {
  const asked = readAsked(params)
  if (typeof asked === 'string') return null
  // Compared as read, not as sent: servers and browsers differ on which signs to escape, and would go round in circles.
  if ('query' in asked) return params.get('q') === asked.query ? null : `?q=${encodeURIComponent(asked.query)}`
  const ids = asked.ids.join(',')
  return params.get('ids') === ids ? null : `?ids=${ids}`
}

/** Drops the oldest entries once a store is full. Maps remember the order things went in. */
function trim<K, V>(store: Map<K, V>, most: number) {
  for (const key of store.keys()) {
    if (store.size <= most) return
    store.delete(key)
  }
}

export function createSource({ fetch, now, off }: SourceOptions) {
  const searches = new Map<string, Kept<number[]>>()
  const songs = new Map<number, Kept<Track | null>>()
  const asking = new Map<string, Promise<unknown[] | null>>()
  const callers = new Map<string, { from: number; count: number }>()
  let calls: number[] = []
  let quietUntil = 0

  const allowed = () => {
    if (now() < quietUntil) return false
    const since = now() - 60000
    calls = calls.filter(at => at > since)
    if (calls.length >= LIMITS.calls) return false
    calls.push(now())
    return true
  }

  const crowded = (who: string) => {
    const entry = callers.get(who)
    if (!entry || now() - entry.from > 60000) {
      callers.set(who, { from: now(), count: 1 })
      trim(callers, 2000)
      return false
    }
    return ++entry.count > LIMITS.each
  }

  /** Apple's answer as a list, null when it could not be had, or 'busy'. Whoever asks for what is already being asked shares the one call. */
  const ask = (address: string): Promise<unknown[] | null> | 'busy' => {
    const running = asking.get(address)
    if (running) return running
    if (!allowed()) return 'busy'
    const call = (async () => {
      try {
        const response = await fetch(address, { signal: AbortSignal.timeout(LIMITS.wait), headers: { accept: 'application/json' } })
        if (response.status === 403 || response.status === 429) quietUntil = now() + 60000
        if (!response.ok) return null
        const text = await response.text()
        if (text.length > LIMITS.bytes) return null
        const { results } = JSON.parse(text) as { results?: unknown }
        return Array.isArray(results) ? results : null
      } catch {
        return null
      } finally {
        asking.delete(address)
      }
    })()
    asking.set(address, call)
    return call
  }

  const keepSong = (id: number, track: Track | null) => {
    songs.delete(id)
    songs.set(id, { at: now(), value: track })
  }
  /** Whole seconds this may still be kept, 0 when it is over. */
  const left = (kept: Kept<unknown> | undefined, seconds: number) => (kept ? Math.max(0, Math.floor(seconds - (now() - kept.at) / 1000)) : 0)
  const songLeft = (id: number) => {
    const kept = songs.get(id)
    return left(kept, kept?.value ? LIMITS.songFor : LIMITS.missingFor)
  }
  /** An answer lasts as long as the part of it that goes off first. */
  const shortest = (ids: number[], most: number) => Math.min(most, ...ids.map(songLeft))
  const known = (ids: number[]) => ids.flatMap(id => songs.get(id)?.value ?? [])

  async function search(query: string): Promise<Answer> {
    const kept = searches.get(query)
    const held = kept ? known(kept.value) : []
    // Its songs may have been cleared out since, or turned out not to be there. Then it is no answer at all.
    const whole = !!kept && held.length === kept.value.length
    const life = whole ? shortest(kept.value, left(kept, kept.value.length ? LIMITS.searchFor : LIMITS.missingFor)) : 0
    if (life > 0) return { status: 200, body: { tracks: held }, keep: life }
    const stale = (status: number, error: string): Answer => (whole || held.length ? { status: 200, body: { tracks: held }, keep: 300 } : fail(status, error))
    const address = `${SEARCH}?${new URLSearchParams({ term: query, country: 'IN', media: 'music', entity: 'song', explicit: 'No', limit: '30' })}`
    const call = ask(address)
    if (call === 'busy') return stale(429, 'busy')
    const results = await call
    if (!results) return stale(502, 'unreachable')
    const tracks = results.flatMap(item => readTrack(item) ?? []).slice(0, LIMITS.results)
    for (const track of tracks) keepSong(track.id, track)
    searches.delete(query)
    searches.set(query, { at: now(), value: tracks.map(track => track.id) })
    trim(searches, LIMITS.searches)
    trim(songs, LIMITS.songs)
    return { status: 200, body: { tracks }, keep: tracks.length ? LIMITS.searchFor : LIMITS.missingFor }
  }

  async function lookup(ids: number[]): Promise<Answer> {
    const wanted = ids.filter(id => !songLeft(id))
    if (!wanted.length) return { status: 200, body: { tracks: known(ids) }, keep: shortest(ids, LIMITS.songFor) }
    // Whatever we still hold, however old, is better than nothing when Apple can't be asked.
    const stale = (status: number, error: string): Answer => {
      if (!known(ids).length) return fail(status, error)
      return { status: 200, body: ids.every(id => songs.has(id)) ? { tracks: known(ids) } : { tracks: known(ids), partial: true }, keep: 300 }
    }
    const call = ask(`${LOOKUP}?${new URLSearchParams({ id: wanted.join(','), country: 'IN', entity: 'song' })}`)
    if (call === 'busy') return stale(429, 'busy')
    const results = await call
    if (!results) return stale(502, 'unreachable')
    const found = new Map(results.flatMap(item => readTrack(item) ?? []).map(track => [track.id, track]))
    for (const id of wanted) keepSong(id, found.get(id) ?? null)
    trim(songs, LIMITS.songs)
    return { status: 200, body: { tracks: known(ids) }, keep: Math.max(1, shortest(ids, LIMITS.songFor)) }
  }

  return {
    /** Answers `?q=words` with up to twelve songs, or `?ids=1,2,3` with those songs. */
    async answer(params: URLSearchParams, who: string): Promise<Answer> {
      if (off()) return fail(503, 'off')
      const asked = readAsked(params)
      if (typeof asked === 'string') return fail(400, asked)
      if (crowded(who)) return fail(429, 'slow down')
      return 'query' in asked ? search(asked.query) : lookup(asked.ids)
    },
    /** For tests: how many upstream calls are counted in the last minute. */
    get calls() {
      const since = now() - 60000
      return calls.filter(at => at > since).length
    },
  }
}
