import type { Clip } from './sound'

/** Keeps the campus from chattering: how often each family of sounds may be heard, and how many of it at once. */
export type Family = {
  /** Which volume it follows. */
  bus: 'around' | 'effects'
  /** At least this many seconds between the start of one and the next. */
  gap: number
  most: number
}

export const FAMILIES = {
  step: { bus: 'effects', gap: 0.2, most: 2 },
  body: { bus: 'effects', gap: 0.3, most: 2 },
  ball: { bus: 'effects', gap: 0.14, most: 3 },
  bell: { bus: 'effects', gap: 3, most: 1 },
  /** A horn or bell of your own, which should answer whenever you press it. */
  own: { bus: 'effects', gap: 0.6, most: 1 },
  win: { bus: 'effects', gap: 0.5, most: 1 },
  pop: { bus: 'effects', gap: 0.5, most: 1 },
  bird: { bus: 'around', gap: 3, most: 1 },
  cricket: { bus: 'around', gap: 8, most: 1 },
  frog: { bus: 'around', gap: 0.4, most: 2 },
  drip: { bus: 'around', gap: 0.5, most: 2 },
  thunder: { bus: 'around', gap: 14, most: 1 },
  horn: { bus: 'around', gap: 15, most: 1 },
  crowd: { bus: 'around', gap: 5, most: 1 },
} as const satisfies Record<string, Family>
export type FamilyName = keyof typeof FAMILIES

const LISTS: Partial<Record<FamilyName, Clip[]>> = {
  step: ['stone0', 'stone1', 'stone2', 'stone3', 'grass0', 'grass1', 'grass2', 'grass3', 'floor0', 'floor1', 'floor2', 'floor3', 'wet0', 'wet1', 'wet2', 'wet3'],
  body: ['jump', 'land'],
  ball: ['kick', 'bat', 'wicket'],
  own: ['hornCycle'],
  win: ['goal', 'pickup', 'birthday'],
  pop: ['emote'],
  bird: ['koel', 'mynah1', 'mynah2', 'crow', 'tweet1', 'tweet2', 'dove'],
  cricket: ['cricket1', 'cricket2'],
  frog: ['frog', 'tok'],
  drip: ['drip'],
  thunder: ['thunder'],
  horn: ['hornBus', 'hornCar', 'hornAuto'],
  crowd: ['cheer', 'groan'],
}
const OF = new Map(Object.entries(LISTS).flatMap(([name, clips]) => clips.map(clip => [clip, name as FamilyName] as const)))
export const familyOf = (clip: Clip): FamilyName => OF.get(clip) ?? 'bell'

/** Lets a sound through, or doesn't. */
export class Gate {
  private last = new Map<FamilyName, number>()
  private playing = new Map<FamilyName, number>()
  private total = 0

  constructor(private most: number) {}

  enter(name: FamilyName, now: number) {
    const { gap, most } = FAMILIES[name]
    const playing = this.playing.get(name) ?? 0
    if (this.total >= this.most || playing >= most || now - (this.last.get(name) ?? -Infinity) < gap) return false
    this.last.set(name, now)
    this.playing.set(name, playing + 1)
    this.total++
    return true
  }

  leave(name: FamilyName) {
    this.playing.set(name, Math.max(0, (this.playing.get(name) ?? 0) - 1))
    this.total = Math.max(0, this.total - 1)
  }
}

/** The loudest a sample can come out: a little under -3 dB of full. */
export const CEILING = 0.7
/** Untouched up to here, then bent gently towards the ceiling. */
const STRAIGHT = 0.4
export const soften = (x: number) => {
  const size = Math.abs(x)
  return size <= STRAIGHT ? x : Math.sign(x) * (STRAIGHT + (CEILING - STRAIGHT) * Math.tanh((size - STRAIGHT) / (CEILING - STRAIGHT)))
}

export const LIMIT = { threshold: -14, ratio: 6 }
/** Browsers turn a compressor's output up by a fixed rule, here 7 dB, even when it has nothing to do. This turns it back down. */
export const TRIM = 10 ** ((LIMIT.threshold * (1 - 1 / LIMIT.ratio) * 0.6) / 20)
