export type Point = [number, number]

export type Building = {
  id: number
  name?: string
  levels: number
  outer: Point[]
  holes?: Point[][]
  kind: 'block' | 'hostel'
  roof: 'c' | 'r' | 's' | 'w'
  rough?: boolean
}

export type Campus = {
  source: string
  boundary: Point[]
  buildings: Building[]
  roads: { kind: string; width: number; line: Point[] }[]
  areas: { kind: string; ring: Point[] }[]
}

/** `pitch` is how far up you look when you land there, in radians. */
export type Place = { id: string; label: string; at: Point; look: Point; pitch?: number }

/** Anything that needs the clock or the camera each frame. */
export type Tick = (time: number, delta: number) => void

/** One block of a building with a single roof height. A building with a taller stair tower is two wings. */
export type Wing = {
  outer: Point[]
  holes?: Point[][]
  floors: number
  /** Height of its lowest floor, for bridges and overhangs. */
  base?: number
  roof: 'grey' | 'white' | 'red' | 'sheet' | 'glass' | 'deck'
  /** Fields of solar panels, as traced on the roof. */
  solar?: Point[][]
  skylights?: Point[][]
  /** Stair heads and tank rooms standing on the roof, height in metres. */
  heads?: { ring: Point[]; height: number }[]
}

export type Hall = {
  id: string
  name?: string
  /** Lettering on the wall, only where a photo shows it or the department is certain. */
  sign?: string
  kind: 'academic' | 'hostel' | 'hall' | 'house' | 'shed' | 'site'
  look: 'old-white' | 'blue-white' | 'new-white' | 'concrete' | 'red-tile' | 'sheet'
  wings: Wing[]
  /** The main door, and the direction it faces. */
  door?: { at: Point; face: Point }
}

export type Traced = {
  region: string
  buildings: Hall[]
  roads: { kind: string; width: number; line: Point[] }[]
  areas: { kind: string; ring: Point[] }[]
}
