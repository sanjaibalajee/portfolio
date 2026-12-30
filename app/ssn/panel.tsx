'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Cake, CalendarDays, Camera, ChevronRight, CircleHelp, CloudSun, Coffee, ExternalLink, Hammer, Lightbulb, Link2, Map as MapIcon, Plane, SlidersHorizontal, StickyNote, SwitchCamera, Trophy, Volume2, VolumeX, X, type LucideIcon } from 'lucide-react'
import { BOARDS, nameOf, type Board, type Score } from '@/lib/ssn-live/protocol'
import type { World } from '@/lib/ssn-world'
import { meaningOf, type KeyId } from '@/lib/ssn-world/controls-keys'
import { COFFEES } from '@/lib/ssn-world/coffee-spots'
import { isNumber, recall } from '@/lib/ssn-world/memory'
import { VIEWS, type View } from '@/lib/ssn-world/stage'
import type { Campus } from '@/lib/ssn-world/types'
import { campusGuideUrl, githubUrl } from '@/lib/site'
import type { Target } from './arrive'
import { shut } from './dialogs'
import { scoreText } from './format'
import { goFull, isPhone, leaveFull, saveFull } from './full'
import { useFull, useFullWay } from './full-button'
import { HandlingSettings } from './handling'
import { printOf } from './hands'
import { useHands } from './keys'
import { MISSING, piece, usePiece } from './later'
import { Levels } from './levels'
import { fades, watchFade } from './looks'
import { FullMap } from './map'
import { ACTIONS, pageOf, PAGES, type Page } from './menu'
import { OPEN_EVENT } from './panels'
import { bestAt, coffeeOf, stampsOf, companyOf, leadersOf } from './read'
import { QUALITIES, QUALITY_NAMES, QUALITY_NOTES, SKIES, VIEW_NAMES, VIEW_NOTES, type Quality, type Sky } from './settings'
import type { Tab } from './tabs'
import type { Ticker } from './ticker'
import { button, Choice, focus, Key, ROOMY_PANEL, Toggle } from './ui'

/** The help page is only fetched by whoever opens it. */
const GUIDE = piece(() => import('./guide').then(from => from.Guide))
const ICONS: Record<Page, LucideIcon> = { map: MapIcon, sky: CloudSun, finds: Coffee, board: Trophy, options: SlidersHorizontal, help: CircleHelp }

function Find({ found, children }: { found: boolean; children: string }) {
  return (
    <li className={`flex gap-3 border-b border-white/10 py-2 leading-snug ${found ? 'text-white/50 line-through' : ''}`}>
      <span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full border ${found ? 'border-[#c99a6b] bg-[#c99a6b]' : 'border-white/50'}`} />
      <span>{children}{found && <span className="sr-only">, done</span>}</span>
    </li>
  )
}

/** Everything there is to find: the coffees, and the card the stamps go on. */
function Finds({ world }: { world: World }) {
  const { found, total } = coffeeOf(world)
  const stamps = stampsOf(world)
  return (
    <>
      <p>{found.size} of {total} filter coffees found. {found.size === total ? 'the tower has a tumbler on it now. that is on you.' : 'look for steam. you will smell one before you see it.'}</p>
      <ul className="mt-3 grid gap-x-6 sm:grid-cols-2">
        {COFFEES.map(({ id, clue }) => <Find key={id} found={found.has(id)}>{clue}</Find>)}
      </ul>
      {stamps.length > 0 && (
        <>
          <p className="mt-6">{stamps.filter(stamp => stamp.found).length} of {stamps.length} stamps on your card. each is worth five coins, once.</p>
          <ul className="mt-3 grid gap-x-6 sm:grid-cols-2">
            {stamps.map(({ id, text, found }) => <Find key={id} found={found}>{text}</Find>)}
          </ul>
        </>
      )}
    </>
  )
}

function Leaders({ world }: { world: World }) {
  const [board, setBoard] = useState<Board>('attendance')
  const [scores, setScores] = useState<{ board: Board; list: Score[] | null } | null>(null)
  const { live } = world
  const solo = companyOf(world).status === 'off'

  useEffect(() => {
    let gone = false
    leadersOf(world, board).then(list => !gone && setScores({ board, list }), () => !gone && setScores({ board, list: null }))
    return () => {
      gone = true
    }
  }, [world, board])

  const list = scores?.board === board ? scores.list : undefined
  const best = board === 'attendance' ? recall('best', 0, isNumber) : board === 'coffee' ? coffeeOf(world).found.size : bestAt(world, board)
  return (
    <>
      <Choice name="board" label="best at" options={BOARDS} value={board} onChange={setBoard} />
      <div className="mt-4 min-h-48" aria-live="polite">
        {solo ? <p className="text-white/75">you are playing solo, so you are first. also last.</p>
          : list === undefined ? <p className="text-white/75">asking around…</p>
          : list === null ? <p className="text-white/75">the notice board can&apos;t be reached. try again in a bit.</p>
          : !list.length ? <p className="text-white/75">nobody yet. it could be you, statistically.</p>
          : (
            <ol className="tabular-nums">
              {list.slice(0, 10).map((score, i) => {
                const mine = score.name === live.me.name
                return (
                  <li key={i} className={`flex gap-3 border-b border-white/10 py-1.5 ${mine ? 'text-[#ffcf4a]' : ''}`}>
                    <span className="min-w-6 text-right opacity-60">{i + 1}</span><span className="flex-1 truncate">{nameOf(score.name)}{mine && ' (you)'}</span><span>{scoreText(board, score.value)}</span>
                  </li>
                )
              })}
            </ol>
          )}
        {!solo && live.me.called && <p className="mt-3 text-xs leading-relaxed text-white/60">this board stays up all day, for every campus, so it only has made-up names. yours is {nameOf(live.me.name)}.</p>}
        {best > 0 && <p className="mt-3">your best here: {scoreText(board, best)}</p>}
        {board === 'attendance' && <p className="mt-3 text-xs leading-relaxed text-white/60">time in transit, scaled to a 1.5 km semester so every route counts the same. below 75% doesn&apos;t count, as usual.</p>}
      </div>
    </>
  )
}

/** Lines that also have a letter of their own, which works out on the campus as well. */
const LETTERS: Partial<Record<string, KeyId>> = { map: 'map', help: 'help', sound: 'sound', selfie: 'selfie', photo: 'photo', share: 'link' }

const ROW = 'flex min-h-13 w-full touch-manipulation items-center gap-3 rounded-lg px-2 py-1.5 text-left -outline-offset-2 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[#ffcf4a]'
const Words = ({ icon: Icon, name, note }: { icon: LucideIcon; name: string; note: string }) => (
  <>
    <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 text-[#ffcf4a]"><Icon size={17} strokeWidth={1.75} /></span>
    <span className="min-w-0 flex-1 leading-snug"><span className="font-semibold">{name}</span><span className="block text-xs text-white/70">{note}</span></span>
  </>
)

/** One line of the front page: what it is called, what it does, and the number key that picks it. */
function Entry({ id, index, icon, name, note, on, onPress }: { id: string; index: number; icon: LucideIcon; name: string; note: string; /** For a switch: whether it is on. */ on?: boolean; onPress: (dialog: HTMLDialogElement | null) => void }) {
  const letter = LETTERS[id]
  return (
    <li>
      <button type="button" data-entry={id} role={on === undefined ? undefined : 'switch'} aria-checked={on} onClick={event => onPress(event.currentTarget.closest('dialog'))}
        className={ROW}>
        <Words icon={icon} name={name} note={note} />
        <span aria-hidden="true" className="flex gap-1 in-data-[hands=touch]:hidden">{letter && <Key>{printOf(letter)}</Key>}{index < 10 && <Key>{(index + 1) % 10}</Key>}</span>
        {on === undefined ? <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-white/50" />
          : <span aria-hidden="true" className={`relative h-6 w-10 shrink-0 rounded-full transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:transition-transform motion-reduce:transition-none motion-reduce:after:transition-none ${on ? 'bg-[#ffcf4a] after:translate-x-4 after:bg-neutral-950' : 'bg-white/25 after:bg-white'}`} />}
      </button>
    </li>
  )
}

/** A named group of settings. */
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="border-b border-white/10 pb-5 last:border-b-0 last:pb-0">
      <h3 className="mb-2 text-white/65">{title}</h3>
      {children}
    </section>
  )
}

/** The whole screen: now, and on a phone each time they walk in. */
function FullSetting() {
  const [way, full] = [useFullWay(), useFull()]
  if (way !== 'ask') return null
  return <Toggle label="full screen" note={isPhone() ? 'puts the browser\'s bars away, now and whenever you walk in' : 'puts the browser\'s bars away'} checked={full} onChange={on => {
    saveFull(on)
    void (on ? goFull() : leaveFull())
  }} />
}

function Help({ touch }: { touch: boolean }) {
  const { Body, failed, again } = usePiece(GUIDE)
  if (Body) return <Body touch={touch} />
  if (!failed) return <p role="status" className="py-8 text-center text-white/75">one moment</p>
  return (
    <div role="alert" className="grid justify-items-center gap-4 py-8 text-center text-white/75">
      <p>{MISSING}</p>
      <button type="button" onClick={again} className={button.main}>try again</button>
    </div>
  )
}

/** Buttons in the top corners. An upright phone has the same ones along the bottom, where a thumb is, and doesn't need both. */
const CORNERED = 'flex in-data-[hands=touch]:[@media(min-height:481px)]:hidden'

export type PanelProps = {
  /** Which page is showing. `menu` is the front page. */
  tab: Tab
  world: World
  campus: Campus
  ticker: Ticker
  sky: Sky
  quality: Quality
  sound: boolean
  view: View
  onTab: (tab: Tab) => void
  onClose: () => void
  onGo: (to: Target) => void
  onWalk: (to: Target) => void
  onSky: (sky: Sky) => void
  onQuality: (quality: Quality) => void
  /** Drawing at half the pace, or null where this world can't. */
  calm: boolean | null
  onCalm: (calm: boolean) => void
  onSound: () => void
  onView: (view: View) => void
  onSelfie: () => void
  onPhoto: () => void
  onToday: () => void
  onShare: () => void
  onOverview: () => void
}

/**
 * Everything that isn't walking, in one dialog: a front page that says what each page and action is, and the pages behind it.
 * The browser's own dialog handles focus and Esc.
 */
export function Panel(props: PanelProps) {
  const { tab, world, campus, ticker, sky, quality, sound, view, onTab, onClose, onSky, onQuality } = props
  const dialog = useRef<HTMLDialogElement>(null)
  const touch = useHands() === 'touch'
  /** The page just left, so the front page can put the focus back on its line. */
  const from = useRef<Tab>(tab)
  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (!element.open) element.showModal()
    const line = tab === 'menu' ? element.querySelector<HTMLElement>(`[data-entry="${from.current}"]`) ?? element.querySelector<HTMLElement>('[data-entry]') : [...element.querySelectorAll<HTMLElement>('[data-back]')].find(each => each.offsetParent)
    line?.focus({ preventScroll: tab !== 'menu' })
    from.current = tab
  }, [tab])

  const actions: { id: Exclude<keyof typeof ACTIONS, 'build'>; icon: LucideIcon; on?: boolean; run: (dialog: HTMLDialogElement | null) => void }[] = [
    { id: 'today', icon: CalendarDays, run: props.onToday },
    { id: 'confess', icon: StickyNote, run: () => window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: 'confess' })) },
    { id: 'birthday', icon: Cake, run: () => window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: 'birthday' })) },
    { id: 'request', icon: Lightbulb, run: () => window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: 'requests' })) },
    { id: 'sound', icon: sound ? Volume2 : VolumeX, on: sound, run: props.onSound },
    { id: 'selfie', icon: SwitchCamera, run: open => {
      props.onSelfie()
      shut(open)
    } },
    { id: 'photo', icon: Camera, run: props.onPhoto },
    { id: 'share', icon: Link2, run: props.onShare },
    { id: 'overview', icon: Plane, run: props.onOverview },
  ]
  const entries = [...PAGES.map(({ id }) => ({ id, run: () => onTab(id) })), ...actions]
  const onKeyDown = (event: React.KeyboardEvent<HTMLDialogElement>) => {
    if (tab !== 'menu' || event.metaKey || event.ctrlKey || event.altKey) return
    const digit = /^Digit(\d)$/.exec(event.code)
    const letter = entries.findIndex(({ id }) => LETTERS[id] && LETTERS[id] === meaningOf(event, ['campus']))
    const line = entries[digit ? (Number(digit[1]) + 9) % 10 : letter]
    if (line) {
      // Or the letter is typed into whatever opens, and closes it again.
      event.preventDefault()
      event.stopPropagation()
      return line.run(event.currentTarget)
    }
    const turn = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (!turn) return
    event.preventDefault()
    const all = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-entry]')]
    all[(all.findIndex(entry => entry === document.activeElement) + turn + all.length) % all.length]?.focus()
  }
  const title = tab === 'menu' ? 'menu' : pageOf(tab).name
  const leave = <button type="button" onClick={() => shut(dialog.current)} className={`${button.main} max-sm:flex-1`}>back to campus</button>

  return (
    <dialog ref={dialog} data-key={tab} aria-labelledby="ssn-menu-title" onClose={onClose} onKeyDown={onKeyDown}
      onClick={event => event.target === event.currentTarget && shut(event.currentTarget)}
      className={`${ROOMY_PANEL} m-auto max-h-[min(86dvh,44rem)] flex-col overflow-hidden rounded-xl border border-white/15 bg-[#0f1418]/95 p-0 text-sm text-white shadow-2xl backdrop:bg-black/35 open:flex max-md:mb-[max(22px,env(safe-area-inset-bottom))] [@media(max-height:480px)]:max-h-[calc(100dvh-44px)] ${tab === 'menu' ? 'w-[min(44rem,calc(100vw-1.5rem))]' : 'w-[min(52rem,calc(100vw-1.5rem))]'}`}>
      <div className="flex min-h-12 shrink-0 items-center gap-1 border-b border-white/15 pl-1 pr-1">
        {tab !== 'menu' && (
          <button type="button" data-back onClick={() => onTab('menu')} aria-label="back to the menu" className={`${CORNERED} min-h-11 shrink-0 touch-manipulation items-center gap-1.5 rounded-md px-2.5 text-white/75 hover:text-white ${focus} -outline-offset-2!`}><ArrowLeft size={16} aria-hidden="true" />menu</button>
        )}
        <h2 id="ssn-menu-title" className={`min-w-0 flex-1 font-semibold leading-snug ${tab === 'menu' ? 'pl-3' : 'border-l border-white/15 pl-3 in-data-[hands=touch]:[@media(min-height:481px)]:border-l-0'}`}>{title}</h2>
        <button type="button" onClick={() => shut(dialog.current)} aria-label="close the menu" className={`${CORNERED} size-11 shrink-0 touch-manipulation items-center justify-center rounded-md text-white/75 hover:text-white ${focus}`}><X size={18} aria-hidden="true" /></button>
      </div>
      <div key={tab} ref={watchFade} id="ssn-tabpanel" className={`min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 leading-relaxed sm:p-5 ${fades}`}>
        {tab === 'menu' && (
          <nav aria-label="menu" className="-m-2 grid gap-x-4 sm:grid-cols-2">
            <ul aria-label="pages">
              {PAGES.map(({ id, name, note }, i) => <Entry key={id} id={id} index={i} icon={ICONS[id]} name={name} note={note} onPress={() => onTab(id)} />)}
              <li>
                <a data-entry="build" href={campusGuideUrl} target="_blank" rel="noopener" className={ROW}>
                  <Words icon={Hammer} {...ACTIONS.build} />
                  <span className="sr-only">opens a new tab</span>
                  <ExternalLink size={16} aria-hidden="true" className="shrink-0 text-white/50" />
                </a>
              </li>
            </ul>
            <ul aria-label="things to do now" className="max-sm:mt-2 max-sm:border-t max-sm:border-white/10 max-sm:pt-2 sm:border-l sm:border-white/10 sm:pl-4">
              {actions.map(({ id, icon, on, run }, i) => <Entry key={id} id={id} index={PAGES.length + i} icon={icon} name={ACTIONS[id].name} note={ACTIONS[id].note} on={on} onPress={run} />)}
            </ul>
          </nav>
        )}
        {tab === 'map' && (
          <FullMap world={world} campus={campus} ticker={ticker} onGo={props.onGo} onWalk={props.onWalk} />
        )}
        {tab === 'sky' && (
          <div className="grid gap-5">
            <Choice name="when" label="time of day" hint="live follows the real clock and weather in chennai" options={SKIES} value={sky.when} onChange={when => onSky({ ...sky, when })} />
            <Choice name="rain" label="rain" hint="pouring brings umbrellas out and fills the puddles" options={['as it comes', 'pouring']} value={sky.rain ? 'pouring' : 'as it comes'} onChange={value => onSky({ ...sky, rain: value === 'pouring' })} />
            <p className="text-white/65">this only changes your sky, not anyone else&apos;s. it changes behind this page as you choose.</p>
          </div>
        )}
        {tab === 'finds' && <Finds world={world} />}
        {tab === 'board' && <Leaders world={world} />}
        {tab === 'options' && (
          <div className="grid gap-5">
            <Group title="sound">
              <Toggle label="sound" note={ACTIONS.sound.note} checked={sound} onChange={props.onSound} />
              {!sound && <p className="mb-1 text-xs text-white/70">sound is off, so these wait until it is on.</p>}
              <fieldset disabled={!sound} aria-label="volumes" className="min-w-0 transition-opacity disabled:opacity-45"><Levels /></fieldset>
            </Group>
            <Group title="moving and looking">
              <HandlingSettings />
            </Group>
            <Group title="picture">
              <div className="grid gap-5">
                <FullSetting />
                <Choice name="view" label="view" hint="where the camera sits. the view button changes it too" options={VIEWS} names={VIEW_NAMES} notes={VIEW_NOTES} value={view} onChange={props.onView} />
                <Choice name="quality" label="picture quality" hint="changing this rebuilds the campus around you, and ends a semester in progress" options={QUALITIES} names={QUALITY_NAMES} notes={QUALITY_NOTES} value={quality} onChange={onQuality} />
                {props.calm !== null && <Toggle label="battery saver" note="draws 30 pictures a second instead of 60, so the device stays cooler" checked={props.calm} onChange={props.onCalm} />}
              </div>
            </Group>
          </div>
        )}
        {tab === 'help' && <Help touch={touch} />}
      </div>
      {/* Held sideways the cross in the corner is already under a thumb, and there is no height to spare. */}
      {tab === 'menu' ? (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 border-t border-white/15 px-4 py-2.5 max-sm:pt-0 [@media(max-height:480px)]:hidden">
          <p className="text-xs text-white/75 max-sm:w-full">
            made by<a href={githubUrl} target="_blank" rel="noopener" className={`inline-flex min-h-11 touch-manipulation items-center px-2 font-semibold text-[#ffcf4a] underline underline-offset-2 ${focus}`}>sanjai balajee</a>· class of 2025
          </p>
          {leave}
        </div>
      )
        : touch && (
          <div className="flex shrink-0 [@media(max-height:480px)]:hidden gap-2 border-t border-white/15 px-4 py-2.5">
            <button type="button" data-back onClick={() => onTab('menu')} aria-label="back to the menu" className={button.quiet}>menu</button>
            {leave}
          </div>
        )}
    </dialog>
  )
}
