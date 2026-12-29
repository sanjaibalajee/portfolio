'use client'

import { quietAway } from '@/lib/ssn-world/sound-away'
import { useEffect, useRef, useState } from 'react'
import { Mic, MicOff, Phone } from 'lucide-react'
import type { World } from '@/lib/ssn-world'
import { chatter } from '@/lib/ssn-world/chatter'
import { rowOf } from '@/lib/ssn-world/controls-keys'
import { CapInline } from './keys'
import { socialOf } from './read'
import { openVoice } from './social-read'
import { useFrame, type Ticker } from './ticker'
import { focus, glass, letGo } from './ui'
import { endVoice, onVoice, voiceNow } from './voice-now'

type Shown = { status: 'none' | 'off' | 'joining' | 'on'; mic: boolean; speaking: boolean; count: number; names: string }
const NOTHING: Shown = { status: 'none', mic: false, speaking: false, count: 0, names: '' }

/** On screen for as long as you are in a call, so that nobody forgets a mic. Otherwise it only says that there is one going on. */
export function VoiceBar({ world, ticker }: { world: World; ticker: Ticker }) {
  const [shown, setShown] = useState(NOTHING)
  const last = useRef('')

  useEffect(() => {
    const letGoOfKey = (event: KeyboardEvent) => {
      if (rowOf('talk').codes.includes(event.code)) voiceNow()?.hold(false)
    }
    const quiet = () => voiceNow()?.hold(false)
    // A key let go of in another window is never heard of here. A mic left on stays on, on a computer: it says so on the tab. In a pocket it goes off.
    const away = () => {
      if (!document.hidden) return
      quiet()
      if (!quietAway()) return
      voiceNow()?.latch(false)
    }
    window.addEventListener('keyup', letGoOfKey)
    window.addEventListener('blur', quiet)
    document.addEventListener('visibilitychange', away)
    return () => {
      window.removeEventListener('keyup', letGoOfKey)
      window.removeEventListener('blur', quiet)
      document.removeEventListener('visibilitychange', away)
      endVoice()
      chatter.on = false
    }
  }, [world])

  const look = () => {
    const social = socialOf(world)
    const voice = voiceNow()
    const talkers = social?.voice.talkers
    let next = NOTHING
    if (social && talkers) {
      const people = social.people().filter(({ me, ref }) => !me && talkers.includes(ref) && !social.isMuted(ref))
      const talking = voice ? people.filter(({ ref }) => voice.talking(ref)).map(({ name }) => name) : []
      next = { status: voice?.status ?? 'off', mic: !!voice?.micOn, speaking: !!voice?.speaking, count: people.length, names: talking.length > 2 ? `${talking.length} people` : talking.join(' and ') }
    }
    chatter.on = next.status === 'on' && (next.speaking || next.names !== '')
    const mark = JSON.stringify(next)
    if (mark === last.current) return
    last.current = mark
    setShown(next)
  }
  useFrame(ticker, look, 200)
  useEffect(() => onVoice(look))

  const { status, mic, speaking, count, names } = shown
  const pill = `pointer-events-auto flex min-h-11 touch-manipulation items-center gap-2 rounded-lg px-3 text-xs pointer-fine:min-h-9 ${focus}`
  if (status === 'none' || (status === 'off' && !count)) return null
  if (status === 'off') return (
    <button type="button" data-thin onClick={event => {
      letGo(event)
      openVoice()
    }} className={`${pill} ${glass} hover:bg-black/85`}><Phone size={15} aria-hidden="true" />{count} in a call. join</button>
  )
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" aria-pressed={mic} aria-label={mic ? 'your mic is on. turn it off' : 'turn your mic on'} disabled={status !== 'on'} onClick={event => {
        letGo(event)
        voiceNow()?.latch(!voiceNow()?.latched)
      }} className={`${pill} font-semibold ${mic ? `border bg-[#c4392b] text-white hover:bg-[#d4493b] ${speaking ? 'border-white' : 'border-white/30'}` : `${glass} hover:bg-black/85`}`}>
        {mic ? <Mic size={15} aria-hidden="true" /> : <MicOff size={15} aria-hidden="true" />}
        {status === 'joining' ? 'joining the call' : mic ? 'mic on' : 'mic off'}
        {status === 'on' && !mic && <span className="flex items-center gap-1.5 font-normal text-white/75 in-data-[hands=touch]:hidden">hold <CapInline id="talk" /></span>}
      </button>
      {names && <p className="rounded-md bg-[#0f1418]/80 px-2.5 py-1 text-xs text-[#a6efba]">{names} talking</p>}
    </div>
  )
}
