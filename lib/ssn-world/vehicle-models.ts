import * as THREE from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { arch, BLACK, CLOTH, GLASS, HAIR, HEAD, INDICATOR, Model, PAINT, PLATE, SKIN, STEEL, STRIPE, TAIL, TROUSERS, TYRE, YELLOW_PLATE, type Finish, type Shape, type Spot } from './traffic-model'

export type Kind = 'auto' | 'share' | 'bus' | 'tempo' | 'lorry' | 'car' | 'motorbike' | 'scooter' | 'cycle' | 'buggy' | 'tanker'

/** Overall size in metres. `back` is how far the middle of the vehicle sits behind its origin. */
export const SIZE: Record<Kind, { length: number; width: number; height: number; back: number }> = {
  auto: { length: 2.8, width: 1.4, height: 1.78, back: 0 },
  share: { length: 3.9, width: 1.62, height: 1.92, back: 0 },
  bus: { length: 10.7, width: 2.5, height: 3.1, back: 0 },
  tempo: { length: 5.7, width: 1.96, height: 2.5, back: 0 },
  lorry: { length: 8.4, width: 2.4, height: 2.9, back: 0 },
  car: { length: 3.95, width: 1.72, height: 1.52, back: 0 },
  motorbike: { length: 2.05, width: 0.76, height: 1.7, back: 0 },
  scooter: { length: 1.8, width: 0.7, height: 1.68, back: 0 },
  cycle: { length: 1.8, width: 0.6, height: 1.1, back: -0.12 },
  buggy: { length: 3.6, width: 1.36, height: 1.98, back: 0.5 },
  tanker: { length: 7.6, width: 2.35, height: 2.85, back: 0 },
}

/** An indicator lamp. In a model that faces +z, the left-hand side is +x. */
const turn = (side: 1 | -1): Finish => ({ ...INDICATOR, glow: side > 0 ? 'left' : 'right' })

function auto(m: Model) {
  // The nose is narrow and the back is wide.
  const taper = (p: THREE.Vector3) => { p.x *= 1 - 0.36 * THREE.MathUtils.smoothstep(p.z, 0.45, 1.3) }
  m.shell(PAINT, [[-1.3, 0.34], [-1.36, 0.5], [-1.36, 0.92], [-1.28, 0.98], [-0.12, 0.98], [-0.04, 0.9], [0.02, 0.44], [0.78, 0.42],
    [0.96, 0.62], [0.99, 1.0], [1.06, 1.05], [1.2, 0.98], [1.31, 0.72], [1.28, 0.52], [1.12, 0.47], [0.86, 0.34], [-0.5, 0.32], ...arch(m, -0.86, 0.28, 0.3)], 1.3, 0.05, taper)
  m.box({ colour: '#17181a' }, 0, 0.36, 0.42, 1.0, 0.05, 0.9)
  m.shell({ colour: '#1f2022', gloss: 0.1 }, [[1.04, 1.6], [0.86, 1.71], [0.4, 1.77], [-0.8, 1.77], [-1.2, 1.68], [-1.36, 1.42], [-1.4, 0.94], [-1.35, 0.94],
    [-1.31, 1.4], [-1.17, 1.62], [-0.8, 1.71], [0.4, 1.71], [0.84, 1.65], [1.0, 1.55]], 1.32, 0.02, p => {
    p.y -= Math.max(0, p.y - 1.5) * (p.x / 0.66) ** 4 * 0.35
    taper(p)
  })
  m.pair(side => {
    // The hood folds round the sides at the back.
    m.shell({ colour: '#1f2022' }, [[-0.52, 1.7], [-1.18, 1.62], [-1.34, 1.38], [-1.36, 0.96], [-0.72, 0.96]], 0.03, 0, p => { p.x += side * 0.62 })
    m.box(GLASS, side * 0.64, 1.35, -0.98, 0.012, 0.2, 0.3)
    m.bar(BLACK, [side * 0.44, 1.02, 1.1], [side * 0.46, 1.58, 0.95], 0.022)
    m.bar(BLACK, [side * 0.61, 0.96, -0.08], [side * 0.6, 1.7, -0.08], 0.018)
    m.box({ colour: '#e9c21d', gloss: 0.3 }, side * 0.655, 0.55, -0.4, 0.012, 0.05, 0.55)
    m.box(BLACK, side * 0.655, 0.72, -0.8, 0.012, 0.14, 0.9)
    m.ball(HEAD, side * 0.27, 0.8, 1.26, 0.085, 0.085, 0.05)
    m.ball(turn(side), side * 0.39, 0.66, 1.17, 0.045, 0.045, 0.03, 6)
    m.box(TAIL, side * 0.5, 0.78, -1.38, 0.12, 0.14, 0.03)
    m.bar(BLACK, [side * 0.43, 1.2, 1.05], [side * 0.68, 1.3, 1.08], 0.012)
    m.soft(BLACK, side * 0.71, 1.3, 1.07, 0.1, 0.13, 0.03, 0.02)
    m.wheel(side * 0.56, -0.86, 0.235, 0.12)
  })
  // The windscreen is all frame: leave the glass out and you see the driver.
  m.bar(BLACK, [-0.42, 1.06, 1.09], [0.42, 1.06, 1.09], 0.016)
  m.bar(BLACK, [-0.42, 1.31, 1.03], [0.05, 1.12, 1.08], 0.008)
  m.wheel(0, 1.0, 0.225, 0.1, { steer: true })
  m.soft(PAINT, 0, 0.47, 1.05, 0.2, 0.06, 0.5, 0.03)
  m.box(PLATE, 0, 0.56, 1.33, 0.34, 0.1, 0.02)
  m.box(YELLOW_PLATE, 0, 0.62, -1.38, 0.3, 0.15, 0.02)
  // Louvres over the engine.
  for (let i = 0; i < 4; i++) m.box(BLACK, 0, 0.72 + i * 0.05, -1.375, 0.56, 0.018, 0.02)
  m.soft({ colour: '#2c2a28' }, 0, 0.72, 0.1, 0.5, 0.1, 0.36)
  m.soft({ colour: '#2c2a28' }, 0, 1.0, -0.06, 0.46, 0.34, 0.07)
  m.soft({ colour: '#5c2020' }, 0, 0.72, -0.72, 1.1, 0.14, 0.46)
  m.soft({ colour: '#5c2020' }, 0, 1.05, -1.08, 1.1, 0.5, 0.1)
  m.bar(BLACK, [-0.32, 1.02, 0.66], [0.32, 1.02, 0.66], 0.02)
  m.bar(BLACK, [0, 0.45, 0.85], [0, 1.02, 0.66], 0.03)
  m.sitter([0, 0.78, 0.08], { hands: [[0.3, 1.03, 0.64], [-0.3, 1.03, 0.64]], feet: [[0.16, 0.44, 0.62], [-0.16, 0.44, 0.62]] })
  m.sitter([0.26, 0.8, -0.72], { shirt: { colour: '#b8446a' }, long: true, role: 'extra' })
  m.sitter([-0.27, 0.8, -0.72], { shirt: { colour: '#3d6b86' }, role: 'extra' })
}

/** The share auto: a small van that is always fuller than it looks. */
function share(m: Model) {
  m.driver = [-0.36, 1.42, 0.62]
  m.rows = 0.8
  const tuck = (p: THREE.Vector3) => {
    p.x *= 1 - 0.1 * THREE.MathUtils.smoothstep(p.y, 1, 1.9) - 0.12 * THREE.MathUtils.smoothstep(p.z, 1.3, 1.95)
  }
  m.shell(PAINT, [[-1.93, 0.36], [-1.95, 1.0], [-1.9, 1.78], [-1.78, 1.88], [0.72, 1.88], [0.98, 1.78], [1.42, 1.12], [1.84, 0.98], [1.94, 0.76], [1.93, 0.36],
    ...arch(m, 1.28, 0.33, 0.34), ...arch(m, -1.2, 0.33, 0.34)], 1.6, 0.06, tuck)
  m.pane(GLASS, [1.4, 1.16], [1.0, 1.75], 1.22)
  m.pair(side => {
    for (const [from, to] of [[0.92, 0.32], [0.22, -0.72], [-0.82, -1.72]]) {
      const lean = from > 0.5 ? 0.24 : 0
      m.shell({ ...GLASS, glow: 'cabin' }, [[from + lean, 1.14], [from, 1.68], [to, 1.68], [to, 1.14]], 0.02, 0, p => {
        p.x += side * (0.795 - 0.075 * THREE.MathUtils.smoothstep(p.y, 1, 1.9))
      })
    }
    m.box(BLACK, side * 0.8, 0.9, -0.2, 0.015, 0.05, 2.9)
    m.box({ colour: '#1c1c1c' }, side * 0.805, 0.62, -0.1, 0.012, 0.16, 1.7)
    m.soft(HEAD, side * 0.52, 0.82, 1.9, 0.28, 0.16, 0.08, 0.05)
    m.soft(turn(side), side * 0.68, 0.82, 1.85, 0.1, 0.14, 0.08, 0.04)
    m.box(TAIL, side * 0.68, 0.95, -1.95, 0.11, 0.28, 0.03)
    m.soft(BLACK, side * 0.88, 1.24, 1.12, 0.13, 0.18, 0.05, 0.02)
    m.wheel(side * 0.68, 1.28, 0.27, 0.16, { steer: true })
    m.wheel(side * 0.68, -1.2, 0.27, 0.16)
  })
  m.box(BLACK, 0, 0.62, 1.955, 0.8, 0.09, 0.02)
  m.soft(BLACK, 0, 0.42, 1.95, 1.4, 0.14, 0.12)
  m.box(YELLOW_PLATE, 0, 0.44, 2.02, 0.4, 0.1, 0.01)
  // Open at the back, with a step and a rail to hold.
  m.box({ colour: '#0f1012' }, 0, 1.2, -1.93, 1.14, 0.98, 0.05)
  m.soft({ colour: '#5a2a20' }, 0, 0.92, -1.9, 1.0, 0.1, 0.12)
  m.box(STEEL, 0, 0.36, -2.02, 1.2, 0.05, 0.26)
  m.pair(side => m.bar(STEEL, [side * 0.55, 0.72, -1.99], [side * 0.55, 1.72, -1.97], 0.018))
  m.bars(STEEL, [[-0.6, 1.95, -1.6], [-0.6, 1.95, 0.4], [0.6, 1.95, 0.4], [0.6, 1.95, -1.6], [-0.6, 1.95, -1.6]], 0.016, 5)
  m.soft({ colour: '#8c6a3c' }, 0.1, 2.03, -0.7, 0.7, 0.24, 0.5)
  standing(m, [0.3, 0.38, -2.08], { colour: '#4b6fa5' })
}

/** Someone travelling on the footboard, holding the rail. Only there on some vehicles. */
function standing(m: Model, [x, y, z]: Spot, shirt: Finish, out = 0) {
  const role = 'extra' as const
  m.pair(side => m.bar({ ...TROUSERS, role }, [x + side * 0.08, y + 0.8, z], [x + side * 0.1, y, z], 0.08, 0.05))
  m.add(new THREE.CylinderGeometry(0.19, 0.155, 0.54, 8).scale(1, 1, 0.66).translate(x, y + 1.06, z), { ...shirt, role })
  m.ball({ ...SKIN, role }, x, y + 1.5, z, 0.092, 0.118, 0.1)
  m.ball({ ...HAIR, role }, x, y + 1.535, z - 0.02, 0.1, 0.105, 0.108)
  m.bar({ ...SKIN, role }, [x, y + 1.36, z], [x, y + 1.44, z], 0.05)
  m.bar({ ...shirt, role }, [x + 0.18, y + 1.27, z], [x + 0.16 - out * 0.3, y + 1.2, z + 0.24], 0.05, 0.036)
  m.bar({ ...shirt, role }, [x - 0.18, y + 1.27, z], [x - 0.16 - out * 0.3, y + 1.32, z + 0.24], 0.05, 0.036)
}

function bus(m: Model) {
  m.driver = [-0.62, 1.98, 4.4]
  m.rows = 0.86
  m.shell(PAINT, [[-5.3, 0.42], [-5.33, 1.2], [-5.27, 2.86], [-5.12, 3.02], [4.86, 3.02], [5.06, 2.92], [5.17, 2.6], [5.3, 1.5], [5.34, 1.1], [5.32, 0.42],
    ...arch(m, 3.35, 0.47, 0.56, 9), ...arch(m, -2.55, 0.47, 0.56, 9)], 2.46, 0.09)
  m.soft({ colour: '#d8d8d2' }, 0, 3.05, -0.2, 2.1, 0.12, 9.6, 0.05)
  for (const z of [-3, 0.6]) m.soft({ colour: '#b9bab5' }, 0, 3.13, z, 0.8, 0.12, 0.8, 0.05)
  // A big raked windscreen under a pale sun strip, with a black band where the wipers sit.
  m.pane({ ...GLASS, colour: '#1a242b' }, [5.325, 1.36], [5.18, 2.62], 2.26, 0, 0.03)
  m.pane({ colour: '#e4e7e6', gloss: 0.5 }, [5.19, 2.6], [5.13, 2.84], 2.2, 0, 0.03)
  m.soft({ colour: '#15171a', gloss: 0.7 }, 0, 1.25, 5.32, 2.36, 0.2, 0.06, 0.03)
  m.pair(side => m.bar(BLACK, [side * 0.12, 1.34, 5.36], [side * 0.78, 1.72, 5.31], 0.012))
  m.soft({ colour: '#15171a', gloss: 0.4 }, 0, 0.93, 5.335, 1.1, 0.07, 0.03, 0.02)
  m.soft({ colour: '#15171a', gloss: 0.4 }, 0, 0.8, 5.335, 0.9, 0.05, 0.03, 0.02)
  m.pair(side => {
    const door = side > 0
    const panes: [number, number][] = door ? [[3.62, 2.55], [2.45, 1.5], [1.42, 0.5], [0.42, -0.5], [-0.58, -1.5], [-1.58, -2.45], [-3.95, -4.95]]
      : [[4.75, 3.7], [3.6, 2.6], [2.5, 1.5], [1.42, 0.5], [0.42, -0.5], [-0.58, -1.5], [-1.58, -2.5], [-2.58, -3.55], [-3.65, -4.95]]
    // One dark band of glass from end to end, as the coachbuilders like it.
    for (const [from, to] of door ? [[3.7, -2.7], [-3.85, -5.02]] : [[4.85, -5.02]]) m.box({ colour: '#14171a', gloss: 0.6 }, side * 1.226, 2.06, (from + to) / 2, 0.02, 1.0, from - to)
    for (const [from, to] of panes) {
      m.box({ ...GLASS, glow: 'cabin' }, side * 1.232, 2.06, (from + to) / 2, 0.02, 0.86, from - to)
      for (const h of [1.82, 1.98]) m.box(STEEL, side * 1.25, h, (from + to) / 2, 0.014, 0.018, from - to)
      m.box({ colour: '#3a3f42' }, side * 1.246, 2.3, (from + to) / 2, 0.012, 0.03, from - to)
    }
    m.box({ colour: '#6e5312' }, side * 1.231, 1.32, 0, 0.012, 0.022, 10.3)
    m.box({ colour: '#6e5312' }, side * 1.231, 0.98, 0.4, 0.012, 0.018, 4.6)
    m.box(STRIPE, side * 1.232, 0.62, 0.4, 0.018, 0.09, 4.6)
    m.box(STRIPE, side * 1.232, 0.62, -4.25, 0.018, 0.09, 2.1)
    m.box({ colour: '#26282b' }, side * 1.2, 0.46, 0.4, 0.07, 0.1, 4.7)
    if (door) for (const z of [4.27, -3.28]) {
      m.box({ colour: '#0c0d0f' }, side * 1.234, 1.5, z, 0.02, 2.0, 0.98)
      m.box(STEEL, side * 1.24, 0.52, z, 0.06, 0.05, 0.98)
      m.box({ colour: '#2e3033' }, side * 1.2, 0.86, z, 0.06, 0.05, 0.94)
      m.bar({ colour: '#e2b21f' }, [side * 1.26, 0.7, z + 0.42], [side * 1.26, 2.3, z + 0.42], 0.018)
      m.bar({ colour: '#e2b21f' }, [side * 1.26, 0.7, z - 0.42], [side * 1.26, 2.3, z - 0.42], 0.018)
    }
    m.soft({ colour: '#15171a', gloss: 0.6 }, side * 0.88, 0.86, 5.32, 0.56, 0.21, 0.06, 0.05)
    m.soft(HEAD, side * 0.78, 0.86, 5.345, 0.24, 0.13, 0.05, 0.05)
    m.soft(turn(side), side * 1.04, 0.87, 5.34, 0.15, 0.11, 0.05, 0.03)
    m.ball({ ...HEAD, glow: undefined }, side * 0.86, 0.56, 5.35, 0.07, 0.07, 0.03)
    m.box(TAIL, side * 1.05, 0.98, -5.33, 0.14, 0.3, 0.04)
    m.box(turn(side), side * 1.05, 1.28, -5.33, 0.14, 0.14, 0.04)
    m.bars(PAINT, [[side * 1.1, 2.86, 5.04], [side * 1.26, 2.86, 5.34], [side * 1.38, 2.72, 5.5], [side * 1.4, 2.54, 5.52]], 0.05, 8)
    m.soft(BLACK, side * 1.4, 2.33, 5.5, 0.2, 0.44, 0.1, 0.05)
    m.wheel(side * 1.04, 3.35, 0.47, 0.28, { steer: true })
    m.wheel(side * 0.98, -2.55, 0.47, 0.42)
    m.box({ colour: '#1b1b1b' }, side * 1.0, 0.36, -3.2, 0.44, 0.4, 0.03)
  })
  m.box({ ...GLASS, glow: 'cabin' }, 0, 2.16, -5.31, 1.9, 0.8, 0.03)
  m.box({ colour: '#6e5312' }, 0, 1.32, -5.335, 2.3, 0.022, 0.01)
  for (let i = 0; i < 5; i++) m.box(BLACK, 0, 0.62 + i * 0.09, -5.335, 1.3, 0.04, 0.02)
  m.soft(PAINT, 0, 0.56, 5.33, 2.38, 0.26, 0.12, 0.05)
  m.soft(BLACK, 0, 0.52, 5.375, 1.1, 0.12, 0.05)
  m.soft(BLACK, 0, 0.4, 5.31, 2.3, 0.1, 0.14)
  m.soft(BLACK, 0, 0.42, -5.32, 2.36, 0.18, 0.14)
  m.box(PLATE, 0, 0.68, 5.4, 0.5, 0.13, 0.01)
  m.box(PLATE, 0, 0.98, -5.35, 0.5, 0.15, 0.01)
  m.pair(side => m.bar(STEEL, [0.72 + side * 0.17, 0.9, -5.42], [0.72 + side * 0.17, 3.12, -5.38], 0.016))
  for (let h = 1.1; h < 3; h += 0.32) m.bar(STEEL, [0.55, h, -5.42], [0.89, h, -5.42], 0.013)
  standing(m, [1.32, 0.56, -3.12], { colour: '#c9c2b0' }, 1)
  standing(m, [1.3, 0.56, -3.46], { colour: '#8a3f3a' }, 1)
}

function tempo(m: Model) {
  m.driver = [-0.5, 1.72, 1.32]
  m.rows = 0.9
  const tuck = (p: THREE.Vector3) => {
    p.x *= 1 - 0.09 * THREE.MathUtils.smoothstep(p.y, 1.2, 2.5) - 0.13 * THREE.MathUtils.smoothstep(p.z, 1.9, 2.85)
  }
  m.shell(PAINT, [[-2.78, 0.4], [-2.82, 1.1], [-2.74, 2.3], [-2.6, 2.44], [1.42, 2.46], [1.72, 2.32], [2.2, 1.34], [2.68, 1.12], [2.82, 0.84], [2.8, 0.4],
    ...arch(m, 1.9, 0.37, 0.42, 8), ...arch(m, -1.7, 0.37, 0.42, 8)], 1.94, 0.08, tuck)
  m.pane(GLASS, [2.17, 1.4], [1.74, 2.26], 1.5)
  m.pair(side => {
    for (const [from, to] of [[1.62, 0.95], [0.85, -0.05], [-0.13, -1.0], [-1.08, -1.9], [-1.98, -2.62]]) {
      m.shell({ ...GLASS, glow: 'cabin' }, [[from + (from > 1.5 ? 0.33 : 0), 1.42], [from, 2.1], [to, 2.1], [to, 1.42]], 0.02, 0, p => {
        p.x += side * (0.972 - 0.09 * THREE.MathUtils.smoothstep(p.y, 1.2, 2.5) - 0.02 * Number(p.z > 1.5))
      })
    }
    m.box(STRIPE, side * 0.972, 1.08, -0.4, 0.014, 0.12, 4.4)
    m.box(STRIPE, side * 0.972, 0.92, -0.9, 0.014, 0.05, 3.4)
    m.soft(HEAD, side * 0.62, 0.92, 2.76, 0.3, 0.2, 0.1, 0.06)
    m.soft(turn(side), side * 0.8, 0.92, 2.68, 0.1, 0.16, 0.1, 0.04)
    m.box(TAIL, side * 0.84, 1.05, -2.82, 0.12, 0.34, 0.03)
    m.soft(BLACK, side * 1.06, 1.56, 1.84, 0.15, 0.26, 0.06, 0.03)
    m.wheel(side * 0.8, 1.9, 0.34, 0.2, { steer: true })
    m.wheel(side * 0.8, -1.7, 0.34, 0.24)
  })
  m.box({ ...GLASS, glow: 'cabin' }, 0, 1.76, -2.79, 1.3, 0.66, 0.03)
  m.soft(BLACK, 0, 0.7, 2.82, 0.9, 0.14, 0.04)
  m.soft(BLACK, 0, 0.46, 2.8, 1.66, 0.2, 0.14)
  m.soft(BLACK, 0, 0.46, -2.82, 1.76, 0.18, 0.12)
  m.box(YELLOW_PLATE, 0, 0.48, 2.88, 0.42, 0.11, 0.01)
  m.box(YELLOW_PLATE, 0, 0.86, -2.83, 0.42, 0.13, 0.01)
  m.bars(STEEL, [[-0.7, 2.58, -2.3], [-0.7, 2.58, 0.9], [0.7, 2.58, 0.9], [0.7, 2.58, -2.3], [-0.7, 2.58, -2.3]], 0.02, 5)
  for (const [x, z, w, c] of [[-0.3, -1.5, 0.6, '#7a2e2e'], [0.32, -1.2, 0.5, '#2f4a6b'], [-0.1, -0.5, 0.7, '#4c4136']] as const) {
    m.soft({ colour: c, role: 'extra' }, x, 2.68, z, w, 0.28, 0.5)
  }
}

/** The front of anything heavy: a flat-faced cab with a visor and a painted crown. `z` is how far back it sits. */
function cab(m: Model, z: number) {
  const face = 4.18 - z
  m.driver = [-0.55, 2.02, 3.12 - z]
  m.shell(PAINT, [[2.42 - z, 0.62], [2.42 - z, 2.5], [2.52 - z, 2.62], [3.82 - z, 2.62], [4.0 - z, 2.5], [4.16 - z, 1.55], [4.18 - z, 0.62], ...arch(m, 3.3 - z, 0.5, 0.58, 8)], 2.3, 0.07)
  m.pane({ ...GLASS, colour: '#1a242b' }, [face - 0.05, 1.62], [face - 0.18, 2.36], 2.0, 0, 0.03)
  m.box(BLACK, 0, 1.99, face - 0.09, 0.05, 0.74, 0.02, -0.17)
  m.soft(STRIPE, 0, 2.5, face - 0.06, 2.2, 0.1, 0.4, 0.03)
  m.shell(STRIPE, [[face - 0.48, 2.6], [face - 0.42, 3.02], [face - 0.36, 3.02], [face - 0.32, 2.6]], 2.1, 0.01, p => { p.y -= Math.max(0, p.y - 2.62) * (p.x / 1.05) ** 2 * 0.7 })
  if (m.fine) for (let i = -2; i <= 2; i++) m.ball({ colour: i % 2 ? '#e8e4d2' : '#d8a51e', gloss: 0.3 }, i * 0.36, 2.79 - i * i * 0.04, face - 0.33, 0.085, 0.085, 0.02, 10)
  m.box({ colour: '#f1ead4', gloss: 0.3 }, 0, 1.42, face - 0.005, 1.9, 0.09, 0.02)
  if (m.fine) for (let i = -4; i <= 4; i++) m.box({ colour: i % 2 ? '#c62f28' : '#1f6b4a' }, i * 0.21, 1.42, face + 0.007, 0.12, 0.06, 0.01)
  for (let i = 0; i < 5; i++) m.box({ colour: '#2a2c2e' }, 0, 0.86 + i * 0.09, face + 0.01, 1.0, 0.045, 0.03)
  m.soft({ colour: '#e2b21f' }, 0, 0.58, face + 0.02, 2.3, 0.22, 0.14)
  m.box(YELLOW_PLATE, 0, 0.6, face + 0.1, 0.5, 0.13, 0.01)
  m.pair(side => {
    m.box(GLASS, side * 1.155, 2.02, 3.2 - z, 0.02, 0.62, 0.92)
    m.box(STEEL, side * 1.16, 1.4, 2.72 - z, 0.03, 0.04, 0.2)
    m.soft(HEAD, side * 0.82, 0.98, face, 0.3, 0.26, 0.06, 0.06)
    m.soft(turn(side), side * 1.06, 0.98, face - 0.04, 0.1, 0.18, 0.08, 0.03)
    m.bar(BLACK, [side * 1.12, 2.36, face - 0.23], [side * 1.34, 2.3, face - 0.06], 0.018)
    m.soft(BLACK, side * 1.34, 2.05, face - 0.06, 0.18, 0.44, 0.05, 0.03)
    m.wheel(side * 0.98, 3.3 - z, 0.5, 0.28, { steer: true })
  })
}

/** Painted the way they are here: bright cab, brighter boards. */
function lorry(m: Model) {
  cab(m, 0)
  m.box({ colour: '#2a2a2c' }, 0, 0.72, -0.9, 0.9, 0.2, 6.4)
  m.box({ colour: '#5a4a3a' }, 0, 0.9, -1.0, 2.3, 0.14, 6.4)
  m.pair(side => {
    // Side boards: planks, then painted panels between upright ribs.
    m.box(STRIPE, side * 1.16, 1.6, -1.0, 0.05, 1.26, 6.4)
    m.box({ colour: '#e8dcc0' }, side * 1.19, 2.18, -1.0, 0.02, 0.1, 6.4)
    m.box({ colour: '#e8dcc0' }, side * 1.19, 1.08, -1.0, 0.02, 0.08, 6.4)
    for (let i = 0; i <= 8; i += m.fine ? 1 : 2) m.box({ colour: '#3c332a' }, side * 1.2, 1.6, 2.15 - i * 0.787, 0.06, 1.3, 0.08)
    if (m.fine) for (let i = 0; i < 8; i++) m.box({ colour: ['#d8a51e', '#e8e4d2', '#1f7a56'][i % 3], gloss: 0.2 }, side * 1.192, 1.62, 1.757 - i * 0.787, 0.012, 0.34, 0.34, Math.PI / 4)
    m.box(TAIL, side * 0.95, 0.78, -4.22, 0.22, 0.13, 0.04)
    m.wheel(side * 0.94, -2.0, 0.5, 0.5)
    m.wheel(side * 0.94, -3.1, 0.5, 0.5)
    m.box({ colour: '#171717' }, side * 0.94, 0.46, -3.8, 0.56, 0.6, 0.03)
    m.box({ colour: '#7f8587' }, side * 0.9, 0.62, 0.9, 0.5, 0.42, 1.0)
  })
  m.box(STRIPE, 0, 1.6, -4.18, 2.3, 1.26, 0.05)
  m.box(STRIPE, 0, 1.75, 2.2, 2.3, 1.56, 0.05)
  m.box({ colour: '#e8dcc0' }, 0, 1.6, -4.21, 1.5, 0.42, 0.02)
  for (const x of [-0.42, 0, 0.42]) m.box({ colour: '#b3221c' }, x, 1.6, -4.225, 0.3, 0.2, 0.01)
  m.box(YELLOW_PLATE, 0, 0.92, -4.2, 0.5, 0.14, 0.02)
  // Loaded, with a tarpaulin roped down over the top.
  const lump = new THREE.SphereGeometry(1, m.fine ? 16 : 8, m.fine ? 7 : 3, 0, Math.PI * 2, 0, Math.PI / 2)
  const bumps = lump.getAttribute('position')
  for (let i = 0; i < bumps.count; i++) {
    const [x, y, z] = [bumps.getX(i), bumps.getY(i), bumps.getZ(i)]
    const square = 1 / Math.max(0.72, Math.hypot(x, z) ? Math.max(Math.abs(x), Math.abs(z)) / Math.hypot(x, z) : 1)
    bumps.setXYZ(i, x * square, y * (0.92 + 0.14 * Math.sin(x * 5 + z * 7)), z * square)
  }
  m.add(toCreasedNormals(lump.scale(0.93, 0.62, 2.55).translate(0, 2.16, -1.0), 1), { colour: '#2f5d86', role: 'extra' })
}

/** Water for the hostels: a long drum on a lorry, with a walkway on top and a hose coiled at the back. */
function tanker(m: Model) {
  cab(m, 0.45)
  m.box({ colour: '#2a2a2c' }, 0, 0.74, -1.0, 0.9, 0.24, 5.4)
  const sides = m.fine ? 22 : 9
  // Slightly flattened, with domed ends, and three bands holding it down.
  const drum = (radius: number, length: number, z: number, finish: Finish) =>
    m.add(new THREE.CylinderGeometry(radius, radius, length, sides).rotateX(Math.PI / 2).scale(1.12, 0.9, 1).translate(0, 1.82, z), finish)
  drum(1.0, 5.2, -1.02, STRIPE)
  m.pair(end => m.add(new THREE.SphereGeometry(1.0, sides, m.fine ? 6 : 3, 0, Math.PI * 2, 0, Math.PI / 2)
    .scale(1, 0.18, 1).rotateX(end > 0 ? Math.PI / 2 : -Math.PI / 2).scale(1.12, 0.9, 1).translate(0, 1.82, -1.02 + end * 2.6), STRIPE))
  for (const z of [-3.1, -1.02, 1.1]) drum(1.012, 0.09, z, { colour: '#3d4245', gloss: 0.3 })
  m.box(PAINT, 0, 1.82, -1.02, 2.262, 0.2, 5.16)
  m.box({ colour: '#5c6164' }, 0, 2.76, -1.0, 0.5, 0.05, 4.4)
  m.soft({ colour: '#4a4f52' }, 0, 2.82, -0.4, 0.56, 0.12, 0.56, 0.05)
  m.pair(side => {
    m.bar(STEEL, [side * 0.27, 2.95, 1.1], [side * 0.27, 2.95, -3.1], 0.018)
    m.wheel(side * 0.94, -2.05, 0.5, 0.5)
    m.box({ colour: '#171717' }, side * 0.94, 0.46, -2.75, 0.56, 0.6, 0.03)
    m.box({ colour: '#7f8587' }, side * 0.92, 0.66, 0.6, 0.42, 0.36, 1.1)
    m.box(TAIL, side * 0.95, 0.8, -3.76, 0.22, 0.13, 0.04)
    m.bar(STEEL, [0.5 + side * 0.16, 0.8, -3.76], [0.5 + side * 0.16, 2.72, -3.3], 0.016)
  })
  for (let i = 0; i < 6; i++) m.bar(STEEL, [0.34, 1.0 + i * 0.3, -3.72 + i * 0.07], [0.66, 1.0 + i * 0.3, -3.72 + i * 0.07], 0.013)
  m.box({ colour: '#3d4245' }, 0, 0.72, -3.72, 2.1, 0.12, 0.08)
  m.box(YELLOW_PLATE, -0.1, 0.92, -3.77, 0.5, 0.14, 0.02)
  // The hose, coiled along the side where it can be reached.
  m.bars({ colour: '#2f6a4a' }, [[-1.16, 1.02, 0.9], [-1.2, 1.0, -0.4], [-1.18, 1.02, -1.2]], 0.055)
  m.bar({ colour: '#8a3f2a' }, [-0.1, 1.0, -3.66], [-0.1, 0.72, -3.86], 0.06, 0.06, 8)
}

function car(m: Model) {
  m.driver = [-0.35, 1.2, -0.12]
  m.rows = 0.95
  const curve = (p: THREE.Vector3) => {
    const end = Math.max(0, Math.abs(p.z) - 1.35) / 0.62
    p.x *= (1 - 0.13 * end * end) * (1 - 0.05 * THREE.MathUtils.smoothstep(p.y, 0.62, 1))
    p.y -= Math.max(0, p.y - 0.7) * (p.x / 0.86) ** 4 * 0.16
  }
  m.shell(PAINT, [[-1.9, 0.27], [-1.95, 0.5], [-1.92, 0.86], [-1.78, 0.98], [-0.4, 0.96], [0.98, 0.94], [1.55, 0.83], [1.86, 0.7], [1.95, 0.52], [1.9, 0.27],
    ...arch(m, 1.22, 0.29, 0.355, 9), ...arch(m, -1.2, 0.29, 0.355, 9)], 1.7, 0.09, curve)
  const roof = (p: THREE.Vector3) => { p.x *= 1 - 0.23 * THREE.MathUtils.smoothstep(p.y, 0.9, 1.5) }
  m.shell(GLASS, [[1.02, 0.92], [0.4, 1.4], [0.0, 1.475], [-1.0, 1.465], [-1.42, 1.36], [-1.82, 0.94]], 1.54, 0.07, roof)
  m.shell(PAINT, [[0.42, 1.405], [0.0, 1.5], [-1.0, 1.495], [-1.5, 1.36], [-1.46, 1.31], [-1.0, 1.43], [0.0, 1.44], [0.4, 1.36]], 1.55, 0.03, roof)
  m.pair(side => {
    const post = (z0: number, y0: number, z1: number, y1: number, r = 0.03) => {
      const at = (y: number) => side * 0.765 * (1 - 0.23 * THREE.MathUtils.smoothstep(y, 0.9, 1.5))
      m.bar(PAINT, [at(y0), y0, z0], [at(y1), y1, z1], r)
    }
    post(1.0, 0.92, 0.4, 1.4)
    post(-0.28, 0.94, -0.33, 1.46)
    post(-1.76, 0.96, -1.38, 1.39, 0.05)
    m.box(BLACK, side * 0.862, 0.5, 0, 0.02, 0.05, 1.7)
    m.box({ colour: '#1d1f21' }, side * 0.848, 0.7, 0.3, 0.008, 0.4, 0.012)
    m.box({ colour: '#1d1f21' }, side * 0.848, 0.7, -0.6, 0.008, 0.4, 0.012)
    m.soft(STEEL, side * 0.856, 0.82, 0.12, 0.02, 0.03, 0.15, 0.01)
    m.soft(STEEL, side * 0.856, 0.82, -0.75, 0.02, 0.03, 0.15, 0.01)
    m.soft(PAINT, side * 0.94, 0.99, 0.72, 0.17, 0.11, 0.1, 0.04)
    m.soft(HEAD, side * 0.62, 0.68, 1.83, 0.36, 0.13, 0.16, 0.05)
    m.soft(TAIL, side * 0.67, 0.82, -1.87, 0.22, 0.2, 0.12, 0.05)
    m.wheel(side * 0.75, 1.22, 0.3, 0.18, { steer: true })
    m.wheel(side * 0.75, -1.2, 0.3, 0.18)
  })
  m.soft(BLACK, 0, 0.56, 1.925, 0.8, 0.1, 0.04, 0.02)
  m.soft(BLACK, 0, 0.36, 1.9, 1.3, 0.12, 0.08, 0.04)
  m.soft(BLACK, 0, 0.36, -1.9, 1.3, 0.12, 0.08, 0.04)
  m.box(PLATE, 0, 0.42, 1.95, 0.42, 0.1, 0.01)
  m.box(PLATE, 0, 0.62, -1.955, 0.42, 0.11, 0.01)
  m.box({ colour: '#101113' }, 0, 0.28, 0, 1.3, 0.1, 3.2)
}

function motorbike(m: Model) {
  m.wheel(0, 0.68, 0.31, 0.1, { spokes: 5, steer: true, rim: BLACK })
  m.wheel(0, -0.66, 0.31, 0.12, { spokes: 5, rim: BLACK })
  m.pair(side => {
    m.bar(STEEL, [side * 0.085, 0.31, 0.68], [side * 0.085, 0.94, 0.44], 0.022)
    m.bar(BLACK, [side * 0.09, 0.31, -0.66], [side * 0.08, 0.38, -0.08], 0.022)
    m.bar(STEEL, [side * 0.11, 0.36, -0.56], [side * 0.11, 0.68, -0.42], 0.028)
    m.bar(BLACK, [side * 0.05, 0.98, 0.4], [side * 0.36, 1.03, 0.28], 0.015)
    m.bar({ colour: '#0c0c0c' }, [side * 0.27, 1.02, 0.31], [side * 0.38, 1.035, 0.27], 0.02)
    m.bar(BLACK, [side * 0.24, 1.02, 0.32], [side * 0.3, 1.22, 0.3], 0.007)
    m.ball(BLACK, side * 0.31, 1.24, 0.3, 0.055, 0.04, 0.015, 8)
    m.ball(turn(side), side * 0.17, 0.86, 0.5, 0.035, 0.03, 0.04, 6)
    m.ball(turn(side), side * 0.15, 0.7, -0.78, 0.035, 0.03, 0.04, 6)
    m.soft(PAINT, side * 0.11, 0.62, -0.3, 0.05, 0.2, 0.36, 0.02)
    m.bar(STEEL, [side * 0.14, 0.3, -0.02], [side * 0.26, 0.3, -0.02], 0.014)
  })
  m.ball(PAINT, 0, 0.82, 0.16, 0.14, 0.125, 0.29, 12)
  m.soft({ colour: '#191919' }, 0, 0.82, -0.36, 0.24, 0.09, 0.68, 0.04)
  m.soft(PAINT, 0, 0.76, -0.74, 0.16, 0.08, 0.24, 0.035)
  m.soft({ colour: '#55595c', gloss: 0.3 }, 0, 0.44, 0.02, 0.24, 0.3, 0.36, 0.05)
  for (let i = 0; i < 4; i++) m.box(STEEL, 0, 0.5 + i * 0.045, 0.14, 0.27, 0.014, 0.2)
  m.bar(STEEL, [0.12, 0.3, 0.12], [0.16, 0.32, -0.36], 0.03)
  m.bar({ colour: '#74797c', gloss: 0.6 }, [0.16, 0.32, -0.3], [0.17, 0.42, -0.86], 0.045, 0.05, 8)
  m.soft({ colour: '#202224' }, 0, 0.67, 0.7, 0.13, 0.03, 0.46, 0.01)
  m.ball(HEAD, 0, 0.93, 0.56, 0.1, 0.1, 0.06, 10)
  m.ball(BLACK, 0, 0.93, 0.51, 0.115, 0.115, 0.09, 10)
  m.box(TAIL, 0, 0.77, -0.87, 0.13, 0.07, 0.03)
  m.box(PLATE, 0, 0.58, -0.92, 0.2, 0.12, 0.01, 0.2)
  m.box(BLACK, 0, 0.62, -0.88, 0.05, 0.2, 0.02, 0.2)
  m.box(PLATE, 0, 0.76, 0.66, 0.18, 0.06, 0.01)
  m.sitter([0, 0.85, -0.2], { role: 'rider',
    lean: 0.2, hands: [[0.33, 1.06, 0.29], [-0.33, 1.06, 0.29]], feet: [[0.21, 0.35, 0.0], [-0.21, 0.35, 0.0]],
    helmet: { colour: '#22252a', gloss: 0.6 },
  })
  m.sitter([0, 0.88, -0.56], { lean: 0.1, shirt: { colour: '#c65a7c' }, legs: { colour: '#6b2f55' }, long: true, role: 'extra',
    hands: [[0.17, 1.0, -0.26], [-0.17, 1.0, -0.26]], feet: [[0.2, 0.4, -0.42], [-0.2, 0.4, -0.42]] })
}

function scooter(m: Model) {
  m.wheel(0, 0.62, 0.225, 0.1, { spokes: 5, steer: true })
  m.wheel(0, -0.58, 0.225, 0.11, { spokes: 5 })
  const pinch = (p: THREE.Vector3) => { p.x *= 1 - 0.4 * THREE.MathUtils.smoothstep(p.z, -0.35, -0.95) - 0.12 * THREE.MathUtils.smoothstep(p.y, 0.5, 0.8) }
  m.shell(PAINT, [[-0.95, 0.62], [-0.86, 0.72], [-0.1, 0.74], [-0.06, 0.4], [-0.3, 0.3], ...arch(m, -0.58, 0.26, 0.26, 6)], 0.4, 0.07, pinch)
  m.shell(PAINT, [[0.36, 0.32], [0.45, 0.42], [0.42, 0.98], [0.5, 1.0], [0.6, 0.6], [0.56, 0.34]], 0.42, 0.04, p => { p.x *= 0.62 + 0.38 * (1 - THREE.MathUtils.smoothstep(p.y, 0.65, 1)) })
  m.soft({ colour: '#2a2b2d' }, 0, 0.32, 0.16, 0.36, 0.07, 0.6, 0.03)
  m.soft(PAINT, 0, 0.47, 0.64, 0.15, 0.05, 0.42, 0.025)
  m.soft({ colour: '#1b1a1a' }, 0, 0.78, -0.42, 0.28, 0.1, 0.66, 0.045)
  m.soft(PAINT, 0, 1.02, 0.44, 0.24, 0.16, 0.18, 0.06)
  m.ball(HEAD, 0, 1.03, 0.54, 0.09, 0.065, 0.04, 9)
  m.box(TAIL, 0, 0.68, -0.96, 0.17, 0.08, 0.03)
  m.box(PLATE, 0, 0.52, -0.94, 0.19, 0.12, 0.01)
  m.bar(STEEL, [0.15, 0.24, -0.4], [0.17, 0.28, -0.86], 0.04, 0.04, 8)
  m.pair(side => {
    m.bar(BLACK, [side * 0.06, 1.05, 0.42], [side * 0.33, 1.06, 0.33], 0.02)
    m.bar(BLACK, [side * 0.2, 1.06, 0.38], [side * 0.27, 1.26, 0.38], 0.007)
    m.ball(BLACK, side * 0.28, 1.28, 0.38, 0.055, 0.04, 0.015, 8)
    m.ball(turn(side), side * 0.15, 0.82, 0.55, 0.03, 0.04, 0.03, 6)
    m.bar(STEEL, [side * 0.1, 0.76, -0.76], [side * 0.05, 0.84, -0.94], 0.012)
  })
  m.sitter([0, 0.83, -0.26], { role: 'rider',
    lean: 0.05, hands: [[0.3, 1.09, 0.33], [-0.3, 1.09, 0.33]], feet: [[0.11, 0.38, 0.2], [-0.11, 0.38, 0.2]], legs: { colour: '#3b3550' },
    helmet: { colour: '#d9d6cf', gloss: 0.6 },
  })
  m.soft({ colour: '#7b6a44', role: 'extra' }, 0, 0.52, 0.18, 0.26, 0.34, 0.24)
}

/** An ordinary black roadster with a carrier, a basket and a bell that works. */
function cycle(m: Model) {
  const WHEEL = 0.34
  const [front, back] = [0.66, -0.42]
  const pivot: Finish['hub'] = [0, WHEEL, front, 0]
  const turning = (finish: Finish): Finish => ({ ...finish, hub: pivot, role: 'steer' })
  m.wheel(0, front, WHEEL, 0.042, { spokes: 9, steer: true })
  m.wheel(0, back, WHEEL, 0.042, { spokes: 9 })
  const crank: Spot = [0, 0.3, 0.02]
  const seat: Spot = [0, 0.8, -0.16]
  const headTop: Spot = [0, 0.86, 0.46]
  const headLow: Spot = [0, 0.68, 0.51]
  m.bar(PAINT, crank, seat, 0.017, 0.017, 8)
  m.bar(PAINT, [0, 0.78, -0.155], headTop, 0.016, 0.016, 8)
  m.bar(PAINT, crank, headLow, 0.019, 0.019, 8)
  m.bar(PAINT, headTop, headLow, 0.022, 0.022, 8)
  m.pair(side => {
    m.bar(PAINT, [side * 0.045, WHEEL, back], [side * 0.018, 0.76, -0.15], 0.009)
    m.bar(PAINT, [side * 0.045, WHEEL, back], [side * 0.03, 0.3, 0.0], 0.011)
    m.bar(turning(PAINT), [side * 0.045, WHEEL, front], [side * 0.04, 0.68, 0.51], 0.012)
    m.bars(turning(STEEL), [[side * 0.02, 0.99, 0.43], [side * 0.18, 1.0, 0.46], [side * 0.27, 1.0, 0.36], [side * 0.28, 1.0, 0.24]], 0.011, 7)
    m.bar(turning({ colour: '#151515' }), [side * 0.276, 1.0, 0.31], [side * 0.281, 1.0, 0.19], 0.018, 0.018, 8)
    m.bar(turning(STEEL), [side * 0.25, 0.985, 0.39], [side * 0.285, 0.965, 0.26], 0.006)
    m.bar(STEEL, [side * 0.05, WHEEL, back], [side * 0.075, 0.72, -0.5], 0.006)
    m.bar(STEEL, [side * 0.07, 0.72, -0.22], [side * 0.07, 0.72, -0.72], 0.007)
    // Cranks and pedals go round only when somebody is pushing.
    const push: Finish = { ...STEEL, hub: [0, crank[1], crank[2], 0], role: 'pedal' }
    m.bar(push, [side * 0.07, crank[1], crank[2]], [side * 0.075, crank[1] + side * 0.17, crank[2]], 0.01)
    m.box({ ...push, colour: '#191919' }, side * 0.12, crank[1] + side * 0.17, crank[2], 0.09, 0.022, 0.07)
  })
  m.bar(turning(STEEL), headTop, [0, 0.99, 0.43], 0.014)
  m.box(STEEL, 0, 0.72, -0.36, 0.13, 0.006, 0.02)
  m.box(STEEL, 0, 0.72, -0.5, 0.13, 0.006, 0.02)
  m.box(STEEL, 0, 0.72, -0.7, 0.14, 0.006, 0.02)
  m.add(new THREE.CylinderGeometry(0.095, 0.095, 0.008, 18).rotateZ(Math.PI / 2).translate(-0.05, crank[1], crank[2]),
    { ...STEEL, hub: [0, crank[1], crank[2], 0], role: 'pedal' })
  m.soft({ colour: '#17181a', gloss: 0.3 }, -0.06, 0.345, -0.18, 0.02, 0.11, 0.5, 0.009, 0.06)
  m.bar(STEEL, seat, [0, 0.88, -0.17], 0.013)
  m.shell({ colour: '#2a1a12', gloss: 0.2 }, [[-0.28, 0.9], [-0.25, 0.935], [-0.02, 0.92], [0.05, 0.9], [0.03, 0.88], [-0.11, 0.875], [-0.24, 0.87]], 0.19, 0.02, p => {
    p.x *= 1 - 0.72 * THREE.MathUtils.smoothstep(p.z, -0.21, -0.01)
  })
  const guard = (z: number, from: number, to: number, finish: Finish) => {
    m.add(new THREE.TorusGeometry(WHEEL + 0.03, 0.022, 4, 12, to - from).rotateZ(from).rotateY(-Math.PI / 2).translate(0, WHEEL, z), finish)
  }
  guard(back, 0.35, 3.0, PAINT)
  guard(front, 0.95, 2.75, turning(PAINT))
  m.bar(STEEL, [0.05, 0.3, -0.3], [0.13, 0.03, -0.42], 0.009)
  // Basket.
  const wire = turning({ colour: '#8c9194', gloss: 0.3 })
  for (const [y, half] of [[0.68, 0.11], [0.8, 0.13], [0.92, 0.15]]) {
    m.bars(wire, [[-half, y, 0.6], [half, y, 0.6], [half, y, 0.6 + half * 1.7], [-half, y, 0.6 + half * 1.7], [-half, y, 0.6]], 0.006, 4)
  }
  for (let i = 0; i <= 5; i++) {
    const t = i / 5 - 0.5
    m.bar(wire, [t * 0.22, 0.68, 0.787], [t * 0.3, 0.92, 0.855], 0.005, 0.005, 4)
    m.bar(wire, [t * 0.22, 0.68, 0.6], [t * 0.3, 0.92, 0.6], 0.005, 0.005, 4)
    m.pair(side => m.bar(wire, [side * 0.11, 0.68, 0.69 + t * 0.18], [side * 0.15, 0.92, 0.728 + t * 0.25], 0.005, 0.005, 4))
  }
  m.box(wire, 0, 0.68, 0.69, 0.22, 0.008, 0.18)
  m.ball(turning({ colour: '#d9dcdd', gloss: 0.9 }), 0.1, 1.035, 0.455, 0.032, 0.022, 0.032, 10)
  m.ball(turning(HEAD), 0, 0.93, 0.545, 0.035, 0.035, 0.03, 8)
  m.ball(TAIL, 0, 0.56, -0.74, 0.022, 0.03, 0.015, 7)
}

/** The electric cart that takes visitors round, and students when nobody is looking. The driver is at the origin. */
function buggy(m: Model) {
  m.shell(PAINT, [[-2.25, 0.36], [-2.28, 0.6], [-2.16, 0.68], [-1.4, 0.66], [-1.3, 0.36], [0.42, 0.34], [0.56, 0.62], [0.64, 0.88], [0.82, 0.92], [1.12, 0.78], [1.27, 0.55], [1.24, 0.36],
    ...arch(m, 0.86, 0.26, 0.31, 7), [0.4, 0.24], [-1.2, 0.24], ...arch(m, -1.62, 0.26, 0.31, 7)], 1.3, 0.06, p => {
    p.x *= 1 - 0.2 * THREE.MathUtils.smoothstep(p.z, 0.7, 1.3)
  })
  m.box({ colour: '#2b2d2f' }, 0, 0.37, -0.4, 1.2, 0.02, 1.8)
  const cream: Finish = { colour: '#d8c9a4' }
  const bench = (z: number, facing: 1 | -1) => {
    m.soft(PAINT, 0, 0.44, z, 1.16, 0.2, 0.42, 0.04)
    m.soft(cream, 0, 0.56, z + facing * 0.02, 1.18, 0.13, 0.5, 0.05)
    m.soft(cream, 0, 0.87, z - facing * 0.27, 1.16, 0.4, 0.09, 0.04)
  }
  bench(-0.2, 1)
  bench(-1.08, 1)
  bench(-1.7, -1)
  m.box({ colour: '#2b2d2f' }, 0, 0.36, -2.3, 1.1, 0.03, 0.34)
  // Roof on six posts, with a fringe of the second colour.
  m.shell({ colour: '#e9eef7', gloss: 0.3 }, [[0.78, 1.86], [0.7, 1.93], [-0.7, 1.98], [-2.1, 1.93], [-2.16, 1.86]], 1.36, 0.03, p => {
    p.y -= (p.x / 0.68) ** 2 * 0.05
  })
  m.pair(side => {
    m.box(STRIPE, side * 0.672, 1.82, -0.69, 0.015, 0.1, 2.9)
    m.box(STRIPE, side * 0.652, 0.5, -0.42, 0.012, 0.09, 1.6)
    m.bars(STEEL, [[side * 0.55, 0.88, 0.76], [side * 0.6, 1.88, 0.56]], 0.018, 8)
    m.bar(STEEL, [side * 0.6, 0.6, -0.52], [side * 0.6, 1.88, -0.54], 0.018)
    m.bar(STEEL, [side * 0.6, 0.62, -1.98], [side * 0.6, 1.88, -2.0], 0.018)
    m.bars(STEEL, [[side * 0.62, 0.62, -0.36], [side * 0.62, 0.8, -0.3], [side * 0.62, 0.8, -0.02], [side * 0.62, 0.6, 0.04]], 0.013)
    m.soft(HEAD, side * 0.4, 0.72, 1.16, 0.2, 0.1, 0.08, 0.04)
    m.soft(TAIL, side * 0.5, 0.56, -2.27, 0.14, 0.09, 0.04, 0.02)
    m.wheel(side * 0.56, 0.86, 0.24, 0.17, { steer: true })
    m.wheel(side * 0.56, -1.62, 0.24, 0.17)
    m.bar(BLACK, [side * 0.6, 1.2, 0.69], [side * 0.74, 1.24, 0.72], 0.01)
    m.soft(BLACK, side * 0.78, 1.24, 0.72, 0.12, 0.14, 0.03, 0.015)
  })
  m.bar(STEEL, [-0.55, 0.9, 0.76], [0.55, 0.9, 0.76], 0.016)
  m.box(STRIPE, 0, 1.82, 0.77, 1.3, 0.1, 0.015)
  m.soft({ colour: '#2b2d2f' }, 0, 0.9, 0.62, 1.1, 0.1, 0.2, 0.04)
  m.bar(BLACK, [0, 0.6, 0.62], [0, 0.92, 0.4], 0.022)
  m.add(new THREE.TorusGeometry(0.17, 0.015, 6, 20).rotateX(Math.PI / 2 - 0.55).translate(0, 0.94, 0.39), BLACK)
  m.box(BLACK, 0, 0.94, 0.39, 0.32, 0.012, 0.03, 0.55)
  m.soft(BLACK, 0, 0.44, 1.26, 1.0, 0.12, 0.06, 0.03)
  m.box(PLATE, 0, 0.6, 1.275, 0.34, 0.08, 0.01, -0.5)
}

/** The arm of the barrier at the gate. It hangs from the post at its right and lifts out of the way. */
function boom(m: Model) {
  const lift: Finish['hub'] = [-2.6, 1.02, 0, 0]
  m.box({ colour: '#d9b021', gloss: 0.2 }, -2.6, 0.52, 0, 0.34, 1.04, 0.42)
  m.box({ colour: '#2c2e30' }, -2.6, 1.07, 0, 0.38, 0.06, 0.46)
  for (let i = 0; i < 10; i++) m.box({ colour: i % 2 ? '#b3201c' : '#ecebe4', role: 'lift', hub: lift }, -2.25 + i * 0.5, 1.02, 0, 0.5, 0.09, 0.05)
  m.box({ colour: '#33373a', role: 'lift', hub: lift }, -3.0, 1.02, 0, 0.6, 0.2, 0.16)
  m.box({ colour: '#4a4d50' }, 2.62, 0.45, 0, 0.09, 0.9, 0.09)
}

/** A speed bump, one metre wide so it can be stretched across any road. Yellow and black, and worn in the middle. */
function bump(m: Model) {
  for (let i = 0; i < 8; i++) {
    const x = (i - 3.5) / 8
    const worn = Math.abs(Math.abs(x) - 0.25) < 0.1
    m.shell({ colour: i % 2 ? '#1c1c1d' : worn ? '#8d7426' : '#c79a1c' }, [[-0.42, 0], [-0.24, 0.05], [0, 0.07], [0.24, 0.05], [0.42, 0]], 1 / 8, 0, p => { p.x += x })
  }
}

/** A rack for seven cycles under a tin roof. The rack is at the back, +z once it is turned round. */
function rack(m: Model) {
  const [cycles, width] = [7, 7 * RACK + 0.5]
  m.box({ colour: '#a7a398' }, 0, 0.03, -0.05, width + 0.3, 0.06, 2.3)
  for (const [y, z] of [[0.12, 0.42], [0.44, 0.62]]) m.box({ colour: '#d8b52a' }, 0, y, -z, width - 0.2, 0.06, 0.06)
  if (m.fine) for (let i = 0; i < cycles; i++) for (const side of [-0.06, 0.06]) m.box({ colour: '#d8b52a' }, (i - 3) * RACK + side, 0.28, -0.52, 0.022, 0.38, 0.022, -0.52)
  m.pair(side => {
    m.box({ colour: '#5f686c' }, (side * width) / 2, 1.2, -0.95, 0.07, 2.4, 0.07)
    m.box({ colour: '#5f686c' }, (side * width) / 2, 2.32, -0.1, 0.06, 0.06, 1.8, 0.16)
    m.box({ colour: '#5f686c' }, (side * width) / 2, 1.95, -0.55, 0.056, 0.9, 0.056, 0.9)
  })
  const strips = m.fine ? 30 : 5
  for (let i = 0; i < strips; i++) m.box({ colour: i % 2 ? '#3d7a6a' : '#478a78' }, ((i + 0.5) / strips - 0.5) * (width + 0.2), 2.42 + (i % 2) * 0.018, -0.1, (width + 0.2) / strips, 0.025, 2.2, 0.16)
}

/**
 * The inside of the bus, shown in place of its outside while you sit in it looking through your own eyes.
 * Walls with holes where the windows are, two seats on one side and three on the other, and the driver up front.
 */
function coach(m: Model) {
  const [cream, seat, rail]: Finish[] = [{ colour: '#d9d3bf' }, { colour: '#2c4a78' }, { colour: '#d9b021', gloss: 0.4 }]
  m.box({ colour: '#4b4742' }, 0, 0.98, -0.2, 2.4, 0.06, 10.2)
  m.box({ colour: '#cddcf6' }, 0, 2.96, 0, 2.4, 0.06, 10.5)
  for (const z of [-3.4, -1.2, 1, 3.2]) m.box({ colour: '#f6f2e2', glow: 'cabin' }, 0, 2.91, z, 0.16, 0.05, 0.9)
  m.pair(side => {
    const door = side > 0
    m.box(cream, side * 1.2, 1.3, door ? -0.8 : -0.1, 0.05, 0.66, door ? 6.6 : 10.3)
    m.box(cream, side * 1.2, 2.72, 0, 0.05, 0.46, 10.4)
    for (let i = 0; i <= 10; i++) m.box(cream, side * 1.2, 2.06, 5.1 - i * 1.02, 0.05, 0.9, 0.09)
    for (const y of [1.82, 2.0]) m.box(STEEL, side * 1.21, y, -0.4, 0.02, 0.02, 9.4)
    m.box(rail, side * 0.42, 2.62, -0.3, 0.035, 0.035, 8.6)
    for (let i = 0; i < 6; i++) m.box({ colour: '#e9e2cc' }, side * 0.42, 2.5, 2.8 - i * 1.3, 0.1, 0.12, 0.02)
  })
  // Seats look down the bus at the front window.
  for (let i = 0; i < 8; i++) {
    const z = 2.5 - i * 0.86
    for (const [x, w] of [[0.76, 0.8], [-0.68, 1.0]] as const) {
      if (x > 0 && z < -3) continue
      m.soft(seat, x, 1.4, z + 0.2, w, 0.12, 0.44, 0.05)
      m.soft(seat, x, 1.78, z - 0.04, w, 0.66, 0.1, 0.05)
      m.box(rail, x, 2.13, z - 0.04, w, 0.04, 0.04)
      m.box({ colour: '#33373a' }, x, 1.18, z + 0.2, 0.06, 0.4, 0.3)
    }
  }
  for (const [x, z] of [[0.3, 3.1], [0.3, -2.7], [-0.14, 1.2]]) m.bar(rail, [x, 1.0, z], [x, 2.94, z], 0.02, 0.02, 8)
  // The front: a dashboard, the pillars of the windscreen, and a garland somebody's mother insisted on.
  m.box({ colour: '#2a2c2e' }, 0, 1.3, 5.05, 2.3, 0.4, 0.34)
  m.box(cream, 0, 2.78, 5.14, 2.4, 0.34, 0.06)
  m.pair(side => m.box(cream, side * 1.14, 2.0, 5.16, 0.12, 1.3, 0.08))
  m.box(cream, 0, 1.5, -5.24, 2.4, 1.0, 0.06)
  m.box(cream, 0, 2.75, -5.24, 2.4, 0.4, 0.06)
  if (m.fine) for (let i = 0; i < 15; i++) m.ball({ colour: i % 3 ? '#e08a1e' : '#f2ead2' }, (i - 7) * 0.13, 2.56 - 0.12 * (1 - ((i - 7) / 7) ** 2), 5.06, 0.035, 0.035, 0.035, 5)
  m.sitter([-0.62, 1.42, 4.1], { shirt: { colour: '#a5987a' }, hands: [[-0.42, 1.72, 4.6], [-0.82, 1.72, 4.6]] })
  m.soft({ colour: '#26282b' }, -0.62, 1.34, 4.08, 0.5, 0.12, 0.46)
  m.add(new THREE.TorusGeometry(0.24, 0.018, 6, m.fine ? 20 : 8).rotateX(Math.PI / 2 - 0.4).translate(-0.62, 1.7, 4.64), BLACK)
}

/** Things that stand about and are drawn along with the vehicles. */
export type Prop = 'boom' | 'bump' | 'rack' | 'coach'
/** Between one cycle and the next in a rack. */
export const RACK = 0.66

const DESIGNS: Record<Kind | Prop, (m: Model) => void> = { auto, share, bus, tempo, lorry, tanker, car, motorbike, scooter, cycle, buggy, boom, bump, rack, coach }
export const MODELS = Object.keys(DESIGNS) as (Kind | Prop)[]

/** Makes one of them a solid at a time: call `next` until it is done. */
export function drawModel(name: Kind | Prop, fine: boolean): Generator<undefined, Shape> {
  const model = new Model(fine)
  DESIGNS[name](model)
  return model.finish()
}
