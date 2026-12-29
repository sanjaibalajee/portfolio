'use client'

import { useRef } from 'react'
import type { World } from '@/lib/ssn-world'
import { orderOf } from './read'
import { useFrame, type Ticker } from './ticker'
import { glass } from './ui'

/** The token in your hand while a shop makes what you paid for. */
export function Order({ world, ticker }: { world: World; ticker: Ticker }) {
  const line = useRef<HTMLParagraphElement>(null)
  useFrame(ticker, () => {
    const element = line.current
    if (!element) return
    const order = orderOf(world)
    if (element.hidden !== !order) element.hidden = !order
    if (!order) return
    const text = `token ${order.token} · ${order.text}${order.ready ? ' is ready' : ', being made'}`
    if (element.textContent !== text) element.textContent = text
    element.dataset.ready = String(order.ready)
  }, 250)
  return <p ref={line} hidden className={`max-w-full rounded-lg leading-snug [@media(max-height:480px)]:max-w-[208px] px-3 py-1.5 text-xs data-[ready=true]:text-[#ffcf4a] ${glass}`} />
}
