import { meaningOf } from '@/lib/ssn-world/controls-keys'

/** Places where letters are being typed. */
const TYPING = 'input:not([type=checkbox], [type=radio], [type=range]), textarea, select, [contenteditable]'

/**
 * Closes a dialog and says so at once. The browser only mentions it when it next has a moment, which on a slow phone
 * drawing every frame it can may be a second later, and until then nobody could walk.
 */
export function shut(dialog: HTMLDialogElement | null | undefined) {
  if (!dialog?.open) return
  dialog.close()
  dialog.dispatchEvent(new Event('close'))
}

/** Esc closes whatever is on top, and so does the key that opened it (its `data-key`). Returns how to stop. */
export function watchDialogs() {
  const stop = new AbortController()
  // Heard before the page hears it, or the same press would go on to open the menu.
  const options = { signal: stop.signal, capture: true }
  window.addEventListener('keydown', event => {
    if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return
    const dialog = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1)
    if (!dialog) return
    if (event.code !== 'Escape' && event.key !== 'Escape') {
      if (event.repeat || (event.target instanceof Element && event.target.closest(TYPING))) return
      const id = meaningOf(event, ['campus'])
      if (!id || id !== dialog.dataset.key) return
    }
    event.preventDefault()
    event.stopPropagation()
    shut(dialog)
  }, options)
  // The back button of a phone.
  window.addEventListener('cancel', event => {
    if (!(event.target instanceof HTMLDialogElement)) return
    event.preventDefault()
    shut(event.target)
  }, options)
  return () => stop.abort()
}
