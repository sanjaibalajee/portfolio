/** The notice board: ready-made notes and stamps, never anything typed or drawn, so there is nothing rude to take down. */

export const NOTES = [
  'need one more for carrom', 'lost: one umbrella. it was raining', 'found: one left slipper', 'bus leaves at 4:30. it really does',
  'whoever has the queen, return her', 'notes for tomorrow, anyone', 'rishabs after last hour', 'i was here', 'the cooler cools. confirmed',
  'who ate my samosa', 'project partner wanted. must exist', 'all the best for internals', 'free advice. ask the sofa', 'cycle for sale. brakes optional',
  'sleeping. do not pin here', 'happy birthday to whoever', 'this board is full of lies', 'meet at the tower, 5 pm',
] as const
export const STAMPS = ['smile', 'tea', 'cat', 'star', 'heart', 'bus', 'plane', 'samosa', 'umbrella', 'crow', 'flower', 'arrow'] as const
export const PAPERS = ['#fff3b0', '#ffd6d1', '#d3ecff', '#dcf5d0', '#f3e3ff', '#ffffff'] as const

export type Pin = {
  kind: 'note' | 'stamp'
  /** Position in NOTES or STAMPS. */
  which: number
  /** 0 to 1 across and down the board. */
  x: number
  y: number
  /** Position in PAPERS; for a stamp, its ink. */
  paper: number
  /** A small lean, -1 to 1. */
  lean: number
}
export type Pinned = { serial: number; pins: Pin[] }

/** As many as fit in one message. The oldest falls off when another goes up. */
export const MOST_PINS = 15
const MARK = 0xb0
const STAMP = 128
export const PIN_BYTES = 63

const share = (value: number) => Math.max(0, Math.min(1, value))

export function pinUp({ serial, pins }: Pinned, pin: Pin): Pinned {
  return { serial: (serial + 1) & 0xffff, pins: [...pins.slice(-(MOST_PINS - 1)), { ...pin, x: share(pin.x), y: share(pin.y) }] }
}

export function packPins({ serial, pins }: Pinned) {
  const bytes = new Uint8Array(PIN_BYTES)
  bytes.set([MARK, serial >> 8, serial & 255])
  pins.slice(-MOST_PINS).forEach(({ kind, which, x, y, paper, lean }, i) => {
    bytes.set([(which + 1) | (kind === 'stamp' ? STAMP : 0), Math.round(x * 255), Math.round(y * 255), paper | ((Math.round(lean * 7) + 8) << 4)], 3 + i * 4)
  })
  return bytes
}

export function unpackPins(bytes: Uint8Array): Pinned | null {
  if (bytes.length !== PIN_BYTES || bytes[0] !== MARK) return null
  const pins: Pin[] = []
  for (let i = 3; i < PIN_BYTES; i += 4) {
    if (!bytes[i]) continue
    const kind = bytes[i] & STAMP ? 'stamp' : 'note'
    const which = (bytes[i] & 127) - 1
    const paper = bytes[i + 3] & 15
    const lean = (bytes[i + 3] >> 4) - 8
    if (which < 0 || which >= (kind === 'stamp' ? STAMPS : NOTES).length || paper >= PAPERS.length || Math.abs(lean) > 7) return null
    pins.push({ kind, which, x: bytes[i + 1] / 255, y: bytes[i + 2] / 255, paper, lean: lean / 7 })
  }
  return { serial: (bytes[1] << 8) | bytes[2], pins }
}

/** The later of two, by a count that comes round again after 65,536. */
export function believePins(ours: { serial: number }, theirs: { serial: number }) {
  const ahead = (theirs.serial - ours.serial) & 0xffff
  return ahead > 0 && ahead < 0x8000
}

/** What is up when nobody has been in yet. */
export const FIRST_PINS: Pinned = {
  serial: 0,
  pins: [
    { kind: 'note', which: 0, x: 0.16, y: 0.24, paper: 0, lean: -0.4 },
    { kind: 'note', which: 9, x: 0.44, y: 0.72, paper: 1, lean: 0.3 },
    { kind: 'note', which: 3, x: 0.78, y: 0.27, paper: 2, lean: 0.2 },
    { kind: 'stamp', which: 9, x: 0.6, y: 0.25, paper: 2, lean: 0.4 },
    { kind: 'stamp', which: 1, x: 0.82, y: 0.74, paper: 0, lean: -0.3 },
    { kind: 'note', which: 14, x: 0.17, y: 0.74, paper: 3, lean: 0.5 },
  ],
}
