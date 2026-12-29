'use client'

import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type { World } from '@/lib/ssn-world'
import type { Table } from '@/lib/ssn-world/common-room'
import { circleOf, roomOf } from './social-read'
import { useFrame, type Ticker } from './ticker'

const Tables = lazy(() => import('./social-tables'))
const BUBBLES = 4
const POINTERS = 5

type Kept = { text: string; at: string; fade: number }
const blank = (count: number): Kept[] => Array.from({ length: count }, () => ({ text: '', at: '', fade: -1 }))

const write = (element: HTMLElement, text: string) => {
  // Text only, always: what a stranger typed is never read as anything else.
  if (element.textContent !== text) element.textContent = text
}
const fadeTo = (element: HTMLElement, kept: Kept, fade: number) => {
  const next = Math.round(fade * 20) / 20
  if (next === kept.fade) return
  kept.fade = next
  element.style.opacity = String(next)
  element.style.visibility = next ? 'visible' : 'hidden'
}
const moveTo = (element: HTMLElement, kept: Kept, at: string) => {
  if (at === kept.at) return
  kept.at = at
  element.style.transform = at
}

const turnTo = (arrow: SVGElement, turn: number) => {
  arrow.style.transform = `rotate(${turn}rad)`
}

/** What people say, over their heads; which way your friends are; and the paper plane that takes you to them. */
function Floating({ world, ticker }: { world: World; ticker: Ticker }) {
  const company = useMemo(() => circleOf(world), [world])
  const box = useRef<HTMLDivElement>(null)
  const size = useRef({ width: 0, height: 0 })
  const bubbles = useRef(blank(BUBBLES))
  const pointers = useRef(blank(POINTERS))
  const plane = useRef<HTMLDivElement>(null)
  const veiled = useRef(-1)
  const crossing = useRef({ hop: 0, landing: false })

  useEffect(() => {
    if (!box.current) return
    const watcher = new ResizeObserver(([{ contentRect }]) => (size.current = { width: contentRect.width, height: contentRect.height }))
    watcher.observe(box.current)
    return () => watcher.disconnect()
  }, [])

  useFrame(ticker, () => {
    const all = box.current?.children
    const { width, height } = size.current
    if (!company || !all || !width) return
    for (let i = 0; i < BUBBLES; i++) {
      const element = all[i] as HTMLElement
      const bubble = company.bubbles[i]
      if (!bubble) {
        fadeTo(element, bubbles.current[i], 0)
        continue
      }
      write(element.firstElementChild as HTMLElement, bubble.text)
      // Kept clear of the edges, where the wider ones would lose their ends.
      const half = Math.min(118, 18 + bubble.text.length * 3.6) * bubble.size
      const x = Math.max(half + 6, Math.min(width - half - 6, bubble.x * width))
      const y = Math.max(64, Math.min(height - 60, bubble.y * height - 8))
      moveTo(element, bubbles.current[i], `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%) scale(${bubble.size.toFixed(2)})`)
      fadeTo(element, bubbles.current[i], bubble.fade)
    }
    for (let i = 0; i < POINTERS; i++) {
      const element = all[BUBBLES + i] as HTMLElement
      const pointer = company.pointers[i]
      if (!pointer) {
        fadeTo(element, pointers.current[i], 0)
        continue
      }
      const [arrow, name] = element.children as unknown as [SVGElement, HTMLElement]
      write(name, `${pointer.name} · ${pointer.metres < 1000 ? `${Math.round(pointer.metres / 5) * 5} m` : 'far'}`)
      const turn = pointer.turn ?? Math.PI / 2
      turnTo(arrow, turn)
      const wide = 42 + pointer.name.length * 3.5
      const x = Math.max(wide, Math.min(width - wide, pointer.x * width))
      const y = Math.max(90, Math.min(height - 190, pointer.y * height + (i % 3) * 30 * Number(pointer.turn !== null)))
      moveTo(element, pointers.current[i], `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`)
      fadeTo(element, pointers.current[i], 1)
    }

    const veil = plane.current
    const { hop } = company
    if (!veil || hop === veiled.current) return
    crossing.current.landing = hop < crossing.current.hop
    crossing.current.hop = hop
    veiled.current = hop
    veil.style.visibility = hop ? 'visible' : 'hidden'
    veil.style.opacity = String(Math.min(1, hop * 1.25))
    // The first half of the flight on the way out, the second on the way in.
    const way = crossing.current.landing ? 1 - hop / 2 : hop / 2
    const paper = veil.firstElementChild as HTMLElement
    paper.style.transform = `translate(${(way * 124 - 12).toFixed(1)}vw,${(58 - Math.sin(way * Math.PI) * 26).toFixed(1)}vh) rotate(${(Math.cos(way * Math.PI) * -16).toFixed(1)}deg)`
  })

  return (
    <>
      {/* The same words are in the chat panel, in order, for anyone who can't see them float past. */}
      <div ref={box} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {Array.from({ length: BUBBLES }, (_, i) => (
          <div key={i} style={{ visibility: 'hidden' }} className="absolute left-0 top-0 w-max max-w-[236px] origin-bottom rounded-xl bg-[#fbf7ea] px-3 py-1.5 text-center text-[13px] leading-snug text-neutral-900 shadow-[0_2px_10px_rgb(0_0_0/.3)] will-change-transform after:absolute after:left-1/2 after:top-full after:-ml-1.5 after:border-x-[6px] after:border-t-[7px] after:border-x-transparent after:border-t-[#fbf7ea]">
            <span className="line-clamp-4 [overflow-wrap:anywhere]" />
          </div>
        ))}
        {Array.from({ length: POINTERS }, (_, i) => (
          <div key={i} style={{ visibility: 'hidden' }} className="absolute left-0 top-0 flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[#184662]/85 py-1 pl-1.5 pr-3 text-xs text-white">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="#ffcf4a"><path d="M14 8 5 13V3z" /></svg><span />
          </div>
        ))}
      </div>
      <div ref={plane} aria-hidden="true" style={{ visibility: 'hidden' }} className="pointer-events-none absolute inset-0 z-10 overflow-hidden bg-gradient-to-b from-[#8fc3e0] via-[#cfe6ee] to-[#f3ead2]">
        <svg width="96" height="96" viewBox="0 0 64 64" className="absolute left-0 top-0 motion-reduce:hidden">
          <path d="M4 30 60 8 40 54 28 38z" fill="#fff" /><path d="M60 8 28 38l-2 16 8-9z" fill="#c9d8df" /><path d="M60 8 28 38l12 16z" fill="#eef4f6" />
        </svg>
      </div>
    </>
  )
}

/** Everything to do with other people that is drawn over the campus. Goes right after the name labels. */
export function SocialLayer({ world, ticker }: { world: World; ticker: Ticker }) {
  /** The room starts a while after the campus does, so it is looked for until it is there. */
  const [room, setRoom] = useState(() => roomOf(world))
  const [table, setTable] = useState<Table | 'pong' | null>(null)
  useFrame(ticker, () => {
    if (!room) {
      const found = roomOf(world)
      if (found) setRoom(found)
      return
    }
    const next = room.open ?? (room.pong.side === null ? null : 'pong')
    if (next !== table) setTable(next)
  })
  useEffect(() => {
    if (table && table !== 'pong' && document.pointerLockElement) document.exitPointerLock()
  }, [table])
  return (
    <>
      <Floating world={world} ticker={ticker} />
      {table && room && <Suspense><Tables key={table} table={table} room={room} ticker={ticker} /></Suspense>}
    </>
  )
}
