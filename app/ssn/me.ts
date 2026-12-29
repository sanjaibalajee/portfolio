import { AVATAR_CODES, AVATAR_PARTS, packAvatar, randomAvatar, unpackAvatar, type Avatar, type AvatarPart } from '@/lib/ssn-live/avatar'
import { recall, remember } from '@/lib/ssn-world/memory'

/** Says that the saved avatar has changed, whoever changed it. */
const CHANGED = 'ssn-avatar'
const isCode = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value < AVATAR_CODES

let current: Avatar | null = null

/** The avatar this browser goes about as: the saved one, or on a first visit a random one that is then kept. */
export function myAvatar(): Avatar {
  if (current) return current
  const code = recall<number | null>('avatar', null, isCode)
  current = code === null ? randomAvatar() : unpackAvatar(code)
  if (code === null) remember('avatar', packAvatar(current))
  return current
}

/** Keeps it, and tells everyone who asked with `onAvatar`: the page passes it on to the live server. */
export function wearAvatar(avatar: Avatar) {
  current = avatar
  remember('avatar', packAvatar(avatar))
  window.dispatchEvent(new Event(CHANGED))
  return avatar
}

export function onAvatar(listener: () => void) {
  window.addEventListener(CHANGED, listener)
  return () => window.removeEventListener(CHANGED, listener)
}

const nameOf = (avatar: Avatar, part: AvatarPart): string => AVATAR_PARTS[part][avatar[part]]
/** Such as "maroon kurta, curly hair, backpack". */
export function describe(avatar: Avatar) {
  if (avatar.costume) return nameOf(avatar, 'costume')
  const hair = nameOf(avatar, 'hair').replace(/^buzz$/, 'buzz cut')
  const words = [`${nameOf(avatar, 'topColour')} ${nameOf(avatar, 'top')}`]
  // Under a hat the hair is neither here nor there.
  if (!/cap|hat|crown|helmet/.test(nameOf(avatar, 'wear'))) words.push(/bald|cut|bun|ponytail|plait|bob|afro/.test(hair) ? hair : `${hair} hair`)
  for (const part of ['wear', 'carry'] as const) if (avatar[part]) words.push(nameOf(avatar, part))
  return words.join(', ')
}
