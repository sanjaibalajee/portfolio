'use client'

import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { shut } from './dialogs'
import type { Menu } from './read'
import { focus, Key, ROOMY_PANEL } from './ui'

type Item = Menu['items'][number] & { face?: React.ReactNode; /** In sight however long the list is. For the last one. */ stays?: boolean }
type ChoicesProps = { menu: { title: string; items: Item[] }; aside?: string; /** It opens by itself, perhaps under somebody's fingers, so nothing on the list is a key press away. */ calm?: boolean; onChoose: (id: string) => void; onClose: () => void }

/** A short list to pick from: arrows and Enter, number keys, or a thumb. */
export function Choices({ menu, aside, calm = false, onChoose, onClose }: ChoicesProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const first = useRef(!calm)
  useEffect(() => {
    const element = dialog.current
    if (!element || element.open) return
    element.showModal()
    if (first.current) element.querySelector<HTMLButtonElement>('[data-choice]')?.focus()
    else element.focus()
  }, [])

  const onKeyDown = (event: React.KeyboardEvent<HTMLDialogElement>) => {
    // You are still on your feet behind this, and these keys aren't for walking.
    event.stopPropagation()
    const digit = /^Digit(\d)$/.exec(event.code)
    const item = digit && menu.items[(Number(digit[1]) + 9) % 10]
    if (item) return onChoose(item.id)
    const turn = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (!turn) return
    event.preventDefault()
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-choice]')]
    const at = buttons.findIndex(button => button === document.activeElement)
    buttons[(Math.max(at, turn < 0 ? 0 : -1) + turn + buttons.length) % buttons.length]?.focus()
  }

  return (
    <dialog ref={dialog} tabIndex={-1} aria-label={menu.title} onClose={onClose} onKeyDown={onKeyDown}
      onClick={event => event.target === event.currentTarget && shut(event.currentTarget)}
      className={`${ROOMY_PANEL} m-auto max-h-[88dvh] w-[min(29rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-xl border border-white/15 bg-[#0f1418]/95 p-0 text-sm text-white shadow-2xl outline-none backdrop:bg-black/20 open:flex max-md:mb-[max(22px,env(safe-area-inset-bottom))]`}>
      <div className="flex shrink-0 items-center gap-3 border-b border-white/15 pl-4 pr-1">
        <h2 className="min-w-0 flex-1 py-3 font-semibold leading-snug">{menu.title}</h2>
        {aside && <span className="text-[#ffcf4a] tabular-nums">{aside}</span>}
        <button type="button" onClick={() => shut(dialog.current)} aria-label="leave" className={`grid size-11 shrink-0 touch-manipulation place-items-center rounded-md text-white/75 hover:text-white ${focus}`}><X size={18} aria-hidden="true" /></button>
      </div>
      <ul className="min-h-0 overflow-y-auto overscroll-contain p-2">
        {menu.items.map(({ id, text, note, face, stays }, i) => (
          <li key={id} className={stays ? 'sticky -bottom-2 rounded-md bg-[#0f1418]' : undefined}>
            <button type="button" data-choice onClick={() => onChoose(id)} className="flex min-h-12 w-full touch-manipulation items-center gap-3 rounded-md px-3 py-2 text-left pointer-fine:min-h-10 pointer-fine:py-1.5 -outline-offset-2 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[#ffcf4a]">
              {i < 10 && <span className="pointer-coarse:hidden"><Key>{(i + 1) % 10}</Key></span>}
              {face}
              <span className="min-w-28 flex-1">{text}</span>
              <span className="text-right text-xs text-white/65">{note}</span>
            </button>
          </li>
        ))}
      </ul>
    </dialog>
  )
}
