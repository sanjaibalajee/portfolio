/**
 * Every sound on campus, worked out sample by sample and kept as short clips. Nothing is downloaded.
 * This file knows nothing about the world: audio.ts decides what plays when, and sound-rules.ts how often.
 * What tires the ear is a steady tone and anything sharp above 3 kHz, so there is as good as none of either in here.
 */
import { FAMILIES, familyOf, Gate, LIMIT, soften, TRIM, type FamilyName } from './sound-rules'

type Wave = Float32Array
type Recipe = (rate: number) => Wave

const TAU = Math.PI * 2

function random(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), a | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const blank = (rate: number, seconds: number) => new Float32Array(Math.ceil(rate * seconds))

function hiss(rate: number, seconds: number, seed: number) {
  const wave = blank(rate, seconds)
  const next = random(seed)
  for (let i = 0; i < wave.length; i++) wave[i] = next() * 2 - 1
  return wave
}

function lowpass(wave: Wave, rate: number, hz: number, passes = 1) {
  const k = 1 - Math.exp((-TAU * hz) / rate)
  for (let pass = 0; pass < passes; pass++) {
    let y = 0
    for (let i = 0; i < wave.length; i++) wave[i] = y += (wave[i] - y) * k
  }
  return wave
}

function highpass(wave: Wave, rate: number, hz: number) {
  const k = 1 - Math.exp((-TAU * hz) / rate)
  let y = 0
  for (let i = 0; i < wave.length; i++) {
    y += (wave[i] - y) * k
    wave[i] -= y
  }
  return wave
}

function bandpass(wave: Wave, rate: number, hz: number, q: number) {
  const f = 2 * Math.sin((Math.PI * Math.min(hz, rate / 6.5)) / rate)
  let low = 0
  let band = 0
  for (let i = 0; i < wave.length; i++) {
    low += f * band
    band += f * (wave[i] - low - band / q)
    wave[i] = band
  }
  return wave
}

/** Scales a clip so its loudest sample is `peak`. */
function level(wave: Wave, peak: number) {
  let top = 1e-9
  for (let i = 0; i < wave.length; i++) top = Math.max(top, Math.abs(wave[i]))
  const k = peak / top
  for (let i = 0; i < wave.length; i++) wave[i] *= k
  return wave
}

/** Scales a short clip so that it carries as much as any other, whatever its peaks. */
function even(wave: Wave) {
  let sum = 0
  for (let i = 0; i < wave.length; i++) sum += wave[i] ** 2
  const k = 0.068 / Math.sqrt(sum / wave.length)
  for (let i = 0; i < wave.length; i++) wave[i] *= k
  return wave
}

function mix(into: Wave, wave: Wave, at: number, gain = 1) {
  const end = Math.min(into.length, at + wave.length)
  for (let i = Math.max(0, at); i < end; i++) into[i] += wave[i - at] * gain
  return into
}

/** Folds the tail over the head so the clip can repeat without a click. */
function loop(wave: Wave, rate: number, overlap = 0.25) {
  const n = Math.floor(rate * overlap)
  const out = wave.slice(0, wave.length - n)
  for (let i = 0; i < n; i++) {
    const t = i / n
    out[i] = out[i] * Math.sqrt(t) + wave[wave.length - n + i] * Math.sqrt(1 - t)
  }
  return out
}

/** Rises over `attack` seconds then dies away; `decay` is how long it takes to fall to about a third. */
const pluck = (t: number, attack: number, decay: number) => (t < 0 ? 0 : Math.min(1, t / attack) * Math.exp(-Math.max(0, t - attack) / decay))
/** Smooth on and off over `edge` seconds for a note `length` long. */
const hold = (t: number, length: number, edge: number) => (t < 0 || t > length ? 0 : Math.min(1, t / edge, (length - t) / edge))
const swell = (t: number, centre: number, width: number) => Math.exp(-(((t - centre) / width) ** 2))

/** A sung or whistled note whose pitch follows `pitch(t)`, with a few overtones. */
function tone(rate: number, seconds: number, pitch: (t: number) => number, shape: (t: number) => number, overtones: number[] = [1]) {
  const wave = blank(rate, seconds)
  let phase = 0
  for (let i = 0; i < wave.length; i++) {
    const t = i / rate
    phase += (TAU * pitch(t)) / rate
    let v = 0
    for (let h = 0; h < overtones.length; h++) v += overtones[h] * Math.sin(phase * (h + 1))
    wave[i] = v * shape(t)
  }
  return wave
}

/** Struck metal or wood: steady partials, each fading at its own pace. */
function struck(rate: number, seconds: number, partials: [hz: number, gain: number, decay: number][], attack = 0.002) {
  const wave = blank(rate, seconds)
  for (const [hz, gain, decay] of partials) {
    const fade = Math.exp(-1 / (decay * rate))
    const turn = (TAU * hz) / rate
    let loud = gain
    for (let i = 0; i < wave.length; i++) {
      wave[i] += loud * Math.sin(turn * i)
      loud *= fade
    }
  }
  for (let i = 0; i < wave.length; i++) wave[i] *= Math.min(1, i / (attack * rate), (wave.length - i) / (0.02 * rate))
  return wave
}

const VOICE = [1, 0.5, 0.33, 0.25, 0.2, 0.16, 0.14, 0.12]

function koel(rate: number) {
  const wave = blank(rate, 3.4)
  for (let n = 0; n < 7; n++) {
    const top = 780 * (1 + 0.05 * n)
    const note = tone(rate, 0.34, t => top * (t < 0.07 ? 0.74 : 0.8 + 0.2 * Math.min(1, (t - 0.07) / 0.16)),
      t => hold(t, 0.34, 0.07) * (t < 0.07 ? 0.6 : 1), [1, 0.14, 0.03])
    mix(wave, note, Math.floor(rate * n * (0.47 - n * 0.012)), 0.45 + 0.09 * n)
  }
  return level(wave, 0.8)
}

function mynah(seed: number): Recipe {
  return rate => {
    const next = random(seed)
    const wave = blank(rate, 1.5)
    let at = 0.02
    for (let n = 0; n < 6; n++) {
      const kind = Math.floor(next() * 4)
      const base = 1300 + next() * 600
      const length = [0.09, 0.13, 0.045, 0.17][kind]
      const pitch = [
        (t: number) => base * (1.35 - 3 * t),
        () => base * 0.8,
        (t: number) => base * (1.7 - 12 * t),
        (t: number) => base * (0.95 + 0.4 * Math.sin((Math.PI * t) / length)),
      ][kind]
      const note = tone(rate, length, pitch, t => hold(t, length, 0.018) * (kind === 1 ? 0.55 + 0.45 * Math.sin(TAU * 58 * t) : 1), [1, 0.3, 0.1])
      mix(wave, note, Math.floor(rate * at), 0.6 + next() * 0.4)
      at += length + 0.03 + next() * 0.09
    }
    return level(lowpass(wave, rate, 2400, 2), 0.7)
  }
}

function crow(rate: number) {
  const wave = blank(rate, 1.25)
  const rough = lowpass(hiss(rate, 1.25, 7), rate, 90, 2)
  for (let n = 0; n < 3; n++) {
    const start = n * 0.4
    const caw = tone(rate, 0.3, t => (520 - 260 * t) * (1 + 2.4 * rough[Math.floor((start + t) * rate)]),
      t => hold(t, 0.3, 0.03) * (0.6 + 0.4 * Math.sin(TAU * 64 * t)), VOICE)
    mix(wave, caw, Math.floor(rate * start), n === 1 ? 1 : 0.8)
  }
  const body = lowpass(wave.slice(), rate, 900)
  bandpass(wave, rate, 1500, 1.3)
  return level(lowpass(mix(wave, body, 0, 0.5), rate, 1900, 2), 0.75)
}

function tweet(seed: number): Recipe {
  return rate => {
    const next = random(seed)
    const wave = blank(rate, 0.8)
    let at = 0.01
    for (let n = 0; n < 3 + Math.floor(next() * 3); n++) {
      const top = 2000 + next() * 500
      const chirp = tone(rate, 0.05, t => top * (1 - 5 * t), t => Math.sin((Math.PI * t) / 0.05) ** 2, [1, 0.08])
      mix(wave, chirp, Math.floor(rate * at), 0.6 + next() * 0.4)
      at += 0.09 + next() * 0.07
    }
    return level(lowpass(wave, rate, 2800), 0.6)
  }
}

function dove(rate: number) {
  const wave = blank(rate, 1.5)
  const notes = [[0, 0.14, 440], [0.32, 0.26, 545], [0.78, 0.28, 480]]
  for (const [at, length, hz] of notes) {
    mix(wave, tone(rate, length, t => hz * (1 + 0.012 * Math.sin(TAU * 17 * t) - 0.12 * (t / length)), t => hold(t, length, 0.06), [1, 0.12]), Math.floor(rate * at))
  }
  return level(wave, 0.7)
}

/** A few soft, low, uneven chirps and then nothing: one cricket somewhere in the leaves. */
function cricket(seed: number, hz: number): Recipe {
  return rate => {
    const next = random(seed)
    const wave = blank(rate, 2)
    let at = 0.05
    for (let n = 0; n < 3; n++) {
      const top = hz * (0.97 + next() * 0.06)
      for (let p = 0; p < 3; p++) {
        const pulse = tone(rate, 0.034, t => top * (1 - 1.2 * t), t => Math.sin((Math.PI * t) / 0.034) ** 2)
        mix(wave, pulse, Math.floor(rate * (at + p * 0.042)), (0.5 + 0.2 * p) * (1 - 0.2 * n))
      }
      at += 0.42 + next() * 0.28
    }
    return level(lowpass(wave, rate, 2300, 3), 0.5)
  }
}

function frog(rate: number) {
  const croak = tone(rate, 0.26, t => 390 + 160 * t, t => hold(t, 0.26, 0.03) * Math.max(0, Math.sin(TAU * 52 * t)) ** 2, [1, 0.7, 0.45, 0.2])
  return level(lowpass(croak, rate, 1300, 2), 0.8)
}

function tok(rate: number) {
  return level(struck(rate, 0.12, [[760, 1, 0.022], [1500, 0.2, 0.012]], 0.004), 0.7)
}

function thunder(rate: number) {
  const seconds = 6.5
  const next = random(11)
  const rumble = lowpass(hiss(rate, seconds, 12), rate, 130, 2)
  const crack = lowpass(hiss(rate, seconds, 13), rate, 700, 2)
  const swells = Array.from({ length: 7 }, (_, n) => [0.25 + n * 0.62 + next() * 0.4, 0.2 + next() * 0.45, (0.5 + next() * 0.5) * Math.exp(-n * 0.33)])
  let roll = 0
  for (let i = 0; i < rumble.length; i++) {
    const t = i / rate
    if (i % 64 === 0) {
      roll = 0.25 * Math.exp(-t / 2.5)
      for (const [centre, width, gain] of swells) roll += gain * swell(t, centre, width)
    }
    rumble[i] = (rumble[i] * roll * 5 + crack[i] * pluck(t, 0.03, 0.3) * 0.8) * Math.min(1, t / 0.12, (seconds - t) / 2)
  }
  return level(rumble, 0.9)
}

/** On and off without an edge: a rounded rise over `attack` seconds, then dying away. */
const press = (t: number, attack: number, decay: number) => (t < 0 ? 0 : Math.sin((Math.PI / 2) * Math.min(1, t / attack)) ** 2 * Math.exp(-Math.max(0, t - attack) / decay))

/** A dull thump under `hz`: its pitch drops as it dies, so it never rings like a note. */
const thump = (t: number, hz: number) => Math.sin(TAU * hz * (0.75 * t + 0.02 * (1 - Math.exp(-t / 0.03))))

/** What a soft shoe does on each ground: the heel, then the toe a moment later, then whatever the ground itself adds. */
const SHOES = {
  stone: { heel: 300, toe: 520, thud: 0.28, attack: 0.016, decay: 0.03, second: 0.5, extra: 0, from: 0, to: 0, long: 0 },
  grass: { heel: 230, toe: 380, thud: 0.18, attack: 0.022, decay: 0.045, second: 0.55, extra: 0.5, from: 380, to: 1100, long: 0.055 },
  floor: { heel: 420, toe: 680, thud: 0.15, attack: 0.012, decay: 0.02, second: 0.45, extra: 0, from: 0, to: 0, long: 0 },
  wet: { heel: 300, toe: 460, thud: 0.24, attack: 0.016, decay: 0.03, second: 0.45, extra: 0.55, from: 520, to: 1300, long: 0.045 },
} as const
export type Ground = keyof typeof SHOES

/** One footstep. Even seeds are the left shoe and odd ones the right, which is worn a little differently. */
function step(ground: Ground, seed: number): Recipe {
  return rate => {
    const { heel, toe, thud, attack, decay, second, extra, from, to, long } = SHOES[ground]
    const next = random(seed * 31 + ground.length)
    const lean = (seed % 2 ? 0.94 : 1.06) * (0.96 + next() * 0.08)
    const gap = 0.085 + next() * 0.03
    const hum = 135 * lean + next() * 30
    const seconds = 0.34
    const low = lowpass(highpass(hiss(rate, seconds, seed * 7 + 1), rate, 130), rate, heel * lean, 3)
    const mid = lowpass(highpass(hiss(rate, seconds, seed * 7 + 2), rate, 180), rate, toe * lean, 3)
    const brush = extra ? lowpass(highpass(hiss(rate, seconds, seed * 7 + 3), rate, from), rate, to, 3) : mid
    level(low, 1)
    level(mid, 1)
    level(brush, 1)
    const wave = blank(rate, seconds)
    for (let i = 0; i < wave.length; i++) {
      const t = i / rate
      wave[i] = (low[i] + thud * thump(t, hum)) * press(t, attack, decay) + mid[i] * second * press(t - gap, attack * 1.4, decay * 0.9) +
        brush[i] * extra * press(t - 0.02, 0.035, long || 1)
      wave[i] *= Math.min(1, (seconds - t) / 0.05)
    }
    return even(wave)
  }
}

/** Both feet at once, knees giving: a step, only rounder. */
function land(rate: number) {
  const seconds = 0.4
  const wave = blank(rate, seconds)
  const low = level(lowpass(highpass(hiss(rate, seconds, 31), rate, 110), rate, 280, 3), 1)
  const scuff = level(lowpass(highpass(hiss(rate, seconds, 32), rate, 200), rate, 700, 3), 1)
  for (let i = 0; i < wave.length; i++) {
    const t = i / rate
    wave[i] = ((low[i] + 0.2 * thump(t, 130)) * press(t, 0.016, 0.05) + scuff[i] * 0.4 * press(t - 0.03, 0.025, 0.045)) * Math.min(1, (seconds - t) / 0.05)
  }
  return level(wave, 0.6)
}

function whoosh(rate: number) {
  const wave = hiss(rate, 0.3, 41)
  const f0 = 0.06
  let low = 0
  let band = 0
  for (let i = 0; i < wave.length; i++) {
    const t = i / rate
    const f = f0 + 0.16 * (t / 0.3)
    low += f * band
    band += f * (wave[i] - low - band / 1.2)
    wave[i] = band * Math.sin((Math.PI * t) / 0.3) ** 2
  }
  return level(lowpass(wave, rate, 1300, 2), 0.5)
}

function horn(notes: number[], length: number, repeats: number, cut: number): Recipe {
  return rate => {
    const gap = length + 0.09
    const wave = blank(rate, gap * repeats + 0.1)
    for (let n = 0; n < repeats; n++) {
      for (const hz of notes) {
        mix(wave, tone(rate, length, t => hz * (1 - 0.02 * Math.max(0, t - length + 0.12) / 0.12), t => hold(t, length, 0.04), VOICE), Math.floor(rate * n * gap))
      }
    }
    return level(lowpass(wave, rate, cut, 2), 0.7)
  }
}

function tring(rate: number) {
  const wave = blank(rate, 0.85)
  const ring = struck(rate, 0.6, [[1480, 1, 0.13], [2330, 0.3, 0.07]], 0.006)
  mix(wave, ring, 0)
  mix(wave, ring, Math.floor(rate * 0.17), 0.85)
  return level(wave, 0.6)
}

function bell(rate: number) {
  const f = 392
  const partials: [number, number, number][] = [[f * 0.5, 0.6, 0.55], [f, 1, 0.5], [f * 1.19, 0.6, 0.42], [f * 1.5, 0.35, 0.34], [f * 2, 0.45, 0.28], [f * 2.51, 0.15, 0.18]]
  return level(struck(rate, 2.4, partials, 0.012), 0.8)
}

function kick(rate: number) {
  const slap = bandpass(hiss(rate, 0.25, 51), rate, 1100, 1)
  const wave = tone(rate, 0.25, t => 70 + 100 * Math.exp(-t / 0.03), t => pluck(t, 0.003, 0.06))
  for (let i = 0; i < wave.length; i++) wave[i] += slap[i] * pluck(i / rate, 0.002, 0.014) * 0.9
  return level(wave, 0.8)
}

function knock(pitch: number): Recipe {
  return rate => level(struck(rate, 0.16, [[420 * pitch, 0.6, 0.035], [1050 * pitch, 1, 0.022], [1900 * pitch, 0.5, 0.012]], 0.001), 0.8)
}

function clatter(rate: number) {
  const wave = blank(rate, 0.5)
  const hits = [[0, 1.5, 1], [0.05, 1.9, 0.8], [0.12, 1.3, 0.7], [0.21, 1.7, 0.4]]
  for (const [at, pitch, gain] of hits) mix(wave, knock(pitch)(rate), Math.floor(rate * at), gain)
  return level(wave, 0.7)
}

function cheer(rate: number) {
  const seconds = 2.6
  const next = random(61)
  const wave = blank(rate, seconds)
  for (const [hz, gain] of [[520, 1], [950, 0.8], [1700, 0.3]]) {
    const voices = bandpass(hiss(rate, seconds, hz), rate, hz, 0.9)
    const waver = lowpass(hiss(rate, seconds, hz + 1), rate, 5, 2)
    for (let i = 0; i < wave.length; i++) wave[i] += voices[i] * gain * (0.7 + 14 * waver[i])
  }
  const claps = blank(rate, seconds)
  for (let n = 0; n < 150; n++) claps[Math.floor(next() * (seconds - 0.4) * rate)] = 0.5 + next()
  mix(wave, bandpass(claps, rate, 1500, 1.1), 0, 1.2)
  for (let i = 0; i < wave.length; i++) {
    const t = i / rate
    wave[i] *= Math.min(1, t / 0.5) * Math.min(1, (seconds - t) / 1.5) ** 1.5
  }
  return level(lowpass(wave, rate, 2600), 0.7)
}

function groan(rate: number) {
  const seconds = 1.7
  const next = random(71)
  const wave = blank(rate, seconds)
  for (let n = 0; n < 5; n++) {
    const hz = 130 + next() * 120
    const late = next() * 0.12
    mix(wave, tone(rate, seconds - late, t => hz * (1 - 0.14 * (t / seconds)) * (1 + 0.006 * Math.sin(TAU * (4 + n) * t)), () => 1, VOICE.slice(0, 5)), Math.floor(rate * late))
  }
  const breath = hiss(rate, seconds, 72)
  for (let i = 0; i < wave.length; i++) wave[i] += breath[i] * 0.5
  bandpass(wave, rate, 520, 1.1)
  for (let i = 0; i < wave.length; i++) {
    const t = i / rate
    wave[i] *= Math.min(1, t / 0.18) * Math.min(1, (seconds - t) / 1.1)
  }
  return level(wave, 0.7)
}

function chime(notes: number[], gap: number, decay: number): Recipe {
  return rate => {
    const wave = blank(rate, notes.length * gap + decay * 4)
    notes.forEach((hz, n) => mix(wave, struck(rate, decay * 4, [[hz, 1, decay], [hz * 2, 0.25, decay * 0.5], [hz * 3.01, 0.04, decay * 0.3]], 0.01), Math.floor(rate * n * gap)))
    return level(wave, 0.6)
  }
}

/** Warm music-box phrase of Happy Birthday to You, kept under 3 kHz. */
function birthday(rate: number) {
  const notes: [hz: number, at: number, decay: number][] = [
    [523.25, 0.0, 0.16],
    [523.25, 0.2, 0.16],
    [587.33, 0.38, 0.24],
    [523.25, 0.72, 0.24],
    [698.46, 1.06, 0.24],
    [659.25, 1.4, 0.42],
  ]
  const wave = blank(rate, 2.75)
  for (const [hz, at, decay] of notes) {
    mix(wave, struck(rate, decay * 3.2, [[hz, 1, decay], [hz * 2, 0.2, decay * 0.45]], 0.012), Math.floor(rate * at))
  }
  return level(wave, 0.6)
}

function pop(rate: number) {
  return level(tone(rate, 0.09, t => 420 + 2200 * t, t => hold(t, 0.09, 0.03)), 0.5)
}

function drip(rate: number) {
  return level(tone(rate, 0.07, t => 600 + 5000 * t, t => pluck(t, 0.008, 0.016)), 0.5)
}

function fountain(rate: number) {
  const seconds = 6.4
  const spray = highpass(lowpass(hiss(rate, seconds, 81), rate, 1150, 3), rate, 450)
  const pour = bandpass(hiss(rate, seconds, 82), rate, 520, 0.7)
  const burble = lowpass(hiss(rate, seconds, 83), rate, 9, 2)
  for (let i = 0; i < spray.length; i++) spray[i] = spray[i] * (0.8 + 10 * burble[i]) + pour[i] * 0.7
  return level(loop(lowpass(spray, rate, 1900, 2), rate, 0.4), 0.6)
}

function highway(rate: number) {
  const seconds = 9
  const next = random(91)
  const road = lowpass(hiss(rate, seconds, 92), rate, 260, 2)
  const tyres = bandpass(hiss(rate, seconds, 93), rate, 620, 0.6)
  const passes = Array.from({ length: 6 }, () => [next() * seconds, 0.6 + next() * 0.9, 0.5 + next() * 0.5])
  let passing = 0
  for (let i = 0; i < road.length; i++) {
    const t = i / rate
    if (i % 64 === 0) {
      passing = 0
      for (const [centre, width, gain] of passes) passing += gain * (swell(t, centre, width) + swell(t - seconds, centre, width) + swell(t + seconds, centre, width))
    }
    road[i] = road[i] * 3 * (0.6 + 0.4 * passing) + tyres[i] * passing * 0.5
  }
  return level(loop(road, rate, 0.5), 0.7)
}

function patter(rate: number) {
  const seconds = 5
  const next = random(101)
  const wave = blank(rate, seconds)
  for (let n = 0; n < 420; n++) {
    const hz = 450 + next() * 1300
    mix(wave, tone(rate, 0.03, () => hz, t => pluck(t, 0.003, 0.005)), Math.floor(next() * (seconds - 0.04) * rate), 0.2 + next() * 0.8)
  }
  return level(wave, 0.6)
}

/** The buggy and the scooter: a low murmur that wanders, and tyres. Never a clean note, or it would drill. */
function hum(rate: number) {
  const seconds = 8
  const wave = lowpass(bandpass(hiss(rate, seconds, 111), rate, 130, 0.9), rate, 420, 2)
  const tyres = lowpass(bandpass(hiss(rate, seconds, 113), rate, 420, 0.6), rate, 900, 2)
  const drift = lowpass(hiss(rate, seconds, 114), rate, 0.7, 2)
  level(drift, 0.3)
  level(tyres, 0.5)
  level(wave, 1)
  for (let i = 0; i < wave.length; i++) wave[i] = (wave[i] + tyres[i] * 0.6) * (1 + drift[i])
  return level(loop(wave, rate, 0.8), 0.5)
}

/** A cycle rolling: soft tyres on the road and a little air, nothing that ticks. */
function roll(rate: number) {
  const seconds = 8
  const wave = lowpass(bandpass(hiss(rate, seconds, 122), rate, 360, 0.6), rate, 900, 2)
  const drift = level(lowpass(hiss(rate, seconds, 123), rate, 0.9, 2), 0.35)
  for (let i = 0; i < wave.length; i++) wave[i] *= 1 + drift[i]
  return level(loop(wave, rate, 0.8), 0.5)
}

const RECIPES = {
  noise: rate => hiss(rate, 7, 1),
  stone0: step('stone', 200), stone1: step('stone', 201), stone2: step('stone', 202), stone3: step('stone', 203),
  grass0: step('grass', 210), grass1: step('grass', 211), grass2: step('grass', 212), grass3: step('grass', 213),
  floor0: step('floor', 220), floor1: step('floor', 221), floor2: step('floor', 222), floor3: step('floor', 223),
  wet0: step('wet', 230), wet1: step('wet', 231), wet2: step('wet', 232), wet3: step('wet', 233),
  land, jump: whoosh, fountain, highway, patter, drip,
  koel, mynah1: mynah(3), mynah2: mynah(8), crow, tweet1: tweet(4), tweet2: tweet(9), dove,
  cricket1: cricket(301, 1950), cricket2: cricket(307, 2200), frog, tok,
  thunder,
  hornBus: horn([233, 294], 0.5, 1, 700), hornCar: horn([330, 415], 0.28, 1, 900),
  hornAuto: horn([440, 554], 0.11, 2, 1100), hornCycle: tring,
  bell, kick, bat: knock(1), wicket: clatter, cheer, groan,
  goal: chime([523.25, 659.25, 783.99, 1046.5], 0.09, 0.3), pickup: chime([659.25, 987.77], 0.075, 0.2), birthday,
  emote: pop, hum, roll,
} satisfies Record<string, Recipe>

/** Low and long sounds are made at a third of the detail, which nobody can hear and phones can feel. */
const COARSE = new Set<string>(['noise', 'land', ...['stone', 'grass', 'floor', 'wet'].flatMap(ground => [0, 1, 2, 3].map(n => ground + n)), 'thunder', 'highway', 'fountain', 'patter', 'groan', 'hum', 'roll'])

/** The filter that stands for walls, when there are none. */
const OPEN = 16000

export type Clip = keyof typeof RECIPES
export const CLIPS = Object.keys(RECIPES) as Clip[]

export type Shot = {
  gain?: number
  /** -1 left to 1 right. */
  pan?: number
  rate?: number
  /** Seconds from now. */
  after?: number
  /** Muffles it, as distance does. */
  cut?: number
  /** Which rules it goes by, if not its clip's usual ones. */
  family?: FamilyName
}

type Bed = { level: GainNode; pan: StereoPannerNode; source: AudioBufferSourceNode | null; clip: Clip; filter?: BiquadFilterNode; gain: number; tune: number; rate: number; side: number; since: number }

/** Plays the clips: one-shots, and beds that run at whatever level they are given. */
export class Sound {
  private clips = new Map<Clip, AudioBuffer>()
  private todo = [...CLIPS]
  private beds = new Map<string, Bed>()
  private gate: Gate
  readonly master: GainNode
  private around: GainNode
  private effects: GainNode
  private walls: BiquadFilterNode
  private mixed = { around: 0, effects: 0, inside: false }

  constructor(readonly context: BaseAudioContext, most = 10) {
    // around, through the walls when indoors, and effects; then a gentle limiter and a soft ceiling, so that nothing can make it loud.
    const limiter = context.createDynamicsCompressor()
    limiter.threshold.value = LIMIT.threshold
    limiter.ratio.value = LIMIT.ratio
    limiter.knee.value = 0
    limiter.attack.value = 0.005
    limiter.release.value = 0.25
    const trim = context.createGain()
    trim.gain.value = TRIM
    const ceiling = context.createWaveShaper()
    ceiling.curve = Float32Array.from({ length: 1025 }, (_, i) => soften((i - 512) / 512))
    this.master = context.createGain()
    this.around = context.createGain()
    this.effects = context.createGain()
    this.walls = context.createBiquadFilter()
    this.walls.frequency.value = OPEN
    this.around.gain.value = this.effects.gain.value = 0
    this.around.connect(this.walls).connect(limiter)
    this.effects.connect(limiter)
    limiter.connect(trim).connect(ceiling).connect(this.master).connect(context.destination)
    this.gate = new Gate(most)
  }

  /** Makes the next clip. Called once a frame so the page never stalls; returns false when all are made. */
  bake() {
    const name = this.todo.shift()
    if (!name) return false
    const rate = COARSE.has(name) ? Math.round(this.context.sampleRate / 3) : this.context.sampleRate
    const wave = RECIPES[name](rate)
    const buffer = this.context.createBuffer(1, wave.length, rate)
    buffer.getChannelData(0).set(wave)
    this.clips.set(name, buffer)
    return true
  }

  /** How loud the two halves are, and whether there are walls between you and the campus. */
  mix(around: number, effects: number, inside: boolean) {
    const now = this.context.currentTime
    const { mixed } = this
    if (Math.abs(around - mixed.around) > 0.001) this.around.gain.setTargetAtTime((mixed.around = around), now, 0.3)
    if (Math.abs(effects - mixed.effects) > 0.001) this.effects.gain.setTargetAtTime((mixed.effects = effects), now, 0.1)
    if (inside !== mixed.inside) this.walls.frequency.setTargetAtTime((mixed.inside = inside) ? 420 : OPEN, now, 0.2)
  }

  /** Always from nothing, over a second or two. */
  rise() {
    const { gain } = this.master
    const now = this.context.currentTime
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(0, now)
    gain.setTargetAtTime(1, now, 0.7)
  }
  fall() {
    const { gain } = this.master
    const now = this.context.currentTime
    gain.cancelScheduledValues(now)
    gain.setTargetAtTime(0, now, 0.06)
  }

  /** A sound that goes on and on, silent until it is given a level. */
  bed(name: string, clip: Clip, filters: [type: BiquadFilterType, hz: number, q?: number][] = []) {
    const level = this.context.createGain()
    const pan = this.context.createStereoPanner()
    level.gain.value = 0
    level.connect(pan).connect(this.around)
    const nodes = filters.map(([type, hz, q = 0.7]) => {
      const filter = this.context.createBiquadFilter()
      filter.type = type
      filter.frequency.value = hz
      filter.Q.value = q
      return filter
    })
    nodes.forEach((node, i) => node.connect(nodes[i + 1] ?? level))
    this.beds.set(name, { level, pan, source: null, clip, filter: nodes[0], gain: 0, tune: filters[0]?.[1] ?? 0, rate: 1, side: 0, since: 0 })
  }

  /** Eases a bed towards a level; `tune` moves its first filter and `rate` its speed. One left silent is stopped, to cost nothing. */
  set(name: string, gain: number, side = 0, tune = 0, rate = 1) {
    const bed = this.beds.get(name)
    const buffer = bed && this.clips.get(bed.clip)
    if (!bed || !buffer) return
    const now = this.context.currentTime
    if (gain < 0.0005) gain = 0
    if (gain && !bed.source) {
      bed.source = this.context.createBufferSource()
      bed.source.buffer = buffer
      bed.source.loop = true
      bed.source.playbackRate.value = bed.rate = rate
      bed.source.connect(bed.filter ?? bed.level)
      bed.source.start(0, Math.random() * buffer.duration)
    } else if (!gain && bed.source && !bed.gain && now - bed.since > 4) {
      bed.source.stop()
      bed.source.disconnect()
      bed.source = null
    }
    // Only what has changed enough to hear is passed on.
    if (Math.abs(gain - bed.gain) > bed.gain * 0.02) {
      bed.level.gain.setTargetAtTime(gain, now, 0.3)
      bed.gain = gain
      bed.since = now
    }
    if (Math.abs(side - bed.side) > 0.02) bed.pan.pan.setTargetAtTime((bed.side = side), now, 0.15)
    if (tune && Math.abs(tune - bed.tune) > bed.tune * 0.02) bed.filter?.frequency.setTargetAtTime((bed.tune = tune), now, 0.4)
    if (Math.abs(rate - bed.rate) > 0.02) bed.source?.playbackRate.setTargetAtTime((bed.rate = rate), now, 0.15)
  }

  play(clip: Clip, { gain = 1, pan = 0, rate = 1, after = 0, cut, family = familyOf(clip) }: Shot = {}) {
    const buffer = this.clips.get(clip)
    const { context } = this
    if (!buffer || gain < 0.004 || !this.gate.enter(family, context.currentTime)) return false
    const source = context.createBufferSource()
    const level = context.createGain()
    const side = context.createStereoPanner()
    source.buffer = buffer
    source.playbackRate.value = rate
    level.gain.value = gain
    side.pan.value = Math.max(-1, Math.min(1, pan))
    let last: AudioNode = source
    if (cut) {
      const filter = context.createBiquadFilter()
      filter.frequency.value = cut
      last = source.connect(filter)
    }
    last.connect(level).connect(side).connect(FAMILIES[family].bus === 'around' ? this.around : this.effects)
    source.onended = () => {
      this.gate.leave(family)
      side.disconnect()
    }
    source.start(context.currentTime + after)
    return true
  }
}
