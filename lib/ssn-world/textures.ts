import * as THREE from 'three'

function canvas(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void) {
  const element = document.createElement('canvas')
  element.width = width
  element.height = height
  draw(element.getContext('2d')!)
  return element
}

function texture(element: HTMLCanvasElement) {
  const map = new THREE.CanvasTexture(element)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  return map
}

export function signTexture(lines: string[], width: number, height: number, size: number, colours = ['#17130f', '#d9b154']) {
  const map = texture(canvas(width, height, c => {
    c.fillStyle = colours[0]
    c.fillRect(0, 0, width, height)
    c.fillStyle = colours[1]
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    lines.forEach((line, i) => {
      let fit = size
      do c.font = `600 ${fit--}px Georgia, 'Times New Roman', serif`
      while (c.measureText(line).width > width * 0.92)
      c.fillText(line, width / 2, (height * (i + 1)) / (lines.length + 1))
    })
  }))
  return map
}

export function glowTexture() {
  return texture(canvas(128, 128, c => {
    const glow = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    glow.addColorStop(0, 'rgba(255,200,120,.75)')
    glow.addColorStop(0.35, 'rgba(255,180,95,.28)')
    glow.addColorStop(1, 'rgba(255,170,80,0)')
    c.fillStyle = glow
    c.fillRect(0, 0, 128, 128)
  }))
}
