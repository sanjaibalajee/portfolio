'use client'

import { useSyncExternalStore } from 'react'
import { KEYS, rowOf, type Group, type KeyId } from '@/lib/ssn-world/controls-keys'
import { onHands, printOf } from './hands'
import { LOOK, PALE } from './keys'

const nothing = () => ''
const several = (stem: string, count: number) => Array.from({ length: count }, (_, i) => `${stem}-${i + 1}` as KeyId)
const EMOTE_KEYS = KEYS.filter(({ id }) => id.startsWith('emote-')).map(({ id }) => id)
/** Keys that make more sense on one line. */
const TOGETHER: { ids: KeyId[]; words: string; to?: boolean }[] = [
  { ids: ['forward', 'left', 'back', 'right'], words: 'walk, or steer' },
  { ids: ['turn-left', 'turn-right'], words: 'turn. arrows walk and turn too' },
  { ids: ['look-up', 'look-down'], words: 'look up and down' },
  { ids: ['nearer', 'further'], words: 'camera closer or further' },
  { ids: [EMOTE_KEYS[0], EMOTE_KEYS[EMOTE_KEYS.length - 1]], words: 'an emote each', to: true },
  { ids: several('guise', 3), words: 'what to hide as' },
  { ids: several('step', 3), words: 'dance steps. arrows too' },
  { ids: ['choose'], words: 'pick from a list, by number' },
]
const MOUSE = [['drag', 'look round'], ['wheel', 'camera closer or further']] as const
const GROUPS: readonly Group[] = ['moving', 'looking', 'doing', 'opening', 'in a game', 'in a panel']

function linesOf(group: Group) {
  const shown = new Set<string>()
  return KEYS.flatMap(({ id, words, group: its }) => {
    if (its !== group || shown.has(id)) return []
    const line = TOGETHER.find(each => each.ids.includes(id))
    if (id.startsWith('emote-')) EMOTE_KEYS.forEach(each => shown.add(each))
    line?.ids.forEach(each => shown.add(each))
    return [line ?? { ids: [id], words, to: false }]
  })
}

/** Every key there is, read from the same table the campus listens by. */
export function KeyList() {
  // Letters may be learned while this is open.
  useSyncExternalStore(onHands, () => printOf('forward') + printOf('turn-left') + printOf('turn-right'), nothing)
  return (
    <div className="gap-x-8 sm:columns-2">
      {GROUPS.map(group => (
        <section key={group} aria-label={group} className="mb-5 break-inside-avoid">
          <h3 className="mb-1 text-white/60">{group}</h3>
          <dl>
            {linesOf(group).map(({ ids, words, to }) => (
              <div key={ids[0]} className="flex items-center justify-between gap-4 border-b border-white/10 py-1.5">
                <dt className="flex shrink-0 items-center gap-1">
                  {ids.map((id, i) => (
                    <span key={id} className="flex items-center gap-1">
                      {to && i > 0 && <span className="text-xs text-white/60">to</span>}
                      <kbd className={`inline-grid! ${LOOK} ${PALE}`}>{id === 'choose' ? '1 to 9' : printOf(id)}</kbd>
                      {rowOf(id).char && <kbd className={`inline-grid! ${LOOK} ${PALE}`}>{rowOf(id).char}</kbd>}
                    </span>
                  ))}
                </dt>
                <dd className="text-right">{words}</dd>
              </div>
            ))}
            {group === 'looking' && MOUSE.map(([what, words]) => <div key={what} className="flex justify-between gap-4 border-b border-white/10 py-1.5"><dt className="text-white/75">{what}</dt><dd className="text-right">{words}</dd></div>)}
          </dl>
        </section>
      ))}
    </div>
  )
}
