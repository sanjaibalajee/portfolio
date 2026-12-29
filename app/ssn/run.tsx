'use client'

import { useRef, useState } from 'react'
import { ArrowUp, X } from 'lucide-react'
import type { World } from '@/lib/ssn-world'
import { GRACE, PASS, SEMESTERS, type Mark, type Result } from '@/lib/ssn-world/semester'
import { clockTime } from './format'
import { runOf } from './read'
import { useFrame, type Ticker } from './ticker'
import { focus, glass, Key, letGo } from './ui'

const MARKS: Record<Mark, { letter: string; colour: string }> = {
  present: { letter: 'p', colour: 'bg-[#7fdc9a] text-neutral-950' },
  late: { letter: 'l', colour: 'bg-[#ffcf4a] text-neutral-950' },
  od: { letter: 'od', colour: 'bg-[#7fd0ff] text-neutral-950' },
  absent: { letter: 'a', colour: 'bg-[#ff8b7b] text-neutral-950' },
}

function Register({ marks, now }: { marks: Mark[]; now: number }) {
  return (
    <ol className="flex gap-0.5 min-[481px]:gap-1" aria-label="attendance register">
      {SEMESTERS[0].map((_, i) => {
        const mark = marks[i]
        return (
          <li key={i} aria-label={mark ?? (i === now ? 'this class' : 'to come')}
            className={`grid h-5 min-w-5 place-items-center rounded-[3px] px-0.5 text-[11px] font-semibold leading-none ${mark ? MARKS[mark].colour : i === now ? 'border border-[#ffcf4a]' : 'border border-white/25'}`}>
            {mark ? MARKS[mark].letter : ''}
          </li>
        )
      })}
    </ol>
  )
}

type Seen = { index: number; subject: string; room: string; phase: string; attendance: number; slip: boolean; marks: Mark[] }

/** The class you are meant to be in, and how long you have. The clock and arrow move without React. */
export function RunBar({ world, ticker, onDrop }: { world: World; ticker: Ticker; onDrop: () => void }) {
  const [seen, setSeen] = useState<Seen | null>(null)
  const clock = useRef<HTMLSpanElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const arrow = useRef<HTMLSpanElement>(null)
  const last = useRef('')

  useFrame(ticker, ({ position, heading }) => {
    const run = runOf(world)
    const key = run ? `${run.index} ${run.phase} ${run.attendance} ${run.slip}` : ''
    if (key !== last.current) {
      last.current = key
      setSeen(run && {
        index: run.index, subject: run.subject, room: run.room.name, phase: run.phase,
        attendance: run.attendance, slip: run.slip, marks: [...run.marks],
      })
    }
    if (!run) return
    const late = run.left <= 0
    const left = late ? GRACE + run.left : run.left
    if (clock.current) {
      const text = String(Math.max(0, Math.ceil(left)))
      if (clock.current.textContent !== text) clock.current.textContent = text
    }
    if (bar.current) bar.current.style.transform = `scaleX(${Math.max(0, Math.min(1, left / (late ? GRACE : run.limit)))})`
    if (arrow.current) {
      const [x, z] = run.room.at
      arrow.current.style.transform = `rotate(${Math.atan2(x - position[0], position[1] - z) - heading}rad)`
    }
  })
  if (!seen) return null

  const { index, subject, room, phase, attendance, slip, marks } = seen
  const urgent = phase === 'late'
  const short = attendance < PASS
  return (
    <section aria-label="current class" className={`pointer-events-auto w-full max-w-88 overflow-hidden rounded-xl text-sm ${glass}`}>
      <div className="flex items-center gap-x-3 gap-y-1.5 px-3 pb-2 pt-2.5 max-[720px]:flex-wrap">
        <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-[#ffcf4a] text-neutral-950">
          <span ref={arrow} className="grid"><ArrowUp size={18} strokeWidth={2.5} /></span>
        </span>
        <div className="min-w-0 flex-1 leading-snug max-[720px]:order-last max-[720px]:basis-full">
          <p className="truncate font-semibold">{subject}</p>
          <p className="truncate text-xs text-white/75">{phase === 'break' ? 'next class shortly' : urgent ? 'they are taking attendance' : room}</p>
        </div>
        <p className={`text-2xl font-semibold max-[720px]:flex-1 tabular-nums leading-none ${urgent ? 'text-[#ff8b7b]' : ''} ${phase === 'break' ? 'opacity-30' : ''}`}>
          <span ref={clock} /><span className="text-xs font-normal opacity-70">s</span>
        </p>
        <button type="button" onClick={event => {
          letGo(event)
          onDrop()
        }} aria-label="drop the semester" aria-keyshortcuts="X" title="drop the semester (x)" className={`-my-2 -mr-2.5 grid size-11 shrink-0 touch-manipulation place-items-center rounded-md text-white/70 hover:bg-white/10 hover:text-white ${focus}`}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="h-0.5 bg-white/15"><div ref={bar} className={`h-full origin-left ${urgent ? 'bg-[#ff8b7b]' : 'bg-[#ffcf4a]'}`} /></div>
      <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
        <Register marks={marks} now={index} />
        <p className={`whitespace-nowrap ${short ? 'text-[#ff9d8f]' : 'text-white/85'}`}>{slip && <span className="mr-2 rounded-sm bg-[#7fd0ff] px-1 font-semibold text-neutral-950">od<span className="max-[720px]:sr-only"> slip</span></span>}{attendance}%{short && ' short'}</p>
      </div>
    </section>
  )
}

/** The grade card, after five classes. It stays to one side and never stops you walking. */
export function ResultCard({ result, best, onNext, onClose }: { result: Result; best: boolean; onNext: () => void; onClose: () => void }) {
  const row = 'flex items-baseline justify-between gap-4 border-b border-dashed border-neutral-400/60 py-1.5'
  const next = (result.semester + 1) % SEMESTERS.length
  return (
    <section aria-label={`semester ${result.semester + 1} result`} className="pointer-events-auto w-full max-w-80 rounded-md bg-[#f6f2e7] p-4 text-sm text-neutral-900 shadow-[0_8px_30px_rgb(0_0_0/.35)]">
      <div className="flex items-start justify-between gap-4">
        <h2 className="font-semibold">semester {result.semester + 1}, statement of marks</h2>
        <button type="button" onClick={onClose} aria-label="close the result" className="-mr-3 -mt-3 grid size-11 shrink-0 touch-manipulation place-items-center rounded-md hover:bg-black/10 focus-visible:outline-2 focus-visible:outline-neutral-900"><X size={16} aria-hidden="true" /></button>
      </div>
      <dl className="mt-2">
        <div className={row}><dt>attendance</dt><dd className={`text-xl font-semibold tabular-nums ${result.attendance < PASS ? 'text-[#a5321f]' : ''}`}>{result.attendance}%</dd></div>
        <div className={row}><dt>time</dt><dd className="tabular-nums">{clockTime(result.time)}</dd></div>
        <div className={row}><dt>for the board</dt><dd className="text-right tabular-nums">{result.score === null ? 'not eligible' : <>{clockTime(result.score)}{best && ' · your best'}</>}</dd></div>
      </dl>
      <div className="mt-3"><Register marks={result.marks} now={-1} /></div>
      <p className="mt-3 leading-relaxed">{result.verdict}</p>
      <button type="button" onClick={onNext} className="mt-3 min-h-11 w-full touch-manipulation rounded-md bg-neutral-900 px-3 text-white transition-colors hover:bg-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900">
        {next ? `on to semester ${next + 1}` : 'do it all again'} <span className="pointer-coarse:hidden"><Key>t</Key></span>
      </button>
    </section>
  )
}
