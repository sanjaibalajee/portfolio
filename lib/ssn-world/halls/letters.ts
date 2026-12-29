import * as THREE from 'three'

type Line = { text: string; at: number[]; face: number[]; height: number; colour: string }

const ROW = 64
const WIDTH = 1024

/** Lettering fixed to walls: every name on one sheet and in one mesh. */
export class Letters {
  private lines: Line[] = []

  /** `at` is the middle of the lettering, `face` the way the wall looks. Returns how wide it came out, in metres. */
  add(text: string, at: number[], face: number[], height: number, colour = '#1d3f73') {
    this.lines.push({ text, at, face, height, colour })
    return text.length * height * 0.62
  }

  build(parent: THREE.Object3D) {
    if (!this.lines.length) return
    const canvas = document.createElement('canvas')
    canvas.width = WIDTH
    canvas.height = 2 ** Math.ceil(Math.log2(this.lines.length * ROW))
    const c = canvas.getContext('2d')!
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    const position: number[] = []
    const normal: number[] = []
    const uv: number[] = []
    this.lines.forEach(({ text, at, face, height, colour }, i) => {
      c.font = `600 ${ROW * 0.72}px Georgia, 'Times New Roman', serif`
      const measured = Math.min(WIDTH - 8, c.measureText(text).width + 8)
      c.fillStyle = colour
      c.fillText(text, WIDTH / 2, (i + 0.5) * ROW, WIDTH - 8)
      const half = (measured / (ROW * 0.72)) * height * 0.5
      const [u0, u1] = [0.5 - measured / 2 / WIDTH, 0.5 + measured / 2 / WIDTH]
      const [v0, v1] = [1 - ((i + 1) * ROW) / canvas.height, 1 - (i * ROW) / canvas.height]
      const side = [face[1], -face[0]]
      const lift = (height * 0.5) / 0.72
      const corners = [[-half, -lift, u0, v0], [half, -lift, u1, v0], [half, lift, u1, v1], [-half, lift, u0, v1]]
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const [s, y, u, v] = corners[k]
        position.push(at[0] + side[0] * s + face[0] * 0.03, at[1] + y, at[2] + side[1] * s + face[1] * 0.03)
        normal.push(face[0], 0, face[1])
        uv.push(u, v)
      }
    })
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 8
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide }))
    mesh.matrixAutoUpdate = false
    parent.add(mesh)
    this.lines.length = 0
  }
}
