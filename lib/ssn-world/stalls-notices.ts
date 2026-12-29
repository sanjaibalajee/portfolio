import { BOARD_TOP } from './fun-place'
import type { Cell, Sketch } from './stalls'
import { fitting } from './stalls-fitting'

/**
 * What is pinned to the notice boards, painted on the spare corner of the shops' sheet, so that all of it goes up in the
 * one call that draws the shops' signs. The clubs, the events and the art are made up.
 */
type Brush = CanvasRenderingContext2D
type Poster = { paper: string; ink: string; accent: string; title: string; line: string; draw: (c: Brush, w: number, h: number) => void }

const dot = (c: Brush, x: number, y: number, r: number) => {
  c.beginPath()
  c.arc(x, y, r, 0, 7)
  c.fill()
}
const path = (c: Brush, points: readonly (readonly [number, number])[]) => {
  c.beginPath()
  for (const [x, y] of points) c.lineTo(x, y)
}

/** Each picture fills the top of its paper, in the accent colour; `w` and `h` are the paper's. */
export const POSTERS: readonly Poster[] = [
  {
    paper: '#1c2340', ink: '#f4efe0', accent: '#f0b322', title: 'segfault', line: 'symposium. free pen',
    draw(c, w, h) {
      // A stack of boxes, with the bottom one gone.
      for (let i = 0; i < 4; i++) c.fillRect(w * (0.26 + i * 0.03), h * (0.1 + i * 0.11), w * 0.42, h * 0.085)
      c.fillStyle = '#d8433a'
      dot(c, w * 0.76, h * 0.56, w * 0.07)
    },
  },
  {
    paper: '#e9dcc0', ink: '#3a1a10', accent: '#b3261e', title: 'waiting for the bus', line: 'a play in one act. it does not come',
    draw(c, w, h) {
      c.fillRect(w * 0.2, h * 0.12, w * 0.6, h * 0.05)
      for (const x of [0.24, 0.74]) c.fillRect(w * x, h * 0.12, w * 0.03, h * 0.42)
      c.fillStyle = '#3a1a10'
      for (const x of [0.38, 0.5, 0.62]) {
        dot(c, w * x, h * 0.33, w * 0.045)
        c.fillRect(w * (x - 0.04), h * 0.36, w * 0.08, h * 0.17)
      }
    },
  },
  {
    paper: '#2c5a3a', ink: '#f1f0dc', accent: '#f1f0dc', title: 'question one', line: 'quiz club. where is the room',
    draw(c, w, h) {
      c.font = `900 ${h * 0.5}px Georgia, serif`
      c.fillText('?', w / 2, h * 0.33)
    },
  },
  {
    paper: '#f0a93a', ink: '#23211d', accent: '#23211d', title: 'unplugged', line: 'music club. the plug point is dead',
    draw(c, w, h) {
      c.lineWidth = w * 0.035
      c.strokeStyle = c.fillStyle
      c.beginPath()
      c.moveTo(w * 0.5, h * 0.32)
      c.bezierCurveTo(w * 0.5, h * 0.62, w * 0.1, h * 0.5, w * 0.02, h * 0.56)
      c.stroke()
      c.fillRect(w * 0.36, h * 0.2, w * 0.28, h * 0.15)
      for (const x of [0.41, 0.54]) c.fillRect(w * x, h * 0.09, w * 0.05, h * 0.12)
    },
  },
  {
    paper: '#f3efe2', ink: '#1f4f6e', accent: '#1f4f6e', title: 'line follower', line: 'robotics. it chose its own line',
    draw(c, w, h) {
      c.lineWidth = w * 0.05
      c.strokeStyle = c.fillStyle
      c.beginPath()
      c.moveTo(w * 0.1, h * 0.5)
      c.bezierCurveTo(w * 0.3, h * 0.1, w * 0.55, h * 0.75, w * 0.9, h * 0.3)
      c.stroke()
      c.fillStyle = '#d8433a'
      c.fillRect(w * 0.55, h * 0.12, w * 0.22, h * 0.1)
      for (const x of [0.59, 0.73]) dot(c, w * x, h * 0.23, w * 0.035)
    },
  },
  {
    paper: '#6b2f4a', ink: '#f8e9d8', accent: '#f0b322', title: 'same sunset', line: 'photo club. forty people, one tower',
    draw(c, w, h) {
      dot(c, w * 0.5, h * 0.34, w * 0.26)
      c.fillStyle = '#2a1222'
      c.fillRect(0, h * 0.5, w, h * 0.06)
      path(c, [[w * 0.46, h * 0.52], [w * 0.47, h * 0.16], [w * 0.5, h * 0.1], [w * 0.53, h * 0.16], [w * 0.54, h * 0.52]])
      c.fill()
    },
  },
  {
    paper: '#d9e8f1', ink: '#23211d', accent: '#23211d', title: 'blitz', line: 'chess. five minutes, two hours of arguing',
    draw(c, w, h) {
      for (let i = 0; i < 16; i++) if ((i + Math.floor(i / 4)) % 2) c.fillRect(w * (0.2 + (i % 4) * 0.15), h * (0.1 + Math.floor(i / 4) * 0.107), w * 0.15, h * 0.107)
      c.fillStyle = '#c8322a'
      dot(c, w * 0.42, h * 0.37, w * 0.06)
    },
  },
  {
    paper: '#c8322a', ink: '#fff6d8', accent: '#fff6d8', title: 'overnight', line: 'hackathon. 24 hours, 23 of setup',
    draw(c, w, h) {
      dot(c, w * 0.5, h * 0.32, w * 0.3)
      c.fillStyle = '#c8322a'
      dot(c, w * 0.62, h * 0.27, w * 0.25)
    },
  },
]

type Note = { paper: string; head: string; lines: readonly string[]; stub?: string }
export const NOTES: readonly Note[] = [
  { paper: '#fdfcf5', head: 'attendance', lines: ['below 75 per cent:', 'list attached. see the back also'] },
  { paper: '#f4e7b8', head: 'cycle for sale', lines: ['condition: cycle', 'brakes extra'], stub: 'call' },
  { paper: '#fdfcf5', head: 'record submission', lines: ['friday, before four', 'four means before four'] },
  { paper: '#f1d0d6', head: 'room mate wanted', lines: ['must own an alarm', 'must not use it'] },
  { paper: '#d9e8f1', head: 'lost: umbrella', lines: ['black. like yours', 'please check yours'] },
  { paper: '#fdfcf5', head: 'xerox', lines: ['one side · two side · spiral', 'no credit. ten minutes'] },
]

const [LEFT, TOP] = [404, 1296]
const POSTER = [150, 210] as const
const NOTE = [204, 156] as const
export const posterCell = (i: number): Cell => [LEFT + (i % 4) * (POSTER[0] + 4), TOP + Math.floor(i / 4) * (POSTER[1] + 4), ...POSTER]
export const noteCell = (i: number): Cell => [LEFT + (i % 3) * (NOTE[0] + 3), TOP + 2 * (POSTER[1] + 4) + Math.floor(i / 3) * (NOTE[1] + 3), ...NOTE]
/** Lettering over the two counters, in the gaps between the shops' own boards. */
const WORDS: readonly (readonly [text: string, cell: Cell])[] = [['xerox', [644, 180, 376, 72]], ['lost & found', [4, 994, 330, 28]]]

const fitted = (c: Brush, text: string, x: number, y: number, size: number, width: number, font: string) => {
  const set = (px: number) => void (c.font = font.replace('$', String(px)))
  set(fitting(size, width, px => {
    set(px)
    return c.measureText(text).width
  }))
  c.fillText(text, x, y)
}

/** Paints them all, one at a time. Called while the shops' sheet is being painted, on the same canvas. */
export function* paintNotices(c: Brush): Generator<undefined, void> {
  const paper = ([x, y, w, h]: Cell, colour: string, paint: (w: number, h: number) => void) => {
    c.save()
    c.translate(x, y)
    c.beginPath()
    c.rect(0, 0, w, h)
    c.clip()
    c.fillStyle = colour
    c.fillRect(0, 0, w, h)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    paint(w, h)
    c.restore()
  }
  /** Two lines at most, broken where they come out most even. */
  const wrapped = (text: string, x: number, y: number, size: number, width: number) => {
    const words = text.split(' ')
    let cut = 1
    for (let i = 1; i < words.length; i++) if (Math.abs(words.slice(0, i).join(' ').length - text.length / 2) < Math.abs(words.slice(0, cut).join(' ').length - text.length / 2)) cut = i
    const lines = text.length > 16 ? [words.slice(0, cut).join(' '), words.slice(cut).join(' ')] : [text]
    lines.forEach((line, i) => fitted(c, line, x, y + (i - (lines.length - 1) / 2) * size * 1.15, size, width, '600 $px Verdana, sans-serif'))
  }
  for (const [i, { paper: colour, ink, accent, title, line, draw }] of POSTERS.entries()) {
    yield
    paper(posterCell(i), colour, (w, h) => {
      c.fillStyle = accent
      draw(c, w, h)
      c.fillStyle = ink
      fitted(c, title, w / 2, h * 0.7, 30, w * 0.9, '900 $px Georgia, serif')
      wrapped(line, w / 2, h * 0.86, 14, w * 0.92)
    })
  }
  for (const [i, { paper: colour, head, lines, stub }] of NOTES.entries()) {
    yield
    paper(noteCell(i), colour, (w, h) => {
      c.fillStyle = '#23211d'
      fitted(c, head, w / 2, h * 0.24, 27, w * 0.92, '700 $px Verdana, sans-serif')
      c.fillRect(w * 0.08, h * 0.37, w * 0.84, 2)
      lines.forEach((line, k) => fitted(c, line, w / 2, h * (0.52 + k * 0.17), 17, w * 0.92, '400 $px Verdana, sans-serif'))
      if (!stub) return
      // Slips to tear off along the foot. One has gone.
      for (let k = 0; k < 6; k++) {
        c.fillStyle = k === 4 ? '#3f6b4a' : '#fff6d8'
        c.fillRect((w / 6) * k + 1, h * 0.8, w / 6 - 2, h * 0.2)
        c.fillStyle = '#23211d'
        if (k !== 4) c.fillText(stub, (w / 6) * (k + 0.5), h * 0.9)
      }
    })
  }
  yield
  for (const [text, cell] of WORDS) paper(cell, '#f1ecdc', (w, h) => {
    c.fillStyle = '#b3261e'
    fitted(c, text, w / 2, h * 0.54, h * 0.86, w * 0.94, 'italic 700 $px Georgia, serif')
  })
}

/** What is up on each board, left to right: posters by number, and pairs of notices one above the other. */
const PINNED: readonly (readonly (number | readonly [number, number])[])[] = [[7, [2, 3], 3], [0, [4, 1], 2], [5, [3, 0], 6], [1, [0, 1], 4]]

/** The papers on one board, drawn in the board's own frame. */
export function pinUp(s: Sketch, board: number) {
  PINNED[board % PINNED.length].forEach((what, k) => {
    const u = -0.5 + k * 0.5
    if (typeof what === 'number') return s.sign(posterCell(what), u, BOARD_TOP - 0.49, 0.05, 0.58, 0.81)
    what.forEach((note, i) => s.sign(noteCell(note), u, BOARD_TOP - 0.29 - i * 0.4, 0.055, 0.38, 0.29))
  })
}
export const xeroxSigns = (s: Sketch) => {
  s.sign(WORDS[0][1], 0, 2.32, 0.03, 1.5, 0.29)
  s.sign(noteCell(5), 0.98, 1.5, 0.03, 0.42, 0.32)
}
export const lostSign = (s: Sketch) => s.sign(WORDS[1][1], 0, 0.62, 0.36, 1.3, 0.11)
