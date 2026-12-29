import type { Voice } from '@/lib/ssn-live/voice'

/** The call this page is in, kept outside React so that it goes on while panels open and close. The part that does the talking only comes down with the panel. */
let current: { voice: Voice; owner: object } | null = null
const listeners = new Set<() => void>()
const tell = () => listeners.forEach(listener => listener())
let stop = () => {}

/** The talk key went down. Heard by the part that knows about calls, once it is here. */
export const TALK_EVENT = 'ssn-talk'
export const voiceNow = () => current?.voice ?? null
export const onVoice = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
/** `owner` is the connection it belongs to: another world has another one. */
export function voiceOf(owner: object, make: () => Voice) {
  if (current?.owner === owner) return current.voice
  endVoice()
  const voice = make()
  current = { voice, owner }
  stop = voice.onChange(tell)
  return voice
}
export function endVoice() {
  if (!current) return
  stop()
  current.voice.dispose()
  current = null
  tell()
}
