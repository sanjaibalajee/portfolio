import type { Jukebox, Queued, Sent, Social } from '../ssn-live/social'
import { GAP_MS, LEAD, QUEUE_MOST, SETLIST, SONG_MS } from '../ssn-live/setlist'
import { isTrackId } from './music-track'

/** The part of the live connection the theatre needs. Playing alone, `soloBooth` stands in for it. */
export type Booth = Pick<Social, 'together' | 'now' | 'jukebox' | 'onJukebox' | 'addSong' | 'voteSong' | 'voteSkip' | 'setListening'>

/** Which waiting song goes on next: the most wanted, and of those the one that has waited longest. */
export function nextUp(queue: readonly Queued[]): number {
  let best = -1
  for (let i = 0; i < queue.length; i++) if (best < 0 || queue[i].votes > queue[best].votes) best = i
  return best
}

/** The queue as it should be read out: most wanted first, otherwise in the order people asked. */
export const inOrder = (queue: readonly Queued[]) => queue.map((song, at) => ({ song, at })).sort((a, b) => b.song.votes - a.song.votes || a.at - b.at).map(({ song }) => song)

/** True once the song that started at `startedAt` has had its time and its pause. */
export const over = (now: number, startedAt: number) => now >= startedAt + SONG_MS + GAP_MS

/**
 * A jukebox for one: your own queue, your own vote, and the setlist whenever the queue runs dry.
 * It keeps time by whatever clock it is given and only moves on when `tick` is called.
 */
export function soloBooth(now: () => number, random: () => number = Math.random): Booth & { tick: () => void } {
  const listeners = new Set<() => void>()
  const queue: Queued[] = []
  // Start on one of the lead artist's songs, a different one each visit.
  let cursor = SETLIST.indexOf(LEAD[Math.floor(random() * LEAD.length) % LEAD.length])
  let playing: Jukebox['playing'] = null
  let snapshot: Jukebox | null = null

  const tell = () => {
    snapshot = null
    for (const listener of [...listeners]) listener()
  }
  const advance = () => {
    const at = nextUp(queue)
    if (at >= 0) {
      const [song] = queue.splice(at, 1)
      playing = { track: song.track, by: song.by, startedAt: now() }
    } else {
      playing = { track: SETLIST[cursor], by: '', startedAt: now() }
      cursor = (cursor + 1) % SETLIST.length
    }
    tell()
  }
  advance()

  return {
    together: false,
    now,
    tick() {
      if (!playing || over(now(), playing.startedAt)) advance()
    },
    jukebox() {
      return (snapshot ??= { playing, queue: inOrder(queue), skips: 0, skipsNeeded: 1 })
    },
    onJukebox(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    addSong(track): Sent {
      if (!isTrackId(track) || queue.length >= QUEUE_MOST) return 'not allowed'
      if (queue.some(song => song.track === track) || playing?.track === track) return 'not allowed'
      queue.push({ track, by: 'you', votes: 1, mine: true })
      tell()
      return 'sent'
    },
    voteSong(track): Sent {
      const song = queue.find(each => each.track === track)
      if (!song || song.mine) return 'not allowed'
      song.votes += 1
      song.mine = true
      tell()
      return 'sent'
    },
    setListening() {},
    voteSkip(): Sent {
      if (!playing) return 'not allowed'
      advance()
      return 'sent'
    },
  }
}
