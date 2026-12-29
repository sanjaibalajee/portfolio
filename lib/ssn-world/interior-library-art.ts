import * as THREE from 'three'
import { random } from './geo'
import { FLAGS } from './interior-library-plan'
import type { Region } from './interior-mesher'
import { RULES_TEXT } from './interior-words'

/** Where each picture sits on the sheet, in pixels at full size: x, y, width, height. The leaf and the fan are cut out. */
const CELLS = {
  bright: [0, 0, 512, 128], crimson: [512, 0, 512, 128], bound: [0, 128, 512, 128], mixed: [512, 128, 512, 128],
  journals: [0, 256, 512, 128], notice: [512, 256, 112, 160], fan: [624, 256, 144, 144], louvre: [0, 392, 320, 64],
  rules: [0, 640, 288, 384], leaf: [288, 640, 288, 288], register: [768, 640, 256, 160],
  screenA: [768, 800, 128, 96], screenB: [896, 800, 128, 96], book: [768, 896, 128, 96],
} as const
const SIGNS = ['issue & return', 'catalogue', 'periodicals', 'digital library', 'leave bags here', 'new arrivals', 'reference only', 'xerox'] as const
export type Sign = (typeof SIGNS)[number]
export type Picture = keyof typeof CELLS
export const SPINES: Picture[] = ['bright', 'crimson', 'bound', 'mixed']

const SIZE = 1024
const region = (x: number, y: number, w: number, h: number): Region => [x / SIZE, 1 - (y + h) / SIZE, (x + w) / SIZE, 1 - y / SIZE]
export const pictureAt = (name: Picture) => {
  const [x, y, w, h] = CELLS[name]
  // What is cut out keeps clear of its neighbours, or their edges show round it.
  const inset = name === 'fan' || name === 'leaf' ? 5 : 0
  return region(x + inset, y + inset, w - inset * 2, h - inset * 2)
}
export const signAt = (name: Sign) => {
  const i = SIGNS.indexOf(name)
  return region((i % 4) * 256, 512 + Math.floor(i / 4) * 64, 256, 64)
}
export const flagAt = (flag: number) => region(768 + (flag % 2) * 128, 256 + Math.floor((flag % FLAGS.length) / 2) * 48, 128, 48)

const COVERS = ['#8c1c2b', '#c9a227', '#2f6b3f', '#1f4e79', '#d8d2c2', '#3a3a3a', '#b5541c', '#5b3a7a', '#1d7a78', '#e6e0cc', '#7a1f1f', '#274a2e']
const BOUND = ['#5a4030', '#6b4a33', '#4b3a2e', '#6f6a60', '#7d776c', '#55504a', '#3f3027']

/** One shelf of book spines, seen straight on. Titles are only scratches of ink. */
function spines(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, kind: Picture, next: () => number) {
  c.fillStyle = '#23272a'
  c.fillRect(x, y, w, h)
  let at = x + 2
  const colours = kind === 'bound' ? BOUND : COVERS
  let run = 0
  let runColour = ''
  while (at < x + w - 6) {
    const thick = (kind === 'bound' ? 16 : 7) + next() * (kind === 'bound' ? 14 : 17)
    if (kind === 'mixed' && next() < 0.07) {
      at += 10 + next() * 26
      continue
    }
    const tall = h * (kind === 'bound' ? 0.86 + next() * 0.06 : 0.62 + next() * 0.3)
    if (run-- <= 0) {
      runColour = kind === 'crimson' && next() < 0.5 ? '#8c1c2b' : colours[Math.floor(next() * colours.length)]
      run = kind === 'bound' ? 2 + Math.floor(next() * 7) : next() < 0.3 ? 2 + Math.floor(next() * 4) : 0
    }
    c.fillStyle = runColour
    c.fillRect(at, y + h - tall, thick - 1, tall)
    c.fillStyle = 'rgba(255,255,255,.14)'
    c.fillRect(at, y + h - tall, 1.5, tall)
    c.fillStyle = 'rgba(0,0,0,.22)'
    c.fillRect(at + thick - 2.5, y + h - tall, 1.5, tall)
    const light = /^#(d|e|c9)/.test(runColour)
    c.fillStyle = light ? 'rgba(20,20,20,.7)' : kind === 'bound' ? 'rgba(214,180,96,.75)' : 'rgba(255,255,255,.75)'
    if (kind === 'bound') {
      c.fillRect(at + 2, y + h - tall * 0.8, thick - 5, 2)
      c.fillRect(at + 2, y + h - tall * 0.72, thick - 5, 1)
    } else if (thick > 10) for (let line = 0; line < 2; line++) c.fillRect(at + 3 + line * 4, y + h - tall * (0.82 - next() * 0.1), 2, tall * (0.3 + next() * 0.25))
    // A white label low on the spine, as libraries stick on.
    c.fillStyle = 'rgba(245,245,238,.9)'
    c.fillRect(at + 1.5, y + h - 20, thick - 4, 9)
    at += thick
  }
  const shadow = c.createLinearGradient(0, y, 0, y + h)
  shadow.addColorStop(0, 'rgba(0,0,0,.6)')
  shadow.addColorStop(0.3, 'rgba(0,0,0,0)')
  c.fillStyle = shadow
  c.fillRect(x, y, w, h)
}

const SERIF = 'Georgia, serif'
const PLAIN = 'Arial, Helvetica, sans-serif'

function lettering(c: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, h: number, ink: string, paper: string, face: string) {
  c.fillStyle = paper
  c.fillRect(x, y, w, h)
  c.fillStyle = ink
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.font = `600 ${h * 0.56}px ${face}`
  const fit = Math.min(1, (w * 0.88) / c.measureText(text).width)
  if (fit < 1) c.font = `600 ${h * 0.56 * fit}px ${face}`
  c.fillText(text, x + w / 2, y + h / 2 + 1)
}

/** The tall white board on the notice wall: a blue heading, then lines in red and dark blue by turns. */
function rulesBoard(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  c.fillStyle = '#20263f'
  c.fillRect(x, y, w, h)
  c.fillStyle = '#f6f5ef'
  c.fillRect(x + 4, y + 4, w - 8, h - 8)
  c.textAlign = 'center'
  c.textBaseline = 'alphabetic'
  c.fillStyle = '#2b3f8f'
  c.font = `700 20px ${PLAIN}`
  c.fillText('central library', x + w / 2, y + 30)
  c.fillStyle = '#b3242c'
  c.font = `700 14px ${PLAIN}`
  c.fillText('rules, in no order', x + w / 2, y + 49)
  c.textAlign = 'left'
  c.font = `600 12.5px ${PLAIN}`
  let line = y + 74
  RULES_TEXT.forEach((rule, i) => {
    c.fillStyle = i % 2 ? '#b3242c' : '#25356f'
    let row = `${i + 1}.`
    for (const word of rule.split(' ')) {
      if (c.measureText(`${row} ${word}`).width > w - 32) {
        c.fillText(row, x + 16, line)
        line += 14
        row = '    '
      }
      row += ` ${word}`
    }
    c.fillText(row, x + 16, line)
    line += 21
  })
}

/** A sheet of paper behind glass: a heading, a red mark and lines too far away to read. */
function noticeSheet(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, next: () => number) {
  c.fillStyle = '#f4f2ea'
  c.fillRect(x, y, w, h)
  c.fillStyle = '#23262b'
  c.fillRect(x + 16, y + 14, w - 32, 9)
  c.fillStyle = '#b3242c'
  c.beginPath()
  c.arc(x + w / 2, y + 52, 17, 0, 7)
  c.fill()
  c.fillStyle = 'rgba(40,44,52,.6)'
  for (let line = 0; line < 7; line++) c.fillRect(x + 14, y + 84 + line * 9, (w - 28) * (0.6 + next() * 0.4), 4)
}

/** A white wall fan seen from the front, cage and all, on nothing. */
function wallFan(c: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const [cx, cy, r] = [x + size / 2, y + size / 2, size / 2 - 9]
  c.fillStyle = '#b9b6a6'
  c.beginPath()
  c.arc(cx, cy, r, 0, 7)
  c.fill()
  c.fillStyle = '#f4f4ee'
  for (let blade = 0; blade < 3; blade++) {
    c.beginPath()
    c.ellipse(cx + Math.cos(blade * 2.094) * r * 0.48, cy + Math.sin(blade * 2.094) * r * 0.48, r * 0.46, r * 0.27, blade * 2.094 + 0.35, 0, 7)
    c.fill()
  }
  c.strokeStyle = '#8f8e82'
  c.lineWidth = 1.5
  for (let ring = 0.35; ring < 1; ring += 0.2) {
    c.beginPath()
    c.arc(cx, cy, r * ring, 0, 7)
    c.stroke()
  }
  for (let wire = 0; wire < 24; wire++) {
    c.beginPath()
    c.moveTo(cx + Math.cos(wire * 0.2618) * r * 0.2, cy + Math.sin(wire * 0.2618) * r * 0.2)
    c.lineTo(cx + Math.cos(wire * 0.2618) * r, cy + Math.sin(wire * 0.2618) * r)
    c.stroke()
  }
  c.strokeStyle = '#efefe8'
  c.lineWidth = 6
  c.beginPath()
  c.arc(cx, cy, r - 2, 0, 7)
  c.stroke()
  c.fillStyle = '#e4e4dc'
  c.beginPath()
  c.arc(cx, cy, r * 0.2, 0, 7)
  c.fill()
}

/** A pot plant without its pot: broad leaves on thin stalks, on nothing. */
function pottedLeaves(c: CanvasRenderingContext2D, x: number, y: number, size: number, next: () => number) {
  c.lineCap = 'round'
  for (let i = 0; i < 17; i++) {
    const angle = -Math.PI / 2 + (i / 16 - 0.5) * 2.5
    const long = size * (0.32 + next() * 0.46)
    const [tx, ty] = [x + size / 2 + Math.cos(angle) * long * 0.82, y + size - 4 + Math.sin(angle) * long]
    c.strokeStyle = '#6f7a3c'
    c.lineWidth = 4
    c.beginPath()
    c.moveTo(x + size / 2, y + size - 2)
    c.quadraticCurveTo(x + size / 2 + Math.cos(angle) * long * 0.2, y + size - long * 0.6, tx, ty)
    c.stroke()
    c.fillStyle = ['#4f7a34', '#6b9142', '#3f6630', '#86a653'][i % 4]
    c.beginPath()
    c.ellipse(tx, ty, size * 0.1, size * 0.058, angle + (next() - 0.5), 0, 7)
    c.fill()
  }
}

/** An unlit light fitting: bright metal louvres over a dark tray. */
function louvre(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  c.fillStyle = '#d9d6c6'
  c.fillRect(x, y, w, h)
  c.fillStyle = '#6a6656'
  c.fillRect(x + 6, y + 6, w - 12, h - 12)
  c.fillStyle = '#b9b5a2'
  for (let bar = 0; bar < 20; bar++) c.fillRect(x + 10 + bar * 15.4, y + 6, 5, h - 12)
  c.fillStyle = '#e2dfd0'
  c.fillRect(x + 6, y + h / 2 - 3, w - 12, 6)
}

function page(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, ruled: boolean, next: () => number) {
  c.fillStyle = '#f4f0e2'
  c.fillRect(x, y, w, h)
  c.fillStyle = 'rgba(0,0,0,.12)'
  c.fillRect(x + w / 2 - 1, y, 2, h)
  for (let line = 0; line < h / 9 - 2; line++) {
    const ly = y + 12 + line * 9
    if (ruled) {
      c.fillStyle = 'rgba(70,110,170,.35)'
      c.fillRect(x + 4, ly + 4, w - 8, 1)
    }
    c.fillStyle = ruled ? 'rgba(30,40,110,.6)' : 'rgba(30,30,30,.55)'
    for (const side of [0, 1]) if (!ruled || next() < 0.8) c.fillRect(x + 8 + side * (w / 2), ly, (w / 2 - 16) * (0.5 + next() * 0.5), 2)
  }
}

function screen(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, lines: string[], ink: string) {
  c.fillStyle = '#0c1410'
  c.fillRect(x, y, w, h)
  c.fillStyle = ink
  c.font = `${h * 0.12}px monospace`
  c.textAlign = 'left'
  c.textBaseline = 'top'
  lines.forEach((line, i) => c.fillText(line, x + 8, y + 9 + i * h * 0.17))
}

/** Every printed thing in the library on one sheet: spines, signs, the rules, notices, the fans and the plants. Half size on a phone. Pauses between pieces. */
export function* librarySheet(light: boolean): Generator<undefined, THREE.CanvasTexture> {
  const element = document.createElement('canvas')
  element.width = element.height = light ? SIZE / 2 : SIZE
  const c = element.getContext('2d')!
  c.scale(element.width / SIZE, element.width / SIZE)
  const next = random(881)
  c.fillStyle = '#f1f0e6'
  c.fillRect(0, 0, SIZE, SIZE)
  for (const kind of SPINES) {
    const [x, y, w, h] = CELLS[kind]
    spines(c, x, y, w, h, kind, next)
    yield
  }

  // Journals face out, on cream shelves.
  const [jx, jy, jw, jh] = CELLS.journals
  c.fillStyle = '#dcd8c8'
  c.fillRect(jx, jy, jw, jh)
  for (let i = 0; i < 8; i++) {
    c.fillStyle = COVERS[(i * 5 + 1) % COVERS.length]
    c.fillRect(jx + 5 + i * 64, jy + 8, 54, jh - 16)
    c.fillStyle = 'rgba(255,255,255,.85)'
    c.fillRect(jx + 11 + i * 64, jy + 16, 42, 9)
    c.fillStyle = 'rgba(255,255,255,.3)'
    c.fillRect(jx + 11 + i * 64, jy + 36, 42, 44)
  }
  SIGNS.forEach((text, i) => lettering(c, text, (i % 4) * 256, 512 + Math.floor(i / 4) * 64, 256, 64, '#ffffff', '#2a5f9e', PLAIN))
  FLAGS.forEach((text, i) => lettering(c, text.toUpperCase(), 768 + (i % 2) * 128, 256 + Math.floor(i / 2) * 48, 128, 48, '#ffffff', '#2f8fd0', SERIF))
  yield
  rulesBoard(c, ...CELLS.rules)
  yield
  noticeSheet(c, ...CELLS.notice, next)
  louvre(c, ...CELLS.louvre)
  c.clearRect(...CELLS.fan)
  c.clearRect(...CELLS.leaf)
  wallFan(c, CELLS.fan[0], CELLS.fan[1], CELLS.fan[2])
  pottedLeaves(c, CELLS.leaf[0], CELLS.leaf[1], CELLS.leaf[2], next)
  yield
  page(c, ...CELLS.register, true, next)
  page(c, ...CELLS.book, false, next)
  screen(c, ...CELLS.screenA, ['catalogue', 'search: _', '', 'press any key', 'then wait'], '#59d68a')
  screen(c, ...CELLS.screenB, ['no signal'], '#9fb4c6')

  const map = new THREE.CanvasTexture(element)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = light ? 2 : 8
  return map
}

/** One square floor tile with its joint, almost white, to be tinted. */
export function floorTiles(light: boolean) {
  const size = light ? 64 : 128
  const element = document.createElement('canvas')
  element.width = element.height = size
  const c = element.getContext('2d')!
  const next = random(57)
  c.fillStyle = '#ffffff'
  c.fillRect(0, 0, size, size)
  for (let i = 0; i < size * 3; i++) {
    c.fillStyle = `rgba(${next() < 0.5 ? '120,105,80' : '255,255,255'},${0.03 + next() * 0.05})`
    c.fillRect(next() * size, next() * size, 1 + next() * 3, 1 + next() * 2)
  }
  c.fillStyle = 'rgba(70,60,44,.42)'
  c.fillRect(0, 0, size, 1)
  c.fillRect(0, 0, 1, size)
  const map = new THREE.CanvasTexture(element)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.anisotropy = light ? 2 : 8
  return map
}

/** A soft round patch, for the shade under tables and along the foot of things. */
export function sheen() {
  const element = document.createElement('canvas')
  element.width = element.height = 32
  const c = element.getContext('2d')!
  const glow = c.createRadialGradient(16, 16, 0, 16, 16, 16)
  glow.addColorStop(0, 'rgba(255,255,255,1)')
  glow.addColorStop(0.4, 'rgba(255,255,255,.4)')
  glow.addColorStop(1, 'rgba(255,255,255,0)')
  c.fillStyle = glow
  c.fillRect(0, 0, 32, 32)
  return new THREE.CanvasTexture(element)
}
