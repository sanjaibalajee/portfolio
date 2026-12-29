import { PerspectiveCamera, Vector3 } from 'three'
import { attachLand, type Land } from '../../lib/ssn-world/land-data'
import { CLIPS, type Clip } from '../../lib/ssn-world/sound'
import { createBus, type Stage } from '../../lib/ssn-world/stage'
import type { Campus } from '../../lib/ssn-world/types'

type Param = { value: number; from: number | null }
const param = (value = 0) => {
  const self: Param & Record<string, unknown> = { value, from: null }
  self.setTargetAtTime = (next: number) => void (self.value = next)
  self.setValueAtTime = (next: number) => void (self.from = next)
  self.cancelScheduledValues = () => {}
  return self
}

export type Started = { clip: Clip; at: number; long: number; loop: boolean; gain: number }

/** Stands in for the browser's sound: nothing is heard, but everything started is written down with the time and the loudness. */
export class FakeContext {
  static last: FakeContext | null = null
  sampleRate = 24000
  currentTime = 0
  state = 'running'
  destination = {}
  started: Started[] = []
  waves = new Map<object, { clip: Clip; data: Float32Array }>()
  gains: { gain: Param }[] = []
  private open: { until: number; ended?: () => void }[] = []

  constructor() {
    FakeContext.last = this
  }

  private node = (more: object = {}) => {
    const self = { to: null as unknown, connect: (next: unknown) => ((self.to = next), next), disconnect() {}, ...more }
    return self
  }
  createBuffer(_: number, length: number, rate: number) {
    const data = new Float32Array(length)
    const buffer = { duration: length / rate, sampleRate: rate, getChannelData: () => data }
    this.waves.set(buffer, { clip: CLIPS[this.waves.size], data })
    return buffer
  }
  createGain() {
    const node = this.node({ gain: param(1) }) as unknown as { gain: Param }
    this.gains.push(node)
    return node
  }
  createStereoPanner = () => this.node({ pan: param() })
  createBiquadFilter = () => this.node({ frequency: param(350), Q: param(1), type: '' })
  createWaveShaper = () => this.node({ curve: null })
  createDynamicsCompressor = () => this.node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() })
  createBufferSource() {
    const node = this.node({ buffer: null, loop: false, playbackRate: param(1), onended: undefined, stop() {} }) as unknown as {
      buffer: { duration: number }; loop: boolean; playbackRate: Param; onended?: () => void; start: (when: number) => void; to: { gain?: Param; to?: { gain?: Param } }
    }
    node.start = when => {
      const at = Math.max(when, this.currentTime)
      const long = node.buffer.duration / node.playbackRate.value
      const { clip } = this.waves.get(node.buffer)!
      this.started.push({ clip, at, long, loop: node.loop, gain: (node.to.gain ?? node.to.to?.gain)?.value ?? 0 })
      if (!node.loop) this.open.push({ until: at + long, ended: () => node.onended?.() })
    }
    return node
  }
  async resume() {
    this.state = 'running'
  }
  async suspend() {
    this.state = 'suspended'
  }
  async close() {}

  tick(delta: number) {
    this.currentTime += delta
    this.open = this.open.filter(one => {
      if (one.until > this.currentTime) return true
      one.ended?.()
      return false
    })
  }
  heard = (name: string) => this.started.filter(({ clip, loop }) => !loop && clip.startsWith(name))
}

/** A page that can be hidden, and nothing else. */
export function actAsPage() {
  const page = Object.assign(new EventTarget(), { hidden: false })
  const window = Object.assign(new EventTarget(), { setTimeout: (run: () => void) => (run(), 0), clearTimeout() {} })
  Object.assign(globalThis, { document: page, window, AudioContext: FakeContext })
  return {
    hide(hidden: boolean) {
      page.hidden = hidden
      page.dispatchEvent(new Event('visibilitychange'))
    },
  }
}

/** Two hundred trees within 45 m of the origin, and a few hours of night or day to stand among them. */
export function openStage({ wild = true, tier = 'mid' }: { wild?: boolean; tier?: Stage['tier'] } = {}) {
  const count = 200
  const crowns = { count, x: new Float32Array(count), z: new Float32Array(count), radius: new Float32Array(count), tone: new Uint8Array(count) }
  for (let i = 0; i < count; i++) {
    crowns.x[i] = Math.cos(i * 2.4) * (12 + (i % 30))
    crowns.z[i] = Math.sin(i * 2.4) * (12 + (i % 30))
  }
  const camera = new PerspectiveCamera()
  const stage = {
    camera, tier, time: 0, bus: createBus(), tags: [], remotes: new Map(),
    campus: attachLand({} as Campus, { crowns } as Land),
    air: { hour: 22, night: 1, rain: 0, wet: 0, cloud: 0, mist: 0, flash: 0, wind: { x: 1, z: 0, power: 0.3 }, light: new Vector3(0, 1, 0) },
    player: { position: new Vector3(), speed: 0, lift: 0, riding: null, enabled: true },
    ground: { isWild: () => wild, isSolid: () => false, blocked: () => false, heightAt: () => 0 },
  } as unknown as Stage
  return stage
}
