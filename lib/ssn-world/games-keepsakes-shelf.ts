import * as THREE from 'three'
import { KEEPSAKES, keepsakesOf, type KeepsakeId } from './games-keepsakes'
import { merged, tinted } from './props'
import type { Stage } from './stage'

/** How much wall the shelf wants, in metres. */
export const SHELF = { wide: 1.14, tall: 0.62, deep: 0.17 }
const ROW = 9
const STEP = 0.118

const box = (colour: string, w: number, h: number, d: number, x = 0, y = 0, z = 0) => tinted(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), colour)
const tube = (colour: string, top: number, bottom: number, h: number, x = 0, y = 0, z = 0, sides = 10) => tinted(new THREE.CylinderGeometry(top, bottom, h, sides).translate(x, y + h / 2, z), colour)
const ball = (colour: string, r: number, x = 0, y = 0, z = 0, squash = 1) => tinted(new THREE.IcosahedronGeometry(r, 1).scale(1, squash, 1).translate(x, y, z), colour)
/** Something flat, propped against the wall. */
const card = (colour: string, w: number, h: number, turn = 0) => tinted(new THREE.BoxGeometry(w, h, 0.004).translate(0, h / 2, 0).rotateX(-0.22).rotateZ(turn).translate(0, 0.004, -0.02), colour)
const band = (colour: string, r: number, thick: number, y: number, z = 0, tilt = Math.PI / 2) => tinted(new THREE.TorusGeometry(r, thick, 5, 14).rotateX(tilt).translate(0, y, z), colour)
const star = (colour: string, r: number, y: number, points = 5) =>
  Array.from({ length: points }, (_, i) => tinted(new THREE.ConeGeometry(r * 0.42, r, 4).translate(0, r / 2, 0).scale(1, 1, 0.45).rotateZ((i * Math.PI * 2) / points).translate(0, y, 0), colour))

const THINGS: Record<KeepsakeId, () => THREE.BufferGeometry[]> = {
  lantern: () => [tinted(new THREE.CylinderGeometry(0.036, 0.022, 0.07, 6, 1).rotateZ(0.25).translate(0, 0.036, 0), '#d9482f'), box('#2a1a12', 0.03, 0.006, 0.03, 0.018, 0, 0.02)],
  mob: () => [band('#d6e23a', 0.034, 0.007, 0.036, 0, 0.18), box('#1f1f23', 0.016, 0.012, 0.004, 0, 0, 0.012)],
  kite: () => [tube('#b98a52', 0.03, 0.03, 0.006), tube('#e8e2d2', 0.018, 0.018, 0.05, 0, 0.006), tube('#b98a52', 0.03, 0.03, 0.006, 0, 0.056)],
  feather: () => [
    tinted(new THREE.CylinderGeometry(0.002, 0.003, 0.2, 4).rotateZ(-0.12).translate(0, 0.1, -0.02), '#8a7a4a'),
    tinted(new THREE.SphereGeometry(0.03, 8, 6).scale(1, 1.35, 0.2).translate(0.013, 0.195, -0.02), '#2f7d4a'),
    tinted(new THREE.SphereGeometry(0.018, 8, 6).scale(1, 1.1, 0.4).translate(0.013, 0.195, -0.016), '#1f9fb0'),
    tinted(new THREE.SphereGeometry(0.01, 6, 5).scale(1, 1, 0.8).translate(0.013, 0.192, -0.011), '#1b2a78'),
  ],
  hanky: () => [box('#dfe6ec', 0.07, 0.012, 0.06), box('#c5d2dc', 0.052, 0.01, 0.05, 0.008, 0.012), box('#4f7fb5', 0.07, 0.003, 0.008, 0, 0.011, 0.018)],
  colour: () => [tube('#c9a06a', 0.034, 0.022, 0.018), tinted(new THREE.ConeGeometry(0.03, 0.03, 10).translate(0, 0.032, 0), '#e2368a')],
  token: () => [card('#f0d9a8', 0.05, 0.075), box('#a2382c', 0.026, 0.026, 0.003, 0, 0.026, -0.012)],
  candle: () => [tube('#efe6cf', 0.014, 0.017, 0.032, 0, 0.006), tube('#d8ccb0', 0.03, 0.032, 0.006), tube('#1d1a18', 0.0015, 0.0015, 0.012, 0, 0.038, 0, 4)],
  page: () => [card('#f4efe2', 0.062, 0.085, 0.05), box('#b3362e', 0.055, 0.016, 0.003, 0.002, 0.062, -0.026)],
  pot: () => [tinted(new THREE.LatheGeometry([[0.018, 0], [0.036, 0.018], [0.038, 0.036], [0.022, 0.054], [0.03, 0.064], [0.026, 0.064]].map(([x, y]) => new THREE.Vector2(x, y)), 12), '#b5613a'), band('#efe6cf', 0.036, 0.003, 0.034), ball('#f2eede', 0.02, 0, 0.06, 0, 0.6)],
  marigold: () => [ball('#e8890f', 0.03, 0, 0.026, 0, 0.8), ball('#f2ab1c', 0.02, 0, 0.044, 0, 0.7)],
  petals: () => [tube('#c9a06a', 0.036, 0.024, 0.02), ...[['#e07a1f', -0.012, 0.006], ['#f2d03b', 0.014, 0.004], ['#c2347a', 0, -0.012], ['#efe9dc', 0.004, 0.014]].map(([c, x, z]) => ball(c as string, 0.013, x as number, 0.024, z as number, 0.7))],
  lamp: () => [tinted(new THREE.SphereGeometry(0.036, 10, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).translate(0, 0.036, 0), '#a5532f'), tube('#d7a03a', 0.03, 0.03, 0.002, 0, 0.03), tinted(new THREE.ConeGeometry(0.006, 0.022, 6).translate(0.026, 0.045, 0), '#ffd27a')],
  star: () => star('#e2493b', 0.045, 0.046).concat(ball('#ffd66b', 0.016, 0, 0.046)),
  ticket: () => [card('#e9f0e2', 0.056, 0.08, -0.04), box('#8b8d90', 0.018, 0.022, 0.003, 0.012, 0.045, -0.014), box('#4c5a66', 0.036, 0.003, 0.003, -0.002, 0.032, -0.008), box('#4c5a66', 0.03, 0.003, 0.003, -0.004, 0.022, -0.006)],
  gold: () => star('#e2b230', 0.034, 0.04).concat(box('#6b4a32', 0.05, 0.008, 0.03)),
  pass: () => [card('#9cc3d9', 0.072, 0.05), ...Array.from({ length: 7 }, (_, i) => box('#7b2a4a', 0.006, 0.006, 0.003, -0.024 + (i % 4) * 0.015, 0.014 + Math.floor(i / 4) * 0.014, -0.012))],
  attendance: () => [card('#5b3a24', 0.084, 0.1), box('#f4efe2', 0.068, 0.082, 0.003, 0, 0.01, -0.024), box('#b3362e', 0.012, 0.012, 0.003, 0.018, 0.02, -0.018)],
}

/** Two planks with whatever has been collected on them, as one vertex-coloured shape. The back sits at z 0, facing +z, standing on y 0. */
export function shelfGeometry(have: readonly KeepsakeId[]) {
  const wood = '#8a6238'
  const parts = [
    box(wood, SHELF.wide, 0.018, 0.15, 0, 0.03, 0.075), box(wood, SHELF.wide, 0.018, 0.15, 0, 0.34, 0.075),
    ...[-0.48, 0.48].flatMap(x => [0, 0.31].map(y => box('#5d6468', 0.016, 0.03, 0.12, x, y, 0.06))),
  ]
  KEEPSAKES.forEach(({ id }, i) => {
    if (!have.includes(id)) return
    const [x, y] = [((i % ROW) - (ROW - 1) / 2) * STEP, i < ROW ? 0.358 : 0.048]
    for (const part of THINGS[id]()) parts.push(part.rotateY(Math.sin(i * 7.1) * 0.25).translate(x, y, 0.085))
  })
  return merged(parts)
}

/** The shelf as a mesh in the material you give it (Lambert, vertex colours). It fills up by itself. One draw, at most about 4,000 triangles. */
export function createShelf(stage: Stage, paint: THREE.Material) {
  const keep = keepsakesOf(stage)
  const build = () => shelfGeometry(keep.view().have.map(({ id }) => id))
  const mesh = new THREE.Mesh(build(), paint)
  mesh.name = 'keepsakes'
  let shown = keep.view().have.length
  const stop = keep.on(() => {
    if (keep.view().have.length === shown) return
    shown = keep.view().have.length
    mesh.geometry.dispose()
    mesh.geometry = build()
  })
  return {
    mesh,
    dispose() {
      stop()
      mesh.geometry.dispose()
    },
  }
}
