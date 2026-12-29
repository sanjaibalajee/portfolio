import type { World } from '@/lib/ssn-world'

const CREDIT = ['ssn, made by sanjai balajee / sanjaibalajee.com/ssn', 'map data © OpenStreetMap contributors (ODbL)', 'buildings, trees and ground traced from Esri World Imagery']

/** Draws one more frame and saves it with the credit line. The canvas is only readable straight after drawing. */
export async function savePhoto(world: World) {
  const { renderer, player, bus } = world.stage
  world.present()
  const { width, height } = renderer.domElement
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const c = canvas.getContext('2d')
  if (!c) return false
  c.drawImage(renderer.domElement, 0, 0)
  const size = Math.max(11, Math.round(Math.min(width, height) * 0.017))
  c.font = `${size}px ui-monospace, Menlo, monospace`
  c.textAlign = 'right'
  c.shadowColor = 'rgba(0,0,0,.75)'
  c.shadowBlur = size * 0.5
  c.fillStyle = '#fff'
  CREDIT.forEach((line, i) => c.fillText(line, width - size * 1.4, height - size * (1.4 + (CREDIT.length - 1 - i) * 1.5)))
  const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/png'))
  if (!blob) return false
  bus.emit('sound', { kind: 'shutter', at: player.position })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = `ssn-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.png`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 20_000)
  return true
}
