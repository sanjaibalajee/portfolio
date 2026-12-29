/** Lets the real client run outside a browser. */
import { WebSocket } from 'ws'
import { Vector3 } from 'three'
import { createLive } from '../../lib/ssn-live/client'
import { createBus, type Remote, type Stage } from '../../lib/ssn-world/stage'
import { ORIGIN } from './visitor'

/** Just enough of the world for the client to live in. */
export function openWorld(endpoint: string) {
  const bus = createBus()
  const heard: string[] = []
  bus.on('news', ({ text }) => void heard.push(text))
  const player = { position: new Vector3(724, 0, 101), yaw: 0, pitch: 0, speed: 0, lift: 0, riding: null, view: 'first', emote: -1, emoteAt: 0, enabled: false }
  const stage = { time: 0, now: Date.now, player, bus, remotes: new Map<number, Remote>(), ground: { heightAt: () => 0.5 } } as unknown as Stage
  const live = createLive(stage, endpoint)
  const timer = setInterval(() => {
    stage.time += 1 / 60
    player.position.x -= player.speed / 60
    live.update(1 / 60)
  }, 1000 / 60)
  const stop = () => {
    clearInterval(timer)
    live.dispose?.()
  }
  return { stage, bus, player, live, heard, stop }
}

class PageSocket extends WebSocket {
  constructor(url: string) {
    super(url, { origin: ORIGIN })
    // A browser reports a failed connection by closing it; this library insists on being listened to.
    this.on('error', () => {})
  }
}

type Fetch = typeof globalThis.fetch

/** Stands in for the page: sockets and requests carry an origin, and the page can be hidden or brought back. */
export function actAsBrowser({ store = false, lobby }: { store?: boolean; lobby?: Fetch } = {}) {
  const names = ['WebSocket', 'fetch', 'window', 'document', 'sessionStorage', 'localStorage'] as const
  const real = names.map(name => Object.getOwnPropertyDescriptor(globalThis, name))
  const put = (name: (typeof names)[number], value: unknown) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
  const realFetch = globalThis.fetch
  const window = new EventTarget()
  const document = Object.assign(new EventTarget(), { hidden: false })
  const page = {
    window, document, lobby,
    /** What local storage holds. */
    saved: new Map<string, string>(),
    hide(hidden: boolean) {
      document.hidden = hidden
      document.dispatchEvent(new Event('visibilitychange'))
    },
    restore() {
      names.forEach((name, i) => {
        const old = real[i]
        if (old) Object.defineProperty(globalThis, name, old)
        else Reflect.deleteProperty(globalThis, name)
      })
    },
  }
  put('WebSocket', PageSocket)
  put('window', window)
  put('document', document)
  const kept = new Map<string, string>()
  put('sessionStorage', store ? { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) } : undefined)
  put('localStorage', { getItem: (key: string) => page.saved.get(key) ?? null })
  put('fetch', ((url, init) =>
    page.lobby && String(url).includes('/campus') ? page.lobby(url, init) : realFetch(url, { ...init, headers: { Origin: ORIGIN } })) satisfies Fetch)
  return page
}
