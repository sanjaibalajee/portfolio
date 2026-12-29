'use client'

import { useState } from 'react'
import type { World } from '@/lib/ssn-world'
import type { Blow } from '@/lib/ssn-world/blows'
import { CapInline } from './keys'
import { pressOnce } from './press'
import { useFrame, type Ticker } from './ticker'
import { focus, glass, letGo, ROOMY } from './ui'

const KINDS: readonly Blow[] = ['punch', 'kick']

/** Whoever is close enough to be hit, by name, or ''. Nobody until that part is up. */
const nearOf = (world: World) => {
  const name = world.blows.near?.name
  return typeof name === 'string' ? name : ''
}

/** There only while somebody is close enough. `spots` puts them under the thumb; without it they sit beside the yellow button, with their keys on. */
export function Blows({ world, ticker, spots }: { world: World; ticker: Ticker; spots?: readonly React.CSSProperties[] }) {
  const [near, setNear] = useState('')
  useFrame(ticker, () => {
    const now = nearOf(world)
    if (now !== near) setNear(now)
  }, 100)
  if (!near) return null
  return KINDS.map((kind, i) => spots
    ? <button key={kind} type="button" aria-label={`${kind} ${near}`} {...pressOnce(() => world.blows.hit(kind))} style={spots[i]}
        className={`pointer-events-auto absolute grid size-[48px] touch-none place-items-center rounded-full text-[11px] font-semibold leading-none active:bg-[#ffcf4a] active:text-neutral-950 ${glass} ${focus}`}>{kind}</button>
    : <button key={kind} type="button" aria-label={`${kind} ${near}`} onClick={event => {
        letGo(event)
        world.blows.hit(kind)
      }} className={`${ROOMY} pointer-events-auto flex min-h-11 items-center gap-2 rounded-lg px-3.5 text-sm hover:bg-black/85 ${glass} ${focus}`}><CapInline id={kind} />{kind}</button>)
}
