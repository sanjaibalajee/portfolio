import { quietAway } from './sound-away'
import { breathe, fadeAt, positionAt, steer, type Steer } from './music-clock'
import type { Track } from './music-track'

/**
 * One audio element, streaming a preview straight from Apple, kept at the moment the shared clock says.
 * Where the browser lets us listen in on it (Apple allows that), the sound also runs through a small graph
 * for volume, a touch of distance and the level the lamps follow. Otherwise it plays plainly and the lamps keep their own time.
 */
export type Player = {
  /** idle before the first tap; blocked when the browser wants another tap; failed when this song won't load. */
  readonly state: 'idle' | 'waiting' | 'playing' | 'blocked' | 'failed'
  /** Must be called from a tap or a key press: browsers allow sound no other way. */
  start: () => void
  stop: () => void
  /** What should be on, and when it started on the shared clock. */
  cue: (track: Track | null, startedAt: number, seconds: number) => void
  /** Keeps time and sets the level. `volume` 0 to 1, `side` -1 to 1, `cut` in hertz. */
  update: (now: number, volume: number, side: number, cut: number, delta: number) => void
  /** 0 to 1 from the sound itself, or -1 when it can't be measured. */
  level: () => number
  /** Call on a touch or a return to the page: a phone call or a long sleep leaves the sound switched off underneath. */
  wake: () => void
  /** Call when the line comes back: has another go at whatever would not load. */
  retry: () => void
  dispose: () => void
}

type Graph = { context: AudioContext; gain: GainNode; pan: StereoPannerNode | null; filter: BiquadFilterNode; analyser: AnalyserNode; bins: Uint8Array<ArrayBuffer> }

// A moment of silence to play inside the tap, so the element is allowed to play real songs afterwards.
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='
const SEEK_EVERY = 2.2
/** Listening in is tried again after it fails, but not for ever on a browser that never allows it. */
const STRIKES = 3

export function createPlayer(onChange: () => void): Player {
  let audio: HTMLAudioElement | null = null
  let graph: Graph | null = null
  /** False once listening in has failed: the element plays plainly until the next song, the next tap on listen or the line coming back. */
  let listenIn = true
  /** Failures to listen in since it last worked. */
  let strikes = 0
  let state: Player['state'] = 'idle'
  let wanted: { track: Track; startedAt: number; seconds: number } | null = null
  let loaded = 0
  let soughtAt = -10
  let seekFrom = 0
  let lag = 0.12
  let clock = 0
  let quiet = 0
  /** 0 to 1 over the first second or so after a start or a return, so it never bursts in. */
  let risen = 0
  let level = 0
  const plan: Steer = { seek: null, rate: 1 }

  const become = (next: Player['state']) => {
    if (state === next) return
    state = next
    onChange()
  }

  const wire = (element: HTMLAudioElement): Graph | null => {
    try {
      const context = new AudioContext({ latencyHint: 'playback' })
      const source = context.createMediaElementSource(element)
      const filter = context.createBiquadFilter()
      const gain = context.createGain()
      const analyser = context.createAnalyser()
      const pan = typeof context.createStereoPanner === 'function' ? context.createStereoPanner() : null
      filter.type = 'lowpass'
      filter.frequency.value = 19000
      gain.gain.value = 0
      analyser.fftSize = 128
      analyser.smoothingTimeConstant = 0.6
      source.connect(analyser)
      source.connect(filter).connect(gain)
      if (pan) gain.connect(pan).connect(context.destination)
      else gain.connect(context.destination)
      return { context, gain, pan, filter, analyser, bins: new Uint8Array(analyser.frequencyBinCount) }
    } catch {
      return null
    }
  }

  const onError = () => {
    if (!audio || audio.src === SILENCE || !wanted) return
    if (graph || audio.crossOrigin) {
      // Listening in may be what broke it. Start again with a plain element; the lamps will manage.
      listenIn = false
      strikes++
      rebuild()
      return
    }
    become('failed')
  }
  const onPlaying = () => {
    if (seekFrom > 0) lag = Math.min(1.5, lag * 0.5 + ((performance.now() - seekFrom) / 1000) * 0.5)
    seekFrom = 0
    if (!audio || audio.src === SILENCE) return
    if (graph) strikes = 0
    become('playing')
  }

  const rebuild = () => {
    const again = state !== 'idle'
    drop()
    if (again) build()
  }
  /** True when a plain element was swapped for one that can be listened in on again. */
  const listenAgain = () => {
    if (listenIn || strikes >= STRIKES || !audio) return false
    listenIn = true
    rebuild()
    return true
  }

  const build = () => {
    audio = new Audio()
    audio.preload = 'auto'
    if (listenIn) audio.crossOrigin = 'anonymous'
    audio.addEventListener('error', onError)
    audio.addEventListener('playing', onPlaying)
    graph = listenIn ? wire(audio) : null
    if (!graph) audio.volume = 0
    loaded = 0
    load()
    const playing = audio.play()
    void graph?.context.resume()
    playing?.then(() => state === 'blocked' && become('waiting'), refused)
    become('waiting')
  }

  const refused = (error: unknown) => {
    if (error instanceof DOMException && error.name === 'NotAllowedError') become('blocked')
  }

  const load = () => {
    if (!audio) return
    const next = wanted?.track
    // Asked every frame: only a change of song, or the first silence after a tap, touches the element.
    if (loaded === (next?.id ?? 0) && (next || audio.src)) return
    // A new song is a fair moment to try listening in again; the rebuilt element comes back through here.
    if (next && loaded && listenAgain()) return
    loaded = next?.id ?? 0
    audio.src = next?.preview ?? SILENCE
    audio.load()
    soughtAt = -10
    if (state === 'failed' || state === 'playing') become('waiting')
  }

  const drop = () => {
    if (audio) {
      audio.removeEventListener('error', onError)
      audio.removeEventListener('playing', onPlaying)
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    }
    void graph?.context.close().catch(() => {})
    audio = graph = null
    loaded = 0
  }

  const loud = (volume: number, side: number, cut: number) => {
    if (!audio) return
    if (!graph) {
      audio.volume = Math.min(1, Math.max(0, volume))
      return
    }
    const at = graph.context.currentTime
    graph.gain.gain.setTargetAtTime(volume, at, 0.06)
    graph.filter.frequency.setTargetAtTime(cut, at, 0.1)
    graph.pan?.pan.setTargetAtTime(side, at, 0.1)
  }

  /** Brings the element to `want` seconds, by a nudge in speed or, when it is far out, a jump. */
  const keepTime = (want: number) => {
    if (!audio || audio.seeking || audio.readyState < 2) return
    steer(want, audio.currentTime, plan)
    if (plan.seek !== null && clock - soughtAt > SEEK_EVERY) {
      soughtAt = clock
      seekFrom = performance.now()
      audio.currentTime = Math.min(plan.seek + lag, Math.max(0, (audio.duration || 30) - 0.05))
      audio.playbackRate = 1
    } else if (plan.seek === null && audio.playbackRate !== plan.rate) audio.playbackRate = plan.rate
  }

  const measure = (delta: number, audible: boolean) => {
    if (!graph || !audible) {
      level = breathe(level, 0, delta)
      return
    }
    graph.analyser.getByteFrequencyData(graph.bins)
    let [bass, all] = [0, 0]
    for (let i = 1; i < 6; i++) bass += graph.bins[i]
    for (let i = 6; i < 40; i++) all += graph.bins[i]
    const now = Math.min(1, (bass / 5 / 255) ** 1.6 * 0.8 + (all / 34 / 255) * 0.5)
    // Nothing at all while a song plays means the browser is keeping the sound from us.
    quiet = now > 0.004 ? 0 : quiet + delta
    level = breathe(level, now, delta)
  }

  return {
    get state() {
      return state
    },
    start() {
      if (audio) {
        void graph?.context.resume()
        if (state === 'blocked') audio.play().then(() => become('waiting'), refused)
        return
      }
      build()
    },
    stop() {
      drop()
      listenIn = true
      strikes = 0
      level = 0
      become('idle')
    },
    cue(track, startedAt, seconds) {
      wanted = track ? { track, startedAt, seconds } : null
      load()
    },
    update(now, volume, side, cut, delta) {
      clock += delta
      if (!audio || state === 'idle') return
      const song = wanted && loaded === wanted.track.id ? wanted : null
      const length = song ? Math.min(song.seconds, Number.isFinite(audio.duration) && audio.duration > 1 ? audio.duration : song.seconds) : 0
      const want = song ? positionAt(now, song.startedAt) : -1
      const due = !!song && want >= 0 && want < length && !quietAway() && state !== 'failed' && state !== 'blocked'
      if (!due) {
        loud(0, side, cut)
        // Down first, and only then stopped, or it would click.
        if (risen) risen = 0
        else if (!audio.paused && (quietAway() || !song || want >= length + 0.3)) audio.pause()
        measure(delta, false)
        return
      }
      risen = audio.paused ? 0 : Math.min(1, risen + delta / 1.4)
      if (audio.paused) {
        if (clock - soughtAt > 0.7 && audio.readyState >= 1) {
          soughtAt = clock
          seekFrom = performance.now()
          audio.currentTime = Math.min(want + lag, length - 0.05)
          audio.play().catch(refused)
        }
      } else keepTime(want)
      loud(volume * risen * fadeAt(want, length), side, cut)
      measure(delta, !audio.paused)
    },
    level: () => (graph && state === 'playing' && quiet < 1.5 ? level : -1),
    wake() {
      if (!audio) return
      const held = graph?.context.state
      if (held && held !== 'running' && held !== 'closed') void graph?.context.resume().catch(() => {})
      if (state === 'blocked') audio.play().then(() => become('waiting'), refused)
    },
    retry() {
      if (!audio || listenAgain() || state !== 'failed') return
      loaded = 0
      load()
    },
    dispose() {
      drop()
      state = 'idle'
    },
  }
}
