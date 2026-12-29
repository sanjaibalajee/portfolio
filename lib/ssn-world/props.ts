import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Stage } from './stage'

/** Gives every corner of a shape one colour, ready to be merged with others into a single mesh. */
export function tinted(source: THREE.BufferGeometry, colour: THREE.ColorRepresentation) {
  const geometry = source.index ? source.toNonIndexed() : source
  if (geometry !== source) source.dispose()
  geometry.deleteAttribute('uv')
  const { count } = geometry.attributes.position
  const colours = new Float32Array(count * 3)
  const c = new THREE.Color(colour)
  for (let i = 0; i < count; i++) c.toArray(colours, i * 3)
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  return geometry
}

export function merged(parts: THREE.BufferGeometry[]) {
  const out = mergeGeometries(parts) ?? new THREE.BufferGeometry()
  for (const part of parts) part.dispose()
  return out
}

const box = (colour: string, w: number, h: number, d: number, x = 0, y = 0, z = 0) =>
  tinted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), colour)
/** `y` is the underside. */
const tube = (colour: string, top: number, bottom: number, h: number, y = 0, sides = 14, x = 0, z = 0) =>
  tinted(new THREE.CylinderGeometry(top, bottom, h, sides).translate(x, y + h / 2, z), colour)
const blob = (colour: string, radius: number, x: number, y: number, z: number, squash = 1) =>
  tinted(new THREE.SphereGeometry(radius, 12, 8).scale(1, squash, 1).translate(x, y, z), colour)

const STEEL = '#c3c9ce'
const LEAF = '#3f9a3a'
const ring = (colour: string, radius: number, thick: number, x: number, y: number, z: number) =>
  tinted(new THREE.TorusGeometry(radius, thick, 6, 12).rotateX(Math.PI / 2).translate(x, y, z), colour)
const count = (parts: THREE.BufferGeometry[]) => parts.reduce((sum, part) => sum + part.attributes.position.count, 0)

/**
 * Food that goes a bite at a time. `bites` are listed from the last eaten to the first, `keep` is what is left at the end,
 * and `hidden` shows only when asked for (see Hand.bite).
 */
function served(keep: THREE.BufferGeometry[], bites: THREE.BufferGeometry[][], hidden: THREE.BufferGeometry[] = []) {
  const steps = [count(hidden) + count(keep)]
  for (const bite of bites) steps.push(steps[steps.length - 1] + count(bite))
  const out = merged([...hidden, ...keep, ...bites.flat()])
  out.userData = { hidden: count(hidden), steps: steps.reverse() }
  return out
}

/** A glass of something, drunk in three goes. Few sides makes it the ribbed kind. */
function glass(h: number, foot: number, lip: number, sides: number, drink: string, top: string, straw?: string) {
  const wide = (y: number) => foot + ((lip - foot) * y) / h
  const level = (from: number, to: number) => tube(drink, wide(to) + 0.0012, wide(from) + 0.0012, to - from, from, sides)
  const full = h * 0.86
  const keep = [tinted(new THREE.CylinderGeometry(lip, foot, h, sides, 1, true).translate(0, h / 2, 0), '#e4ecea'), tube('#cfd8d6', foot + 0.003, foot + 0.004, 0.005, 0, sides)]
  if (straw) {
    keep.push(tinted(new THREE.CylinderGeometry(0.004, 0.004, h * 1.3, 5).rotateZ(0.16).translate(0.008, h * 0.72, 0), straw))
    for (let i = 0; i < 3; i++) keep.push(tinted(new THREE.CylinderGeometry(0.0045, 0.0045, h * 0.1, 5).rotateZ(0.16).translate(0.008 - (h * 0.94 + i * h * 0.16 - h * 0.72) * 0.16, h * 0.94 + i * h * 0.16, 0), '#f4f4ee'))
  }
  return served(keep, [
    [level(0.006, full * 0.36)],
    [level(full * 0.36, full * 0.7)],
    [level(full * 0.7, full), tube(top, wide(full), wide(full), 0.004, full, sides)],
  ])
}

const plate = (colour: string, radius = 0.1) => tube(colour, radius, radius * 0.78, 0.012, 0, 18)
const leaf = (radius: number) => tube(LEAF, radius, radius, 0.003, 0.012, 12)

/** A steel tray lined with banana leaf, with sambar, a second sambar and coconut chutney along the front. */
const tiffin = () => [
  box(STEEL, 0.3, 0.008, 0.19, 0, 0.004, 0), box(LEAF, 0.27, 0.003, 0.16, 0, 0.0095, 0),
  tube(STEEL, 0.024, 0.018, 0.022, 0.011, 10, -0.03, 0.04), tube('#d9862a', 0.021, 0.021, 0.003, 0.03, 10, -0.03, 0.04),
  tube(STEEL, 0.024, 0.018, 0.022, 0.011, 10, 0.03, 0.045), tube('#c8742a', 0.021, 0.021, 0.003, 0.03, 10, 0.03, 0.045),
  blob('#f1efe4', 0.03, -0.095, 0.014, 0.04, 0.25),
]

/** Things small enough to carry. Each is its real size with the grip at the origin. */
export const CARRIED = {
  /** Chai in the small ribbed glass. */
  tea: () => glass(0.085, 0.021, 0.03, 8, '#b9793f', '#d8b48a'),
  coffee: () => merged([
    tube(STEEL, 0.062, 0.04, 0.04, 0), tube(STEEL, 0.036, 0.028, 0.09, 0.008), tube('#c99a6b', 0.033, 0.033, 0.004, 0.094), tube(STEEL, 0.043, 0.036, 0.006, 0.096),
  ]),
  water: () => merged([tube(STEEL, 0.036, 0.028, 0.1, 0), tube('#dfe9ee', 0.033, 0.033, 0.004, 0.09), tube(STEEL, 0.042, 0.036, 0.006, 0.1)]),
  rose: () => glass(0.15, 0.026, 0.037, 12, '#f0a2b6', '#f8d2dc', '#3fa84a'),
  /** Cold malt drink with froth on top. */
  boost: () => glass(0.15, 0.026, 0.037, 12, '#9c6b45', '#e2c9a6', '#3fa84a'),
  soda: () => glass(0.15, 0.026, 0.037, 12, '#d6e2a2', '#eef3d6', '#3fa84a'),
  thick: () => glass(0.16, 0.028, 0.04, 12, '#a87c52', '#f1e6d2', '#3fa84a'),
  samosa: () => merged([
    tinted(new THREE.ConeGeometry(0.055, 0.085, 3).translate(0, 0.055, 0), '#c98a3a'),
    tinted(new THREE.ConeGeometry(0.04, 0.03, 3).translate(0.004, 0.092, 0.004), '#a86a26'),
    box('#e9e4d4', 0.1, 0.004, 0.1, 0, 0.008, 0),
  ]),
  /** A rolled ghee roast on a banana leaf in a steel tray, longer than the tray, with sambar, chutney and a vada. */
  dosa: () => served(
    [...tiffin(), ring('#a8621f', 0.016, 0.01, 0.095, 0.02, 0.045)],
    [-0.115, 0, 0.115].map((x, i) => [tinted(new THREE.CylinderGeometry(0.022, 0.022, 0.115, 10).rotateZ(Math.PI / 2).translate(x, 0.034, -0.04), i === 1 ? '#c88a36' : '#d9a04a')]),
  ),
  /** A masala dosa: folded flatter and fatter than the ghee roast, with the potato showing at every open end. */
  masaladosa: () => served(
    [...tiffin(), blob('#4f8a4a', 0.024, 0.095, 0.014, 0.045, 0.25)],
    [-0.085, 0, 0.085].map((x, i) => [
      tinted(new THREE.CylinderGeometry(0.044, 0.044, 0.085, 12, 1, true).rotateZ(Math.PI / 2).scale(1, 0.62, 1).translate(x, 0.038, -0.036), i === 1 ? '#c07f2e' : '#cf9440'),
      tinted(new THREE.CylinderGeometry(0.037, 0.037, 0.094, 10).rotateZ(Math.PI / 2).scale(1, 0.58, 1).translate(x, 0.038, -0.036), '#e6b93a'),
    ]),
  ),
  /** Two medu vadas on a green plate, sambar on one side and coconut chutney on the other. */
  vada: () => served(
    [plate('#3fc83a'), blob('#d9862a', 0.045, -0.035, 0.013, 0.03, 0.12), blob('#f1efe4', 0.04, 0.035, 0.013, 0.04, 0.12)],
    [[ring('#a8621f', 0.026, 0.016, 0.03, 0.028, -0.03)], [ring('#9a5a1c', 0.026, 0.016, -0.03, 0.028, -0.035)]],
  ),
  /** Fried rice heaped on a yellow plate lined with banana leaf. */
  friedrice: () => served(
    [plate('#f0c22a', 0.11), leaf(0.095), box(STEEL, 0.012, 0.003, 0.12, 0.085, 0.02, 0.02)],
    [
      [blob('#c9983a', 0.082, 0, 0.018, 0, 0.3)],
      [blob('#d2a23f', 0.062, 0, 0.034, 0, 0.42), blob('#3f9a3a', 0.008, 0.04, 0.05, 0.02), blob('#e8862a', 0.008, -0.035, 0.05, -0.02)],
      [blob('#d9ab45', 0.04, 0, 0.052, 0, 0.5), blob('#f1efe4', 0.009, 0.012, 0.07, 0.01), blob('#3f9a3a', 0.007, -0.015, 0.068, -0.012)],
    ],
  ),
  /** Chicken 65: red chunks with onion rings and a wedge of lemon. */
  c65: () => served(
    [plate('#e8862a'), leaf(0.085), ring('#f0dfe6', 0.02, 0.003, 0.05, 0.02, 0.045), ring('#f0dfe6', 0.016, 0.003, 0.03, 0.022, 0.055), blob('#e8d23a', 0.018, -0.06, 0.024, 0.04, 0.7)],
    [0, 1, 2].map(i => [
      blob(i % 2 ? '#7a2412' : '#8f3018', 0.02, -0.035 + i * 0.035, 0.03, -0.02, 0.85),
      blob(i % 2 ? '#8a2c14' : '#99361a', 0.018, -0.02 + i * 0.03, 0.03 + (i === 1 ? 0.018 : 0), 0.012, 0.85),
    ]),
  ),
  /** A warm brownie in three pieces with chocolate sauce. The scoop on top is separate so that it can melt. */
  brownie: () => served(
    [plate('#f3f1ea'), blob('#2a1408', 0.03, 0.05, 0.013, 0.04, 0.1), blob('#2a1408', 0.022, -0.055, 0.013, -0.03, 0.1)],
    [-0.026, 0, 0.026].map((x, i) => [box(i === 1 ? '#4a2a18' : '#42240f', 0.026, 0.03, 0.07, x, 0.027, 0), box('#241006', 0.008, 0.003, 0.072, x + (i - 1) * 0.004, 0.043, 0)]),
  ),
  /** A lava cake. Tapped, the middle comes out across the plate. */
  lava: () => served(
    [plate('#f3f1ea'), blob('#f4efe6', 0.006, 0.06, 0.014, 0.03), blob('#f4efe6', 0.005, -0.05, 0.014, 0.05), blob('#c8322a', 0.012, -0.06, 0.02, -0.02)],
    [[tube('#5a3018', 0.034, 0.04, 0.03, 0.012, 14)], [blob('#5a3018', 0.034, 0, 0.042, 0, 0.6), blob('#f4efe6', 0.008, 0, 0.062, 0)]],
    [blob('#3a1c0c', 0.05, 0.03, 0.0135, 0.02, 0.1), blob('#3a1c0c', 0.03, 0.062, 0.0135, 0.045, 0.1), blob('#3a1c0c', 0.012, 0.03, 0.03, 0.012, 1.6)],
  ),
  /** Cheese corn toast: two triangles, corn on top. */
  toast: () => served(
    [plate('#f3f1ea')],
    [-1, 1].map(side => [
      tinted(new THREE.CylinderGeometry(0.056, 0.056, 0.014, 3).rotateY(side * 0.5).translate(side * 0.04, 0.019, 0), '#d9a04a'),
      tinted(new THREE.CylinderGeometry(0.046, 0.046, 0.004, 3).rotateY(side * 0.5).translate(side * 0.04, 0.028, 0), '#f6e6a6'),
      ...[0, 1, 2, 3, 4].map(i => blob('#f2c62e', 0.007, side * 0.04 + Math.cos(i * 1.9) * 0.02, 0.033, Math.sin(i * 1.9) * 0.02)),
    ]),
  ),
  /** The wafer only: the scoop is separate so that it can melt. */
  cone: () => merged([tinted(new THREE.ConeGeometry(0.03, 0.12, 12).rotateX(Math.PI).translate(0, 0.06, 0), '#c8964e'), tube('#b9853f', 0.032, 0.03, 0.012, 0.115, 12)]),
  scoop: () => merged([blob('#f4d9e0', 0.04, 0, 0.03, 0, 0.95), blob('#f8e7ec', 0.03, 0.006, 0.062, 0.004, 0.9)]),
  /** A string of melted cheese, from the origin upwards. */
  strand: () => merged([box('#f6e6a6', 0.004, 0.12, 0.004, 0, 0.06, 0), box('#f6e6a6', 0.003, 0.1, 0.003, 0.012, 0.05, 0.004)]),
  corn: () => merged([tube('#f1efe6', 0.04, 0.03, 0.075, 0, 12), blob('#f0c83a', 0.038, 0, 0.075, 0, 0.55), box('#e9e4d4', 0.012, 0.09, 0.003, 0.02, 0.09, 0)]),
  paper: () => box('#f3f1e8', 0.21, 0.297, 0.002, 0, 0.15, 0),
  pen: () => merged([tube('#2a50b8', 0.005, 0.005, 0.12, 0, 6), tube('#1b2f6e', 0.0055, 0.0055, 0.03, 0.12, 6), tube('#c9c9c9', 0.001, 0.005, 0.012, -0.012, 6)]),
  plane: () => plane(0.24),
} as const
export type Carried = keyof typeof CARRIED

/** A paper dart, nose along -z, folded from one sheet. */
export function plane(length: number) {
  const [w, keel] = [length * 0.42, length * 0.16]
  const corners = [
    [0, 0, -length / 2], [w, 0, length / 2], [0.012, 0, length / 2],
    [0, 0, -length / 2], [-0.012, 0, length / 2], [-w, 0, length / 2],
    [0, 0, -length / 2], [0.012, 0, length / 2], [0, -keel, length / 2],
    [0, 0, -length / 2], [0, -keel, length / 2], [-0.012, 0, length / 2],
  ]
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3))
  geometry.computeVertexNormals()
  const colours = new Float32Array(36)
  corners.forEach((_, i) => new THREE.Color(i < 6 ? '#f4f2ea' : '#d9d6ca').toArray(colours, i * 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  return geometry
}

export const carriedMaterial = () => new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })

const offset = new THREE.Vector3()

/**
 * Shows one small thing in the player's hand: in front of the lens through your own eyes,
 * and beside the body, a little larger than life so it reads, from any other view.
 */
export function createHand(stage: Stage, material: THREE.Material) {
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material)
  mesh.visible = false
  mesh.frustumCulled = false
  mesh.castShadow = false
  stage.scene.add(mesh)
  const shapes = new Map<Carried, THREE.BufferGeometry>()
  let held: Carried | null = null
  let rest: THREE.Vector3 | null = null
  return {
    mesh,
    get held() {
      return held
    },
    hold(kind: Carried | null) {
      held = kind
      rest = null
      if (!kind) return
      let shape = shapes.get(kind)
      if (!shape) shapes.set(kind, shape = CARRIED[kind]())
      mesh.geometry = shape
      this.bite(0)
    },
    /** Shows what is left after so many bites. `opened` brings out whatever the dish was hiding. */
    bite(taken: number, opened = false) {
      const { steps, hidden = 0 } = mesh.geometry.userData as { steps?: number[]; hidden?: number }
      if (!steps) return
      const from = opened ? 0 : hidden
      mesh.geometry.setDrawRange(from, steps[Math.min(taken, steps.length - 1)] - from)
    },
    /** Puts it down somewhere, such as a table top, or picks it up again with null. */
    put(at: THREE.Vector3 | null) {
      rest = at
    },
    /** Call every frame. `across` moves it to the other hand, so two things can be held at once. */
    update(across = 1) {
      const { player, camera } = stage
      mesh.visible = held !== null && ((player.enabled && !player.riding) || rest !== null)
      if (!mesh.visible) return
      if (rest) {
        mesh.position.copy(rest)
        mesh.rotation.set(0, 0, 0)
        mesh.scale.setScalar(1)
        return
      }
      if (player.view === 'first') {
        mesh.quaternion.copy(camera.quaternion)
        mesh.position.copy(camera.position).add(offset.set(0.2 * across, -0.24, -0.46).applyQuaternion(camera.quaternion))
        mesh.scale.setScalar(1)
        return
      }
      const [sin, cos] = [Math.sin(player.yaw), Math.cos(player.yaw)]
      const [right, ahead] = [0.3 * across, 0.26]
      mesh.position.set(
        player.position.x + cos * right - sin * ahead,
        player.position.y + player.lift + (player.seated ? 0.72 : 1.02),
        player.position.z - sin * right - cos * ahead)
      mesh.rotation.set(0, player.yaw, 0)
      mesh.scale.setScalar(1.7)
    },
    dispose() {
      for (const shape of shapes.values()) shape.dispose()
      mesh.geometry = new THREE.BufferGeometry()
    },
  }
}
export type Hand = ReturnType<typeof createHand>
