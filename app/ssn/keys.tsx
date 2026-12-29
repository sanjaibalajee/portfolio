'use client'

import { useSyncExternalStore } from 'react'
import type { KeyId } from '@/lib/ssn-world/controls-keys'
import { capOf, handsNow, onHands, type Hands } from './hands'

const nothing = () => ''
export const useCap = (id: KeyId) => useSyncExternalStore(onHands, () => capOf(id), nothing)
export const useHands = (): Hands => useSyncExternalStore(onHands, handsNow, () => 'keys')

export const LOOK = 'pointer-events-none grid h-[18px] min-w-[18px] place-items-center whitespace-nowrap rounded-[5px] border border-b-2 px-1 text-[11px] font-semibold leading-none'
export const PALE = 'border-white/35 bg-[#0f1418] text-white'

/** The key for a button, sitting on its top edge. Shows what works right now, and nothing for fingers. */
export function Cap({ id }: { id: KeyId }) {
  const text = useCap(id)
  return text && <kbd aria-hidden="true" className={`absolute -top-2.5 left-1/2 z-10 -translate-x-1/2 ${LOOK} ${PALE}`}>{text}</kbd>
}

/** Only while there is a keyboard, a mouse or a gamepad in hand. */
export const ForKeys = ({ children }: { children: React.ReactNode }) => (useHands() === 'touch' ? null : children)

/** The same, in a line of words. `dark` is for yellow and paper buttons. */
export function CapInline({ id, dark = false }: { id: KeyId; dark?: boolean }) {
  const text = useCap(id)
  return text && <kbd aria-hidden="true" className={`inline-grid! ${LOOK} ${dark ? 'border-black/40 text-neutral-950' : PALE}`}>{text}</kbd>
}
