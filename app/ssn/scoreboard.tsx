'use client'

import { useRef, useState } from 'react'
import type { World } from '@/lib/ssn-world'
import { scoreOf } from './read'
import { useFrame, type Ticker } from './ticker'
import { glass } from './ui'

type Seen = { line: string; left: number | null; best: number }

/** The score while a game is on, and how hard you're about to hit it. */
export function Scoreboard({ world, ticker }: { world: World; ticker: Ticker }) {
  const [seen, setSeen] = useState<Seen | null>(null)
  const power = useRef<HTMLDivElement>(null)
  const last = useRef('')
  useFrame(ticker, () => {
    const now = scoreOf(world)
    const key = now ? `${now.line} ${now.left} ${now.best}` : ''
    if (key !== last.current) {
      last.current = key
      setSeen(now && { line: now.line, left: now.left, best: now.best })
    }
    if (power.current) power.current.style.transform = `scaleX(${Math.min(1, now?.power || 0)})`
  })
  if (!seen) return null
  return (
    <section aria-label="score" className={`w-full max-w-64 overflow-hidden rounded-xl text-sm ${glass}`}>
      <p className="px-4 pb-1 pt-2 text-center font-semibold tabular-nums">{seen.line}</p>
      <p className="px-4 pb-2 text-center text-xs text-white/75 tabular-nums">{seen.left !== null && `${seen.left} to go · `}best {seen.best}</p>
      <div className="h-1 bg-white/10"><div ref={power} className="h-full origin-left scale-x-0 bg-[#ffcf4a]" /></div>
    </section>
  )
}
