import type { Speakers, VoiceKit } from './voice'

/** Quick to turn somebody up or down, without a click. */
const GLIDE = 0.08

const sessionOf = () => (navigator as { audioSession?: { type: string } }).audioSession

/**
 * What an iPhone should take our sound for. Left to itself it takes a call for a game's bleeps, and the switch on its side silences those,
 * so that people were only heard while a song happened to be playing. Other browsers don't have this and don't need it.
 */
function soundLike(type: 'auto' | 'playback' | 'play-and-record') {
  try {
    const session = sessionOf()
    if (session) session.type = type
  } catch {
    // An older one that doesn't know the word.
  }
}

function speakers(): Speakers {
  soundLike('playback')
  const context = new AudioContext({ latencyHint: 'interactive' })
  const wake = () => {
    if (!document.hidden && context.state !== 'running' && context.state !== 'closed') void context.resume().catch(() => {})
  }
  wake()
  // A phone puts the sound away for a call or a locked screen, and often only a press brings it back. Any press will do.
  const watching = new AbortController()
  for (const type of ['pointerdown', 'pointerup', 'keydown'] as const) window.addEventListener(type, wake, { capture: true, passive: true, signal: watching.signal })
  document.addEventListener('visibilitychange', wake, { signal: watching.signal })
  return {
    listen(stream, aloud) {
      // Chrome gives a call no sound at all until something plays it, and a silent player will do.
      const player = aloud ? new Audio() : null
      if (player) {
        player.muted = true
        player.srcObject = stream
        void player.play().catch(() => {})
      }
      const source = context.createMediaStreamSource(stream)
      const meter = context.createAnalyser()
      meter.fftSize = 512
      source.connect(meter)
      // Volume goes through here because an iPhone ignores it on a player.
      const gain = context.createGain()
      gain.gain.value = 0
      if (aloud) source.connect(gain).connect(context.destination)
      const wave = new Uint8Array(meter.fftSize)
      return {
        volume: loud => void gain.gain.setTargetAtTime(loud, context.currentTime, GLIDE),
        level() {
          meter.getByteTimeDomainData(wave)
          let sum = 0
          for (const value of wave) sum += (value - 128) ** 2
          return Math.sqrt(sum / wave.length) / 128
        },
        stop() {
          source.disconnect()
          gain.disconnect()
          if (player) player.srcObject = null
        },
      }
    },
    wake,
    close() {
      watching.abort()
      void context.close().catch(() => {})
      soundLike('auto')
    },
  }
}

export const canTalk = () => typeof RTCPeerConnection === 'function' && typeof AudioContext === 'function'

export const browserKit: VoiceKit = {
  ring: config => new RTCPeerConnection(config),
  microphone: async () => {
    // Only there on a secure page.
    if (!navigator.mediaDevices) throw new Error('no microphones on this page')
    // First, or an iPhone that only plays won't open the mic.
    soundLike('play-and-record')
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    } catch (error) {
      // Unless they left while the browser was asking.
      if (sessionOf()?.type === 'play-and-record') soundLike('playback')
      throw error
    }
  },
  speakers,
}
