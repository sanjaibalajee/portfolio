'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ChevronLeft, ChevronRight, Shuffle } from 'lucide-react'
import type { Audience, Book, Leaf, Reported } from '@/lib/ssn-live/confession-book'
import { BRANCHES, FIRSTS, SECONDS, SIGNERS } from '@/lib/ssn-live/confession-words'
import { joined, LONGEST_SLIP, signed, type Reaction, type Who, type Why } from '@/lib/ssn-live/confessions'
import type { SheetProps } from './panels'
import { button, focus } from './ui'

const REACTIONS: readonly { id: Reaction; word: string }[] = [{ id: 'same', word: 'same' }, { id: 'knew', word: 'i knew it' }]

const minutes = (wait = 60_000) => {
  const count = Math.ceil(wait / 60_000)
  return count === 1 ? 'a minute' : count < 60 ? `${count} minutes` : count < 90 ? 'an hour' : `${Math.round(count / 60)} hours`
}
const REFUSED: Record<Why | 'lost', (wait?: number) => string> = {
  closed: () => 'the box is shut just now. you can still read',
  'ready-made only': () => 'only ready-made ones go up just now. close this and open it again',
  short: () => 'that is not much of a confession. a few more words',
  long: () => `keep it under ${LONGEST_SLIP} letters. it is a slip, not an assignment`,
  rude: () => 'not in those words. somebody\'s class adviser reads this',
  contact: () => 'no links, handles, phone or roll numbers. yours or anybody\'s',
  letters: () => 'english, tamil or hindi letters only. nothing here can check the rest',
  care: () => 'this one stays with you, and nobody else has seen it. if things are heavy, please talk to someone. tele-manas is free, at any hour, and in tamil too.',
  'up already': () => 'that one is up already. somebody got there first',
  'taken down': () => 'that one came down after reports, so it can\'t go back up',
  soon: wait => `one at a time from each connection. the pen is free again within ${minutes(wait)}`,
  enough: wait => `that is enough confessing from this connection for now. try in ${minutes(wait)}`,
  full: wait => `the board is full, and has changed enough for one day. try in ${minutes(wait)}`,
  lost: () => 'it didn\'t reach the board. blame the signal, and try again',
}

/** What is said after a report. One that never arrived must not sound like one that did. */
const REPORTED: Record<Reported, string> = {
  sent: 'reported, and off your board. enough reports take a slip down for everybody',
  lost: 'off your board, but the report didn\'t get through',
  enough: 'off your board, but not reported. this connection has sent all its reports for now',
  gone: 'that one had already come down',
  here: 'gone. nobody else had seen it',
}

const paper = 'relative rounded-sm bg-[#fdf8e8] px-5 pb-4 pt-7 text-neutral-900 shadow-[0_6px_18px_rgb(0_0_0/.35)] before:absolute before:left-1/2 before:top-2.5 before:size-3 before:-translate-x-1/2 before:rounded-full before:bg-[#c8322a] before:shadow-[0_1px_2px_rgb(0_0_0/.4)]'
const field = `min-h-11 w-full min-w-0 rounded-lg border border-white/30 bg-[#1b2228] px-3 text-base text-white ${focus}`

type SlipProps = { book: Book; leaf: Leaf; index: number; total: number; /** Just put up by this visitor. */ fresh: boolean; onTurn: (by: number) => void; onReport: () => void }

/** One slip, as it hangs: the words, who by, and what others made of it. */
function Slip({ book, leaf, index, total, fresh, onTurn, onReport }: SlipProps) {
  return (
    <>
      <div aria-live="polite" aria-atomic="true">
        <blockquote key={leaf.id} className={`${paper} grid min-h-44 content-between gap-4 [@media(max-height:480px)]:min-h-28 ${fresh ? 'motion-safe:animate-[ssn-pin_.5s_cubic-bezier(.3,1.3,.5,1)]' : 'motion-safe:animate-[ssn-turn_.18s_ease-out]'}`}>
          <p className="text-lg leading-snug [overflow-wrap:anywhere]">{leaf.text}</p>
          <footer className="text-right text-sm text-neutral-600">{leaf.by}{leaf.alone && <span className="block text-xs">only on this page. nobody else can see it</span>}</footer>
        </blockquote>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {REACTIONS.map(({ id, word }) => (
          <button key={id} type="button" aria-pressed={leaf.pressed[id]} aria-label={`${word}, ${leaf[id]}`} onClick={() => book.react(leaf.id, id)}
            className={`flex min-h-11 touch-manipulation items-center gap-2 rounded-lg border px-3 transition-colors ${leaf.pressed[id] ? 'border-[#ffcf4a] text-[#ffcf4a]' : 'border-white/30 hover:bg-white/10'} ${focus}`}>
            {word}{leaf[id] > 0 && <span className="tabular-nums opacity-80">{leaf[id]}</span>}
          </button>
        ))}
        <button type="button" onClick={onReport} className={`ml-auto min-h-11 touch-manipulation rounded-md px-2 text-xs text-white/70 underline underline-offset-2 hover:text-white ${focus}`}>report</button>
      </div>
      {total > 1 && (
        <div className="mt-2 flex items-center gap-2">
          <button type="button" data-turn onClick={() => onTurn(-1)} aria-label="the one before" className={`${button.quiet} grid w-14 place-items-center px-0`}><ChevronLeft size={20} aria-hidden="true" /></button>
          <p className="flex-1 text-center text-xs tabular-nums text-white/70">{index + 1} of {total}</p>
          <button type="button" data-turn onClick={() => onTurn(1)} aria-label="the next one" className={`${button.quiet} grid w-14 place-items-center px-0`}><ChevronRight size={20} aria-hidden="true" /></button>
        </div>
      )}
    </>
  )
}

function Pick({ label, quiet, options, value, onChange }: { label: string; /** What it picks shows above it, so the label is only read out. */ quiet?: boolean; options: readonly string[]; value: number; onChange: (value: number) => void }) {
  return (
    <label className="block min-w-0 flex-1">
      <span className={quiet ? 'sr-only' : 'mb-1 block text-xs text-white/70'}>{label}</span>
      <select value={value} onChange={event => onChange(Number(event.target.value))} className={field}>
        {options.map((option, i) => <option key={option} value={i}>{option || 'no department'}</option>)}
      </select>
    </label>
  )
}

/** Any of them, but not the same as last time. */
const deal = (list: readonly string[], not = -1) => {
  const at = Math.floor(Math.random() * (list.length - 1))
  return at >= not && not >= 0 ? at + 1 : at
}

/** Writing one: free text where the board allows it, with a ready-made one for whoever is stuck, and two ready-made halves where it doesn't. */
function Write({ book, among, onDone, onBack }: { book: Book; /** On a campus for friends only. */ among: boolean; onDone: (id: string, audience: Audience) => void; onBack: () => void }) {
  const [text, setText] = useState('')
  const [halves, setHalves] = useState(() => [deal(FIRSTS), deal(SECONDS)] as const)
  const [who, setWho] = useState<Who>([0, 0])
  const [state, setState] = useState<{ sending: boolean; trouble: string; care?: boolean }>({ sending: false, trouble: '' })
  const form = useRef<HTMLFormElement>(null)
  // As they were on opening it. A connection that drops mustn't take half a confession with it, and one that comes back mustn't publish what was written for nobody.
  const [audience] = useState<Audience>(() => (book.state === 'on' ? 'everybody' : 'me'))
  const [free] = useState(() => book.mode === 'on' && book.state === 'on')
  const lent = joined(...halves)
  useEffect(() => form.current?.querySelector<HTMLElement>('textarea, select')?.focus({ preventScroll: true }), [])

  const send = async (event: React.FormEvent) => {
    event.preventDefault()
    if (state.sending) return
    setState({ sending: true, trouble: '' })
    const sent = await book.confess(free ? { who, text } : { who, first: halves[0], second: halves[1] }, audience)
    if ('id' in sent) return onDone(sent.id, audience)
    setState({ sending: false, trouble: REFUSED[sent.why](sent.wait), care: sent.why === 'care' })
  }
  // What was refused is being put right, so the refusal has done its job.
  const change = (put: () => void) => {
    put()
    if (state.trouble) setState({ sending: false, trouble: '' })
  }
  const another = () => {
    const next = [deal(FIRSTS, halves[0]), deal(SECONDS, halves[1])] as const
    change(() => {
      setHalves(next)
      if (free) setText(joined(...next) ?? '')
    })
  }
  const left = LONGEST_SLIP - Array.from(text).length
  return (
    <form ref={form} onSubmit={send} className="grid gap-3">
      {free ? (
        <div>
          <label htmlFor="ssn-confess-text" className="mb-1 block text-xs text-white/70">your confession</label>
          <textarea id="ssn-confess-text" value={text} onChange={event => change(() => setText(event.target.value.replace(/\n/g, ' ')))} rows={3} maxLength={LONGEST_SLIP} placeholder="i still have the lab manual" autoComplete="off" aria-describedby="ssn-confess-names ssn-confess-rules ssn-confess-left"
            className={`${field} block resize-none py-2.5 leading-snug placeholder:text-white/45`} />
          <p id="ssn-confess-names" className="mt-1.5 text-xs leading-snug text-white/80">leave names out. the filter can&apos;t tell one from any other word, so that part is on you.</p>
          <div className="mt-1 flex min-h-11 items-center gap-2">
            {/* Never over something they have typed themselves. */}
            {(!text.trim() || text === lent) && <button type="button" onClick={another} className={`-ml-1 flex min-h-11 touch-manipulation items-center gap-2 rounded-md px-1 text-left text-xs underline underline-offset-2 ${focus}`}><Shuffle size={14} aria-hidden="true" className="shrink-0" />{text ? 'or this one' : 'stuck? take one of these'}</button>}
            <span id="ssn-confess-left" className={`ml-auto shrink-0 text-right text-xs tabular-nums ${left < 15 ? 'text-[#ffcf4a]' : 'text-white/60'}`}>{left} left</span>
          </div>
          <p aria-live="polite" className="sr-only">{text && text === lent ? text : ''}</p>
        </div>
      ) : (
        <>
          <p aria-live="polite" className={`${paper} text-lg leading-snug`}>{lent}</p>
          <div className="flex gap-2">
            <div className="grid min-w-0 flex-1 gap-2">
              <Pick quiet label="how it starts" options={FIRSTS} value={halves[0]} onChange={first => change(() => setHalves([first, halves[1]]))} />
              <Pick quiet label="how it ends" options={SECONDS} value={halves[1]} onChange={second => change(() => setHalves([halves[0], second]))} />
            </div>
            <button type="button" onClick={another} className={`${button.quiet} grid place-content-center justify-items-center gap-1`}><Shuffle size={18} aria-hidden="true" />another</button>
          </div>
        </>
      )}
      <fieldset className="min-w-0">
        <legend className="sr-only">sign it as</legend>
        <div className="flex gap-2">
          <Pick label="sign it as" options={SIGNERS} value={who[0]} onChange={signer => setWho([signer, who[1]])} />
          <Pick label="department" options={BRANCHES} value={who[1]} onChange={branch => setWho([who[0], branch])} />
        </div>
      </fieldset>
      {/* It isn't going anywhere, so who could read it is beside the point. */}
      {!state.care && (
        <p id="ssn-confess-rules" className="leading-snug text-white/80">
          nobody sees your name. it will say {signed(who)}. {audience === 'me' ? 'you are not connected, so it stays on this page and only you will see it.' : `anybody who visits this site can read it, for up to 30 days.${among ? ' there is one board for every campus, so that is strangers too, not just your friends.' : ''}`}
        </p>
      )}
      <p role="alert" className={`empty:hidden ${state.care ? 'leading-snug' : 'text-[#ffb0a5]'}`}>{state.trouble}</p>
      {state.care && <a ref={link => link?.scrollIntoView({ block: 'nearest' })} href="tel:14416" className={`${button.quiet} grid place-items-center`}>call 14416</a>}
      <div className="flex gap-2">
        <button type="button" onClick={onBack} className={button.quiet}>back</button>
        <button type="submit" disabled={state.sending || (free && !text.trim())} className={`${button.main} flex-1`}>{state.sending ? 'pinning it up' : 'pin it up'}</button>
      </div>
    </form>
  )
}

/** Said whenever the board can't be asked, with a way to ask again. */
function Alone({ book, children }: { book: Book; children: React.ReactNode }) {
  return (
    <div className="mt-2 flex items-center gap-3 text-xs leading-snug text-white/80">
      <p className="flex-1">{children}</p>
      {book.connects && <button type="button" onClick={() => void book.refresh(0)} className={`min-h-11 shrink-0 touch-manipulation rounded-md px-2 underline underline-offset-2 ${focus}`}>try again</button>}
    </div>
  )
}

/** Where the slip would be, when there is none: nobody has yet, or nobody can say. */
function Bare({ book }: { book: Book }) {
  const line = book.state === 'asking' ? 'having a look at the board'
    : book.state === 'alone' ? 'not connected, so there is no telling what is up'
      : book.hides ? 'nothing left up that you haven\'t taken off your board'
        : book.mode === 'off' ? 'nothing up, and the box is shut just now'
          : 'nobody has confessed yet. everybody is waiting for somebody else to go first'
  return (
    <>
      <p role="status" className="grid min-h-32 place-items-center rounded-sm border border-dashed border-white/30 px-6 py-5 text-center text-base leading-snug text-white/85 [@media(max-height:480px)]:min-h-20">{line}</p>
      {book.state === 'alone' && <Alone book={book}>{book.connects ? 'you can still write one, but only you will see it' : 'whatever you write stays on this page'}</Alone>}
    </>
  )
}

/** The confession board, close up: slips to page through, and one of your own to add. */
export default function Confessions({ world, social }: SheetProps) {
  const { book } = world.confess
  // A new list every time anything about the book changes, its connection included.
  const leaves = useSyncExternalStore(book.onChange, () => book.leaves, () => book.leaves)
  const [at, setAt] = useState<string | null>(null)
  const [writing, setWriting] = useState(false)
  const [pinned, setPinned] = useState<string | null>(null)
  const [told, setTold] = useState('')
  /** A report that didn't get through, to send again. */
  const [unsent, setUnsent] = useState<string | null>(null)
  const among = social?.party().private ?? false
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => void book.refresh(5000), [book])
  // The form takes the focus with it when it goes, so the slips pick it up once they are there.
  const wrote = useRef(false)
  useEffect(() => {
    if (!writing && wrote.current) top.current?.focus({ preventScroll: true })
    wrote.current = writing
  }, [writing])

  const index = Math.max(0, leaves.findIndex(({ id }) => id === at))
  const leaf = leaves.at(index)
  const turn = useCallback((by: number) => {
    setPinned(null)
    // A report that never arrived stays there to be sent again.
    if (!unsent) setTold('')
    setAt(book.leaves.at((index + by + book.leaves.length) % book.leaves.length)?.id ?? null)
  }, [book, index, unsent])
  const onKeyDown = (event: React.KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (writing || !by || event.metaKey || event.ctrlKey || event.altKey) return
    event.preventDefault()
    turn(by)
  }
  /** The last report asked for, as an answer to one before it has nothing more to say. */
  const latest = useRef('')
  const report = async (id: string) => {
    latest.current = id
    setUnsent(null)
    setTold('off your board. sending the report')
    const became = await book.report(id)
    if (latest.current !== id) return
    setTold(REPORTED[became])
    if (became === 'lost') setUnsent(id)
  }
  const reportThis = () => {
    if (!leaf) return
    const next = leaves.at(index + 1 < leaves.length ? index + 1 : index - 1)
    void report(leaf.id)
    setAt(next?.id ?? null)
    setPinned(null)
    top.current?.focus({ preventScroll: true })
  }
  const done = (id: string, audience: Audience) => {
    latest.current = ''
    setWriting(false)
    setAt(id)
    setPinned(id)
    setUnsent(null)
    setTold(audience === 'me' ? 'pinned, on this page only' : 'pinned. it will not be read out in class')
    world.stage.bus.emit('sound', { kind: 'paper', at: world.stage.player.position })
  }

  if (writing) return <Write book={book} among={among} onDone={done} onBack={() => setWriting(false)} />
  return (
    <div ref={top} tabIndex={-1} role="group" aria-label="confessions. left and right turn them" onKeyDown={onKeyDown} className="outline-none">
      {leaf
        ? <Slip book={book} leaf={leaf} index={index} total={leaves.length} fresh={leaf.id === pinned} onTurn={turn} onReport={reportThis} />
        : <Bare book={book} />}
      {leaf && book.state === 'alone' && <Alone book={book}>{book.connects ? 'not connected just now, so this may be old. only you can see what you pin' : 'not connected. only you can see what you pin'}</Alone>}
      <div className="mt-2 flex items-center gap-3 text-xs leading-snug text-white/75">
        <p role="status" className="min-h-5 flex-1">{told}</p>
        {unsent && <button type="button" onClick={() => void report(unsent)} className={`min-h-11 shrink-0 touch-manipulation rounded-md px-2 underline underline-offset-2 ${focus}`}>send it again</button>}
      </div>
      {among && book.connects && <p className="mt-1 text-xs leading-snug text-white/75">there is one board for every campus, yours included. everybody who visits can read it, not just your friends.</p>}
      {book.mode === 'off' && book.state === 'on'
        ? leaf && <p className="mt-2 text-center text-white/75">the box is shut just now. reading is free.</p>
        // Who will read it isn't known until the board has answered, so nothing is written before that.
        : <button type="button" disabled={book.state === 'asking'} onClick={() => setWriting(true)} className={`${button.main} mt-2 w-full`}>{book.state === 'asking' ? 'one moment' : leaf || book.hides || book.state !== 'on' ? 'confess' : 'write the first one'}</button>}
      <style>{'@keyframes ssn-turn{from{opacity:0;transform:translateX(10px)}}@keyframes ssn-pin{from{opacity:0;transform:translateY(-26px) rotate(-5deg) scale(1.08)}}'}</style>
    </div>
  )
}
