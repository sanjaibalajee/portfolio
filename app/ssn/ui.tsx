import type { LucideIcon } from 'lucide-react'
import type { KeyId } from '@/lib/ssn-world/controls-keys'
import type { View } from '@/lib/ssn-world/stage'
import { Cap, CapInline, useCap } from './keys'
import { VIEW_NAMES, VIEW_NOTES } from './settings'

/*
 * How to add a panel (music, outfit, people, games) to the campus page.
 * 1. Write the inside of it: a client component, the default export of app/ssn/<yours>.tsx, taking `SheetProps` from panels.ts:
 *      export default function Music({ world, social, close, open }: SheetProps) { … }
 * 2. Add one entry to PANELS in panels.ts, and touch nothing else there:
 *      { id: 'music', label: 'jukebox', key: 'j', icon: JukeboxIcon, load: () => import('./music'), badge: watchSongs },
 *    `icon` is an svg component in currentColor taking `size`. Keep it and `badge` in a small file of their own (music-badge.tsx):
 *    those load with the page, while the panel itself is only fetched when someone opens it.
 * 3. That is all. The shell gives you the dock button, the frame, the title and close button, scrolling, Esc, focus kept inside
 *    and handed back, and a calm message if your component throws. It comes from below on a phone and sits on the right otherwise.
 *    Don't draw your own dialog, title or fixed boxes. Start with a control people want first: it gets the focus.
 * Only one panel is ever open. Opening one stops the walking; closing it gives it back. Keys typed inside never reach the game.
 * From the world (a prompt at the jukebox, say): window.dispatchEvent(new CustomEvent('ssn-open', { detail: 'music' })).
 * `social` can be null, and any part of `world` may have failed to start: check before using, and still show something.
 * Your component goes away when closed, so anything that must carry on (a song) lives in lib/ssn-world or a module, not in state.
 * A passing remark goes through world.stage.bus.emit('say', { text, tone }), not a box of your own.
 * The visitor's own look: myAvatar(), wearAvatar(avatar) and onAvatar(listener) in me.ts. Saving and telling the server are done there.
 * Pieces to share, all below: Choice (pick one of a few), Toggle (on or off), Key, IconButton, `button.main` and `button.quiet`,
 * `focus` for outlines, `glass` for anything over the 3d view. Yellow #ffcf4a is for the one main thing. Touch targets are 44 px,
 * text at least 12 px. A button is words, or an icon with its word; an icon alone only where everyone knows it (close, zoom, back).
 * Every setting has a plain name and one line saying what it does, and the page says at once what a press did.
 * Words are lower case, short and dry. Test at 360x640, 640x360 and 1440x900, by keyboard and by touch.
 */

export const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffcf4a]'
/** Blur is lovely and expensive, so phones and the light setting get a more solid background instead. */
export const glass = 'border border-white/15 bg-[#0f1418]/85 text-white shadow-[0_2px_12px_rgb(0_0_0/.25)] pointer-fine:bg-[#0f1418]/75 pointer-fine:backdrop-blur-md [[data-light]_&]:bg-[#0f1418]/85 [[data-light]_&]:backdrop-blur-none'

/** With large text on, what lies over the view grows too, up to where it would push the next thing off the screen. */
export const ROOMY = '[--spacing:min(0.25rem,5px)] [--text-sm:min(0.875rem,20px)] [--text-xs:min(0.75rem,18px)] [--text-2xl:min(1.5rem,32px)] [@media(max-height:640px)]:[--spacing:min(0.25rem,4px)] [@media(max-height:640px)]:[--text-sm:min(0.875rem,18px)] [@media(max-height:640px)]:[--text-xs:min(0.75rem,16px)] in-data-[hands=touch]:[--spacing:min(0.25rem,5px)] in-data-[hands=touch]:[--text-sm:min(0.875rem,18px)] in-data-[hands=touch]:[--text-xs:min(0.75rem,16px)] in-data-[hands=touch]:[--text-2xl:min(1.5rem,28px)] [@media(max-height:480px)]:[--spacing:min(0.25rem,4px)]! [@media(max-height:480px)]:[--text-sm:min(0.875rem,16px)]! [@media(max-height:480px)]:[--text-xs:min(0.75rem,14px)]! [@media(max-height:480px)]:[--text-2xl:min(1.5rem,24px)]!'
/** The same for panels. Their words grow further, since a panel scrolls, but the gaps round them don't, or there would be no room left to read in. */
export const ROOMY_PANEL = '[--spacing:min(0.25rem,4.5px)] [@media(max-width:1000px)]:[--text-sm:min(0.875rem,24px)] [@media(max-width:1000px)]:[--text-xs:min(0.75rem,20px)] [@media(max-width:1000px)]:[--text-base:min(1rem,24px)] [@media(max-height:480px)]:[--spacing:min(0.25rem,4px)]! [@media(max-height:480px)]:[--text-sm:min(0.875rem,20px)]! [@media(max-height:480px)]:[--text-xs:min(0.75rem,17px)]! [@media(max-height:480px)]:[--text-base:min(1rem,20px)]!'

const base = `min-h-11 touch-manipulation rounded-lg px-4 font-semibold transition-colors disabled:opacity-50 ${focus}`
export const button = {
  main: `${base} bg-[#ffcf4a] text-neutral-950 hover:bg-[#ffdd80]`,
  quiet: `${base} border border-white/30 text-white hover:bg-white/10`,
}

/** Hands the keyboard back to the world after a mouse or thumb press, or space would press the button again. */
export const letGo = (event: React.MouseEvent<HTMLElement>) => {
  if (event.detail) event.currentTarget.blur()
}

type IconButtonProps = {
  icon: LucideIcon
  label: string
  /** Draws the label as words too: beside the icon, and under it for thumbs. Leave it off only for icons everyone knows. */
  words?: boolean
  /** The key that does the same, from the table in controls-keys.ts. It is drawn on the button. */
  cap?: KeyId
  pressed?: boolean
  className?: string
  onPress: () => void
}

const BARE = 'grid size-[44px] place-items-center pointer-fine:size-[40px]'
/** Beside the icon where a desktop has the room for a whole row of them, under it for thumbs. */
const WORDED = 'grid h-11 min-w-11 grid-flow-col place-items-center content-center gap-1.5 px-2.5 text-xs font-semibold leading-none pointer-fine:h-10 pointer-fine:min-w-10 in-data-[hands=touch]:h-[44px] in-data-[hands=touch]:min-w-[44px] in-data-[hands=touch]:grid-flow-row in-data-[hands=touch]:gap-1 in-data-[hands=touch]:px-1 in-data-[hands=touch]:text-[min(0.75rem,13px)]'

export function IconButton({ icon: Icon, label, words, cap, pressed, className = '', onPress }: IconButtonProps) {
  const key = useCap(cap ?? 'menu')
  return (
    <button
      type="button" aria-label={label} aria-pressed={pressed} aria-keyshortcuts={cap && key} title={cap && key ? `${label} (${key})` : label}
      onClick={event => {
        letGo(event)
        onPress()
      }}
      className={`pointer-events-auto relative touch-manipulation rounded-lg transition-colors hover:bg-black/85 ${words ? WORDED : BARE} ${glass} ${focus} ${pressed ? 'text-[#ffcf4a]' : ''} ${className}`}
    >
      <Icon size={words ? 17 : 18} strokeWidth={1.75} aria-hidden="true" />
      {words && <span className="hidden min-[480px]:inline in-data-[hands=touch]:inline">{label}</span>}
      {cap && <Cap id={cap} />}
    </button>
  )
}

/** Says which view this is; pressing it moves on to the next. `inline` puts its key beside the words, as on the buttons next to it. */
export function ViewButton({ view, inline = false, onPress }: { view: View; inline?: boolean; onPress: () => void }) {
  return (
    <button type="button" aria-label={`view: ${VIEW_NAMES[view]}, ${VIEW_NOTES[view]}. change it`} aria-keyshortcuts="V" title={`${VIEW_NAMES[view]}, ${VIEW_NOTES[view]}`}
      onClick={event => {
        letGo(event)
        onPress()
      }}
      className={`pointer-events-auto relative min-w-16 touch-manipulation whitespace-nowrap rounded-lg font-semibold transition-colors hover:bg-black/85 ${inline ? 'min-h-11 px-4' : 'h-11 px-2.5 text-xs pointer-coarse:min-w-14 pointer-coarse:px-1 pointer-fine:h-10'} ${glass} ${focus}`}>
      <span className="mr-1.5 font-normal">view</span>{VIEW_NAMES[view]}
      {inline ? <span className="ml-2 inline-grid empty:hidden"><CapInline id="view" /></span> : <Cap id="view" />}
    </button>
  )
}

export const Key = ({ children }: { children: React.ReactNode }) => (
  <kbd className="inline-grid min-w-5 place-items-center rounded border border-white/30 bg-white/10 px-1 text-[11px] leading-[18px]">{children}</kbd>
)

type ChoiceProps<T extends string> = {
  name: string
  label: string
  /** One line under the name: what choosing here changes. */
  hint?: string
  options: readonly T[]
  names?: Record<T, string>
  /** A few words under each option, saying what it is. */
  notes?: Partial<Record<T, string>>
  value: T
  onChange: (value: T) => void
}

/** One choice out of a few, as a row of radio buttons. */
export function Choice<T extends string>({ name, label, hint, options, names, notes, value, onChange }: ChoiceProps<T>) {
  return (
    <fieldset className="min-w-0">
      <legend className={hint ? 'font-semibold' : 'mb-2 text-white/65'}>{label}</legend>
      {hint && <p className="mb-2 text-xs leading-snug text-white/65">{hint}</p>}
      <div className={notes ? 'grid grid-cols-2 gap-1.5 sm:grid-cols-4' : 'flex flex-wrap gap-1.5'}>
        {options.map(option => (
          <label key={option} className="grid min-h-11 cursor-pointer touch-manipulation content-center rounded-md border border-white/20 px-3 py-1.5 leading-tight transition-colors hover:bg-white/10 has-checked:border-[#ffcf4a] has-checked:bg-[#ffcf4a] has-checked:text-neutral-950 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-[#ffcf4a]">
            <input type="radio" name={name} value={option} checked={value === option} onChange={() => onChange(option)} className="sr-only" />
            <span className={notes ? 'font-semibold' : ''}>{names?.[option] ?? option}</span>
            {notes?.[option] && <span className="text-xs opacity-75">{notes[option]}</span>}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

type ToggleProps = { label: string; /** One line: what it does when on. */ note?: string; checked: boolean; onChange: (checked: boolean) => void }

/** On or off, with its name and one line about it. The whole row is the target. */
export function Toggle({ label, note, checked, onChange }: ToggleProps) {
  return (
    <label className="flex min-h-11 cursor-pointer touch-manipulation items-center gap-3 py-1.5">
      <input type="checkbox" role="switch" checked={checked} onChange={event => onChange(event.target.checked)} className="peer sr-only" />
      <span aria-hidden="true" className="relative h-6 w-10 shrink-0 rounded-full bg-white/25 transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-[#ffcf4a] peer-checked:after:translate-x-4 peer-checked:after:bg-neutral-950 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#ffcf4a] motion-reduce:transition-none motion-reduce:after:transition-none" />
      <span className="min-w-0 flex-1 leading-snug">{label}{note && <span className="block text-xs text-white/65">{note}</span>}</span>
    </label>
  )
}

type SliderProps = { label: string; /** One line: what it changes. */ note?: string; min: number; max: number; step: number; value: number; /** The value as the player reads it. */ shown: string; onChange: (value: number) => void }

/** A number between two ends, with its name before it and its value after. */
export function Slider({ label, note, min, max, step, value, shown, onChange }: SliderProps) {
  return (
    <label className="block">
      <span className="flex min-h-11 items-center gap-3">
        <span className="w-[min(6rem,7em)] shrink-0">{label}</span>
        <input type="range" min={min} max={max} step={step} value={value} aria-valuetext={shown} onChange={event => onChange(Number(event.target.value))}
          className={`h-11 min-w-0 flex-1 touch-pan-y accent-[#ffcf4a] ${focus}`} />
        <span className="w-[min(2.5rem,3em)] shrink-0 text-right tabular-nums text-white/65" aria-hidden="true">{shown}</span>
      </span>
      {note && <span className="-mt-1.5 block pb-1.5 text-xs leading-snug text-white/65">{note}</span>}
    </label>
  )
}
