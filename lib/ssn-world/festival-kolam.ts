import { chance } from './festival-kit'
import type { FestivalId } from './festival-calendar'

type Brush = CanvasRenderingContext2D
const TAU = Math.PI * 2
const CHALK = '#f6f2e6'
const KAAVI = '#a03a24'

/**
 * A sikku kolam: a diamond of dots with one line looping round every one of them.
 * Between two dots the line crosses itself; where a dot has no neighbour it goes round the outside.
 */
export function sikku(brush: Brush, half: number, step: number, wide: number) {
  const has = (i: number, j: number) => Math.abs(i) + Math.abs(j) <= half
  const sides = [[1, 0], [0, 1], [-1, 0], [0, -1]]
  brush.lineCap = brush.lineJoin = 'round'
  brush.strokeStyle = brush.fillStyle = CHALK
  brush.lineWidth = wide
  for (let i = -half; i <= half; i++) for (let j = -half; j <= half; j++) {
    if (!has(i, j)) continue
    brush.beginPath()
    brush.arc(i * step, j * step, wide * 0.95, 0, TAU)
    brush.fill()
    const open = sides.map(([a, b]) => has(i + a, j + b))
    if (!open.some(Boolean)) continue
    for (let side = 0; side < 4; side++) {
      if (!open[side]) continue
      let span = 1
      while (!open[(side + span) % 4]) span += 1
      // From one crossing round to the next: straight past a corner, or a wide loop about the empty sides.
      const total = (span * Math.PI) / 2
      brush.beginPath()
      for (let n = 0; n <= 16 * span; n++) {
        const angle = (n / (16 * span)) * total
        const from = Math.min(angle, total - angle)
        const r = from < Math.PI / 4 ? 0.5 / (Math.cos(from) + Math.sin(from)) : 0.354 + 0.075 * Math.min(1, (from - Math.PI / 4) / 0.6)
        const turn = (side * Math.PI) / 2 + angle
        const [x, y] = [(i + Math.cos(turn) * r) * step, (j + Math.sin(turn) * r) * step]
        if (n) brush.lineTo(x, y)
        else brush.moveTo(x, y)
      }
      brush.stroke()
    }
  }
}

const petals = (brush: Brush, count: number, from: number, to: number, wide: number, fill: (i: number) => string, line = CHALK) => {
  for (let i = 0; i < count; i++) {
    brush.save()
    brush.rotate((i / count) * TAU)
    brush.beginPath()
    brush.moveTo(0, -from)
    brush.bezierCurveTo(wide, -from - (to - from) * 0.3, wide * 0.8, -from - (to - from) * 0.75, 0, -to)
    brush.bezierCurveTo(-wide * 0.8, -from - (to - from) * 0.75, -wide, -from - (to - from) * 0.3, 0, -from)
    brush.fillStyle = fill(i)
    brush.fill()
    brush.strokeStyle = line
    brush.stroke()
    brush.restore()
  }
}
const disc = (brush: Brush, r: number, fill: string, line?: string) => {
  brush.beginPath()
  brush.arc(0, 0, r, 0, TAU)
  brush.fillStyle = fill
  brush.fill()
  if (!line) return
  brush.strokeStyle = line
  brush.stroke()
}
const dots = (brush: Brush, count: number, r: number, size: number, colour: string) => {
  brush.fillStyle = colour
  for (let i = 0; i < count; i++) {
    brush.beginPath()
    brush.arc(Math.cos((i / count) * TAU) * r, Math.sin((i / count) * TAU) * r, size, 0, TAU)
    brush.fill()
  }
}
/** A ring of loose flowers rather than paint. */
const flowers = (brush: Brush, from: number, to: number, colours: string[], seed: number) => {
  disc(brush, to, colours[0])
  for (let i = 0; i < to * 7; i++) {
    const [turn, r] = [chance(i + seed) * TAU, Math.sqrt(from * from + chance(i * 1.7 + seed) * (to * to - from * from))]
    brush.fillStyle = colours[Math.floor(chance(i * 2.3 + seed) * colours.length)]
    brush.beginPath()
    brush.arc(Math.cos(turn) * r, Math.sin(turn) * r, 3 + chance(i) * 4, 0, TAU)
    brush.fill()
  }
}

const POOKALAM: string[][] = [
  ['#e8791a', '#f08d25', '#d96a12'], ['#f4c81f', '#f7d648', '#e8b915'], ['#f3efe2', '#e6e0cf'], ['#b3245f', '#c93674', '#9a1c50'], ['#3f7d36', '#56953f', '#346b2d'],
  ['#e8791a', '#f3a02c', '#d96a12'], ['#6d3b95', '#8250ab'], ['#f4c81f', '#f7d648'], ['#f3efe2', '#ded7c4'], ['#c23a2a', '#d64f38'],
]

/** What is drawn on the paving for each festival, on a square of `size` with its middle at the origin. `day` counts from the first one. */
export function drawFloor(brush: Brush, size: number, id: FestivalId, day: number, year: number) {
  const r = size / 2
  brush.translate(r, r)
  brush.lineWidth = 5
  if (id === 'onam') {
    const rings = Math.min(POOKALAM.length, day + 1)
    for (let i = rings - 1; i >= 0; i--) flowers(brush, (r * 0.94 * i) / POOKALAM.length, (r * 0.94 * (i + 1)) / POOKALAM.length, POOKALAM[i], i * 31)
    brush.lineWidth = 3
    if (rings > 5) petals(brush, 12, r * 0.2, r * 0.5, 26, i => (i % 2 ? '#f3efe2' : '#f4c81f'), '#e8791a')
    return
  }
  if (id === 'pongal' || id === 'ganesh') {
    brush.save()
    brush.strokeStyle = KAAVI
    brush.lineWidth = 16
    brush.rotate(Math.PI / 4)
    const edge = r * 0.655
    brush.strokeRect(-edge, -edge, edge * 2, edge * 2)
    brush.restore()
    const half = id === 'pongal' ? 5 : 4
    sikku(brush, half, (r * 0.8) / (half + 0.4), 6)
    if (id === 'pongal') for (const [x, y] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      brush.save()
      brush.translate(x * r * 0.7, y * r * 0.7)
      petals(brush, 8, 6, 60, 15, i => (i % 2 ? '#e8a020' : '#c23a56'))
      disc(brush, 11, '#f4c81f')
      brush.restore()
    }
    return
  }
  if (id === 'christmas') {
    petals(brush, 8, 20, r * 0.9, 62, i => (i % 2 ? '#b32d2a' : '#2f7d4a'))
    petals(brush, 8, 10, r * 0.5, 34, i => (i % 2 ? '#f3efe2' : '#e2b230'))
    disc(brush, 30, '#f3efe2', '#b32d2a')
    return
  }
  const bright = id === 'holi' ? ['#f0368a', '#ffc21a', '#2fb35a', '#7a4bd0', '#ff7a1c', '#22a9d8'] : id === 'diwali' ? ['#d8397f', '#f2a81c', '#e2592a', '#7a3f9a'] : ['#2f5fa8', '#e2b230', '#c23a56', '#1f8a86']
  petals(brush, 16, r * 0.56, r * 0.94, 44, i => bright[i % bright.length])
  dots(brush, 32, r * 0.965, 6, CHALK)
  disc(brush, r * 0.6, id === 'holi' ? '#f7f0e0' : '#7b2036', CHALK)
  petals(brush, 12, r * 0.3, r * 0.58, 36, i => bright[(i + 1) % bright.length])
  disc(brush, r * 0.33, id === 'newyear' ? '#1d2c52' : bright[1], CHALK)
  if (id === 'newyear') {
    brush.fillStyle = CHALK
    brush.font = `700 ${Math.round(r * 0.25)}px "Trebuchet MS", sans-serif`
    brush.textAlign = 'center'
    brush.textBaseline = 'middle'
    brush.fillText(String(year), 0, 0)
    return
  }
  petals(brush, 8, 10, r * 0.3, 24, i => bright[(i + 2) % bright.length])
  dots(brush, 12, r * 0.45, 7, CHALK)
}
