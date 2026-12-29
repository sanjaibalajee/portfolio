'use client'

import { useEffect, useRef } from 'react'
import type { Label, World } from '@/lib/ssn-world'
import type { Sight } from './sight'
import { useFrame, type Ticker } from './ticker'

const SLOTS = 14
/** As wide as somebody's name may get, in pixels. */
const WIDEST = 170
const LOOKS = { place: 'rgb(15 20 24/.78)', person: 'rgb(24 70 98/.8)', goal: '#ffcf4a' }

/** How often the choice of what to show is made again, in milliseconds. Between times the ones chosen just follow their places. */
const CHOOSE = 120
/** How often the buttons are looked at again, to keep names from sliding under them. Sooner when one comes, goes or changes its size. */
const MEASURE = 1000
/** Goes on whatever holds the buttons along the top. */
export const CORNER = { 'data-corner': '' }

type Box = { left: number; right: number; top: number; bottom: number }
type Slot = { text: string; half: number; kind: Label['kind'] | ''; x: number; y: number; fade: number }

/** Names of places and people, pinned over the view. The nearest win when two would overlap, and a building's name goes when another stands in front of it. */
export function Labels({ world, ticker }: { world: World; ticker: Ticker }) {
  /** Knows which names are behind a building. It isn't needed to walk in, so it comes down later. */
  const sight = useRef<Sight | null>(null)
  useEffect(() => {
    let gone = false
    import('./sight').then(from => {
      if (!gone) sight.current = from.createSight(world)
    }).catch(error => console.warn(error))
    return () => {
      gone = true
    }
  }, [world])
  const box = useRef<HTMLDivElement>(null)
  const size = useRef({ width: 0, height: 0 })
  const shown = useRef<Slot[]>(Array.from({ length: SLOTS }, () => ({ text: '', half: 0, kind: '', x: 0, y: 0, fade: 0 })))
  const chosen = useRef(0)
  const corners = useRef<{ at: number; boxes: Box[] }>({ at: 0, boxes: [] })

  useEffect(() => {
    const element = box.current
    if (!element) return
    const watcher = new ResizeObserver(([{ contentRect }]) => {
      size.current = { width: contentRect.width, height: contentRect.height }
    })
    watcher.observe(element)
    // A banner that has just come up mustn't have names over it while it is being noticed.
    const again = new ResizeObserver(() => {
      corners.current.at = 0
    })
    const inside = new MutationObserver(() => watchAll())
    const holders = [...document.querySelectorAll('[data-corner]')]
    const watchAll = () => {
      corners.current.at = 0
      again.disconnect()
      for (const holder of holders) for (const each of holder.children) again.observe(each)
    }
    for (const holder of holders) inside.observe(holder, { childList: true })
    watchAll()
    return () => {
      watcher.disconnect()
      again.disconnect()
      inside.disconnect()
    }
  }, [])

  const across = (label: Label, half: number) => Math.max(half + 6, Math.min(size.current.width - half - 6, label.x * size.current.width))
  /** `cut` takes it away at once, where fading out would leave it lying over a button. */
  const place = (i: number, x: number, y: number, fade: number, cut = false) => {
    const slot = shown.current[i]
    const { style } = box.current!.children[i] as HTMLElement
    if (Math.abs(slot.x - x) + Math.abs(slot.y - y) > 0.4) {
      slot.x = x
      slot.y = y
      style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`
    }
    if (Math.abs(slot.fade - fade) > 0.04 || (!fade && slot.fade)) {
      slot.fade = fade
      style.transitionDuration = cut ? '0s' : ''
      style.opacity = fade.toFixed(2)
    }
  }
  const measure = () => {
    const { left, top } = box.current!.getBoundingClientRect()
    corners.current.boxes = [...document.querySelectorAll('[data-corner] > *')].map(each => each.getBoundingClientRect()).filter(({ width, height }) => width > 24 && height > 0)
      .map(rect => ({ left: rect.left - left - 4, right: rect.right - left + 4, top: rect.top - top - 4, bottom: rect.bottom - top + 4 }))
  }
  /** What a label here would slide under. It hangs above its point, 21 px tall. */
  const under = (x: number, y: number, half: number) => corners.current.boxes.find(each => x + half > each.left && x - half < each.right && y > each.top && y - 21 < each.bottom)
  /** The way to class is never dropped: it waits just below the buttons. */
  const below = (x: number, y: number, half: number) => {
    for (let tries = 0, over = under(x, y, half); over && tries < 6; tries++, over = under(x, y, half)) y = over.bottom + 22
    return y
  }
  /** Too far off to be read is too far off to be shown. Nothing stays half faded. */
  const fadeOf = (label: Label) => Number(label.kind === 'goal' || label.near > 0.1)

  const choose = (labels: Label[]) => {
    const rank = (label: Label) => (label.kind === 'goal' ? 2 : label.near)
    labels.sort((a, b) => rank(b) - rank(a))
    let used = 0
    const now = performance.now()
    sight.current?.begin()
    for (const label of labels) {
      if (used === SLOTS) break
      if (label.kind === 'place' && sight.current?.hides(label.text, now)) continue
      const half = Math.min(label.text.length * 3.4 + 10, label.kind === 'person' ? WIDEST / 2 : Infinity)
      const x = across(label, half)
      const y = label.kind === 'goal' ? below(x, label.y * size.current.height, half) : label.y * size.current.height
      let free = label.kind === 'goal' || !under(x, y, half)
      for (let i = 0; i < used && free; i++) {
        const other = shown.current[i]
        free = Math.abs(other.x - x) > other.half + half || Math.abs(other.y - y) > 21
      }
      if (!free) continue
      const slot = shown.current[used]
      const element = box.current!.children[used] as HTMLElement
      if (slot.text !== label.text) element.textContent = slot.text = label.text
      slot.half = half
      if (slot.kind !== label.kind) {
        slot.kind = label.kind
        element.style.background = LOOKS[label.kind]
        element.style.color = label.kind === 'goal' ? '#0f1418' : '#fff'
        element.style.fontWeight = label.kind === 'goal' ? '600' : '400'
        element.style.maxWidth = label.kind === 'person' ? `${WIDEST}px` : ''
      }
      place(used++, x, y, fadeOf(label))
    }
    for (let i = used; i < SLOTS; i++) {
      const { x, y, half } = shown.current[i]
      shown.current[i].text = ''
      place(i, x, y, 0, !!under(x, y, half))
    }
  }

  useFrame(ticker, ({ labels }) => {
    if (!box.current || !size.current.width) return
    const now = performance.now()
    if (now - chosen.current > CHOOSE) {
      chosen.current = now
      if (now - corners.current.at > MEASURE) {
        corners.current.at = now
        measure()
      }
      return choose(labels)
    }
    shown.current.forEach((slot, i) => {
      if (!slot.text) return
      const label = labels.find(({ text, kind }) => kind === slot.kind && (kind === 'goal' || text === slot.text))
      if (label) {
        const [x, y] = [across(label, slot.half), label.y * size.current.height]
        if (label.kind === 'goal') place(i, x, below(x, y, slot.half), 1)
        else {
          const cut = !!under(x, y, slot.half)
          place(i, x, y, cut ? 0 : fadeOf(label), cut)
        }
      }
      else place(i, slot.x, slot.y, 0)
    })
  })

  return (
    <div ref={box} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {Array.from({ length: SLOTS }, (_, i) => (
        <span key={i} className="absolute left-0 top-0 overflow-hidden text-ellipsis whitespace-nowrap rounded px-2 py-0.5 text-[11px] opacity-0 transition-opacity duration-300 will-change-transform motion-reduce:transition-none" />
      ))}
    </div>
  )
}
