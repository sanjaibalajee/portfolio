'use client'

import { lazy, Suspense, useEffect, useState } from 'react'
import { Bike, ClipboardCheck, IceCreamCone, Lock, Motorbike, Music, Trash2, type LucideIcon } from 'lucide-react'
import { wantsCalendar } from '@/lib/ssn-world/festival-tell'
import type { Invite } from '@/lib/ssn-world/games'
import type { GameId } from '@/lib/ssn-world/games-round'
import { RULES } from '@/lib/ssn-world/games-rules'
import { gamesOf } from './games-badge'
import { tabs } from './looks'
import type { SheetProps } from './panels'
import { button } from './ui'

const Calendar = lazy(() => import('./games-calendar'))

const LIST: { game: GameId; icon: LucideIcon }[] = [
  { game: 'prix', icon: Motorbike }, { game: 'lock', icon: Lock }, { game: 'hide', icon: Trash2 }, { game: 'panic', icon: ClipboardCheck }, { game: 'race', icon: Bike }, { game: 'dance', icon: Music }, { game: 'monkey', icon: IceCreamCone },
]
const LOOK_EVERY = 500

type Seen = { offers: Invite[]; asked: Invite | null; playing: string | null; alone: boolean }

function Play({ world, close }: SheetProps) {
  const [seen, setSeen] = useState<Seen>({ offers: [], asked: null, playing: null, alone: true })
  const games = gamesOf(world)
  useEffect(() => {
    const look = () => {
      const now = gamesOf(world)
      if (!now) return
      const { round } = now.session
      const next: Seen = {
        offers: now.offers(), asked: now.invite?.round === null ? now.invite : null,
        playing: round && round.phase !== 'end' ? RULES[round.game].title : null,
        alone: ![...world.stage.remotes.keys()].some(id => id < 50_000),
      }
      setSeen(old => (JSON.stringify(old) === JSON.stringify(next) ? old : next))
    }
    look()
    const timer = window.setInterval(look, LOOK_EVERY)
    return () => window.clearInterval(timer)
  }, [world])

  if (!games) return <p className="py-8 text-center text-white/75">the games are still being set out. try again in a moment.</p>

  /** Walking has to be back on before a game will start. */
  const off = (go: () => void) => () => {
    close()
    go()
  }
  const { offers, asked, playing, alone } = seen
  return (
    <>
      {playing && (
        <div className="mb-4 flex items-center gap-3 rounded-lg border border-white/15 px-3 py-2">
          <p className="min-w-0 flex-1">you are playing {playing}.</p>
          <button type="button" onClick={off(() => games.leave())} className={`${button.quiet} shrink-0 px-3 text-xs`}>leave it</button>
        </div>
      )}
      {!playing && (asked || offers.length > 0) && (
        <section aria-label="games going on" className="mb-4 rounded-lg border border-[#ffcf4a]/60 px-3">
          {asked && (
            <div className="flex items-center gap-3 py-2.5">
              <p className="min-w-0 flex-1 leading-snug">{asked.from} would like a game<span className="block text-xs text-white/65">{asked.title}</span></p>
              <button type="button" onClick={off(() => games.answer(true))} className={`${button.main} shrink-0 px-4`}>play</button>
            </div>
          )}
          {offers.map(({ game, title, from, round, people, gathering, left }) => (
            <div key={`${game} ${round}`} className="flex items-center gap-3 border-t border-white/10 py-2.5 first:border-t-0">
              <p className="min-w-0 flex-1 leading-snug">{title}, with {from}<span className="block text-xs text-white/65 tabular-nums">{people} in · {left !== null ? `starts in ${left} s` : gathering ? 'starts when they say so' : 'just started, not too late'}</span></p>
              <button type="button" aria-label={`join ${title}`} onClick={off(() => {
                const open = games.session.open.find(each => each.id === round && each.game === game)
                if (open) games.join(open)
              })} className={`${button.main} shrink-0 px-4`}>join</button>
            </div>
          ))}
        </section>
      )}
      <p className="text-white/75">{alone ? 'a minute or two each. nobody about? the class rep and friends will play. they lose about half the time.' : 'a minute or two each. people nearby get asked along.'}</p>
      <ul className="mt-2">
        {LIST.map(({ game, icon: Icon }) => {
          const { title, blurb, where } = RULES[game]
          return (
            <li key={game} className="flex items-center gap-3 border-b border-white/10 py-2.5">
              <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 text-[#ffcf4a]"><Icon size={17} strokeWidth={1.75} /></span>
              <p className="min-w-0 flex-1 leading-snug"><span className="font-semibold">{title}</span><span className="block text-xs text-white/75">{blurb}</span><span className="block text-xs text-white/70">{where}</span></p>
              <button type="button" disabled={!!playing} aria-label={`play ${title}`} onClick={off(() => games.begin(game))} className={`${button.quiet} shrink-0 px-3 text-xs`}>play</button>
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-xs leading-relaxed text-white/65">there are chalk circles about the campus too. standing in one starts that game.</p>
    </>
  )
}

const TABS = { play: 'games', calendar: 'what\'s on' } as const
type Tab = keyof typeof TABS
const NAMES = Object.keys(TABS) as Tab[]

/** Seven games to start or join, and the college calendar beside them. */
export default function Games(props: SheetProps) {
  const [tab, setTab] = useState<Tab>(() => (wantsCalendar() ? 'calendar' : 'play'))
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const next = NAMES[(NAMES.indexOf(tab) + 1) % NAMES.length]
    setTab(next)
    document.getElementById(`ssn-games-${next}`)?.focus()
  }
  return (
    <>
      <div role="tablist" aria-label="games" onKeyDown={onKeyDown} className={`mb-4 ${tabs.list}`}>
        {NAMES.map(name => (
          <button key={name} id={`ssn-games-${name}`} type="button" role="tab" aria-selected={tab === name} aria-controls="ssn-games-tabpanel" tabIndex={tab === name ? 0 : -1} onClick={() => setTab(name)}
            className={`flex-1 ${tabs.tab}`}>
            {TABS[name]}
          </button>
        ))}
      </div>
      <div id="ssn-games-tabpanel" role="tabpanel" aria-labelledby={`ssn-games-${tab}`}>
        {tab === 'play' ? <Play {...props} /> : <Suspense fallback={<p role="status" className="py-8 text-center text-white/75">one moment</p>}><Calendar {...props} /></Suspense>}
      </div>
    </>
  )
}
