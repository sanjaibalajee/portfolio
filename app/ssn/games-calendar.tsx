'use client'

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { clockWords, dateOf, dayOf, eventsAt, festivalOn, isExamWeek, nextFestival, nextFew, whenWords, WORDS } from '@/lib/ssn-world/festival-calendar'
import { onTelling, setTelling, wantsTelling } from '@/lib/ssn-world/festival-tell'
import { keepsakesOf, REWARD } from '@/lib/ssn-world/games-keepsakes'
import type { SheetProps } from './panels'
import { focus, Toggle } from './ui'

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const SHOWN = 6
const LOOK_EVERY = 5000

const dateWords = (day: number) => {
  const { month, date } = dateOf(day)
  return `${date} ${MONTHS[month - 1]}`
}
const inDays = (days: number) => (days === 1 ? 'tomorrow' : `in ${days} days`)

/** What the campus is dressed for, or how long until it next is. */
function season(day: number) {
  const [feast, next] = [festivalOn(day), nextFestival(day)]
  const coming = next && next.id !== feast?.id ? `next: ${next.name}, ${dateWords(next.day)}, ${inDays(next.day - day)}.` : ''
  const now = feast ? `the campus is dressed for ${feast.name}.` : isExamWeek(day) ? 'it is exam week. whisper.' : ''
  return [now, coming].filter(Boolean).join(' ')
}

/** What is on and what is next, today's small task, and whatever has been kept. */
export default function Calendar({ world }: SheetProps) {
  const { stage } = world
  const [now, setNow] = useState(() => stage.now())
  const kept = useMemo(() => keepsakesOf(stage), [stage])
  const { have, missing, visits, tasks, task, done, finished } = useSyncExternalStore(kept.on, kept.view, kept.view)
  const telling = useSyncExternalStore(onTelling, wantsTelling, wantsTelling)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(stage.now()), LOOK_EVERY)
    return () => window.clearInterval(timer)
  }, [stage])

  const day = dayOf(now)
  const events = [...eventsAt(now), ...nextFew(now, SHOWN)].slice(0, SHOWN)
  const far = finished ? 1 : done / task.of
  return (
    <div className="grid grid-cols-1 gap-5 text-sm leading-snug">
      <section aria-labelledby="ssn-calendar-on">
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <h3 id="ssn-calendar-on" className="text-white/65">what&apos;s on</h3>
          <p className="text-xs text-white/65 tabular-nums">{clockWords(now)} in chennai</p>
        </div>
        <ul>
          {events.map(event => {
            const when = whenWords(event, now)
            return (
              <li key={event.id} className="flex items-baseline gap-3 border-b border-white/10 py-2">
                <p className="min-w-0 flex-1"><span className="font-semibold">{WORDS[event.kind](event).name}</span><span className="block text-xs text-white/65">{event.where}</span></p>
                <p className={`shrink-0 text-right tabular-nums ${when === 'now' ? 'font-semibold text-[#ffcf4a]' : 'text-white/75'}`}>{when}</p>
              </li>
            )
          })}
        </ul>
        <p className="mt-2 text-xs leading-relaxed text-white/75">{season(day)}</p>
        <div className="mt-1"><Toggle label="tell me when something is about to start" checked={telling} onChange={setTelling} /></div>
      </section>

      <section aria-labelledby="ssn-calendar-task">
        <h3 id="ssn-calendar-task" className="mb-1 text-white/65">today&apos;s small task</h3>
        <p className={finished ? 'text-white/65 line-through' : ''}>{task.text}.</p>
        {(task.of > 1 || finished) && (
          <div role="progressbar" aria-label={task.text} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(far * 100)} className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/15">
            <span className="block h-full origin-left bg-[#ffcf4a]" style={{ transform: `scaleX(${far})` }} />
          </div>
        )}
        <p className="mt-1.5 text-xs text-white/75">
          {finished ? `done. ${REWARD} coins, already in your pocket. another one tomorrow.` : task.of > 1 ? `${Math.floor(done)} of ${task.of} ${task.unit}`.trim() : `worth ${REWARD} coins. no hurry.`}
        </p>
        <p className="mt-1 text-xs text-white/65">
          {visits > 1 ? `${visits} days on campus` : 'your first day on campus'}{tasks > 0 && `, ${tasks} small task${tasks > 1 ? 's' : ''} done`}. days off are fine.
        </p>
      </section>

      <section aria-labelledby="ssn-calendar-kept">
        <h3 id="ssn-calendar-kept" className="mb-1 text-white/65">things you kept <span className="tabular-nums">{have.length}/{have.length + missing.length}</span></h3>
        {have.length > 0
          ? (
            <ul>
              {have.map(({ id, name, day: since }) => (
                <li key={id} className="flex items-baseline gap-3 border-b border-white/10 py-1.5"><span className="min-w-0 flex-1">{name}</span><span className="shrink-0 text-xs text-white/65">{dateWords(since)}</span></li>
              ))}
            </ul>
          )
          : <p className="text-white/75">nothing yet. most of these turn up by themselves.</p>}
        {missing.length > 0 && (
          <details className="mt-1">
            <summary className={`flex min-h-11 cursor-pointer touch-manipulation items-center rounded ${focus}`}>still out there <span aria-hidden="true" className="ml-1.5 text-white/65">▾</span></summary>
            <ul>
              {missing.map(({ id, name, how }) => <li key={id} className="border-b border-white/10 py-1.5">{name}<span className="block text-xs text-white/65">{how}</span></li>)}
            </ul>
          </details>
        )}
        <p className="mt-2 text-xs leading-relaxed text-white/65">kept in this browser only, and shown on a shelf in the hostel room.</p>
      </section>
    </div>
  )
}
