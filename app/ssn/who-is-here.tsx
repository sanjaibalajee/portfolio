'use client'

import { useState } from 'react'
import type { World } from '@/lib/ssn-world'
import type { Target } from './arrive'
import { Choices } from './choices'
import { visitable } from './greeting'
import { Face } from './social-face'
import { useFrame, type Ticker } from './ticker'

const ALONE = 'alone'

/** Asked once on walking in: who is on campus, and whether to start beside one of them. */
export function WhoIsHere({ world, ticker, onGo, onClose }: { world: World; ticker: Ticker; onGo: (to: Target) => void; onClose: () => void }) {
  const [people, setPeople] = useState(() => visitable(world))
  useFrame(ticker, () => {
    const now = visitable(world)
    if (!now.length) return onClose()
    // Whoever is listed keeps their row, or somebody walking about would move it from under a thumb.
    const placeOf = (ref: number) => people.findIndex(each => each.ref === ref) >>> 0
    setPeople(now.sort((a, b) => placeOf(a.ref) - placeOf(b.ref)))
  }, 500)
  const count = people.length
  return (
    <Choices calm menu={{
      title: count === 1 ? `${people[0].name} is on campus. join them?` : `${count} people are on campus. join someone?`,
      items: [
        ...people.map(({ ref, name, avatar, words, far }) => ({ id: String(ref), text: name, note: far ? `${words} · ${far}` : words, face: <Face avatar={avatar} size={32} /> })),
        { id: ALONE, text: 'look around on my own', note: '', stays: true },
      ],
    }} onClose={onClose} onChoose={id => {
      // By who they are: the number they are drawn under may have changed since.
      const person = visitable(world).find(({ ref }) => String(ref) === id)
      if (person) onGo({ kind: 'person', id: person.id, label: person.name })
      else onClose()
    }} />
  )
}
