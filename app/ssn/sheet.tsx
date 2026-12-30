'use client'

import { Component, useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { shut } from './dialogs'
import { MISSING, piece, usePiece } from './later'
import { BIRTHDAY } from './birthday-entry'
import { CONFESSIONS } from './confessions-entry'
import { REQUESTS } from './requests-entry'
import { fades, watchFade } from './looks'
import { PANELS, type SheetProps } from './panels'
import { button, focus, ROOMY_PANEL } from './ui'

class Catch extends Component<{ children: React.ReactNode }, { broken: boolean }> {
  state = { broken: false }
  static getDerivedStateFromError = () => ({ broken: true })
  render() {
    return this.state.broken ? <p role="alert" className="py-8 text-center text-white/75">this part isn&apos;t working. the rest of campus is. close it and carry on.</p> : this.props.children
  }
}

/** Moves the focus from the close button to the first thing in the panel, once there is one. */
function Settle({ inside }: { inside: React.RefObject<HTMLDivElement | null> }) {
  useEffect(() => {
    if (inside.current?.contains(document.activeElement)) return
    inside.current?.querySelector<HTMLElement>('input:not(:disabled), textarea, select, button:not(:disabled), a[href], [tabindex="0"]')?.focus({ preventScroll: true })
  }, [inside])
  return null
}

/** Asked for twice before giving up: a phone between two towers often gets it the second time. */
const SHEETS = [...PANELS, CONFESSIONS, REQUESTS, BIRTHDAY].map(entry => ({ ...entry, body: piece(() => entry.load().catch(entry.load).then(from => from.default)) }))

/** What goes in the frame, once it and the part of the world it is about have both come down. */
function Inside({ entry: { body, needs }, props, inside }: { entry: (typeof SHEETS)[number]; props: SheetProps; inside: React.RefObject<HTMLDivElement | null> }) {
  const { late } = props.world
  const { Body, failed, again } = usePiece(body, needs && late.state(needs) !== 'on' ? () => late.want(needs) : undefined)
  if (Body) return <><Body {...props} /><Settle inside={inside} /></>
  if (!failed) return <p role="status" className="py-8 text-center text-white/75">one moment</p>
  return (
    <div role="alert" className="grid justify-items-center gap-4 py-8 text-center text-white/75">
      <p>{MISSING}</p>
      <button type="button" onClick={again} className={button.main}>try again</button>
    </div>
  )
}

/**
 * The frame round whichever panel is open, fetched after the campus: from below on a phone, leaving the map's credit in sight under it, and down the right-hand side on anything wider.
 * It is the browser's own dialog, so Tab stays inside, Esc closes it and the focus goes back where it was.
 */
export function Sheet({ id, onClose, ...rest }: Omit<SheetProps, 'close'> & { id: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const inside = useRef<HTMLDivElement>(null)
  const props = { ...rest, close: onClose }
  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
  }, [])
  const entry = SHEETS.find(each => each.id === id)
  if (!entry) return null
  return (
    <dialog ref={dialog} data-key={entry.id} aria-label={entry.label} onClose={onClose} onKeyDown={event => event.stopPropagation()}
      onClick={event => event.target === event.currentTarget && shut(event.currentTarget)}
      className={`${ROOMY_PANEL} mx-0 mb-[max(20px,env(safe-area-inset-bottom))] mt-auto max-h-[72dvh] w-full max-w-none flex-col overflow-hidden rounded-t-2xl border border-white/15 bg-[#0f1418]/95 p-0 text-sm text-white shadow-2xl backdrop:bg-black/20 open:flex motion-safe:animate-[ssn-sheet_.22s_ease-out] sm:mb-[max(20px,var(--bottom))] sm:mt-[var(--top)] sm:ml-auto sm:mr-[var(--right)] sm:h-[calc(100dvh-var(--top)-max(20px,var(--bottom)))] sm:max-h-none sm:w-[min(24rem,48vw)] sm:[@media(max-height:480px)]:w-[min(27rem,62vw)] sm:[@media(max-height:480px)]:has-data-wide:w-[min(40rem,calc(100vw-var(--left)-var(--right)))] sm:rounded-xl`}>
      <div className="flex shrink-0 items-center gap-2 border-b border-white/15 pl-4 pr-1">
        <h2 className="min-w-0 flex-1 py-3 font-semibold leading-snug">{entry.label}<span className="hidden text-xs font-normal text-white/65 [@media(min-height:700px)]:block">{entry.note}</span></h2>
        <button type="button" onClick={() => shut(dialog.current)} aria-label={`close ${entry.label}`} className={`grid size-11 shrink-0 touch-manipulation place-items-center rounded-md text-white/75 hover:text-white in-data-[hands=touch]:max-sm:[@media(min-height:481px)]:hidden [dialog:has(input:not([type]):focus)_&]:grid! ${focus}`}><X size={18} aria-hidden="true" /></button>
      </div>
      <div ref={element => {
        inside.current = element
        return watchFade(element)
      }} className={`${fades} flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto [overflow-wrap:anywhere] *:min-w-0 *:max-w-full overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))] leading-relaxed select-text`}>
        <Catch>
          <Inside entry={entry} props={props} inside={inside} />
        </Catch>
      </div>
      {/* On an upright phone the way out is down here by the thumb and not in the corner. While typing the keyboard needs the room, and it goes back up. */}
      <div className="hidden shrink-0 border-t border-white/15 px-4 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-2.5 in-data-[hands=touch]:block sm:hidden! [@media(max-height:480px)]:hidden! [dialog:has(input:not([type]):focus)_&]:hidden!">
        <button type="button" onClick={() => shut(dialog.current)} className={`${button.quiet} w-full`}>back to campus</button>
      </div>
      <style>{'@keyframes ssn-sheet{from{opacity:0;transform:translateY(16px)}}'}</style>
    </dialog>
  )
}
