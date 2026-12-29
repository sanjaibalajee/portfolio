'use client'

import { useEffect, useRef, useSyncExternalStore } from 'react'
import { ChevronsUp, Maximize, RotateCw, Smartphone } from 'lucide-react'
import { fullWay, goFull, isFull, isUpright, onFull, onTurn } from './full'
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

/** On a phone the campus is only played sideways. This lies over everything, open panels too, until the phone is turned, and they are as they were after. */
export function TurnIt() {
  const upright = useSyncExternalStore(onTurn, isUpright, () => false)
  return upright ? <Turn /> : null
}

function Turn() {
  const way = useFullWay()
  const dialog = useRef<HTMLDialogElement>(null)
  const show = () => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal()
  }
  useEffect(show, [])
  return (
    // The back button of a phone closes any dialog, and this one has nothing behind it yet.
    <dialog ref={dialog} aria-labelledby="ssn-turn" onClose={show}
      className={`${ROOMY} m-0 h-dvh max-h-none w-screen max-w-none place-items-center bg-[#16202a]/95 p-6 text-center text-sm text-white open:grid`}>
      <div className="grid max-w-72 justify-items-center gap-4 leading-relaxed">
        <span aria-hidden="true" className="relative grid size-20 place-items-center text-[#ffcf4a]">
          <Smartphone size={52} strokeWidth={1.25} className="animate-[ssn-turn_2.6s_ease-in-out_infinite] motion-reduce:rotate-90 motion-reduce:animate-none" />
        </span>
        <h2 id="ssn-turn" className="text-base font-semibold">turn your phone sideways</h2>
        <p className="text-white/75">the campus is wider than it is tall.{way !== 'ask' && ' if nothing turns, rotation is locked in the control centre.'}</p>
        {way === 'ask' && <button type="button" onClick={() => void goFull()} className={`${button.main} mt-1 inline-flex items-center gap-2`}><RotateCw size={16} aria-hidden="true" />turn it for me</button>}
      </div>
      <style>{'@keyframes ssn-turn{0%,25%{rotate:0deg}60%,100%{rotate:90deg}}'}</style>
    </dialog>
  )
}

/** On an iPhone, once it is sideways: the swipe that puts the browser's bars away. The whole of it can be swiped, and scrolls the page behind. */
export function SwipeUp() {
  useEffect(() => watchSwipe(), [])
  const { open } = useSwipe()
  return (
    <>
      <style>{'html[data-swiping]{overflow:visible!important}@keyframes ssn-swipe{0%{translate:0 14px;opacity:0}40%{opacity:1}100%{translate:0 -18px;opacity:0}}'}</style>
      {open && (
        <div role="group" aria-labelledby="ssn-swipe" className={`${ROOMY} absolute inset-0 z-30 grid touch-pan-y place-items-center bg-[#16202a]/85 pb-[var(--bottom)] pl-[var(--left)] pr-[var(--right)] pt-[var(--top)] text-center text-sm`}>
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
