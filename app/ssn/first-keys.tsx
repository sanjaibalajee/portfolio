'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { World } from '@/lib/ssn-world'
import { rowOf, type KeyId } from '@/lib/ssn-world/controls-keys'
import { handling, onHandling } from '@/lib/ssn-world/controls-settings'
import { recall, remember } from '@/lib/ssn-world/memory'
import { meaningNow, printOf } from './hands'
import { CapInline, LOOK, PALE, useHands } from './keys'
import { useFrame, type Ticker } from './ticker'
import { ROOMY } from './ui'

const nothing = () => ''
const MOVES = ['forward', 'left', 'back', 'right', 'run', 'jump'] as const
const SPOTS: Record<(typeof MOVES)[number], string> = {
  forward: 'col-start-2', left: 'col-start-1 row-start-2', back: 'col-start-2 row-start-2', right: 'col-start-3 row-start-2',
  run: 'col-start-5 row-start-1 px-3', jump: 'col-start-5 row-start-2 px-3',
}

/** How often to see whether the player is moving, in milliseconds. */
const LOOK_EVERY = 250

/** On a first visit: the walking keys, drawn where they are on the keyboard. They light up when pressed, go after a while on the move, however that is done, and come back with the list of keys. */
export function FirstKeys({ world, ticker, quiet }: { world: World; ticker: Ticker; quiet: boolean }) {
  const [stage, setStage] = useState<'on' | 'going' | 'gone'>(() => (recall('keys-known', false, (value): value is boolean => typeof value === 'boolean') ? 'gone' : 'on'))
  const box = useRef<HTMLDivElement>(null)
  const moved = useRef(0)
  const hands = useHands()
  useFrame(ticker, () => {
    if (stage !== 'on' || world.walker.speed < 0.5 || ++moved.current < 20_000 / LOOK_EVERY) return
    remember('keys-known', true)
    setStage('going')
  }, LOOK_EVERY)
  useEffect(() => {
    if (stage === 'gone') {
      const again = (event: KeyboardEvent) => {
        if (meaningNow(event) !== 'help' || (event.target instanceof Element && event.target.closest('input, textarea'))) return
        moved.current = 0
        setStage('on')
      }
      window.addEventListener('keydown', again, true)
      return () => window.removeEventListener('keydown', again, true)
    }
    if (stage === 'going') {
      const timer = setTimeout(() => setStage('gone'), 900)
      return () => clearTimeout(timer)
    }
    const light = (event: KeyboardEvent) => {
      const id = MOVES.find(each => rowOf(each).codes.includes(event.code))
      const key = id && box.current?.querySelector<HTMLElement>(`[data-key="${id}"]`)
      if (!key) return
      key.toggleAttribute('data-down', event.type === 'keydown')
    }
    window.addEventListener('keydown', light, true)
    window.addEventListener('keyup', light, true)
    return () => {
      window.removeEventListener('keydown', light, true)
      window.removeEventListener('keyup', light, true)
    }
  }, [stage])
  if (stage === 'gone' || hands !== 'keys') return null
  const shown = stage === 'on' && !quiet
  return (
    <div aria-hidden="true" data-first-keys className={`${ROOMY} pointer-events-none absolute bottom-[calc(var(--bottom)+12px)] left-[var(--left)] max-[820px]:bottom-[calc(var(--bottom)+46px+min(0.875rem,28px))] rounded-xl bg-[#0f1418]/80 p-3 text-xs text-white transition-opacity duration-700 ${shown ? 'opacity-100' : 'opacity-0'}`}>
      <div ref={box} className="grid w-max grid-cols-[repeat(3,30px)_6px_auto] gap-1">
        {MOVES.map(id => (
          <span key={id} data-key={id} className={`grid h-[30px] place-items-center rounded-md border border-b-[3px] border-white/40 bg-white/10 font-semibold transition-colors data-down:border-[#ffcf4a] data-down:bg-[#ffcf4a] data-down:text-neutral-950 ${SPOTS[id]}`}>
            {id === 'run' ? 'shift · run' : id === 'jump' ? 'space · jump' : printOf(id)}
          </span>
        ))}
      </div>
      <p className="mt-2 text-white/85">drag the mouse to look. <Keyed id="help" /> for the rest</p>
    </div>
  )
}
const Keyed = ({ id }: { id: KeyId }) => <kbd className={`inline-grid! ${LOOK} ${PALE}`}>{printOf(id)}</kbd>

const onLock = (listener: () => void) => {
  const off = onHandling(listener)
  document.addEventListener('pointerlockchange', listener)
  return () => {
    off()
    document.removeEventListener('pointerlockchange', listener)
  }
}
/** Mouse look hides the pointer, so say how to get it back for as long as it is gone. */
export function MouseLook() {
  const hands = useHands()
  const how = useSyncExternalStore(onLock, () => (document.pointerLockElement ? 'locked' : handling().grab ? 'waiting' : ''), nothing)
  if (!how || hands === 'touch') return null
  return (
    <p className="pointer-events-none absolute bottom-[var(--bottom)] left-1/2 flex -translate-x-1/2 translate-y-2 items-center gap-1.5 whitespace-nowrap text-xs text-white [text-shadow:0_1px_4px_rgb(0_0_0/.9)]">
      {how === 'locked' ? <>mouse look is on. <CapInline id="mouse-look" /> gives the pointer back, <CapInline id="menu" /> opens the menu</> : <>click the world for mouse look. <CapInline id="mouse-look" /> turns it off</>}
    </p>
  )
}
