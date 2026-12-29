import type { Speakers, VoiceKit } from './voice'

/** Quick to turn somebody up or down, without a click. */
const GLIDE = 0.08

function speakers(): Speakers {
  const context = new AudioContext({ latencyHint: 'interactive' })
  void context.resume().catch(() => {})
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
    // A phone puts the sound away for a call or a locked screen, and only a press brings it back.
    wake: () => void context.resume().catch(() => {}),
    close: () => void context.close().catch(() => {}),
  }
}

export const canTalk = () => typeof RTCPeerConnection === 'function' && typeof AudioContext === 'function'

export const browserKit: VoiceKit = {
  ring: config => new RTCPeerConnection(config),
  microphone: async () => {
    // Only there on a secure page.
    if (!navigator.mediaDevices) throw new Error('no microphones on this page')
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
  },
  speakers,
}
