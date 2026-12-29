import * as THREE from 'three'
import { SLOT } from './people-looks'
import { ball, join, shell, stack, strap, tag, tube, type Triple } from './people-mesh'

/** Costume parts are numbered from here, one number per costume in AVATAR_PARTS.costume. */
export const SUIT = 120

// Bones, as in people-body: the costume rides on the same skeleton, so it walks, sits and dances with whoever is inside.
const HIPS = 0
const CHEST = 1
const HEAD = 2

type Add = (geometry: THREE.BufferGeometry, bone: number, shade: Triple, slot?: number) => void
const BLACK: Triple = [0.04, 0.04, 0.05]
const WHITE: Triple = [0.95, 0.95, 0.93]

/** The same shape seen from behind, for thin things that must show on both sides. */
function flipped(source: THREE.BufferGeometry) {
  const geometry = source.clone()
  const index = geometry.index
  if (index) for (let i = 0; i < index.count; i += 3) index.setXYZ(i, index.getX(i), index.getZ(i), index.getY(i))
  const normals = geometry.getAttribute('normal')
  for (let i = 0; i < normals.count; i++) normals.setXYZ(i, -normals.getX(i), -normals.getY(i), -normals.getZ(i))
  return geometry
}

/** Two round eyes with pupils, for a mascot's head. */
function eyes(add: Add, bone: number, y: number, z: number, apart: number, size: number) {
  for (const side of [-1, 1]) {
    add(ball([size, size * 1.15, size * 0.6], [side * apart, y, z], 7, 5), bone, WHITE)
    add(ball([size * 0.5, size * 0.6, size * 0.35], [side * apart * 0.96, y - size * 0.1, z + size * 0.45], 6, 4), bone, BLACK)
  }
}

const MAKERS: ((add: Add) => void)[] = [
  () => {},
  // Mongoose mascot: a big furry head with a pointed snout and small round ears, a pale bib and a long thick tail.
  add => {
    const fur: Triple = [0.5, 0.41, 0.3]
    add(ball([0.2, 0.19, 0.2], [0, 1.62, 0], 12, 8), HEAD, fur)
    add(tube([[0, 1.6, 0.12], [0, 1.575, 0.27], [0, 1.56, 0.36]], [0.12, 0.075, 0.035], 8), HEAD, [0.62, 0.53, 0.4])
    add(ball([0.03, 0.026, 0.026], [0, 1.565, 0.375], 6, 4), HEAD, BLACK)
    for (const side of [-1, 1]) add(ball([0.055, 0.055, 0.03], [side * 0.15, 1.78, -0.02], 7, 5), HEAD, [0.4, 0.32, 0.24])
    eyes(add, HEAD, 1.66, 0.165, 0.075, 0.034)
    add(ball([0.13, 0.2, 0.05], [0, 1.2, 0.085], 8, 6), CHEST, [0.82, 0.76, 0.62])
    add(tube([[0, 0.9, -0.1], [0, 0.72, -0.34], [0, 0.42, -0.6], [0, 0.3, -0.95]], [0.075, 0.085, 0.07, 0.02], 7), HIPS, fur)
  },
  // Dosa: a long paper roast worn across the middle, crisp at the ends, with chutney and sambar on a leaf for a collar.
  add => {
    const roast: Triple = [0.88, 0.62, 0.24]
    const crisp: Triple = [0.6, 0.35, 0.12]
    add(tube([[-0.5, 0.98, 0.02], [-0.3, 1, 0.02], [0.3, 1, 0.02], [0.5, 0.98, 0.02]], [0.25, 0.27, 0.27, 0.25], 12, false), CHEST, roast)
    for (const side of [-1, 1]) {
      add(tube([[side * 0.5, 0.98, 0.02], [side * 0.66, 0.97, 0.02], [side * 0.78, 0.96, 0.02]], [0.25, 0.235, 0.215], 12, false), CHEST, crisp)
      add(new THREE.CylinderGeometry(0.2, 0.2, 0.01, 12).rotateZ(Math.PI / 2).translate(side * 0.775, 0.96, 0.02), CHEST, [0.3, 0.17, 0.07])
    }
    add(strap([[-0.48, 1.2, 0.17], [0, 1.25, 0.2], [0.48, 1.2, 0.17]], [[0, 0.6, 1]], 0.05, 0.012), CHEST, [0.97, 0.78, 0.4])
    for (const [x, y, size] of [[-0.42, 0.95, 0.06], [0.2, 0.9, 0.07], [0.4, 1.04, 0.045], [-0.12, 1.06, 0.04]]) add(ball([size, size * 0.6, 0.012], [x, y, 0.285], 6, 3), CHEST, crisp)
    add(new THREE.CylinderGeometry(0.3, 0.33, 0.03, 12).translate(0, 1.42, 0), CHEST, [0.2, 0.5, 0.2])
    add(ball([0.07, 0.035, 0.07], [0.17, 1.45, 0.14], 7, 4), CHEST, [0.93, 0.92, 0.86])
    add(ball([0.07, 0.035, 0.07], [-0.17, 1.45, 0.14], 7, 4), CHEST, [0.8, 0.36, 0.1])
  },
  // Ghost of internals: a white sheet from the crown to the knees with a wavy hem, two hollow eyes and a red zero.
  add => {
    const sheet = stack([[1.8, 0.1, 0.1], [1.7, 0.16, 0.16], [1.5, 0.21, 0.19], [1.38, 0.28, 0.2], [1.0, 0.31, 0.25], [0.62, 0.33, 0.29], [0.42, 0.36, 0.33]], 16, 0, 0, true)
    const spots = sheet.getAttribute('position')
    for (let i = 0; i < spots.count; i++) if (spots.getY(i) < 0.5 && spots.getY(i) > 0.4) spots.setY(i, 0.42 + 0.06 * Math.sin(Math.atan2(spots.getX(i), spots.getZ(i)) * 7))
    sheet.computeVertexNormals()
    add(sheet, CHEST, [0.93, 0.93, 0.9])
    for (const side of [-1, 1]) add(ball([0.035, 0.05, 0.012], [side * 0.065, 1.63, 0.178], 7, 4), CHEST, BLACK)
    add(ball([0.03, 0.045, 0.012], [0, 1.52, 0.192], 7, 4), CHEST, BLACK)
    add(new THREE.TorusGeometry(0.06, 0.014, 4, 12).scale(0.8, 1.2, 1).translate(0, 1.08, 0.25), CHEST, [0.8, 0.1, 0.1])
    add(new THREE.BoxGeometry(0.2, 0.016, 0.01).translate(0, 0.96, 0.262), CHEST, [0.8, 0.1, 0.1])
  },
  // Robot: a box for a body with dials on it, a box for a head with square eyes and an aerial.
  add => {
    const steel: Triple = [0.56, 0.6, 0.64]
    add(new THREE.BoxGeometry(0.44, 0.5, 0.32).translate(0, 1.17, 0), CHEST, steel)
    add(new THREE.BoxGeometry(0.34, 0.3, 0.32).translate(0, 1.62, 0.01), HEAD, [0.66, 0.7, 0.74])
    for (const side of [-1, 1]) {
      add(new THREE.BoxGeometry(0.075, 0.06, 0.01).translate(side * 0.075, 1.65, 0.172), HEAD, [0.4, 1.6, 1.8])
      add(new THREE.BoxGeometry(0.04, 0.1, 0.06).translate(side * 0.19, 1.62, 0), HEAD, [0.8, 0.2, 0.16])
      add(new THREE.BoxGeometry(0.13, 0.1, 0.2).translate(side * 0.25, 1.38, 0), CHEST, [0.42, 0.45, 0.5])
    }
    add(new THREE.BoxGeometry(0.16, 0.014, 0.01).translate(0, 1.545, 0.172), HEAD, BLACK)
    add(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 4).translate(0, 1.85, 0), HEAD, BLACK)
    add(ball([0.03, 0.03, 0.03], [0, 1.94, 0], 6, 4), HEAD, [1.8, 0.3, 0.2])
    add(new THREE.BoxGeometry(0.3, 0.16, 0.01).translate(0, 1.26, 0.162), CHEST, [0.16, 0.18, 0.2])
    for (const [x, hue] of [[-0.09, [1.5, 0.3, 0.2]], [0, [1.4, 1.2, 0.2]], [0.09, [0.3, 1.5, 0.4]]] as [number, Triple][]) add(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 8).rotateX(Math.PI / 2).translate(x, 1.06, 0.166), CHEST, hue)
  },
  // Peacock: a great fan of tail feathers with eyes on them, a blue hood with a beak, and a crest.
  add => {
    const fan = new THREE.CircleGeometry(0.95, 16, Math.PI * 0.08, Math.PI * 0.84).rotateX(-0.22).translate(0, 1.0, -0.22)
    add(fan, CHEST, [0.1, 0.5, 0.3])
    add(flipped(fan), CHEST, [0.08, 0.36, 0.24])
    for (let ring = 0; ring < 2; ring++) for (let k = 0; k < (ring ? 8 : 5); k++) {
      const angle = Math.PI * (0.14 + (0.72 * (k + 0.5)) / (ring ? 8 : 5))
      const reach = ring ? 0.8 : 0.5
      const [x, y] = [Math.cos(angle) * reach, 1.0 + Math.sin(angle) * reach]
      add(ball([0.06, 0.075, 0.008], [x, y, -0.2 - (y - 1) * 0.22], 6, 3), CHEST, [0.85, 0.66, 0.12])
      add(ball([0.035, 0.045, 0.01], [x, y, -0.195 - (y - 1) * 0.22], 6, 3), CHEST, [0.1, 0.2, 0.75])
    }
    add(shell([0.112, 0.14, 0.13], [0, 1.59, -0.003], a => 0.95 + 1.7 * Math.min(1, Math.max(0, (Math.abs(a) - 0.72) / 0.26)), 14, 5), HEAD, [0.1, 0.25, 0.75])
    add(new THREE.ConeGeometry(0.035, 0.11, 5).rotateX(Math.PI / 2).translate(0, 1.685, 0.13), HEAD, [0.9, 0.7, 0.2])
    for (const lean of [-0.3, 0, 0.3]) {
      add(tube([[0, 1.72, -0.02], [lean * 0.25, 1.86, -0.04]], [0.005, 0.005], 3, false), HEAD, [0.1, 0.25, 0.75])
      add(ball([0.022, 0.022, 0.012], [lean * 0.25, 1.875, -0.04], 5, 3), HEAD, [0.1, 0.6, 0.7])
    }
  },
  // Chai glass: a ribbed tumbler from the hips to the shoulders, brown with tea to near the brim and froth on top.
  add => {
    add(stack([[0.74, 0.2, 0.2], [0.78, 0.22, 0.22], [1.26, 0.3, 0.3], [1.27, 0.31, 0.31]], 14), CHEST, [0.55, 0.3, 0.13])
    add(stack([[1.27, 0.312, 0.312], [1.4, 0.335, 0.335], [1.41, 0.31, 0.31]], 14), CHEST, [0.82, 0.86, 0.86])
    add(stack([[1.3, 0.3, 0.3], [1.37, 0.31, 0.31], [1.385, 0.2, 0.2]], 12), CHEST, [0.9, 0.82, 0.68])
    for (let k = 0; k < 10; k++) {
      const angle = (k / 10) * Math.PI * 2
      add(tube([[Math.cos(angle) * 0.225, 0.8, Math.sin(angle) * 0.225], [Math.cos(angle) * 0.305, 1.25, Math.sin(angle) * 0.305]], [0.014, 0.014], 3, false), CHEST, [0.68, 0.42, 0.22])
    }
  },
  // Astronaut: a round white helmet open at the face, a pack on the back and a panel of switches on the chest.
  add => {
    add(shell([0.2, 0.21, 0.2], [0, 1.6, 0], a => 0.5 + 2.2 * Math.min(1, Math.max(0, (Math.abs(a) - 0.62) / 0.3)), 18, 7), HEAD, [0.92, 0.92, 0.9])
    add(new THREE.TorusGeometry(0.135, 0.022, 5, 16).scale(1, 1.12, 1).translate(0, 1.6, 0.135), HEAD, [0.75, 0.6, 0.2])
    add(stack([[1.4, 0.13, 0.12], [1.46, 0.17, 0.16], [1.5, 0.15, 0.14]], 12), CHEST, [0.6, 0.62, 0.66])
    add(new THREE.BoxGeometry(0.34, 0.46, 0.16).translate(0, 1.2, -0.2), CHEST, [0.86, 0.86, 0.84])
    add(new THREE.BoxGeometry(0.2, 0.13, 0.02).translate(0, 1.25, 0.11), CHEST, [0.5, 0.52, 0.56])
    for (const [x, hue] of [[-0.06, [1.5, 0.3, 0.2]], [0, [0.3, 0.6, 1.6]], [0.06, [0.3, 1.4, 0.4]]] as [number, Triple][]) add(new THREE.BoxGeometry(0.036, 0.036, 0.012).translate(x, 1.25, 0.124), CHEST, hue)
    add(new THREE.BoxGeometry(0.09, 0.055, 0.008).translate(0.11, 1.36, 0.105), CHEST, [0.9, 0.5, 0.15])
  },
  // Traffic cone: orange from the shins to the shoulders with two white bands, a square foot, and a small one for a hat.
  add => {
    const orange: Triple = [0.95, 0.36, 0.06]
    add(stack([[0.3, 0.4, 0.4], [1.42, 0.2, 0.2], [1.43, 0.14, 0.14]], 14), CHEST, orange)
    for (const y of [0.72, 1.05]) {
      const wide = 0.4 - ((y - 0.3) / 1.12) * 0.2
      add(stack([[y, wide + 0.004, wide + 0.004], [y + 0.13, wide - 0.019, wide - 0.019]], 14), CHEST, [0.93, 0.93, 0.9])
    }
    add(new THREE.BoxGeometry(0.95, 0.045, 0.95).translate(0, 0.3, 0), CHEST, [0.85, 0.3, 0.05])
    add(new THREE.ConeGeometry(0.11, 0.3, 10).translate(0, 1.85, -0.01), HEAD, orange)
    add(new THREE.CylinderGeometry(0.072, 0.09, 0.06, 10).translate(0, 1.83, -0.01), HEAD, [0.93, 0.93, 0.9])
    add(new THREE.BoxGeometry(0.28, 0.02, 0.28).translate(0, 1.705, -0.01), HEAD, orange)
  },
  // Superhero: a cape, a badge on the chest, a belt, and trunks worn on the outside, as tradition demands.
  add => {
    const cape = strap([[0, 1.43, -0.085], [0, 1.2, -0.17], [0, 0.85, -0.26], [0, 0.45, -0.3]], [[0, 0.3, -1], [0, 0.1, -1], [0, 0, -1], [0, 0, -1]], 0.2, 0.01, 4)
    const spots = cape.getAttribute('position')
    for (let i = 0; i < spots.count; i++) spots.setX(i, spots.getX(i) * (1 + Math.max(0, 1.43 - spots.getY(i)) * 0.9))
    cape.computeVertexNormals()
    add(cape, CHEST, [1, 1, 1], SLOT.accent)
    add(tube([[-0.13, 1.42, -0.05], [-0.09, 1.44, 0.07], [0.09, 1.44, 0.07], [0.13, 1.42, -0.05]], [0.018, 0.02, 0.02, 0.018], 4), CHEST, [1, 1, 1], SLOT.accent)
    add(new THREE.CylinderGeometry(0.075, 0.075, 0.012, 4).rotateX(Math.PI / 2).scale(1, 1.2, 1).translate(0, 1.26, 0.104), CHEST, [0.95, 0.8, 0.15])
    add(ball([0.03, 0.045, 0.006], [0, 1.26, 0.112], 5, 3), CHEST, [0.8, 0.15, 0.1])
    add(stack([[0.8, 0.09, 0.08], [0.86, 0.168, 0.113], [0.97, 0.166, 0.111]], 12), HIPS, [1, 1, 1], SLOT.accent)
    add(stack([[0.955, 0.168, 0.113], [0.99, 0.166, 0.112]], 12), HIPS, [0.95, 0.8, 0.15])
  },
  // Samosa: a fat golden pyramid with a crimped seam, worn point up.
  add => {
    const crust: Triple = [0.82, 0.55, 0.2]
    const shape = new THREE.ConeGeometry(0.62, 1.15, 3, 3).rotateY(Math.PI / 6)
    const spots = shape.getAttribute('position')
    for (let i = 0; i < spots.count; i++) {
      const y = spots.getY(i)
      const fat = 1 + 0.35 * Math.sin(((y + 0.575) / 1.15) * Math.PI)
      spots.setXYZ(i, spots.getX(i) * fat, y + 0.93, spots.getZ(i) * fat * 0.72)
    }
    shape.computeVertexNormals()
    add(shape, CHEST, crust)
    add(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 5).rotateZ(Math.PI / 2).translate(0, 0.37, 0.28), CHEST, [0.6, 0.36, 0.1])
    for (let k = 0; k < 9; k++) add(ball([0.035, 0.03, 0.03], [-0.48 + k * 0.12, 0.39, 0.3], 5, 3), CHEST, [0.68, 0.42, 0.14])
    for (const [x, y] of [[-0.12, 0.9], [0.16, 1.1], [0.04, 0.7], [-0.2, 0.62]]) add(ball([0.04, 0.035, 0.01], [x, y, 0.3 - (y - 0.4) * 0.26], 5, 3), CHEST, [0.62, 0.36, 0.12])
    add(ball([0.05, 0.03, 0.05], [0.04, 1.78, 0], 6, 3), HEAD, [0.3, 0.6, 0.25])
  },
  // Inflatable dinosaur: a round green body, a neck and a head with teeth nodding above your own, tiny arms and a tail.
  add => {
    const green: Triple = [0.36, 0.6, 0.22]
    const pale: Triple = [0.74, 0.8, 0.5]
    add(ball([0.34, 0.46, 0.38], [0, 1.1, 0.02], 12, 8), CHEST, green)
    add(ball([0.22, 0.34, 0.1], [0, 1.08, 0.31], 8, 6), CHEST, pale)
    add(tube([[0, 1.4, 0.12], [0, 1.72, 0.26], [0, 1.98, 0.3]], [0.2, 0.15, 0.13], 9), CHEST, green)
    add(ball([0.15, 0.14, 0.25], [0, 2.06, 0.44], 10, 7), CHEST, green)
    add(ball([0.12, 0.05, 0.2], [0, 1.96, 0.47], 8, 4), CHEST, [0.3, 0.5, 0.18])
    eyes(add, CHEST, 2.14, 0.5, 0.1, 0.036)
    for (let k = 0; k < 6; k++) add(new THREE.ConeGeometry(0.014, 0.04, 4).rotateX(Math.PI).translate(-0.085 + k * 0.034, 1.99, 0.64 - Math.abs(k - 2.5) * 0.02), CHEST, WHITE)
    for (const side of [-1, 1]) {
      add(tube([[side * 0.2, 1.36, 0.3], [side * 0.22, 1.3, 0.46], [side * 0.2, 1.24, 0.5]], [0.035, 0.03, 0.025], 5), CHEST, green)
      add(ball([0.1, 0.14, 0.1], [side * 0.1, 0.84, 0], 7, 5), HIPS, green)
    }
    add(tube([[0, 1.0, -0.26], [0, 0.86, -0.6], [0, 0.66, -0.92], [0, 0.56, -1.2]], [0.24, 0.17, 0.09, 0.02], 8), HIPS, green)
    for (let k = 0; k < 5; k++) add(new THREE.ConeGeometry(0.035, 0.09, 4).translate(0, 1.5 - k * 0.05 + (k > 1 ? -0.3 * (k - 1) : 0), -0.3 - k * 0.14), k > 2 ? HIPS : CHEST, [0.26, 0.46, 0.16])
  },
]

/** Every whole-body costume in one shape, a costume at a time; the shader shows only the one being worn. */
export function* suits(): Generator<undefined, THREE.BufferGeometry> {
  const parts: THREE.BufferGeometry[] = []
  for (const [id, make] of MAKERS.entries()) {
    make((geometry, bone, shade, slot = SLOT.white) => parts.push(tag(geometry, bone, slot, SUIT + id, shade)))
    yield
  }
  return join(parts)
}
