'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Dices, Undo2 } from 'lucide-react'
import { AVATAR_PARTS, type Avatar as Look, type AvatarPart } from '@/lib/ssn-live/avatar'
import { NAME_FIRST, NAME_SECOND, nameOf, shownName } from '@/lib/ssn-live/protocol'
import { dressingOf } from '@/lib/ssn-world/dressing'
import { paintNote, paintPoster } from '@/lib/ssn-world/dressing-posters'
import {
  cleanNote, dress, lookCode, lookOf, nameIndex, nameParts, NOTE_LENGTH, openWardrobe, PALETTE, POSTER_NAMES, readLook, READY_MADE, saveCalled, savedCalled, savedName, saveName, stepGrid,
  surprise, undo, WALL_SLOTS, wear, type Pin, type Swatch, type Wardrobe,
} from '@/lib/ssn-world/dressing-store'
import { Doll, type Crop } from './avatar-doll'
import { createPreview, type Preview } from './avatar-preview'
import { fades, watchFade } from './looks'
import { myAvatar, wearAvatar } from './me'
import { judge } from './name-rules'
import type { SheetProps } from './panels'
import { copy } from './safety'
import { asked as wanted, circleOf } from './social-read'
import { button, focus } from './ui'

const TABS = ['ready', 'hair', 'face', 'top', 'bottom', 'shoes', 'extras', 'body', 'costume', 'you', 'room'] as const
type Tab = (typeof TABS)[number]
const TAB_NAMES: Record<Tab, string> = { ready: 'ready', hair: 'hair', face: 'face', top: 'top', bottom: 'bottom', shoes: 'shoes', extras: 'extras', body: 'body', costume: 'costume', you: 'name', room: 'my room' }

/** A hostel cot under a poster, for the way to your room. */
function Cot({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" aria-hidden="true" className={className}>
      <path d="M13 5h10v9H13z" fill="#e8dcc0" />
      <path d="M15 11l3-3.5 2 2 1-1 1.5 2.5z" fill="#4f8a6b" />
      <path d="M3 13h2.5v18H3zM30.5 17H33v14h-2.5z" fill="#8b949b" />
      <path d="M4 25h28v2.5H4z" fill="#a9b2b8" />
      <path d="M5.5 20.5h25V25h-25z" fill="#3f7fc4" />
      <path d="M6.5 17.5h7.5a1 1 0 0 1 1 1v2H5.5v-2a1 1 0 0 1 1-1z" fill="#f2f2ee" />
      <path d="M19 20.5h3V25h-3zM25 20.5h3V25h-3z" fill="#ffcf4a" />
    </svg>
  )
}

/** What each tab's picture shows: your own character, changed just enough to say what the tab is for. */
const tabPicture = (tab: Tab, look: Look): { look: Look; crop: Crop } => {
  const dressed = { ...look, costume: 0 }
  if (tab === 'ready') return { look: lookOf(READY_MADE[0].look), crop: 'all' }
  if (tab === 'hair' || tab === 'face') return { look: { ...dressed, wear: 0 }, crop: 'head' }
  if (tab === 'top') return { look: dressed, crop: 'top' }
  if (tab === 'bottom') return { look: { ...dressed, top: dressed.top === 6 ? 0 : dressed.top }, crop: 'legs' }
  if (tab === 'shoes') return { look: dressed, crop: 'feet' }
  if (tab === 'extras') return { look: { ...dressed, wear: look.wear || 6 }, crop: 'head' }
  if (tab === 'costume') return { look: { ...look, costume: look.costume || 2 }, crop: 'all' }
  return { look: dressed, crop: tab === 'you' ? 'head' : 'all' }
}

const cell = `relative grid aspect-square touch-manipulation place-items-center overflow-hidden rounded-lg border bg-[#27323b] transition-colors hover:bg-[#33414c] ${focus}`
const chosen = 'border-[#ffcf4a] shadow-[inset_0_0_0_1px_#ffcf4a]'
const heading = 'mb-2 mt-4 text-xs text-white/65 first:mt-0'

type GridProps = { label: string; count: number; value: number; columns?: string; onPick: (index: number) => void; children: (index: number) => React.ReactNode; name: (index: number) => string }

/** A grid of pictures to choose one from. Tab reaches the chosen one; arrows, Home and End move the choice. */
function Grid({ label, count, value, columns = 'grid-cols-4', onPick, children, name }: GridProps) {
  const box = useRef<HTMLDivElement>(null)
  const onKeyDown = (event: React.KeyboardEvent) => {
    const buttons = [...(box.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
    const at = buttons.findIndex(each => each === document.activeElement)
    if (at < 0) return
    const across = buttons.filter(each => each.offsetTop === buttons[0].offsetTop).length
    const next = stepGrid(at, event.key, across, count)
    if (next === at && !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    if (next === at) return
    buttons[next]?.focus()
    onPick(next)
  }
  const active = value >= 0 && value < count ? value : 0
  return (
    <div ref={box} role="radiogroup" aria-label={label} onKeyDown={onKeyDown} className={`grid gap-2 ${columns}`}>
      {Array.from({ length: count }, (_, i) => (
        <button key={i} type="button" role="radio" aria-checked={i === value} aria-label={name(i)} title={name(i)} tabIndex={i === active ? 0 : -1} onClick={() => onPick(i)}
          className={`${cell} ${i === value ? chosen : 'border-white/10'}`}>
          {children(i)}
        </button>
      ))}
    </div>
  )
}

function Swatches({ part, label, value, onPick }: { part: Swatch; label: string; value: number; onPick: (index: number) => void }) {
  const names = AVATAR_PARTS[part]
  return (
    <>
      <h3 className={heading}>{label}</h3>
      <Grid label={label} count={names.length} value={value} columns="grid-cols-6 sm:grid-cols-8" onPick={onPick} name={i => names[i]}>
        {i => <span className="absolute inset-0" style={{ background: PALETTE[part][i] }} />}
      </Grid>
    </>
  )
}

function Parts({ part, label, look, crop, columns, onPick, change }: { part: AvatarPart; label: string; look: Look; crop: Crop; columns?: string; onPick: (index: number) => void; change?: (look: Look) => Look }) {
  const names = AVATAR_PARTS[part]
  return (
    <>
      <h3 className={heading}>{label}</h3>
      <Grid label={label} count={names.length} value={look[part]} columns={columns} onPick={onPick} name={i => names[i]}>
        {i => <Doll avatar={(change ?? (each => each))({ ...look, [part]: i })} crop={crop} className="size-full" />}
      </Grid>
    </>
  )
}

/** A poster or a note, drawn by the same code that paints it on the wall. */
function Paper({ pin, className }: { pin: Pin; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const context = canvas.current?.getContext('2d')
    if (!context) return
    context.clearRect(0, 0, 120, 160)
    if ('text' in pin) paintNote(context, pin.text, pin.slot, 0, 0, 120, 160)
    else paintPoster(context, pin.art, 0, 0, 120, 160)
  }, [pin])
  return <canvas ref={canvas} width={120} height={160} aria-hidden="true" className={className} />
}

function Room({ world, close }: Pick<SheetProps, 'world' | 'close'>) {
  const dressing = dressingOf(world.stage)
  const [pins, setPins] = useState<Pin[]>(dressing.room.pins)
  const [note, setNote] = useState('')
  const [full, setFull] = useState(false)
  const walking = world.stage.player.position.lengthSq() > 0
  const put = (what: { art: number } | { text: string }) => {
    setFull(!dressing.pin(what))
    setPins(dressing.room.pins)
  }
  return (
    <>
      {walking ? (
        <button type="button" className={`${button.main} w-full`} onClick={() => {
          if (dressing.inside) dressing.leave()
          else dressing.enter()
          close()
        }}>{dressing.inside ? 'leave the room' : 'go to my room'}</button>
      ) : <p className="text-white/75">you have a hostel room. once you are on campus, this is the way to it.</p>}
      <p className="mt-2 text-xs text-white/65">a cot, an almirah, a fan with opinions. only you ever see it.</p>

      <h3 className={heading}>on your wall, {pins.length} of {WALL_SLOTS}</h3>
      {pins.length ? (
        <ul className="grid grid-cols-3 gap-2">
          {pins.map(pin => (
            <li key={pin.slot}>
              <button type="button" aria-label={`take down ${'text' in pin ? `the note, ${pin.text}` : POSTER_NAMES[pin.art]}`} onClick={() => {
                dressing.unpin(pin.slot)
                setPins(dressing.room.pins)
                setFull(false)
              }} className={`group relative block w-full overflow-hidden rounded-md border border-white/10 ${focus}`}>
                <Paper pin={pin} className="block w-full" />
                <span className="absolute inset-x-0 bottom-0 bg-black/75 py-1 text-center text-xs">take down</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="text-white/75">bare. the warden approves.</p>}
      <p role="status" className="mt-2 min-h-5 text-xs text-[#ffb0a5]">{full && 'the wall is full, or that was nothing. take something down first.'}</p>

      <h3 className={heading}>posters</h3>
      <div className="grid grid-cols-4 gap-2">
        {POSTER_NAMES.map((name, art) => (
          <button key={name} type="button" aria-label={`put up ${name}`} title={name} disabled={pins.length >= WALL_SLOTS} onClick={() => put({ art })}
            className={`overflow-hidden rounded-md border border-white/10 disabled:opacity-40 ${focus}`}>
            <Paper pin={{ slot: 0, art }} className="block w-full" />
          </button>
        ))}
      </div>

      <h3 className={heading}>or a note to yourself</h3>
      <form className="flex gap-2" onSubmit={event => {
        event.preventDefault()
        if (!cleanNote(note)) return
        put({ text: note })
        setNote('')
      }}>
        <input value={note} onChange={event => setNote(event.target.value)} maxLength={NOTE_LENGTH} aria-label="note for the wall" placeholder="record due friday" enterKeyHint="done" autoComplete="off"
          className={`min-h-11 min-w-0 flex-1 rounded-lg border border-white/25 bg-black/30 px-3 text-base placeholder:text-white/65 sm:text-sm ${focus}`} />
        <button type="submit" disabled={!cleanNote(note) || pins.length >= WALL_SLOTS} className={button.quiet}>pin it</button>
      </form>
      <p className="mt-2 text-xs text-white/65">stays on this device. nobody else can read it.</p>
    </>
  )
}

function Name({ world }: Pick<SheetProps, 'world'>) {
  const [name, setName] = useState(() => savedName())
  const [text, setText] = useState(savedCalled)
  const [said, setSaid] = useState('')
  const { first, second } = nameParts(name)
  const social = circleOf(world)?.social
  // What the others see, which is up to the server: there may be another ravi here.
  const seen = useSyncExternalStore(
    useCallback(changed => social?.onPeople(changed) ?? (() => {}), [social]),
    () => social?.people().find(person => person.me)?.name ?? shownName(name, judge(savedCalled()).called),
  )
  const choose = (next: number) => {
    saveCalled('')
    setText('')
    setSaid('')
    saveName(next)
    setName(next)
  }
  const go = (event: React.FormEvent) => {
    event.preventDefault()
    const { called, says } = judge(text)
    setSaid(says)
    if (says) return
    saveCalled(called)
    setText(called)
  }
  const select = `min-h-11 min-w-0 flex-1 rounded-lg border border-white/25 bg-[#1b2329] px-2 text-base sm:text-sm ${focus}`
  return (
    <>
      <p aria-live="polite" className="truncate text-lg font-semibold text-[#ffcf4a]">{seen}</p>
      <p id="ssn-name-note" role="status" className={`mt-1 text-xs ${said ? 'text-[#ffb0a5]' : 'text-white/65'}`}>{said || 'everyone here sees it, crows too.'}</p>
      <form className="mt-2 flex gap-2" onSubmit={go}>
        <input value={text} onChange={event => setText(event.target.value)} maxLength={120} aria-label="your name" aria-describedby="ssn-name-note" placeholder="your name" enterKeyHint="done" autoComplete="off" autoCapitalize="words" autoCorrect="off" spellCheck={false}
          className={`min-h-11 min-w-0 flex-1 rounded-lg border border-white/25 bg-black/30 px-3 text-base placeholder:text-white/65 sm:text-sm ${focus}`} />
        <button type="submit" className={button.quiet}>use it</button>
      </form>
      <h3 className={heading}>or go by a made-up one</h3>
      <div className="flex gap-2">
        <select aria-label="first word" value={first} onChange={event => choose(nameIndex(Number(event.target.value), second))} className={select}>
          {NAME_FIRST.map((word, i) => <option key={word} value={i}>{word}</option>)}
        </select>
        <select aria-label="second word" value={second} onChange={event => choose(nameIndex(first, Number(event.target.value)))} className={select}>
          {NAME_SECOND.map((word, i) => <option key={word} value={i}>{word}</option>)}
        </select>
        <button type="button" aria-label="any name" title="any name" onClick={() => choose(nameIndex(Math.floor(Math.random() * NAME_FIRST.length), Math.floor(Math.random() * NAME_SECOND.length)))}
          className={`grid size-11 shrink-0 place-items-center rounded-lg border border-white/30 hover:bg-white/10 ${focus}`}><Dices size={18} aria-hidden="true" /></button>
      </div>
    </>
  )
}

function Code({ look, onWear }: { look: Look; onWear: (look: Look) => void }) {
  const [pasted, setPasted] = useState('')
  const [said, setSaid] = useState('')
  const code = lookCode(look)
  return (
    <>
      <h3 className={heading}>this look, as a code</h3>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 select-all rounded-lg bg-black/30 px-3 py-2.5 text-center font-mono text-sm tracking-wider">{code}</code>
        <button type="button" className={button.quiet} onClick={async () => setSaid((await copy(code)) ? 'copied. send it to someone with taste.' : 'couldn\'t copy. it is selectable, though.')}>copy</button>
      </div>
      <form className="mt-2 flex gap-2" onSubmit={event => {
        event.preventDefault()
        const read = readLook(pasted)
        setSaid(read ? 'wearing it. undo is right there.' : 'that isn\'t a look code. they are twelve letters and numbers.')
        if (!read) return
        onWear(read)
        setPasted('')
      }}>
        <input value={pasted} onChange={event => setPasted(event.target.value)} maxLength={300} aria-label="a friend's look code" placeholder="paste a friend's code" autoComplete="off" autoCapitalize="none" spellCheck={false}
          className={`min-h-11 min-w-0 flex-1 rounded-lg border border-white/25 bg-black/30 px-3 font-mono text-base placeholder:font-sans placeholder:text-white/65 sm:text-sm ${focus}`} />
        <button type="submit" disabled={!pasted.trim()} className={button.quiet}>wear it</button>
      </form>
      <p role="status" className="mt-2 min-h-5 text-xs text-white/75">{said}</p>
    </>
  )
}

const SHOWS = [['spin', 0.9], ['pose', 2.1], ['dance', 3.2], ['hop', 0.5], ['wave', 1.6]] as const

/** The outfit panel: a figure to turn about, pictures to choose from, and the way to your room. */
export default function Avatar({ world, close }: SheetProps) {
  const [wardrobe, setWardrobe] = useState<Wardrobe>(() => openWardrobe(myAvatar()))
  const [tab, setTab] = useState<Tab>(() => {
    if (wanted.name) {
      wanted.name = false
      return 'you'
    }
    const dressing = dressingOf(world.stage)
    const asked = dressing.wants
    dressing.wants = 'look'
    return asked === 'wall' ? 'room' : 'ready'
  })
  const [flat, setFlat] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const preview = useRef<Preview | null>(null)
  const show = useRef(0)
  const drag = useRef<{ x: number; moved: number } | null>(null)
  const look = wardrobe.avatar

  useLayoutEffect(() => {
    if (!canvas.current) return
    const made = createPreview(canvas.current, myAvatar(), world.tier === 'low', world.stage.still)
    preview.current = made
    setFlat(!made)
    return () => {
      made?.dispose()
      preview.current = null
    }
  }, [world])

  // Whoever came to change their name is put on it, and on a phone held sideways the tab may be off to one side.
  useEffect(() => {
    document.getElementById(`ssn-outfit-${tab}`)?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [tab])
  const [forName] = useState(tab === 'you')
  useEffect(() => {
    if (forName) document.querySelector<HTMLElement>('#ssn-outfit-panel input')?.focus({ preventScroll: true })
  }, [forName])

  const change = (next: Wardrobe, mood: 'hop' | 'spin' | null = 'hop') => {
    if (next === wardrobe) return
    setWardrobe(next)
    wearAvatar(next.avatar)
    preview.current?.set(next.avatar)
    if (mood) preview.current?.react(mood, mood === 'spin' ? 0.9 : 0.5)
  }
  const pick = (part: AvatarPart, index: number) => change(wear(wardrobe, part, index), part === 'costume' ? 'spin' : null)
  const react = () => {
    const [mood, seconds] = SHOWS[show.current++ % SHOWS.length]
    preview.current?.react(mood, seconds)
  }

  const onTabKey = (event: React.KeyboardEvent) => {
    const turn = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (!turn) return
    event.preventDefault()
    const next = TABS[(TABS.indexOf(tab) + turn + TABS.length) % TABS.length]
    setTab(next)
    document.getElementById(`ssn-outfit-${next}`)?.focus()
  }
  const onStage = (event: React.KeyboardEvent) => {
    const turn = { ArrowRight: 0.4, ArrowLeft: -0.4 }[event.key]
    if (turn) preview.current?.turn(turn)
    else if (event.key === 'Enter' || event.key === ' ') react()
    else return
    event.preventDefault()
  }

  return (
    <div className="select-none">
      <div className="sticky -top-4 z-10 -mx-4 -mt-4 bg-[#0f1418] px-4 pb-2 pt-4 [@media(max-height:480px)]:pt-2">
        <div className="flex items-stretch gap-2">
          <div role="button" tabIndex={0} aria-label="your character. left and right turn it, enter makes it show off" onKeyDown={onStage}
            onPointerDown={event => {
              drag.current = { x: event.clientX, moved: 0 }
              event.currentTarget.setPointerCapture(event.pointerId)
            }}
            onPointerMove={event => {
              if (!drag.current) return
              const by = event.clientX - drag.current.x
              drag.current = { x: event.clientX, moved: drag.current.moved + Math.abs(by) }
              preview.current?.turn(by * 0.012)
            }}
            onPointerUp={() => {
              if (drag.current && drag.current.moved < 6) react()
              drag.current = null
            }}
            onPointerCancel={() => (drag.current = null)}
            className={`relative h-[min(20dvh,13rem,304px-6rem)] min-h-28 flex-1 cursor-grab [@media(max-height:480px)]:h-28 [@media(max-height:480px)]:min-h-0 touch-none overflow-hidden rounded-xl bg-gradient-to-b from-[#2c3b46] to-[#18222a] active:cursor-grabbing sm:h-[clamp(160px,352px-6rem,256px)] ${focus}`}>
            <canvas ref={canvas} className={`absolute inset-0 size-full ${flat ? 'hidden' : ''}`} />
            {flat && <Doll avatar={look} className="absolute inset-0 size-full" />}
            <span className="pointer-events-none absolute bottom-1.5 left-2.5 text-[min(0.6875rem,13px)] leading-snug text-white/80">drag to turn<br />tap for a show</span>
          </div>
          <div className="flex flex-col gap-2">
            <button type="button" aria-label="surprise me" title="surprise me" onClick={() => change(surprise(wardrobe), 'spin')} className={`grid w-[min(4rem,78px)] flex-1 place-content-center justify-items-center gap-1 rounded-xl bg-[#ffcf4a] text-[min(0.6875rem,14px)] font-semibold leading-none text-neutral-950 hover:bg-[#ffdd80] ${focus}`}><Dices size={20} aria-hidden="true" />surprise</button>
            <button type="button" aria-label="undo" title="undo" disabled={!wardrobe.past.length} onClick={() => change(undo(wardrobe))} className={`grid w-[min(4rem,78px)] flex-1 place-content-center justify-items-center gap-1 rounded-xl border border-white/30 text-[min(0.6875rem,14px)] font-semibold leading-none hover:bg-white/10 disabled:opacity-50 ${focus}`}><Undo2 size={18} aria-hidden="true" />undo</button>
          </div>
        </div>
        <div ref={watchFade} role="tablist" aria-label="what to change" onKeyDown={onTabKey} className={`mt-2 grid grid-cols-6 gap-1 pb-1 sm:grid-cols-4 md:grid-cols-6 [@media(max-height:480px)]:-mx-4 [@media(max-height:480px)]:flex [@media(max-height:480px)]:gap-1.5 [@media(max-height:480px)]:overflow-x-auto [@media(max-height:480px)]:px-4 [@media(max-height:480px)]:[scrollbar-width:none] ${fades}`}>
          {TABS.map(name => {
            const picture = tabPicture(name, look)
            return (
              <button key={name} id={`ssn-outfit-${name}`} type="button" role="tab" aria-selected={tab === name} aria-controls="ssn-outfit-panel" tabIndex={tab === name ? 0 : -1} onClick={() => setTab(name)}
                className={`flex min-w-0 shrink-0 touch-manipulation [@media(max-height:480px)]:w-[3.15rem] flex-col items-center gap-0.5 rounded-lg border pb-1 pt-0.5 text-[min(0.6875rem,12px)] leading-tight ${focus} ${tab === name ? 'border-transparent bg-white/15 font-semibold text-white' : 'border-transparent text-white/75 hover:bg-white/10'}`}>
                {name === 'room' ? <Cot className="size-9" /> : <Doll avatar={picture.look} crop={picture.crop} className="size-9" />}
                {TAB_NAMES[name]}
              </button>
            )
          })}
        </div>
      </div>

      <div id="ssn-outfit-panel" role="tabpanel" aria-labelledby={`ssn-outfit-${tab}`} className="pt-2">
        {tab === 'ready' && (
          <>
            <Grid label="ready-made characters" count={READY_MADE.length} value={READY_MADE.findIndex(each => lookCode(lookOf(each.look)) === lookCode(look))} columns="grid-cols-3"
              onPick={i => change(dress(wardrobe, lookOf(READY_MADE[i].look)), 'spin')} name={i => `${READY_MADE[i].name}. ${READY_MADE[i].note}`}>
              {i => (
                <>
                  <Doll avatar={lookOf(READY_MADE[i].look)} className="size-full pb-5" />
                  <span className="absolute inset-x-0 bottom-0 bg-black/55 px-1 py-0.5 text-center text-[min(0.6875rem,14px)] leading-tight text-balance">{READY_MADE[i].name}</span>
                </>
              )}
            </Grid>
            <Code look={look} onWear={next => change(dress(wardrobe, next), 'spin')} />
          </>
        )}
        {tab === 'hair' && (
          <>
            <Parts part="hair" label="style" look={{ ...look, costume: 0, wear: 0 }} crop="head" onPick={index => pick('hair', index)} />
            <Swatches part="hairColour" label="colour" value={look.hairColour} onPick={index => pick('hairColour', index)} />
          </>
        )}
        {tab === 'face' && <Parts part="face" label="face" look={{ ...look, costume: 0, wear: 0 }} crop="head" onPick={index => pick('face', index)} />}
        {tab === 'top' && (
          <>
            <Parts part="top" label="top" look={{ ...look, costume: 0, carry: 0 }} crop="top" onPick={index => pick('top', index)} />
            <Swatches part="topColour" label="colour" value={look.topColour} onPick={index => pick('topColour', index)} />
          </>
        )}
        {tab === 'bottom' && (
          <>
            <Parts part="bottom" label="bottom" look={{ ...look, costume: 0, carry: 0 }} crop="legs" columns="grid-cols-3" onPick={index => pick('bottom', index)} change={each => ({ ...each, top: each.top === 6 ? 0 : each.top })} />
            <Swatches part="bottomColour" label="colour" value={look.bottomColour} onPick={index => pick('bottomColour', index)} />
            {look.top === 6 && <p className="mt-2 text-xs text-white/65">the saree covers these. pick another top to see them.</p>}
          </>
        )}
        {tab === 'shoes' && <Parts part="shoes" label="shoes" look={{ ...look, costume: 0, carry: 0 }} crop="feet" columns="grid-cols-3" onPick={index => pick('shoes', index)} />}
        {tab === 'extras' && (
          <>
            <Parts part="wear" label="on your head" look={{ ...look, costume: 0 }} crop="head" onPick={index => pick('wear', index)} />
            <Parts part="carry" label="carrying" look={{ ...look, costume: 0 }} crop="all" onPick={index => pick('carry', index)} />
            {look.costume > 0 && <p className="mt-2 text-xs text-white/65">these wait under the costume until you take it off.</p>}
          </>
        )}
        {tab === 'body' && (
          <>
            <Swatches part="skin" label="skin" value={look.skin} onPick={index => pick('skin', index)} />
            <Parts part="height" label="height" look={look} crop="all" columns="grid-cols-3" onPick={index => pick('height', index)} />
            <Parts part="build" label="build" look={{ ...look, costume: 0 }} crop="top" columns="grid-cols-3" onPick={index => pick('build', index)} />
          </>
        )}
        {tab === 'costume' && (
          <>
            <Parts part="costume" label="costume" look={look} crop="all" columns="grid-cols-3" onPick={index => pick('costume', index)} />
            <p className="mt-2 text-xs text-white/65">a costume goes over everything. picking clothes takes it off.</p>
          </>
        )}
        {tab === 'you' && <Name world={world} />}
        {tab === 'room' && <Room world={world} close={close} />}
      </div>
    </div>
  )
}
