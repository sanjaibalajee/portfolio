/** A page and a graphics card for building the whole campus without a browser. The card draws nothing, and its shaders are ready when it is told so. */
import fs from 'node:fs'
import type { Campus } from '../../lib/ssn-world/types'

export const campus = JSON.parse(fs.readFileSync(new URL('../../public/ssn/campus.json', import.meta.url), 'utf8')) as Campus

/** What is still held on to: every listener, timer and observer the world has not let go of. */
export const held = { listeners: 0, timers: 0, observers: 0 }
const LIST = /^(MAX_|.*_BITS$)/
const COMPLETION = 0x91b1

export function fakeCard() {
  const card = { ready: true, programs: 0, draws: 0, deleted: { textures: 0, programs: 0 }, lost: false }
  const numbers = new Map<string, number>()
  const names = new Map<number, string>([[COMPLETION, 'COMPLETION_STATUS_KHR']])
  const parameter = (code: number): unknown => {
    const name = names.get(code) ?? ''
    if (name === 'VERSION') return 'WebGL 2.0'
    if (name === 'SCISSOR_BOX' || name === 'VIEWPORT') return new Int32Array(4)
    return LIST.test(name) ? 16384 : ''
  }
  const answers: Record<string, (...given: never[]) => unknown> = {
    getParameter: parameter,
    getContextAttributes: () => ({}),
    getSupportedExtensions: () => [],
    getExtension: (name: string) => (name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: COMPLETION } : null),
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    getProgramParameter: (_: unknown, code: number) => (code === COMPLETION ? card.ready : names.get(code)?.startsWith('ACTIVE') ? 0 : true),
    getProgramInfoLog: () => '', getShaderInfoLog: () => '', isContextLost: () => card.lost,
    createProgram: () => (card.programs++, {}),
    deleteProgram: () => void card.deleted.programs++,
    deleteTexture: () => void card.deleted.textures++,
    getAttribLocation: () => 0, getUniformBlockIndex: () => 0,
  }
  const context = new Proxy({}, {
    get(_, key) {
      if (typeof key !== 'string') return undefined
      if (key in answers) return answers[key]
      if (/^[A-Z][A-Z0-9_]+$/.test(key)) {
        if (!numbers.has(key)) {
          numbers.set(key, 40000 + numbers.size)
          names.set(40000 + numbers.size - 1, key)
        }
        return numbers.get(key)
      }
      if (/^draw(Arrays|Elements)/.test(key)) return () => void card.draws++
      return key.startsWith('create') ? () => ({}) : () => undefined
    },
  })
  return { card, context }
}

const quiet = { addEventListener: () => void held.listeners++, removeEventListener: () => void held.listeners--, setAttribute() {}, remove() {}, appendChild() {} }
function brush(canvas: unknown): unknown {
  const made: Record<string, unknown> = {
    canvas, measureText: () => ({ width: 10 }),
    getImageData: (_x: number, _y: number, wide: number, tall: number) => ({ data: new Uint8ClampedArray(wide * tall * 4) }),
    createImageData: (wide: number, tall: number) => ({ data: new Uint8ClampedArray(wide * tall * 4) }),
  }
  const any: unknown = new Proxy(made, { get: (_, key) => made[key as string] ?? (() => any), set: () => true })
  return any
}
/** A canvas: with a card it is the one the campus is drawn on, without it is one to paint on. */
export function canvas(context?: unknown) {
  const made = { ...quiet, style: {}, clientWidth: 390, clientHeight: 800, width: 0, height: 0, getContext: (): unknown => null }
  const flat = brush(made)
  made.getContext = () => context ?? flat
  return made as unknown as HTMLCanvasElement
}

/** Puts the page in place, for the life of the test file. */
export function openPage() {
  const timers = { setInterval: () => (held.timers++, 1), clearInterval: () => void held.timers-- }
  const page = {
    document: { ...quiet, hidden: true, createElement: () => canvas(), createElementNS: () => canvas() },
    window: { ...quiet, ...timers, devicePixelRatio: 1 },
    ResizeObserver: class {
      observe() { held.observers++ }
      disconnect() { held.observers-- }
    },
    HTMLElement: class {}, ImageData: class {}, OffscreenCanvas: undefined,
    cancelAnimationFrame() {}, requestAnimationFrame: () => 1,
    fetch: async () => { throw new Error('no network') },
  }
  for (const [name, value] of Object.entries(page)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
}
