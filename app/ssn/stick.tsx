'use client'

import { useEffect, useRef } from 'react'
import { ChevronsUp } from 'lucide-react'
import type { World } from '@/lib/ssn-world'
import { handling, onHandling, SIZES } from '@/lib/ssn-world/controls-settings'

/** Radius of the ring, and how far its middle rests from the corner of the screen. */
const REACH = 54
const CORNER = { x: 72, y: 78 }

/** Keeps the drawing under the thumb, and tells the walker where the stick rests and how big it is. */
function follow(walker: World['walker'], box: HTMLElement, ring: HTMLElement, knob: HTMLElement, lock: HTMLElement) {
  const { fingers } = walker
  let shown = ''
  const draw = () => {
    const { stick, holding, onwards, reach } = fingers
    const state = onwards ? 'on' : !holding ? 'rest' : stick.run ? 'run' : 'held'
    if (state !== shown) box.dataset.stick = shown = state
    ring.style.transform = `translate3d(${stick.baseX}px,${stick.baseY}px,0)`
    knob.style.transform = `translate3d(${stick.knobX}px,${stick.knobY - (onwards ? reach : 0)}px,0)`
    lock.style.transform = `translate3d(${stick.baseX}px,${stick.baseY - reach * 2}px,0)`
    lock.style.opacity = onwards ? '1' : String(Math.min(1, stick.lock * 1.6))
    lock.toggleAttribute('data-shut', onwards || stick.lock >= 1)
  }
  const settle = () => {
    const { clientWidth: width, clientHeight: height } = box
    if (!width) return
    const { left, fixed, size } = handling()
    const style = getComputedStyle(box)
    const scale = Math.min(SIZES[size], height <= 480 ? 1.08 : 2)
    const across = parseFloat(left ? style.paddingRight : style.paddingLeft) + CORNER.x * scale
    fingers.left = left
    fingers.fixed = fixed
    fingers.reach = REACH * scale
    fingers.rest.x = left ? width - across : across
    fingers.rest.y = height - parseFloat(style.paddingBottom) - CORNER.y * scale
    box.style.setProperty('--reach', `${fingers.reach}px`)
    box.toggleAttribute('data-left', left)
    if (!fingers.holding) fingers.settle()
  }
  walker.onStick = draw
  const off = onHandling(settle)
  const watcher = new ResizeObserver(settle)
  watcher.observe(box)
  return () => {
    off()
    watcher.disconnect()
    if (walker.onStick === draw) walker.onStick = null
  }
}

/**
 * Draws the thumb stick. The walker works out what the thumb is doing; this only follows it, by hand and without React,
 * in the same event as the touch. At rest it waits, faintly, where a thumb would look for it.
 */
export function Stick({ world, away }: { world: World; /** Behind a panel, where no thumb can reach it. */ away: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const ring = useRef<HTMLDivElement>(null)
  const knob = useRef<HTMLDivElement>(null)
  const lock = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (box.current && ring.current && knob.current && lock.current) return follow(world.walker, box.current, ring.current, knob.current, lock.current)
  }, [world])

  return (
    <div ref={box} aria-hidden="true" data-stick="rest" className={`${away ? 'invisible' : ''} group pointer-events-none absolute inset-0 hidden pb-[max(0px,env(safe-area-inset-bottom))] pl-[max(0px,env(safe-area-inset-left))] pr-[max(0px,env(safe-area-inset-right))] in-data-[hands=touch]:block in-data-[stickless]:hidden!`}>
      <div ref={ring} className="absolute left-0 top-0 will-change-transform">
        <div className="-ml-[var(--reach)] -mt-[var(--reach)] size-[calc(var(--reach)*2)] rounded-full border-2 border-white/60 bg-[#0f1418]/40 transition-[opacity,border-color,box-shadow] duration-150 group-data-[stick=rest]:opacity-75 group-data-[stick=run]:border-[#ffcf4a] group-data-[stick=run]:shadow-[0_0_0_4px_rgb(255_207_74/.28)] group-data-[stick=on]:border-[#ffcf4a]" />
      </div>
      <div ref={knob} className="absolute left-0 top-0 will-change-transform">
        <div className="-ml-[28px] -mt-[28px] size-[56px] rounded-full border border-black/15 bg-white/85 shadow-md transition-[opacity,background-color,scale] duration-150 group-data-[stick=rest]:opacity-75 group-data-[stick=held]:scale-105 group-data-[stick=run]:scale-110 group-data-[stick=run]:bg-[#ffcf4a] group-data-[stick=on]:bg-[#ffcf4a]" />
      </div>
      <div ref={lock} style={{ opacity: 0 }} className="group/lock absolute left-0 top-0 will-change-transform">
        <div className="-ml-[20px] -mt-[20px] grid size-[40px] place-items-center rounded-full border-2 border-white/60 bg-[#0f1418]/70 text-white group-data-shut/lock:border-[#ffcf4a] group-data-shut/lock:bg-[#ffcf4a] group-data-shut/lock:text-neutral-950"><ChevronsUp size={20} /></div>
        <p className="absolute left-6 top-0 -translate-y-1/2 whitespace-nowrap rounded bg-[#0f1418]/70 px-2 py-0.5 text-[11px] text-white group-data-left:left-auto group-data-left:right-6 group-data-[stick=on]:-top-9 group-data-[stick=on]:-left-13 group-data-left:group-data-[stick=on]:left-auto group-data-left:group-data-[stick=on]:-right-13">keeps going<span className="hidden group-data-[stick=on]:inline">. tap to stop</span></p>
      </div>
    </div>
  )
}
