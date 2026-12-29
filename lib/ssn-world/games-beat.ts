import { STEPS, type Beat } from './games-rules'
import { gainOf } from './sound-levels'

/** Drums and a plucked string of our own, so there is something to dance to when the jukebox is quiet. */
type Note = 'low' | 'slap' | 'shake'
/** Two beats, in quarters of one. */
const LOOP: readonly (Note | null)[] = ['low', 'shake', 'slap', 'low', 'shake', 'low', 'slap', 'slap']
/** One note for each of the three steps, so the tune is the dance. */
const PITCH = [293.66, 369.99, 440] as const
const AHEAD = 0.2

const wave = (context: BaseAudioContext, seconds: number, at: (t: number, i: number) => number) => {
  const buffer = context.createBuffer(1, Math.ceil(seconds * context.sampleRate), context.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = at(i / context.sampleRate, i)
  return buffer
}
const hiss = (i: number) => {
  const n = Math.sin(i * 12.9898) * 43758.5453
  return (n - Math.floor(n)) * 2 - 1
}
const pluck = (context: BaseAudioContext, pitch: number) => wave(context, 0.7, t =>
  [1, 2, 3, 4, 5].reduce((sum, k) => sum + Math.sin(2 * Math.PI * pitch * k * t) * Math.exp(-t * (4 + k * 2.4)) / (k * 1.3), 0) * Math.min(1, t * 400) * 0.34)

type Kit = { context: AudioContext; out: GainNode; notes: Record<Note, AudioBuffer>; strings: AudioBuffer[] }
const build = (): Kit => {
  const context = new AudioContext({ latencyHint: 'interactive' })
  const out = context.createGain()
  out.gain.value = 0
  out.connect(context.destination)
  return {
    context, out,
    notes: {
      low: wave(context, 0.3, t => Math.sin(2 * Math.PI * (58 * t + 5.2 * (1 - Math.exp(-t * 26)))) * Math.exp(-t * 11) * 0.85),
      slap: wave(context, 0.12, (t, i) => (hiss(i) * 0.4 + Math.sin(2 * Math.PI * 410 * t) * 0.5) * Math.exp(-t * 42) * 0.6),
      shake: wave(context, 0.07, (t, i) => (hiss(i) - hiss(i - 1)) * Math.exp(-t * 60) * 0.06),
    },
    strings: STEPS.map((_, i) => pluck(context, PITCH[i])),
  }
}

export function createBeat() {
  let kit: Kit | null = null
  /** The next quarter beat to be written down. */
  let next = -1
  let until: ReturnType<typeof setTimeout> | undefined
  const start = (buffer: AudioBuffer, at: number) => {
    if (!kit) return
    const source = kit.context.createBufferSource()
    source.buffer = buffer
    source.connect(kit.out)
    source.start(Math.max(kit.context.currentTime, at))
  }
  return {
    /** Every frame of the dance: `beat` is where it has got to and `rate` is beats a second. */
    play(beat: number, rate: number, routine: readonly Beat[]) {
      try {
        kit ??= build()
      } catch {
        return
      }
      const { context, out } = kit
      if (context.state === 'suspended') void context.resume().catch(() => {})
      if (context.state !== 'running') return
      out.gain.setTargetAtTime(0.42 * gainOf('music'), context.currentTime, 0.2)
      const quarter = beat * 4
      if (next < quarter - 2 || next > quarter + 8) next = Math.ceil(quarter)
      // Whatever the speakers add, start that much sooner.
      const late = context.outputLatency || context.baseLatency || 0
      for (; next < (beat + (AHEAD + late) * rate) * 4; next++) {
        const at = context.currentTime + (next / 4 - beat) / rate - late
        const note = LOOP[((next % LOOP.length) + LOOP.length) % LOOP.length]
        if (note) start(kit.notes[note], at)
        if (next % 4) continue
        for (const step of routine) if (step.beat === next / 4) start(kit.strings[step.step], at)
      }
      clearTimeout(until)
      until = setTimeout(this.stop, 600)
    },
    stop() {
      next = -1
      if (kit) kit.out.gain.setTargetAtTime(0, kit.context.currentTime, 0.12)
    },
    dispose() {
      clearTimeout(until)
      void kit?.context.close().catch(() => {})
      kit = null
    },
  }
}
