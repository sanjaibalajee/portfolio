'use client'

import { useState } from 'react'
import { footsteps, levels, setFootsteps, setLevel, VOLUMES, type Volume } from '@/lib/ssn-world/sound-levels'
import { Slider, Toggle } from './ui'

const NAMES: Record<Volume, string> = { music: 'music', around: 'around you', effects: 'effects' }
const NOTES: Record<Volume, string> = { music: 'songs from the theatre, and any other tune', around: 'birds, wind, traffic and crowds', effects: 'your own steps and whatever you touch' }

/** Three volumes, kept on this device. The world reads them as it goes, so they are heard while being dragged. */
export function Levels() {
  const [now, setNow] = useState(levels)
  const [steps, setSteps] = useState(footsteps)
  return (
    <div className="grid gap-x-8 sm:grid-cols-2">
      {VOLUMES.map(kind => (
        <Slider key={kind} label={NAMES[kind]} note={NOTES[kind]} min={0} max={100} step={5} value={Math.round(now[kind] * 100)} shown={String(Math.round(now[kind] * 100))}
          onChange={value => {
            setLevel(kind, value / 100)
            setNow(levels())
          }} />
      ))}
      <Toggle label="footsteps" note="hear your own steps as you walk" checked={steps} onChange={checked => {
        setFootsteps(checked)
        setSteps(checked)
      }} />
    </div>
  )
}
