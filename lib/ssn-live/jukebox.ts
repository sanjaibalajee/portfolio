/**
 * The songs on one campus. What is playing follows from the queue and the clock alone, so the server and every page
 * work it out for themselves: no timers, no messages when a song ends, and an empty campus can sleep.
 */
import { GAP_MS, QUEUE_MOST, SETLIST, SONG_MS } from './setlist'

/** One song and the breath after it. */
export const SONG_TURN = SONG_MS + GAP_MS
export const SONGS_EACH = 2
/** Long enough for everyone to hear about a change and have the song ready. */
const LEAD = 1500
const SKIPPERS_KEPT = 64
/** `by` is a Person.id, or this when it came from the setlist. */
export const NOBODY = 0

/** `called` is the name they typed, if they did: they may have left by the time it plays. */
export type Song = { track: number; by: number; /** Whose it is, as in Arrival. `by` can pass to somebody else. Only on its way to a page. */ ref?: number; called?: string; votes: number; /** Server only: who asked and who voted. */ key?: string; voters?: string[] }
export type Playing = { track: number; by: number; ref?: number; called?: string; startedAt: number; /** Server only. */ key?: string }
const named = ({ ref, called, key }: { ref?: number; called?: string; key?: string }) => ({ ...(ref && { ref }), ...(called && { called }), ...(key && { key }) })
export type JukeboxState = {
  playing: Playing | null
  /** When the setlist took over again, and from which song. */
  rest: { at: number; index: number }
  queue: Song[]
  skips: number
  skipsNeeded: number
  /** Server only: who wants to skip the song that started then. */
  skippers?: { startedAt: number; keys: string[] }
}

/** The same ids the lookup accepts; see isTrackId in ssn-world/music-track.ts. */
export const isTrack = (track: number) => Number.isSafeInteger(track) && track >= 100_000 && track < 1e12
export const blankJukebox = (): JukeboxState => ({ playing: null, rest: { at: 0, index: 0 }, queue: [], skips: 0, skipsNeeded: 1 })

export class Jukebox {
  private skippers: Set<string>
  private skipping: number

  constructor(public state = blankJukebox(), private setlist = SETLIST) {
    this.skippers = new Set(state.skippers?.keys)
    this.skipping = state.skippers?.startedAt ?? 0
  }

  /** What the server says it is. */
  load(state: JukeboxState, now: number) {
    this.state = state
    this.skippers.clear()
    this.skipping = this.current(now)?.startedAt ?? 0
  }

  /** Moves on past any songs that have ended. Call before reading `state`. */
  settle(now: number) {
    const { state } = this
    // The server's clock was put back.
    if (state.playing && state.playing.startedAt > now + 10_000) state.playing.startedAt = now
    if (state.rest.at > now + 10_000) state.rest.at = now
    while (state.playing && now >= state.playing.startedAt + SONG_TURN) {
      const ended = state.playing.startedAt + SONG_TURN
      const next = state.queue.shift()
      state.playing = next ? { track: next.track, by: next.by, ...named(next), startedAt: ended } : null
      if (!next) state.rest = { at: ended, index: this.anySong(ended) }
    }
    const startedAt = this.current(now)?.startedAt ?? 0
    if (startedAt === this.skipping) return
    this.skipping = startedAt
    this.skippers.clear()
    state.skips = 0
    this.noteSkippers()
  }

  /** Nobody can be made to vote again by a campus that fell asleep. No more of them than could ever matter. */
  private noteSkippers() {
    if (this.skippers.size) this.state.skippers = { startedAt: this.skipping, keys: [...this.skippers].slice(-SKIPPERS_KEPT) }
    else delete this.state.skippers
  }

  playing(now: number): Playing | null {
    this.settle(now)
    return this.current(now)
  }

  /** Whoever asks is the first vote. Asking for a song that is already waiting counts as a vote for it. */
  add(track: number, by: number, key: string, now: number, called = '') {
    this.settle(now)
    const { state } = this
    if (!isTrack(track)) return false
    if (state.queue.some(song => song.track === track)) return this.vote(track, key, now)
    if (state.queue.length >= QUEUE_MOST || state.queue.filter(song => song.key === key).length >= SONGS_EACH) return false
    if (state.playing) state.queue.push({ track, by, ...named({ called, key }), votes: 1, voters: [key] })
    else state.playing = { track, by, ...named({ called, key }), startedAt: now + LEAD }
    this.settle(now)
    return true
  }

  vote(track: number, key: string, now: number) {
    this.settle(now)
    const song = this.state.queue.find(({ track: other }) => other === track)
    if (!song || song.voters?.includes(key)) return false
    song.voters = [...(song.voters ?? []), key]
    song.votes++
    // Sorting keeps the order of equals, so earlier requests stay ahead.
    this.state.queue.sort((a, b) => b.votes - a.votes)
    return true
  }

  /** Someone goes by another name now, or by another number unless that is null. True if any of their songs are here and said otherwise. */
  rename(key: string, by: number | null, called = '') {
    const { playing, queue } = this.state
    let found = false
    for (const song of playing ? [playing, ...queue] : queue) {
      if (song.key !== key || ((by === null || song.by === by) && (song.called ?? '') === called)) continue
      song.by = by ?? song.by
      if (called) song.called = called
      else delete song.called
      found = true
    }
    return found
  }

  remove(track: number, key: string, now: number) {
    this.settle(now)
    const at = this.state.queue.findIndex(song => song.track === track && song.key === key)
    if (at >= 0) this.state.queue.splice(at, 1)
    return at >= 0
  }

  skip(key: string, listeners: ReadonlySet<string>, now: number) {
    this.settle(now)
    if (!this.current(now) || this.skippers.has(key)) return false
    this.skippers.add(key)
    this.noteSkippers()
    this.count(listeners, now)
    return true
  }

  /** More than a third of those listening, but at least two, unless you are alone. Call when listeners come and go too. */
  count(listeners: ReadonlySet<string>, now: number) {
    const { state } = this
    this.settle(now)
    const before = [state.skips, state.skipsNeeded].join()
    state.skips = [...this.skippers].filter(key => listeners.has(key)).length
    state.skipsNeeded = listeners.size < 2 ? 1 : Math.max(2, Math.floor(listeners.size / 3) + 1)
    if (state.skips >= state.skipsNeeded) this.next(now)
    return before !== [state.skips, state.skipsNeeded].join()
  }

  private next(now: number) {
    const { state } = this
    // Two skips in one instant give both songs the same start, so settle() can't tell them apart.
    this.skippers.clear()
    this.noteSkippers()
    state.skips = 0
    const startedAt = now + LEAD
    const song = state.queue.shift()
    if (song) state.playing = { track: song.track, by: song.by, ...named(song), startedAt }
    else {
      const old = this.current(now)
      const index = old && !state.playing ? this.setlist.indexOf(old.track) + 1 : this.anySong(now)
      state.playing = null
      state.rest = { at: startedAt, index }
    }
    this.settle(now)
  }

  private anySong(now: number) {
    return this.setlist.length ? Math.floor(now / SONG_TURN) % this.setlist.length : 0
  }

  private current(now: number): Playing | null {
    const { playing, rest } = this.state
    if (playing) return playing
    if (!this.setlist.length) return null
    // Before `rest.at` the first of them is about to start.
    const turns = Math.max(0, Math.floor((now - rest.at) / SONG_TURN))
    return { track: this.setlist[(rest.index + turns) % this.setlist.length], by: NOBODY, startedAt: rest.at + turns * SONG_TURN }
  }
}
