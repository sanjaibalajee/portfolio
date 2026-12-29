import * as THREE from 'three'
import { random } from './geo'

const [ACROSS, DOWN] = [4, 16]
export const PLATES = ACROSS * DOWN
/** The transport offices whose numbers you see most on this road. The rest of each number is made up. */
const OFFICES = ['19', '19', '19', '21', '11', '14', '07', '85', '22', '09']

export function plateNumbers() {
  const next = random(1967)
  const letter = () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(next() * 24)]
  return Array.from({ length: PLATES }, () => `TN ${OFFICES[Math.floor(next() * OFFICES.length)]} ${letter()}${next() < 0.75 ? letter() : ''} ${String(1 + Math.floor(next() * 9998)).padStart(4, '0')}`)
}

/** Every number plate in one picture: ink is white, the plate itself black, so the shader can choose the colour. */
export function platePicture() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 1024
  const pen = canvas.getContext('2d')
  if (pen) {
    pen.fillStyle = '#000'
    pen.fillRect(0, 0, canvas.width, canvas.height)
    pen.fillStyle = '#fff'
    pen.textAlign = 'center'
    pen.textBaseline = 'middle'
    pen.font = '700 46px "Arial Narrow", Arial, sans-serif'
    plateNumbers().forEach((text, i) => pen.fillText(text, (i % ACROSS + 0.5) * 256, (Math.floor(i / ACROSS) + 0.53) * 64, 236))
  }
  const picture = new THREE.CanvasTexture(canvas)
  picture.anisotropy = 4
  return picture
}
