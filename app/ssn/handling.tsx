'use client'

import { useSyncExternalStore } from 'react'
import { buzz, canBuzz, handling, onHandling, plainHandling, setHandling, SIZES, type Handling } from '@/lib/ssn-world/controls-settings'
import { printOf } from './hands'
import { Choice, Slider, Toggle } from './ui'

const SIZE_NAMES = Object.keys(SIZES) as Handling['size'][]
type Flag = { [K in keyof Handling]: Handling[K] extends boolean ? K : never }[keyof Handling]

/** How the campus answers to your hands, kept on this device. Only what this device has is offered. */
export function HandlingSettings() {
  const now = useSyncExternalStore(onHandling, handling, plainHandling)
  const touch = navigator.maxTouchPoints > 0
  const mouse = matchMedia('(any-pointer: fine)').matches
  const flags: [Flag, string, string, boolean][] = [
    ['grab', 'mouse look', `move the mouse to look, with no button held. ${printOf('mouse-look')} or esc gives the pointer back`, mouse],
    ['invert', 'invert up and down', 'dragging down looks up, like a flight stick', true],
    ['left', 'left-handed', 'the stick goes on the right and the buttons on the left', touch],
    ['fixed', 'stick stays put', 'it keeps to its corner instead of coming to your thumb', touch],
    ['buzz', 'vibration', 'a short buzz when you kick, bat or pick something up', touch && canBuzz()],
  ]
  return (
    <div className="grid gap-x-8 sm:grid-cols-2">
      <Slider label="look speed" note="how fast the view turns when you drag" min={50} max={200} step={10} value={Math.round(now.look * 100)} shown={`${now.look.toFixed(1)}×`}
        onChange={value => setHandling({ look: value / 100 })} />
      {flags.map(([key, label, note, offered]) => offered && (
        <Toggle key={key} label={label} note={note} checked={now[key]} onChange={checked => {
          setHandling({ [key]: checked })
          if (key === 'buzz') buzz(30)
        }} />
      ))}
      {touch && <div className="mt-2 sm:col-span-2"><Choice name="button-size" label="button size" hint="the buttons under your thumbs" options={SIZE_NAMES} value={now.size} onChange={size => setHandling({ size })} /></div>}
    </div>
  )
}
