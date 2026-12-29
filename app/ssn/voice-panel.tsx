'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { Mic, MicOff } from 'lucide-react'
import type { Social } from '@/lib/ssn-live/social'
import type { Voice } from '@/lib/ssn-live/voice'
import { canTalk } from '@/lib/ssn-live/voice-kit'
import type { World } from '@/lib/ssn-world'
import type { Company, Neighbour } from '@/lib/ssn-world/company'
import { CapInline, ForKeys } from './keys'
import { Face } from './social-face'
import { button, focus } from './ui'
import { joinCall } from './voice-join'
import { onVoice, voiceNow } from './voice-now'

const small = `min-h-11 min-w-11 touch-manipulation rounded-md border border-white/20 px-3 transition-colors hover:bg-white/10 ${focus}`

/** Draws again when somebody starts or stops talking, comes or goes. */
function useVoice(social: Social) {
  const [, again] = useState(0)
  useEffect(() => {
    const draw = () => again(count => count + 1)
    const stops = [onVoice(draw), social.voice.onChange(draw)]
    return () => stops.forEach(stop => stop())
  }, [social])
  return useSyncExternalStore(onVoice, voiceNow, () => null)
}

const doing = ({ ref }: Neighbour, voice: Voice | null) => !voice || voice.status === 'off' ? 'in the call' : voice.talking(ref) ? 'talking' : voice.reaches(ref) ? 'can hear you' : ''

function Talker({ person, voice, company }: { person: Neighbour; voice: Voice | null; company: Company }) {
  const { ref, name, avatar, far } = person
  const words = doing(person, voice)
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-white/10 py-2.5">
      <span className={`shrink-0 rounded-full ${words === 'talking' ? 'outline-2 outline-offset-2 outline-[#a6efba]' : ''}`}><Face avatar={avatar} size={36} /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{name}</span>
        <span className="block truncate text-xs text-white/70">{[words || 'too far off to hear', far].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="flex gap-1.5">
        <button type="button" className={small} aria-label={`mute ${name}`} onClick={() => company.mute({ ref, name })}>mute</button>
        <button type="button" className={small} aria-label={`report ${name}`} onClick={() => company.reportVoice({ ref, name })}>report</button>
      </span>
    </li>
  )
}

/** Talking out loud: getting into the call, the mic, and who else is there. */
export function VoicePanel({ world, social, company }: { world: World; social: Social; company: Company }) {
  const voice = useVoice(social)
  const { talkers } = social.voice
  if (!talkers || !canTalk()) return <p className="text-white/80">{canTalk() ? 'there is no voice here just now. typing still works.' : 'this browser can\'t do voice. typing still works.'}</p>

  const status = voice?.status ?? 'off'
  const friends = social.party().private
  const people = company.neighbours().filter(({ ref, muted }) => talkers.includes(ref) && !muted)
  return (
    <div>
      {status === 'off' ? (
        <>
          <p>{friends ? 'talk to your friends, wherever they are on campus. they get louder as you walk up.' : 'talk to whoever is standing near you. they get louder as you walk up, and past a hundred metres they are gone.'}</p>
          <p className="mt-2 text-white/75">{friends ? 'only people with your link can join.' : 'these are strangers, and nobody checks what is said. no numbers, no addresses, and leave if it isn\'t nice.'}</p>
          <button type="button" className={`mt-4 w-full ${button.main}`} onClick={() => joinCall(world, social, true)}>join and talk</button>
          <button type="button" className={`mt-2 w-full ${button.quiet}`} onClick={() => joinCall(world, social, false)}>just listen</button>
          <p className="mt-2 text-xs text-white/70">your browser asks for the microphone the first time. nothing is recorded.</p>
        </>
      ) : (
        <>
          <button type="button" aria-pressed={voice?.latched} disabled={status !== 'on'} onClick={() => voice?.latch(!voice.latched)}
            className={`flex w-full items-center justify-center gap-2 ${voice?.micOn ? `${button.quiet} border-[#ff8f80]! bg-[#c4392b]! hover:bg-[#d4493b]!` : button.main}`}>
            {voice?.micOn ? <Mic size={18} aria-hidden="true" /> : <MicOff size={18} aria-hidden="true" />}
            {status === 'joining' ? 'joining' : voice?.micOn ? 'your mic is on. turn it off' : 'turn your mic on'}
          </button>
          <ForKeys><p className="mt-2 text-xs text-white/70">or close this. tap <CapInline id="talk" /> to mute or unmute, or hold it while you talk.</p></ForKeys>
        </>
      )}
      <h3 className="mt-5 font-semibold">{people.length ? `${people.length} ${people.length === 1 ? 'other' : 'others'} in the call` : 'nobody else is in the call yet'}</h3>
      {people.length > 0 && <ul aria-label="people in the call" className="mt-1">{people.map(person => <Talker key={person.ref} person={person} voice={voice} company={company} />)}</ul>}
      {status !== 'off' && <button type="button" className={`mt-5 w-full ${button.quiet}`} onClick={() => voice?.leave()}>leave the call</button>}
    </div>
  )
}
