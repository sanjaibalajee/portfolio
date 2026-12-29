import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { savedStart, startLabel, STARTS, type StartId } from './start'
import { focus } from './ui'

const main = `min-h-12 touch-manipulation rounded-lg px-5 text-sm font-semibold transition-colors ${focus}`

type IntroProps = {
  state: 'asking' | 'loading' | 'ready' | 'none' | 'lost'
  /** The last try ended with the browser giving up on the whole page. */
  fell: boolean
  step: { done: number; text: string }
  friends: boolean
  onWalk: (start: StartId) => void
  onLate: () => void
  /** They have already said they want to go in. */
  eager: boolean
  you: string
  onChange: () => void
  onRetry: () => void
  onFlat: () => void
}

const unchanging = () => () => {}

/** Straight in, or a short list of other places to begin. */
function Ways({ onWalk, onLate }: Pick<IntroProps, 'onWalk' | 'onLate'>) {
  const [choosing, setChoosing] = useState<boolean | null>(null)
  const start = useSyncExternalStore(unchanging, savedStart, () => 'tower' as const)
  const first = useRef<HTMLButtonElement>(null)
  // Only when the buttons under the finger have just been swapped.
  useEffect(() => {
    if (choosing !== null) first.current?.focus({ preventScroll: true })
  }, [choosing])
  if (!choosing) {
    return (
      <div className="flex flex-wrap gap-2.5">
        <button type="button" onClick={() => onWalk(start)} className={`${main} bg-[#ffcf4a] text-neutral-950 hover:bg-[#ffdd80]`}>walk in{start !== 'tower' && `, ${startLabel(start)}`}</button>
        <button ref={first} type="button" onClick={() => setChoosing(true)} className={`${main} border border-white/40 bg-black/65 text-white hover:bg-black/75`}>start somewhere else</button>
      </div>
    )
  }
  const chip = `min-h-11 touch-manipulation rounded-lg border px-3.5 text-sm transition-colors hover:bg-black/75 ${focus}`
  return (
    <div role="group" aria-label="where to start" onKeyDown={event => event.key === 'Escape' && setChoosing(false)} className="flex flex-wrap gap-2">
      {STARTS.map(({ id, label }, i) => (
        <button key={id} ref={i ? undefined : first} type="button" aria-current={id === start || undefined} onClick={() => onWalk(id)} className={`${chip} bg-black/65 ${id === start ? 'border-[#ffcf4a]' : 'border-white/40'}`}>{label}</button>
      ))}
      <button type="button" onClick={onLate} className={`${chip} border-white/40 bg-black/65`}>i&apos;m late for class</button>
      <button type="button" onClick={() => setChoosing(false)} className={`${chip} border-transparent text-white/80`}>back</button>
    </div>
  )
}

/** The front page: what this is, how far along it is, and the way in. */
export function Intro({ state, fell, step, friends, eager, you, onChange, onWalk, onLate, onRetry, onFlat }: IntroProps) {
  const flat = <button type="button" onClick={onFlat} className={`${main} border border-white/40 bg-black/65 text-white hover:bg-black/75`}>flat map</button>
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/90 via-black/60 via-50% to-transparent pb-[calc(var(--bottom)+34px)] pl-[calc(var(--left)+4px)] pr-[var(--right)] md:pl-[calc(var(--left)+24px)]">
      <div className="max-w-xl [text-shadow:0_1px_3px_rgb(0_0_0/.75)]">
        <h1 className="text-[2rem] font-semibold leading-tight tracking-tight sm:text-5xl [@media(max-height:480px)]:text-3xl">ssn, 2021 to 2025</h1>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-white/90 [@media(max-height:480px)]:mt-1.5 [@media(max-height:480px)]:max-w-xl">
          my college in chennai, rebuilt to walk around in. cycle it, get rained on, find the coffee, and keep your attendance above 75%.
          {friends && <span className="mt-2 block text-[#ffcf4a]">someone sent you this link. they are already inside, probably late.</span>}
        </p>

        <div className="mt-6 min-h-28 [@media(max-height:480px)]:mt-3 [@media(max-height:480px)]:min-h-14">
          {state === 'asking' && (
            <div className="pointer-events-auto text-sm">
              <p>{fell ? 'last time this was too much for the browser. there is a lighter build, or a flat map.' : 'data saver is on, so the campus hasn\'t been fetched. it is a bit over half a megabyte.'}</p>
              <div className="mt-3 flex flex-wrap gap-2.5">
                <button type="button" onClick={onRetry} className={`${main} bg-[#ffcf4a] text-neutral-950 hover:bg-[#ffdd80]`}>{fell ? 'try the light one' : 'fetch it'}</button>
                {flat}
              </div>
            </div>
          )}
          {state === 'loading' && (
            <div className="max-w-72 pt-1">
              <div role="progressbar" aria-label="loading the campus" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(step.done * 100)} className="h-1 overflow-hidden rounded-full bg-white/20">
                <div className="h-full origin-left bg-[#ffcf4a] transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ transform: `scaleX(${step.done})` }} />
              </div>
              <p className="mt-3 text-xs text-white/80">{step.text}</p>
            </div>
          )}
          {(state === 'loading' || state === 'ready') && (
            <div className={`pointer-events-auto ${state === 'loading' ? 'mt-4' : ''}`}>
              {eager && state === 'loading' ? <p role="status" className="min-h-12 text-sm">right, in you go the moment it&apos;s built.</p> : (
                <Ways onWalk={onWalk} onLate={onLate} />
              )}
              <div className="mt-1.5 flex items-center gap-1 text-xs leading-snug text-white/80">
                <p>today you are: {you || '\u00a0'}</p>
                <button type="button" onClick={onChange} aria-label="change what you look like" className={`min-h-11 shrink-0 touch-manipulation px-2 text-[#ffcf4a] underline underline-offset-2 ${focus}`}>change</button>
              </div>
            </div>
          )}
          {state === 'none' && (
            <div role="status" className="pointer-events-auto max-w-md text-sm leading-relaxed text-white/90">
              <p>this one needs webgl 2, and your browser wouldn&apos;t start it. updating it, or turning on hardware acceleration, usually does the trick.</p>
              <p className="mb-3 mt-2 text-white/70">until then there is the flat map. same places, less weather.</p>
              {flat}
            </div>
          )}
          {state === 'lost' && (
            <div role="status" className="pointer-events-auto text-sm">
              <p>the campus stopped working. blame the hostel wifi, or the graphics card.</p>
              <div className="mt-3 flex flex-wrap gap-2.5">
                <button type="button" onClick={onRetry} className={`${main} bg-[#ffcf4a] text-neutral-950 hover:bg-[#ffdd80]`}>try again</button>
                {flat}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
