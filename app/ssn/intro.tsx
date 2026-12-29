import { useEffect, useEffectEvent, useId, useRef, useState, useSyncExternalStore } from 'react'
import { nameOf } from '@/lib/ssn-live/protocol'
import { savedCalled, savedName, saveCalled } from '@/lib/ssn-world/my-name'
import { pressedEarly } from './first-tap'
import { coveredBy } from './social-read'
import { campusGuideUrl, githubUrl } from '@/lib/site'
import { savedStart, startLabel, STARTS, type StartId } from './start'
import { focus } from './ui'

const main = `min-h-12 touch-manipulation rounded-lg px-5 text-sm font-semibold transition-colors ${focus}`

/** With large text on, the words grow up to where the way in would leave the screen. */
const ROOMY = '[--spacing:min(0.25rem,5px)] [--text-xs:min(0.75rem,19px)] [--text-sm:min(0.875rem,22px)] [--text-base:min(1rem,24px)] [--text-5xl:min(3rem,64px)] sm:[@media(max-height:640px)]:[--spacing:min(0.25rem,4px)] sm:[@media(max-height:640px)]:[--text-xs:min(0.75rem,16px)] sm:[@media(max-height:640px)]:[--text-sm:min(0.875rem,18px)] sm:[@media(max-height:640px)]:[--text-base:min(1rem,18px)] sm:[@media(max-height:640px)]:[--text-5xl:min(3rem,48px)] max-sm:[--spacing:min(0.25rem,4.5px)] max-sm:[--text-xs:min(0.75rem,15px)] max-sm:[--text-sm:min(0.875rem,17px)] max-sm:[--text-base:min(1rem,19px)] [@media(max-height:480px)]:[--spacing:min(0.25rem,4px)]! [@media(max-height:480px)]:[--text-xs:min(0.75rem,14px)]! [@media(max-height:480px)]:[--text-sm:min(0.875rem,16px)]! [@media(max-height:480px)]:[--text-base:min(1rem,18px)]! [@media(max-height:480px)]:[--text-3xl:min(1.875rem,34px)]'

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

type Judge = typeof import('./name-rules').judge
let fetched: Judge | null = null

/** What they are typing as a name. Left empty or refused, they go by the made-up one. */
function useNameBox() {
  const [draft, setDraft] = useState<string | null>(null)
  const [judge, setJudge] = useState<{ it: Judge } | null>(() => fetched && { it: fetched })
  const [typing, setTyping] = useState(false)
  const saved = useSyncExternalStore(unchanging, savedCalled, () => '')
  const madeUp = useSyncExternalStore(unchanging, () => nameOf(savedName()), () => '')
  const text = draft ?? saved
  const verdict = judge?.it(text)
  const keep = () => {
    if (draft === null) return
    // Without the rules yet, it is judged on the way in.
    saveCalled(verdict ? verdict.called : text.trim())
    if (verdict && !verdict.flaw) setDraft(null)
  }
  return {
    keep, madeUp, typing,
    // Nobody has finished typing at one letter.
    says: verdict?.flaw && !(typing && verdict.flaw === 'short') ? `${verdict.says} for now you're ${madeUp}.` : '',
    input: {
      value: text,
      placeholder: madeUp,
      onChange: (event: React.ChangeEvent<HTMLInputElement>) => setDraft(event.target.value),
      onFocus() {
        setTyping(true)
        if (!judge) import('./name-rules').then(rules => setJudge({ it: (fetched = rules.judge) }), () => {})
      },
      onBlur() {
        setTyping(false)
        keep()
      },
    },
  }
}

const watchView = (changed: () => void) => {
  const view = window.visualViewport
  view?.addEventListener('resize', changed)
  view?.addEventListener('scroll', changed)
  return () => {
    view?.removeEventListener('resize', changed)
    view?.removeEventListener('scroll', changed)
  }
}

/** Your name and straight in, or a short list of other places to begin. */
function Ways({ onWalk, onLate, box, tight }: Pick<IntroProps, 'onWalk' | 'onLate'> & { box: ReturnType<typeof useNameBox>; tight: boolean }) {
  const { keep, says, input } = box
  const id = useId()
  const [choosing, setChoosing] = useState<boolean | null>(null)
  const start = useSyncExternalStore(unchanging, savedStart, () => 'tower' as const)
  const first = useRef<HTMLButtonElement>(null)
  const name = useRef<HTMLInputElement>(null)
  const early = useEffectEvent(() => {
    if (!pressedEarly()) return
    // Whatever they had typed by then. It is judged on the way in.
    const typed = name.current?.value.trim()
    if (typed) saveCalled(typed)
    onWalk(savedStart())
  })
  useEffect(() => early(), [])
  // Only when the buttons under the finger have just been swapped.
  useEffect(() => {
    if (choosing !== null) first.current?.focus({ preventScroll: true })
  }, [choosing])
  if (!choosing) {
    return (
      <form method="dialog" className="flex flex-wrap gap-x-2.5 gap-y-2" onSubmit={event => {
        event.preventDefault()
        keep()
        onWalk(start)
      }}>
        <p className="w-full text-xs leading-snug">
          <label htmlFor={id} className="font-semibold">your name</label>
          <span id={`${id}-note`} role="status" className={`ml-2 ${says ? 'text-[#ffcf4a]' : 'text-white/80'}`}>{says || 'everyone here sees it, crows too.'}</span>
        </p>
        <input ref={name} {...input} id={id} aria-describedby={`${id}-note`} aria-invalid={!!says} maxLength={120} enterKeyHint="go" autoComplete="off" autoCapitalize="words" autoCorrect="off" spellCheck={false}
          className={`min-h-12 min-w-0 flex-[1_1_min(9rem,144px)] rounded-lg border border-white/40 bg-black/65 px-3.5 text-base text-white placeholder:text-white/60 ${focus}`} />
        {/* It must not take the focus: the keyboard would go, and the button would move from under the finger. */}
        <button type="submit" onMouseDown={event => event.preventDefault()} className={`${main} bg-[#ffcf4a] text-neutral-950 hover:bg-[#ffdd80]`}>walk in{start !== 'tower' && `, ${startLabel(start)}`}</button>
        {!tight && <button ref={first} type="button" onClick={() => setChoosing(true)} className={`${main} border border-white/40 bg-black/65 text-white hover:bg-black/75`}>start somewhere else</button>}
      </form>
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
  const box = useNameBox()
  // A phone's keyboard comes up over the page, and the way in has to stay above it.
  const covered = useSyncExternalStore(watchView, () => coveredBy(window.innerHeight, window.visualViewport), () => 0)
  const tight = covered > 0 && box.typing
  const flat = <button type="button" onClick={onFlat} className={`${main} border border-white/40 bg-black/65 text-white hover:bg-black/75`}>flat map</button>
  return (
    <div className={`${ROOMY} pointer-events-none absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/90 via-black/60 via-50% to-transparent pb-[calc(var(--bottom)+34px)] pt-[calc(var(--top)+36px+min(1rem,28px))] pl-[calc(var(--left)+4px)] pr-[var(--right)] md:pl-[calc(var(--left)+24px)]`} style={{ paddingBottom: tight ? covered + 12 : undefined }}>
      {/* What still does not fit scrolls, rather than going under the way back. The margins leave room for the focus rings. */}
      <div className="pointer-events-auto -mx-1 -mb-1 min-h-0 max-w-xl overflow-y-auto overscroll-contain px-1 pb-1 [scrollbar-width:none] [text-shadow:0_1px_3px_rgb(0_0_0/.75)]">
        <h1 className={`text-[min(2rem,34px)] font-semibold leading-tight tracking-tight sm:text-5xl [@media(max-height:480px)]:text-3xl ${tight ? '[@media(max-height:480px)]:hidden' : ''}`}>ssn, 2021 to 2025</h1>
        <p className={`mt-3 max-w-md text-sm leading-relaxed text-white/90 [@media(max-height:300px)]:hidden [@media(max-height:480px)]:mt-1 [@media(max-height:480px)]:max-w-xl [@media(max-height:480px)]:leading-snug ${tight ? 'hidden' : ''}`}>
          i&apos;m <a href={githubUrl} target="_blank" rel="noopener" className={`rounded-sm font-semibold text-[#ffcf4a] underline underline-offset-2 in-data-[hands=touch]:py-3 ${focus}`}>sanjai balajee</a>, and this is my college in chennai, rebuilt to walk around in. cycle it, get rained on, find the coffee, and keep your attendance above 75%.
          {friends && <span className="mt-2 block text-[#ffcf4a]">someone sent you this link. they are already inside, probably late.</span>}
        </p>

        <div className={`${tight ? 'mt-3' : 'mt-6 min-h-28'} [@media(max-height:480px)]:mt-2 [@media(max-height:480px)]:min-h-14`}>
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
            <div className="max-w-72 pt-1 [@media(max-height:480px)]:flex [@media(max-height:480px)]:max-w-96 [@media(max-height:480px)]:items-center [@media(max-height:480px)]:gap-3 [@media(max-height:480px)]:pt-0">
              <div role="progressbar" aria-label="loading the campus" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(step.done * 100)} className="h-1 overflow-hidden rounded-full bg-white/20 [@media(max-height:480px)]:w-40 [@media(max-height:480px)]:shrink-0">
                <div className="h-full origin-left bg-[#ffcf4a] transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ transform: `scaleX(${step.done})` }} />
              </div>
              <p className="mt-3 text-xs text-white/80 [@media(max-height:480px)]:mt-0">{step.text}</p>
            </div>
          )}
          {(state === 'loading' || state === 'ready') && (
            <div className={`pointer-events-auto ${state === 'loading' ? 'mt-4 [@media(max-height:480px)]:mt-1' : ''}`}>
              {eager && state === 'loading' ? <p role="status" className="min-h-12 text-sm">right, in you go the moment it&apos;s built.</p> : (
                <Ways onWalk={onWalk} onLate={onLate} box={box} tight={tight} />
              )}
              <div className={`mt-1.5 flex items-center gap-1 text-xs [@media(max-height:480px)]:-mb-1 [@media(max-height:480px)]:mt-0 leading-snug text-white/80 ${tight ? 'hidden' : ''}`}>
                <p>today you are: {you || '\u00a0'}</p>
                <button type="button" onClick={onChange} aria-label="change what you look like" className={`min-h-11 shrink-0 touch-manipulation px-2 text-[#ffcf4a] underline underline-offset-2 ${focus}`}>change</button>
              </div>
              {/* The first thing to go when there is no height for it: the menu has it too. */}
              <p className={`text-xs leading-snug text-white/80 [@media(max-height:640px)]:hidden ${tight ? 'hidden' : ''}`}>
                went here too?<a href={campusGuideUrl} target="_blank" rel="noopener" className={`inline-flex min-h-11 touch-manipulation items-center px-2 text-[#ffcf4a] underline underline-offset-2 ${focus}`}>help build it</a>
              </p>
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
