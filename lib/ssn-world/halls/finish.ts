import type { Hall } from '../types'
import { WALL, type WallKind } from './facade'

export type Compass = 'n' | 'e' | 's' | 'w'
/** One kind of wall all the way up, or one per floor from the ground: the last repeats. */
export type Pattern = WallKind | WallKind[]

/** A row of columns standing in front of a wall, holding a slab. */
export type Colonnade = {
  /** How far out the columns stand. */
  depth: number
  /** Metres between one pair (or one column) and the next. */
  spacing: number
  pair?: boolean
  /** Also a pair of full-height columns at each end, under a deep roof edge. */
  giant?: boolean
}

/** Something true of some walls of a building: those whose middle lies in `box` and that face `side`. */
export type Rule = {
  box?: [number, number, number, number]
  side?: Compass
  /** Only walls facing an inner court. */
  court?: boolean
  wing?: number
  wall?: Pattern
  hoods?: boolean
  shutters?: string
  colonnade?: Colonnade
  /** Lettering on this wall, `level` floors up from the ground floor. */
  sign?: { text: string; level: number; size?: number; ink?: string }
  /** No trimmings at all. */
  bare?: boolean
}

/** What the surveys and photos say about one building that its outline alone cannot. */
export type Finish = {
  wall?: Pattern
  /** A sunshade over every window. */
  hoods?: boolean
  /** Height of the blank wall above the top windows. */
  parapet?: number
  rules?: Rule[]
  /** Lettering over the door instead of the one in the survey; null for none. */
  sign?: string | null
  ink?: string
  /** The way in: a plain porch unless said otherwise. */
  entrance?: 'porch' | 'portico' | 'none'
}

const VIOLET = '#3a3560'
const BLACK = '#1c1c1e'
const TEAL = '#2a6480'
const NAVY = '#27406b'

const twin = (band: [number, number, number, number], text: string | null): Finish => ({
  // The long black window band on the ground floor, separate windows above it.
  wall: [WALL.wide, WALL.punched],
  parapet: 1.3,
  sign: null,
  rules: [
    { box: band, side: 's', wall: [WALL.ribbon, WALL.tall], ...(text && { sign: { text, level: 0.93, size: 0.42, ink: NAVY } }) },
    { side: 'n', wall: [WALL.ribbon, WALL.punched] },
    { court: true, wall: WALL.corridor },
  ],
})

/** The east and west arms of the electronics block show the same front to the walk. */
const signBay = (box: [number, number, number, number], text?: string): Rule => ({
  box, side: 'n', wall: WALL.tall, shutters: VIOLET, colonnade: { depth: 1.5, spacing: 5.2, pair: true, giant: true },
  ...(text && { sign: { text, level: 1.02, size: 0.4, ink: TEAL } }),
})

const department: Finish = { wall: WALL.punched, hoods: true, parapet: 1 }

const BY_ID: Record<string, Finish> = {
  it: twin([3, 18, 162, 166], 'INFORMATION TECHNOLOGY'),
  // Its lettering has not been seen; the twin next door has it in the same place.
  cse: twin([46, 61, 161, 165], 'COMPUTER SCIENCE & ENGINEERING'),
  'cse-annexe': {
    wall: [WALL.wide, WALL.triple], parapet: 1, sign: null,
    rules: [{ wing: 1, wall: WALL.plain, sign: { text: 'CSE ANNEXE', level: 3.2, size: 0.5, ink: NAVY } }],
  },
  ece: {
    wall: WALL.punched, parapet: 1.5, sign: null, entrance: 'portico',
    rules: [signBay([-20, 20, 186, 188], 'ELECTRONICS & COMMUNICATION ENGINEERING'), signBay([-147, -107, 188, 190])],
  },
  admin: {
    wall: WALL.tall, parapet: 1.3, ink: BLACK,
    rules: [{ box: [-140, -138, 66, 99], side: 'e', wall: WALL.tall, colonnade: { depth: 1.6, spacing: 5.4, pair: true } }],
  },
  cdc: {
    wall: WALL.punched, parapet: 1.5, sign: null,
    rules: [
      { box: [-61, -58, 104, 118], side: 'w', wall: WALL.glass, bare: true },
      { box: [-57, -55, 86, 105], side: 'w', sign: { text: 'CAREER DEVELOPMENT CENTRE', level: 3.2, size: 0.5, ink: NAVY } },
      { side: 'n', wall: WALL.tall },
    ],
  },
  // The central library, across the road from the old ECE block.
  'cdc-south': { wall: WALL.tall, parapet: 1.2, ink: TEAL, rules: [{ box: [-76, -74, 134, 160], side: 'w', colonnade: { depth: 1.2, spacing: 6, pair: true } }] },
  mech: { wall: WALL.tall, parapet: 1, rules: [{ court: true, wall: WALL.corridor }] },
  eee: department,
  civil: department,
  chemical: department,
  bme: department,
  'link-west': { wall: WALL.corridor, entrance: 'none' },
  'link-east': { wall: WALL.corridor, entrance: 'none' },
  auditorium: { wall: [WALL.wide, WALL.plain], sign: 'MAIN AUDITORIUM', parapet: 1.2, ink: '#2f5fa8' },
  law: { wall: WALL.wide, parapet: 1, rules: [{ court: true, wall: WALL.glass, bare: true }] },
  management: { wall: WALL.tall, parapet: 1.1, rules: [{ court: true, wall: WALL.corridor }] },
  'ece-south': { wall: WALL.ribbon, rules: [{ side: 's', wall: WALL.corridor }] },
  // The dark granite centre round the way in.
  'university-north': { rules: [{ box: [-497, -477, 10, 30], wall: WALL.granite, bare: true }] },
  'university-south': { rules: [{ box: [-474, -454, 36, 42], wall: WALL.granite, bare: true }] },
  'gents-hostel-9': { wall: WALL.punched, hoods: true },
  'gents-hostel-1': { ink: NAVY },
  'water-tower': { wall: WALL.plain, entrance: 'none' },
  // A shop's name board hangs on the south wall here, so that stretch stays flat and empty.
  'dining-hall': { entrance: 'none', rules: [{ box: [-93, -73, -83.5, -81.5], side: 's', wall: WALL.plain, bare: true }] },
}

export const finishOf = (hall: Hall): Finish => BY_ID[hall.id] ?? {}

/** The wall every building of this sort has unless told otherwise. */
export function usual(hall: Hall): Pattern {
  if (hall.kind === 'site') return WALL.frame
  if (hall.look === 'sheet') return WALL.sheet
  if (hall.kind === 'shed') return WALL.plain
  if (hall.kind === 'hostel') return WALL.hostel
  if (hall.look === 'new-white') return WALL.ribbon
  if (hall.kind === 'hall') return WALL.tall
  return WALL.punched
}

export const pick = (pattern: Pattern, level: number): WallKind => (typeof pattern === 'number' ? pattern : pattern[Math.min(level, pattern.length - 1)])
