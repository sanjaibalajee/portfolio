'use client'

import { quietAway } from '@/lib/ssn-world/sound-away'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Headphones, Mic, MicOff, PhoneOff } from 'lucide-react'
import { canTalk } from '@/lib/ssn-live/voice-kit'
import type { World } from '@/lib/ssn-world'
import { chatter } from '@/lib/ssn-world/chatter'
import { rowOf } from '@/lib/ssn-world/controls-keys'
import { CapInline } from './keys'
import { socialOf } from './read'
import { useFrame, type Ticker } from './ticker'
import { focus, glass, letGo } from './ui'
import { createTalkKey, joinCall } from './voice-join'
import { endVoice, onVoice, TALK_EVENT, voiceNow } from './voice-now'

type Shown = { status: 'none' | 'off' | 'joining' | 'on'; mic: boolean; speaking: boolean; count: number; names: string }
const NOTHING: Shown = { status: 'none', mic: false, speaking: false, count: 0, names: '' }

/** On screen for as long as you are in a call, so that nobody forgets a mic. Otherwise one press gets you in and talking, as soon as there is anybody to talk to. */
export function VoiceBar({ world, ticker }: { world: World; ticker: Ticker }) {
  const [shown, setShown] = useState(NOTHING)
  const last = useRef('')

  const join = useCallback((talk: boolean) => {
    const social = socialOf(world)
    if (social?.voice.talkers && canTalk()) joinCall(world, social, talk)
    else world.stage.bus.emit('say', { text: canTalk() ? 'there is no voice here just now' : 'this browser can\'t do voice' })
  }, [world])

  useEffect(() => {
    const key = createTalkKey(() => performance.now())
    const pressKey = () => {
      if (!key.down()) join(true)
    }
    const letGoOfKey = (event: KeyboardEvent) => {
      if (rowOf('talk').codes.includes(event.code)) key.up()
    }
    const quiet = () => key.lost()
    // A key let go of in another window is never heard of here. A mic left on stays on, on a computer: it says so on the tab. In a pocket it goes off.
    const away = () => {
      if (!document.hidden) return
      quiet()
      if (!quietAway()) return
      voiceNow()?.latch(false)
    }
    window.addEventListener(TALK_EVENT, pressKey)
    window.addEventListener('keyup', letGoOfKey)
    window.addEventListener('blur', quiet)
    document.addEventListener('visibilitychange', away)
    return () => {
      window.removeEventListener(TALK_EVENT, pressKey)
      window.removeEventListener('keyup', letGoOfKey)
      window.removeEventListener('blur', quiet)
      document.removeEventListener('visibilitychange', away)
      endVoice()
      chatter.on = false
    }
  }, [world, join])

  const look = () => {
    const social = socialOf(world)
    const voice = voiceNow()
    const talkers = social?.voice.talkers
    let next = NOTHING
    if (social && talkers) {
      const others = social.people().filter(({ me, ref }) => !me && !social.isMuted(ref))
      const people = others.filter(({ ref }) => talkers.includes(ref))
      const talking = voice ? people.filter(({ ref }) => voice.talking(ref)).map(({ name }) => name) : []
      next = { status: voice && voice.status !== 'off' ? voice.status : others.length && canTalk() ? 'off' : 'none', mic: !!voice?.micOn, speaking: !!voice?.speaking, count: people.length, names: talking.length > 2 ? `${talking.length} people` : talking.join(' and ') }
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
  const pill = `pointer-events-auto flex min-h-11 touch-manipulation items-center gap-2 rounded-lg px-3 text-xs font-semibold ${focus}`
  const plain = `${pill} ${glass} hover:bg-black/85`
  if (status === 'none') return null
  if (status === 'off') return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" aria-label="join voice and talk" onClick={event => {
        letGo(event)
        join(true)
      }} className={plain}><Mic size={16} aria-hidden="true" />talk{count > 0 && <span className="font-normal text-white/75">{count} in voice</span>}<CapInline id="talk" /></button>
      {count > 0 && <button type="button" aria-label="join voice with your mic off" onClick={event => {
        letGo(event)
        join(false)
      }} className={plain}><Headphones size={16} aria-hidden="true" />listen</button>}
    </div>
  )
  const latched = !!voiceNow()?.latched
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" aria-pressed={mic} aria-label={mic ? 'your mic is on. mute it' : 'unmute your mic'} disabled={status !== 'on'} onClick={event => {
        letGo(event)
        voiceNow()?.latch(!voiceNow()?.latched)
      }} className={`${pill} ${status === 'joining' ? glass : mic ? `border bg-[#c4392b] text-white hover:bg-[#d4493b] ${speaking ? 'border-white' : 'border-white/30'}` : 'bg-[#ffcf4a] text-neutral-950 hover:bg-[#ffdd80]'}`}>
        {mic || (status === 'joining' && latched) ? <Mic size={16} aria-hidden="true" /> : <MicOff size={16} aria-hidden="true" />}
        {status === 'joining' ? 'joining' : mic ? 'mute' : 'unmute'}
        {status === 'on' && <CapInline id="talk" dark={!mic} />}
      </button>
      <button type="button" aria-label="leave voice" onClick={event => {
        letGo(event)
        voiceNow()?.leave()
      }} className={plain}><PhoneOff size={16} aria-hidden="true" /></button>
      {names && <p className="rounded-md bg-[#0f1418]/80 px-2.5 py-1 text-xs text-[#a6efba]">{names} talking</p>}
    </div>
  )
}
