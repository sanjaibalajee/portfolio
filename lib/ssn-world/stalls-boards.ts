import * as THREE from 'three'
import { random } from './geo'
import type { ShopId } from './shop-spots'
import { fitting } from './stalls-fitting'
import { paintNotices } from './stalls-notices'
import { BOARDS, SHEET, SHEET_TALL, type Board } from './stalls-sheet'

const NOTICES: Partial<Record<Board, string[]>> = {
  tokens: ['order here'], change: ['exact change', 'is a kindness'], credit: ['no credit', 'do not ask'], queue: ['queue this side'],
  hands: ['wash hands', 'both of them'], sunday: ['closed sundays', 'and some mondays'], self: ['self service'], cold: ['cold things'],
}

/** The sheet all the boards are painted on, before anything is on it. `scale` below 1 is a smaller sheet, for small machines. */
export function boardSheet(scale = 1) {
  const canvas = document.createElement('canvas')
  canvas.width = SHEET * scale
  canvas.height = SHEET_TALL * scale
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return map
}

/** One painted word, letter by letter, each a little off: nobody's logo, just a signwriter with a steady enough hand. */
function letter(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, colours: { fill: string; shade: string; edge?: string }, next: () => number, fit = Infinity, font = 'Georgia, "Times New Roman", serif') {
  c.textAlign = 'left'
  c.textBaseline = 'middle'
  const wide = (px: number) => {
    c.font = `italic 700 ${px}px ${font}`
    return [...text].map(char => c.measureText(char).width + px * 0.04)
  }
  size = fitting(size, fit, px => wide(px).reduce((sum, w) => sum + w, 0))
  const widths = wide(size)
  const total = widths.reduce((sum, w) => sum + w, 0)
  let at = x - total / 2
  ;[...text].forEach((char, i) => {
    c.save()
    c.translate(at, y + (next() - 0.5) * size * 0.07)
    c.rotate((next() - 0.5) * 0.07)
    c.fillStyle = colours.shade
    c.fillText(char, size * 0.05, size * 0.06)
    if (colours.edge) {
      c.lineWidth = size * 0.09
      c.lineJoin = 'round'
      c.strokeStyle = colours.edge
      c.strokeText(char, 0, 0)
    }
    c.fillStyle = colours.fill
    c.fillText(char, 0, 0)
    c.restore()
    at += widths[i]
  })
}

export type Listing = { text: string; price: number }

/** Board colours follow what the videos show where they show it; the lettering is ours. */
const NAME_STYLE = {
  vishwas: { ground: '#e9c23a', fill: '#b3261e', shade: '#3a1a10', edge: '#fff6d8', rule: '#b3261e' },
  rishabs: { ground: '#1f4f6e', fill: '#f6f1df', shade: '#0e2a3c', edge: undefined, rule: '#f6f1df' },
  snowcube: { ground: '#2b3478', fill: '#f4f5f8', shade: '#161b4a', edge: undefined, rule: '#f4f5f8' },
} as const

/** What the long board over the food stall's counter lists. The headings are the ones on the real board. */
const COLUMNS = ['dosa · breakfast', 'variety rice', 'main courses', 'parotta', 'eggs', 'short eats', 'fried rice', 'noodles', 'starters', 'combos']

const DISHES = ['dosa', 'vada', 'rice', 'c65', 'chai', 'parotta', 'noodles', 'rose', 'brownie', 'toast', 'cone', 'lava', 'shake', 'sundae', 'corn', 'momos', 'fries'] as const
type Dish = (typeof DISHES)[number]

/** A small picture of a dish, seen from above, about `r` across each way from the middle. Drawn, not photographed. */
function dish(c: CanvasRenderingContext2D, kind: Dish, x: number, y: number, r: number) {
  const disc = (colour: string, dx: number, dy: number, size: number, squash = 1) => {
    c.fillStyle = colour
    c.beginPath()
    c.ellipse(x + dx * r, y + dy * r, size * r, size * r * squash, 0, 0, 7)
    c.fill()
  }
  const hoop = (colour: string, dx: number, dy: number, size: number, thick: number) => {
    c.strokeStyle = colour
    c.lineWidth = thick * r
    c.beginPath()
    c.arc(x + dx * r, y + dy * r, size * r, 0, 7)
    c.stroke()
  }
  const slab = (colour: string, dx: number, dy: number, w: number, h: number, turn = 0) => {
    c.save()
    c.translate(x + dx * r, y + dy * r)
    c.rotate(turn)
    c.fillStyle = colour
    c.fillRect((-w * r) / 2, (-h * r) / 2, w * r, h * r)
    c.restore()
  }
  const wedge = (colour: string, dx: number, dy: number, size: number, turn: number) => {
    c.fillStyle = colour
    c.beginPath()
    for (let i = 0; i < 3; i++) c.lineTo(x + (dx + Math.cos(turn + i * 2.094) * size) * r, y + (dy + Math.sin(turn + i * 2.094) * size) * r)
    c.fill()
  }
  const glass = (drink: string) => {
    disc('#e9eeec', 0, 0, 0.62)
    disc(drink, 0, 0, 0.5)
    disc('rgba(255,255,255,.35)', -0.15, -0.15, 0.16)
  }
  if (kind === 'dosa') {
    slab('#3f9a3a', 0, 0, 1.8, 1.3)
    slab('#d9a04a', 0, -0.2, 1.9, 0.36, -0.25)
    disc('#d9862a', -0.35, 0.35, 0.2)
    disc('#f1efe4', 0.25, 0.4, 0.22)
  } else if (kind === 'vada') {
    disc('#3fc83a', 0, 0, 0.95)
    disc('#d9862a', -0.3, 0.3, 0.4)
    disc('#f1efe4', 0.35, 0.35, 0.36)
    for (const dx of [-0.3, 0.32]) hoop('#a8621f', dx, -0.28, 0.24, 0.24)
  } else if (kind === 'rice' || kind === 'noodles') {
    disc(kind === 'rice' ? '#f0c22a' : '#e8862a', 0, 0, 0.95)
    disc('#3f9a3a', 0, 0, 0.8)
    disc(kind === 'rice' ? '#d2a23f' : '#c9903a', 0, 0, 0.62)
    for (let i = 0; i < 7; i++) disc(i % 2 ? '#3f9a3a' : '#e8662a', Math.cos(i * 2.3) * 0.34, Math.sin(i * 2.3) * 0.34, 0.07)
    if (kind === 'noodles') for (let i = 0; i < 4; i++) hoop('#e6c680', Math.cos(i * 1.7) * 0.15, Math.sin(i * 1.7) * 0.15, 0.3, 0.06)
  } else if (kind === 'c65') {
    disc('#f3f1ea', 0, 0, 0.95)
    for (let i = 0; i < 7; i++) disc(i % 2 ? '#8f2a16' : '#b03c1e', Math.cos(i * 0.9) * 0.38 * (i % 3 ? 1 : 0.2), Math.sin(i * 0.9) * 0.38 * (i % 3 ? 1 : 0.2), 0.24)
    hoop('#f6e6ee', 0.45, 0.45, 0.2, 0.06)
  } else if (kind === 'chai') glass('#b9793f')
  else if (kind === 'rose') glass('#f0a2b6')
  else if (kind === 'shake') {
    glass('#a87c52')
    disc('#f1e6d2', 0.05, 0.05, 0.28)
  } else if (kind === 'parotta') {
    disc('#3fc83a', 0, 0, 0.95)
    disc('#ead9b6', -0.1, 0, 0.66)
    for (let i = 0; i < 5; i++) disc('#9a6a3a', -0.1 + Math.cos(i * 1.4) * 0.3, Math.sin(i * 1.4) * 0.3, 0.09)
    disc('#a8401c', 0.6, 0.4, 0.26)
  } else if (kind === 'brownie') {
    disc('#f3f1ea', 0, 0, 0.95)
    slab('#42240f', 0, 0.1, 0.9, 0.7, 0.2)
    disc('#fbf3ea', -0.05, -0.1, 0.34)
    slab('#241006', 0, 0, 0.9, 0.07, -0.6)
  } else if (kind === 'toast') {
    disc('#f3f1ea', 0, 0, 0.95)
    for (const [dx, turn] of [[-0.3, 0.5], [0.32, 1.6]]) {
      wedge('#d9a04a', dx, 0, 0.55, turn)
      wedge('#f6e6a6', dx, 0, 0.4, turn)
      for (let i = 0; i < 4; i++) disc('#f2c62e', dx + Math.cos(i * 1.9) * 0.16, Math.sin(i * 1.9) * 0.16, 0.07)
    }
  } else if (kind === 'cone' || kind === 'sundae') {
    if (kind === 'sundae') disc('#e9eeec', 0, 0.3, 0.7, 0.6)
    else wedge('#c8964e', 0, 0.35, 0.6, Math.PI / 2)
    disc(kind === 'cone' ? '#f4d9e0' : '#f6efe2', 0, -0.2, 0.42)
    disc(kind === 'cone' ? '#f8e7ec' : '#7a4a2a', 0, -0.5, 0.26)
    if (kind === 'sundae') disc('#c8322a', 0, -0.76, 0.1)
  } else if (kind === 'lava') {
    disc('#f3f1ea', 0, 0, 0.95)
    disc('#5a3018', 0, -0.05, 0.5)
    disc('#3a1c0c', 0.3, 0.35, 0.3, 0.6)
    disc('#f4efe6', 0, -0.05, 0.1)
  } else if (kind === 'corn') {
    disc('#f1efe6', 0, 0, 0.7)
    disc('#f0c83a', 0, 0, 0.56)
    for (let i = 0; i < 6; i++) disc('#f6dc6a', Math.cos(i) * 0.3, Math.sin(i) * 0.3, 0.09)
  } else if (kind === 'momos') {
    disc('#f3f1ea', 0, 0, 0.95)
    for (let i = 0; i < 6; i++) disc('#f1ead8', Math.cos(i * 1.05) * 0.48, Math.sin(i * 1.05) * 0.48, 0.24, 0.8)
    disc('#c8322a', 0, 0, 0.2)
  } else {
    disc('#c8322a', 0, 0.1, 0.75, 0.9)
    for (let i = 0; i < 7; i++) slab('#f0c23a', -0.45 + i * 0.15, -0.25 + (i % 2) * 0.1, 0.12, 0.9, (i - 3) * 0.08)
  }
}

/**
 * Paints every board, one after another: call `next` until it is done, and show nobody the sheet before then. The legible
 * items and prices are whatever the shops here sell; the rest is squiggle.
 */
export function* paintBoards(map: THREE.CanvasTexture<HTMLCanvasElement>, menus: Record<ShopId, { title: string; items: Listing[] }>): Generator<undefined, void> {
  const canvas = map.image
  const scale = canvas.width / SHEET
  const c = canvas.getContext('2d')!
  c.scale(scale, scale)
  const next = random(404)
  const region = (board: Board, ground: string, worn = 60) => {
    const [x, y, w, h] = BOARDS[board]
    c.fillStyle = ground
    c.fillRect(x, y, w, h)
    // Paint that has seen a few summers.
    for (let i = 0; i < worn; i++) {
      c.fillStyle = `rgba(${next() < 0.5 ? '255,255,255' : '0,0,0'},${0.02 + next() * 0.04})`
      c.fillRect(x + next() * (w - 50), y + next() * (h - 8), 6 + next() * 44, 2 + next() * 6)
    }
    return { x, y, w, h, cx: x + w / 2, cy: y + h / 2 }
  }
  const row = (text: string, price: number | null, x: number, y: number, w: number, size: number, ink = '#f4f5f8', gold = '#f4d34a') => {
    c.font = `600 ${size}px Verdana, sans-serif`
    c.textBaseline = 'middle'
    c.fillStyle = ink
    c.textAlign = 'left'
    c.fillText(text, x + (next() - 0.5) * 3, y + (next() - 0.5) * 2, w - size * 1.6)
    if (price === null) return
    c.textAlign = 'right'
    c.fillStyle = gold
    c.fillText(price ? String(price) : 'free', x + w, y + (next() - 0.5) * 2)
  }
  /** Lines too small to read from where you are standing. */
  const squiggle = (x: number, y: number, w: number, rows: number, gap: number) => {
    c.fillStyle = 'rgba(244,245,248,.62)'
    for (let i = 0; i < rows; i++) {
      c.fillRect(x, y + i * gap, w * (0.45 + next() * 0.3), 2)
      c.fillRect(x + w - 10, y + i * gap, 10, 2)
    }
  }
  for (const id of ['vishwas', 'rishabs', 'snowcube'] as const) {
    yield
    const style = NAME_STYLE[id]
    const name = region(id, style.ground)
    c.strokeStyle = c.fillStyle = style.rule
    c.lineWidth = id === 'vishwas' ? 5 : 3
    if (id !== 'snowcube') c.strokeRect(name.x + 12, name.y + 10, name.w - 24, name.h - 20)
    else c.fillRect(name.x + 60, name.y + name.h - 16, name.w - 220, 3)
    if (id === 'snowcube') {
      // Two cones at the end of the board, one blue and one pink, in our own hand.
      for (const [x, scoop, lean] of [[name.x + name.w - 78, '#5aa8e0', -0.16], [name.x + name.w - 40, '#f08ab0', 0.16]] as const) {
        c.save()
        c.translate(x, name.cy + 6)
        c.rotate(lean)
        c.fillStyle = '#d9a25a'
        c.beginPath()
        c.moveTo(-15, -4)
        c.lineTo(15, -4)
        c.lineTo(0, 44)
        c.fill()
        c.fillStyle = scoop
        for (const [dy, r] of [[-12, 17], [-28, 12], [-40, 7]]) {
          c.beginPath()
          c.arc(0, dy, r, 0, 7)
          c.fill()
        }
        c.restore()
      }
      letter(c, menus[id].title, name.cx - 44, name.cy - 2, 100, style, next, name.w - 150, '"Arial Rounded MT Bold", Verdana, sans-serif')
      continue
    }
    letter(c, menus[id].title, name.cx, name.cy + 2, 84, style, next, name.w - 70)
  }
  yield
  const line = region('vishwas-line', '#f1ecdc')
  ;['tea · snacks', 'stationery'].forEach((text, i) => letter(c, text, line.cx, line.y + 42 + i * 46, 36, { fill: '#b3261e', shade: 'rgba(0,0,0,.15)' }, next, line.w - 30, 'Verdana, sans-serif'))

  yield
  const chalk = region('vishwas-menu', '#1f2422')
  c.strokeStyle = '#d9c9a0'
  c.lineWidth = 4
  c.strokeRect(chalk.x + 10, chalk.y + 10, chalk.w - 20, chalk.h - 20)
  letter(c, 'today', chalk.cx, chalk.y + 52, 44, { fill: '#f4d34a', shade: 'rgba(0,0,0,.5)' }, next, chalk.w)
  menus.vishwas.items.forEach(({ text, price }, i) => row(text, price, chalk.x + 30, chalk.y + 118 + i * 62, chalk.w - 60, 28, '#efeadb'))
  c.font = 'italic 22px Georgia, serif'
  c.textAlign = 'center'
  c.fillStyle = '#b9b3a2'
  c.fillText('prices in campus coins', chalk.cx, chalk.y + chalk.h - 36)

  yield
  // The food stall's long board: one column of what you can actually order, then the headings the real one has.
  const long = region('rishabs-menu', '#6f7fc0', 30)
  const wide = long.w / (COLUMNS.length + 1.9)
  letter(c, 'today', long.x + wide * 0.95, long.y + 18, 22, { fill: '#fff2b0', shade: 'rgba(0,0,0,.3)' }, next, wide)
  const apart = Math.min(15, 122 / menus.rishabs.items.length)
  menus.rishabs.items.forEach(({ text, price }, i) => row(text, price, long.x + 14, long.y + 39 + i * apart, wide * 1.9 - 30, apart * 0.88, '#ffffff', '#fff2b0'))
  c.fillStyle = 'rgba(255,255,255,.5)'
  c.fillRect(long.x + wide * 1.9 - 8, long.y + 12, 2, long.h - 24)
  for (const [i, heading] of COLUMNS.entries()) {
    yield
    const x = long.x + wide * (1.9 + i) + 6
    letter(c, heading, x + wide / 2 - 8, long.y + 22, 15, { fill: '#ffffff', shade: 'rgba(0,0,0,.25)' }, next, wide - 12, 'Verdana, sans-serif')
    squiggle(x, long.y + 44, wide - 18, 11, 9.5)
  }

  yield
  // The long board on the roof edge: pale yellow-green, covered in pictures of food, with two small words in the middle.
  const court = region('court', '#e3e59c', 20)
  const cell = 70
  for (let col = 0; col < 14; col++) for (let line = 0; line < 2; line++) {
    if (col === 6 || col === 7) continue
    if (!line) yield
    const [x, y] = [court.x + 22 + col * cell + cell / 2, court.y + 38 + line * cell]
    c.fillStyle = line === (col % 2) ? '#f6f4e4' : '#cfd48a'
    if ((col + line) % 3) c.fillRect(x - 31, y - 31, 62, 62)
    else {
      c.beginPath()
      c.arc(x, y, 32, 0, 7)
      c.fill()
    }
    dish(c, DISHES[(col * 2 + line * 5) % 8], x, y, 25)
  }
  c.fillStyle = '#f2f3c8'
  c.fillRect(court.x + 22 + 6 * cell + 2, court.y + 10, cell * 2 - 4, court.h - 20)
  ;['FOOD', 'COURT'].forEach((word, i) => letter(c, word, court.x + 22 + 7 * cell, court.y + 50 + i * 46, 36, { fill: '#1f3a22', shade: 'rgba(0,0,0,.12)' }, next, cell * 2 - 16, 'Verdana, sans-serif'))

  // Posters on the stall's back wall.
  for (const [board, ground, dishes, words] of [
    ['poster-tiffin', '#f4ead2', ['dosa', 'vada', 'parotta'], 'tiffin, all day'],
    ['poster-rice', '#2c5a3a', ['rice', 'noodles', 'c65'], 'rice · noodles'],
    ['poster-chai', '#7a2c1c', ['chai', 'chai', 'rose'], 'chai, since morning'],
  ] as const) {
    yield
    const poster = region(board, ground, 8)
    dishes.forEach((kind, i) => dish(c, kind, poster.x + 40 + i * 70, poster.y + 58, 30))
    letter(c, words, poster.cx, poster.y + poster.h - 26, 22, { fill: board === 'poster-tiffin' ? '#7a2c1c' : '#f4ead2', shade: 'rgba(0,0,0,.2)' }, next, poster.w - 16)
  }

  yield
  // Snow Cube's two tall strips. What you can order here comes first, with its price; the rest are the headings and
  // dishes the real strips carry, with no price, because we don't know them.
  const strip = region('snowcube-menu', '#2b3478', 12)
  const more = region('snowcube-more', '#2b3478', 12)
  const tab = (at: { x: number; w: number }, y: number, text: string) => {
    c.fillStyle = '#f4f5f8'
    c.beginPath()
    c.moveTo(at.x + 8, y - 13)
    c.lineTo(at.x + at.w - 26, y - 13)
    c.lineTo(at.x + at.w - 12, y + 13)
    c.lineTo(at.x + 8, y + 13)
    c.fill()
    c.font = '700 16px Verdana, sans-serif'
    c.fillStyle = '#2b3478'
    c.textAlign = 'left'
    c.textBaseline = 'middle'
    c.fillText(text, at.x + 14, y + 1, at.w - 44)
  }
  const list = (at: { x: number; w: number }, y: number, heading: string, lines: (string | Listing)[]) => {
    tab(at, y, heading)
    lines.forEach((entry, i) => row(typeof entry === 'string' ? entry : entry.text, typeof entry === 'string' ? null : entry.price, at.x + 12, y + 30 + i * 21, at.w - 24, 13.5))
    return y + 30 + lines.length * 21 + 22
  }
  let y = list(strip, strip.y + 28, 'our pick', menus.snowcube.items)
  y = list(strip, y, 'sundaes', ['death by chocolate', 'banana split', 'rainbow sundae', 'nutty mania', 'black forest dream'])
  y = list(strip, y, 'brownies', ['brownie with ice cream', 'brownie burst'])
  y = list(strip, y, 'special desserts', ['lava cake', 'choco lava sundae'])
  y = list(strip, y, 'shakes', ['coffee thick shake', 'badam shake', 'brownie burst shake', 'cold coffee'])
  list(strip, y, 'falooda', ['kesar falooda', 'royal falooda'])
  yield
  y = list(more, more.y + 28, 'corn', ['sweet corn', 'cheese corn', 'masala corn'])
  y = list(more, y, 'momos', ['veg momos', 'paneer momos', 'chicken momos'])
  y = list(more, y, 'fries', ['peri peri fries', 'french fries', 'veg roll', 'cheese corn nuggets', 'chicken nuggets'])
  y = list(more, y, 'american toast', ['cheese corn toast', 'chilli cheese toast', 'garlic toast'])
  y = list(more, y, 'burgers', ['veg burger', 'paneer burger', 'chicken burger'])
  y = list(more, y, 'wraps', ['veg wrap', 'paneer wrap', 'chicken wrap'])
  list(more, y, 'maggi', ['plain maggi', 'corn cheese maggi'])

  yield
  // Two rows of small square pictures over the hatch.
  const pictures = region('snowcube-pictures', '#101114', 0)
  const SWEET: Dish[] = ['brownie', 'toast', 'lava', 'shake', 'cone', 'sundae', 'corn', 'momos', 'fries', 'rose', 'sundae', 'brownie', 'noodles']
  for (let i = 0; i < 26; i++) {
    if (i % 4 === 3) yield
    const [x, y] = [pictures.x + 4 + (i % 13) * 47.6 + 22, pictures.y + 30 + Math.floor(i / 13) * 56]
    c.fillStyle = ['#f3ece0', '#e6eef2', '#f6e3e6', '#efe9d2'][i % 4]
    c.fillRect(x - 22, y - 26, 44, 52)
    dish(c, SWEET[(i * 4 + Math.floor(i / 13)) % 13], x, y, 18)
  }

  yield
  // The print on the stationery shop's counter, and the fascia under its eave.
  const flowers = region('flowers', '#f2e6d0', 0)
  for (let i = 0; i < 40; i++) {
    const [x, y] = [flowers.x + 16 + (i % 10) * 37 + (Math.floor(i / 10) % 2) * 18, flowers.y + 18 + Math.floor(i / 10) * 31]
    c.fillStyle = ['#d8433a', '#e8a23a', '#c85a8a'][i % 3]
    for (let petal = 0; petal < 5; petal++) {
      c.beginPath()
      c.arc(x + Math.cos(petal * 1.257) * 6, y + Math.sin(petal * 1.257) * 6, 4.6, 0, 7)
      c.fill()
    }
    c.fillStyle = '#f4d34a'
    c.beginPath()
    c.arc(x, y, 3.4, 0, 7)
    c.fill()
    c.fillStyle = '#4f8a4a'
    c.fillRect(x + 9, y + 8, 7, 3)
  }
  yield
  const fascia = region('fascia', '#f4f4f0', 0)
  c.fillStyle = '#b6d93a'
  c.fillRect(fascia.x, fascia.y + 30, fascia.w, 8)
  c.fillStyle = '#2f62c8'
  c.fillRect(fascia.x, fascia.y + 38, fascia.w, 10)
  letter(c, 'tea · coffee · snacks · xerox · stationery · recharge', fascia.cx, fascia.y + 15, 17, { fill: '#2f62c8', shade: 'rgba(0,0,0,0)' }, next, fascia.w - 16, 'Verdana, sans-serif')

  for (const [board, lines] of Object.entries(NOTICES) as [Board, string[]][]) {
    yield
    const paper = region(board, next() < 0.5 ? '#f1ecdc' : '#f4e7b8', 10)
    lines.forEach((text, i) => letter(c, text, paper.cx, paper.y + (paper.h * (i + 1)) / (lines.length + 1), lines.length > 1 ? 28 : 34, { fill: '#2b2622', shade: 'rgba(0,0,0,0)' }, next, paper.w - 16, 'Verdana, sans-serif'))
  }
  yield* paintNotices(c)
  map.needsUpdate = true
}
