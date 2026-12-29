/** What a figure is doing with its body. The numbers are read by the shader in figure.ts. Free of three.js, so the crowd can be run without a screen. */
export const ACT = {
  none: 0, floor: 1, seat: 2, step: 3, wave: 4, dance: 5, clap: 6, point: 7, cry: 8, cycle: 9, buggy: 10,
  chat: 11, phone: 12, folded: 13, jump: 14, eat: 15, laugh: 16, lean: 17, guard: 18, watch: 19, hips: 20,
  crouch: 21, cheer: 22, pocket: 23, call: 24, sip: 25, lounge: 26, share: 27, rest: 28, hand: 29, read: 30,
  strum: 31, asleep: 32, cone: 33, facepalm: 34, highfive: 35, shuffle: 36, kuthu: 37, cake: 38, cards: 39, scooter: 40,
  sway: 41, handsup: 42, stepclap: 43,
  punch: 44, kick: 45, ouch: 46, passenger: 47,
} as const
export type ActName = keyof typeof ACT

/** Dance loops a crowd can be asked for: they keep time with the music when the beat is passed on, and sway gently when it is not. */
export const DANCES = ['sway', 'handsup', 'stepclap'] as const satisfies readonly ActName[]

/** How somebody is sitting underneath whatever else they are doing: not at all, on a bench, on a step, or on the ground. */
export const POSTURE = { stand: 0, bench: 1, step: 2, ground: 3 } as const

/** Acts that keep the legs where they are, so they can be done on the move or sitting down. */
const FREE_LEGS = new Set<number>([ACT.none, ACT.wave, ACT.clap, ACT.point, ACT.cry, ACT.chat, ACT.phone, ACT.folded, ACT.eat, ACT.laugh, ACT.guard,
  ACT.watch, ACT.hips, ACT.cheer, ACT.pocket, ACT.call, ACT.sip, ACT.share, ACT.rest, ACT.hand, ACT.read, ACT.strum, ACT.cone, ACT.facepalm, ACT.highfive, ACT.cake, ACT.cards])
export const freeLegs = (act: number) => FREE_LEGS.has(act)

/** How far the hips sit above whatever a seated figure is sitting on. */
export const SEAT = 0.795

/** Metres you cover with one step of your own at a given speed. The feet drawn, the feet heard and the bob of the view all go by this. */
export const stepOf = (speed: number) => Math.min(2.9, 0.6 + 0.272 * speed)

/** Metres covered by one full cycle of both legs at a given ground speed. Small at a shuffle, so feet never slide. */
export function gait(speed: number) {
  if (speed < 0.03) return 0
  return Math.min(4.2, 0.82 + 0.46 * speed) * Math.min(1, (speed / 0.7) ** 0.6)
}

/** One short move of a body, played once: when it began on `stage.time`, and how many seconds it takes. */
export type Stunt = { act: number; at: number; lasts: number }
const smooth = (t: number) => t * t * (3 - 2 * t)
/** How far out a stunt is, 0 to 1 and back: out fast, and back at leisure. */
export const swingOf = ({ at, lasts }: Stunt, time: number) => {
  const t = (time - at) / lasts
  if (t < 0 || t > 1) return 0
  return t < 0.28 ? smooth(t / 0.28) : t < 0.5 ? 1 : 1 - smooth((t - 0.5) / 0.5)
}
