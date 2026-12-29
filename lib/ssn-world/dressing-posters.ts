import { POSTER_NAMES, type Pin } from './dressing-store'

/**
 * The printed posters and the handwritten notes, painted on a canvas. The room's wall and the picker in the panel
 * both use these, so what you choose is what goes up. All of it is made up: no real films, bands, people or brands.
 */
type Brush = CanvasRenderingContext2D
type Art = { paper: string; ink: string; accent: string; lines: readonly string[]; draw: (c: Brush, w: number, h: number, accent: string, ink: string) => void }

const disc = (c: Brush, x: number, y: number, r: number) => {
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.fill()
}

const ARTS: readonly Art[] = [
  {
    paper: '#15181d', ink: '#e9e4d6', accent: '#c93a30', lines: ['attendance', 'a horror film'],
    draw(c, w, h, accent) {
      c.fillStyle = accent
      c.font = `900 ${h * 0.3}px Georgia, serif`
      c.fillText('74%', w / 2, h * 0.36)
      c.fillRect(w * 0.2, h * 0.52, w * 0.6, h * 0.012)
    },
  },
  {
    paper: '#e8bf3a', ink: '#1d1d21', accent: '#7a2530', lines: ['the proxy boys', 'live at the oat. one night only, again'],
    draw(c, w, h, accent, ink) {
      c.strokeStyle = ink
      c.lineWidth = h * 0.012
      for (let i = 0; i < 5; i++) {
        c.beginPath()
        c.moveTo(w * 0.12, h * (0.2 + i * 0.07))
        c.bezierCurveTo(w * 0.35, h * (0.12 + i * 0.07), w * 0.65, h * (0.28 + i * 0.07), w * 0.88, h * (0.2 + i * 0.07))
        c.stroke()
      }
      c.fillStyle = accent
      disc(c, w * 0.7, h * 0.3, h * 0.05)
    },
  },
  {
    paper: '#27375c', ink: '#dfe9ec', accent: '#7fb2dd', lines: ['monsoon semester', 'a film nobody finished'],
    draw(c, w, h, accent) {
      c.strokeStyle = accent
      c.lineWidth = h * 0.008
      for (let i = 0; i < 26; i++) {
        const [x, y] = [w * ((i * 0.381) % 1), h * (0.08 + ((i * 0.618) % 0.5))]
        c.beginPath()
        c.moveTo(x, y)
        c.lineTo(x - w * 0.03, y + h * 0.07)
        c.stroke()
      }
      c.fillStyle = '#1b2742'
      c.beginPath()
      c.arc(w / 2, h * 0.5, w * 0.24, Math.PI, 0)
      c.fill()
      c.fillRect(w * 0.49, h * 0.5, w * 0.02, h * 0.14)
    },
  },
  {
    paper: '#f0e2c4', ink: '#4c3222', accent: '#b8743a', lines: ['filter coffee', 'first one is for waking up'],
    draw(c, w, h, accent, ink) {
      c.fillStyle = '#8f969b'
      c.fillRect(w * 0.3, h * 0.4, w * 0.4, h * 0.05)
      c.beginPath()
      c.moveTo(w * 0.34, h * 0.22)
      c.lineTo(w * 0.66, h * 0.22)
      c.lineTo(w * 0.62, h * 0.42)
      c.lineTo(w * 0.38, h * 0.42)
      c.fill()
      c.fillStyle = accent
      c.fillRect(w * 0.35, h * 0.22, w * 0.3, h * 0.035)
      c.strokeStyle = ink
      c.lineWidth = h * 0.01
      for (const x of [0.42, 0.5, 0.58]) {
        c.beginPath()
        c.moveTo(w * x, h * 0.18)
        c.quadraticCurveTo(w * (x + 0.04), h * 0.13, w * x, h * 0.08)
        c.stroke()
      }
    },
  },
  {
    paper: '#3f8a57', ink: '#f1ede2', accent: '#c93a30', lines: ['last over', '14 to win. he is on 3'],
    draw(c, w, h, accent, ink) {
      c.fillStyle = '#d9b27c'
      c.fillRect(w * 0.42, h * 0.1, w * 0.16, h * 0.44)
      c.fillStyle = ink
      for (const x of [0.44, 0.49, 0.54]) c.fillRect(w * x, h * 0.34, w * 0.02, h * 0.2)
      c.fillStyle = accent
      disc(c, w * 0.72, h * 0.2, h * 0.045)
    },
  },
  {
    paper: '#e3cfa6', ink: '#3a2416', accent: '#8a6a48', lines: ['department of', 'mongoose studies'],
    draw(c, w, h, accent, ink) {
      c.fillStyle = accent
      c.beginPath()
      c.ellipse(w * 0.5, h * 0.38, w * 0.2, h * 0.11, 0, 0, Math.PI * 2)
      c.fill()
      disc(c, w * 0.7, h * 0.28, h * 0.06)
      c.fillRect(w * 0.16, h * 0.38, w * 0.2, h * 0.03)
      c.fillStyle = ink
      disc(c, w * 0.73, h * 0.27, h * 0.01)
      disc(c, w * 0.78, h * 0.295, h * 0.008)
    },
  },
  {
    paper: '#e8792b', ink: '#2a1a12', accent: '#f6d98a', lines: ['kalavakkam', '6 pm'],
    draw(c, w, h, accent, ink) {
      c.fillStyle = accent
      disc(c, w * 0.5, h * 0.42, h * 0.16)
      c.fillStyle = ink
      c.fillRect(0, h * 0.5, w, h * 0.5)
      c.fillRect(w * 0.46, h * 0.2, w * 0.08, h * 0.32)
      c.beginPath()
      c.moveTo(w * 0.44, h * 0.2)
      c.lineTo(w * 0.5, h * 0.13)
      c.lineTo(w * 0.56, h * 0.2)
      c.fill()
    },
  },
  {
    paper: '#f1ede2', ink: '#27375c', accent: '#c93a30', lines: ['timetable', '(aspirational)'],
    draw(c, w, h, accent, ink) {
      c.strokeStyle = ink
      c.lineWidth = h * 0.006
      for (let i = 0; i <= 5; i++) {
        c.strokeRect(w * 0.12, h * 0.1, w * 0.76, h * 0.088 * i)
        c.strokeRect(w * 0.12, h * 0.1, w * 0.152 * i, h * 0.44)
      }
      c.fillStyle = accent
      for (const [x, y] of [[1, 0], [3, 2], [0, 3], [4, 4], [2, 1]]) c.fillRect(w * (0.13 + x * 0.152), h * (0.105 + y * 0.088), w * 0.13, h * 0.07)
    },
  },
  {
    paper: '#1d1d21', ink: '#e8bf3a', accent: '#e8bf3a', lines: ['arrear club', 'members only. everyone is a member'],
    draw(c, w, h, accent) {
      c.strokeStyle = accent
      c.lineWidth = h * 0.014
      c.beginPath()
      c.arc(w / 2, h * 0.32, h * 0.17, 0, Math.PI * 2)
      c.stroke()
      c.fillStyle = accent
      c.font = `900 ${h * 0.2}px Georgia, serif`
      c.fillText('ra', w / 2, h * 0.325)
    },
  },
  {
    paper: '#6c4aa0', ink: '#f1ede2', accent: '#b3a3dc', lines: ['wifi', 'an urban legend'],
    draw(c, w, h, accent) {
      c.strokeStyle = accent
      c.lineWidth = h * 0.024
      c.lineCap = 'round'
      for (let i = 1; i <= 3; i++) {
        c.beginPath()
        c.arc(w / 2, h * 0.46, h * 0.09 * i, Math.PI * 1.25, Math.PI * 1.75)
        c.stroke()
      }
      c.fillStyle = accent
      disc(c, w / 2, h * 0.46, h * 0.022)
    },
  },
]

/** One printed poster, filling the rectangle it is given. */
export function paintPoster(c: Brush, art: number, x: number, y: number, w: number, h: number) {
  const { paper, ink, accent, lines, draw } = ARTS[art % ARTS.length]
  c.save()
  c.translate(x, y)
  c.beginPath()
  c.rect(0, 0, w, h)
  c.clip()
  c.fillStyle = paper
  c.fillRect(0, 0, w, h)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.lineCap = 'butt'
  draw(c, w, h, accent, ink)
  c.fillStyle = ART_INK[art % ARTS.length] ?? ink
  let size = h * 0.105
  do c.font = `700 ${size--}px Georgia, 'Times New Roman', serif`
  while (c.measureText(lines[0]).width > w * 0.86 && size > 6)
  c.fillText(lines[0], w / 2, h * 0.74)
  size = h * 0.05
  do c.font = `400 ${size--}px Georgia, 'Times New Roman', serif`
  while (c.measureText(lines[1]).width > w * 0.86 && size > 5)
  c.fillText(lines[1], w / 2, h * 0.86)
  c.restore()
}
/** The sunset's lettering sits on its dark ground, not its sky. */
const ART_INK: Record<number, string> = { 6: '#f6d98a' }

const breakLines = (c: Brush, text: string, width: number) => {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const longer = line ? `${line} ${word}` : word
    if (line && c.measureText(longer).width > width) {
      lines.push(line)
      line = word
    } else line = longer
  }
  return line ? [...lines, line] : lines
}

const PAPERS = ['#f6e58d', '#f8c8d4', '#bfe3c0', '#c9dcf2', '#f1ede2', '#f5cf9f']

/** A note in your own words on coloured paper. The text is drawn as text and nothing else. */
export function paintNote(c: Brush, text: string, slot: number, x: number, y: number, w: number, h: number) {
  c.save()
  c.translate(x, y)
  c.fillStyle = PAPERS[slot % PAPERS.length]
  c.fillRect(0, h * 0.12, w, h * 0.76)
  c.fillStyle = 'rgba(0,0,0,.08)'
  c.fillRect(0, h * 0.84, w, h * 0.04)
  c.fillStyle = '#c93a30'
  disc(c, w / 2, h * 0.17, h * 0.025)
  c.fillStyle = '#22262e'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  let size = h * 0.13
  let lines: string[]
  do {
    c.font = `500 ${size}px 'Segoe Print', 'Comic Sans MS', 'Noteworthy', cursive`
    lines = breakLines(c, text, w * 0.84)
    size -= 1
  } while ((lines.length * size * 1.25 > h * 0.56 || lines.some(line => c.measureText(line).width > w * 0.9)) && size > 6)
  lines.forEach((line, i) => c.fillText(line, w / 2, h * 0.52 + (i - (lines.length - 1) / 2) * size * 1.3))
  c.restore()
}

export const paintPin = (c: Brush, pin: Pin, x: number, y: number, w: number, h: number) =>
  'text' in pin ? paintNote(c, pin.text, pin.slot, x, y, w, h) : paintPoster(c, pin.art, x, y, w, h)
