'use client'

import { useEffect, useState } from 'react'
import type { World } from '@/lib/ssn-world'
import type { KeyId } from '@/lib/ssn-world/controls-keys'
import { Cap } from './keys'
import { PANELS, type PanelEntry } from './panels'
import { focus, glass, letGo } from './ui'

/** Runs something from another part of the page that mustn't take the rest down with it. */
const safely = <T,>(run: () => T) => {
  try {
    return run()
  } catch (error) {
    console.error(error)
  }
}

function DockButton({ entry, world, open, onOpen }: { entry: PanelEntry; world: World; open: boolean; onOpen: (id: string) => void }) {
  const { id, label, note, icon: Icon, key, badge, needs } = entry
  const [count, setCount] = useState(0)
  useEffect(() => {
    let stop: (() => void) | undefined
    const begin = () => {
      stop = safely(() => badge?.(world, setCount))
    }
    const forget = needs ? world.late.when(needs, begin) : begin()
    return () => {
      forget?.()
      safely(() => stop?.())
    }
  }, [badge, needs, world])
  return (
    <button type="button" aria-label={count ? `${label}, ${count} new` : label} aria-haspopup="dialog" aria-expanded={open} aria-keyshortcuts={key?.toUpperCase()} title={key ? `${label}: ${note} (${key})` : `${label}: ${note}`}
      onClick={event => {
        letGo(event)
        onOpen(id)
      }}
      className={`pointer-events-auto relative grid h-10 touch-manipulation grid-flow-col items-center justify-start gap-2 rounded-lg px-2.5 text-xs font-semibold leading-none transition-colors hover:bg-black/85 in-data-[hands=touch]:h-[44px] in-data-[hands=touch]:w-[52px] in-data-[hands=touch]:text-[min(0.75rem,13px)] in-data-[hands=touch]:grid-flow-row in-data-[hands=touch]:content-center in-data-[hands=touch]:justify-center in-data-[hands=touch]:justify-items-center in-data-[hands=touch]:gap-1 in-data-[hands=touch]:px-0 in-data-[hands=touch]:[@media(max-height:480px)]:w-[48px] ${glass} ${focus}`}>
      <Icon size={17} />
      {label}
      <Cap id={id as KeyId} />
      {count > 0 && <span aria-hidden="true" className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#ffcf4a] px-1 text-[10px] font-semibold leading-none tabular-nums text-neutral-950">{count > 9 ? '9+' : count}</span>}
    </button>
  )
}

/** One button for each panel, each with its word. Two across under the little map on a phone, a column beside the map when the phone is on its side. */
export function Dock({ world, opened, onOpen }: { world: World; opened: string | null; onOpen: (id: string) => void }) {
  if (!PANELS.length) return null
  return (
    <nav aria-label="together" className="grid gap-3 in-data-[hands=touch]:grid-cols-2 in-data-[hands=touch]:gap-[8px] [@media(max-height:480px)]:fixed [@media(max-height:480px)]:right-[calc(var(--right)+120px)] [@media(max-height:480px)]:top-[var(--top)] [@media(max-height:480px)]:grid-cols-1! in-data-[hands=touch]:[@media(max-height:480px)]:gap-1">
      {PANELS.map(entry => <DockButton key={entry.id} entry={entry} world={world} open={opened === entry.id} onOpen={onOpen} />)}
    </nav>
  )
}
