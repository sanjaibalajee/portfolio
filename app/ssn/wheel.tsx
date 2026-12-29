'use client'

import { useEffect, useRef, useState } from 'react'
import { Hand } from 'lucide-react'
import { EMOTES } from '@/lib/ssn-live/protocol'
import type { KeyId } from '@/lib/ssn-world/controls-keys'
import { Cap, useHands } from './keys'
import { focus, glass } from './ui'

const HOLD = 200
const ARROWS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 }

type EmotesProps = {
  open: boolean
  onOpen: (open: boolean) => void
  onPick: (index: number) => void
  /** Where the button goes and how it looks, which is up to whoever draws it. */
  className: string
  style?: React.CSSProperties
  /** Which side of the screen the thumb is on. */
  left?: boolean
}

/** Tap for all of them, or press, slide to one and let go. */
export function Emotes({ open, onOpen, onPick, className, style, left = false }: EmotesProps) {
  const [aimed, setAimed] = useState(-1)
  const touch = useHands() === 'touch'
  const grid = useRef<HTMLDivElement>(null)
  const press = useRef<{ timer: number; held: boolean; was: boolean } | null>(null)
  useEffect(() => () => window.clearTimeout(press.current?.timer), [])

  const pick = (index: number) => {
    setAimed(-1)
    onOpen(false)
    onPick(index)
  }
  const under = (x: number, y: number) => {
    const tile = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-emote]')
    return tile ? Number(tile.dataset.emote) : -1
  }
  /** Arrows go round the grid, however many columns it has. */
  const onKeyDown = (event: React.KeyboardEvent) => {
    const tiles = [...(grid.current?.querySelectorAll<HTMLElement>('button') ?? [])]
    const here = tiles.findIndex(tile => tile === document.activeElement)
    const wide = tiles.findIndex(tile => tile.offsetTop > tiles[0].offsetTop)
    const step = ARROWS[event.key] ?? { ArrowUp: -wide, ArrowDown: wide }[event.key]
    if (!step) return
    event.preventDefault()
    event.stopPropagation()
    tiles[(here + step + tiles.length) % tiles.length]?.focus()
  }

  return (
    <>
      {open && (
        <div ref={grid} role="group" data-emotes aria-label="emotes" onKeyDown={onKeyDown}
          className={touch ? `absolute bottom-[112px] [@media(max-height:480px)]:bottom-[88px] [@media(max-height:316px)]:bottom-[70px]! z-20 grid w-max gap-[8px] rounded-2xl border border-white/15 bg-[#0f1418]/95 p-[8px] grid-cols-3 [@media(max-height:480px)]:grid-cols-4 ${left ? 'left-0 [@media(max-height:480px)]:left-[112px]' : 'right-0 [@media(max-height:480px)]:right-[112px]'}`
            : 'fixed bottom-[calc(var(--bottom)+124px)] left-1/2 z-20 grid w-max -translate-x-1/2 grid-cols-6 gap-x-2 gap-y-4 max-[700px]:grid-cols-4'}>
          {EMOTES.map((emote, i) => (
            <button key={emote} type="button" data-emote={i} autoFocus={i === 0} onClick={() => pick(i)}
              className={`pointer-events-auto relative touch-manipulation rounded-lg font-semibold transition-colors ${touch ? 'h-[48px] w-[84px] text-[min(0.75rem,14px)] [@media(max-height:700px)]:h-[44px]' : 'h-12 w-21 text-xs [@media(max-height:640px)]:text-[min(0.75rem,14px)]'} ${glass} ${focus} ${aimed === i ? 'border-[#ffcf4a]! bg-[#ffcf4a]! text-neutral-950!' : 'hover:bg-black/90'}`}>
              {emote}
              <Cap id={`emote-${i + 1}` as KeyId} />
            </button>
          ))}
        </div>
      )}
      <button type="button" aria-label={open ? 'close the emotes' : 'emotes'} aria-expanded={open} aria-keyshortcuts="B" title="emotes" style={style}
        onPointerDown={event => {
          event.currentTarget.setPointerCapture(event.pointerId)
          press.current = { held: false, was: open, timer: window.setTimeout(() => {
            if (press.current) press.current.held = true
            onOpen(true)
          }, HOLD) }
        }}
        onPointerMove={event => {
          if (press.current?.held) setAimed(under(event.clientX, event.clientY))
        }}
        onPointerUp={event => {
          window.clearTimeout(press.current?.timer)
          if (!press.current?.held) return
          const index = under(event.clientX, event.clientY)
          if (index >= 0) return pick(index)
          // Let go over nothing: never mind. Over the button itself, it was only a slow tap.
          const { left: from, right, top, bottom } = event.currentTarget.getBoundingClientRect()
          if (event.clientX < from || event.clientX > right || event.clientY < top || event.clientY > bottom) {
            setAimed(-1)
            onOpen(false)
          }
        }}
        onPointerCancel={() => {
          window.clearTimeout(press.current?.timer)
          press.current = null
          setAimed(-1)
        }}
        onClick={event => {
          if (event.detail) event.currentTarget.blur()
          const { held = false, was = false } = press.current ?? {}
          press.current = null
          // A slow tap has opened it already, unless it was open, and then it was meant to close it.
          if (!held) onOpen(!open)
          else if (was) onOpen(false)
        }}
        className={`pointer-events-auto grid touch-none place-content-center items-center justify-items-center font-semibold leading-none transition-colors ${touch ? 'gap-0.5 text-[11px]' : 'grid-flow-col gap-1.5 px-3 text-xs'} hover:bg-black/85 ${glass} ${focus} ${open ? 'text-[#ffcf4a]' : ''} ${className}`}>
        <Hand size={touch ? 17 : 18} strokeWidth={1.75} aria-hidden="true" />{open ? 'close' : 'emote'}
        <Cap id="emotes" />
      </button>
    </>
  )
}
