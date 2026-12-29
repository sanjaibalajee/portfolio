import * as THREE from 'three'
import { dateOf, type Festival } from './festival-calendar'
import { awayFrom, chance, createBin, painted, type Kit, type Show } from './festival-kit'
import { drawFloor } from './festival-kolam'
import type { KeepsakeId } from './games-keepsakes'
import { hand } from './games-keepsakes-tasks'
import { lightPools, matter, Mould, TAU, type Vec } from './landmark-kit'
import { AVENUE, AVENUE_TURN, TERRACE } from './landmark-terrace'
import { TOWER } from './places'

/** A place on the paving at the avenue's mouth: `out` metres from the tower, `side` metres to the right as you walk in. */
const at = (out: number, side: number): [number, number] => {
  const turn = AVENUE_TURN - side / out
  return [TOWER[0] + Math.cos(turn) * out, TOWER[1] + Math.sin(turn) * out]
}
const FLOOR = at(34.7, 0)
const POLES = { out: 40.9, side: 6.6, tall: 4.6 }
const STRAW = '#b9924f'
const BRASS = '#c79a3c'
const CLAY = '#a8552f'

/** `stands` gathers what a walker should not pass through: x, z and how wide. */
type Work = { m: Mould; light: boolean; heightAt: (x: number, z: number) => number; stands: [number, number, number][] }

const flame = (m: Mould, x: number, y: number, z: number, size = 1) =>
  m.add(new THREE.OctahedronGeometry(0.024 * size, 0), '#ff7a14', 'glow', new THREE.Matrix4().compose(new THREE.Vector3(x, y + 0.035 * size, z), new THREE.Quaternion(), new THREE.Vector3(1, 1.9, 1)))
const diya = (m: Mould, x: number, y: number, z: number, light: boolean) => {
  m.lathe(light ? [[0.045, 0], [0.085, 0.045], [0.001, 0.04]] : [[0.035, 0], [0.075, 0.02], [0.088, 0.048], [0.07, 0.044], [0.001, 0.036]], x, y, z, CLAY, 'plain', light ? 5 : 9)
  flame(m, x + 0.05, y + 0.045, z, 1.25)
}
/** A tall brass lamp with five wicks. */
const lamp = (m: Mould, x: number, z: number, light: boolean, tall = 1.15) => {
  m.lathe([[0.2, 0], [0.19, 0.04], [0.07, 0.1], [0.035, 0.2], [0.05, 0.32], [0.03, 0.42], [0.045, tall * 0.55], [0.028, tall * 0.7], [0.035, tall * 0.84], [0.15, tall * 0.88], [0.17, tall * 0.93], [0.001, tall * 0.9]], x, 0, z, BRASS, 'plain', light ? 9 : 18)
  m.lathe([[0.03, tall * 0.9], [0.045, tall], [0.02, tall + 0.05], [0.001, tall + 0.16]], x, 0, z, BRASS, 'plain', light ? 6 : 10)
  for (let i = 0; i < 5; i++) flame(m, x + Math.cos((i / 5) * TAU) * 0.15, tall * 0.92, z + Math.sin((i / 5) * TAU) * 0.15, 1.1)
}

/** Two bamboo poles over the way in, and a line between them. Gives the points along the line to hang things from. */
function arch({ m, light }: Work, hang: number) {
  const ends = [-POLES.side, POLES.side].map(side => at(POLES.out, side))
  for (const [x, z] of ends) {
    m.tube([x, 0, z], [x, POLES.tall, z], 0.055, STRAW, 'plain', light ? 5 : 8, 0.7)
    m.lathe([[0.26, 0], [0.3, 0.3], [0.27, 0.3], [0.25, 0.24], [0.001, 0.24]], x, 0, z, CLAY, 'plain', light ? 8 : 14)
  }
  const [[ax, az], [bx, bz]] = ends
  const on = (t: number): Vec => [ax + (bx - ax) * t, POLES.tall - 0.15 - Math.sin(t * Math.PI) * 0.55, az + (bz - az) * t]
  const links = light ? 6 : 14
  for (let i = 0; i < links; i++) m.bar(on(i / links), on((i + 1) / links), 0.018, '#6b5a3c')
  return Array.from({ length: hang }, (_, i) => on((i + 0.5) / hang))
}

/** Along the line of the arch, and square to it. */
const LINE: Vec = [AVENUE[1], 0, -AVENUE[0]]
const FACING = Math.atan2(AVENUE[0], AVENUE[1])

/** A five-pointed paper star with some depth to it. */
function star(m: Mould, [x, y, z]: Vec, r: number, colour: string, look: 'glow' | 'plain' = 'glow') {
  const points: number[] = []
  const corner = (i: number): Vec => {
    const [turn, far] = [(i / 10) * TAU + Math.PI / 2, i % 2 ? r * 0.42 : r]
    return [Math.cos(turn) * far, Math.sin(turn) * far, 0]
  }
  for (let i = 0; i < 10; i++) for (const depth of [r * 0.22, -r * 0.22]) {
    const [a, b] = depth > 0 ? [corner(i), corner(i + 1)] : [corner(i + 1), corner(i)]
    points.push(...a, ...b, 0, 0, depth)
  }
  const shape = new THREE.BufferGeometry()
  shape.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  shape.computeVertexNormals()
  m.add(shape, colour, look, new THREE.Matrix4().makeRotationY(FACING).setPosition(x, y, z))
}
/** Mango leaves on a string, each hanging straight down. */
function leaves(m: Mould, spots: Vec[], light: boolean) {
  for (const [x, y, z] of spots) for (const [side, drop] of [[-0.09, 0.3], [0.05, 0.36], [0.17, 0.28]].slice(0, light ? 2 : 3)) {
    const [lx, lz] = [x + LINE[0] * side, z + LINE[2] * side]
    const [wx, wz] = [LINE[0] * 0.04, LINE[2] * 0.04]
    for (const way of [1, -1]) m.sheet([lx, y, lz], [lx - wx, y - drop * 0.45, lz - wz], [lx, y - drop, lz], [lx + wx, y - drop * 0.45, lz + wz], [AVENUE[0] * way, 0, AVENUE[1] * way], '#3f7a2c', 'plain')
  }
}
/** A string of marigolds between two points. */
function garland(m: Mould, a: Vec, b: Vec, sag: number, light: boolean, colours = ['#ee8a12', '#f6b81e']) {
  const count = Math.max(4, Math.round((Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) + sag) / (light ? 0.24 : 0.13)))
  for (let i = 0; i <= count; i++) {
    const t = i / count
    m.ball(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * sag, a[2] + (b[2] - a[2]) * t, light ? 0.085 : 0.06, colours[i % colours.length], 'plain', 0.85, 0)
  }
}

const BUILD: Record<Festival['id'], (work: Work) => void> = {
  pongal(work) {
    const { m, light } = work
    leaves(m, arch(work, light ? 18 : 34), light)
    // Sugar cane tied to both poles, with its leaves on.
    for (const side of [-POLES.side, POLES.side]) for (let i = 0; i < 4; i++) {
      const [x, z] = at(POLES.out - 0.2 + (i % 2) * 0.35, side + (i - 1.5) * 0.12)
      const [tx, tz] = [x + (chance(i + side) - 0.5) * 0.5, z + (chance(i * 2 + side) - 0.5) * 0.5]
      const joints = light ? 1 : 6
      for (let k = 0; k < joints; k++) {
        const [s, e] = [k / joints, (k + 1) / joints]
        m.tube([x + (tx - x) * s, 3.3 * s, z + (tz - z) * s], [x + (tx - x) * e, 3.3 * e, z + (tz - z) * e], 0.03, k % 2 ? '#6d3a4a' : '#7d4a3f', 'plain', 5)
      }
      for (let k = 0; k < 5; k++) {
        const turn = k * 1.26 + i
        const out: Vec = [tx + Math.cos(turn) * 0.75, 3.55 + (k % 3) * 0.22, tz + Math.sin(turn) * 0.75]
        const tip: Vec = [tx + Math.cos(turn) * 1.25, 3.05 + (k % 3) * 0.2, tz + Math.sin(turn) * 1.25]
        const [wx, wz] = [-Math.sin(turn) * 0.035, Math.cos(turn) * 0.035]
        for (const way of [1, -1]) {
          m.sheet([tx, 3.25, tz], [out[0] - wx, out[1], out[2] - wz], tip, [out[0] + wx, out[1], out[2] + wz], [0, way, 0], '#5d8f35', 'plain')
        }
      }
    }
    // Three pots on brick hearths, one of them just boiling over.
    for (const [i, side] of [-5.6, -4.1, 5].entries()) {
      const [x, z] = at(35.6 + (i % 2) * 0.5, side)
      for (let k = 0; k < 3; k++) m.box(x + Math.cos(k * 2.1) * 0.24, 0, z + Math.sin(k * 2.1) * 0.24, 0.2, 0.2, 0.14, '#9a4a34', 'plain', k * 2.1)
      for (let k = 0; k < 4; k++) m.bar([x + Math.cos(k * 1.6) * 0.55, 0.05, z + Math.sin(k * 1.6) * 0.55], [x, 0.09, z], 0.05, '#5b4330')
      for (let k = 0; k < 3; k++) flame(m, x + Math.cos(k * 2.1 + 1) * 0.1, 0.1, z + Math.sin(k * 2.1 + 1) * 0.1, 3)
      m.lathe([[0.1, 0.2], [0.25, 0.3], [0.29, 0.44], [0.22, 0.58], [0.17, 0.63], [0.22, 0.7], [0.2, 0.7], [0.001, 0.66]], x, 0, z, i === 1 ? '#b9662f' : CLAY, 'plain', light ? 10 : 20)
      m.lathe([[0.292, 0.42], [0.295, 0.45], [0.285, 0.47]], x, 0, z, '#f4efe2', 'plain', light ? 10 : 20)
      m.ball(x, 0.7, z, 0.2, '#f7f3e6', 'plain', 0.55)
      if (i === 1) for (const turn of [0.4, 2.2, 3.9]) m.ball(x + Math.cos(turn) * 0.23, 0.6, z + Math.sin(turn) * 0.23, 0.075, '#f7f3e6', 'plain', 1.5)
      for (const turn of [0.9, 3.6]) m.bar([x + Math.cos(turn) * 0.22, 0.6, z + Math.sin(turn) * 0.22], [x + Math.cos(turn) * 0.42, 0.95, z + Math.sin(turn) * 0.42], 0.035, '#5d8f35')
    }
  },
  holi(work) {
    const { m, light } = work
    const bright = ['#f0368a', '#ffc21a', '#2fb35a', '#7a4bd0', '#ff7a1c', '#22a9d8']
    arch(work, light ? 15 : 27).forEach(([x, y, z], i) => {
      const [wx, wz] = [LINE[0] * 0.16, LINE[2] * 0.16]
      const drop = 0.5 + chance(i) * 0.35
      for (const way of [1, -1]) m.sheet([x - wx, y, z - wz], [x + wx, y, z + wz], [x + wx * 0.7, y - drop, z + wz * 0.7], [x - wx * 0.7, y - drop, z - wz * 0.7], [AVENUE[0] * way, 0, AVENUE[1] * way], bright[i % 6], 'sheet')
    })
    for (let i = 0; i < 6; i++) {
      const [x, z] = at(35.4 + (i % 2) * 1.1, (i < 3 ? -1 : 1) * (4 + (i % 3) * 0.95))
      m.lathe([[0.001, 0.03], [0.28, 0.02], [0.32, 0.07]], x, 0, z, BRASS, 'plain', light ? 10 : 18)
      m.lathe([[0.28, 0.05], [0.16, 0.2], [0.001, 0.29]], x, 0, z, bright[i], 'plain', light ? 9 : 16)
    }
  },
  onam(work) {
    const { m, light } = work
    const spots = arch(work, light ? 7 : 11)
    leaves(m, spots, light)
    for (const [x, y, z] of spots) garland(m, [x, y, z], [x, y - 1.05, z], 0, light, ['#f4f0e2', '#f4f0e2', '#ee8a12'])
    for (const side of [-3.6, 3.6]) lamp(m, ...at(34.7, side), light)
    // Baskets of what is left over, for tomorrow's ring.
    for (const [i, side] of [-5, 4.9].entries()) {
      const [x, z] = at(35.6, side)
      m.lathe([[0.2, 0], [0.32, 0.24], [0.3, 0.24], [0.001, 0.18]], x, 0, z, STRAW, 'plain', light ? 9 : 16)
      for (let k = 0; k < (light ? 7 : 16); k++) m.ball(x + (chance(k) - 0.5) * 0.4, 0.24 + chance(k * 2) * 0.09, z + (chance(k * 3) - 0.5) * 0.4, 0.075, [['#ee8a12', '#f6b81e'], ['#c93674', '#f4f0e2']][i][k % 2], 'plain', 0.8, 0)
    }
  },
  ganesh(work) {
    const { m, light } = work
    const spots = arch(work, light ? 9 : 15)
    leaves(m, spots, light)
    for (let i = 0; i + 1 < spots.length; i++) garland(m, spots[i], spots[i + 1], 0.28, light)
    // A small canopy with flowers, fruit and lamps under it. Nothing is made of him here: that is for people who know how.
    const [x, z] = at(36.4, -6)
    work.stands.push([x, z, 1.3])
    const [c, s] = [Math.cos(FACING), Math.sin(FACING)]
    const put = (dx: number, dz: number): [number, number] => [x + dx * c + dz * s, z - dx * s + dz * c]
    m.box(x, 0, z, 2, 0.34, 1.5, '#8a3a2a', 'plain', FACING)
    m.box(x, 0.34, z, 1.9, 0.05, 1.4, '#d9a62e', 'plain', FACING)
    const posts = [[-0.9, -0.65], [0.9, -0.65], [0.9, 0.65], [-0.9, 0.65]].map(([dx, dz]) => put(dx, dz))
    for (const [px, pz] of posts) {
      m.tube([px, 0.34, pz], [px, 2.35, pz], 0.04, '#d9a62e', 'plain', light ? 5 : 8)
      garland(m, [px, 2.3, pz], [px, 1, pz], 0, light)
    }
    posts.forEach(([px, pz], i) => {
      const [qx, qz] = posts[(i + 1) % 4]
      garland(m, [px, 2.3, pz], [qx, 2.3, qz], 0.3, light)
      const [ax, az, bx, bz] = [px, pz, qx, qz].map((v, k) => v + (v - (k % 2 ? z : x)) * 0.12)
      for (const [way, colour] of [[1, i % 2 ? '#c23a30' : '#d9502f'], [-1, '#8f2c22']] as const) m.sheet([ax, 2.35, az], [bx, 2.35, bz], [x, 2.95, z], [x, 2.95, z], [(ax + bx) / 2 - x, way, (az + bz) / 2 - z], colour, 'sheet')
    })
    lamp(m, ...put(-1.35, 0.4), light, 0.9)
    lamp(m, ...put(1.35, 0.4), light, 0.9)
    const [px, pz] = put(0, 0.25)
    m.lathe([[0.001, 0.41], [0.3, 0.4], [0.34, 0.45]], px, 0, pz, BRASS, 'plain', light ? 10 : 20)
    for (let i = 0; i < 9; i++) m.lathe([[0.055, 0], [0.05, 0.05], [0.001, 0.12]], px + (i % 3 - 1) * 0.14, 0.42, pz + (Math.floor(i / 3) - 1) * 0.13, '#f1e8d2', 'plain', light ? 6 : 10)
    for (const [i, dx] of [-0.55, 0.55].entries()) {
      const [bx, bz] = put(dx, 0.2)
      for (let k = 0; k < 6; k++) m.ball(bx + (chance(k + i) - 0.5) * 0.3, 0.45 + chance(k) * 0.1, bz + (chance(k * 2) - 0.5) * 0.3, 0.08, k % 2 ? '#c93a3a' : '#f6b81e', 'plain', 0.8, light ? 0 : 1)
    }
  },
  diwali(work) {
    const { m, light, heightAt } = work
    arch(work, 7).forEach(([x, y, z], i) => {
      // Paper lanterns: a six-sided box with a frill.
      const colour = ['#e8541a', '#ef9a1c', '#e0304a'][i % 3]
      m.lathe([[0.001, y - 0.72], [0.15, y - 0.68], [0.25, y - 0.45], [0.15, y - 0.2], [0.001, y - 0.16]], x, 0, z, colour, 'glow', 6)
      m.bar([x, y - 0.16, z], [x, y, z], 0.012, '#6b5a3c')
      for (let k = 0; k < 4; k++) m.bar([x + Math.cos(k * 1.57) * 0.1, y - 0.7, z + Math.sin(k * 1.57) * 0.1], [x + Math.cos(k * 1.57) * 0.1, y - 1, z + Math.sin(k * 1.57) * 0.1], 0.02, colour)
    })
    // Rows of clay lamps up the first flight, leaving the middle clear for feet.
    const flight = TERRACE.flights[2]
    for (const step of light ? [0, 4] : [0, 2, 4]) {
      const r = flight + step * TERRACE.tread + 0.28
      const apart = light ? 1.25 : 0.72
      for (let side = 2.1; side < 11; side += apart) for (const way of [-1, 1]) {
        const [x, z] = at(r, side * way)
        diya(m, x, heightAt(x, z), z, light)
      }
    }
    for (let i = 0; i < (light ? 14 : 28); i++) {
      const turn = (i / (light ? 14 : 28)) * TAU
      diya(m, FLOOR[0] + Math.cos(turn) * 2.95, 0.03, FLOOR[1] + Math.sin(turn) * 2.95, light)
    }
  },
  christmas(work) {
    arch(work, 7).forEach(([x, y, z], i) => {
      work.m.bar([x, y - 0.1 - (i % 2) * 0.3, z], [x, y, z], 0.012, '#6b5a3c')
      star(work.m, [x, y - 0.52 - (i % 2) * 0.3, z], 0.46, ['#dc2f1c', '#f0a52e', '#efe0bd', '#dc2f1c'][i % 4])
    })
    tree(work, ...at(36, -6.2))
    sweets(work, ...at(35.8, 5.2))
  },
  newyear(work) {
    const { m, light } = work
    arch(work, 9).forEach((spot, i) => {
      const [x, y, z] = spot
      if (i % 2) return star(m, [x, y - 0.5, z], 0.42, ['#f0a52e', '#2fa394'][(i >> 1) % 2])
      const [wx, wz] = [LINE[0] * 0.22, LINE[2] * 0.22]
      for (const way of [1, -1]) m.sheet([x - wx, y, z - wz], [x + wx, y, z + wz], [x, y - 0.55, z], [x, y - 0.55, z], [AVENUE[0] * way, 0, AVENUE[1] * way], ['#c23a56', '#2f5fa8', '#e2b230', '#1f8a86', '#7a3f9a'][i >> 1], 'sheet')
    })
    tree(work, ...at(36, -6.2))
    // A table with a cake that says nothing, so nobody can argue about the spelling.
    const [x, z] = at(35.8, 5.2)
    work.stands.push([x, z, 0.9])
    m.box(x, 0, z, 1.5, 0.74, 0.8, '#e9e6dd', 'sheet', FACING)
    m.lathe([[0.001, 0.75], [0.34, 0.75], [0.34, 0.95], [0.001, 0.95]], x, 0, z, '#5a3524', 'plain', light ? 12 : 24)
    m.lathe([[0.345, 0.9], [0.35, 0.95], [0.001, 0.97]], x, 0, z, '#f4efe2', 'plain', light ? 12 : 24)
    for (let i = 0; i < 6; i++) {
      const [cx, cz] = [x + Math.cos((i / 6) * TAU) * 0.22, z + Math.sin((i / 6) * TAU) * 0.22]
      m.bar([cx, 0.96, cz], [cx, 1.07, cz], 0.018, ['#c23a56', '#2f5fa8'][i % 2])
      flame(m, cx, 1.07, cz, 0.8)
    }
  },
}

/** A small potted tree with more star than tree. */
function tree({ m, light, stands }: Work, x: number, z: number) {
  stands.push([x, z, 0.9])
  m.lathe([[0.26, 0], [0.34, 0.42], [0.3, 0.42], [0.001, 0.36]], x, 0, z, '#b3402c', 'plain', light ? 9 : 16)
  m.tube([x, 0.3, z], [x, 0.8, z], 0.06, '#6b4a30', 'plain', 5)
  const tiers = [[0.86, 0.62, 1.5], [0.7, 1.15, 2], [0.5, 1.65, 2.45]]
  for (const [r, low, high] of tiers) m.lathe([[0.02, low + 0.1], [r, low], [r * 0.5, (low + high) / 2 + 0.05], [0.02, high]], x, 0, z, '#2f6a35', light ? 'plain' : 'hedge', light ? 8 : 16)
  for (let i = 0; i < (light ? 12 : 26); i++) {
    const [r, low, high] = tiers[i % 3]
    const up = chance(i * 1.7) * 0.7
    const turn = i * 2.4
    m.ball(x + Math.cos(turn) * r * (1 - up) * 1.02, low + (high - low) * up * 0.8 + 0.05, z + Math.sin(turn) * r * (1 - up) * 1.02, 0.045, ['#ff9a26', '#ff3b28', '#3a8cff', '#ffd08a'][i % 4], 'glow', 1, 0)
  }
  star(m, [x, 2.6, z], 0.24, '#f5ab30')
}
/** Plum cake, cut small so that it goes round. */
function sweets({ m, light, stands }: Work, x: number, z: number) {
  stands.push([x, z, 0.85])
  m.box(x, 0, z, 1.4, 0.74, 0.75, '#b3302a', 'sheet', FACING)
  for (let i = 0; i < 8; i++) m.box(x + (i % 4 - 1.5) * 0.17, 0.75, z + (i > 3 ? 0.12 : -0.12), 0.12, 0.08, 0.14, i % 3 ? '#4a2a1c' : '#5a3524', 'plain', light ? 0 : (chance(i) - 0.5) * 0.4)
}

const KEEP: Partial<Record<Festival['id'], [KeepsakeId, string]>> = {
  pongal: ['pot', 'the smallest pot is yours. it has not boiled over yet.'],
  ganesh: ['marigold', 'somebody hands you a marigold.'],
  onam: ['petals', 'a few petals were left over. they are in your pocket now.'],
  christmas: ['star', 'one of the paper stars came down. you may as well have it.'],
}

/** The paving at the avenue's mouth, dressed for one festival. Three or four draws, all still. */
export function createDecor({ stage }: Kit, festival: Festival, day: number): Show {
  const bin = createBin(stage)
  const light = stage.tier === 'low'
  const m = new Mould()
  const stands: Work['stands'] = []
  BUILD[festival.id]({ m, light, heightAt: stage.ground.heightAt, stands })
  const solid = bin.add(new THREE.Mesh(m.geometry(), matter()), `decor-${festival.id}`)
  solid.castShadow = solid.receiveShadow = !light
  const wide = 5.4
  const year = dateOf(festival.day).year
  const picture = painted(1024, 1024, brush => drawFloor(brush, 1024, festival.id, day - festival.from, year), light ? 0.5 : 1)
  const floor = bin.add(new THREE.Mesh(new THREE.PlaneGeometry(wide, wide).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ map: picture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 })), 'floor')
  // Read the right way up by somebody arriving.
  floor.rotation.y = FACING
  floor.position.set(FLOOR[0], 0.045, FLOOR[1])
  floor.receiveShadow = !light
  if (festival.id !== 'holi') bin.add(lightPools(stage.scene, 'festival-pools', [[...at(38.5, 4.6), 4], [...at(38.5, -4.6), 4], [...FLOOR, 4.4]].map(([x, z, r]) => [x, z, r]), 0.07), 'pools')
  bin.fix()

  // At deepavali there is always one more lamp to light, and it is yours.
  const own = at(33.2, -4.6)
  let lit: THREE.Mesh | null = null
  let stood = 0
  const lightOne = () => {
    const one = new Mould()
    diya(one, own[0], stage.ground.heightAt(...own), own[1], light)
    lit = bin.add(new THREE.Mesh(one.geometry(), matter()), 'lamp')
    if (!hand(stage, 'lamp', 'lit. there is a spare one for your shelf.')) stage.bus.emit('say', { text: 'lit.' })
  }
  return {
    update(delta) {
      const { player } = stage
      if (!player.enabled) return
      // Put up after the map of what is solid was drawn, so they do their own keeping out.
      for (const [x, z, wide] of stands) {
        const away = awayFrom(stage, x, z)
        if (away >= wide || player.riding) continue
        const out = away > 0.01 ? wide / away : 0
        player.position.x = x + (out ? (player.position.x - x) * out : wide)
        player.position.z = z + (player.position.z - z) * out
      }
      const near = awayFrom(stage, ...FLOOR)
      const keep = KEEP[festival.id]
      if (keep && near < 11) {
        stood += delta
        if (stood > 6) hand(stage, ...keep)
      }
      if (festival.id !== 'diwali' || lit) return
      const away = awayFrom(stage, ...own)
      if (away < 3 && !player.riding) stage.offer({ text: 'light a lamp', distance: away * 0.6, run: lightOne })
    },
    dispose: () => bin.empty(matter()),
  }
}
