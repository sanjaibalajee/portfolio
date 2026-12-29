'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { CHAT_PHRASES } from '@/lib/ssn-live/protocol'
import type { Line, Person, Social } from '@/lib/ssn-live/social'
import type { Company, Neighbour } from '@/lib/ssn-world/company'
import { recall, remember } from '@/lib/ssn-world/memory'
import { fades, tabs as tabLooks, watchFade } from './looks'
import type { SheetProps } from './panels'
import { copy } from './safety'
import { Face } from './social-face'
import { asked, circleOf, coveredBy, replyFor, since } from './social-read'
import { button, focus } from './ui'
import { VoicePanel } from './voice-panel'

type Tab = 'here' | 'chat' | 'voice' | 'friends'
const TABS: Record<Tab, string> = { here: 'here', chat: 'chat', voice: 'voice', friends: 'friends' }
const WARNING = 'strangers can read this. no numbers, no addresses, and nobody else\'s name.'
const small = `min-h-11 min-w-11 touch-manipulation rounded-md border border-white/20 px-3 transition-colors hover:bg-white/10 disabled:opacity-45 ${focus}`

/** Draws again when anyone comes, goes, or says something, and once a second for the distances. */
function useCompany(company: Company | null) {
  const beat = useRef(0)
  const watch = useCallback((tell: () => void) => {
    const next = () => {
      beat.current++
      tell()
    }
    const timer = window.setInterval(next, 1000)
    const stops = company ? [company.social.onPeople(next), company.social.onLine(next)] : []
    return () => {
      window.clearInterval(timer)
      for (const stop of stops) stop()
    }
  }, [company])
  useSyncExternalStore(watch, () => beat.current, () => 0)
}

/** Keeps the panel above a phone's keyboard, or the box you type in would be under it. */
function useKeyboard(inside: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const view = window.visualViewport
    const dialog = inside.current?.closest('dialog')
    if (!view || !dialog) return
    const fit = () => {
      const covered = coveredBy(window.innerHeight, view)
      dialog.style.marginBottom = covered ? `${covered}px` : ''
      dialog.style.maxHeight = dialog.style.height = covered ? `${Math.max(180, Math.round(view.height) - 12)}px` : ''
    }
    fit()
    view.addEventListener('resize', fit)
    view.addEventListener('scroll', fit)
    return () => {
      view.removeEventListener('resize', fit)
      view.removeEventListener('scroll', fit)
      dialog.style.marginBottom = dialog.style.maxHeight = dialog.style.height = ''
    }
  }, [inside])
}

function Row({ person, company, close }: { person: Neighbour; company: Company; close: () => void }) {
  const [more, setMore] = useState(false)
  const { id, ref, name, typed, avatar, words, far, muted, followed, visit, said, closed } = person
  const go = () => {
    close()
    company.goTo(id)
  }
  return (
    <li className="border-b border-white/10 py-2.5">
      <div className="flex items-center gap-3">
        <Face avatar={avatar} dim={muted} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{name}</span>
          <span className="flex text-xs text-white/70"><span className="truncate">{words}</span><span className="shrink-0 whitespace-pre">{far && ` · ${far}`}{closed && !muted && ' · no visits'}</span></span>
        </span>
        {!muted && <button type="button" onClick={go} disabled={!!visit} aria-label={`go to ${name}`} title={visit || undefined} className={`${small} font-semibold`}>go</button>}
        {!muted && (
          <button type="button" onClick={() => setMore(!more)} aria-expanded={more} aria-label={`more about ${name}`} className={`${small} min-w-11 px-0`}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="mx-auto"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
          </button>
        )}
      </div>
      {more && !muted && (
        <div className="mt-2 flex flex-wrap gap-1.5 sm:pl-[52px]">
          <button type="button" className={small} onClick={() => {
            company.follow(id)
            close()
          }}>{followed ? 'stop walking with' : 'walk with'}</button>
          <button type="button" className={small} onClick={() => {
            close()
            company.wave(id)
          }}>wave</button>
          <button type="button" className={small} onClick={() => company.mute({ ref, name })}>mute</button>
          {said && <button type="button" className={small} onClick={() => company.report(said)}>report</button>}
          {typed && <button type="button" className={small} onClick={() => company.reportName({ ref, name })}>report the name</button>}
        </div>
      )}
    </li>
  )
}

/** Reports that never went out. The person is muted by now, and so is gone from where the button was. */
function Unsent({ company }: { company: Company }) {
  return (
    <ul aria-label="reports that did not go out" className="mb-3 shrink-0 empty:hidden">
      {company.unsent.map(({ ref, name }) => (
        <li key={ref} className="flex items-center gap-2 text-xs leading-snug text-white/75">
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{name} is muted, but the report didn&apos;t go out</span>
          <button type="button" className={`${small} shrink-0`} onClick={() => company.reportAgain(ref)} aria-label={`send the report about ${name} again`}>send it again</button>
        </li>
      ))}
    </ul>
  )
}

/** Which one you are, for when a friend asks. */
function Me({ me, onChange }: { me: Person; onChange: () => void }) {
  return (
    <div role="group" aria-label="you" className="-mt-1 flex items-center gap-3 border-b border-white/10 py-2.5">
      <Face avatar={me.avatar} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap font-semibold"><span className="mr-[1ch] min-w-0 wrap-break-word">{me.name}</span><span className="shrink-0 whitespace-pre text-[#ffcf4a]">· you</span></span>
        <span className="block text-xs text-white/70">the name over your head</span>
      </span>
      <button type="button" onClick={onChange} aria-label="change your name" className={small}>change</button>
    </div>
  )
}

function Here({ company, close, onTab, onName }: { company: Company; close: () => void; onTab: (tab: Tab) => void; onName: () => void }) {
  const people = company.neighbours()
  const { social } = company
  const me = social.people().find(person => person.me)
  return (
    <>
      {me && <Me me={me} onChange={onName} />}
      {people.length > 0 ? (
        <ul aria-label="people on this campus">{people.map(person => <Row key={person.ref} person={person} company={company} close={close} />)}</ul>
      ) : (
        <div className="mt-3 rounded-lg bg-white/5 p-4">
          <p className="font-semibold">{social.together ? 'nobody else is here just now' : 'just you today'}</p>
          <p className="mt-1 text-white/75">the common room is never empty, though. there are people who live in it, a chess board, and one of them plays badly.</p>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={people.length ? button.quiet : button.main} onClick={() => {
          close()
          company.toRoom()
        }}>go to the common room</button>
        <button type="button" className={button.quiet} onClick={() => onTab('friends')}>bring a friend</button>
      </div>
      <label className="mt-5 flex min-h-11 cursor-pointer items-center gap-3">
        <input type="checkbox" checked={company.closed} onChange={event => company.setClosed(event.target.checked)} className={`size-5 shrink-0 accent-[#ffcf4a] ${focus}`} />
        <span>don&apos;t let people come to me</span>
      </label>
      {company.muted.length > 0 && <p className="mt-1 text-xs text-white/70">muted until you leave: {company.muted.join(', ')}</p>}
    </>
  )
}

function Said({ line, company }: { line: Line; company: Company }) {
  const [open, setOpen] = useState(false)
  const { name, text, reach, at, mine, ref } = line
  const about = (
    <span className="flex gap-2 text-xs text-white/65"><span className="truncate">{mine ? 'you' : name}</span><span className="shrink-0">{reach === 'all' ? 'to everyone' : 'nearby'} · {since(at, company.social.now())}</span></span>
  )
  const words = <span className="block [overflow-wrap:anywhere]">{text}</span>
  if (mine) return <li className="rounded-lg bg-white/10 px-3 py-2">{about}{words}</li>
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`block w-full rounded-lg px-3 py-2 text-left hover:bg-white/5 ${focus}`}>{about}{words}</button>
      {open && (
        <div className="flex flex-wrap gap-1.5 px-3 pb-2">
          <button type="button" className={small} onClick={() => company.mute({ ref, name })}>mute {name}</button>
          <button type="button" className={small} onClick={() => company.report(line)}>report this</button>
        </div>
      )}
    </li>
  )
}

function Chat({ company, inRoom }: { company: Company; inRoom: boolean }) {
  const { social } = company
  const [reach, setReach] = useState<Line['reach']>('near')
  const [words, setWords] = useState('')
  const [reply, setReply] = useState('')
  // Told once, the first time; it stays up until you have said something.
  const [notice, setNotice] = useState(() => !recall('chat-told', false, (value): value is boolean => typeof value === 'boolean'))
  const end = useRef<HTMLLIElement>(null)
  const lines = social.lines()
  const last = lines[lines.length - 1]?.id

  useEffect(() => remember('chat-told', true), [])
  useEffect(() => {
    company.seen()
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [company, last])

  const say = (text: string) => {
    if (!text.trim()) return false
    const sent = company.say(text, reach)
    setReply(replyFor(sent, social, inRoom))
    const out = sent === 'sent' || sent === 'alone'
    if (out) setNotice(false)
    return out
  }

  if (social.chat === 'off') return <p className="text-white/80">chat is off for now. waving works, and so does standing next to someone.</p>
  return (
    // On a phone held sideways there is no height for all of this in one column: what was said goes on the left, what to say on the right.
    // Where even the shortest list leaves no room for the rest, which is with large text on, all of it scrolls. The margins leave room for the focus rings.
    <div data-wide className={`-m-1 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-1 [@media(max-height:640px)]:gap-2 [@media(max-height:480px)]:grid [@media(max-height:480px)]:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] [@media(max-height:480px)]:gap-3 ${notice ? '[@media(max-height:480px)]:grid-rows-[auto_minmax(0,1fr)]' : ''}`}>
      {notice && (
        <div className="flex shrink-0 items-center rounded-lg bg-[#ffcf4a]/15 pl-3 text-xs leading-snug text-white">
          <p className="min-w-0 flex-1 py-1.5">{WARNING}</p>
          <button type="button" onClick={() => setNotice(false)} aria-label="put the warning away" className={`grid size-11 shrink-0 touch-manipulation place-items-center rounded-md text-white/80 hover:text-white ${focus}`}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
      )}
      <div className="flex min-h-14 flex-1 flex-col gap-2 sm:[@media(min-height:641px)]:min-h-[clamp(56px,168px-3.5rem,112px)] [@media(max-height:480px)]:col-start-1 [@media(max-height:480px)]:min-h-0">
        <ul aria-label="what people have said" aria-live="polite" className="-mx-1 min-h-14 flex-1 overflow-y-auto overscroll-contain sm:[@media(min-height:641px)]:min-h-[clamp(56px,168px-3.5rem,112px)]">
          {lines.length ? lines.slice(-60).map(line => <Said key={`${line.ref} ${line.id}`} line={line} company={company} />)
            : <li className="px-1 py-2 text-white/75">{social.together ? 'quiet so far. somebody has to say it first.' : 'nobody to talk to online, but the regulars in the common room do answer.'}</li>}
          <li ref={end} aria-hidden="true" />
        </ul>
      </div>
      <div className="contents [@media(max-height:480px)]:col-start-2 [@media(max-height:480px)]:row-span-full [@media(max-height:480px)]:row-start-1 [@media(max-height:480px)]:flex [@media(max-height:480px)]:min-h-0 [@media(max-height:480px)]:flex-col [@media(max-height:480px)]:gap-2 [@media(max-height:480px)]:overflow-y-auto">
        <div className="flex shrink-0 items-center gap-1 rounded-lg bg-white/5 p-1 [@media(max-height:480px)]:p-0" role="radiogroup" aria-label="who hears it">
          {(['near', 'all'] as const).map(option => (
            <label key={option} className="flex min-h-11 flex-1 cursor-pointer touch-manipulation items-center justify-center rounded-md has-checked:bg-white/15 has-checked:font-semibold has-focus-visible:outline-2 has-focus-visible:outline-[#ffcf4a]">
              <input type="radio" name="reach" checked={reach === option} onChange={() => setReach(option)} className="sr-only" />{option === 'near' ? 'people near me' : 'everyone here'}
            </label>
          ))}
        </div>
        <div ref={watchFade} className={`flex min-h-11 gap-1.5 ${fades} ${social.chat === 'on' ? 'overflow-x-auto *:shrink-0 [scrollbar-width:none] sm:[@media(max-height:480px)]:max-h-25 sm:[@media(max-height:480px)]:flex-wrap sm:[@media(max-height:480px)]:overflow-y-auto sm:[@media(min-height:641px)]:max-h-36 sm:[@media(min-height:641px)]:flex-wrap sm:[@media(min-height:641px)]:overflow-y-auto' : 'max-h-[6.6rem] flex-wrap overflow-y-auto [@media(max-height:480px)]:max-h-36 sm:[@media(min-height:641px)]:max-h-60'}`} aria-label="say it in one tap" role="group">
          {CHAT_PHRASES.map(phrase => <button key={phrase} type="button" className={small} onClick={() => say(phrase)}>{phrase}</button>)}
        </div>
        {social.chat === 'on' && (
          <form className="flex shrink-0 gap-2 [@media(max-height:480px)]:sticky [@media(max-height:480px)]:bottom-0 [@media(max-height:480px)]:bg-[#0f1418]" onSubmit={event => {
            event.preventDefault()
            if (say(words)) setWords('')
          }}>
            <input value={words} onChange={event => setWords(event.target.value)} maxLength={140} enterKeyHint="send" autoComplete="off" aria-label="say something" placeholder="say something"
              className={`min-h-11 min-w-0 flex-1 rounded-lg border border-white/25 bg-black/30 px-3 text-base placeholder:text-white/65 sm:text-sm ${focus}`} />
            <button type="submit" disabled={!words.trim()} className={button.main}>say</button>
          </form>
        )}
        <p role="status" className="text-xs text-white/75 empty:hidden">{reply}</p>
      </div>
    </div>
  )
}

/** The address bar follows, so that a reload comes back to the same campus. */
const address = (code: string) => window.history.replaceState(window.history.state, '', code ? `/ssn?with=${code}` : '/ssn')

function Friends({ social, company }: { social: Social; company: Company | null }) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const box = useRef<HTMLInputElement>(null)
  const party = social.party()
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  const send = async (link: string) => {
    if (canShare) {
      try {
        await navigator.share({ title: 'walk with me', text: 'come and walk round campus with me', url: link })
        return setNote('sent. they land next to you.')
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }
    if (await copy(link)) return setNote('copied. paste it to your friends.')
    box.current?.select()
    setNote("couldn't copy it. it's selected, so you can.")
  }
  const start = async () => {
    setBusy(true)
    setNote('')
    const link = await social.startParty().catch(() => '')
    setBusy(false)
    if (!link) return setNote("can't reach the campus server just now. try again in a minute.")
    address(social.party().code)
    await send(link)
  }

  if (!party.private) return (
    <div>
      <p>a campus of your own, for you and whoever has the link. no strangers, same dog.</p>
      <p className="mt-2 text-white/75">you move there as soon as you press this, and everyone here stays behind. the way back to a public campus is on this tab, any time.</p>
      <button type="button" disabled={busy} onClick={start} className={`mt-4 w-full ${button.main}`}>{busy ? 'opening the gate' : 'start one and get the link'}</button>
      <p role="status" className="mt-3 text-white/80 empty:hidden">{note}</p>
    </div>
  )
  const friends = company?.neighbours() ?? []
  return (
    <div>
      <p>this campus is yours. anyone with the link lands beside you.</p>
      <input ref={box} readOnly value={party.link} aria-label="link for friends" onFocus={event => event.currentTarget.select()} className={`mt-3 min-h-11 w-full rounded-lg border border-white/25 bg-black/30 px-3 ${focus}`} />
      <button type="button" onClick={() => send(party.link)} className={`mt-2 w-full ${button.main}`}>{canShare ? 'share the link' : 'copy the link'}</button>
      <p role="status" className="mt-2 text-white/80 empty:hidden">{note}</p>
      <h3 className="mt-5 font-semibold">{friends.length ? `${friends.length} ${friends.length === 1 ? 'friend has' : 'friends have'} arrived` : 'nobody has arrived yet'}</h3>
      {friends.length ? (
        <ul className="mt-2 grid gap-2">
          {friends.map(({ id, name, avatar, words, far }) => <li key={id} className="flex items-center gap-3"><Face avatar={avatar} size={32} /><span className="min-w-0"><span className="block truncate">{name}</span><span className="block truncate text-xs text-white/70">{words}{far && ` · ${far}`}</span></span></li>)}
        </ul>
      ) : <p className="mt-1 text-white/75">give them a minute. it is always one minute.</p>}
      <button type="button" className={`mt-5 w-full ${button.quiet}`} onClick={() => {
        social.leaveParty()
        address('')
        setNote('')
      }}>go back to everyone</button>
    </div>
  )
}

export default function People({ world, social: live, close, open }: SheetProps) {
  const company = useMemo(() => circleOf(world), [world])
  const social = live ?? company?.social ?? null
  const [tab, setTab] = useState<Tab>(asked.voice ? 'voice' : company?.unread || asked.chat ? 'chat' : 'here')
  const inside = useRef<HTMLDivElement>(null)
  useEffect(() => {
    asked.voice = false
    if (!asked.chat) return
    asked.chat = false
    // Once the dialog is up, which gives the focus to its first button.
    const frame = requestAnimationFrame(() => inside.current?.querySelector<HTMLElement>('form input')?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(frame)
  }, [])
  useCompany(company)
  useKeyboard(inside)

  if (!social || !company) return <p className="text-white/80">the people are out of reach just now. the campus still works, and it is quieter.</p>
  const inRoom = social.people().some(person => person.me && person.where === 'common room')
  const tabs = Object.keys(TABS) as Tab[]
  return (
    <div ref={inside} className="flex min-h-0 flex-1 flex-col">
      <div role="tablist" aria-label="people" className={`mb-4 [@media(max-height:480px)]:mb-2 ${tabLooks.list}`} onKeyDown={event => {
        const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
        if (!step) return
        const next = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length]
        setTab(next)
        event.currentTarget.querySelector<HTMLElement>(`#people-${next}`)?.focus()
      }}>
        {tabs.map(id => (
          <button key={id} id={`people-${id}`} type="button" role="tab" aria-selected={tab === id} aria-controls="people-inside" tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}
            className={`relative flex-1 ${tabLooks.tab}`}>
            {TABS[id]}
            {id === 'chat' && tab !== 'chat' && company.unread > 0 && <span className="absolute right-3 top-2 size-2 rounded-full bg-[#ffcf4a]"><span className="sr-only">, new lines</span></span>}
          </button>
        ))}
      </div>
      <Unsent company={company} />
      <div id="people-inside" role="tabpanel" aria-labelledby={`people-${tab}`} className="flex min-h-0 flex-1 flex-col">
        {tab === 'here' && <Here company={company} close={close} onTab={setTab} onName={() => {
          asked.name = true
          open('avatar')
        }} />}
        {tab === 'chat' && <Chat company={company} inRoom={inRoom} />}
        {tab === 'voice' && <VoicePanel world={world} social={social} company={company} />}
        {tab === 'friends' && <div><Friends social={social} company={company} /></div>}
      </div>
    </div>
  )
}
