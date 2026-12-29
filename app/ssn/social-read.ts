import type { CommonRoom } from '@/lib/ssn-world/common-room'
import type { Company } from '@/lib/ssn-world/company'
import type { Sent, Social } from '@/lib/ssn-live/social'
import type { World } from '@/lib/ssn-world'

/** Either part may have failed to start, and a part that failed answers everything with nothing: look for something it can't fake. */
type Parts = { company?: Company; common?: CommonRoom }
export const circleOf = (world: World) => {
  const { company } = world as unknown as Parts
  return Array.isArray(company?.bubbles) ? company : null
}
export const roomOf = (world: World) => {
  const { common } = world as unknown as Parts
  return Array.isArray(common?.pins) ? common : null
}

/** What a panel should open on: the chat box, the call, or the name in the outfit panel. Read once by the panel it is meant for. */
export const asked = { chat: false, name: false, voice: false }
/** Opens the people panel with the cursor in the chat box: the enter key. */
export function openChat() {
  asked.chat = true
  window.dispatchEvent(new CustomEvent('ssn-open', { detail: 'people' }))
}

/** The people panel at the call. */
export function openVoice() {
  asked.voice = true
  window.dispatchEvent(new CustomEvent('ssn-open', { detail: 'people' }))
}

/** How much of the bottom of the page a phone's keyboard is covering, in pixels. */
export function coveredBy(page: number, view: { height: number; offsetTop: number; scale: number } | null | undefined) {
  // Zoomed in, the visible part is smaller for quite another reason.
  if (!view || view.scale > 1.05) return 0
  const covered = Math.round(page - view.height - view.offsetTop)
  return covered > 80 ? covered : 0
}

export const REPLIES: Record<Sent, string> = {
  sent: '',
  'too fast': 'steady on. one thing at a time.',
  'not allowed': "that one won't go through. say it another way.",
  muted: 'a few people reported you, so typing is off for a few minutes. the ready-made lines still work.',
  alone: 'nobody was near enough to hear.',
}
/** What to say about a line that went out, or didn't. */
export function replyFor(sent: Sent, social: Pick<Social, 'together'>, inRoom: boolean) {
  if (sent !== 'alone') return REPLIES[sent]
  if (inRoom) return ''
  return social.together ? REPLIES.alone : 'only the crows heard that. people answer in the common room.'
}

export const since = (at: number, now: number) => {
  const minutes = Math.floor(Math.max(0, now - at) / 60000)
  return minutes < 1 ? 'now' : minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h`
}
