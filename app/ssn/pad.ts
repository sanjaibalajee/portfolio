import { codeOf, KEYS, LAYERS, rowOf, type KeyId } from '@/lib/ssn-world/controls-keys'
import { shut } from './dialogs'
import { layersNow, takePad } from './hands'

const ARROWS: Record<number, string> = { 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight' }
const FOCUSABLE = 'button:not(:disabled), a[href], input:not(:disabled), select, textarea, [tabindex="0"]'

export const press = (target: EventTarget, code: string, down: boolean) =>
  target.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code, bubbles: true, cancelable: true }))

/** In a panel the pad moves the focus up and down, presses what has it, and backs out. */
function inPanel(dialog: HTMLDialogElement, button: number) {
  const here = document.activeElement
  if (button === 1 || button === 9) return shut(dialog)
  // A list being typed into picks with enter; anything else is pressed.
  if (button === 0 && here instanceof HTMLInputElement && here.type === 'text') return void press(here, 'Enter', true)
  if (button === 0) return here instanceof HTMLElement && dialog.contains(here) ? here.click() : undefined
  const code = ARROWS[button]
  // Lists that know their way round use the arrows themselves.
  if (!code || (here && !press(here, code, true))) return
  const all = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(each => each.offsetParent)
  const step = button === 12 || button === 14 ? -1 : 1
  all[(all.findIndex(each => each === here) + step + all.length) % all.length]?.focus()
}

/** A gamepad works by pressing the keys: whatever a key does just now, its button does. */
export function onPadButton(button: number, name: string, down: boolean) {
  takePad(name)
  const dialog = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1)
  if (dialog) return down ? inPanel(dialog, button) : undefined
  const layers = layersNow()
  if (ARROWS[button]) return layers.includes('dance') ? press(window, ARROWS[button], down) : undefined
  // The run button is held, and the walker reads that for itself.
  const id = [...LAYERS].reverse().filter(layer => layers.includes(layer))
    .flatMap(layer => KEYS.filter(({ pad, when }) => when === layer && pad === button))[0]?.id as KeyId | undefined
  if (id && id !== 'run') press(window, codeOf(id, layers) ?? rowOf(id).codes[0], down)
}
