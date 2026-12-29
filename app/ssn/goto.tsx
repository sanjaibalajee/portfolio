'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Footprints, MapPin, X } from 'lucide-react'
import type { World } from '@/lib/ssn-world'
import { CONFESS } from '@/lib/ssn-world/fun-place'
import { POPULAR, ROOMS, toSpot, type Target } from './arrive'
import { shut } from './dialogs'
import { handsNow } from './hands'
import { useHands } from './keys'
import { fades, SELLS, watchFade } from './looks'
import { runOf, spotsOf } from './read'
import { circleOf } from './social-read'
import { button, focus, Key, ROOMY_PANEL } from './ui'

type Entry = { target: Target; note: string; first: boolean }

function entriesOf(world: World): Entry[] {
  const { position } = world.walker
  const spots = spotsOf(world)
  const metres = (x: number, z: number) => {
    const far = Math.hypot(x - position.x, z - position.z)
    return far < 25 ? 'you are here' : `${far < 995 ? Math.round(far / 10) * 10 : Math.round(far)} m`
  }
  const named = [...POPULAR.flatMap(id => spots.find(spot => spot.id === id) ?? []), ...spots.filter(({ id }) => !POPULAR.includes(id))]
  const places = named.map((spot): Entry => ({ target: toSpot(spot), note: metres(...spot.door), first: POPULAR.includes(spot.id) }))
  const rooms = ROOMS.map((target): Entry => ({ target, note: '', first: true }))
  const people = (circleOf(world)?.neighbours() ?? []).filter(({ me }) => !me)
    .map(({ id, name, visit, far }): Entry => ({ target: { kind: 'person', id, label: name }, note: visit || far, first: true }))
  const popular = places.filter(({ first }) => first)
  // With a semester on there is one place you are most likely looking for.
  const lesson = places.find(({ target }) => target.label === runOf(world)?.room.name)
  const board: Entry = { target: { kind: 'spot', label: 'confession board', at: [CONFESS.x + Math.sin(CONFESS.yaw) * 2, CONFESS.z + Math.cos(CONFESS.yaw) * 2], look: [CONFESS.x, CONFESS.z], part: 'confess' }, note: metres(CONFESS.x, CONFESS.z), first: true }
  const all = [...popular, board, ...rooms, ...people, ...places.filter(({ first }) => !first)]
  return lesson ? [{ ...lesson, note: `your class · ${lesson.note}`, first: true }, ...all.filter(each => each !== lesson)] : all
}

const foot = `flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-md border border-white/20 px-2.5 text-white transition-colors hover:bg-white/10 disabled:opacity-45 ${focus}`

type GoToProps = { world: World; onGo: (target: Target) => void; onWalk: (target: Target) => void; onClose: () => void }

/** Pick a place and be there. Type to narrow it down, arrows and enter, a number, or a tap. */
export function GoTo({ world, onGo, onWalk, onClose }: GoToProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const entries = useMemo(() => entriesOf(world), [world])
  const [typed, setTyped] = useState('')
  const [at, setAt] = useState(0)
  const touch = useHands() === 'touch'
  const wanted = typed.trim().toLowerCase()
  const shown = wanted ? entries.filter(({ target }) => target.label.includes(wanted) || (target.kind === 'place' && SELLS[target.id]?.includes(wanted))).sort((a, b) => Number(b.target.label.startsWith(wanted)) - Number(a.target.label.startsWith(wanted))) : entries.filter(({ first }) => first)
  const picked = shown[Math.min(at, shown.length - 1)]

  useEffect(() => {
    const element = dialog.current
    if (!element || element.open) return
    element.showModal()
    // On a phone this would bring the keyboard up over the list.
    if (handsNow() === 'touch') list.current?.focus()
    else input.current?.focus()
  }, [])
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [at, typed])

  const onKeyDown = (event: React.KeyboardEvent) => {
    event.stopPropagation()
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const digit = /^Digit([1-9])$/.exec(event.code)
    const numbered = digit && shown[Number(digit[1]) - 1]
    const turn = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    const chosen = numbered ?? (event.key === 'Enter' && !(event.target as HTMLElement).closest('button') ? picked : undefined)
    if (!turn && !chosen) return
    event.preventDefault()
    if (turn) setAt((Math.min(at, shown.length - 1) + turn + shown.length) % Math.max(1, shown.length))
    else if (chosen) (event.shiftKey ? onWalk : onGo)(chosen.target)
  }

  return (
    <dialog ref={dialog} data-key="goto" aria-label="go to" onClose={onClose} onKeyDown={onKeyDown}
      onClick={event => event.target === event.currentTarget && shut(event.currentTarget)}
      className={`${ROOMY_PANEL} m-auto h-[min(80dvh,38rem)] w-[min(26rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-xl border border-white/15 bg-[#0f1418]/95 p-0 text-sm text-white shadow-2xl backdrop:bg-black/20 open:flex max-md:mb-[max(22px,env(safe-area-inset-bottom))] [@media(max-height:480px)]:h-[calc(100dvh-44px)]`}>
      <div className="flex shrink-0 items-center gap-2 border-b border-white/15 pl-4 pr-1">
        <MapPin size={17} aria-hidden="true" className="shrink-0 text-[#ffcf4a]" />
        <input ref={input} type="text" role="combobox" aria-expanded="true" aria-controls="ssn-places" aria-activedescendant={picked && `ssn-place-${Math.min(at, shown.length - 1)}`} aria-label="go to" aria-describedby="ssn-goto-how"
          placeholder="go to" autoComplete="off" autoCapitalize="none" spellCheck={false} enterKeyHint="go" maxLength={40} value={typed}
          onChange={event => {
            setTyped(event.target.value)
            setAt(0)
          }}
          className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-white/60" />
        <button type="button" onClick={() => shut(dialog.current)} aria-label="stay here" className={`grid size-11 shrink-0 touch-manipulation place-items-center rounded-md text-white/75 hover:text-white in-data-[hands=touch]:[@media(min-height:481px)]:hidden ${focus}`}><X size={18} aria-hidden="true" /></button>
      </div>
      <ul ref={element => {
        list.current = element
        return watchFade(element)
      }} id="ssn-places" role="listbox" aria-label="places" tabIndex={-1} className={`min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 outline-none ${fades}`}>
        {shown.map(({ target, note }, i) => (
          <li key={`${target.kind} ${target.label}`} id={`ssn-place-${i}`} role="option" aria-selected={target === picked?.target} className="flex items-center rounded-md aria-selected:bg-white/10">
            <button type="button" tabIndex={-1} onClick={() => onGo(target)} onPointerEnter={event => event.pointerType === 'mouse' && setAt(i)}
              className="flex min-h-11 min-w-0 flex-1 touch-manipulation items-center gap-3 rounded-md px-2 text-left">
              {!touch && <span className="w-6 shrink-0">{i < 9 && <Key>{i + 1}</Key>}</span>}
              <span className="min-w-0 flex-1 leading-snug [overflow-wrap:anywhere]">{target.label}{target.kind === 'place' && SELLS[target.id] && <span className="text-white/65"> · {SELLS[target.id]}</span>}</span>
              <span className="shrink-0 text-xs tabular-nums text-white/65">{note}</span>
            </button>
            <button type="button" tabIndex={-1} aria-label={`walk to ${target.label}`} title="walk there" onClick={() => onWalk(target)}
              className={`grid size-11 shrink-0 touch-manipulation place-items-center rounded-md text-white/65 hover:bg-white/10 hover:text-white ${focus}`}><Footprints size={16} aria-hidden="true" /></button>
          </li>
        ))}
        {!shown.length && <li className="px-2 py-6 text-center text-white/75">no such place. it may have been renamed again.</li>}
      </ul>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-white/15 px-3 py-2 text-xs text-white/75">
        {touch ? (
          <>
            <p id="ssn-goto-how" className="min-w-[min(100%,11rem)] flex-1">tap to be there at once. the footprints walk you there.</p>
            <button type="button" onClick={() => shut(dialog.current)} className={`${button.quiet} text-sm [@media(max-height:480px)]:hidden`}>stay here</button>
          </>
        ) : (
          <>
            <p id="ssn-goto-how" className="sr-only">enter takes you there at once. shift and enter, or the walk there button, takes you on foot.</p>
            <button type="button" disabled={!picked} aria-label={picked && `be there: ${picked.target.label}`} onClick={() => picked && onGo(picked.target)} className={foot}>be there <Key>enter</Key></button>
            <button type="button" disabled={!picked} aria-label={picked && `walk there: ${picked.target.label}`} onClick={() => picked && onWalk(picked.target)} className={foot}><Footprints size={14} aria-hidden="true" />walk there <Key>shift</Key><Key>enter</Key></button>
          </>
        )}
      </div>
    </dialog>
  )
}

