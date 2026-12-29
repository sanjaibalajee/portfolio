import { MapPin } from 'lucide-react'
import { Cap } from './keys'
import { focus, glass, letGo } from './ui'

/** Opens the list in goto.tsx, which is fetched separately. */
export function GoToButton({ onPress }: { onPress: () => void }) {
  return (
    <button type="button" aria-haspopup="dialog" aria-keyshortcuts="F" onClick={event => {
      letGo(event)
      onPress()
    }} className={`pointer-events-auto relative flex h-11 touch-manipulation items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold leading-none in-data-[hands=touch]:h-[44px] in-data-[hands=touch]:w-[52px] in-data-[hands=touch]:text-[min(0.75rem,13px)] in-data-[hands=touch]:flex-col in-data-[hands=touch]:justify-center in-data-[hands=touch]:gap-1 in-data-[hands=touch]:px-0 transition-colors hover:bg-black/85 pointer-fine:h-10 ${glass} ${focus}`}>
      <MapPin size={16} strokeWidth={1.75} aria-hidden="true" className="text-[#ffcf4a]" />go to<Cap id="goto" />
    </button>
  )
}
