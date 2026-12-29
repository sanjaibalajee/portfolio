'use client'

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowUp, Bell, ChevronsRight, Navigation, X } from 'lucide-react'
import type { World } from '@/lib/ssn-world'
import type { KeyId } from '@/lib/ssn-world/controls-keys'
import { buzz, handling, onHandling, plainHandling, SIZES } from '@/lib/ssn-world/controls-settings'
import { recall, remember } from '@/lib/ssn-world/memory'
import type { Happenings, View } from '@/lib/ssn-world/stage'
import { Blows } from './blows'
import { act, brace, doingOf, getUp, isSport, layersOf, lendHands, racing, stop, wayOut, type Doing } from './doing'
import { setLayers } from './hands'
import { CapInline, useHands } from './keys'
import { pressOnce, pressWhen } from './press'
import { scoreOf } from './read'
import { VIEW_NAMES, VIEW_NOTES } from './settings'
import { Stick } from './stick'
import { useFrame, type Ticker } from './ticker'
import { focus, glass, letGo, ROOMY } from './ui'
import { Emotes } from './wheel'

/** What the phone does in your hand, in milliseconds. Only the moments worth feeling. */
const FEEL: { [K in keyof Happenings]?: (detail: Happenings[K]) => number | number[] | null } = {
  kick: ({ power }) => 12 + power * 22,
  bat: ({ quality }) => 12 + quality * 26,
  wicket: () => [40, 60, 40],
  goal: () => [25, 50, 25, 50, 60],
  pickup: () => [12, 40, 24],
  ride: () => 14,
  hit: ({ kind }) => (kind === 'kick' ? [20, 30, 34] : 24),
}

/** The heights at which the buttons are laid out afresh: a phone on its side, then with the browser's bars showing, then a small one with them showing. */
const HEIGHTS = [480, 370, 316] as const
const heights = () => HEIGHTS.map(height => matchMedia(`(max-height: ${height}px)`))
const watchHeight = (listener: () => void) => {
  const all = heights()
  all.forEach(match => match.addEventListener('change', listener))
  return () => all.forEach(match => match.removeEventListener('change', listener))
}
/** How many of those the screen is under. */
const useSqueeze = () => useSyncExternalStore(watchHeight, () => heights().filter(match => match.matches).length, () => 0)

/** Which small buttons sit round the big one. Sports hide most of them: every tap is a shot. */
const ROUND: Record<Doing, readonly ('jump' | 'bell' | 'stand' | 'emotes' | 'view' | 'run' | 'leave')[]> = {
  walk: ['jump', 'emotes', 'view'], ride: ['bell', 'view', 'leave'], carried: ['view', 'leave'], seated: ['stand', 'emotes', 'view'], chase: ['jump', 'run', 'view'],
  hoops: ['jump', 'leave'], cricket: ['leave'], football: ['leave'], pong: ['leave'], dance: [], table: [],
}
/**
 * Distances from the corner to each button, in pixels: an arc for the thumb, flatter when the phone is on its side. With less height than that
 * there is no room under the menu button, so they make one row, and in the end one that begins where the dock does.
 */
const LAYOUTS = [
  { jump: [80, 96], emotes: [124, 24], view: [6, 104], blows: [[80, 164], [134, 164]] },
  { jump: [122, 18], emotes: [194, 14], view: [6, 98], blows: [[122, 86], [176, 86]] },
  { jump: [122, 18], emotes: [194, 14], view: [250, 14], blows: [[192, 72], [246, 72]] },
  { jump: [176, 18], emotes: [248, 14], view: [304, 14], blows: [[192, 84], [248, 72]] },
] as const

type ControlsProps = {
  world: World
  ticker: Ticker
  view: View
  /** Taking photos: everything goes but the stick. */
  photo: boolean
  /** A panel or a menu has the page. */
  busy: boolean
  emoting: boolean
  onEmoting: (open: boolean) => void
  onEmote: (index: number) => void
  onView: () => void
}

/** Everything under the thumbs, and the one yellow button for whatever is on offer, which the keyboard shares. */
export function Controls({ world, ticker, view, photo, busy, emoting, onEmoting, onEmote, onView }: ControlsProps) {
  const touch = useHands() === 'touch'
  const { left, size } = useSyncExternalStore(onHandling, handling, plainHandling)
  const squeeze = useSqueeze()
  const short = squeeze > 0
  const [doing, setDoing] = useState<Doing>('walk')
  const [hurry, setHurry] = useState(true)
  const [out, setOut] = useState('')
  /** On a cycle that is part of a game: getting off it leaves the race, on that key and in those words. */
  const [race, setRace] = useState<ReturnType<typeof racing>>('')
  const prompt = useRef<HTMLButtonElement>(null)
  const words = useRef<HTMLSpanElement>(null)
  const since = useRef(0)

  useEffect(() => {
    const { bus } = world.stage
    const back = lendHands(world)
    const offs = (Object.keys(FEEL) as (keyof typeof FEEL)[]).map(type => bus.on(type, detail => {
      const pattern = (FEEL[type] as (detail: unknown) => number | number[] | null)(detail)
      if (pattern) buzz(pattern)
    }))
    return () => {
      back()
      offs.forEach(off => off())
      delete document.documentElement.dataset.moving
      delete document.documentElement.dataset.stickless
      delete document.documentElement.dataset.sport
    }
  }, [world])

  useFrame(ticker, frame => {
    const [button, text] = [prompt.current, words.current]
    if (!button || !text) return
    if (button.hidden !== !frame.prompt) button.hidden = !frame.prompt
    if (frame.prompt && text.textContent !== frame.prompt) text.textContent = frame.prompt
    const power = scoreOf(world)?.power ?? 0
    if (power || button.dataset.power) {
      button.style.setProperty('--power', `${Math.round(power * 100)}%`)
      if (power) button.dataset.power = 'on'
      else delete button.dataset.power
    }
  })
  useFrame(ticker, () => {
    const now = doingOf(world)
    if (now !== doing) setDoing(now)
    // Walking somewhere has a button of its own, with the same key on it.
    const way = !touch && world.walker.journey ? '' : wayOut(world, now)
    if (way !== out) setOut(way)
    if (racing(world) !== race) setRace(racing(world))
    setLayers(layersOf(world, photo))
    const { speed, fingers } = brace(world, now, touch && hurry)
    const { dataset } = document.documentElement
    if (('stickless' in dataset) !== fingers.off) document.documentElement.toggleAttribute('data-stickless', fingers.off)
    document.documentElement.toggleAttribute('data-sport', isSport(now))
    // The rest of the screen steps back once somebody is on their way, and not for every shuffle.
    since.current = speed > 0.6 ? Math.min(6, since.current + 1) : Math.max(0, since.current - 1)
    if (since.current === 6 && !('moving' in dataset)) dataset.moving = ''
    else if (since.current === 0 && 'moving' in dataset) delete dataset.moving
  }, 100)

  // Remarks keep clear of the emotes, so they have to know how far up those reach.
  useLayoutEffect(() => {
    const { dataset, style } = document.documentElement
    const box = emoting && touch && document.querySelector('[data-emotes]')?.getBoundingClientRect()
    if (!box) return
    dataset.emoting = left ? 'left' : 'right'
    style.setProperty('--emotes', `${Math.ceil(window.innerHeight - box.top) + 8}px`)
    return () => {
      delete dataset.emoting
      style.removeProperty('--emotes')
    }
  }, [emoting, touch, left, squeeze, size, doing])

  const side = left ? 'left' : 'right'
  const spot = ([across, up]: readonly [number, number]): React.CSSProperties => ({ [side]: across, bottom: up })
  const layout = LAYOUTS[squeeze]
  // In the lowest layout there is exactly room for the normal size: smaller ones would draw in under the dock.
  const scale = squeeze === 3 ? 1 : Math.min(SIZES[size], squeeze === 2 ? 1 : short ? 1.08 : 2)
  // In pixels all through, like the distances between them: with large text on, rounder buttons would lie over each other. Their size has a setting of its own.
  // The emotes lie over the other small ones, which step out from under them.
  const has = emoting && touch ? ROUND[doing].filter(each => each === 'emotes') : ROUND[doing]
  const circle = `absolute rounded-full active:bg-[#ffcf4a] active:text-neutral-950`
  const small = `pointer-events-auto grid touch-none place-items-center ${glass} ${focus} ${circle}`
  const marked = `${small} content-center gap-0.5 text-[11px] font-semibold leading-none`
  const gone = photo || busy

  return (
    <>
      <Stick world={world} away={busy} />
      {touch && !gone && doing === 'walk' && <FirstThumbs world={world} ticker={ticker} above={(layout.jump[1] + 60) * scale + 10} />}
      <div style={touch ? { [side]: `var(--${side})`, bottom: 'calc(var(--bottom) + 10px)', scale: String(scale), transformOrigin: `bottom ${side}` } : undefined}
        className={`${touch ? 'absolute z-10 size-0' : `${ROOMY} pointer-events-none absolute inset-x-0 bottom-[calc(var(--bottom)+var(--spacing)*10+26px)] flex justify-center gap-2 px-4`} ${gone ? 'invisible!' : ''}`}>
        {/* On a pitch the timing is the game, so it acts on the way down. Lifting the thumb, or losing it, is heard by the games themselves, so holding for power works from here too. */}
        <button ref={prompt} hidden data-prompt type="button" aria-keyshortcuts="E" onMouseDown={event => event.preventDefault()}
          {...pressWhen(isSport(doing), () => {
            act(world)
            buzz(9)
          })}
          style={touch ? { ...spot([0, 0]), backgroundImage: 'linear-gradient(to top, #ff9d3c var(--power, 0%), transparent var(--power, 0%))' } : undefined}
          className={`pointer-events-auto bg-[#ffcf4a] font-semibold text-neutral-950 shadow-[0_2px_14px_rgb(0_0_0/.35)] ${focus} ${gone ? 'invisible' : ''} ${touch
            ? 'absolute h-[84px] w-[112px] touch-none content-center rounded-[26px] px-2 text-center text-[13px] leading-[1.2] [overflow-wrap:anywhere] active:scale-95 data-power:scale-105'
            : 'min-h-11 touch-manipulation rounded-lg px-4 text-sm transition-colors hover:bg-[#ffdd80]'}`}>
          <span className="inline-flex items-center justify-center gap-2">
            {(doing === 'cricket' || doing === 'football' || doing === 'pong') && <CapInline id="strike" dark />}
            <CapInline id="act" dark /><span ref={words} />
          </span>
        </button>
        {!touch && !gone && out && doing !== 'table' && (
          <button type="button" aria-keyshortcuts="X" onClick={event => {
            letGo(event)
            stop(world)
          }} className={`pointer-events-auto flex min-h-11 items-center gap-2 rounded-lg px-3.5 text-sm hover:bg-black/85 ${glass} ${focus}`}><CapInline id={race && doing === 'ride' ? 'leave' : 'stop'} />{out}{race && doing === 'ride' && ' the race'}</button>
        )}
        {!touch && !gone && doing === 'walk' && <Blows world={world} ticker={ticker} />}
        {touch && !gone && (
          <>
            {doing === 'walk' && !emoting && <Blows world={world} ticker={ticker} spots={layout.blows.map(spot)} />}
            {has.includes('jump') && <button type="button" aria-label="jump" {...pressOnce(() => world.walker.hop())} style={spot(layout.jump)} className={`${marked} size-[60px]`}><ArrowUp size={22} aria-hidden="true" />jump</button>}
            {has.includes('bell') && <button type="button" aria-label="ring the bell" {...pressOnce(() => world.walker.hop())} style={spot(layout.jump)} className={`${marked} size-[60px]`}><Bell size={20} aria-hidden="true" />bell</button>}
            {has.includes('stand') && <button type="button" onClick={() => getUp(world)} style={spot(layout.jump)} className={`${small} size-[60px] text-[11px] font-semibold leading-tight`}>get up</button>}
            {has.includes('run') && (
              <button type="button" aria-pressed={hurry} aria-label="always run" onClick={() => setHurry(!hurry)} style={spot(layout.emotes)} className={`${marked} size-[48px] ${hurry ? 'text-[#ffcf4a]' : ''}`}><ChevronsRight size={18} aria-hidden="true" />run</button>
            )}
            {has.includes('emotes') && <Emotes open={emoting} onOpen={onEmoting} onPick={onEmote} left={left} style={spot(layout.emotes)} className={`${circle} size-[48px]`} />}
            {has.includes('leave') && <button type="button" onClick={() => stop(world)} style={spot(has.includes('view') ? layout.emotes : layout.view)} className={`${small} size-[48px] text-[11px] font-semibold leading-tight`}>{out}</button>}
            {has.includes('view') && (
              <button type="button" aria-label={`view: ${VIEW_NAMES[view]}, ${VIEW_NOTES[view]}. change it`} onClick={onView} style={spot(layout.view)} className={`${marked} size-[48px]`}><span className="font-normal">view</span>{VIEW_NAMES[view]}</button>
            )}
          </>
        )}
      </div>
      {!touch && !gone && <Hints key={`${doing} ${race}`} doing={doing} race={race} />}
      <style>{`
        html[data-sport] [data-semester]{display:none}
        [data-thin]{transition:opacity .35s}
        html[data-emoting] [data-remarks]{bottom:var(--emotes)}
        html[data-emoting] [data-thumbs]{opacity:0}
        @media (max-height:480px){
          html[data-emoting] :is([data-semester],[data-dock]){visibility:hidden}
          html[data-emoting] [data-remarks]{bottom:calc(var(--bottom) + 20px);left:calc(var(--left) + 128px);right:calc(var(--right) + 270px);padding-inline:0}
          html[data-emoting=left] [data-remarks]{left:calc(var(--left) + 270px);right:calc(var(--right) + 128px)}
          body:has(dialog[open] [data-wide]) [data-remarks]{visibility:hidden}
        }
        @media (max-height:370px){html[data-hands=touch][data-emoting] [data-corner]{visibility:hidden}}
        @media (prefers-reduced-motion:reduce){[data-thin]{transition:none;opacity:1!important}}
        html[data-hands=touch][data-moving] [data-thin]{opacity:.7}
        body:has([data-prompt]:not([hidden]),[data-playing],[data-hints]) [data-first-keys]{opacity:0}
        html[data-hands=touch] kbd{display:none!important}
        html[data-hands=keys] .pointer-coarse\\:hidden:has(>kbd){display:inline}
      `}</style>
    </>
  )
}

/** The keys that matter for what you have just started doing, for a few seconds. */
const HINTS: Partial<Record<Doing, [KeyId, string][]>> = {
  ride: [['jump', 'ring the bell'], ['run', 'go faster'], ['stop', 'get off']],
  carried: [['stop', 'get off, once it stops'], ['view', 'change the view']],
  cricket: [['strike', 'swing, as it arrives'], ['stop', 'leave']],
  football: [['strike', 'hold for power, let go to shoot'], ['turn-left', 'aim'], ['turn-right', 'aim'], ['stop', 'leave']],
  hoops: [['act', 'shoot'], ['jump', 'jump first, if you like'], ['stop', 'leave']],
  pong: [['strike', 'hit it as it reaches you'], ['stop', 'leave']],
  chase: [['run', 'run'], ['leave', 'leave the game']],
}
function Hints({ doing, race }: { doing: Doing; race: ReturnType<typeof racing> }) {
  const [on, setOn] = useState(true)
  useEffect(() => {
    const timer = setTimeout(() => setOn(false), 7000)
    return () => clearTimeout(timer)
  }, [])
  // Scooters in a race are always flat out: there is nothing to hold down.
  const hints = HINTS[doing]?.filter(([id]) => race !== 'prix' || doing !== 'ride' || id !== 'run').map((hint): [KeyId, string] => (race && hint[0] === 'stop' ? ['leave', 'leave the race'] : hint))
  if (!hints) return null
  return (
    <ul data-hints className={`${ROOMY} pointer-events-none absolute bottom-[calc(var(--bottom)+12px)] left-[var(--left)] grid gap-1.5 rounded-xl bg-[#0f1418]/70 p-3 text-xs transition-opacity duration-700 ${on ? 'opacity-100' : 'opacity-0'}`}>
      {hints.map(([id, words]) => <li key={id} className="flex items-center gap-2"><span className="grid min-w-12 justify-items-end"><CapInline id={id} /></span>{words}</li>)}
    </ul>
  )
}

/** On a first visit by phone: which thumb does what. Each goes for good once that thumb has done it. */
function FirstThumbs({ world, ticker, above }: { world: World; ticker: Ticker; /** How far up the buttons on the other side reach, in pixels. */ above: number }) {
  const [known, setKnown] = useState(() => recall('thumbs-known', false, (value): value is boolean => typeof value === 'boolean'))
  const [walked, setWalked] = useState(false)
  const [looked, setLooked] = useState(false)
  const { left } = useSyncExternalStore(onHandling, handling, plainHandling)
  useFrame(ticker, () => {
    if (known) return
    const { fingers } = world.walker
    if (!walked && fingers.holding && world.walker.speed > 1) setWalked(true)
    if (!looked && fingers.looked > 60) setLooked(true)
    if (!walked || !looked) return
    remember('thumbs-known', true)
    setKnown(true)
  }, 250)
  if (known) return null
  const words = `${ROOMY} pointer-events-none absolute whitespace-nowrap rounded bg-[#0f1418]/70 px-2 py-1 text-xs text-white transition-opacity duration-500`
  return (
    <>
      <p data-thumbs className={`${words} bottom-[calc(var(--bottom)+142px)] [@media(max-height:316px)]:bottom-[calc(var(--bottom)+66px)]! ${left ? 'right-[calc(var(--right)+4px)] [@media(max-height:316px)]:right-[calc(var(--right)+134px)]!' : 'left-[calc(var(--left)+4px)] [@media(max-height:316px)]:left-[calc(var(--left)+134px)]!'} ${walked ? 'opacity-0' : ''}`}>push to walk</p>
      <p data-thumbs style={{ '--above': `${Math.round(above + 14)}px` } as React.CSSProperties} className={`${words} ${left ? 'left-[calc(var(--left)+4px)]' : 'right-[calc(var(--right)+4px)]'} bottom-[calc(var(--bottom)+var(--above))] [@media(max-height:480px)]:bottom-[calc(var(--bottom)+56px)] [@media(max-height:370px)]:bottom-[calc(var(--bottom)+94px)]! [@media(max-height:480px)]:left-1/2 [@media(max-height:480px)]:right-auto [@media(max-height:480px)]:-translate-x-1/2 ${looked ? 'opacity-0' : ''}`}>drag elsewhere to look</p>
    </>
  )
}

/** Where you are walking by yourself: which way, how far, and a way out of it. */
export function Way({ world, ticker }: { world: World; ticker: Ticker }) {
  const [label, setLabel] = useState('')
  const arrow = useRef<HTMLSpanElement>(null)
  const metres = useRef<HTMLSpanElement>(null)
  useFrame(ticker, ({ position, heading }) => {
    const { journey } = world.walker
    const next = journey?.label ?? ''
    if (next !== label) setLabel(next)
    if (!journey || !arrow.current || !metres.current) return
    const [x, z] = journey.goal
    arrow.current.style.transform = `rotate(${Math.atan2(x - position[0], position[1] - z) - heading}rad)`
    const text = `${Math.max(1, Math.round(journey.metres))} m`
    if (metres.current.textContent !== text) metres.current.textContent = text
  })
  if (!label) return null
  return (
    <div role="group" aria-label={`walking to ${label}`} className={`pointer-events-auto flex min-h-11 max-w-full items-center gap-2 rounded-lg pl-2.5 text-xs [@media(max-height:480px)]:max-w-52 ${glass}`}>
      <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full bg-[#dff3ff] text-neutral-950"><span ref={arrow} className="grid"><Navigation size={13} fill="currentColor" /></span></span>
      <span className="min-w-0 py-1 font-semibold leading-snug [overflow-wrap:anywhere]">{label}</span>
      <span ref={metres} className="shrink-0 tabular-nums text-white/80" />
      <button type="button" aria-label="stop walking there" onClick={event => {
        letGo(event)
        world.walker.stay()
      }} className={`flex h-11 min-w-11 shrink-0 touch-manipulation items-center justify-center gap-1.5 rounded-lg px-2 text-white/75 hover:text-white ${focus}`}><X size={16} aria-hidden="true" /><CapInline id="stop" /></button>
    </div>
  )
}
