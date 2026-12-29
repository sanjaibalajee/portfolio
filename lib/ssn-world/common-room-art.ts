import * as THREE from 'three'
import { NOTES, PAPERS, STAMPS, type Pin } from './common-room-pins'

/** Everything printed, painted or pinned in the common room, drawn on canvases. */

export type Region = readonly [number, number, number, number]
const SIZE = { wide: 1024, high: 768 }
const HAND = `600 1px "Segoe Print","Bradley Hand","Comic Sans MS",cursive`
const PLAIN = `600 1px ui-sans-serif,system-ui,"Segoe UI",Roboto,sans-serif`
const font = (family: string, size: number) => family.replace('1px', `${size}px`)

/** Left, top, width and height on the sheet, in its own pixels. The first corner is kept white for everything unprinted. */
const PRINTS = {
  chess: [16, 16, 256, 256], carrom: [288, 16, 384, 384], rules: [688, 16, 200, 270], silence: [16, 288, 250, 130], timetable: [688, 300, 320, 220],
  corners: [16, 432, 250, 110], powder: [288, 416, 180, 230], cinema: [480, 416, 190, 260], paper: [16, 556, 250, 180], clock: [900, 16, 112, 112], tube: [900, 140, 112, 130],
} as const
export type Print = keyof typeof PRINTS
/** Where a print is on the finished texture: left, bottom, right, top. */
export const regionOf = (print: Print): Region => {
  const [x, y, w, h] = PRINTS[print]
  return [x / SIZE.wide, 1 - (y + h) / SIZE.high, (x + w) / SIZE.wide, 1 - y / SIZE.high]
}
export const WHITE: Region = [0.002, 0.996, 0.004, 0.998]

function sheet(wide: number, high: number, light: boolean, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  const scale = light ? 0.5 : 1
  canvas.width = wide * scale
  canvas.height = high * scale
  const c = canvas.getContext('2d')
  if (c) {
    c.scale(scale, scale)
    draw(c)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function write(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, colour: string, family = PLAIN, most = Infinity) {
  c.fillStyle = colour
  for (let fit = size; ; fit--) {
    c.font = font(family, fit)
    if (fit < 9 || c.measureText(text).width <= most) break
  }
  c.fillText(text, x, y)
}

function lines(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, colour: string, most: number, family = PLAIN, gap = 1.2) {
  c.font = font(family, size)
  const rows = ['']
  for (const word of text.split(' ')) {
    const longer = `${rows[rows.length - 1]} ${word}`.trim()
    if (c.measureText(longer).width > most && rows[rows.length - 1]) rows.push(word)
    else rows[rows.length - 1] = longer
  }
  c.fillStyle = colour
  rows.forEach((row, i) => c.fillText(row, x, y + (i - (rows.length - 1) / 2) * size * gap))
}

const DRAWN: Record<Print, (c: CanvasRenderingContext2D, w: number, h: number) => void> = {
  chess(c, w) {
    c.fillStyle = '#5a3a22'
    c.fillRect(0, 0, w, w)
    const square = (w - 24) / 8
    for (let i = 0; i < 64; i++) {
      c.fillStyle = (i + (i >> 3)) % 2 ? '#7d5a3a' : '#e8d3a9'
      c.fillRect(12 + (i % 8) * square, 12 + (i >> 3) * square, square, square)
    }
  },
  carrom(c, w) {
    c.fillStyle = '#e6c48c'
    c.fillRect(0, 0, w, w)
    c.strokeStyle = 'rgba(150,100,50,.16)'
    c.lineWidth = 2
    for (let i = 0; i < 40; i++) {
      c.beginPath()
      c.moveTo(0, i * 10 + Math.sin(i) * 3)
      c.bezierCurveTo(w * 0.3, i * 10 + 4, w * 0.6, i * 10 - 5, w, i * 10 + Math.cos(i * 2) * 4)
      c.stroke()
    }
    const at = (value: number) => ((value + 1) / 2) * w
    c.strokeStyle = '#3b2314'
    c.lineWidth = 2.4
    const ring = (x: number, y: number, r: number, fill?: string) => {
      c.beginPath()
      c.arc(at(x), at(y), (r / 2) * w, 0, 7)
      if (fill) {
        c.fillStyle = fill
        c.fill()
      }
      c.stroke()
    }
    ring(0, 0, 0.24)
    ring(0, 0, 0.05, '#b5392e')
    for (const [ux, uy] of [[1, 0], [0, 1]]) for (const side of [-1, 1]) {
      for (const out of [0.655, 0.745]) {
        c.beginPath()
        c.moveTo(at(ux * -0.6 + uy * out * side), at(uy * -0.6 + ux * out * side))
        c.lineTo(at(ux * 0.6 + uy * out * side), at(uy * 0.6 + ux * out * side))
        c.stroke()
      }
      for (const end of [-0.6, 0.6]) ring(ux * end + uy * 0.7 * side, uy * end + ux * 0.7 * side, 0.045, '#b5392e')
    }
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      c.beginPath()
      c.moveTo(at(x * 0.8), at(y * 0.8))
      c.lineTo(at(x * 0.42), at(y * 0.42))
      c.stroke()
      c.beginPath()
      c.arc(at(x * 0.925), at(y * 0.925), w * 0.048, 0, 7)
      c.fillStyle = '#17100b'
      c.fill()
    }
  },
  rules(c, w, h) {
    c.fillStyle = '#f7f3e6'
    c.fillRect(0, 0, w, h)
    write(c, 'room rules', w / 2, 34, 27, '#8f2430')
    ;['1. shoes outside', '2. feet off the sofa', '3. feet on the beanbag, fine', '4. no eating. samosas exempt', '5. return the queen', '6. rule 1 is a suggestion'].forEach((rule, i) => {
      c.textAlign = 'left'
      write(c, rule, 14, 74 + i * 27, 16, '#2b2b2b', PLAIN, w - 24)
    })
    c.textAlign = 'center'
    write(c, 'by order of nobody', w / 2, h - 20, 13, '#777')
  },
  silence(c, w, h) {
    c.fillStyle = '#1f4fa0'
    c.fillRect(0, 0, w, h)
    write(c, 'SILENCE', w / 2, h * 0.4, 48, '#ffffff')
    write(c, 'property of the library. do return', w / 2, h * 0.76, 16, '#dbe6fb', PLAIN, w - 20)
  },
  timetable(c, w, h) {
    c.fillStyle = '#fbfbf6'
    c.fillRect(0, 0, w, h)
    write(c, 'timetable, this room', w / 2, 20, 18, '#222')
    const [left, top, col, row] = [52, 40, (w - 62) / 6, (h - 52) / 5]
    ;['mon', 'tue', 'wed', 'thu', 'fri'].forEach((day, i) => {
      write(c, day, 26, top + row * (i + 0.5), 14, '#444')
      for (let k = 0; k < 6; k++) {
        const free = !(i === 2 && k === 3)
        c.fillStyle = free ? (i + k) % 2 ? '#fdeeb5' : '#d9f0d3' : '#ffd0c8'
        c.fillRect(left + k * col + 1, top + i * row + 1, col - 2, row - 2)
        write(c, free ? 'free' : 'nap', left + (k + 0.5) * col, top + (i + 0.5) * row, 13, '#3a3a3a')
      }
    })
  },
  corners(c, w, h) {
    c.fillStyle = '#f4c542'
    c.fillRect(0, 0, w, h)
    lines(c, 'mind the corners. none of them are square', w / 2, h * 0.38, 20, '#1b1b1b', w - 30)
    write(c, 'civil have been informed', w / 2, h * 0.82, 14, '#4c3c08')
  },
  powder(c, w, h) {
    c.fillStyle = '#e9f3f1'
    c.fillRect(0, 0, w, h)
    lines(c, 'this is carrom powder, not talcum powder', w / 2, h * 0.36, 22, '#1d5a52', w - 26)
    write(c, '(it is talcum powder)', w / 2, h * 0.84, 15, '#5b7f7a', PLAIN, w - 16)
  },
  cinema(c, w, h) {
    const sky = c.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#26244f')
    sky.addColorStop(0.6, '#c2503c')
    sky.addColorStop(1, '#f1a63c')
    c.fillStyle = sky
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#ffdf8a'
    c.beginPath()
    c.arc(w / 2, h * 0.5, 44, 0, 7)
    c.fill()
    c.fillStyle = '#1a1420'
    c.beginPath()
    c.moveTo(0, h * 0.72)
    for (let x = 0; x <= w; x += 10) c.lineTo(x, h * 0.72 - Math.abs(Math.sin(x * 0.07)) * 16)
    c.lineTo(w, h)
    c.lineTo(0, h)
    c.fill()
    // A lone bus, going home without you.
    c.fillStyle = '#f4c542'
    c.fillRect(w * 0.3, h * 0.66, 76, 26)
    c.fillStyle = '#26244f'
    for (let i = 0; i < 4; i++) c.fillRect(w * 0.3 + 6 + i * 17, h * 0.675, 12, 9)
    c.beginPath()
    c.arc(w * 0.3 + 18, h * 0.765, 6, 0, 7)
    c.arc(w * 0.3 + 58, h * 0.765, 6, 0, 7)
    c.fill()
    write(c, 'THE LAST BUS', w / 2, 34, 25, '#fff4d6')
    write(c, 'she left at 4:30', w / 2, h - 34, 17, '#ffe7b8')
    write(c, 'running time: you, running', w / 2, h - 14, 11, '#f5c98f')
  },
  paper(c, w, h) {
    c.fillStyle = '#e7e2d3'
    c.fillRect(0, 0, w, h)
    write(c, 'the daily bunk', w / 2, 22, 24, '#222', `700 1px Georgia,serif`)
    c.fillStyle = '#9c978a'
    c.fillRect(12, 38, w - 24, 2)
    write(c, 'mongoose passes viva', w / 2, 56, 17, '#333', `700 1px Georgia,serif`)
    for (let i = 0; i < 9; i++) for (const x of [14, w / 2 + 6]) {
      if (x < 100 && i < 5) continue
      c.fillStyle = '#a8a394'
      c.fillRect(x, 76 + i * 11, w / 2 - 24 - ((i * 13) % 30), 4)
    }
    c.fillStyle = '#77725f'
    c.fillRect(14, 74, w / 2 - 22, 50)
  },
  clock(c, w) {
    c.fillStyle = '#f7f5ee'
    c.beginPath()
    c.arc(w / 2, w / 2, w / 2 - 2, 0, 7)
    c.fill()
    c.strokeStyle = '#7a2530'
    c.lineWidth = 7
    c.stroke()
    c.translate(w / 2, w / 2)
    c.fillStyle = '#222'
    for (let i = 0; i < 12; i++) {
      c.rotate(Math.PI / 6)
      c.fillRect(-1.5, -w * 0.4, 3, i % 3 === 2 ? 10 : 5)
    }
    // Stopped for good at half past four.
    for (const [turn, long, wide] of [[(4.5 / 12) * Math.PI * 2, 24, 6], [Math.PI, 37, 4]]) {
      c.save()
      c.rotate(turn)
      c.fillRect(-wide / 2, -long, wide, long)
      c.restore()
    }
  },
  tube(c, w, h) {
    c.fillStyle = '#fff3b0'
    c.fillRect(0, 0, w, h)
    lines(c, 'table is two thirds size. so is the skill', w / 2, h / 2, 16, '#333', w - 14, HAND)
  },
}

export function printTexture(light: boolean) {
  return sheet(SIZE.wide, SIZE.high, light, c => {
    c.fillStyle = '#ffffff'
    c.fillRect(0, 0, SIZE.wide, SIZE.high)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    for (const print of Object.keys(PRINTS) as Print[]) {
      const [x, y, w, h] = PRINTS[print]
      c.save()
      c.translate(x, y)
      c.beginPath()
      c.rect(0, 0, w, h)
      c.clip()
      DRAWN[print](c, w, h)
      c.restore()
    }
  })
}

// The notice board

export const BOARD_SIZE = { wide: 960, high: 518 }
export const NOTE_SIZE = { wide: 190, high: 118 }
const INKS = ['#c8553d', '#2f7f86', '#3f6aa8', '#7a4b8c', '#b98317', '#2b2b2b']

/** A stamp about 80 units across, centred on 0, 0. Shapes only: no letters, no emoji. */
export function drawStamp(c: CanvasRenderingContext2D, which: number, ink: string) {
  c.strokeStyle = c.fillStyle = ink
  c.lineWidth = 5
  c.lineCap = c.lineJoin = 'round'
  const path = (points: number[][], close = false, fill = false) => {
    c.beginPath()
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
    if (close) c.closePath()
    if (fill) c.fill()
    else c.stroke()
  }
  const dot = (x: number, y: number, r: number, fill = true) => {
    c.beginPath()
    c.arc(x, y, r, 0, 7)
    if (fill) c.fill()
    else c.stroke()
  }
  const kinds: Record<(typeof STAMPS)[number], () => void> = {
    smile() {
      dot(0, 0, 34, false)
      dot(-12, -9, 4.5)
      dot(12, -9, 4.5)
      c.beginPath()
      c.arc(0, 2, 19, 0.35, Math.PI - 0.35)
      c.stroke()
    },
    tea() {
      path([[-20, -14], [-14, 32], [14, 32], [20, -14]], true)
      path([[-18, 0], [18, 0]])
      for (const x of [-9, 6]) {
        c.beginPath()
        c.moveTo(x, -22)
        c.bezierCurveTo(x + 9, -28, x - 7, -33, x + 3, -40)
        c.stroke()
      }
    },
    cat() {
      path([[-28, -6], [-26, -34], [-10, -20], [10, -20], [26, -34], [28, -6], [20, 22], [0, 32], [-20, 22]], true)
      dot(-11, -1, 4)
      dot(11, -1, 4)
      path([[-4, 11], [0, 15], [4, 11]])
      for (const side of [-1, 1]) for (const y of [8, 15]) path([[side * 16, y], [side * 38, y - 4 + (y - 8)]])
    },
    star() {
      path(Array.from({ length: 10 }, (_, i) => [Math.sin((i / 10) * Math.PI * 2) * (i % 2 ? 15 : 36), -Math.cos((i / 10) * Math.PI * 2) * (i % 2 ? 15 : 36)]), true, true)
    },
    heart() {
      c.beginPath()
      c.moveTo(0, 30)
      c.bezierCurveTo(-46, -4, -26, -40, 0, -15)
      c.bezierCurveTo(26, -40, 46, -4, 0, 30)
      c.fill()
    },
    bus() {
      path([[-36, -22], [30, -22], [36, -2], [36, 18], [-36, 18]], true)
      for (const x of [-27, -8, 11]) c.fillRect(x, -14, 13, 11)
      dot(-19, 20, 8)
      dot(19, 20, 8)
    },
    plane() {
      path([[-36, -2], [38, -28], [10, 30], [-2, 8]], true)
      path([[38, -28], [-2, 8], [-8, 28], [2, 16]])
    },
    samosa() {
      path([[0, -32], [36, 26], [-36, 26]], true)
      path([[-10, -8], [0, 0], [10, -8]])
      for (const [x, y] of [[-14, 14], [4, 10], [17, 17]]) dot(x, y, 2.6)
    },
    umbrella() {
      c.beginPath()
      c.arc(0, 0, 35, Math.PI, 0)
      c.closePath()
      c.fill()
      path([[0, 0], [0, 28], [6, 34], [13, 29]])
    },
    crow() {
      path([[-34, 14], [-8, -12], [2, -24], [16, -25], [34, -17], [18, -12], [12, 8], [-10, 17]], true, true)
      path([[-2, 15], [-2, 32], [6, 32]])
      path([[7, 11], [7, 30], [15, 30]])
      c.fillStyle = '#ffffff'
      c.beginPath()
      c.arc(13, -19, 2.6, 0, 7)
      c.fill()
    },
    flower() {
      for (let i = 0; i < 6; i++) dot(Math.cos((i / 6) * 6.283) * 17, Math.sin((i / 6) * 6.283) * 17 - 6, 11, false)
      dot(0, -6, 7)
      path([[0, 22], [0, 38]])
    },
    arrow() {
      path([[-34, 8], [-8, -8], [28, 4]])
      path([[13, -14], [30, 4], [10, 18]])
    },
  }
  kinds[STAMPS[which] ?? 'smile']()
}

export function drawPin(c: CanvasRenderingContext2D, pin: Pin) {
  const { wide, high } = BOARD_SIZE
  // Kept whole on the board wherever it was put.
  const [hw, hh] = pin.kind === 'note' ? [NOTE_SIZE.wide / 2 + 8, NOTE_SIZE.high / 2 + 8] : [44, 44]
  c.save()
  c.translate(hw + pin.x * (wide - hw * 2), hh + pin.y * (high - hh * 2))
  c.rotate(pin.lean * 0.16)
  if (pin.kind === 'note') {
    const [w, h] = [NOTE_SIZE.wide, NOTE_SIZE.high]
    c.fillStyle = 'rgba(40,20,5,.28)'
    c.fillRect(-w / 2 + 4, -h / 2 + 5, w, h)
    c.fillStyle = PAPERS[pin.paper] ?? PAPERS[0]
    c.fillRect(-w / 2, -h / 2, w, h)
    lines(c, NOTES[pin.which] ?? '', 0, 6, 23, '#26221d', w - 20, HAND, 1.16)
    c.fillStyle = INKS[pin.paper] ?? INKS[0]
    c.beginPath()
    c.arc(0, -h / 2 + 9, 7, 0, 7)
    c.fill()
  } else drawStamp(c, pin.which, INKS[pin.paper] ?? INKS[0])
  c.restore()
}

export function drawBoard(c: CanvasRenderingContext2D, pins: readonly Pin[]) {
  const { wide, high } = BOARD_SIZE
  c.fillStyle = '#c1905a'
  c.fillRect(0, 0, wide, high)
  for (let i = 0; i < 900; i++) {
    c.fillStyle = i % 3 ? 'rgba(110,70,35,.22)' : 'rgba(240,205,150,.3)'
    c.fillRect((i * 373.7) % wide, (i * 197.3) % high, 3 + (i % 4), 2 + (i % 3))
  }
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  for (const pin of pins) drawPin(c, pin)
}

/** A canvas texture for the board, with a way to draw it again. */
export function boardTexture(light: boolean) {
  const { wide, high } = BOARD_SIZE
  let brush: CanvasRenderingContext2D | null = null
  const texture = sheet(wide, high, light, c => (brush = c))
  return {
    texture,
    draw(pins: readonly Pin[]) {
      if (brush) drawBoard(brush, pins)
      texture.needsUpdate = true
    },
  }
}
