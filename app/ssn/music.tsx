'use client'

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { CHIPS, type Chip } from '@/lib/ssn-live/setlist'
import type { Sent } from '@/lib/ssn-live/social'
import { engineFor, type Engine } from '@/lib/ssn-world/music-engine'
import { artwork, shortTitle, type Track } from '@/lib/ssn-world/music-track'
import type { SheetProps } from './panels'
import { fades, watchFade } from './looks'
import { button, focus, Toggle } from './ui'

const LINK = `underline underline-offset-2 hover:text-white ${focus}`
const SENT: Record<Sent, string> = {
  sent: 'queued.',
  'too fast': 'steady on. try again in a moment.',
  'not allowed': 'already waiting, or the queue is full.',
  muted: "the desk isn't taking your requests right now.",
  alone: 'nobody else is here. it is queued for you.',
}
const VOTED: Record<Sent, string> = { ...SENT, sent: 'vote counted.', 'not allowed': 'one vote each.' }

function Cover({ track, size }: { track: Track | null | undefined; size: number }) {
  return (
    <span className="block shrink-0 overflow-hidden rounded bg-white/10" style={{ width: size, height: size }}>
      {/* Apple's picture, straight from Apple: the image optimiser would only copy it onto our server. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {track && <img src={artwork(track, size * 2)} alt="" width={size} height={size} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="size-full object-cover" />}
    </span>
  )
}

function Apple({ track }: { track: Track }) {
  return (
    <a href={track.link} target="_blank" rel="noopener noreferrer" className={`inline-flex min-h-6 items-center pointer-coarse:min-h-11 text-xs text-white/65 ${LINK}`}>
      listen on apple music<span className="sr-only">: {shortTitle(track.title)} (opens in a new tab)</span>
    </a>
  )
}

/** Title and artist on two lines that never push the row wider. */
function Names({ track, by }: { track: Track; by?: string }) {
  return (
    <span className="block min-w-0 flex-1">
      <span className="block truncate">{shortTitle(track.title).toLowerCase()}</span>
      <span className="block truncate text-xs text-white/65">{track.artist.toLowerCase()}{by !== undefined && ` · ${by ? `picked by ${by}` : 'from the setlist'}`}</span>
    </span>
  )
}

/** Moves the bar itself a few times a second, so the panel is not drawn again for every tick. */
function Progress({ engine }: { engine: Engine }) {
  const bar = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const move = () => {
      if (bar.current) bar.current.style.transform = `scaleX(${engine.progress()})`
    }
    move()
    const timer = window.setInterval(move, 250)
    return () => window.clearInterval(timer)
  }, [engine])
  return (
    <span aria-hidden="true" className="mt-2 block h-1 overflow-hidden rounded-full bg-white/15">
      <span ref={bar} className="block h-full origin-left bg-[#ffcf4a]" style={{ transform: 'scaleX(0)' }} />
    </span>
  )
}

type Found = { words: string; tracks: Track[] | null; note: string }

/** What a search or a chip turned up, each with a way to queue it. */
function Results({ found, waiting, onAdd }: { found: Found; waiting: Set<number>; onAdd: (track: Track) => void }) {
  if (!found.tracks) return <p className="mt-3 text-white/75">{found.note}</p>
  return (
    <ul className="mt-2" aria-label={`songs for ${found.words}`}>
      {found.tracks.map(track => {
        const queued = waiting.has(track.id)
        return (
          <li key={track.id} className="flex items-center gap-3 border-b border-white/10 py-2">
            <Cover track={track} size={40} />
            <span className="min-w-0 flex-1">
              <Names track={track} />
              <Apple track={track} />
            </span>
            <button type="button" disabled={queued} onClick={() => onAdd(track)} aria-label={`${queued ? 'queued' : 'queue'}: ${shortTitle(track.title)} by ${track.artist}`}
              className={`${button.quiet} shrink-0 px-3 text-xs`}>
              {queued ? 'queued' : 'add'}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export default function Music({ world, social }: SheetProps) {
  const engine = useMemo(() => engineFor(world.stage), [world])
  const view = useSyncExternalStore(engine.on, engine.view, engine.view)
  const { shelf } = engine
  const [words, setWords] = useState('')
  const [chip, setChip] = useState<Chip | null>(null)
  const [found, setFound] = useState<Found | null>(null)
  const [said, setSaid] = useState('')

  useEffect(() => {
    if (social) engine.use(social)
  }, [engine, social])
  // A word about the last press gives way again to what the player is doing.
  useEffect(() => {
    if (!said) return
    const timer = window.setTimeout(() => setSaid(''), 4000)
    return () => window.clearTimeout(timer)
  }, [said])
  useEffect(() => {
    engine.prepare()
    shelf.want(view.jukebox.queue.map(song => song.track))
  }, [engine, shelf, view.jukebox, view.playing])

  // Typed words are looked up once the typing pauses; a chip with its own songs needs no search at all.
  useEffect(() => {
    const asked = words.trim()
    if (chip?.picks) {
      shelf.want(chip.picks)
      return
    }
    const query = chip ? chip.query : asked
    if (query.length < 2) return
    let stale = false
    const timer = window.setTimeout(async () => {
      setFound({ words: query, tracks: null, note: 'asking apple…' })
      const answer = await shelf.search(query)
      if (stale) return
      setFound({
        words: query,
        tracks: Array.isArray(answer) && answer.length ? answer : null,
        note: Array.isArray(answer) ? 'nothing by that name. apple has heard of most things, so check the spelling.'
          : answer === 'busy' ? 'the line to apple is busy. try again in a minute.'
          : answer === 'off' ? 'music is switched off for now.'
          : answer === 'bad' ? 'letters and numbers only, please.'
          : "can't reach apple right now. the setlist plays on if it already knows the songs.",
      })
    }, chip ? 0 : 450)
    return () => {
      stale = true
      window.clearTimeout(timer)
    }
  }, [words, chip, shelf])

  const picks = chip?.picks?.flatMap(id => shelf.get(id) ?? [])
  const shown: Found | null = chip?.picks
    ? { words: chip.name, tracks: picks?.length ? picks : null, note: shelf.trouble === 'busy' ? 'apple is busy. they turn up here in a minute.' : shelf.trouble ? "can't reach apple right now." : 'fetching…' }
    : (chip?.query ?? words.trim()).length < 2 ? null : found

  const now = view.playing ? shelf.get(view.playing.track) : undefined
  const next = view.next === null ? undefined : shelf.get(view.next)
  const { queue, skips, skipsNeeded } = view.jukebox
  const waiting = new Set([...queue.map(song => song.track), ...(view.playing ? [view.playing.track] : [])])
  const left = Math.max(0, skipsNeeded - skips)
  const far = Math.round(view.distance)
  const on = view.hearing !== 'off'

  return (
    <div className="grid grid-cols-1 gap-5 text-sm leading-snug">
      <section aria-label="now playing">
        <div className="flex items-center gap-3">
          <Cover track={now} size={72} />
          <div className="min-w-0 flex-1">
            <p className="text-xs text-[#ffcf4a]">{view.together ? 'on now, for everyone' : 'on now'}</p>
            {now ? <Names track={now} by={view.playing?.by ?? ''} />
              : <p className="text-white/75">{view.trouble === 'off' ? 'music is switched off for now.' : view.trouble === 'busy' ? 'apple is busy. the songs we know still play.' : view.trouble ? "can't reach apple. nothing else is broken." : now === null ? "this one can't be played here." : 'tuning up…'}</p>}
            {now && <Apple track={now} />}
          </div>
        </div>
        <Progress engine={engine} />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" autoFocus aria-pressed={on} onClick={() => engine.listen(view.hearing === 'blocked' || !on)} className={on && view.hearing !== 'blocked' ? button.quiet : button.main}>
            {view.hearing === 'off' ? 'listen' : view.hearing === 'blocked' ? 'tap to listen' : 'stop listening'}
          </button>
          <button type="button" onClick={() => {
            const sent = engine.skip()
            setSaid(sent === 'sent' ? (left > 1 ? 'skip vote counted.' : 'skipped.') : sent === 'not allowed' ? 'listen first. only listeners can skip.' : 'one skip vote each.')
          }} className={button.quiet}>
            skip{skips > 0 && left > 0 && <span className="font-normal text-white/65"> · {left} more to skip</span>}
          </button>
        </div>
        <div className="mt-3"><Toggle label="keep playing while i walk" note="otherwise it fades as you leave the theatre" checked={view.roam} onChange={on => engine.setRoam(on)} /></div>
        <p role="status" className="mt-1 min-h-5 text-xs text-white/75">
          {said || (view.failed ? "this one won't load. the next might."
            : view.hearing === 'starting' ? 'finding the beat…'
            : on && !view.roam && far > 60 ? `the speakers are ${far} m away. it gets louder as you walk over.`
            : '')}
        </p>
      </section>

      <section aria-labelledby="ssn-music-queue">
        <h3 id="ssn-music-queue" className="mb-1 text-white/65">up next</h3>
        {queue.length ? (
          <ol>
            {queue.map(song => {
              const track = shelf.get(song.track)
              return (
                <li key={song.track} className="flex items-center gap-3 border-b border-white/10 py-2">
                  <Cover track={track} size={40} />
                  <span className="min-w-0 flex-1">
                    {track ? <Names track={track} by={song.by} /> : <span className="block text-white/65">{track === null ? "can't be played here" : 'looking it up…'}</span>}
                    {track && <Apple track={track} />}
                  </span>
                  <button type="button" aria-pressed={song.mine || !!song.voted} disabled={song.mine || !!song.voted} onClick={() => setSaid(VOTED[engine.vote(song.track)])}
                    aria-label={`vote for ${track ? shortTitle(track.title) : 'this song'}. ${song.votes} so far`}
                    className={`${button.quiet} shrink-0 px-3 text-xs tabular-nums disabled:opacity-100 ${song.mine || song.voted ? 'border-[#ffcf4a] text-[#ffcf4a]' : ''}`}>
                    ▲ {song.votes}
                  </button>
                </li>
              )
            })}
          </ol>
        ) : (
          <p className="text-white/75">nothing queued, so the setlist is on.{next && <> next: {shortTitle(next.title).toLowerCase()}.</>}</p>
        )}
      </section>

      <section aria-labelledby="ssn-music-pick">
        <h3 id="ssn-music-pick" className="mb-2 text-white/65">pick a song</h3>
        <label className="block">
          <span className="sr-only">search apple music</span>
          <input type="search" inputMode="search" enterKeyHint="search" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={60}
            placeholder="a song or an artist" value={words}
            onChange={event => {
              setWords(event.target.value)
              setChip(null)
            }}
            className={`h-11 w-full rounded-lg border border-white/25 bg-white/5 px-3 text-base placeholder:text-white/65 sm:text-sm ${focus}`} />
        </label>
        <div ref={watchFade} role="group" aria-label="quick picks" className={`-mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1 py-1 [scrollbar-width:none] ${fades}`}>
          {CHIPS.map(each => (
            <button key={each.name} type="button" aria-pressed={chip === each}
              onClick={() => {
                setChip(chip === each ? null : each)
                setWords('')
              }}
              className={`min-h-11 shrink-0 touch-manipulation whitespace-nowrap rounded-full border px-3 text-xs transition-colors ${focus} ${chip === each ? 'border-[#ffcf4a] bg-[#ffcf4a] text-neutral-950' : 'border-white/25 hover:bg-white/10'}`}>
              {each.name}
            </button>
          ))}
        </div>
        <div aria-live="polite">
          {shown && <Results found={shown} waiting={waiting} onAdd={track => setSaid(SENT[engine.add(track.id)])} />}
        </div>
      </section>

      <p className="text-xs leading-relaxed text-white/60">
        thirty-second previews provided by apple, streamed from apple and never stored here. the full songs are on <a className={LINK} href="https://music.apple.com/in" target="_blank" rel="noopener noreferrer">apple music</a>.
      </p>
    </div>
  )
}
