import type { Social } from '@/lib/ssn-live/social'
import { createVoice, type Voice } from '@/lib/ssn-live/voice'
import { browserKit } from '@/lib/ssn-live/voice-kit'
import type { World } from '@/lib/ssn-world'
import { voiceNow, voiceOf } from './voice-now'

/** Gets into the call, from a press or the browser won't let anything be heard. With `talk` the mic goes on as well. */
export function joinCall({ stage: { bus } }: World, social: Social, talk: boolean) {
  const voice = voiceOf(social, () => createVoice(social, browserKit, (text, bad) => bus.emit('say', { text, tone: bad ? 'bad' : 'plain' })))
  voice.join()
  if (!talk) return
  voice.latch(true)
  if (!social.party().private) bus.emit('say', { text: 'strangers near you can hear you now' })
}

/** Pressed for less than this it is a switch, and for longer it is a button to talk with. */
const TAP = 350
/** The talk key: a tap turns the mic on or off and stays that way, and holding it talks for as long as it is down. */
export function createTalkKey(now: () => number, voice: () => Pick<Voice, 'status' | 'latched' | 'hold' | 'latch'> | null = voiceNow) {
  let since: number | null = null
  return {
    /** False when there is no call yet to talk in. */
    down() {
      const call = voice()
      if (!call || call.status === 'off') return false
      if (call.status !== 'on') return true
      since = now()
      call.hold(true)
      return true
    },
    up() {
      const call = voice()
      // First the switch and then the button, so that the mic does not go off in between.
      if (call && since !== null && now() - since < TAP) call.latch(!call.latched)
      since = null
      call?.hold(false)
    },
    /** The letting go happened somewhere else, so nobody knows which it was going to be. */
    lost() {
      since = null
      voice()?.hold(false)
    },
  }
}
