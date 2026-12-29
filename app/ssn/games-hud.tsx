'use client'

import { useRef, useState } from 'react'
import { ArrowUp, X } from 'lucide-react'
import type { World } from '@/lib/ssn-world'
import type { GameView, Invite } from '@/lib/ssn-world/games'
import type { Card } from '@/lib/ssn-world/games-rules'
import { gamesOf } from './games-badge'
import { CapInline } from './keys'
import { pressOnce } from './press'
import { useFrame, type Ticker } from './ticker'
import { button, focus, glass, letGo } from './ui'

/** Top of the screen: under the status on an upright phone, in the middle on anything wider, between the corners on a phone on its side. */
const TOP = 'relative z-20 flex w-full lg:fixed lg:left-1/2 lg:top-[var(--top)] lg:w-96 lg:-translate-x-1/2 lg:justify-center [@media(max-height:480px)]:fixed [@media(max-height:480px)]:left-[calc(var(--left)+216px)] [@media(max-height:480px)]:right-[calc(var(--right)+172px)] [@media(max-height:480px)]:top-[var(--top)] [@media(max-height:480px)]:mx-auto [@media(max-height:480px)]:w-auto [@media(max-height:480px)]:max-w-72 [@media(max-height:480px)]:translate-x-0'
/** An invitation in the middle of a semester waits under the class you are late for. */
const UNDER = '[[data-run]~&]:lg:top-[calc(var(--top)+7rem)] [[data-run]~&]:[@media(max-height:480px)]:top-[calc(var(--top)+7rem)] [[data-run]~&]:[@media(max-height:480px)_and_(max-width:720px)]:top-[calc(var(--top)+9rem)]'
/** The end card keeps to the side where there is one. */
const SIDE = 'flex w-full [@media(max-height:480px)]:fixed [@media(max-height:480px)]:left-[calc(var(--left)+216px)] [@media(max-height:480px)]:right-[calc(var(--right)+172px)] [@media(max-height:480px)]:top-[var(--top)] [@media(max-height:480px)]:mx-auto [@media(max-height:480px)]:w-auto [@media(max-height:480px)]:max-w-72'
const THINGS = ['bin', 'hedge', 'ball'] as const
const MOVES = ['sway', 'clap', 'spin'] as const
const STEP_KEYS = ['step-1', 'step-2', 'step-3'] as const
const GUISE_KEYS = ['guise-1', 'guise-2', 'guise-3'] as const

type Bar = Pick<GameView, 'game' | 'title' | 'phase' | 'line' | 'people' | 'guise' | 'dancing' | 'held'> & { pointing: boolean; covered: boolean }
type End = Card & { me: number; names: string[]; race: string | null }

/** The dance: steps come down three lanes, and the line is now. Moved by hand every frame, without React. */
function Lanes({ world, ticker }: { world: World; ticker: Ticker }) {
  const POOL = 9
  const AHEAD = 5
  const box = useRef<HTMLDivElement>(null)
  const word = useRef<HTMLParagraphElement>(null)
  const shown = useRef(Array.from({ length: POOL }, () => ({ step: -1, mark: '' })))
  useFrame(ticker, () => {
    const dance = gamesOf(world)?.dance()
    const notes = box.current?.children
    if (!dance || !notes) return
    const { beat, steps } = dance
    let first = 0
    while (first < steps.length && steps[first].beat < beat - 0.7) first++
    for (let i = 0; i < POOL; i++) {
      // Each step keeps the same piece of the page all the way down.
      const index = first + ((i - (first % POOL)) + POOL) % POOL
      const step = steps[index]
      const note = notes[i] as HTMLElement
      const kept = shown.current[i]
      const up = step ? (step.beat - beat) / AHEAD : 2
      if (up > 1) {
        if (kept.mark !== 'off') note.style.opacity = '0'
        kept.mark = 'off'
        continue
      }
      note.style.transform = `translate3d(${step.step * 100}%,${(-Math.max(-0.14, up) * 100).toFixed(2)}cqh,0)`
      const points = dance.marked(step.beat)
      const mark = points === null ? (up < -0.09 ? 'gone' : 'on') : points ? 'hit' : 'gone'
      if (mark === kept.mark && index === kept.step) continue
      Object.assign(kept, { mark, step: index })
      note.style.opacity = mark === 'on' ? '1' : mark === 'hit' ? '0.95' : '0.25'
      ;(note.firstElementChild as HTMLElement).dataset.mark = mark
    }
    if (!word.current) return
    const text = dance.since < 0.7 ? dance.word : ''
    if (word.current.textContent !== text) word.current.textContent = text
  })
  return (
    <div role="group" aria-label="dance steps" className="pointer-events-none fixed bottom-[calc(var(--bottom)+156px)] left-1/2 w-54 -translate-x-1/2 md:left-[calc(50%+9rem)] md:translate-x-0 md:bottom-[calc(var(--bottom)+64px)] [@media(max-height:480px)]:bottom-[var(--bottom)] [@media(max-height:480px)]:left-1/2 [@media(max-height:480px)]:-translate-x-1/2">
      <p ref={word} className="absolute inset-x-0 -top-7 text-center text-sm font-semibold text-[#ffcf4a] [text-shadow:0_1px_4px_rgb(0_0_0/.9)]" />
      <div className="relative h-36 overflow-hidden rounded-t-xl border border-b-0 border-white/15 bg-[#0f1418]/60 [container-type:size] md:h-56 [@media(max-height:480px)]:h-34">
        <div aria-hidden="true" className="absolute inset-y-0 left-1/3 w-1/3 border-x border-white/10" />
        <div aria-hidden="true" className="absolute inset-x-0 bottom-5 h-1 bg-[#ffcf4a]/80" />
        <div ref={box} aria-hidden="true" className="absolute inset-x-0 bottom-3 top-0">
          {Array.from({ length: POOL }, (_, i) => (
            <div key={i} style={{ opacity: 0 }} className="absolute bottom-0 left-0 w-1/3 px-2 will-change-transform">
              <span className="block h-5 rounded-md bg-white data-[mark=gone]:bg-white/60 data-[mark=hit]:bg-[#ffcf4a]" />
            </div>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-px overflow-hidden rounded-b-xl border border-t-0 border-white/15 bg-white/15">
        {MOVES.map((move, i) => (
          <button key={move} type="button" {...pressOnce(() => gamesOf(world)?.press(i))} onMouseDown={event => event.preventDefault()}
            className="pointer-events-auto grid min-h-16 touch-none content-center justify-items-center gap-1 bg-[#0f1418]/90 text-xs font-semibold active:bg-[#ffcf4a] active:text-neutral-950 -outline-offset-2 focus-visible:outline-2 focus-visible:outline-[#ffcf4a] pointer-fine:min-h-12">
            {move}<CapInline id={STEP_KEYS[i]} />
          </button>
        ))}
      </div>
    </div>
  )
}

function EndCard({ end, onAgain, onClose }: { end: End; onAgain: () => void; onClose: () => void }) {
  return (
    <section aria-label={`${end.title}, how it went`} className="pointer-events-auto flex max-h-[calc(100dvh-18.5rem)] min-h-60 w-full max-w-80 flex-col rounded-md bg-[#f6f2e7] p-4 text-sm text-neutral-900 shadow-[0_8px_30px_rgb(0_0_0/.35)] max-[480px]:p-3 [@media(max-height:480px)]:max-h-[calc(100dvh-var(--top)-var(--bottom))] [@media(max-height:480px)]:p-3">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-xs text-neutral-600">{end.title}</h2>
        <button type="button" onClick={onClose} aria-label="close" aria-keyshortcuts="X" className="-mr-3 -mt-3 grid size-11 shrink-0 touch-manipulation place-items-center rounded-md hover:bg-black/10 focus-visible:outline-2 focus-visible:outline-neutral-900"><X size={16} aria-hidden="true" /></button>
      </div>
      <p role="status" className="font-semibold leading-snug">{end.verdict}</p>
      <ol className="mt-2 min-h-0 flex-1 overflow-y-auto overscroll-contain text-xs">
        {end.rows.map(({ name, note }, i) => (
          <li key={name} className={`flex flex-wrap items-baseline justify-between gap-x-3 border-b border-dashed border-neutral-400/60 py-1.5 ${name === end.me ? 'font-semibold' : ''}`}>
            <span className="min-w-0 truncate">{end.names[i]}</span><span className="tabular-nums text-neutral-700">{note}</span>
          </li>
        ))}
      </ol>
      <button type="button" onClick={event => {
        letGo(event)
        onAgain()
      }} className={`mt-3 min-h-11 w-full shrink-0 touch-manipulation rounded-md bg-neutral-900 px-3 font-semibold text-white transition-colors hover:bg-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900 ${end.race ? '' : '[@media(max-height:480px)]:hidden'}`}>
        {end.race ? `join ${end.race}` : 'again'} <CapInline id="act" />
      </button>
    </section>
  )
}

function Invited({ invite, onAnswer }: { invite: Invite; onAnswer: (yes: boolean) => void }) {
  const { game, from, title, round, people, gathering, left } = invite
  const act = (yes: boolean) => (event: React.MouseEvent<HTMLElement>) => {
    letGo(event)
    onAnswer(yes)
  }
  return (
    <section aria-label="an invitation" className={`pointer-events-auto w-full max-w-88 rounded-xl p-3 text-sm ${glass}`}>
      <p role="status" className="leading-snug"><span className="font-semibold">{from}</span> {round !== null ? `is starting ${title}` : game === 'race' ? 'would like a race to the tower' : game === 'prix' ? 'would like a race round the clock tower' : `would like a game of ${title}`}</p>
      {round !== null && <p className="mt-0.5 text-xs text-white/75 tabular-nums">{people} in{left !== null ? ` · starts in ${left} s` : gathering && ' · starts when they say so'}</p>}
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        <button type="button" onClick={act(true)} aria-keyshortcuts="Y" className={`${button.main} px-2!`}>{round === null ? 'play' : 'join'} <CapInline id="accept" dark /></button>
        <button type="button" onClick={act(false)} aria-keyshortcuts="X" className={`${button.quiet} px-2!`}>not now <CapInline id="decline" /></button>
      </div>
    </section>
  )
}

/** Whatever a game needs on the screen: an invitation, the line and the clock while it is on, and how it went. */
export function GamesHud({ world, ticker }: { world: World; ticker: Ticker }) {
  const [bar, setBar] = useState<Bar | null>(null)
  const [end, setEnd] = useState<End | null>(null)
  const [invite, setInvite] = useState<Invite | null>(null)
  const last = useRef({ bar: '', end: '', invite: '' })
  const over = useRef<{ round: unknown; card: Card | null }>({ round: null, card: null })
  const target = useRef<GameView['target']>(null)
  const clock = useRef<HTMLSpanElement>(null)
  const count = useRef<HTMLParagraphElement>(null)
  const gone = useRef<HTMLDivElement>(null)
  const arrow = useRef<HTMLSpanElement>(null)

  useFrame(ticker, ({ position, heading }) => {
    if (!arrow.current || !target.current) return
    const [x, z] = target.current
    arrow.current.style.transform = `rotate(${Math.atan2(x - position[0], position[1] - z) - heading}rad)`
  })
  useFrame(ticker, () => {
    const games = gamesOf(world)
    if (!games) return
    const view = games.view()
    target.current = view?.target ?? null
    const covered = !!view && view.covered > 0
    const now = view ? `${view.game} ${view.phase} ${view.line} ${view.guise} ${view.dancing} ${!!view.target} ${covered} ${view.held}` : ''
    if (now !== last.current.bar) {
      last.current.bar = now
      setBar(view && { game: view.game, title: view.title, phase: view.phase, line: view.line, people: view.people, guise: view.guise, dancing: view.dancing, held: view.held, pointing: !!view.target, covered })
    }
    if (view) {
      const seconds = String(Math.ceil(view.left))
      if (clock.current && clock.current.textContent !== seconds) clock.current.textContent = seconds
      const until = String(Math.ceil(view.covered))
      if (count.current && count.current.textContent !== until) count.current.textContent = until
      if (gone.current) gone.current.style.transform = `scaleX(${Math.min(1, view.left / view.of).toFixed(3)})`
    }
    const { session } = games
    if (session.over !== over.current.round) over.current = { round: session.over, card: session.card }
    const { card } = over.current
    // Somebody else may have pressed it first.
    const next = card ? games.offers().find(offer => offer.game === session.over?.game && offer.gathering) : undefined
    const ending = card && !view ? `${session.over?.id} ${next?.from}` : ''
    if (ending !== last.current.end) {
      last.current.end = ending
      setEnd(card && !view ? { ...card, me: session.me, names: card.rows.map(row => games.nameOf(row.name)), race: next?.from ?? null } : null)
    }
    const offer = games.invite
    const asking = offer ? `${offer.game} ${offer.round} ${offer.from} ${offer.people} ${offer.left}` : ''
    if (asking !== last.current.invite) {
      last.current.invite = asking
      setInvite(offer)
    }
  }, 100)

  const games = gamesOf(world)
  if (!games) return null
  return (
    <>
      {bar?.covered && (
        // The map's credit stays in sight under it.
        <div className="pointer-events-none fixed inset-x-0 bottom-[20px] top-0 z-20 grid place-items-center content-center gap-1 bg-[#0c1013] text-center">
          <p ref={count} role="timer" className="text-7xl font-semibold tabular-nums" />
          <p className="text-sm text-white/75">no looking. they are becoming bins</p>
        </div>
      )}
      {bar && (
        <div data-playing className={TOP}>
          <section aria-label={bar.title} className={`pointer-events-auto w-full max-w-96 overflow-hidden rounded-xl text-sm ${glass}`}>
            {/* Narrow, the line gets a row to itself under the clock. */}
            <div className="flex items-center gap-x-3 px-3 py-2 [@media(max-width:480px),(max-height:480px)]:flex-wrap">
              {bar.pointing && (
                <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-[#ffcf4a] text-neutral-950 [@media(max-width:480px),(max-height:480px)]:order-3 [@media(max-width:480px),(max-height:480px)]:size-7">
                  <span ref={arrow} className="grid"><ArrowUp size={18} strokeWidth={2.5} /></span>
                </span>
              )}
              <div className="min-w-0 flex-1 leading-snug [@media(max-width:480px),(max-height:480px)]:order-3">
                <p className="line-clamp-2 font-semibold">{bar.line}</p>
                <p className="text-xs text-white/75 [@media(max-width:480px),(max-height:480px)]:hidden">{bar.title}</p>
              </div>
              <p className="hidden min-w-0 flex-1 text-xs leading-tight text-white/75 [@media(max-width:480px),(max-height:480px)]:block">{bar.title}</p>
              <p hidden={bar.held} className="text-2xl font-semibold leading-none tabular-nums [@media(max-width:480px),(max-height:480px)]:text-xl"><span ref={clock} /><span className="text-xs font-normal opacity-70">s</span></p>
              <button type="button" onClick={event => {
                letGo(event)
                games.out()
              }} aria-label="leave the game" aria-keyshortcuts="X" title="leave the game" className={`-my-1 -mr-2.5 grid size-11 shrink-0 touch-manipulation place-items-center rounded-md text-white/70 hover:bg-white/10 hover:text-white ${focus}`}>
                <X size={16} aria-hidden="true" />
              </button>
              <span aria-hidden="true" className="order-2 hidden h-0 basis-full [@media(max-width:480px),(max-height:480px)]:block" />
            </div>
            <div className="h-0.5 bg-white/15"><div ref={gone} className="h-full origin-left bg-[#ffcf4a]" /></div>
            {bar.guise !== null && (
              <div role="group" aria-label="hide as" className="grid grid-cols-3 gap-1 p-1.5">
                {THINGS.map((thing, i) => (
                  <button key={thing} type="button" aria-pressed={bar.guise === i} onClick={event => {
                    letGo(event)
                    games.hideAs(i)
                  }} className={`min-h-11 touch-manipulation rounded-md text-xs font-semibold transition-colors pointer-fine:min-h-9 ${focus} ${bar.guise === i ? 'bg-[#ffcf4a] text-neutral-950' : 'bg-white/10 hover:bg-white/20'}`}>
                    {thing} <CapInline id={GUISE_KEYS[i]} dark={bar.guise === i} />
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
      {bar?.dancing && <Lanes world={world} ticker={ticker} />}
      {!bar && end && <div className={SIDE}><EndCard end={end} onAgain={() => games.again()} onClose={() => games.leave()} /></div>}
      {!bar && !end && invite && <div className={`${TOP} ${UNDER}`}><Invited invite={invite} onAnswer={games.answer} /></div>}
    </>
  )
}
