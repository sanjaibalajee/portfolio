import { AVATAR_CODES, AVATAR_PARTS, packAvatar, randomAvatar, unpackAvatar, type Avatar, type AvatarPart } from '../ssn-live/avatar'
import { NAME_FIRST, NAME_SECOND, NAMES } from '../ssn-live/protocol'
import { isNumber, recall, remember } from './memory'

/**
 * What the wardrobe and the hostel room remember, and the rules for changing it. No three.js and no DOM beyond
 * local storage, so all of it can be tested without a browser.
 */

/** The colours behind the names in AVATAR_PARTS, in the same order. */
export const PALETTE = {
  skin: ['#f3d2b3', '#e6bd95', '#d9a877', '#c68f5e', '#ad7647', '#8e5c36', '#6f452a', '#4f301f'],
  hairColour: ['#17120f', '#2c1d15', '#4c3222', '#8a3d1f', '#8d8a86', '#c9a45c', '#2f6fd0', '#e0679a'],
  topColour: ['#f1ede2', '#1d1d21', '#27375c', '#7fb2dd', '#1f7a78', '#3f8a57', '#a9c94a', '#e8bf3a', '#e8792b', '#c93a30', '#7a2530', '#e089a6', '#6c4aa0', '#b3a3dc', '#7a5236', '#8b8d90'],
  bottomColour: ['#2b3b5c', '#7b9cc4', '#1c1d22', '#6b7078', '#b59f73', '#ece8dc', '#6e2630', '#3c5a3a'],
} as const
export type Swatch = keyof typeof PALETTE

const index = <P extends AvatarPart>(part: P, name: (typeof AVATAR_PARTS)[P][number]) => (AVATAR_PARTS[part] as readonly string[]).indexOf(name)

type Named = { [P in AvatarPart]?: (typeof AVATAR_PARTS)[P][number] }
const PLAIN: Avatar = {
  skin: 4, hair: 0, hairColour: 0, face: 0, top: 0, topColour: 2, bottom: 0, bottomColour: 0, shoes: 0, wear: 0, carry: 0, costume: 0, height: 1, build: 1,
}

/** An avatar from names rather than numbers. A name that isn't in the lists comes out as the first choice. */
export function lookOf(named: Named): Avatar {
  const avatar = { ...PLAIN }
  for (const part of Object.keys(named) as AvatarPart[]) avatar[part] = Math.max(0, index(part, named[part] as never))
  return avatar
}

export const READY_MADE: readonly { name: string; note: string; look: Named }[] = [
  { name: 'topper', note: 'front row, three pens', look: { skin: 'wheat', hair: 'side part', face: 'calm', top: 'checked shirt', topColour: 'sky', bottom: 'chinos', bottomColour: 'khaki', shoes: 'sandals', wear: 'glasses', carry: 'backpack', build: 'slim' } },
  { name: 'last bencher', note: 'present, technically', look: { skin: 'bronze', hair: 'messy', face: 'smug', top: 'hoodie', topColour: 'black', bottom: 'joggers', bottomColour: 'grey', shoes: 'slippers', wear: 'headphones', height: 'tall' } },
  { name: 'hosteller in veshti', note: 'mess is at 7:30', look: { skin: 'caramel', hair: 'short', face: 'moustache', top: 't-shirt', topColour: 'white', bottom: 'veshti', bottomColour: 'white', shoes: 'slippers', build: 'broad' } },
  { name: 'dancer', note: 'culturals are in march', look: { skin: 'honey', hair: 'bun', face: 'grin', top: 'crop jacket', topColour: 'pink', bottom: 'joggers', bottomColour: 'black', shoes: 'sneakers', wear: 'flower', build: 'slim' } },
  { name: 'footballer', note: 'left wing, allegedly', look: { skin: 'cocoa', hair: 'buzz', face: 'grin', top: 'football jersey', topColour: 'red', bottom: 'shorts', bottomColour: 'black', shoes: 'sports shoes', carry: 'football' } },
  { name: 'freshers\' day', note: 'ironed, for once', look: { skin: 'sand', hair: 'plait', hairColour: 'dark brown', face: 'smile', top: 'saree', topColour: 'maroon', bottom: 'skirt', bottomColour: 'maroon', shoes: 'sandals', wear: 'flower' } },
  { name: 'lab coat at 8 am', note: 'the record is not written', look: { skin: 'caramel', hair: 'ponytail', face: 'sleepy', top: 'lab coat', topColour: 'white', bottom: 'jeans', bottomColour: 'indigo', shoes: 'sneakers', wear: 'glasses', carry: 'drafter' } },
  { name: 'sports quota', note: 'excused from first hour', look: { skin: 'espresso', hair: 'spikes', face: 'smile', top: 'cricket whites', topColour: 'white', bottom: 'joggers', bottomColour: 'white', shoes: 'sports shoes', wear: 'cap', carry: 'cricket bat', height: 'tall', build: 'broad' } },
  { name: 'film club', note: 'it is called cinema', look: { skin: 'wheat', hair: 'curly', hairColour: 'brown', face: 'beard', top: 'kurta', topColour: 'brown', bottom: 'jeans', bottomColour: 'black', shoes: 'boots', wear: 'scarf', carry: 'camera', build: 'slim' } },
  { name: 'sleepy', note: 'the 7:10 bus did this', look: { skin: 'honey', hair: 'messy', face: 'sleepy', top: 'hoodie', topColour: 'grey', bottom: 'shorts', bottomColour: 'grey', shoes: 'slippers', height: 'short' } },
]

/** A valid avatar from anything at all: a stranger's storage is not to be trusted. */
export const tidy = (avatar: Avatar) => unpackAvatar(packAvatar(avatar))

/** Indigo, black, khaki and white go with anything. */
const EASY_BOTTOMS = [0, 2, 4, 5] as const
const QUIET_TOPS = [0, 1, 2, 3, 4, 5, 10, 14, 15] as const
const pick = <T>(list: readonly T[], random: () => number) => list[Math.floor(random() * list.length)]

/** A random student who looks put together: the lists are fair, the combinations a little curated. */
export function pleasant(random = Math.random): Avatar {
  const avatar = randomAvatar(random)
  if (random() < 0.7) avatar.bottomColour = pick(EASY_BOTTOMS, random)
  if (random() < 0.5) avatar.topColour = pick(QUIET_TOPS, random)
  // A saree or salwar over shorts is a look, but not a first impression.
  const draped = avatar.top === index('top', 'saree') || avatar.top === index('top', 'salwar')
  if (draped && avatar.bottom === index('bottom', 'shorts')) avatar.bottom = index('bottom', 'skirt')
  if (avatar.top === index('top', 'lab coat') || avatar.top === index('top', 'cricket whites')) avatar.topColour = 0
  if (avatar.wear === index('wear', 'mask') || avatar.wear === index('wear', 'helmet')) avatar.wear = 0
  return tidy(avatar)
}

/** No vowels, no 0 or 1: a code can't spell anything and can be read out over a mess table. */
const LETTERS = '23456789bcdfghjkmnpqrstvwxz'
const BASE = LETTERS.length
const DIGITS = Math.ceil(Math.log(AVATAR_CODES) / Math.log(BASE))
/** None of these share a factor with 27, so one wrong letter always shows. */
const WEIGHTS = [1, 2, 4, 5, 7, 8, 10, 11, 13, 14, 16, 17]

const checkOf = (digits: number[]) => digits.reduce((sum, digit, i) => sum + digit * WEIGHTS[i % WEIGHTS.length], 0) % BASE

/** Twelve letters in three groups: the look, and one letter that catches typing mistakes. */
export function lookCode(avatar: Avatar) {
  let rest = packAvatar(avatar)
  const digits: number[] = []
  for (let i = 0; i < DIGITS; i++) {
    digits.unshift(rest % BASE)
    rest = Math.floor(rest / BASE)
  }
  const letters = [...digits, checkOf(digits)].map(digit => LETTERS[digit]).join('')
  return letters.replace(/(.{4})(?=.)/g, '$1-')
}

/** Reads a code however it was pasted: capitals, spaces, dashes, or a whole link with `look=` in it. Null when it isn't one. */
export function readLook(text: string): Avatar | null {
  if (typeof text !== 'string' || text.length > 400) return null
  const linked = /[?&#]look=([^&#\s]+)/i.exec(text)
  const letters = (linked ? linked[1] : text).toLowerCase().replace(/[\s\-_.]/g, '')
  if (letters.length !== DIGITS + 1) return null
  const digits = [...letters].map(letter => LETTERS.indexOf(letter))
  if (digits.some(digit => digit < 0)) return null
  const check = digits.pop()
  if (check !== checkOf(digits)) return null
  const code = digits.reduce((sum, digit) => sum * BASE + digit, 0)
  if (!Number.isSafeInteger(code) || code >= AVATAR_CODES) return null
  const avatar = unpackAvatar(code)
  // A code from a newer page may name a choice this one doesn't have; that is not this look.
  return packAvatar(avatar) === code ? avatar : null
}

const isCode = (value: unknown): value is number => isNumber(value) && Number.isSafeInteger(value) && value >= 0 && value < AVATAR_CODES
const isName = (value: unknown): value is number => isNumber(value) && Number.isInteger(value) && value >= 0 && value < NAMES

/** Your look. The first time, someone is made up for you, kept, and `fresh` says so. */
export function savedAvatar(random = Math.random): { avatar: Avatar; fresh: boolean } {
  const code = recall<number | null>('avatar', null, (value): value is number | null => isCode(value))
  if (code !== null) return { avatar: unpackAvatar(code), fresh: false }
  const avatar = pleasant(random)
  saveAvatar(avatar)
  return { avatar, fresh: true }
}
export const saveAvatar = (avatar: Avatar) => remember('avatar', packAvatar(avatar))

export const nameIndex = (first: number, second: number) => (first % NAME_FIRST.length) + (second % NAME_SECOND.length) * NAME_FIRST.length
export const nameParts = (name: number) => ({ first: name % NAME_FIRST.length, second: Math.floor(name / NAME_FIRST.length) % NAME_SECOND.length })

export function savedName(random = Math.random) {
  const name = recall<number | null>('name', null, (value): value is number | null => isName(value))
  if (name !== null) return name
  const made = Math.min(NAMES - 1, Math.floor(random() * NAMES))
  saveName(made)
  return made
}
export const saveName = (name: number) => remember('name', isName(name) ? name : 0)

/** What you are trying on, and how to get back to what you had. */
export type Wardrobe = { avatar: Avatar; past: number[] }
const REMEMBERED = 40

export const openWardrobe = (avatar: Avatar): Wardrobe => ({ avatar: tidy(avatar), past: [] })

export function dress(wardrobe: Wardrobe, next: Avatar): Wardrobe {
  const [before, after] = [packAvatar(wardrobe.avatar), packAvatar(next)]
  if (before === after) return wardrobe
  return { avatar: unpackAvatar(after), past: [...wardrobe.past, before].slice(-REMEMBERED) }
}

/** Picking clothes takes a costume off: you chose them to be seen. */
export function wear(wardrobe: Wardrobe, part: AvatarPart, choice: number): Wardrobe {
  if (!Number.isInteger(choice) || choice < 0 || choice >= AVATAR_PARTS[part].length) return wardrobe
  const clothes = part === 'top' || part === 'bottom' || part === 'topColour' || part === 'bottomColour' || part === 'shoes'
  return dress(wardrobe, { ...wardrobe.avatar, [part]: choice, costume: clothes ? 0 : part === 'costume' ? choice : wardrobe.avatar.costume })
}

export function undo(wardrobe: Wardrobe): Wardrobe {
  if (!wardrobe.past.length) return wardrobe
  return { avatar: unpackAvatar(wardrobe.past[wardrobe.past.length - 1]), past: wardrobe.past.slice(0, -1) }
}

/** Someone new, never the same as now. One time in twelve it is a costume, because that is the fun of the button. */
export function surprise(wardrobe: Wardrobe, random = Math.random): Wardrobe {
  for (let tries = 0; tries < 8; tries++) {
    const avatar = pleasant(random)
    if (random() < 1 / 12) avatar.costume = 1 + Math.floor(random() * (AVATAR_PARTS.costume.length - 1))
    const next = dress(wardrobe, avatar)
    if (next !== wardrobe) return next
  }
  return wardrobe
}

/** Arrow keys in a grid of choices. Stays put at the edges rather than wrapping, so the end of a row is felt. */
export function stepGrid(at: number, key: string, columns: number, count: number) {
  if (count <= 0) return 0
  const wide = Math.max(1, columns)
  const moves: Record<string, number> = { ArrowLeft: at - 1, ArrowRight: at + 1, ArrowUp: at - wide, ArrowDown: at + wide, Home: 0, End: count - 1 }
  const next = moves[key]
  if (next === undefined) return at
  // Down from above a short last row lands on its end.
  if (key === 'ArrowDown' && next >= count) return Math.floor(at / wide) < Math.floor((count - 1) / wide) ? count - 1 : at
  return next < 0 || next >= count ? at : next
}

/** What is on the wall: one of the printed posters, or a note in your own words. Nobody else ever sees these. */
export type Pin = { slot: number; art: number } | { slot: number; text: string }
export const WALL_SLOTS = 6
export const NOTE_LENGTH = 60
export const POSTER_NAMES = [
  'attendance, a horror film', 'the proxy boys, live', 'monsoon semester', 'filter coffee', 'last over', 'department of mongoose studies',
  'kalavakkam, 6 pm', 'timetable (aspirational)', 'arrear club', 'wifi, an urban legend',
] as const

/** One line, nothing a screen can't draw, never longer than fits the paper. */
export const cleanNote = (text: string) =>
  text.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NOTE_LENGTH)

const isPin = (value: unknown): value is Pin => {
  if (typeof value !== 'object' || value === null) return false
  const { slot, art, text } = value as { slot?: unknown; art?: unknown; text?: unknown }
  if (!isNumber(slot) || !Number.isInteger(slot) || slot < 0 || slot >= WALL_SLOTS) return false
  if (text !== undefined) return typeof text === 'string' && text.length > 0 && text.length <= NOTE_LENGTH && text === cleanNote(text)
  return isNumber(art) && Number.isInteger(art) && art >= 0 && art < POSTER_NAMES.length
}

/** Puts something up in the first free place, or says no when the wall is full or the note is empty. */
export function pinUp(pins: readonly Pin[], what: { art: number } | { text: string }): Pin[] | null {
  const slot = Array.from({ length: WALL_SLOTS }, (_, i) => i).find(i => !pins.some(pin => pin.slot === i))
  if (slot === undefined) return null
  const pin = 'text' in what ? { slot, text: cleanNote(what.text) } : { slot, art: what.art }
  return isPin(pin) ? [...pins, pin] : null
}
export const takeDown = (pins: readonly Pin[], slot: number) => pins.filter(pin => pin.slot !== slot)

export type RoomState = {
  fan: boolean
  light: boolean
  lamp: boolean
  fairy: boolean
  /** When the plant last had water, in milliseconds, or 0 for never. */
  watered: number
  pins: Pin[]
}

export const EMPTY_ROOM: RoomState = { fan: true, light: true, lamp: false, fairy: true, watered: 0, pins: [{ slot: 0, art: 1 }, { slot: 1, art: 3 }, { slot: 5, art: 6 }] }

const flag = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback)

/** The room as it was left. Anything odd in storage is replaced piece by piece, never thrown out whole. */
export function savedRoom(): RoomState {
  const stored = recall<Record<string, unknown> | null>('room', null, (value): value is Record<string, unknown> | null => typeof value === 'object' && value !== null && !Array.isArray(value))
  if (!stored) return { ...EMPTY_ROOM, pins: [...EMPTY_ROOM.pins] }
  const pins: Pin[] = []
  for (const pin of Array.isArray(stored.pins) ? stored.pins.slice(0, 24) : EMPTY_ROOM.pins) {
    if (isPin(pin) && !pins.some(other => other.slot === pin.slot)) pins.push('text' in pin ? { slot: pin.slot, text: pin.text } : { slot: pin.slot, art: pin.art })
  }
  return {
    fan: flag(stored.fan, EMPTY_ROOM.fan), light: flag(stored.light, EMPTY_ROOM.light), lamp: flag(stored.lamp, EMPTY_ROOM.lamp), fairy: flag(stored.fairy, EMPTY_ROOM.fairy),
    watered: isNumber(stored.watered) && stored.watered > 0 ? stored.watered : 0, pins,
  }
}
export const saveRoom = (room: RoomState) => remember('room', room)

const DAY = 86_400_000
/** 1 just watered, 0 after two days without: how upright the plant stands. */
export const plantHealth = (watered: number, now: number) => (watered <= 0 ? 0.25 : Math.max(0, Math.min(1, 1 - (now - watered) / (2 * DAY))))

/** The campus clock as people say it: 7:05 am, 12:30 pm. */
export function clockText(hour: number) {
  const minutes = Math.floor((((hour % 24) + 24) % 24) * 60 + 1e-6)
  const [h, m] = [Math.floor(minutes / 60), minutes % 60]
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`
}

/** What the window has to say about outside. */
export function weatherText(air: { hour: number; rain: number; cloud: number; mist: number; night: number }) {
  const sky = air.rain > 0.6 ? 'pouring. the clothes on the line outside are someone else\'s problem'
    : air.rain > 0.15 ? 'raining a little. umbrella weather, if you own one'
    : air.mist > 0.4 ? 'misty. the tower is a rumour'
    : air.night > 0.7 ? (air.cloud > 0.6 ? 'dark and cloudy' : 'dark. the hostel lights are on')
    : air.cloud > 0.7 ? 'cloudy. chennai is thinking about it'
    : air.hour > 11 && air.hour < 15.5 ? 'hot. stay in' : 'clear'
  return `${clockText(air.hour)} on campus. ${sky}.`
}
