import type * as THREE from 'three'
import type { Campus, Point } from './types'

/** What the sky and weather are doing right now. Written by air.ts, read by everyone. */
export type Air = {
  /** Local time in Chennai, 0 to 24, with fractions. */
  hour: number
  /** 0 in full daylight, 1 once it is properly dark. Lamps and windows follow this. */
  night: number
  /** 0 dry to 1 monsoon. */
  rain: number
  /** How wet the ground is. Rises quickly in rain and dries slowly after it. */
  wet: number
  cloud: number
  mist: number
  /** Spikes to 1 for a lightning flash. */
  flash: number
  wind: { x: number; z: number; power: number }
  /** Unit vector towards the sun, or the moon at night. */
  light: THREE.Vector3
}

export type RideKind = 'cycle' | 'buggy' | 'scooter'

/** Through your own eyes, over the shoulder, facing yourself, or looking down from above. */
export const VIEWS = ['first', 'third', 'selfie', 'above'] as const
export type View = (typeof VIEWS)[number]

export type Player = {
  /** Feet, in metres. */
  position: THREE.Vector3
  yaw: number
  pitch: number
  /** Ground speed in metres a second. */
  speed: number
  lift: number
  riding: RideKind | null
  view: View
  /** Index into EMOTES in ssn-live/protocol, and when it started (stage.time). -1 for none. */
  emote: number
  emoteAt: number
  /** True while on foot or riding, false while the camera is flying or circling. */
  enabled: boolean
  /** Multiplies top speed on foot. 1 normally, a little more after a filter coffee. */
  pace: number
  /** Knocks them back: metres a second, most of it gone in a quarter of a second. */
  shove?: (x: number, z: number) => void
  /** Faces that way at once. From behind, the camera stays where it is. */
  faceTo?: (yaw: number) => void
  /** Seated on a bench or step: moving or jumping stands you up again. */
  seated: boolean
}

export type Remote = {
  id: number
  name: string
  look: number
  position: THREE.Vector3
  yaw: number
  speed: number
  riding: RideKind | null
  emote: number
  emoteAt: number
}

/** Things that happen, for sound, HUD and scores. Add to this list rather than calling another system directly. */
export type Happenings = {
  /** One of your own feet coming down: 0 is the left. */
  step: { surface: 'grass' | 'paved' | 'wet'; running: boolean; foot?: 0 | 1 }
  jump: undefined
  land: undefined
  ride: { kind: RideKind | null }
  horn: { at: THREE.Vector3; kind: 'bus' | 'auto' | 'car' | 'cycle' }
  thunder: { delay: number; power: number }
  bell: undefined
  pickup: { id: string; found: number; total: number }
  kick: { at: THREE.Vector3; power: number }
  /** One visitor's fist or foot meeting another. */
  hit: { at: THREE.Vector3; kind: 'punch' | 'kick' }
  goal: { score: number }
  birthday: undefined
  bat: { quality: number; runs: number }
  wicket: undefined
  crowd: { mood: 'cheer' | 'groan' }
  emote: { index: number }
  /** Small one-off sounds from shops and things you can touch. */
  sound: { kind: 'coin' | 'sip' | 'crunch' | 'splash' | 'clink' | 'woof' | 'paper' | 'strum' | 'shutter'; at: THREE.Vector3 }
  buy: { shop: string; item: string }
  /** A short line for the player, shown briefly on the HUD. */
  say: { text: string; tone?: 'good' | 'bad' | 'plain' }
  /** Someone else on campus did something worth a line. */
  news: { text: string }
}

export type Bus = {
  on<K extends keyof Happenings>(type: K, handler: (detail: Happenings[K]) => void): () => void
  emit<K extends keyof Happenings>(type: K, ...detail: Happenings[K] extends undefined ? [] : [Happenings[K]]): void
}

export type Prompt = { text: string; distance: number; run: () => void }

/** Text pinned to a spot in the world, drawn as HTML by the page. */
export type Tag = { text: string; at: THREE.Vector3; kind: 'place' | 'person' | 'goal'; reach: number }

export type Tier = 'low' | 'mid' | 'high'

export type Stage = {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  renderer: THREE.WebGLRenderer
  campus: Campus
  tier: Tier
  /** The visitor asked for reduced motion. */
  still: boolean
  /** Seconds since the world started. */
  time: number
  /** Milliseconds, agreed with the server, so shared events line up for everyone. */
  now: () => number
  air: Air
  player: Player
  bus: Bus
  /** Other visitors, kept up to date by the live connection. */
  remotes: Map<number, Remote>
  /** Short moves being played once, by Remote.id, and 0 for the player. They go over whatever that body was doing. */
  stunts?: Map<number, { act: number; at: number; lasts: number }>
  /** Whoever is sitting in somebody's buggy, by Remote.id, and 0 for the player: which way their seat faces, and how fast it is going. */
  passengers?: Map<number, { yaw: number; speed: number }>
  /** Others are shown as they were a moment ago, `old` seconds. Somebody who knows where they are going may put them where they are by now. */
  foresee?: (remote: Remote, old: number, delta: number) => void
  /** Tags shown this frame. Cleared before each update; push to it every frame you want it shown. */
  tags: Tag[]
  /** Offer something to do with the E key or the action button. The nearest offer wins each frame. */
  offer: (prompt: Prompt) => void
  ground: {
    blocked: (x: number, z: number, width?: number) => boolean
    /** The same out on the campus, whatever room you happen to be in. */
    blockedOutside?: (x: number, z: number, width?: number) => boolean
    isSolid: (x: number, z: number) => boolean
    /** True when no road, lawn or building is within `margin` metres. */
    isWild: (x: number, z: number, margin: number) => boolean
    heightAt: (x: number, z: number) => number
  }
  /** Put the player somewhere on foot, facing a point. */
  place: (at: Point, look: Point) => void
}

/** One self-contained part of the world. Create it once; it is updated every frame and disposed at the end. */
export type System = {
  update: (delta: number) => void
  dispose?: () => void
}

export function createBus(): Bus {
  const handlers = new Map<string, Set<(detail: never) => void>>()
  return {
    on(type, handler) {
      const set = handlers.get(type) ?? new Set()
      set.add(handler as (detail: never) => void)
      handlers.set(type, set)
      return () => void set.delete(handler as (detail: never) => void)
    },
    emit(type, ...detail) {
      handlers.get(type)?.forEach(handler => handler(detail[0] as never))
    },
  }
}
