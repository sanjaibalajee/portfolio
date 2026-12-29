'use client'

import { useRef } from 'react'
import type { World } from '@/lib/ssn-world'
import { hourOfDay } from './format'
import { coinsOf, companyOf, weatherOf } from './read'
import { useFrame, type Ticker } from './ticker'

/** The time and weather on campus, and who else is around. */
export function Status({ world, ticker }: { world: World; ticker: Ticker }) {
  const top = useRef<HTMLSpanElement>(null)
  const bottom = useRef<HTMLSpanElement>(null)
  /** When the others were last here, or when we began to look for them. */
  const seen = useRef({ at: 0, together: false })

  useFrame(ticker, () => {
    const write = (element: HTMLElement | null, text: string) => {
      if (element && element.textContent !== text) element.textContent = text
    }
    const { celsius, words } = weatherOf(world)
    const { status, online } = companyOf(world)
    const coins = coinsOf(world)
    const now = performance.now()
    if (status === 'on' || !seen.current.at) seen.current = { at: now, together: status === 'on' }
    // It goes on trying, but there is no need to go on about it.
    const waiting = now - seen.current.at < (seen.current.together ? 60_000 : 8_000)
    const company = !waiting ? 'just you' : { off: 'just you', connecting: seen.current.together ? 'reconnecting' : 'connecting', lost: seen.current.together ? 'reconnecting' : 'connecting', on: online > 1 ? `${online} here` : 'just you' }[status]
    write(top.current, `${hourOfDay(world.stage.air.hour)}${celsius === null ? '' : ` · ${Math.round(celsius)}°c`}`)
    // Where it is too narrow for one line it breaks between two of these, never inside one.
    const items = [...(coins === null ? [] : [`${coins} coins`]), company, words].map(item => item.replaceAll(' ', '\u00a0'))
    write(bottom.current, items.join('\u00a0· '))
  }, 400)

  return (
    <p className="text-xs max-[380px]:text-[11px] [@media(max-height:480px)]:text-[11px] [@media(min-width:400px)]:min-w-[min(8rem,128px)] leading-[1.45] tabular-nums">
      <span ref={top} className="block font-semibold">&nbsp;</span>
      <span ref={bottom} className="block text-white/80">&nbsp;</span>
    </p>
  )
}
