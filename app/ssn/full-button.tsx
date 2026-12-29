'use client'

import Link from 'next/link'
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { ChevronsUp, Maximize, RotateCw, Smartphone } from 'lucide-react'
import { aloneOnPage } from './alone'
import { fullWay, goFull, isFull, isUpright, onFull, onTurn } from './full'
import type { World } from '@/lib/ssn-world'
import { useHands } from './keys'
import { askSwipe, leaveBars, nothingToSwipe, onSwipe, swipeNow, watchSwipe } from './swipe'
import { button, focus, glass, letGo, ROOMY } from './ui'

const unchanging = () => () => {}
export const useFullWay = () => useSyncExternalStore(unchanging, fullWay, () => null)
export const useFull = () => useSyncExternalStore(onFull, isFull, () => false)

const useSwipe = () => useSyncExternalStore(onSwipe, swipeNow, nothingToSwipe)

/** For thumbs only, and only while the browser is in the way. */
export function FullButton({ onPress }: { onPress: () => void }) {
  const [way, full, touch, { bars }] = [useFullWay(), useFull(), useHands() === 'touch', useSwipe()]
  if (!touch || !(way === 'ask' ? !full : bars)) return null
  return (
    <button type="button" data-thin aria-label="full screen" title="full screen" onClick={event => {
      letGo(event)
      if (way === 'swipe') askSwipe()
      else onPress()
    }} className={`pointer-events-auto grid size-[44px] shrink-0 touch-manipulation place-items-center rounded-lg ${glass} ${focus}`}><Maximize size={18} strokeWidth={1.75} aria-hidden="true" /></button>
  )
}

/** Nobody sees the campus behind these, and a phone that is busy drawing it can miss a swipe. */
const useRest = (world: World, on: boolean) => useEffect(() => {
  if (!on) return
  world.rest(true)
  return () => world.rest(false)
}, [world, on])

/** On a phone the campus is only played sideways. This lies over everything, open panels too, until the phone is turned, and they are as they were after. */
export function TurnIt({ world }: { world: World }) {
  const upright = useSyncExternalStore(onTurn, isUpright, () => false)
  return upright ? <Turn world={world} /> : null
}

function Turn({ world }: { world: World }) {
  useRest(world, true)
  const way = useFullWay()
  const dialog = useRef<HTMLDialogElement>(null)
  const show = () => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal()
  }
  useEffect(show, [])
  // Whatever keyboard or thumb was at work, nothing goes on behind this. A key may still press the buttons here, and closing it opens it again.
  useEffect(() => {
    const stop = new AbortController()
    window.addEventListener('keydown', event => {
      if (!['Tab', 'Enter', ' '].includes(event.key) || !dialog.current?.contains(document.activeElement)) event.stopImmediatePropagation()
    }, { signal: stop.signal, capture: true })
    return () => stop.abort()
  }, [])
  return (
    // The back button of a phone closes any dialog, and this one has nothing behind it yet.
    <dialog ref={dialog} aria-labelledby="ssn-turn" aria-describedby="ssn-turn-how" onClose={show} onKeyDown={event => event.stopPropagation()}
      className={`${ROOMY} m-0 h-dvh max-h-none w-screen max-w-none place-items-center bg-[#16202a]/95 p-6 text-center text-sm text-white open:grid`}>
      <div className="grid max-w-72 justify-items-center gap-4 leading-relaxed">
        <span aria-hidden="true" className="relative grid size-20 place-items-center text-[#ffcf4a]">
          <Smartphone size={52} strokeWidth={1.25} className="animate-[ssn-turn_2.6s_ease-in-out_infinite] motion-reduce:rotate-90 motion-reduce:animate-none" />
        </span>
        <h2 id="ssn-turn" className="text-base font-semibold">turn your phone sideways</h2>
        <p id="ssn-turn-how" className="text-white/75">the campus is wider than it is tall. if nothing happens, rotation is locked in {way === 'ask' ? 'the quick settings' : 'the control centre'}.</p>
        {way === 'ask' && <button type="button" onClick={() => void goFull()} className={`${button.main} mt-1 inline-flex items-center gap-2`}><RotateCw size={16} aria-hidden="true" />turn it for me</button>}
        {/* For a phone that can't be turned. */}
        <Link href="/" prefetch={false} className={`inline-flex min-h-11 touch-manipulation items-center px-3 text-white/75 underline underline-offset-2 ${focus}`}>leave campus</Link>
      </div>
      <style>{'@keyframes ssn-turn{0%,25%{rotate:0deg}60%,100%{rotate:90deg}}'}</style>
    </dialog>
  )
}

/** On an iPhone, once it is sideways (`data-tucks`): taps within 16 px of the top bring the bars back, so nothing is kept there. And the swipe that puts the browser's bars away. The whole of it can be swiped, and scrolls the page behind. */
export function SwipeUp({ world }: { world: World }) {
  useEffect(() => watchSwipe(), [])
  const { open } = useSwipe()
  useRest(world, open)
  const box = useRef<HTMLDivElement>(null)
  // Not a dialog, as the swipe has to reach the page, so what a dialog does is done by hand: the rest is out of reach, and the focus is here.
  useEffect(() => {
    if (!open || !box.current) return
    const back = aloneOnPage(box.current)
    box.current.focus({ preventScroll: true })
    return back
  }, [open])
  return (
    <>
      <style>{'html[data-swiping]{overflow:visible!important}@media(max-height:480px){html[data-tucks] [data-campus]{--top:24px!important}}@keyframes ssn-swipe{0%{translate:0 14px;opacity:0}40%{opacity:1}100%{translate:0 -18px;opacity:0}}'}</style>
      {open && (
        <div ref={box} role="dialog" aria-modal="true" tabIndex={-1} aria-labelledby="ssn-swipe" onKeyDown={event => event.stopPropagation()} className={`${ROOMY} outline-none absolute inset-0 z-30 grid touch-pan-y place-items-center bg-[#16202a]/95 pb-[var(--bottom)] pl-[var(--left)] pr-[var(--right)] pt-[var(--top)] text-center text-sm`}>
          <div className="grid max-w-96 justify-items-center gap-2 leading-relaxed">
            <ChevronsUp size={56} strokeWidth={1.5} aria-hidden="true" className="animate-[ssn-swipe_1.6s_ease-out_infinite] text-[#ffcf4a] motion-reduce:animate-none" />
            <h2 id="ssn-swipe" className="text-base font-semibold">swipe up for the whole screen</h2>
            <p className="text-white/75">or have it that way every time: share, then add to home screen.</p>
            <button type="button" onClick={leaveBars} className={`${button.quiet} mt-2`}>play it like this</button>
          </div>
        </div>
      )}
    </>
  )
}
